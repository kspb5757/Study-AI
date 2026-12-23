from flask import Blueprint, g, jsonify, request
from routes.auth import login_required
from routes.materials import owned_material, resolve_mode
from routes.quiz import create_quiz_from_context
from services.db import get_db
from services.groq_service import AIError, AIRateLimitError, call_groq_json
from services.intelligence import topic_overview
from services.materials_store import get_chunks
from services.modes import mode_instructions
from services.retrieval import retrieve
from utils import utc_now

intelligence_bp = Blueprint("intelligence", __name__, url_prefix="/api/intelligence")

@intelligence_bp.get("/overview")
@login_required
def overview(): return jsonify(topic_overview(g.user_id))

@intelligence_bp.post("/remediate")
@login_required
def remediate():
    body = request.get_json(silent=True) or {}; topic = str(body.get("topic", "")).strip()
    material = owned_material(body.get("materialId")) if body.get("materialId") else None
    if not material:
        material = next((item for item in get_db().query("materials", userId=g.user_id) if topic.casefold() in {str(t).casefold() for t in item.get("topics", [])}), None)
    matching = [a for a in get_db().query("attempts", userId=g.user_id) if topic in (a.get("perTopic") or {})]
    if not material or topic.casefold() not in {str(t).casefold() for t in material.get("topics", [])} or not matching:
        return jsonify(error="Take a quiz on this topic first."), 400
    mode, error = resolve_mode(body)
    if error: return jsonify(error=error), 400
    matching.sort(key=lambda item: item.get("date", "")); latest = matching[-1]["perTopic"][topic]
    baseline = round(latest.get("correct", 0) * 100 / max(1, latest.get("total", 1)))
    earlier = []
    for attempt in matching:
        for question in (get_db().get("quizzes", attempt.get("quizId")) or {}).get("questions", []):
            if question.get("topic") == topic: earlier.append(question.get("question", ""))
    prior = [r for r in get_db().query("remediations", userId=g.user_id) if r.get("topic") == topic and r.get("materialId") == material["id"]]
    if prior and body.get("force") is not True:
        prior.sort(key=lambda item: item.get("createdAt", ""), reverse=True)
        latest_saved = prior[0]
        saved_quiz = get_db().get("quizzes", latest_saved.get("quizId"))
        return jsonify({
            "id": latest_saved["id"],
            "quiz": {"quizId": latest_saved.get("quizId"), "title": (saved_quiz or {}).get("title", f"{topic} remediation"), "questions": (saved_quiz or {}).get("questions", [])},
            "explanation": latest_saved.get("explanation"),
            "baselinePercent": latest_saved.get("baselinePercent", baseline),
            "attempt": latest_saved.get("attempt", len(prior)),
            "reused": True,
        }), 200
    chunks = retrieve(get_chunks(material["id"]), topic, top_k=6)
    context = "\n\n".join(f"[Page {chunk.get('page', '?')}] {chunk.get('text', '')}" for chunk in chunks)
    simplicity = " Use an even simpler explanation than before and a new analogy." if len(prior) >= 1 else ""
    quiz = None
    try:
        raw = call_groq_json(
            "Use ONLY the supplied chunks. Return simplifiedExplanation, keyPoints (3 to 6 concise strings), example, commonMistakes (array), citing page numbers.",
            f"Mode: {mode}. {mode_instructions(mode)}{simplicity}\nTopic: {topic}\nSOURCE:\n{context}",
        )
        explanation = {
            "simplifiedExplanation": str(raw.get("simplifiedExplanation", "")),
            "keyPoints": [str(x) for x in (raw.get("keyPoints") or []) if str(x).strip()],
            "example": str(raw.get("example", "")),
            "commonMistakes": [str(x) for x in raw.get("commonMistakes", [])],
            "citations": [{"page": c.get("page")} for c in chunks],
        }
        quiz = create_quiz_from_context([material["id"]], context, [topic], count=5, mode=mode, title_fallback=f"{topic} remediation", excluded_questions=earlier, forced_topic=topic)
    except Exception as exc:
        if quiz: get_db().delete("quizzes", quiz["quizId"])
        return jsonify(error=str(exc) or "The AI service failed."), 502
    remediation_id = get_db().add("remediations", {"userId": g.user_id, "topic": topic, "materialId": material["id"], "baselinePercent": baseline, "explanation": explanation, "quizId": quiz["quizId"], "attempt": len(prior) + 1, "status": "started", "createdAt": utc_now()})
    get_db().update("quizzes", quiz["quizId"], {"remediationId": remediation_id})
    return jsonify({"id": remediation_id, "quiz": quiz, "explanation": explanation, "baselinePercent": baseline, "attempt": len(prior) + 1}), 201

def public(row): return {key: value for key, value in row.items() if key != "userId"}

@intelligence_bp.get("/remediations")
@login_required
def list_remediations(): return jsonify([public(row) for row in get_db().query("remediations", userId=g.user_id)])

@intelligence_bp.get("/remediations/<remediation_id>")
@login_required
def get_remediation(remediation_id):
    row = get_db().get("remediations", remediation_id)
    if not row or row.get("userId") != g.user_id: return jsonify(error="Remediation not found."), 404
    return jsonify(public(row))
