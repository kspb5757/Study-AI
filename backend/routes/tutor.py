"""Document-grounded AI tutor routes ("Ask your document")."""

import re

from flask import Blueprint, g, jsonify, request

from routes.auth import login_required
from routes.materials import owned_material, resolve_mode
from routes.quiz import create_quiz_from_context
from services.db import get_db
from services.groq_service import AIError, AIRateLimitError, build_context, call_groq_json
from services.materials_store import get_chunks, get_pages, page_label
from services.modes import mode_instructions
from services.retrieval import make_snippet, retrieve
from utils import utc_now

tutor_bp = Blueprint("tutor", __name__, url_prefix="/api/tutor")

MAX_HISTORY_TURNS = 6
MAX_PAGE_RANGE = 10
MAX_CHAPTER_PAGES = 6

_GENERATE_QUESTIONS_RE = re.compile(
    r"\b(?:generate|create|make|quiz\s+me\s+(?:on|from))\s+"
    r"(?:(\d+)\s+)?(?:questions?\s+(?:from|for|on)\s+)?"
    r"(?:pages?|sections?)\s+(\d+)(?:\s*(?:-|–|to)\s*(\d+))?\b",
    re.IGNORECASE,
)
_PAGE_REF_RE = re.compile(
    r"\b(?:pages?|sections?)\s+(\d+)(?:\s*(?:-|–|to)\s*(\d+))?\b",
    re.IGNORECASE,
)
_CHAPTER_RE = re.compile(r"\bchapter\s+(\d+)\b", re.IGNORECASE)
_FOLLOWUP_RE = re.compile(
    r"\b(?:explain this topic|explain it|simplify|simpler|explain again|more detail|elaborate)\b",
    re.IGNORECASE,
)


def _page_kind(material):
    kind = material.get("pageKind")
    if kind in {"page", "section"}:
        return kind
    return "page" if str(material.get("filename", "")).lower().endswith(".pdf") else "section"


def _cite_tag(page, kind):
    return f"[section {page}]" if kind == "section" else f"[p. {page}]"


def _to_spoken_text(text):
    """Strip markdown, citation tags, and symbols for natural browser TTS playback."""
    cleaned = str(text or "")
    cleaned = re.sub(r"\[([^\]]+)\]\([^)]+\)", r"\1", cleaned)
    cleaned = re.sub(r"\[(?:p\.\s*\d+|section\s*\d+)\]", "", cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r"```.*?```", " ", cleaned, flags=re.DOTALL)
    cleaned = re.sub(r"[`*_~#|]+", "", cleaned)
    cleaned = re.sub(r"(?m)^\s*(?:[-*+]|\d+[.)])\s+", "", cleaned)
    cleaned = cleaned.replace("%", " percent").replace("&", " and ").replace("=", " equals ")
    cleaned = re.sub(r"\s+([.,!?;:])", r"\1", cleaned)
    cleaned = re.sub(r"\s+", " ", cleaned)
    return cleaned.strip()


def _owned_conversation(conversation_id):
    convo = get_db().get("conversations", conversation_id)
    if not convo or convo.get("userId") != g.user_id:
        return None
    return convo


def _find_chapter_pages(material_id, chapter_num):
    pages = get_pages(material_id)
    heading_re = re.compile(
        rf"^\s*(?:chapter\s+{chapter_num}\b|{chapter_num}\.\s+\S)",
        re.IGNORECASE | re.MULTILINE,
    )
    start_page = None
    for entry in pages:
        if heading_re.search(entry.get("text", "")):
            start_page = entry["page"]
            break
    if start_page is None:
        return []
    end_page = start_page + MAX_CHAPTER_PAGES - 1
    return [entry for entry in pages if start_page <= entry["page"] <= end_page]


def _previous_cited_pages(turns):
    for turn in reversed(turns):
        citations = turn.get("citations") or []
        pages = []
        for item in citations:
            page = item.get("page")
            if isinstance(page, int) and not isinstance(page, bool) and page not in pages:
                pages.append(page)
        if pages:
            return pages
    return []


