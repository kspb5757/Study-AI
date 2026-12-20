from pathlib import Path
import unicodedata

from flask import Blueprint, current_app, g, jsonify, request
from werkzeug.utils import secure_filename

from routes.auth import login_required
from services.groq_service import AIError, AIRateLimitError, build_context, call_groq_json
from services.db import get_db
from services.extractor import chunk_text, extract_text
from services.materials_store import DEFAULT_MAX_TEXT_CHARS, full_text, get_chunks
from services.modes import DEFAULT_MODE, MODES, flashcard_mode_instructions, mode_instructions, summary_mode_instructions
from utils import utc_now


materials_bp = Blueprint("materials", __name__, url_prefix="/api/materials")
ALLOWED_EXTENSIONS = {"pdf", "docx", "txt"}
MAX_EXTRACTED_CHARS = 1_500_000
PREVIEW_CHARS = 600


def resolve_mode(body):
    """Return the validated mode from request body, defaulting to the user's learningMode."""
    if isinstance(body, dict) and body.get("mode") is not None:
        mode = body.get("mode")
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


def material_context(material):
    chunks = [chunk["text"] for chunk in get_chunks(material["id"])]
    return build_context(chunks, limit=12000)


def create_summary(material, mode=DEFAULT_MODE):
    if not isinstance(mode, str) or mode not in MODES:
        mode = DEFAULT_MODE
    context = material_context(material)
    result = call_groq_json(
        "You are a careful study assistant. Use ONLY the provided source text; do not add outside facts. "
        "Return a JSON object with title, summary, keyPoints (5 to 8 strings), and topics (3 to 8 concise strings). "
        f"{mode_instructions(mode)} {summary_mode_instructions(mode)}",
        f"Learning mode: {mode.upper()}.\nStyle requirement: {summary_mode_instructions(mode)}\n\nCreate a study summary for these notes.\n\nSOURCE TEXT:\n{context}",
    )
    points = [str(point).strip() for point in result.get("keyPoints", []) if str(point).strip()][:8]
    topics = list(dict.fromkeys(str(topic).strip() for topic in result.get("topics", []) if str(topic).strip()))[:8]
    if len(points) < 5 or len(topics) < 3:
        raise AIError("The AI service did not return enough summary details. Please try again.")
    summary = {
        "title": str(result.get("title") or f"{material.get('title', 'Study notes')}, in brief").strip(),
        "summary": str(result.get("summary") or "").strip(),
        "keyPoints": points,
        "topics": topics[:8],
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
        return jsonify(error="Choose a PDF, DOCX, or TXT file."), 400
    clean_name = "".join(character for character in original_filename if unicodedata.category(character) != "Cc")
    basename = clean_name.replace("\\", "/").rsplit("/", 1)[-1].strip()
    original_stem = Path(basename).stem.strip()
    title = original_stem or "Study material"
    safe_stem = secure_filename(original_stem) or "upload"
    filename = f"{safe_stem}.{extension}"
    contents = uploaded.read()
    uploaded.seek(0)
    max_bytes = current_app.config["MAX_UPLOAD_MB"] * 1024 * 1024
    if len(contents) > max_bytes:
        return jsonify(error=f"The file is larger than {current_app.config['MAX_UPLOAD_MB']} MB."), 413
    try:
        pages = extract_text(uploaded)
    except Exception as error:
        current_app.logger.info("Unable to extract uploaded file: %s", error)
        return jsonify(error="The file could not be read. Check the file and try again."), 400
    if not pages:
        if extension == "pdf":
            message = "No readable text was found. This PDF may be scanned; upload a text-based PDF or TXT/DOCX file."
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
    })
    chunk_index = 0
    for entry in pages:
        for text in chunk_text(entry["text"]):
            db.add("chunks", {
                "userId": g.user_id,
                "materialId": material_id,
                "page": entry["page"],
                "index": chunk_index,
                "text": text,
            })
            chunk_index += 1
    return jsonify(id=material_id, title=title), 201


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
    if not owned_material(material_id):
        return jsonify(error="Material not found."), 404
    db = get_db()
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
