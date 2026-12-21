"""Database-backed OCR worker; run separately from the Flask web service."""
import logging, os, signal, threading, time, uuid
from datetime import datetime, timezone
from app import create_app
from services.document_storage import document_path
from services.db import get_db
from services.materials_store import get_chunks, get_pages, replace_page_chunks, ocr_page_states, sync_ocr_material_status
from services.ocr import render_page, transcribe_page, retry_after_seconds
from services.groq_service import AIError, AIRateLimitError
from routes.materials import create_summary
from utils import utc_now

log = logging.getLogger("studyai.ocr_worker")
stop_event = threading.Event()
worker_id = f"ocr-worker-{uuid.uuid4().hex}"

def _eligible(job):
    value = job.get("nextRetryAt")
    if not value: return True
    try: return datetime.fromisoformat(value.replace("Z", "+00:00")).timestamp() <= time.time()
    except (TypeError, ValueError): return True

def process_job(app, job):
    db = app.extensions["studyai_db"]
    if not _eligible(job): return False
    current = db.claim_ocr_job(job["id"], worker_id, int(app.config.get("OCR_WORKER_LEASE_SECONDS", 120)))
    if not current: return False
    with app.app_context():
        from flask import g
        g.user_id = current.get("userId")
        material = db.get("materials", current["materialId"])
        source = document_path((material or {}).get("storageKey"))
        if not source:
            db.update("ocr_jobs", job["id"], {"status": "failed", "error": "The stored source document is missing.", "updatedAt": utc_now()})
            return False
        states = ocr_page_states(job["id"])
        done = set(states["failedPages"] + states["pendingPages"] + states["waitingPages"])
        pending = [int(page) for page in states["pendingPages"] + states["waitingPages"]]
        try:
            pdf_bytes = source.read_bytes()
            for page in pending[:]:
                page_id = f"{job['id']}-{page}"
                if not db.claim_ocr_page(page_id, worker_id, int(app.config.get("OCR_WORKER_LEASE_SECONDS", 120))):
                    continue
                result = transcribe_page(render_page(pdf_bytes, page - 1))
                text = result.get("text", "").strip()
                if not text: raise AIError(f"OCR returned no text for page {page}.")
                replace_page_chunks(current["materialId"], current["userId"], page, text, confidence=result.get("confidence"))
                db.put("ocr_pages", page_id, {"pageId": page_id, "jobId": job["id"], "materialId": current["materialId"], "pageNumber": page, "status": "completed", "extractedText": text, "confidence": result.get("confidence"), "attempts": int((db.get("ocr_pages", page_id) or {}).get("attempts", 0)), "errorCategory": None, "errorMessage": None, "workerId": None, "leaseUntil": 0, "updatedAt": utc_now()})
                pending.remove(page)
                db.update("ocr_jobs", job["id"], {"status": "processing", "completed": int(current.get("total", 0)) - len(pending), "pendingPages": pending, "updatedAt": utc_now(), "leaseUntil": time.time() + int(app.config.get("OCR_WORKER_LEASE_SECONDS", 120)), "workerId": worker_id})
                sync_ocr_material_status(current["materialId"], job["id"])
        except AIRateLimitError as error:
            delay = retry_after_seconds(error)
            next_retry = datetime.fromtimestamp(time.time() + delay, timezone.utc).isoformat()
            if 'page_id' in locals():
                record = db.get("ocr_pages", page_id) or {}
                db.put("ocr_pages", page_id, {**record, "status": "waiting_for_provider", "attempts": int(record.get("attempts", 0)) + 1, "errorCategory": "rate_limit", "errorMessage": str(error), "nextRetryAt": next_retry, "workerId": None, "leaseUntil": 0, "updatedAt": utc_now()})
            db.update("ocr_jobs", job["id"], {"status": "waiting_for_provider", "nextRetryAt": next_retry, "error": str(error), "updatedAt": utc_now()})
            sync_ocr_material_status(current["materialId"], job["id"])
            return False
        except AIError as error:
            if 'page_id' in locals():
                record = db.get("ocr_pages", page_id) or {}
                db.put("ocr_pages", page_id, {**record, "status": "failed", "attempts": int(record.get("attempts", 0)) + 1, "errorCategory": "provider", "errorMessage": str(error), "workerId": None, "leaseUntil": 0, "updatedAt": utc_now()})
            db.update("ocr_jobs", job["id"], {"status": "partially_completed" if done else "failed", "error": str(error), "updatedAt": utc_now()})
            sync_ocr_material_status(current["materialId"], job["id"])
            return False
        db.update("ocr_jobs", job["id"], {"status": "completed", "completed": int(current.get("total", 0)), "pendingPages": [], "updatedAt": utc_now(), "workerId": None, "leaseUntil": 0})
        sync_ocr_material_status(current["materialId"], job["id"])
        material = db.get("materials", current["materialId"])
        latest = db.get("ocr_jobs", job["id"])
        if material and not material.get("summary") and (latest or {}).get("summaryStatus") != "completed":
            db.update("ocr_jobs", job["id"], {"summaryStatus": "processing", "updatedAt": utc_now()})
            try:
                db.update("materials", material["id"], {"status": "ready", "summary": create_summary(material)})
                db.update("ocr_jobs", job["id"], {"summaryStatus": "completed", "updatedAt": utc_now()})
            except Exception as error: log.warning("Summary failed for material %s: %s", material["id"], type(error).__name__)
        return True

def run_once(app):
    for job in get_db().query("ocr_jobs"):
        if job.get("status") in {"pending", "partially_completed", "waiting_for_provider"}: process_job(app, job)

def main():
    logging.basicConfig(level=os.getenv("LOG_LEVEL", "INFO")); app = create_app()
    signal.signal(signal.SIGTERM, lambda *_: stop_event.set()); signal.signal(signal.SIGINT, lambda *_: stop_event.set())
    while not stop_event.is_set():
        try: run_once(app)
        except Exception: log.exception("OCR worker polling failed")
        stop_event.wait(max(1, app.config.get("OCR_WORKER_POLL_SECONDS", 10)))

if __name__ == "__main__": main()
