from pathlib import Path
import unicodedata
import threading
import tempfile
import os
import time
import uuid

from flask import Blueprint, current_app, g, jsonify, request, after_this_request
from werkzeug.utils import secure_filename

from routes.auth import login_required
from services.groq_service import AIError, AIRateLimitError, build_context, call_groq_json
from services.db import get_db
from services.extractor import chunk_text, extract_text, classify_pdf
from services.materials_store import DEFAULT_MAX_TEXT_CHARS, full_text, get_chunks, get_pages, replace_page_chunks, ocr_page_states, sync_ocr_material_status
from services.ocr import transcribe_page, render_page
from services.document_storage import save_document, delete_document
from services.modes import DEFAULT_MODE, MODES, flashcard_mode_instructions, mode_instructions, summary_mode_instructions
from utils import utc_now


materials_bp = Blueprint("materials", __name__, url_prefix="/api/materials")
ALLOWED_EXTENSIONS = {"pdf", "docx", "txt", "png", "jpg", "jpeg", "webp"}
MAX_EXTRACTED_CHARS = 1_500_000
PREVIEW_CHARS = 600


def resolve_mode(body):
    """Return the validated mode from request body, defaulting to the user's learningMode."""
    if isinstance(body, dict) and body.get("mode") is not None:
        mode = body.get("mode")
        # Older clients used "balanced" for the default learning style. Keep
        # that wire-level alias compatible without expanding the persisted mode set.
        if mode == "balanced":
            mode = DEFAULT_MODE
        if not isinstance(mode, str) or mode not in MODES:
            return None, "Choose a valid learning mode: beginner, exam, or deep."
        return mode, None
    user = get_db().get("users", g.user_id) or {}
    mode = user.get("learningMode")
    if not isinstance(mode, str) or mode not in MODES:
        mode = DEFAULT_MODE
    return mode, None


def persist_summary(material, mode, summary):
    """Cache a summary per mode without overwriting the first summary or topics."""
    summaries = dict(material.get("summaries") or {})
    existing_first = material.get("summary")
    if not summaries and isinstance(existing_first, dict):
        first_mode = existing_first.get("mode")
        if isinstance(first_mode, str) and first_mode in MODES:
            summaries[first_mode] = existing_first
    summaries[mode] = summary
    updates = {"summaries": summaries}
    if not existing_first:
        updates["summary"] = summary
    # CRITICAL: material.topics is set only once, by the first summary.
    if not (material.get("topics") or []):
        updates["topics"] = summary["topics"]
    get_db().update("materials", material["id"], updates)
    material.update(updates)
    return summary


def owned_material(material_id):
    material = get_db().get("materials", material_id)
    if not material or material.get("userId") != g.user_id:
        return None
    return material

def require_ready(material):
    # Materials use `uploaded`/`completed` for extraction readiness while
    # older records and the summary worker may use `ready`. Keep all canonical
    # completed states usable by learning endpoints.
    if material.get("status", "ready") not in {"ready", "uploaded", "completed"}:
        return jsonify(error="Still reading your notes. Please wait until OCR is complete."), 409
    return None


def material_context(material):
    chunks = [chunk["text"] for chunk in get_chunks(material["id"])]
    return build_context(chunks, limit=12000)


def _summarize_chunk_section(section_text, mode):
    """Summarize one section of a long document, respecting Groq rate limits."""
    for attempt in range(2):
        try:
            return call_groq_json(
                "Summarize this document section accurately using ONLY the provided text. "
                "Return JSON with sectionSummary (string), keyPoints (3 to 5 strings), topics (2 to 5 strings), "
                "and importantTerms (array of {term, definition}).",
                f"Mode: {mode.upper()}.\n\nSECTION TEXT:\n{section_text}",
            )
        except AIRateLimitError:
            if attempt == 0:
                time.sleep(2)
            else:
                raise


def _split_chunks_into_sections(chunks, max_chars=10000, max_sections=6):
    sections, current, current_len = [], [], 0
    for text in chunks:
        if current and current_len + len(text) > max_chars and len(sections) < max_sections - 1:
            sections.append("\n\n".join(current))
            current, current_len = [], 0
        current.append(text)
        current_len += len(text)
    if current:
        sections.append("\n\n".join(current))
    return sections


