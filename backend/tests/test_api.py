import io
import json
import sys
import types
from types import SimpleNamespace

import pytest
from docx import Document
from flask import g

from services.analytics import build_analytics
from services.db import COLLECTIONS
from services.extractor import extract_text
from services.groq_service import AIError, AIRateLimitError, call_groq_json
from services.materials_store import full_text, get_chunks, get_pages, page_label
from services.modes import DEFAULT_MODE, MODES, mode_instructions


def _make_pdf(page_texts):
    """Build a minimal valid multi-page PDF containing extractable Helvetica text."""
    objects = []

    def add_obj(body):
        objects.append(body)
        return len(objects)

    catalog_id = add_obj("")
    pages_id = add_obj("")
    font_id = add_obj("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>")
    page_ids = []
    for text in page_texts:
        escaped = text.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
        stream = f"BT /F1 12 Tf 72 720 Td ({escaped}) Tj ET".encode("latin-1")
        content_id = add_obj(
            f"<< /Length {len(stream)} >>\nstream\n{stream.decode('latin-1')}\nendstream"
        )
        page_id = add_obj(
            f"<< /Type /Page /Parent {pages_id} 0 R /MediaBox [0 0 612 792] "
            f"/Resources << /Font << /F1 {font_id} 0 R >> >> /Contents {content_id} 0 R >>"
        )
        page_ids.append(page_id)

    kids = " ".join(f"{pid} 0 R" for pid in page_ids)
    objects[catalog_id - 1] = f"<< /Type /Catalog /Pages {pages_id} 0 R >>"
    objects[pages_id - 1] = f"<< /Type /Pages /Kids [{kids}] /Count {len(page_ids)} >>"

    out = bytearray(b"%PDF-1.4\n")
    offsets = [0]
    for idx, body in enumerate(objects, start=1):
        offsets.append(len(out))
        out.extend(f"{idx} 0 obj\n{body}\nendobj\n".encode("latin-1"))
    xref_pos = len(out)
    out.extend(f"xref\n0 {len(objects) + 1}\n0000000000 65535 f \n".encode("latin-1"))
    for offset in offsets[1:]:
        out.extend(f"{offset:010d} 00000 n \n".encode("latin-1"))
    out.extend(
        f"trailer\n<< /Size {len(objects) + 1} /Root {catalog_id} 0 R >>\n"
        f"startxref\n{xref_pos}\n%%EOF\n".encode("latin-1")
    )
    return bytes(out)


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
    assert registered["user"]["learningMode"] == DEFAULT_MODE

    login = client.post("/api/auth/login", json={"email": "RAE@example.test", "password": "correct-horse"})
    assert login.status_code == 200
    assert login.get_json()["user"]["id"] == registered["user"]["id"]
    assert login.get_json()["user"]["learningMode"] == DEFAULT_MODE
    assert client.get("/api/auth/me", headers=auth_header(token)).get_json()["user"]["name"] == "Rae"

    user_id = registered["user"]["id"]
    db = app.extensions["studyai_db"]
    db.add("materials", {"userId": user_id, "title": "Notes"})
    db.add("chunks", {"userId": user_id, "materialId": "m", "page": 1, "index": 0, "text": "chunk"})
    db.add("quizzes", {"userId": user_id, "title": "Quiz"})
    db.add("attempts", {"userId": user_id, "quizId": "q"})
    db.add("schedules", {"userId": user_id, "days": []})
    db.add("remediations", {"userId": user_id, "topic": "Algebra"})
    db.add("conversations", {"userId": user_id, "messages": []})
    db.add("exam_plans", {"userId": user_id, "days": []})
    assert client.delete("/api/auth/me", headers=auth_header(token)).status_code == 204
    assert all(not db.query(collection, userId=user_id) for collection in COLLECTIONS)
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


def test_upload_rejects_extracted_text_over_1500000_characters(client, monkeypatch):
    user = register_user(client)
    monkeypatch.setattr("routes.materials.extract_text", lambda _file: [{"page": 1, "text": "x" * 1_500_001}])
    response = client.post("/api/materials/upload", headers=auth_header(user["token"]),
                           data={"file": (io.BytesIO(b"notes"), "notes.txt")})
    assert response.status_code == 413
    assert "1,500,000 characters" in response.get_json()["error"]


