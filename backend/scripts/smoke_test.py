import os, uuid
from pathlib import Path
import requests
BASE_URL = os.getenv("BASE_URL", "http://localhost:5000/api").rstrip("/")
email = f"smoke-{uuid.uuid4().hex[:8]}@example.test"; password = "smoke-test-pass-123"; session = requests.Session(); token = ""
def call(method, path, expected=200, **kwargs):
    response = session.request(method, BASE_URL + path, timeout=60, **kwargs); ok = response.status_code == expected
    print(f"{'PASS' if ok else 'FAIL'} {method} {path} [{response.status_code}]")
    if not ok: raise RuntimeError(response.text[:500])
    return response.json() if response.content else None
def auth(): return {"Authorization": f"Bearer {token}"}
try:
    call("GET", "/health"); registered = call("POST", "/auth/register", 201, json={"name":"Smoke Tester","email":email,"password":password}); token = registered["token"]
    call("POST", "/auth/login", json={"email":email,"password":password})
    notes = Path(__file__).with_name("smoke-notes.txt"); notes.write_text("Photosynthesis converts light energy into chemical energy in chloroplasts. Chlorophyll absorbs blue and red light.", encoding="utf-8")
    with notes.open("rb") as handle: material = call("POST", "/materials/upload", 201, headers=auth(), files={"file":("smoke-notes.txt",handle,"text/plain")})
    mid = material["id"]
    call("POST", f"/materials/{mid}/summary", headers=auth(), json={"mode":"beginner"}); call("POST", f"/materials/{mid}/summary", headers=auth(), json={"mode":"exam"}); call("POST", f"/materials/{mid}/flashcards", headers=auth(), json={"mode":"beginner"})
    quiz = call("POST", "/quiz/generate", 201, headers=auth(), json={"materialId":mid,"count":5}); answers = {q["id"]:(q.get("options") or [""])[0] for q in quiz["questions"]}; call("POST", f"/quiz/{quiz['quizId']}/submit", headers=auth(), json={"answers":answers})
    call("GET", "/intelligence/overview", headers=auth()); topic = quiz["questions"][0]["topic"]; rem = call("POST", "/intelligence/remediate", 201, headers=auth(), json={"topic":topic,"materialId":mid}); answers = {q["id"]:(q.get("options") or [""])[0] for q in rem["quiz"]["questions"]}; call("POST", f"/quiz/{rem['quiz']['quizId']}/submit", headers=auth(), json={"answers":answers})
    tutor = call("POST", "/tutor/ask", headers=auth(), json={"materialId":mid,"question":"What does chlorophyll absorb?"}); assert tutor.get("citations") is not None, "Tutor response missing citations"
    call("POST", "/exam/predict", headers=auth(), json={"examDate":"2099-01-01","hoursPerDay":1,"completedTopics":[]}); call("POST", "/schedule/generate", headers=auth(), json={"examDate":"2099-01-01","hoursPerDay":1})
finally:
    if token: call("DELETE", "/auth/me", 204, headers=auth())
    if 'notes' in locals() and notes.exists(): notes.unlink()
call("POST", "/auth/login", 401, json={"email":email,"password":password})