def create_summary(material, mode=DEFAULT_MODE):
    if not isinstance(mode, str) or mode not in MODES:
        mode = DEFAULT_MODE
    chunks = [chunk["text"] for chunk in get_chunks(material["id"])]
    total_chars = sum(len(c) for c in chunks)

    if total_chars > 12000 and len(chunks) > 1:
        sections = _split_chunks_into_sections(chunks)
        section_notes = [_summarize_chunk_section(sec, mode) for sec in sections]
        context = "\n\n---\n\n".join(
            f"Section {idx + 1}:\nSummary: {note.get('sectionSummary', '')}\n"
            f"Key points: {note.get('keyPoints', [])}\nTopics: {note.get('topics', [])}\n"
            f"Terms: {note.get('importantTerms', [])}"
            for idx, note in enumerate(section_notes)
        )[:12000]
    else:
        context = build_context(chunks, limit=12000)

    is_short = total_chars < 1200
    point_guidance = "4 to 8 strings (do not pad a short document)" if is_short else "8 to 12 strings"

    result = call_groq_json(
        "You are a careful study assistant. Use ONLY the provided source text; do not add outside facts or pad short texts. "
        f"Return a JSON object with: title, summary (a fuller overview, about 1.5x normal detail), "
        f"keyPoints ({point_guidance}), topics (3 to 8 concise strings), "
        "topicExplanations (array of {topic, explanation} giving a short explanation for each topic), "
        "and importantTerms (array of {term, definition} for key terms found in the text). "
        f"{mode_instructions(mode)} {summary_mode_instructions(mode)}",
        f"Learning mode: {mode.upper()}.\nStyle requirement: {summary_mode_instructions(mode)}\n\nCreate a study summary for these notes.\n\nSOURCE TEXT:\n{context}",
    )
    points = [str(point).strip() for point in result.get("keyPoints", []) if str(point).strip()][:12]
    topics = list(dict.fromkeys(str(topic).strip() for topic in result.get("topics", []) if str(topic).strip()))[:8]
    min_points = 3 if is_short else 5
    if len(points) < min_points or len(topics) < 3:
        raise AIError("The AI service did not return enough summary details. Please try again.")

    topic_explanations = [
        {"topic": str(item.get("topic", "")).strip(), "explanation": str(item.get("explanation", "")).strip()}
        for item in (result.get("topicExplanations") or [])
        if isinstance(item, dict) and str(item.get("topic", "")).strip() and str(item.get("explanation", "")).strip()
    ][:8]
    important_terms = [
        {"term": str(item.get("term", "")).strip(), "definition": str(item.get("definition", "")).strip()}
        for item in (result.get("importantTerms") or [])
        if isinstance(item, dict) and str(item.get("term", "")).strip() and str(item.get("definition", "")).strip()
    ][:12]

    summary = {
        "title": str(result.get("title") or f"{material.get('title', 'Study notes')}, in brief").strip(),
        "summary": str(result.get("summary") or "").strip(),
        "keyPoints": points,
        "topics": topics[:8],
        "topicExplanations": topic_explanations,
        "importantTerms": important_terms,
        "mode": mode,
    }
    if not summary["summary"]:
        raise AIError("The AI service returned an incomplete summary. Please try again.")
    return summary


@materials_bp.get("")
@login_required
def list_materials():
    rows = get_db().query("materials", userId=g.user_id)
    rows.sort(key=lambda item: item.get("createdAt", ""), reverse=True)
    return jsonify([{
        "id": item["id"],
        "title": item.get("title", "Untitled material"),
        "subject": item.get("subject") or item.get("title", "Untitled material"),
        "filename": item.get("filename", ""),
        "createdAt": item.get("createdAt"),
        "hasSummary": bool(item.get("summary")),
        "hasFlashcards": bool(item.get("flashcards")),
        "status": item.get("status", "uploaded"),
    } for item in rows])