def test_scanned_pdf_has_clear_ocr_message(client, monkeypatch):
    user = register_user(client)
    monkeypatch.setattr("routes.materials.extract_text", lambda _file: [])
    response = client.post("/api/materials/upload", headers=auth_header(user["token"]),
                           data={"file": (io.BytesIO(b"%PDF-scanned"), "scan.pdf")})
    assert response.status_code == 400
    assert response.get_json()["error"] == "This PDF looks scanned and has no selectable text. OCR isn't supported yet."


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
    monkeypatch.setattr("routes.quiz.create_summary", lambda _material, **_kwargs: summary)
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


def test_extract_text_returns_real_pages_for_pdf_and_pseudo_pages_for_txt():
    pdf_bytes = _make_pdf(["Alpha page one", "Beta page two", "Gamma page three"])
    pdf_file = io.BytesIO(pdf_bytes)
    pdf_file.name = "handout.pdf"
    pdf_pages = extract_text(pdf_file)
    assert [p["page"] for p in pdf_pages] == [1, 2, 3]
    assert "Alpha page one" in pdf_pages[0]["text"]
    assert "Gamma page three" in pdf_pages[2]["text"]
    assert page_label(pdf_pages[1]["page"], "page") == "page 2"

    txt_content = " ".join(f"word{i}" for i in range(1200)).encode("utf-8")
    txt_file = io.BytesIO(txt_content)
    txt_file.name = "notes.txt"
    txt_pages = extract_text(txt_file)
    assert len(txt_pages) >= 2
    assert [p["page"] for p in txt_pages] == list(range(1, len(txt_pages) + 1))
    assert all(len(p["text"]) <= 3000 for p in txt_pages)
    assert page_label(txt_pages[0]["page"], "section") == "section 1"


def test_upload_stores_chunks_without_spanning_pages_and_material_metadata_only(client, app, monkeypatch):
    user = register_user(client)
    page1 = "PAGEONE " + ("alpha " * 350)
    page2 = "PAGETWO " + ("beta " * 350)
    monkeypatch.setattr("routes.materials.extract_text", lambda _file: [
        {"page": 1, "text": page1.strip()},
        {"page": 2, "text": page2.strip()},
    ])
    headers = auth_header(user["token"])
    response = client.post("/api/materials/upload", headers=headers,
                           data={"file": (io.BytesIO(b"%PDF-fake"), "textbook.pdf")})
    assert response.status_code == 201
    material_id = response.get_json()["id"]

    db = app.extensions["studyai_db"]
    material = db.get("materials", material_id)
    assert "text" not in material
    assert len(material["preview"]) == 600
    assert material["pageCount"] == 2
    assert material["pageKind"] == "page"

    chunks = sorted(db.query("chunks", materialId=material_id), key=lambda c: c["index"])
    assert len(chunks) >= 4
    assert [c["index"] for c in chunks] == list(range(len(chunks)))
    for chunk in chunks:
        assert chunk["userId"] == user["user"]["id"]
        assert chunk["page"] in (1, 2)
        assert not ("PAGEONE" in chunk["text"] and "PAGETWO" in chunk["text"])
        if chunk["page"] == 1:
            assert "beta" not in chunk["text"]
        else:
            assert "alpha" not in chunk["text"]

    fetched = client.get(f"/api/materials/{material_id}", headers=headers)
    assert fetched.status_code == 200
    assert "PAGEONE" in fetched.get_json()["text"]
    assert "PAGETWO" in fetched.get_json()["text"]


def test_delete_material_and_delete_me_remove_chunks(client, app):
    user = register_user(client)
    headers = auth_header(user["token"])
    first = client.post("/api/materials/upload", headers=headers,
                        data={"file": (io.BytesIO(b"First file contents."), "first.txt")}).get_json()["id"]
    second = client.post("/api/materials/upload", headers=headers,
                         data={"file": (io.BytesIO(b"Second file contents."), "second.txt")}).get_json()["id"]
    db = app.extensions["studyai_db"]
    assert db.query("chunks", materialId=first)
    assert db.query("chunks", materialId=second)

    assert client.delete(f"/api/materials/{first}", headers=headers).status_code == 204
    assert not db.query("chunks", materialId=first)
    assert db.query("chunks", materialId=second)

    assert client.delete("/api/auth/me", headers=headers).status_code == 204
    assert not db.query("chunks", userId=user["user"]["id"])


