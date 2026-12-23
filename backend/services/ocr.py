"""Vision transcription with an OCR-specific quota."""
import base64
import os
import httpx
import random
import time
from datetime import datetime, timezone
from io import BytesIO
from flask import current_app, g
from services.groq_service import AIError, AIRateLimitError, _parse_json, _run_groq
from services.rate_limit import RateLimitExceeded, consume_ai_call
from services.db import get_db

def _provider_error(error):
    name = type(error).__name__.lower()
    status = getattr(error, "status_code", None)
    if "ratelimit" in name or "rate" in name or status == 429:
        return AIRateLimitError("OCR provider rate limit reached. Please wait and try again.")
    if "authentication" in name or "auth" in str(error).lower() or "permission" in name or status in {401, 403}:
        return AIError("OCR provider authentication failed. Check the server API credentials.")
    if "connection" in name or "connect" in str(error).lower() or "timeout" in name:
        return AIError("OCR provider is unreachable from this server. Check outbound network access and provider status.")
    if status in {400, 404} or "model" in str(error).lower():
        return AIError("The configured OCR model is unavailable or does not support image input. Check OCR_MODEL.")
    return AIError("OCR provider could not complete the image request. Check the server logs for the error type.")

def retry_after_seconds(error, default=30):
    """Extract a bounded provider retry delay without exposing response data."""
    headers = getattr(error, "response", None)
    headers = getattr(headers, "headers", {}) if headers else getattr(error, "headers", {})
    value = headers.get("retry-after") if headers else None
    try:
        return max(1, min(3600, int(float(value)))) if value else default
    except (TypeError, ValueError):
        reset = headers.get("x-ratelimit-reset-requests") or headers.get("x-ratelimit-reset") if headers else None
        try: return max(1, min(3600, int(float(reset) - time.time()))) if reset else default
        except (TypeError, ValueError): return default

def _provider_state_key(): return f"{current_app.config.get('OCR_PROVIDER', 'groq')}:shared"

def provider_cooldown_seconds():
    state = get_db().get("provider_limits", _provider_state_key())
    if not state: return 0
    try: return max(0, int(float(state.get("cooldownUntil", 0)) - time.time()))
    except (TypeError, ValueError): return 0

def _set_provider_cooldown(seconds, category="temporary_rate_limit"):
    state = {"provider": current_app.config.get("OCR_PROVIDER", "groq"), "category": category, "cooldownUntil": time.time() + max(1, seconds), "updatedAt": datetime.now(timezone.utc).isoformat()}
    get_db().put("provider_limits", _provider_state_key(), state)
    # Keep the legacy OCR record for existing operators and deployments.
    get_db().put("provider_limits", f"{current_app.config.get('OCR_PROVIDER', 'groq')}:ocr", state)

OCR_INSTRUCTION = """You are an expert handwritten document recognition system.

Transcribe handwritten academic notes from the supplied image exactly as written. Preserve headings, numbering, answers, formulas, symbols, Python code, indentation, examples, tables, bullets, and the original order. Convert tables to Markdown tables and put code in fenced code blocks. Do not summarize, invent, silently correct, or omit content. Mark unclear words as [unclear] and uncertain code characters as [unclear character]. Ignore notebook furniture, margin logos, page-number circles, and watermark text.

Return valid JSON exactly in this shape:
{"page_number": 1, "transcribed_text": "...", "headings": [], "confidence": 0.0, "uncertain_sections": []}

Confidence is 0 to 1: 0.9+ is clear, 0.6-0.9 has some uncertain words, and below 0.6 has many unclear regions."""

def render_page(pdf_bytes, page_index):
    import fitz
    document = fitz.open(stream=pdf_bytes, filetype="pdf")
    try:
        dpi = current_app.config.get("OCR_DPI", 130)
        while dpi >= 45:
            page = document.load_page(page_index)
            image = page.get_pixmap(matrix=fitz.Matrix(dpi / 72, dpi / 72), alpha=False)
            jpeg = image.tobytes("jpeg", jpg_quality=80)
            if len(jpeg) <= 3 * 1024 * 1024: return jpeg
            dpi -= 15
        return jpeg
    finally: document.close()

transcribe_image = lambda image_bytes: transcribe_page(image_bytes)