@materials_bp.post("/upload")
@login_required
def upload_material():
    uploaded = request.files.get("file")
    if not uploaded or not uploaded.filename:
        return jsonify(error="Choose a file to upload."), 400
    original_filename = uploaded.filename
    extension = Path(original_filename).suffix.lower().lstrip(".")
    if extension not in ALLOWED_EXTENSIONS:
        return jsonify(error="Choose a PDF, DOCX, or TXT file; PNG, JPG, JPEG, and WEBP images are also supported."), 400
    clean_name = "".join(character for character in original_filename if unicodedata.category(character) != "Cc")
    basename = clean_name.replace("\\", "/").rsplit("/", 1)[-1].strip()
    original_stem = Path(basename).stem.strip()
    title = original_stem or "Study material"
    safe_stem = secure_filename(original_stem) or "upload"
    filename = f"{safe_stem}.{extension}"
    max_bytes = current_app.config["MAX_UPLOAD_MB"] * 1024 * 1024
    temp_path = None
    with tempfile.NamedTemporaryFile(prefix="studyai-upload-", suffix=f".{extension}", delete=False) as temp:
            temp_path = temp.name
            total = 0
            while True:
                block = uploaded.stream.read(1024 * 1024)
                if not block: break
                total += len(block)
                if total > max_bytes:
                    return jsonify(error=f"That file is larger than {current_app.config['MAX_UPLOAD_MB']} MB."), 413
                temp.write(block)
    @after_this_request
    def cleanup_upload(response):
        try: os.unlink(temp_path)
        except FileNotFoundError: pass
        return response
    if extension in {"png", "jpg", "jpeg", "webp"}:
        page_count, pages, pending_pages, ocr_needed = 1, [], [1], True
    else:
        try:
            if extension == "pdf":
                classified = classify_pdf(Path(temp_path).read_bytes(), current_app.config.get("OCR_MIN_CHARS", 40))
                pages = [entry for entry in classified if entry["kind"] == "text"]
                pending_pages = [entry["page"] for entry in classified if entry["kind"] == "scan"]
                ocr_needed = bool(pending_pages)
                from pypdf import PdfReader
                page_count = len(PdfReader(temp_path).pages)
            else:
                pages = extract_text(Path(temp_path))
                pending_pages = []
                ocr_needed = False
                page_count = max(entry["page"] for entry in pages) if pages else 0
        except Exception as error:
            current_app.logger.info("Unable to classify uploaded file: %s", error)
            if extension == "pdf":
                # Give the configured extractor a chance. This also supports
                # custom extractors used by deployments and tests.
                try:
                    pages = extract_text(Path(temp_path))
                    pending_pages, ocr_needed = [], False
                    page_count = max((entry["page"] for entry in pages), default=0)
                except Exception:
                    return jsonify(error="This PDF looks scanned and has no selectable text. OCR isn't supported yet."), 400
            else:
                return jsonify(error="The file could not be read. Check the file and try again."), 400
    if ocr_needed:
        if page_count > current_app.config.get("OCR_MAX_PAGES", 60):
            return jsonify(error=f"This scanned file has {page_count} pages. You can read up to 60 pages at a time; split the file and upload the parts."), 413
        db = get_db()
        material_id = db.add("materials", {"userId": g.user_id, "title": title, "subject": title, "filename": filename, "createdAt": utc_now(), "preview": "", "pageCount": page_count, "pageKind": "page", "source": "ocr", "status": "processing", "pendingPages": pending_pages, "ocrConfidence": {}, "topics": [], "summary": None, "flashcards": None})
        try:
            storage_key = save_document(temp_path, material_id, extension)
            db.update("materials", material_id, {"storageKey": storage_key})
        except Exception as error:
            current_app.logger.error("Could not persist OCR source document: %s", type(error).__name__)
            db.delete("materials", material_id)
            return jsonify(error="The uploaded document could not be stored safely."), 500
        job_id = db.add("ocr_jobs", {"userId": g.user_id, "materialId": material_id, "status": "pending", "total": page_count, "completed": len(pages), "failed": 0, "pendingPages": pending_pages, "failedPages": [], "summaryStatus": "pending", "createdAt": utc_now(), "updatedAt": utc_now(), "error": None})
        db.update("materials", material_id, {"ocrJobId": job_id})
        for page_number in range(1, page_count + 1):
            page_status = "pending" if page_number in pending_pages else "completed"
            db.put("ocr_pages", f"{job_id}-{page_number}", {"pageId": f"{job_id}-{page_number}", "jobId": job_id, "materialId": material_id, "pageNumber": page_number, "status": page_status, "extractedText": None, "confidence": 1 if page_status == "completed" else None, "attempts": 0, "errorCategory": None, "errorMessage": None, "createdAt": utc_now(), "updatedAt": utc_now(), "nextRetryAt": None})
        text_chunks = []
        for entry in pages:
            for index, text in enumerate(chunk_text(entry["text"])):
                text_chunks.append({"userId": g.user_id, "materialId": material_id, "page": entry["page"], "index": index, "text": text, "method": "pypdf", "confidence": 1})
        if text_chunks: db.add_many("chunks", text_chunks)
        return jsonify(id=material_id, title=title, status="processing", pageCount=page_count, jobId=job_id), 201
    if not pages:
        if extension == "pdf":
            message = "This PDF looks scanned and has no selectable text. OCR isn't supported yet."
        else:
            message = "This file contains no readable text. Add text and try again."
        return jsonify(error=message), 400
    total_chars = sum(len(entry["text"]) for entry in pages)
    if total_chars > MAX_EXTRACTED_CHARS:
        return jsonify(error="This file contains more than 1,500,000 characters. Split the notes into smaller files and try again."), 413
    page_kind = "page" if extension == "pdf" else "section"
    page_count = max(entry["page"] for entry in pages)
    preview = "\n\n".join(entry["text"] for entry in pages)[:PREVIEW_CHARS]
    db = get_db()
    material_id = db.add("materials", {
        "userId": g.user_id,
        "title": title,
        "subject": title,
        "filename": filename,
        "createdAt": utc_now(),
        "preview": preview,
        "pageCount": page_count,
        "pageKind": page_kind,
        "topics": [],
        "summary": None,
        "flashcards": None,
        "status": "uploaded",
    })
    try:
        storage_key = save_document(temp_path, material_id, extension)
        db.update("materials", material_id, {"storageKey": storage_key})
    except Exception as error:
        current_app.logger.error("Could not persist source document: %s", type(error).__name__)
        db.delete("materials", material_id)
        return jsonify(error="The uploaded document could not be stored safely."), 500
    chunk_documents = []
    chunk_index = 0
    for entry in pages:
        for text in chunk_text(entry["text"]):
            chunk_documents.append({
                "userId": g.user_id,
                "materialId": material_id,
                "page": entry["page"],
                "index": chunk_index,
                "text": text,
            })
            chunk_index += 1
    db.add_many("chunks", chunk_documents)
    return jsonify(id=material_id, title=title), 201

