"""Helpers for reading chunked study materials with legacy text fallback."""

from services.db import get_db
from utils import utc_now
from services.extractor import chunk_text, split_into_pages

DEFAULT_MAX_TEXT_CHARS = 200_000

def ocr_page_states(job_id):
    """Aggregate authoritative OCR page records for a job."""
    rows = get_db().query("ocr_pages", jobId=job_id)
    rows.sort(key=lambda row: int(row.get("pageNumber", 0)))
    states = {"total": len(rows), "completed": 0, "pending": 0, "processing": 0, "waiting": 0, "failed": 0,
              "pendingPages": [], "failedPages": [], "waitingPages": []}
    for row in rows:
        status = row.get("status", "pending")
        page = int(row.get("pageNumber", 0))
        if status == "completed": states["completed"] += 1
        elif status == "processing": states["processing"] += 1
        elif status == "waiting_for_provider": states["waiting"] += 1; states["waitingPages"].append(page)
        elif status == "failed": states["failed"] += 1; states["failedPages"].append(page)
        else: states["pending"] += 1; states["pendingPages"].append(page)
    states["progress"] = round(states["completed"] * 100 / states["total"]) if states["total"] else 100
    return states

def sync_ocr_material_status(material_id, job_id):
    """Persist material OCR status from authoritative page records."""
    db = get_db(); states = ocr_page_states(job_id)
    if not states["total"]: return states
    if states["completed"] == states["total"]:
        status, updates = "completed", {"status": "completed", "completedAt": utc_now(), "pendingPages": []}
    elif states["waiting"]:
        status, updates = "paused", {"status": "paused"}
    elif states["failed"] and not states["pending"] and not states["processing"]:
        status, updates = "partially_failed", {"status": "partially_failed"}
    elif states["failed"] and (states["pending"] or states["processing"]):
        status, updates = "partially_failed", {"status": "partially_failed"}
    else:
        status, updates = "processing", {"status": "processing"}
    current = db.get("materials", material_id) or {}
    if current.get("status") != status or (status == "completed" and not current.get("completedAt")):
        db.update("materials", material_id, updates)
    return states


def page_label(page, page_kind="page"):
    """Format a 1-based page or pseudo-page reference."""
    prefix = "section" if page_kind == "section" else "page"
    return f"{prefix} {page}"


def _legacy_pages(material_id):
    material = get_db().get("materials", material_id)
    if not material:
        return None, []
    legacy_text = material.get("text", "")
    if not legacy_text:
        return material, []
    return material, split_into_pages(legacy_text)


def get_chunks(material_id):
    """Return ordered chunk documents for a material, rebuilding lazily for legacy docs."""
    db = get_db()
    rows = db.query("chunks", materialId=material_id)
    if rows:
        rows.sort(key=lambda item: (item.get("index", 0), item.get("page", 0)))
        return rows

    material, pages = _legacy_pages(material_id)
    if not material or not pages:
        return []

    chunks = []
    chunk_index = 0
    for entry in pages:
        for text in chunk_text(entry["text"]):
            chunks.append({
                "userId": material.get("userId"),
                "materialId": material_id,
                "page": entry["page"],
                "index": chunk_index,
                "text": text,
            })
            chunk_index += 1
    return chunks


def _merge_overlapping_chunks(parts, max_overlap=200, min_overlap=10):
    """Join sequential chunks from the same page without duplicating overlap text."""
    merged = ""
    for part in parts:
        text = (part or "").strip()
        if not text:
            continue
        if not merged:
            merged = text
            continue
        limit = min(max_overlap, len(merged), len(text))
        overlap_len = 0
        for size in range(limit, min_overlap - 1, -1):
            if merged[-size:] == text[:size]:
                overlap_len = size
                break
        if overlap_len:
            merged = merged + text[overlap_len:]
        else:
            merged = f"{merged}\n\n{text}"
    return merged


def get_pages(material_id, from_page=None, to_page=None):
    """Return ``[{"page": int, "text": str}]`` filtered to the optional inclusive range."""
    db = get_db()
    rows = db.query("chunks", materialId=material_id)
    if rows:
        rows.sort(key=lambda item: (item.get("page", 0), item.get("index", 0)))
        grouped = {}
        for row in rows:
            page_num = int(row.get("page", 1))
            if from_page is not None and page_num < from_page:
                continue
            if to_page is not None and page_num > to_page:
                continue
            grouped.setdefault(page_num, []).append(row.get("text", ""))
        return [
            {"page": page_num, "text": _merge_overlapping_chunks(parts)}
            for page_num, parts in sorted(grouped.items())
        ]

    _material, pages = _legacy_pages(material_id)
    result = [
        entry for entry in pages
        if (from_page is None or entry["page"] >= from_page)
        and (to_page is None or entry["page"] <= to_page)
    ]
    return result


def replace_page_chunks(material_id, user_id, page, text, method="groq-vision", confidence=None):
    db = get_db()
    for row in db.query("chunks", materialId=material_id, page=page):
        db.delete("chunks", row["id"])
    documents = [{"userId": user_id, "materialId": material_id, "page": page,
                  "index": 0, "text": part, "method": method,
                  "confidence": confidence} for part in chunk_text(text)]
    if documents:
        existing = db.query("chunks", materialId=material_id)
        offset = max([int(row.get("index", -1)) for row in existing if int(row.get("page", 0)) < page] or [-1]) + 1
        for index, document in enumerate(documents):
            document["index"] = offset + index
        db.add_many("chunks", documents)


def full_text(material_id, max_chars=None):
    """Return a material's combined text, optionally capped at ``max_chars`` characters."""
    text = "\n\n".join(entry["text"] for entry in get_pages(material_id))
    if max_chars is not None:
        return text[:max_chars]
    return text
