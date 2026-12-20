from datetime import date, timedelta

from services.readiness import (
    DISCLAIMER,
    NOT_ENOUGH_DATA,
    classify_status,
    compute_readiness,
    compute_time_pressure,
    readiness_band,
)
from services.scheduler import REVISION_TASK


def auth_header(token):
    return {"Authorization": f"Bearer {token}"}


def register_user(client, name="Rae", email="rae@example.test", password="correct-horse"):
    response = client.post("/api/auth/register", json={"name": name, "email": email, "password": password})
    assert response.status_code == 201
    return response.get_json()


def test_readiness_formula_with_fixed_inputs():
    today = date(2026, 12, 20)
    exam_date = date(2026, 12, 25)  # 5 days
    materials = [
        {"title": "Biology", "subject": "Biology", "topics": ["Cells", "Mitosis", "Osmosis", "DNA"]},
    ]
    # Measured topics: Cells (80%), Mitosis (40%) => performance = 60%
    # Covered topics: Cells, Mitosis (attempted) + Osmosis (completed) = 3/4 => coverage = 75%
    attempts = [
        {"date": "2026-12-18", "perTopic": {"Cells": {"correct": 4, "total": 5}, "Mitosis": {"correct": 2, "total": 5}}},
    ]
    # Revision up to today: 1 done / 2 planned => revision = 50%
    # Future day (2026-12-21) must be excluded.
    schedule = {
        "days": [
            {"date": "2026-12-20", "sessions": [{"done": True}, {"done": False}]},
            {"date": "2026-12-21", "sessions": [{"done": False}, {"done": False}]},
        ]
    }
    result = compute_readiness(
        materials, attempts, schedule, exam_date, hours_per_day=1,
        completed_topics=["Osmosis"], today=today,
    )
    # 0.5*60 + 0.3*75 + 0.2*50 = 30 + 22.5 + 10 = 62.5 -> round(62.5) = 62 (banker's rounding)
    assert result["hasEnoughData"] is True
    assert result["readiness"] == round(0.5 * 60 + 0.3 * 0.75 * 100 + 0.2 * 0.5 * 100)
    assert result["label"] == "Moderate"
    assert result["components"] == {"performance": 60, "coverage": 75, "revision": 50}
    assert result["disclaimer"] == DISCLAIMER
    # Uncovered = [DNA] (1h); weak = [Mitosis] (1.5h) => 2.5h needed vs 5.0h available
    assert result["hoursNeeded"] == 2.5
    assert result["hoursAvailable"] == 5.0
    assert result["timePressure"] == "comfortable"

    # Completed topic "Osmosis" must appear ONLY in revision days.
    for day in result["plan"]:
        if not day["revision"]:
            assert all(s["topic"] != "Osmosis" for s in day["sessions"])
    revision_sessions = [s for day in result["plan"] if day["revision"] for s in day["sessions"]]
    assert any(s["topic"] == "Osmosis" and s["task"] == REVISION_TASK for s in revision_sessions)


def test_status_rules_order_and_band_edges():
    # Status rule order: Strong (>=80), Weak (<50), Improving (+10 over earlier), Needs revision
    assert classify_status(80, [20, 90, 95]) == "Strong"
    assert classify_status(49, [10, 40, 60]) == "Weak"
    # Earlier = 40, latest two = (45 + 50)/2 = 47.5 => +7.5 < 10 => Needs revision
    assert classify_status(60, [40, 45, 50]) == "Needs revision"
    # Earlier = 40, latest two = (50 + 60)/2 = 55 => +15 >= 10 => Improving
    assert classify_status(60, [40, 50, 60]) == "Improving"
    # Earlier = 50, latest two = (55 + 60)/2 = 57.5 => +7.5 < 10 => Needs revision
    assert classify_status(60, [50, 55, 60]) == "Needs revision"

    # Band edges: <40 Low, 40-69 Moderate, >=70 Good
    assert readiness_band(None) == NOT_ENOUGH_DATA
    assert readiness_band(39) == "Low"
    assert readiness_band(40) == "Moderate"
    assert readiness_band(69) == "Moderate"
    assert readiness_band(70) == "Good"

    # Time pressure edges
    assert compute_time_pressure(10, 12) == "comfortable"
    assert compute_time_pressure(10, 11.9) == "tight"
    assert compute_time_pressure(10, 10) == "tight"
    assert compute_time_pressure(10, 9.9) == "insufficient"


def test_no_data_returns_not_enough_data_yet():
    today = date(2026, 12, 20)
    exam_date = date(2026, 12, 28)
    materials = [{"title": "Chemistry", "subject": "Chemistry", "topics": ["Atoms", "Bonds"]}]
    result = compute_readiness(materials, [], None, exam_date, hours_per_day=2, today=today)
    assert result["hasEnoughData"] is False
    assert result["readiness"] is None
    assert result["label"] == NOT_ENOUGH_DATA
    assert result["disclaimer"] == DISCLAIMER


def test_patch_material_subject_and_exam_predict_latest_endpoints(client, app, monkeypatch):
    user_a = register_user(client, "A", "a@example.test")
    user_b = register_user(client, "B", "b@example.test")
    headers_a = auth_header(user_a["token"])
    db = app.extensions["studyai_db"]
    material_id = db.add("materials", {
        "userId": user_a["user"]["id"],
        "title": "Chapter 1 Notes",
        "filename": "ch1.txt",
        "preview": "Intro",
        "pageCount": 1,
        "pageKind": "section",
        "topics": ["Thermodynamics", "Entropy"],
    })
    db.add("attempts", {
        "userId": user_a["user"]["id"],
        "date": date.today().isoformat(),
        "title": "Thermo quiz",
        "percent": 85,
        "perTopic": {"Thermodynamics": {"correct": 17, "total": 20}},
    })

    # Ownership check on PATCH /materials/:id
    assert client.patch(
        f"/api/materials/{material_id}", headers=auth_header(user_b["token"]), json={"subject": "Hacked"}
    ).status_code == 404

    # Invalid subject rejected
    assert client.patch(f"/api/materials/{material_id}", headers=headers_a, json={"subject": "  "}).status_code == 400

    # Valid subject update persists
    patched = client.patch(f"/api/materials/{material_id}", headers=headers_a, json={"subject": "Physics"})
    assert patched.status_code == 200
    assert patched.get_json()["subject"] == "Physics"
    assert client.get(f"/api/materials/{material_id}", headers=headers_a).get_json()["subject"] == "Physics"

    # Latest before predict is None
    assert client.get("/api/exam/latest", headers=headers_a).get_json() is None

    # Mock AI explanation failure -> deterministic fallback still succeeds and preserves numbers.
    monkeypatch.setattr("routes.exam.call_groq_json", lambda _s, _p: (_ for _ in ()).throw(RuntimeError("down")))
    future_date = (date.today() + timedelta(days=5)).isoformat()
    res = client.post("/api/exam/predict", headers=headers_a, json={
        "examDate": future_date,
        "hoursPerDay": 2,
        "completedTopics": [],
    })
    assert res.status_code == 201
    data = res.get_json()
    assert data["disclaimer"] == DISCLAIMER
    assert data["subjects"][0]["subject"] == "Physics"
    assert data["subjects"][0]["status"] == "Strong"
    assert f"{data['readiness']}%" in data["explanation"]

    latest = client.get("/api/exam/latest", headers=headers_a)
    assert latest.status_code == 200
    assert latest.get_json()["id"] == data["id"]
    assert db.query("exam_plans", userId=user_a["user"]["id"])