@materials_bp.post("/<material_id>/ocr-page")
@login_required
def ocr_page(material_id):
    material = owned_material(material_id)
    if not material or material.get("status") not in {"needs_ocr", "processing", "paused", "partially_failed"}: return jsonify(error="Material not found."), 404
    try: page = int(request.form.get("page", "0"))
    except ValueError: page = 0
    uploaded = request.files.get("image")
    if page < 1 or page > int(material.get("pageCount", 0)) or not uploaded: return jsonify(error="Choose a valid page and image."), 400
    data = uploaded.read(); mime = uploaded.mimetype or ""
    if len(data) > 3 * 1024 * 1024: return jsonify(error="Page images must be 3 MB or smaller."), 413
    if mime not in {"image/jpeg", "image/png"}: return jsonify(error="Page images must be JPEG or PNG."), 400
    job = next(iter(get_db().query("ocr_jobs", materialId=material_id)), None)
    if job and str(page) not in {str(item) for item in (job.get("pendingPages") or [])}:
        return jsonify(page=page, text=next((item["text"] for item in get_pages(material_id) if item["page"] == page), ""), confidence=(material.get("ocrConfidence") or {}).get(str(page)), duplicate=True)
    try: result = transcribe_page(data, mime)
    except AIRateLimitError as error:
        if job: get_db().update("ocr_jobs", job["id"], {"status": "waiting_for_provider", "error": str(error), "updatedAt": utc_now()})
        return jsonify(error=str(error)), 429
    except AIError as error:
        if job: get_db().update("ocr_jobs", job["id"], {"status": "partially_completed", "failed": int(job.get("failed", 0)) + 1, "failedPages": list(dict.fromkeys([*(job.get("failedPages") or []), page])), "error": str(error), "updatedAt": utc_now()})
        return jsonify(error=str(error)), 502
    replace_page_chunks(material_id, g.user_id, page, result["text"])
    confidence = dict(material.get("ocrConfidence") or {}); confidence[str(page)] = result["confidence"]
    pending = [item for item in (material.get("pendingPages") or []) if int(item) != page]
    updates = {"ocrConfidence": confidence, "pendingPages": pending}
    get_db().update("materials", material_id, updates)
    if job:
        get_db().put("ocr_pages", f"{job['id']}-{page}", {"pageId": f"{job['id']}-{page}", "jobId": job["id"], "materialId": material_id, "pageNumber": page, "status": "completed", "extractedText": result["text"], "confidence": result["confidence"], "attempts": 1, "errorCategory": None, "errorMessage": None, "updatedAt": utc_now()})
        get_db().update("ocr_jobs", job["id"], {"status": "completed" if not pending else "processing", "completed": int(job.get("total", 0)) - len(pending), "pendingPages": pending, "updatedAt": utc_now()})
        sync_ocr_material_status(material_id, job["id"])
    return jsonify(page=page, text=result["text"], confidence=result["confidence"])

