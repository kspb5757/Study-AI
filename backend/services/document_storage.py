"""Private durable document storage for OCR source files."""
import os
import secrets
from pathlib import Path
from flask import current_app

def save_document(source_path, material_id, extension):
    if current_app.config.get("STORAGE_BACKEND") == "memory":
        return f"test-{material_id}.{extension}"
    if current_app.config.get("STORAGE_BACKEND", "local") != "local":
        raise RuntimeError("Configured document storage backend is not implemented.")
    root = Path(current_app.config["STORAGE_PATH"]).resolve()
    root.mkdir(parents=True, exist_ok=True)
    key = f"{material_id}-{secrets.token_hex(16)}.{extension}"
    destination = (root / key).resolve()
    if root not in destination.parents:
        raise RuntimeError("Invalid document storage path.")
    with open(source_path, "rb") as source, open(destination, "xb") as target:
        while True:
            block = source.read(1024 * 1024)
            if not block: break
            target.write(block)
    return key

def delete_document(key):
    if not key: return
    root = Path(current_app.config["STORAGE_PATH"]).resolve()
    path = (root / Path(key).name).resolve()
    if root in path.parents and path.is_file():
        path.unlink()

def document_path(key):
    if not key: return None
    root = Path(current_app.config["STORAGE_PATH"]).resolve()
    path = (root / Path(key).name).resolve()
    if root not in path.parents or not path.is_file(): return None
    return path
