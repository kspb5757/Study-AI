"""Small database interface shared by Firestore and local development storage."""

import json
import threading
import uuid
from copy import deepcopy
from pathlib import Path

from flask import current_app


COLLECTIONS = (
    "users",
    "materials",
    "chunks",
    "quizzes",
    "attempts",
    "schedules",
    "remediations",
    "conversations",
    "exam_plans",
)


class LocalDB:
    def __init__(self, file_path=None):
        self.file_path = Path(file_path).expanduser() if file_path else None
        self._lock = threading.RLock()
        self._data = {collection: {} for collection in COLLECTIONS}
        if self.file_path and self.file_path.exists():
            try:
                loaded = json.loads(self.file_path.read_text(encoding="utf-8"))
                for collection in COLLECTIONS:
                    if isinstance(loaded.get(collection), dict):
                        self._data[collection] = loaded[collection]
            except (OSError, json.JSONDecodeError):
                self._data = {collection: {} for collection in COLLECTIONS}

    def _save(self):
        if not self.file_path:
            return
        self.file_path.parent.mkdir(parents=True, exist_ok=True)
        temporary = self.file_path.with_suffix(self.file_path.suffix + ".tmp")
        temporary.write_text(json.dumps(self._data, ensure_ascii=False, indent=2), encoding="utf-8")
        temporary.replace(self.file_path)

    def add(self, col, data):
        record_id = uuid.uuid4().hex
        with self._lock:
            self._data.setdefault(col, {})[record_id] = deepcopy(data)
            self._save()
        return record_id

    def get(self, col, record_id):
        with self._lock:
            data = self._data.get(col, {}).get(str(record_id))
            return {"id": str(record_id), **deepcopy(data)} if data is not None else None

    def update(self, col, record_id, data):
        with self._lock:
            collection = self._data.setdefault(col, {})
            if str(record_id) not in collection:
                return False
            collection[str(record_id)].update(deepcopy(data))
            self._save()
            return True

    def delete(self, col, record_id):
        with self._lock:
            collection = self._data.setdefault(col, {})
            existed = collection.pop(str(record_id), None) is not None
            if existed:
                self._save()
            return existed

    def query(self, col, **filters):
        with self._lock:
            rows = []
            for record_id, data in self._data.get(col, {}).items():
                if all(data.get(key) == value for key, value in filters.items()):
                    rows.append({"id": record_id, **deepcopy(data)})
            return rows


class FirestoreDB:
    def __init__(self, credentials_path=""):
        import firebase_admin
        from firebase_admin import credentials, firestore

        if not firebase_admin._apps:
            credential = credentials.Certificate(credentials_path) if credentials_path else credentials.ApplicationDefault()
            firebase_admin.initialize_app(credential)
        self.client = firestore.client()

    def add(self, col, data):
        reference = self.client.collection(col).document()
        reference.set(deepcopy(data))
        return reference.id

    def get(self, col, record_id):
        snapshot = self.client.collection(col).document(str(record_id)).get()
        if not snapshot.exists:
            return None
        return {"id": snapshot.id, **(snapshot.to_dict() or {})}

    def update(self, col, record_id, data):
        reference = self.client.collection(col).document(str(record_id))
        if not reference.get().exists:
            return False
        reference.update(deepcopy(data))
        return True

    def delete(self, col, record_id):
        reference = self.client.collection(col).document(str(record_id))
        existed = reference.get().exists
        if existed:
            reference.delete()
        return existed

    def query(self, col, **filters):
        query = self.client.collection(col)
        for key, value in filters.items():
            query = query.where(key, "==", value)
        return [{"id": snapshot.id, **(snapshot.to_dict() or {})} for snapshot in query.stream()]


def create_db(config):
    if config.get("USE_LOCAL_DB", True):
        return LocalDB(config.get("LOCAL_DB_PATH") or None)
    return FirestoreDB(config.get("FIREBASE_CREDENTIALS_PATH", ""))


def get_db():
    return current_app.extensions["studyai_db"]