@materials_bp.get("/<material_id>/ocr/status")
@login_required
def ocr_status(material_id):
    material = owned_material(material_id)
    if not material: return jsonify(error="Material not found."), 404
    job = next(iter(get_db().query("ocr_jobs", materialId=material_id)), None) or {}
    states = ocr_page_states(job.get("id")) if job else {"total": 0, "completed": 0, "pending": 0, "processing": 0, "waiting": 0, "failed": 0, "pendingPages": [], "failedPages": [], "waitingPages": [], "progress": 100}
    status = "completed" if states["total"] and states["completed"] == states["total"] else ("failed" if states["failed"] and not states["pending"] and not states["processing"] and not states["waiting"] else job.get("status", material.get("status", "ready")))
    return jsonify(jobId=job.get("id"), materialId=material_id, status=status, done=states["completed"], completed=states["completed"], total=states["total"] or int(material.get("pageCount", 0)), pending=states["pendingPages"], pendingPages=states["pendingPages"], processing=states["processing"], waiting=states["waiting"], failed=states["failed"], failedPages=states["failedPages"], progress=states["progress"], nextRetryAt=job.get("nextRetryAt"), error=job.get("error"))

@materials_bp.post("/<material_id>/ocr/retry")
@login_required
def retry_ocr(material_id):
    material = owned_material(material_id)
    if not material: return jsonify(error="Material not found."), 404
    job = next(iter(get_db().query("ocr_jobs", materialId=material_id)), None)
    if not job: return jsonify(error="No OCR job exists for this material."), 404
    body = request.get_json(silent=True) or {}
    requested = body.get("pages")
    states = ocr_page_states(job["id"])
    failed = set(states["failedPages"])
    selected = set(int(page) for page in requested) if isinstance(requested, list) else failed
    selected &= failed
    pending = list(dict.fromkeys([*(job.get("pendingPages") or []), *sorted(selected)]))
    get_db().update("ocr_jobs", job["id"], {"status": "pending", "pendingPages": pending, "failedPages": [page for page in failed if page not in selected], "error": None, "nextRetryAt": None, "updatedAt": utc_now()})
    get_db().update("materials", material_id, {"status": "needs_ocr", "pendingPages": pending})
    for page in selected:
        record = get_db().get("ocr_pages", f"{job['id']}-{page}") or {}
        record.update({"status": "pending", "errorCategory": None, "errorMessage": None, "nextRetryAt": None, "updatedAt": utc_now()})
        get_db().put("ocr_pages", f"{job['id']}-{page}", record)
    sync_ocr_material_status(material_id, job["id"])
    return jsonify(jobId=job["id"], status="pending", pendingPages=pending, failedPages=[page for page in failed if page not in selected])