def test_legacy_material_without_chunks_still_works(client, app, monkeypatch):
    user = register_user(client)
    db = app.extensions["studyai_db"]
    legacy_text = ("Legacy biology notes about cells. " * 120).strip()
    material_id = db.add("materials", {
        "userId": user["user"]["id"],
        "title": "Legacy Notes",
        "filename": "legacy.txt",
        "text": legacy_text,
        "topics": ["Cells", "Biology", "Membrane"],
        "summary": None,
    })
    assert not db.query("chunks", materialId=material_id)

    with app.app_context():
        pages = get_pages(material_id)
        assert len(pages) >= 2
        assert len(get_pages(material_id, 1, 1)) == 1
        assert get_chunks(material_id)[0]["page"] == 1
        assert "Legacy biology notes" in full_text(material_id)

    headers = auth_header(user["token"])
    fetched = client.get(f"/api/materials/{material_id}", headers=headers)
    assert fetched.status_code == 200
    assert "Legacy biology notes" in fetched.get_json()["text"]

    captured = []
    monkeypatch.setattr("routes.materials.call_groq_json", lambda _s, p: (
        captured.append(p) or {
            "title": "Legacy",
            "summary": "About cells.",
            "keyPoints": ["1", "2", "3", "4", "5"],
            "topics": ["Cells", "Biology", "Membrane"],
        }
    ))
    summary = client.post(f"/api/materials/{material_id}/summary", headers=headers)
    assert summary.status_code == 200
    assert "Legacy biology notes" in captured[0]


def test_get_material_caps_text_at_200000_characters(client, app):
    user = register_user(client)
    db = app.extensions["studyai_db"]
    material_id = db.add("materials", {
        "userId": user["user"]["id"],
        "title": "Huge Book",
        "filename": "huge.txt",
        "preview": "a" * 600,
        "pageCount": 1,
        "pageKind": "section",
        "topics": [],
    })
    db.add("chunks", {
        "userId": user["user"]["id"],
        "materialId": material_id,
        "page": 1,
        "index": 0,
        "text": "a" * 210_000,
    })
    fetched = client.get(f"/api/materials/{material_id}", headers=auth_header(user["token"]))
    assert fetched.status_code == 200
    assert len(fetched.get_json()["text"]) == 200_000


def test_learning_mode_patch_validation_and_instructions(client):
    assert MODES == {"beginner", "exam", "deep"}
    assert "analogy" in mode_instructions("beginner").lower() or "analogies" in mode_instructions("beginner").lower()
    assert "point-form" in mode_instructions("exam").lower()
    assert "edge cases" in mode_instructions("deep").lower()
    assert mode_instructions("unknown") == mode_instructions("beginner")

    user = register_user(client)
    headers = auth_header(user["token"])
    assert user["user"]["learningMode"] == "beginner"

    for mode in ("exam", "deep", "beginner"):
        updated = client.patch("/api/auth/me", headers=headers, json={"learningMode": mode})
        assert updated.status_code == 200
        assert updated.get_json()["user"]["learningMode"] == mode
        assert client.get("/api/auth/me", headers=headers).get_json()["user"]["learningMode"] == mode

    for bad_payload in ({}, {"learningMode": "invalid"}, {"learningMode": ""}, {"learningMode": 123}):
        rejected = client.patch("/api/auth/me", headers=headers, json=bad_payload)
        assert rejected.status_code == 400


