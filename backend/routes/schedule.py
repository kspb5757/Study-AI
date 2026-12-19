from datetime import date

from flask import Blueprint, g, jsonify, request

from routes.auth import login_required
from services.analytics import get_user_analytics
from services.db import get_db
from services.scheduler import build_schedule
from utils import utc_now

schedule_bp = Blueprint("schedule", __name__, url_prefix="/api/schedule")


@schedule_bp.post("/generate")
@login_required
def create_schedule():
    body = request.get_json(silent=True) or {}
    material_ids = body.get("materialIds")
    if not isinstance(material_ids, list) or not material_ids or any(not isinstance(item, str) or not item for item in material_ids):
        return jsonify(error="Choose at least one material for your study plan."), 400
    material_ids = list(dict.fromkeys(material_ids))
    try:
        exam_date = date.fromisoformat(body.get("examDate", ""))
        hours_per_day = float(body.get("hoursPerDay"))
    except (TypeError, ValueError):
        return jsonify(error="Enter a valid future exam date and study hours."), 400
    if exam_date <= date.today():
        return jsonify(error="Choose an exam date in the future."), 400
    if hours_per_day <= 0 or hours_per_day > 16:
        return jsonify(error="Choose between 0 and 16 study hours per day."), 400

    materials = [get_db().get("materials", material_id) for material_id in dict.fromkeys(material_ids)]
    if any(not material or material.get("userId") != g.user_id for material in materials):
        return jsonify(error="One or more selected materials could not be found."), 404
    topics = list(dict.fromkeys(topic.strip() for material in materials
                                for topic in (material.get("topics") or []) if isinstance(topic, str) and topic.strip()))
    if not topics:
        return jsonify(error="Generate a summary for a selected material before creating a study plan."), 400
    analytics = get_user_analytics(get_db(), g.user_id)
    accuracy = {item["topic"]: item["percent"] for item in analytics["topicAccuracy"]}
    try:
        days = build_schedule(topics, exam_date, hours_per_day, accuracy)
    except ValueError as error:
        return jsonify(error=str(error)), 400

    schedule_id = get_db().add("schedules", {"userId": g.user_id, "createdAt": utc_now(),
        "examDate": exam_date.isoformat(), "materialIds": material_ids, "days": days})
    return jsonify({"id": schedule_id, "days": days}), 201


@schedule_bp.get("")
@login_required
def latest_schedule():
    schedules = get_db().query("schedules", userId=g.user_id)
    schedules.sort(key=lambda item: item.get("createdAt", ""), reverse=True)
    if not schedules:
        return jsonify(None)
    return jsonify({"id": schedules[0]["id"], "days": schedules[0].get("days", [])})


@schedule_bp.post("/<schedule_id>/toggle")
@login_required
def toggle_session(schedule_id):
    schedule = get_db().get("schedules", schedule_id)
    if not schedule or schedule.get("userId") != g.user_id:
        return jsonify(error="Study plan not found."), 404
    body = request.get_json(silent=True) or {}
    try:
        day_index, session_index = int(body["dayIndex"]), int(body["sessionIndex"])
        session = schedule["days"][day_index]["sessions"][session_index]
    except (KeyError, TypeError, ValueError, IndexError):
        return jsonify(error="That study session could not be found."), 400
    session["done"] = not session.get("done", False)
    get_db().update("schedules", schedule_id, {"days": schedule["days"]})
    return jsonify(done=session["done"])
