import io
from pypdf import PdfWriter

from conftest import register_user

def auth(client):
    return {"Authorization": f"Bearer {register_user(client)['token']}"}

def pdf_bytes(*texts):
    writer = PdfWriter()
    for text in texts:
        writer.add_blank_page(width=300, height=300)
    output = io.BytesIO(); writer.write(output); return output.getvalue()

def test_text_pdf_has_no_ocr_job_or_provider_call(client, app, monkeypatch):
    calls = []
    monkeypatch.setattr("routes.materials.transcribe_page", lambda *args: calls.append(args))
    monkeypatch.setattr("routes.materials.classify_pdf", lambda contents, minimum: [{"page": 1, "text": "Readable native PDF text " * 5, "kind": "text"}])
    response = client.post("/api/materials/upload", headers=auth(client), data={"file": (io.BytesIO(pdf_bytes("text")), "notes.pdf")})
    assert response.status_code == 201
    material = app.extensions["studyai_db"].get("materials", response.get_json()["id"])
    assert material["status"] == "uploaded"
    assert not calls
    assert not app.extensions["studyai_db"].query("ocr_jobs")

def test_scanned_pdf_creates_ocr_job_without_native_page_ocr(client, app, monkeypatch):
    calls = []
    monkeypatch.setattr("routes.materials.transcribe_page", lambda *args: calls.append(args))
    monkeypatch.setattr("routes.materials.classify_pdf", lambda contents, minimum: [{"page": 1, "text": "", "kind": "scan"}])
    response = client.post("/api/materials/upload", headers=auth(client), data={"file": (io.BytesIO(pdf_bytes("scan")), "scan.pdf")})
    assert response.status_code == 201
    assert response.get_json()["status"] == "processing"
    assert not calls
    assert len(app.extensions["studyai_db"].query("ocr_jobs")) == 1

def test_txt_bypasses_ocr(client, app, monkeypatch):
    calls = []
    monkeypatch.setattr("routes.materials.transcribe_page", lambda *args: calls.append(args))
    response = client.post("/api/materials/upload", headers=auth(client), data={"file": (io.BytesIO(b"native notes"), "notes.txt")})
    assert response.status_code == 201
    assert not calls
    assert not app.extensions["studyai_db"].query("ocr_jobs")


def test_uploaded_material_detail_uses_canonical_id(client, app, monkeypatch):
    token = register_user(client, email="canonical@example.test")["token"]
    headers = {"Authorization": f"Bearer {token}"}
    response = client.post(
        "/api/materials/upload",
        headers=headers,
        data={"file": (io.BytesIO(b"native notes for retrieval"), "notes.txt")},
    )
    assert response.status_code == 201
    material_id = response.get_json()["id"]
    listed = client.get("/api/materials", headers=headers).get_json()
    assert any(item["id"] == material_id and item["status"] == "uploaded" for item in listed)
    detail = client.get(f"/api/materials/{material_id}", headers=headers)
    assert detail.status_code == 200
    assert detail.get_json()["id"] == material_id
    assert "native notes" in detail.get_json()["text"]
