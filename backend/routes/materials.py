from pathlib import Path
import unicodedata

from flask import Blueprint, current_app, g, jsonify, request
from werkzeug.utils import secure_filename

from routes.auth import login_required
from services.groq_service import AIError, AIRateLimitError, build_context, call_groq_json
from services.db import get_db
from services.extractor import chunk_text, extract_text
from utils import utc_now


materials_bp = Blueprint("materials", __name__, url_prefix="/api/materials")
ALLOWED_EXTENSIONS = {"pdf", "docx", "txt"}


def owned_material(material_id):
    material = get_db().get("materials", material_id)
    if not material or material.get("userId") != g.user_id:
        return None
    return material


def material_context(material):
    return build_context(chunk_text(material.get("text", "")), limit=12000)


def create_summary(material):
    context = material_context(material)
    result = call_groq_json(
        "You are a careful study assistant. Use ONLY the provided source text; do not add outside facts. Return a JSON object with title, summary, keyPoints (5 to 8 concise strings), and topics (3 to 8 concise strings).",
        f"Create a useful study summary for these notes.\n\nSOURCE TEXT:\n{context}",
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
        text = extract_text(uploaded)
    except Exception as error:
        current_app.logger.info("Unable to extract uploaded file: %s", error)
        return jsonify(error="The file could not be read. Check the file and try again."), 400
    if not text:
        if extension == "pdf":
            message = "No readable text was found. This PDF may be scanned; upload a text-based PDF or TXT/DOCX file."
        else:
            message = "This file contains no readable text. Add text and try again."
        return jsonify(error=message), 400
    if len(text) > 400_000:
        return jsonify(error="This file contains more than 400,000 characters. Split the notes into smaller files and try again."), 413
    material_id = get_db().add("materials", {
        "userId": g.user_id,
        "title": title,
        "filename": filename,
        "createdAt": utc_now(),
        "text": text,
        "topics": [],
        "summary": None,
        "flashcards": None,
    })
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
        "text": material.get("text", ""),
        "topics": material.get("topics", []),
        "summary": material.get("summary"),
        "flashcards": material.get("flashcards"),
    })


@materials_bp.delete("/<material_id>")
@login_required
def delete_material(material_id):
    if not owned_material(material_id):
        return jsonify(error="Material not found."), 404
    get_db().delete("materials", material_id)
    return "", 204


@materials_bp.post("/<material_id>/summary")
@login_required
def generate_summary(material_id):
    material = owned_material(material_id)
    if not material:
        return jsonify(error="Material not found."), 404
    force = (request.get_json(silent=True) or {}).get("force") is True
    if material.get("summary") and not force:
        return jsonify(material["summary"])
    try:
        summary = create_summary(material)
    except AIRateLimitError as error:
        return jsonify(error=str(error)), 429
    except AIError as error:
        return jsonify(error=str(error)), 502
    get_db().update("materials", material_id, {"summary": summary, "topics": summary["topics"]})
    return jsonify(summary)


@materials_bp.post("/<material_id>/flashcards")
@login_required
def generate_flashcards(material_id):
    material = owned_material(material_id)
    if not material:
        return jsonify(error="Material not found."), 404
    force = (request.get_json(silent=True) or {}).get("force") is True
    if material.get("flashcards") and not force:
        return jsonify(material["flashcards"])
    topics = material.get("topics") or []
    if len(topics) < 3:
        try:
            summary = material.get("summary")
            if not summary or len(summary.get("topics", [])) < 3:
                summary = create_summary(material)
            topics = summary["topics"]
            material["summary"] = summary
            material["topics"] = topics
            get_db().update("materials", material_id, {"summary": summary, "topics": topics})
        except AIRateLimitError as error:
            return jsonify(error=str(error)), 429
        except AIError as error:
            return jsonify(error=str(error)), 502
    try:
        result = call_groq_json(
            "Create active-recall flashcards using ONLY the provided source text. Return JSON with a cards array of 12 to 20 cards. Each card must contain one fact only and have front, back, topic. Every topic must exactly match one of the allowed material topics.",
            f"Allowed material topics: {topics}\n\nCreate one-fact-per-card flashcards from this source text:\n{material_context(material)}",
        )
    except AIRateLimitError as error:
        return jsonify(error=str(error)), 429
    except AIError as error:
        return jsonify(error=str(error)), 502
    allowed_topics = {str(topic).casefold(): str(topic) for topic in topics}
    cards = [{
        "front": str(card.get("front", "")),
        "back": str(card.get("back", "")),
        "topic": allowed_topics.get(str(card.get("topic", "")).strip().casefold(), topics[0]),
    } for card in result.get("cards", []) if card.get("front") and card.get("back")][:20]
    if len(cards) < 12:
        return jsonify(error="The AI service did not return enough usable flashcards. Please try again."), 502
    flashcards = {"cards": cards}
    get_db().update("materials", material_id, {"flashcards": flashcards})
    return jsonify(flashcards)