def test_summary_and_flashcards_cache_per_mode_and_keep_topics_unchanged(client, app, monkeypatch):
    user = register_user(client)
    headers = auth_header(user["token"])
    material_id = app.extensions["studyai_db"].add("materials", {
        "userId": user["user"]["id"],
        "title": "Thermodynamics",
        "filename": "thermo.txt",
        "preview": "Heat and energy.",
        "pageCount": 1,
        "pageKind": "section",
        "topics": [],
        "summary": None,
        "flashcards": None,
    })
    app.extensions["studyai_db"].add("chunks", {
        "userId": user["user"]["id"],
        "materialId": material_id,
        "page": 1,
        "index": 0,
        "text": "Heat transfers thermal energy between objects. Entropy measures disorder.",
    })

    calls = []

    def fake_groq(system, prompt):
        calls.append((system, prompt))
        if "flashcards" in system.lower():
            tag = "deep" if "edge cases" in system.lower() else "exam" if "point-form" in system.lower() else "beginner"
            return {
                "cards": [
                    {"front": f"{tag} Q{i}", "back": f"{tag} A{i}", "topic": "Heat"}
                    for i in range(12)
                ]
            }
        if "point-form" in system.lower():
            return {
                "title": "Exam summary",
                "summary": "Exam points.",
                "keyPoints": ["e1", "e2", "e3", "e4", "e5"],
                "topics": ["Heat", "Work", "Entropy"],
            }
        if "edge cases" in system.lower():
            return {
                "title": "Deep summary",
                "summary": "Deep reasoning.",
                "keyPoints": ["d1", "d2", "d3", "d4", "d5"],
                "topics": ["Completely", "Different", "Topics"],
            }
        return {
            "title": "Beginner summary",
            "summary": "Simple explanation.",
            "keyPoints": ["b1", "b2", "b3", "b4", "b5"],
            "topics": ["Another", "Unrelated", "Set"],
        }

    monkeypatch.setattr("routes.materials.call_groq_json", fake_groq)

    # First summary in exam mode sets material.summary and material.topics.
    assert client.patch("/api/auth/me", headers=headers, json={"learningMode": "exam"}).status_code == 200
    first = client.post(f"/api/materials/{material_id}/summary", headers=headers).get_json()
    assert first["mode"] == "exam"
    assert first["title"] == "Exam summary"
    assert "point-form" in calls[-1][0].lower()

    # Generating deep mode caches under summaries["deep"] without changing summary or topics.
    second = client.post(f"/api/materials/{material_id}/summary", headers=headers, json={"mode": "deep"}).get_json()
    assert second["mode"] == "deep"
    assert second["title"] == "Deep summary"
    assert "edge cases" in calls[-1][0].lower()

    # Forcing beginner regeneration must still leave material.topics and material.summary unchanged.
    third = client.post(
        f"/api/materials/{material_id}/summary", headers=headers, json={"mode": "beginner", "force": True}
    ).get_json()
    assert third["mode"] == "beginner"
    assert third["title"] == "Beginner summary"

    material = app.extensions["studyai_db"].get("materials", material_id)
    assert material["topics"] == ["Heat", "Work", "Entropy"]
    assert material["summary"]["mode"] == "exam"
    assert material["summary"]["title"] == "Exam summary"
    assert set(material["summaries"].keys()) == {"exam", "deep", "beginner"}

    # Re-requesting exam mode hits the cache without calling Groq.
    call_count = len(calls)
    cached = client.post(f"/api/materials/{material_id}/summary", headers=headers, json={"mode": "exam"}).get_json()
    assert cached["title"] == "Exam summary"
    assert len(calls) == call_count

    # Flashcards cache per mode and keep first flashcard set as material.flashcards.
    cards_exam = client.post(f"/api/materials/{material_id}/flashcards", headers=headers, json={"mode": "exam"}).get_json()
    assert cards_exam["mode"] == "exam"
    assert cards_exam["cards"][0]["front"] == "exam Q0"
    cards_deep = client.post(f"/api/materials/{material_id}/flashcards", headers=headers, json={"mode": "deep"}).get_json()
    assert cards_deep["mode"] == "deep"
    assert cards_deep["cards"][0]["front"] == "deep Q0"
    assert "edge cases" in calls[-1][0].lower()

    call_count = len(calls)
    cards_exam_cached = client.post(f"/api/materials/{material_id}/flashcards", headers=headers, json={"mode": "exam"}).get_json()
    assert cards_exam_cached["cards"][0]["front"] == "exam Q0"
    assert len(calls) == call_count

    material = app.extensions["studyai_db"].get("materials", material_id)
    assert material["topics"] == ["Heat", "Work", "Entropy"]
    assert material["flashcards"]["mode"] == "exam"
    assert set(material["flashcardSets"].keys()) == {"exam", "deep"}

    # Invalid mode is rejected.
    assert client.post(f"/api/materials/{material_id}/summary", headers=headers, json={"mode": "bogus"}).status_code == 400
    assert client.post(f"/api/materials/{material_id}/flashcards", headers=headers, json={"mode": "bogus"}).status_code == 400


