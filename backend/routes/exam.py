"""Exam readiness prediction routes."""

from datetime import date

from flask import Blueprint, g, jsonify, request

from routes.auth import login_required
from services.db import get_db
from services.groq_service import call_groq_json
from services.readiness import compute_readiness, fallback_explanation
from utils import utc_now

exam_bp = Blueprint("exam", __name__, url_prefix="/api/exam")


def _explain_readiness(prediction):
    """Request 2-3 plain-language sentences explaining the exact computed numbers."""
    if not prediction.get("hasEnoughData"):
        return fallback_explanation(prediction)
    summary_numbers = {
        "readiness": prediction["readiness"],
        "label": prediction["label"],
        "performance": prediction["components"]["performance"],
        "coverage": prediction["components"]["coverage"],
        "revision": prediction["components"]["revision"],
        "hoursNeeded": prediction["hoursNeeded"],
        "hoursAvailable": prediction["hoursAvailable"],
        "timePressure": prediction["timePressure"],
        "subjects": [
            {"subject": row["subject"], "performance": row["performance"], "status": row["status"]}
            for row in prediction["subjects"]
        ],
    }
    try:
        response = call_groq_json(
            "Explain the student's estimated exam readiness in 2 to 3 plain, encouraging sentences. "
            "Use the exact numbers provided. Do NOT change, recalculate, or invent any numbers. "
            "Never guarantee exam results. Return JSON: {\"explanation\": \"...\"}.",
            f"NUMBERS:\n{summary_numbers}",
        )
        text = str(response.get("explanation", "")).strip()
        if text:
            return text
    except Exception:
        # AI explanation never blocks or alters the deterministic estimate.
        pass
    return fallback_explanation(prediction)


@exam_bp.post("/predict")
@login_required
def predict_readiness():
    body = request.get_json(silent=True) or {}
    try:
        exam_date = date.fromisoformat(str(body.get("examDate", "")))
        hours_per_day = float(body.get("hoursPerDay"))
    except (TypeError, ValueError):
        return jsonify(error="Enter a valid future exam date and study hours per day."), 400
    if exam_date <= date.today():
        return jsonify(error="Choose an exam date in the future."), 400
    if hours_per_day <= 0 or hours_per_day > 16:
        return jsonify(error="Choose between 0 and 16 study hours per day."), 400

    subjects = body.get("subjects")
    if subjects is not None and (not isinstance(subjects, list) or any(not isinstance(s, str) for s in subjects)):
        return jsonify(error="subjects must be a list of strings."), 400
    completed_topics = body.get("completedTopics") or []
    if not isinstance(completed_topics, list) or any(not isinstance(t, str) for t in completed_topics):
        return jsonify(error="completedTopics must be a list of strings."), 400

    db = get_db()
    materials = db.query("materials", userId=g.user_id)
    attempts = db.query("attempts", userId=g.user_id)
    schedules = db.query("schedules", userId=g.user_id)
    schedules.sort(key=lambda item: item.get("createdAt", ""), reverse=True)
    latest_schedule = schedules[0] if schedules else None

    try:
        prediction = compute_readiness(
            materials=materials,
            attempts=attempts,
            latest_schedule=latest_schedule,
            exam_date=exam_date,
            hours_per_day=hours_per_day,
            subjects_filter=subjects,
            completed_topics=completed_topics,
        )
    except ValueError as error:
        return jsonify(error=str(error)), 400

    explanation = _explain_readiness(prediction)
    record = {
        "userId": g.user_id,
        "createdAt": utc_now(),
        "examDate": exam_date.isoformat(),
        "hoursPerDay": hours_per_day,
        "subjectsFilter": subjects or [],
        "completedTopics": completed_topics,
        **prediction,
        "explanation": explanation,
    }
    plan_id = db.add("exam_plans", record)
    saved = db.get("exam_plans", plan_id)
    return jsonify({key: val for key, val in saved.items() if key != "userId"}), 201


@exam_bp.get("/latest")
@login_required
def latest_exam_plan():
    plans = get_db().query("exam_plans", userId=g.user_id)
    plans.sort(key=lambda item: item.get("createdAt", ""), reverse=True)
    if not plans:
        return jsonify(None)
    return jsonify({key: val for key, val in plans[0].items() if key != "userId"})