def _parse_page_range(start_str, end_str):
    start_page = int(start_str)
    end_page = int(end_str) if end_str else start_page
    if start_page > end_page:
        start_page, end_page = end_page, start_page
    end_page = min(end_page, start_page + MAX_PAGE_RANGE - 1)
    return start_page, end_page


def _save_turn(conversation, material_id, turn):
    db = get_db()
    turns = list(conversation.get("turns") or []) if conversation else []
    turns.append(turn)
    turns = turns[-MAX_HISTORY_TURNS:]
    now = utc_now()
    if conversation:
        db.update("conversations", conversation["id"], {"turns": turns, "updatedAt": now})
        return conversation["id"]
    return db.add("conversations", {
        "userId": g.user_id,
        "materialId": material_id,
        "turns": turns,
        "createdAt": now,
        "updatedAt": now,
    })


def _validate_citation_pages(raw_pages, supplied_pages):
    if not isinstance(raw_pages, list):
        return []
    valid = []
    seen = set()
    for value in raw_pages:
        if isinstance(value, bool):
            continue
        if isinstance(value, int):
            page_num = value
        elif isinstance(value, str) and value.strip().isdigit():
            page_num = int(value.strip())
        else:
            continue
        if page_num in supplied_pages and page_num not in seen:
            seen.add(page_num)
            valid.append(page_num)
    return valid


def _handle_generate_questions_intent(material, question, match, mode, conversation, kind, style=""):
    count_str, start_str, end_str = match.groups()
    count = int(count_str) if count_str else 5
    count = max(1, min(15, count))
    start_page, end_page = _parse_page_range(start_str, end_str)
    pages = get_pages(material["id"], start_page, end_page)
    range_label = (
        page_label(start_page, kind)
        if start_page == end_page
        else f"{page_label(start_page, kind)}–{end_page}"
    )

    if not pages:
        answer = f"I could not find {range_label} in your document."
        turn = {
            "question": question,
            "answer": answer,
            "citations": [],
            "grounded": False,
            "mode": mode,
            "createdAt": utc_now(),
        }
        convo_id = _save_turn(conversation, material["id"], turn)
        payload = {
            "answer": answer,
            "citations": [],
            "grounded": False,
            "conversationId": convo_id,
            "pageKind": kind,
        }
        if style == "spoken":
            payload["spokenText"] = _to_spoken_text(answer)
        return jsonify(payload)

    allowed_topics = [
        str(topic).strip() for topic in (material.get("topics") or []) if str(topic).strip()
    ] or [material.get("title") or "Document review"]
    context = build_context([entry["text"] for entry in pages], limit=12000)
    try:
        quiz = create_quiz_from_context(
            [material["id"]],
            context,
            allowed_topics,
            count=count,
            types=["mcq", "true_false", "short_answer"],
            mode=mode,
            title_fallback=f"{material.get('title', 'Study')} · {range_label}",
        )
    except AIRateLimitError as error:
        return jsonify(error=str(error)), 429
    except AIError as error:
        return jsonify(error=str(error)), 502

    citations = [
        {"page": entry["page"], "snippet": make_snippet(entry["text"], question)}
        for entry in pages
    ]
    answer = f"I generated a {len(quiz['questions'])}-question quiz from {range_label} {_cite_tag(pages[0]['page'], kind)}."
    turn = {
        "question": question,
        "answer": answer,
        "citations": citations,
        "grounded": True,
        "mode": mode,
        "quizId": quiz["quizId"],
        "createdAt": utc_now(),
    }
    convo_id = _save_turn(conversation, material["id"], turn)
    payload = {
        "answer": answer,
        "citations": citations,
        "grounded": True,
        "conversationId": convo_id,
        "quiz": quiz,
        "pageKind": kind,
    }
    if style == "spoken":
        payload["spokenText"] = _to_spoken_text(answer)
    return jsonify(payload)