def test_quiz_generate_applies_learning_mode_instructions_and_defaults_to_user_mode(client, app, monkeypatch):
    user = register_user(client)
    headers = auth_header(user["token"])
    material_id = app.extensions["studyai_db"].add("materials", {
        "userId": user["user"]["id"],
        "title": "Optics",
        "filename": "optics.txt",
        "preview": "Light bends when passing through glass.",
        "pageCount": 1,
        "pageKind": "section",
        "topics": ["Refraction", "Reflection", "Lenses"],
    })
    app.extensions["studyai_db"].add("chunks", {
        "userId": user["user"]["id"],
        "materialId": material_id,
        "page": 1,
        "index": 0,
        "text": "Light bends when passing through glass due to refraction.",
    })

    prompts = []

    def fake_quiz(system, _prompt):
        prompts.append(system)
        return {
            "title": "Optics quiz",
            "questions": [
                {
                    "type": "mcq",
                    "question": "Why does light bend?",
                    "options": ["Refraction", "Melting", "Freezing", "Boiling"],
                    "answer": "Refraction",
                    "explanation": "Hint: think about speed change.",
                    "topic": "Refraction",
                }
            ],
        }

    monkeypatch.setattr("routes.quiz.call_groq_json", fake_quiz)
    assert client.patch("/api/auth/me", headers=headers, json={"learningMode": "deep"}).status_code == 200

    # Default mode uses user's learningMode (deep).
    res_deep = client.post("/api/quiz/generate", headers=headers, json={"materialId": material_id, "count": 1})
    assert res_deep.status_code == 201
    assert res_deep.get_json()["mode"] == "deep"
    assert "application questions" in prompts[-1].lower()
    assert "edge cases" in prompts[-1].lower()

    res_beginner = client.post("/api/quiz/generate", headers=headers, json={"materialId": material_id, "count": 1, "mode": "beginner"})
    assert res_beginner.status_code == 201
    assert res_beginner.get_json()["mode"] == "beginner"
    assert "hints" in prompts[-1].lower() or "hint" in prompts[-1].lower()
    assert "mcq and true_false" in prompts[-1].lower()

    res_exam = client.post("/api/quiz/generate", headers=headers, json={"materialId": material_id, "count": 1, "mode": "exam"})
    assert res_exam.status_code == 201
    assert res_exam.get_json()["mode"] == "exam"
    assert "exam-style" in prompts[-1].lower()
    assert "short_answer" in prompts[-1].lower()

    bad = client.post("/api/quiz/generate", headers=headers, json={"materialId": material_id, "count": 1, "mode": "wrong"})
    assert bad.status_code == 400


