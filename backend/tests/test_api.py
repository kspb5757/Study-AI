import io
import json
import sys
import types
from types import SimpleNamespace

import pytest
from docx import Document
from flask import g

from services.analytics import build_analytics
from services.groq_service import AIError, AIRateLimitError, call_groq_json


def register_user(client, name="Rae", email="rae@example.test", password="correct-horse"):
    response = client.post("/api/auth/register", json={"name": name, "email": email, "password": password})
    assert response.status_code == 201
    return response.get_json()


def auth_header(token):
    return {"Authorization": f"Bearer {token}"}


def test_auth_register_login_me_and_delete_all_user_data(client, app):
    registered = register_user(client)
    token = registered["token"]
    assert registered["user"]["email"] == "rae@example.test"

    login = client.post("/api/auth/login", json={"email": "RAE@example.test", "password": "correct-horse"})
    assert login.status_code == 200
    assert login.get_json()["user"]["id"] == registered["user"]["id"]
    assert client.get("/api/auth/me", headers=auth_header(token)).get_json()["user"]["name"] == "Rae"

    user_id = registered["user"]["id"]
    db = app.extensions["studyai_db"]
    db.add("materials", {"userId": user_id, "title": "Notes"})
    db.add("quizzes", {"userId": user_id, "title": "Quiz"})
    db.add("attempts", {"userId": user_id, "quizId": "q"})
    db.add("schedules", {"userId": user_id, "days": []})
    assert client.delete("/api/auth/me", headers=auth_header(token)).status_code == 204
    assert all(not db.query(collection, userId=user_id) for collection in ("users", "materials", "quizzes", "attempts", "schedules"))
    assert client.get("/api/auth/me", headers=auth_header(token)).status_code == 401


def test_production_database_refuses_default_jwt_secret():
    from app import create_app

    with pytest.raises(RuntimeError, match="JWT_SECRET"):
        create_app({"USE_LOCAL_DB": False, "JWT_SECRET": "dev-only-change-me"})


def test_upload_rejects_unsupported_type(client):
    user = register_user(client)
    response = client.post("/api/materials/upload", headers=auth_header(user["token"]),
                           data={"file": (io.BytesIO(b"hello"), "notes.csv")})
    assert response.status_code == 400
    assert "PDF, DOCX, or TXT" in response.get_json()["error"]


def test_upload_rejects_file_over_configured_limit(client):
    user = register_user(client)
    response = client.post("/api/materials/upload", headers=auth_header(user["token"]),
                           data={"file": (io.BytesIO(b"x" * (1024 * 1024 + 1)), "large.txt")})
    assert response.status_code == 413
    assert "MB" in response.get_json()["error"]


def test_upload_rejects_empty_text_file(client):
    user = register_user(client)
    response = client.post("/api/materials/upload", headers=auth_header(user["token"]),
                           data={"file": (io.BytesIO(b"  \n  "), "empty.txt")})
    assert response.status_code == 400
    assert "no readable text" in response.get_json()["error"].lower()


def test_upload_preserves_unicode_txt_title_and_ascii_storage_name(client, app):
    user = register_user(client)
    response = client.post("/api/materials/upload", headers=auth_header(user["token"]),
                           data={"file": (io.BytesIO("అధ్యయన గమనికలు".encode("utf-8")), "నోట్స్.txt")})
    assert response.status_code == 201
    material = app.extensions["studyai_db"].get("materials", response.get_json()["id"])
    assert response.get_json()["title"] == "నోట్స్"
    assert material["title"] == "నోట్స్"
    assert material["filename"].endswith(".txt")
    assert material["filename"].isascii()
    assert "chunks" not in material


def test_upload_preserves_unicode_docx_title_and_ascii_storage_name(client, app):
    user = register_user(client)
    document_data = io.BytesIO()
    document = Document()
    document.add_paragraph("Physics notes about motion and energy.")
    document.save(document_data)
    document_data.seek(0)
    response = client.post("/api/materials/upload", headers=auth_header(user["token"]),
                           data={"file": (document_data, "物理.docx")})
    assert response.status_code == 201
    material = app.extensions["studyai_db"].get("materials", response.get_json()["id"])
    assert response.get_json()["title"] == "物理"
    assert material["filename"].endswith(".docx")
    assert material["filename"].isascii()
    assert "chunks" not in material


