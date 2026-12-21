from services.db import LocalDB
from services.materials_store import ocr_page_states
from services.ocr import _set_provider_cooldown, provider_cooldown_seconds


def test_page_state_aggregation_is_consistent(monkeypatch):
    db = LocalDB()
    db.put("ocr_pages", "job-1-1", {"jobId": "job-1", "pageNumber": 1, "status": "completed"})
    db.put("ocr_pages", "job-1-2", {"jobId": "job-1", "pageNumber": 2, "status": "failed"})
    db.put("ocr_pages", "job-1-3", {"jobId": "job-1", "pageNumber": 3, "status": "waiting_for_provider"})
    monkeypatch.setattr("services.materials_store.get_db", lambda: db)
    states = ocr_page_states("job-1")
    assert states["total"] == 3
    assert states["completed"] == 1
    assert states["failedPages"] == [2]
    assert states["waitingPages"] == [3]
    assert states["progress"] == 33


def test_local_claim_skips_active_page_and_recovers_expired_lease():
    db = LocalDB()
    db.put("ocr_pages", "job-1-1", {"jobId": "job-1", "pageNumber": 1, "status": "pending"})
    first = db.claim_ocr_page("job-1-1", "worker-a", lease_seconds=60)
    assert first["workerId"] == "worker-a"
    assert db.claim_ocr_page("job-1-1", "worker-b", lease_seconds=60) is None
    db.update("ocr_pages", "job-1-1", {"leaseUntil": 0})
    recovered = db.claim_ocr_page("job-1-1", "worker-b", lease_seconds=60)
    assert recovered["workerId"] == "worker-b"


def test_completed_page_cannot_be_claimed_again():
    db = LocalDB()
    db.put("ocr_pages", "job-1-1", {"status": "completed"})
    assert db.claim_ocr_page("job-1-1", "worker-a") is None


def test_provider_cooldown_is_shared_and_persisted(app):
    with app.app_context():
        _set_provider_cooldown(60)
        assert provider_cooldown_seconds() > 0
        saved = app.extensions["studyai_db"].get("provider_limits", "groq:ocr")
        assert saved["cooldownUntil"] > 0
