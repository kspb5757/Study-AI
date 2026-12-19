import os
from pathlib import Path

from dotenv import load_dotenv

load_dotenv()


class Config:
    GROQ_API_KEY = os.getenv("GROQ_API_KEY", "")
    GROQ_MODEL = os.getenv("GROQ_MODEL", "openai/gpt-oss-120b")
    AI_PROVIDER = os.getenv("AI_PROVIDER", "groq").strip().lower()
    AI_VERTEX_FALLBACK = os.getenv("AI_VERTEX_FALLBACK", "true").strip().lower() in {"1", "true", "yes", "on"}
    VERTEXAI_PROJECT = os.getenv("VERTEXAI_PROJECT", os.getenv("GOOGLE_CLOUD_PROJECT", ""))
    VERTEXAI_LOCATION = os.getenv("VERTEXAI_LOCATION", os.getenv("GOOGLE_CLOUD_LOCATION", "global"))
    VERTEXAI_MODEL = os.getenv("VERTEXAI_MODEL", "gemini-3.8-flash")
    FIREBASE_CREDENTIALS_PATH = os.getenv("FIREBASE_CREDENTIALS_PATH", "")
    FIREBASE_PROJECT_ID = os.getenv("FIREBASE_PROJECT_ID", os.getenv("GOOGLE_CLOUD_PROJECT", ""))
    JWT_SECRET = os.getenv("JWT_SECRET", "dev-only-change-me")
    USE_LOCAL_DB = os.getenv("USE_LOCAL_DB", "true").strip().lower() in {"1", "true", "yes", "on"}
    LOCAL_DB_PATH = os.getenv("LOCAL_DB_PATH", "")
    CORS_ORIGINS = os.getenv("CORS_ORIGINS", "")
    MAX_UPLOAD_MB = int(os.getenv("MAX_UPLOAD_MB", "10"))
    AI_RATE_LIMIT = int(os.getenv("AI_RATE_LIMIT", "60"))
    AI_RATE_WINDOW_SECONDS = int(os.getenv("AI_RATE_WINDOW_SECONDS", "3600"))
    JWT_DAYS = 7
    BASE_DIR = Path(__file__).resolve().parent
