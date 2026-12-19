import sys
from pathlib import Path

import pytest

BACKEND_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND_DIR))

from app import create_app
from services.db import LocalDB
from services.rate_limit import clear_ai_calls


@pytest.fixture(autouse=True)
def reset_ai_limit():
    clear_ai_calls()
    yield
    clear_ai_calls()


@pytest.fixture
def app():
    return create_app({
        "TESTING": True,
        "USE_LOCAL_DB": True,
        "DB_INSTANCE": LocalDB(),
        "JWT_SECRET": "test-only-secret-with-more-than-32-bytes",
        "GROQ_API_KEY": "test-key",
        "GROQ_MODEL": "test-model",
        "MAX_UPLOAD_MB": 1,
        "AI_RATE_LIMIT": 60,
        "AI_RATE_WINDOW_SECONDS": 3600,
    })


@pytest.fixture
def client(app):
    return app.test_client()


def register_user(client, name="Rae", email="rae@example.test", password="correct-horse"):
    response = client.post("/api/auth/register", json={"name": name, "email": email, "password": password})
    assert response.status_code == 201
    return response.get_json()