def test_upload_rejects_extracted_text_over_400000_characters(client, monkeypatch):
    user = register_user(client)
    monkeypatch.setattr("routes.materials.extract_text", lambda _file: "x" * 400_001)
    response = client.post("/api/materials/upload", headers=auth_header(user["token"]),
                           data={"file": (io.BytesIO(b"notes"), "notes.txt")})
    assert response.status_code == 413
    assert "400,000 characters" in response.get_json()["error"]


def test_material_ownership_hides_other_users_material(client, app):
    user_a = register_user(client, "A", "a@example.test")
    user_b = register_user(client, "B", "b@example.test")
    material_id = app.extensions["studyai_db"].add("materials", {
        "userId": user_a["user"]["id"], "title": "Private notes", "text": "secret", "topics": [],
    })
    response = client.get(f"/api/materials/{material_id}", headers=auth_header(user_b["token"]))
    assert response.status_code == 404


def test_call_groq_json_retries_with_json_reminder(app, monkeypatch):
    requests = []

    class FakeGroq:
        def __init__(self, **_kwargs):
            self.chat = SimpleNamespace(completions=SimpleNamespace(create=self.create))

        def create(self, **kwargs):
            requests.append(kwargs)
            content = "not json" if len(requests) == 1 else "```json\n{\"ready\": true}\n```"
            return SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(content=content))])

    monkeypatch.setitem(sys.modules, "groq", types.SimpleNamespace(Groq=FakeGroq))
    with app.app_context():
        g.user_id = "json-retry-user"
        assert call_groq_json("system", "prompt") == {"ready": True}
    assert len(requests) == 2
    assert "return valid JSON only" in requests[1]["messages"][1]["content"]


def test_groq_authentication_error_is_actionable_and_not_retried(app, monkeypatch):
    calls = []

    class AuthenticationError(Exception):
        status_code = 401

    class FakeGroq:
        def __init__(self, **_kwargs):
            self.chat = SimpleNamespace(completions=SimpleNamespace(create=self.create))

        def create(self, **_kwargs):
            calls.append(1)
            raise AuthenticationError("Unauthorized")

    monkeypatch.setitem(sys.modules, "groq", types.SimpleNamespace(Groq=FakeGroq))
    with app.app_context():
        g.user_id = "invalid-groq-key-user"
        with pytest.raises(AIError, match="Groq rejected the API key"):
            call_groq_json("system", "prompt")
    assert len(calls) == 1


def test_vertex_is_used_as_fallback_when_groq_fails(app, monkeypatch):
    app.config.update(AI_PROVIDER="groq", VERTEXAI_PROJECT="studyai-test-project")

    class BrokenGroq:
        def __init__(self, **_kwargs):
            self.chat = SimpleNamespace(completions=SimpleNamespace(create=lambda **_kwargs: (_ for _ in ()).throw(TimeoutError())))

    fake_genai = types.ModuleType("google.genai")
    fake_genai.Client = lambda **kwargs: SimpleNamespace(
        models=SimpleNamespace(generate_content=lambda **_args: SimpleNamespace(text="```json\n{\"provider\": \"vertex\"}\n```")))
    fake_types = types.ModuleType("google.genai.types")
    fake_types.GenerateContentConfig = lambda **kwargs: kwargs
    fake_google = types.ModuleType("google")
    fake_google.genai = fake_genai
    monkeypatch.setitem(sys.modules, "groq", types.SimpleNamespace(Groq=BrokenGroq))
    monkeypatch.setitem(sys.modules, "google", fake_google)
    monkeypatch.setitem(sys.modules, "google.genai", fake_genai)
    monkeypatch.setitem(sys.modules, "google.genai.types", fake_types)

    with app.app_context():
        g.user_id = "vertex-fallback-user"
        assert call_groq_json("system", "prompt", retries=0) == {"provider": "vertex"}