@materials_bp.get("/<material_id>/pages")
@login_required
def ocr_pages(material_id):
    material = owned_material(material_id)
    if not material or material.get("status") not in {"needs_ocr", "processing", "paused", "partially_failed"}: return jsonify(error="Material not found."), 404
    by_page = {row["page"]: row["text"] for row in get_pages(material_id)}
    confidence = material.get("ocrConfidence") or {}
    return jsonify([{"page": page, "text": by_page.get(page, ""), "confidence": confidence.get(str(page))} for page in range(1, int(material.get("pageCount", 0)) + 1)])

@materials_bp.patch("/<material_id>/pages/<int:page>")
@login_required
def correct_ocr_page(material_id, page):
    material = owned_material(material_id); body = request.get_json(silent=True) or {}
    if not material or material.get("status") not in {"needs_ocr", "processing", "paused", "partially_failed"} or page < 1 or page > int(material.get("pageCount", 0)): return jsonify(error="Material not found."), 404
    if not isinstance(body.get("text"), str): return jsonify(error="Text is required."), 400
    replace_page_chunks(material_id, g.user_id, page, body["text"])
    confidence = dict(material.get("ocrConfidence") or {}); confidence[str(page)] = 1
    get_db().update("materials", material_id, {"ocrConfidence": confidence})
    return jsonify(page=page, text=body["text"], confidence=1)

@materials_bp.post("/<material_id>/ocr/finish")
@login_required
def finish_ocr(material_id):
    material = owned_material(material_id)
    if not material or material.get("status") not in {"needs_ocr", "processing", "paused", "partially_failed"}: return jsonify(error="Material not found."), 404
    pages = [page for page in get_pages(material_id) if page.get("text", "").strip()]
    if not pages: return jsonify(error="Read at least one page before continuing."), 400
    scores = [float((material.get("ocrConfidence") or {}).get(str(page["page"]), 1)) for page in pages]
    confidence = sum(scores) / len(scores)
    get_db().update("materials", material_id, {"ocrConfidence": confidence, "preview": "\n\n".join(page["text"] for page in pages)[:PREVIEW_CHARS]})
    sync_ocr_material_status(material_id, material.get("ocrJobId"))
    return jsonify(status=(get_db().get("materials", material_id) or {}).get("status", "processing"), ocrConfidence=confidence)


@materials_bp.get("/<material_id>")
@login_required
def get_material(material_id):
    material = owned_material(material_id)
    if not material:
        return jsonify(error="Material not found."), 404
    return jsonify({
        "id": material["id"],
        "title": material.get("title", "Untitled material"),
        "subject": material.get("subject") or material.get("title", "Untitled material"),
        "text": full_text(material_id, max_chars=DEFAULT_MAX_TEXT_CHARS),
        "topics": material.get("topics", []),
        "summary": material.get("summary"),
        "summaries": material.get("summaries") or {},
        "flashcards": material.get("flashcards"),
        "flashcardSets": material.get("flashcardSets") or {},
        "status": material.get("status", "uploaded"),
        "source": material.get("source"),
    })


@materials_bp.patch("/<material_id>")
@login_required
def update_material(material_id):
    material = owned_material(material_id)
    if not material:
        return jsonify(error="Material not found."), 404
    body = request.get_json(silent=True) or {}
    if "subject" not in body:
        return jsonify(error="Subject is required."), 400
    subject = body.get("subject")
    if not isinstance(subject, str):
        return jsonify(error="Subject must be a non-empty string."), 400
    subject = subject.strip()
    if not subject or len(subject) > 120:
        return jsonify(error="Enter a subject between 1 and 120 characters."), 400
    get_db().update("materials", material_id, {"subject": subject})
    return jsonify({
        "id": material["id"],
        "title": material.get("title", "Untitled material"),
        "subject": subject,
        "filename": material.get("filename", ""),
        "createdAt": material.get("createdAt"),
        "hasSummary": bool(material.get("summary")),
        "hasFlashcards": bool(material.get("flashcards")),
    })


