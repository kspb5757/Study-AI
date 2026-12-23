import os
from pathlib import Path

from dotenv import load_dotenv

load_dotenv()


class Config:
    GROQ_API_KEY = os.getenv("GROQ_API_KEY", "")
    GROQ_MODEL = os.getenv("GROQ_MODEL", "openai/gpt-oss-120b")
    AI_PROVIDER = os.getenv("AI_PROVIDER", "groq").strip().lower()
    OCR_PROVIDER = os.getenv("OCR_PROVIDER", "groq").strip().lower()
    OCR_MODEL = os.getenv("OCR_MODEL", os.getenv("GROQ_OCR_MODEL", "")).strip()
    OCR_RATE_LIMIT = int(os.getenv("OCR_RATE_LIMIT", "150"))
    OCR_MAX_PAGES = int(os.getenv("OCR_MAX_PAGES", "60"))
    OCR_DPI = int(os.getenv("OCR_DPI", "130"))
    OCR_SYNC_MAX_PAGES = int(os.getenv("OCR_SYNC_MAX_PAGES", "10"))
    OCR_MIN_CHARS = int(os.getenv("OCR_MIN_CHARS", "40"))
    OCR_MODE = os.getenv("OCR_MODE", "server").strip().lower()
    OCR_VERTEX_FALLBACK = os.getenv("OCR_VERTEX_FALLBACK", "true").strip().lower() in {"1", "true", "yes", "on"}
    SUMMARY_PROVIDER = os.getenv("SUMMARY_PROVIDER", "").strip().lower()
    SUMMARY_MODEL = os.getenv("SUMMARY_MODEL", "").strip()
    AI_VERTEX_FALLBACK = os.getenv("AI_VERTEX_FALLBACK", "true").strip().lower() in {"1", "true", "yes", "on"}
    VERTEXAI_PROJECT = os.getenv("VERTEXAI_PROJECT", os.getenv("GOOGLE_CLOUD_PROJECT", ""))
    VERTEXAI_LOCATION = os.getenv("VERTEXAI_LOCATION", os.getenv("GOOGLE_CLOUD_LOCATION", "global"))
    VERTEXAI_MODEL = os.getenv("VERTEXAI_MODEL", "gemini-3.8-flash")
    FIREBASE_CREDENTIALS_PATH = os.getenv("FIREBASE_CREDENTIALS_PATH", "")
    FIREBASE_PROJECT_ID = os.getenv("FIREBASE_PROJECT_ID", os.getenv("GOOGLE_CLOUD_PROJECT", ""))
    JWT_SECRET = os.getenv("JWT_SECRET", "dev-only-change-me")
    CORS_ORIGINS = os.getenv("CORS_ORIGINS", "")
    MAX_UPLOAD_MB = int(os.getenv("MAX_UPLOAD_MB", "50"))
    AI_RATE_LIMIT = int(os.getenv("AI_RATE_LIMIT", "60"))
    AI_RATE_WINDOW_SECONDS = int(os.getenv("AI_RATE_WINDOW_SECONDS", "3600"))
    AI_PROVIDER_CONCURRENCY = int(os.getenv("AI_PROVIDER_CONCURRENCY", "1"))
    AI_PROVIDER_MAX_RETRIES = int(os.getenv("AI_PROVIDER_MAX_RETRIES", "2"))
    AI_PROVIDER_BACKOFF_SECONDS = float(os.getenv("AI_PROVIDER_BACKOFF_SECONDS", "1"))
    JWT_DAYS = 7
    BASE_DIR = Path(__file__).resolve().parent
    STORAGE_BACKEND = os.getenv("STORAGE_BACKEND", "local").strip().lower()
    STORAGE_PATH = os.getenv("STORAGE_PATH", str(BASE_DIR / "storage"))
    OCR_WORKER_POLL_SECONDS = int(os.getenv("OCR_WORKER_POLL_SECONDS", "10"))
    OCR_WORKER_LEASE_SECONDS = int(os.getenv("OCR_WORKER_LEASE_SECONDS", "120"))