def _transcribe_page(image_bytes, mime_type="image/jpeg", retries=2):
    cooldown = provider_cooldown_seconds()
    if cooldown:
        raise AIRateLimitError(f"OCR provider cooldown is active. Retry in about {cooldown} seconds.")
    try:
        consume_ai_call(getattr(g, "user_id", None), current_app.config.get("OCR_RATE_LIMIT", 150))
    except RateLimitExceeded as error:
        raise AIRateLimitError(str(error)) from error
    provider = current_app.config.get("OCR_PROVIDER", "groq").lower()
    model = current_app.config.get("OCR_MODEL")
    if provider not in {"groq", "vertex"} or not model:
        raise AIError("OCR is not configured with a vision-capable model.")
    encoded = base64.b64encode(image_bytes).decode("ascii")
    if provider == "groq":
        try:
            from groq import Groq
            from groq import RateLimitError as GroqRateLimitError
            proxy_values = [os.environ.get(name, "").strip().lower() for name in ("HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY", "http_proxy", "https_proxy", "all_proxy") if os.environ.get(name)]
            invalid_local_proxy = bool(proxy_values) and all(value in {"http://127.0.0.1:9", "http://localhost:9"} for value in proxy_values)
            http_client = httpx.Client(trust_env=False, timeout=30.0) if invalid_local_proxy else None
            client_args = {"api_key": current_app.config.get("GROQ_API_KEY"), "timeout": 30.0, "max_retries": 0}
            if http_client is not None:
                client_args["http_client"] = http_client
                current_app.logger.info("Using direct OCR connection because only the known invalid local proxy is configured.")
            client = Groq(**client_args)
            last_error = None
            for attempt in range(max(0, retries) + 1):
                try:
                    response = client.chat.completions.create(model=model, temperature=0,
                        response_format={"type": "json_object"}, messages=[
                            {"role": "system", "content": OCR_INSTRUCTION},
                            {"role": "user", "content": [{"type": "text", "text": OCR_INSTRUCTION},
                                {"type": "image_url", "image_url": {"url": f"data:{mime_type};base64,{encoded}"}}]}])
                    break
                except Exception as error:
                    last_error = error
                    if attempt >= max(0, retries): raise
            if last_error and 'response' not in locals(): raise last_error
            result = _parse_json(response.choices[0].message.content)
        except (AIRateLimitError, GroqRateLimitError) as error:
            if isinstance(error, GroqRateLimitError):
                response = getattr(error, "response", None)
                headers = getattr(response, "headers", {}) if response else getattr(error, "headers", {})
                category = "temporary_rate_limit"
                detail = str(getattr(response, "text", "") or "").lower() if response else str(error).lower()
                if any(word in detail for word in ("quota", "billing", "insufficient")):
                    category = "quota_exhausted"
                delay = retry_after_seconds(error, 60)
                _set_provider_cooldown(delay, category)
                message = "OCR quota appears exhausted; update billing or quota before retrying." if category == "quota_exhausted" else f"OCR provider rate-limited requests. Retry in about {delay} seconds."
                raise AIRateLimitError(message) from error
            raise
        except Exception as error:
            current_app.logger.error("Groq OCR request failed: %s", type(error).__name__)
            raise _provider_error(error) from error
    else:
        try:
            from google import genai
            from google.genai import types
            client = genai.Client(vertexai=True, project=current_app.config.get("VERTEXAI_PROJECT"), location=current_app.config.get("VERTEXAI_LOCATION", "global"))
            response = client.models.generate_content(model=model, contents=[OCR_INSTRUCTION, types.Part.from_bytes(data=image_bytes, mime_type=mime_type)], config=types.GenerateContentConfig(response_mime_type="application/json"))
            result = _parse_json(response.text)
        except Exception as error:
            current_app.logger.error("Vertex OCR request failed: %s", type(error).__name__)
            raise _provider_error(error) from error
    text = str(result.get("transcribed_text") or result.get("text") or "")
    confidence = max(0, min(1, float(result.get("confidence", 0))))
    return {"text": text, "confidence": confidence}


def transcribe_page(image_bytes, mime_type="image/jpeg", retries=2):
    """Run OCR through the same provider queue as summaries, cards and quizzes."""
    provider = current_app.config.get("OCR_PROVIDER", "groq").lower()
    if provider == "groq":
        return _run_groq(lambda: _transcribe_page(image_bytes, mime_type, retries))
    return _transcribe_page(image_bytes, mime_type, retries)