def test_two_students_isolation_and_new_features(client, app, monkeypatch):
    student_a = register_user(client, email="student_a@example.com")
    student_b = register_user(client, email="student_b@example.com")
    headers_a = auth_header(student_a["token"])
    headers_b = auth_header(student_b["token"])

    # Student A creates a material with chunks
    mat_a_id = app.extensions["studyai_db"].add("materials", {
        "userId": student_a["user"]["id"],
        "title": "Cellular Respiration",
        "subject": "Biology",
        "filename": "resp.txt",
        "status": "completed",
        "topics": [],
    })
    app.extensions["studyai_db"].add("chunks", {
        "userId": student_a["user"]["id"],
        "materialId": mat_a_id,
        "page": 2,
        "index": 0,
        "text": "Glycolysis breaks down glucose into pyruvate in the cytoplasm. " * 25,
    })

    def fake_summary_groq(_system, _prompt):
        return {
            "title": "Cellular Respiration",
            "summary": "Cells convert glucose into ATP through glycolysis and oxidative phosphorylation.",
            "keyPoints": [f"Point {i}" for i in range(1, 10)],
            "topics": ["Glycolysis", "Krebs Cycle", "Electron Transport"],
            "topicExplanations": [{"topic": "Glycolysis", "explanation": "Splits glucose into pyruvate."}],
            "importantTerms": [{"term": "ATP", "definition": "Primary cellular energy currency."}],
        }

    monkeypatch.setattr("routes.materials.call_groq_json", fake_summary_groq)
    sum_res = client.post(f"/api/materials/{mat_a_id}/summary", headers=headers_a, json={"mode": "beginner"})
    assert sum_res.status_code == 200
    sum_data = sum_res.get_json()
    assert len(sum_data["keyPoints"]) == 9
    assert len(sum_data["topicExplanations"]) == 1
    assert len(sum_data["importantTerms"]) == 1

    # Flashcards for Student A
    def fake_cards_groq(_system, _prompt):
        return {"cards": [{"front": f"Q{i}", "back": f"A{i}", "topic": "Glycolysis"} for i in range(12)]}

    monkeypatch.setattr("routes.materials.call_groq_json", fake_cards_groq)
    cards_res = client.post(f"/api/materials/{mat_a_id}/flashcards", headers=headers_a, json={"mode": "beginner"})
    assert cards_res.status_code == 200
    assert len(cards_res.get_json()["cards"]) == 12

    # Quiz generation & wrong submission for Student A
    def fake_quiz_groq(_system, _prompt):
        return {
            "title": "Respiration Quiz",
            "questions": [
                {
                    "type": "mcq",
                    "question": "Where does glycolysis happen?",
                    "options": ["Cytoplasm", "Nucleus", "Golgi", "Lysosome"],
                    "answer": "Cytoplasm",
                    "explanation": "Glycolysis occurs in the cytoplasm.",
                    "topic": "Glycolysis",
                }
            ],
        }

    monkeypatch.setattr("routes.quiz.call_groq_json", fake_quiz_groq)
    quiz_res = client.post("/api/quiz/generate", headers=headers_a, json={"materialId": mat_a_id, "count": 1, "types": ["mcq"]})
    assert quiz_res.status_code == 201
    quiz_id = quiz_res.get_json()["quizId"]

    sub_res = client.post(f"/api/quiz/{quiz_id}/submit", headers=headers_a, json={"answers": {"q1": "Nucleus"}})
    assert sub_res.status_code == 200
    assert sub_res.get_json()["percent"] == 0

    # Performance & Analytics for Student A
    analytics_a = client.get("/api/analytics", headers=headers_a).get_json()
    assert analytics_a["totalAttempts"] == 1
    assert analytics_a["bestScore"] == 0
    assert analytics_a["latestScore"] == 0
    assert analytics_a["materialsStudied"] == 1
    assert len(analytics_a["materialAccuracy"]) == 1

    # Coach overview & saved remediation for Student A
    coach_a = client.get("/api/intelligence/overview", headers=headers_a).get_json()
    assert coach_a["topics"][0]["topic"] == "Glycolysis"
    assert coach_a["topics"][0]["pagesToRevise"] == [2]
    assert len(coach_a["wrongQuestions"]) == 1
    assert coach_a["wrongQuestions"][0]["correctAnswer"] == "Cytoplasm"

    remediate_calls = {"count": 0}

    def fake_remediate_groq(_system, _prompt):
        remediate_calls["count"] += 1
        return {
            "simplifiedExplanation": "Glycolysis is the first step of breaking sugar.",
            "keyPoints": ["Occurs in cytoplasm", "Produces pyruvate", "Makes net 2 ATP"],
            "example": "Like splitting a $10 bill into two $5 bills.",
            "commonMistakes": ["Thinking it happens in mitochondria"],
        }

    monkeypatch.setattr("routes.intelligence.call_groq_json", fake_remediate_groq)
    monkeypatch.setattr("routes.quiz.call_groq_json", fake_quiz_groq)
    rem1 = client.post("/api/intelligence/remediate", headers=headers_a, json={"topic": "Glycolysis", "materialId": mat_a_id})
    assert rem1.status_code == 201
    assert remediate_calls["count"] == 1

    # Reopening notes reuses saved remediation without another AI call
    rem2 = client.post("/api/intelligence/remediate", headers=headers_a, json={"topic": "Glycolysis", "materialId": mat_a_id})
    assert rem2.status_code == 200
    assert rem2.get_json()["reused"] is True
    assert remediate_calls["count"] == 1

    # Isolation check: Student B sees none of Student A's data
    assert client.get("/api/materials", headers=headers_b).get_json() == []
    assert client.get("/api/quiz/attempts", headers=headers_b).get_json() == []
    analytics_b = client.get("/api/analytics", headers=headers_b).get_json()
    assert analytics_b["totalAttempts"] == 0
    assert analytics_b["materialsStudied"] == 0
    coach_b = client.get("/api/intelligence/overview", headers=headers_b).get_json()
    assert coach_b["topics"] == []
    assert coach_b["wrongQuestions"] == []
    assert client.get("/api/intelligence/remediations", headers=headers_b).get_json() == []