def test_quiz_drops_invalid_questions_hides_answers_and_grades(client, app, monkeypatch):
    user = register_user(client)
    material_id = app.extensions["studyai_db"].add("materials", {
        "userId": user["user"]["id"], "title": "Biology", "text": "Plants use light.",
        "topics": [], "summary": None,
    })
    calls = []

    def fake_groq(system, prompt):
        calls.append((system, prompt))
        if system.startswith("Grade every short answer"):
            return {"grades": [{"questionId": "q3", "score": 0.8,
                                "feedback": "You identified the main idea."}]}
        return {"title": "Photosynthesis check", "questions": [
            {"type": "mcq", "question": "Which pigment?", "options": ["Chlorophyll", "Keratin", "Melanin", "Collagen"],
             "answer": "Chlorophyll", "explanation": "Chlorophyll absorbs light.", "topic": "pIGMENTS"},
            {"type": "mcq", "question": "Invalid topic?", "options": ["A", "B", "C", "D"],
             "answer": "A", "explanation": "This topic is not allowed.", "topic": "Unlisted topic"},
            {"type": "true_false", "question": "Plants use light.", "options": [], "answer": "true",
             "explanation": "Light powers photosynthesis.", "topic": "Light"},
            {"type": "short_answer", "question": "What does photosynthesis produce?", "options": [],
             "answer": "Glucose and oxygen", "explanation": "These are the products.", "topic": "Products"},
        ]}

    monkeypatch.setattr("routes.quiz.call_groq_json", fake_groq)
    summary = {"title": "Biology", "summary": "Plants use light.", "keyPoints": [],
               "topics": ["Photosynthesis", "Pigments", "Light", "Products"]}
    monkeypatch.setattr("routes.quiz.create_summary", lambda _material: summary)
    headers = auth_header(user["token"])
    created = client.post("/api/quiz/generate", headers=headers,
                          json={"materialId": material_id, "count": 4,
                                "types": ["mcq", "true_false", "short_answer"]})
    assert created.status_code == 201
    quiz = created.get_json()
    assert [item["id"] for item in quiz["questions"]] == ["q1", "q2", "q3"]
    assert all("answer" not in item and "explanation" not in item for item in quiz["questions"])
    assert [item["topic"] for item in quiz["questions"]] == ["Pigments", "Light", "Products"]
    assert "['Photosynthesis', 'Pigments', 'Light', 'Products']" in calls[0][1]
    material = app.extensions["studyai_db"].get("materials", material_id)
    assert material["topics"] == summary["topics"]
    assert material["summary"] == summary
    quiz_id = quiz["quizId"]
    assert client.get(f"/api/quiz/{quiz_id}", headers=headers).get_json() == quiz

    submitted = client.post(f"/api/quiz/{quiz_id}/submit", headers=headers,
                            json={"answers": {"q1": "chlorophyll", "q2": "TRUE", "q3": "Plants produce glucose."}})
    assert submitted.status_code == 200
    result = submitted.get_json()
    assert (result["score"], result["total"], result["percent"]) == (3, 3, 100)
    assert result["perTopic"] == {"Pigments": {"correct": 1, "total": 1},
                                  "Light": {"correct": 1, "total": 1},
                                  "Products": {"correct": 1, "total": 1}}
    assert result["results"][2]["feedback"] == "You identified the main idea."
    assert sum(system.startswith("Grade every short answer") for system, _prompt in calls) == 1
    attempts = client.get("/api/quiz/attempts", headers=headers).get_json()
    assert attempts[0]["quizId"] == quiz_id


def _submit_short_answers_when_ai_fails(client, app, monkeypatch, error):
    user = register_user(client)
    quiz_id = app.extensions["studyai_db"].add("quizzes", {
        "userId": user["user"]["id"], "title": "Recall", "questions": [
            {"id": "q1", "type": "short_answer", "question": "What does mitochondria produce?",
             "answer": "Mitochondria produce ATP", "explanation": "ATP stores usable energy.", "topic": "Cells"},
            {"id": "q2", "type": "short_answer", "question": "What is photosynthesis output?",
             "answer": "Plants produce glucose and oxygen", "explanation": "These are the products.", "topic": "Plants"},
        ],
    })
    calls = []

    def unavailable(system, _prompt):
        calls.append(system)
        raise error

    monkeypatch.setattr("routes.quiz.call_groq_json", unavailable)
    response = client.post(f"/api/quiz/{quiz_id}/submit", headers=auth_header(user["token"]), json={
        "answers": {"q1": "Mitochondria produce ATP", "q2": "Plants produce glucose and oxygen"},
    })
    return response, calls, app.extensions["studyai_db"], user, quiz_id