def _select_passages(material_id, question, previous_turns):
    """Choose passages using intent shortcuts before falling back to BM25."""
    page_match = _PAGE_REF_RE.search(question)
    if page_match:
        start_page, end_page = _parse_page_range(page_match.group(1), page_match.group(2))
        return get_pages(material_id, start_page, end_page), "page_range"

    chapter_match = _CHAPTER_RE.search(question)
    if chapter_match:
        chapter_pages = _find_chapter_pages(material_id, int(chapter_match.group(1)))
        if chapter_pages:
            return chapter_pages, "chapter"
        return [], "chapter_missing"

    if _FOLLOWUP_RE.search(question) and previous_turns:
        cited_pages = _previous_cited_pages(previous_turns)
        if cited_pages:
            passages = []
            for page_num in cited_pages:
                passages.extend(get_pages(material_id, page_num, page_num))
            if passages:
                return passages, "followup_citations"

    chunks = get_chunks(material_id)
    top_chunks = retrieve(chunks, question, top_k=5)
    return [{"page": int(c.get("page", 1)), "text": c.get("text", "")} for c in top_chunks], "bm25"


@tutor_bp.post("/ask")
@login_required
def ask_tutor():
    body = request.get_json(silent=True) or {}
    material_id = body.get("materialId")
    question = str(body.get("question", "")).strip()
    if not material_id or not isinstance(material_id, str):
        return jsonify(error="Choose a study material first."), 400
    if not question:
        return jsonify(error="Enter a question for your document."), 400

    material = owned_material(material_id)
    if not material:
        return jsonify(error="Material not found."), 404

    mode, mode_error = resolve_mode(body)
    if mode_error:
        return jsonify(error=mode_error), 400

    conversation_id = body.get("conversationId")
    conversation = None
    if conversation_id:
        if not isinstance(conversation_id, str):
            return jsonify(error="Invalid conversationId."), 400
        conversation = _owned_conversation(conversation_id)
        if not conversation or conversation.get("materialId") != material_id:
            return jsonify(error="Conversation not found."), 404

    kind = _page_kind(material)
    allow_general = body.get("allowGeneral") is True
    style = str(body.get("style") or "").strip().lower()
    if not style and "simplify" in question.lower():
        style = "simplify"

    quiz_match = _GENERATE_QUESTIONS_RE.search(question)
    if quiz_match:
        return _handle_generate_questions_intent(material, question, quiz_match, mode, conversation, kind, style=style)

    previous_turns = list(conversation.get("turns") or [])[-MAX_HISTORY_TURNS:] if conversation else []
    passages, intent = _select_passages(material_id, question, previous_turns)

    if not passages:
        not_found = (
            "That chapter heading could not be found in your document."
            if intent == "chapter_missing"
            else "I could not find relevant passages for that question in your document."
        )
        turn = {
            "question": question,
            "answer": not_found,
            "citations": [],
            "grounded": False,
            "mode": mode,
            "createdAt": utc_now(),
        }
        convo_id = _save_turn(conversation, material_id, turn)
        payload = {
            "answer": not_found,
            "citations": [],
            "grounded": False,
            "conversationId": convo_id,
            "pageKind": kind,
        }
        if style == "spoken":
            payload["spokenText"] = _to_spoken_text(not_found)
        return jsonify(payload)

    supplied_pages = {int(entry["page"]) for entry in passages}
    page_texts = {}
    formatted_passages = []
    for entry in passages:
        page_num = int(entry["page"])
        text = entry.get("text", "").strip()
        if not text:
            continue
        page_texts[page_num] = f"{page_texts[page_num]}\n\n{text}" if page_num in page_texts else text
        formatted_passages.append(f"PASSAGE ({page_label(page_num, kind)}):\n{text}")

    citation_example = "[section N]" if kind == "section" else "[p. N]"
    grounding_rule = (
        "If the passages do not contain the answer, set grounded=false and start your answer "
        "with exactly \"This is not in your document:\" before briefly explaining from general knowledge."
        if allow_general
        else "If the passages do not contain the answer, set grounded=false, return citationPages=[], "
        "and say plainly that this is not in the document. NEVER fill gaps from general knowledge."
    )
    style_note = ""
    if style == "spoken":
        style_note = (
            " Format for spoken audio: answer in 2 to 5 short sentences of plain text only. "
            "Do NOT use markdown, bullet lists, tables, asterisks, headings, or symbols. "
            "Spell out numbers and units for natural speech."
        )
    elif style == "simplify":
        style_note = " Simplify your explanation using plain language and a quick concrete example."
    elif style:
        style_note = f" Response style: {style}."

    system_prompt = (
        "You are a careful document tutor. Answer ONLY using the supplied passages. "
        f"Cite every claim using {citation_example} matching the passage labels. "
        f"{grounding_rule} "
        f"{mode_instructions(mode)}{style_note} "
        "Return a JSON object with keys: answer (string), citationPages (array of integers), grounded (boolean)."
    )

    history_block = ""
    if previous_turns:
        history_lines = []
        for idx, turn in enumerate(previous_turns, start=1):
            cited = ", ".join(_cite_tag(item["page"], kind) for item in (turn.get("citations") or []))
            history_lines.append(
                f"Turn {idx} Student: {turn.get('question', '')}\n"
                f"Turn {idx} Tutor ({cited or 'no citations'}): {turn.get('answer', '')}"
            )
        history_block = "CONVERSATION HISTORY:\n" + "\n".join(history_lines) + "\n\n"

    passages_block = "\n\n".join(formatted_passages)[:14000]
    user_prompt = f"{history_block}DOCUMENT PASSAGES:\n{passages_block}\n\nSTUDENT QUESTION:\n{question}"

    try:
        result = call_groq_json(system_prompt, user_prompt)
    except AIRateLimitError as error:
        return jsonify(error=str(error)), 429
    except AIError as error:
        return jsonify(error=str(error)), 502

    answer = str(result.get("answer", "")).strip() or "I could not find the answer in your document."
    grounded = bool(result.get("grounded", False))
    valid_pages = _validate_citation_pages(result.get("citationPages", []), supplied_pages)
    if allow_general and not grounded and not answer.startswith("This is not in your document:"):
        answer = f"This is not in your document: {answer}"

    citations = [
        {"page": page_num, "snippet": make_snippet(page_texts.get(page_num, ""), question)}
        for page_num in valid_pages
    ]
    turn = {
        "question": question,
        "answer": answer,
        "citations": citations,
        "grounded": grounded,
        "mode": mode,
        "createdAt": utc_now(),
    }
    convo_id = _save_turn(conversation, material_id, turn)
    payload = {
        "answer": answer,
        "citations": citations,
        "grounded": grounded,
        "conversationId": convo_id,
        "pageKind": kind,
    }
    if style == "spoken":
        payload["spokenText"] = _to_spoken_text(answer)
    return jsonify(payload)


@tutor_bp.get("/conversations/<conversation_id>")
@login_required
def get_conversation(conversation_id):
    conversation = _owned_conversation(conversation_id)
    if not conversation:
        return jsonify(error="Conversation not found."), 404
    material = get_db().get("materials", conversation.get("materialId"))
    return jsonify(
        id=conversation["id"],
        materialId=conversation.get("materialId"),
        pageKind=_page_kind(material) if material else "page",
        turns=conversation.get("turns") or [],
        createdAt=conversation.get("createdAt"),
        updatedAt=conversation.get("updatedAt"),
    )


@tutor_bp.delete("/conversations/<conversation_id>")
@login_required
def delete_conversation(conversation_id):
    conversation = _owned_conversation(conversation_id)
    if not conversation:
        return jsonify(error="Conversation not found."), 404
    get_db().delete("conversations", conversation_id)
    return "", 204