@materials_bp.delete("/<material_id>")
@login_required
def delete_material(material_id):
    material = owned_material(material_id)
    if not material:
        return jsonify(error="Material not found."), 404
    db = get_db()
    delete_document(material.get("storageKey"))
    for chunk in db.query("chunks", materialId=material_id):
        db.delete("chunks", chunk["id"])
    db.delete("materials", material_id)
    return "", 204


@materials_bp.post("/<material_id>/summary")
@login_required
def generate_summary(material_id):
    material = owned_material(material_id)
    if not material:
        return jsonify(error="Material not found."), 404
    blocked = require_ready(material)
    if blocked: return blocked
    body = request.get_json(silent=True) or {}
    mode, error = resolve_mode(body)
    if error:
        return jsonify(error=error), 400
    force = body.get("force") is True
    summaries = material.get("summaries") or {}
    if mode in summaries and not force:
        return jsonify(summaries[mode])
    try:
        summary = create_summary(material, mode=mode)
    except AIRateLimitError as ai_error:
        return jsonify(error=str(ai_error)), 429
    except AIError as ai_error:
        return jsonify(error=str(ai_error)), 502
    persist_summary(material, mode, summary)
    return jsonify(summary)


@materials_bp.post("/<material_id>/flashcards")
@login_required
def generate_flashcards(material_id):
    material = owned_material(material_id)
    if not material:
        return jsonify(error="Material not found."), 404
    blocked = require_ready(material)
    if blocked: return blocked
    body = request.get_json(silent=True) or {}
    mode, error = resolve_mode(body)
    if error:
        return jsonify(error=error), 400
    force = body.get("force") is True
    flashcard_sets = dict(material.get("flashcardSets") or {})
    if mode in flashcard_sets and not force:
        return jsonify(flashcard_sets[mode])
    topics = material.get("topics") or []
    if not topics:
        try:
            summary = (material.get("summaries") or {}).get(mode) or material.get("summary")
            if not summary or len(summary.get("topics", [])) < 3:
                summary = create_summary(material, mode=mode)
            persist_summary(material, mode, summary)
            topics = material.get("topics") or summary["topics"]
        except AIRateLimitError as ai_error:
            return jsonify(error=str(ai_error)), 429
        except AIError as ai_error:
            return jsonify(error=str(ai_error)), 502
    try:
        result = call_groq_json(
            "Create active-recall flashcards using ONLY the provided source text. Return JSON with a cards array of 12 to 20 cards. "
            "Each card must have front, back, topic. Every topic must exactly match one of the allowed material topics. "
            f"{mode_instructions(mode)} {flashcard_mode_instructions(mode)}",
            f"Learning mode: {mode.upper()}.\nStyle requirement: {flashcard_mode_instructions(mode)}\n\nAllowed material topics: {topics}\n\nCreate flashcards from this source text:\n{material_context(material)}",
        )
    except AIRateLimitError as ai_error:
        return jsonify(error=str(ai_error)), 429
    except AIError as ai_error:
        return jsonify(error=str(ai_error)), 502
    allowed_topics = {str(topic).casefold(): str(topic) for topic in topics}
    cards = [{
        "front": str(card.get("front", "")),
        "back": str(card.get("back", "")),
        "topic": allowed_topics.get(str(card.get("topic", "")).strip().casefold(), topics[0]),
    } for card in result.get("cards", []) if card.get("front") and card.get("back")][:20]
    if len(cards) < 12:
        return jsonify(error="The AI service did not return enough usable flashcards. Please try again."), 502
    flashcards = {"cards": cards, "mode": mode}
    flashcard_sets[mode] = flashcards
    updates = {"flashcardSets": flashcard_sets}
    if not material.get("flashcards"):
        updates["flashcards"] = flashcards
    get_db().update("materials", material_id, updates)
    return jsonify(flashcards)