def test_quiz_submit_falls_back_when_batch_grading_fails(client, app, monkeypatch):
    response, calls, db, user, quiz_id = _submit_short_answers_when_ai_fails(
        client, app, monkeypatch, AIError("provider unavailable"))
    assert response.status_code == 200
    assert len(calls) == 1
    result = response.get_json()
    assert result["score"] == result["total"] == 2
    assert all(item["correct"] for item in result["results"])
    assert all(item["feedback"] == "Graded by key ideas because the AI service was unavailable"
               for item in result["results"])
    assert db.query("attempts", userId=user["user"]["id"])[0]["quizId"] == quiz_id


def test_quiz_submit_falls_back_when_batch_grading_is_rate_limited(client, app, monkeypatch):
    response, calls, db, user, quiz_id = _submit_short_answers_when_ai_fails(
        client, app, monkeypatch, AIRateLimitError("rate limit reached"))
    assert response.status_code == 200
    assert len(calls) == 1
    assert all(item["feedback"] == "Graded by key ideas because the AI service was unavailable"
               for item in response.get_json()["results"])
    attempts = db.query("attempts", userId=user["user"]["id"])
    assert len(attempts) == 1 and attempts[0]["quizId"] == quiz_id


def test_analytics_aggregates_topic_accuracy_and_weak_topics(client, app):
    user = register_user(client)
    db = app.extensions["studyai_db"]
    owner = user["user"]["id"]
    db.add("attempts", {"userId": owner, "date": "2025-01-01", "title": "First", "percent": 70,
                         "perTopic": {"Algebra": {"correct": 2, "total": 4}, "Geometry": {"correct": 4, "total": 4}}})
    db.add("attempts", {"userId": owner, "date": "2025-01-02", "title": "Second", "percent": 90,
                         "perTopic": {"Algebra": {"correct": 1, "total": 4}}})
    data = client.get("/api/analytics", headers=auth_header(user["token"])).get_json()
    assert data["average"] == 80
    assert [item["date"] for item in data["attempts"]] == ["2025-01-01", "2025-01-02"]
    assert {item["topic"]: item["percent"] for item in data["topicAccuracy"]} == {"Algebra": 38, "Geometry": 100}
    assert data["weakTopics"] == [{"topic": "Algebra", "percent": 38}]
    assert build_analytics([])["weakTopics"] == []


def test_per_user_ai_rate_limit_returns_429_for_ai_route(client, app, monkeypatch):
    user = register_user(client)
    app.config["AI_RATE_LIMIT"] = 1
    material_id = app.extensions["studyai_db"].add("materials", {
        "userId": user["user"]["id"], "title": "Notes", "text": "A B C.",
        "topics": ["A", "B", "C"], "summary": None,
    })

    class FakeGroq:
        def __init__(self, **_kwargs):
            self.chat = SimpleNamespace(completions=SimpleNamespace(create=lambda **kwargs: SimpleNamespace(
                choices=[SimpleNamespace(message=SimpleNamespace(content=json.dumps({
                    "title": "Notes", "summary": "A short summary.",
                    "keyPoints": ["One", "Two", "Three", "Four", "Five"],
                    "topics": ["A", "B", "C"],
                })))])))

    monkeypatch.setitem(sys.modules, "groq", types.SimpleNamespace(Groq=FakeGroq))
    headers = auth_header(user["token"])
    assert client.post(f"/api/materials/{material_id}/summary", headers=headers).status_code == 200
    blocked = client.post(f"/api/materials/{material_id}/summary", headers=headers, json={"force": True})
    assert blocked.status_code == 429
    assert "limit" in blocked.get_json()["error"].lower()
