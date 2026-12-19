"""Groq JSON generation and context selection utilities."""

import json
import re

from flask import current_app, g
from services.rate_limit import RateLimitExceeded, consume_ai_call


class AIError(RuntimeError):
    """Friendly, user-safe AI service error."""


class AIRateLimitError(AIError):
    """Raised when an authenticated user exceeds their AI request allowance."""


def _strip_fences(content):
    content = (content or "").strip()
    content = re.sub(r"^```(?:json)?\s*", "", content, flags=re.IGNORECASE)
    content = re.sub(r"\s*```$", "", content)
    return content.strip()


def _parse_json(content):
    try:
        result = json.loads(_strip_fences(content))
    except (json.JSONDecodeError, TypeError) as error:
        raise ValueError("The model did not return valid JSON.") from error
    if not isinstance(result, dict):
        raise ValueError("The model response must be a JSON object.")
    return result


def _call_groq(system, user, retries):
    api_key = current_app.config.get("GROQ_API_KEY")
    if not api_key:
        raise AIError("Groq is not configured on this server.")
    try:
        from groq import Groq

        client = Groq(api_key=api_key, timeout=30.0, max_retries=0)
    except Exception as error:
        current_app.logger.warning("Could not initialize Groq client: %s", type(error).__name__)
        raise AIError("Groq is unavailable right now.") from error

    reminder = ""
    last_error = None
    for attempt in range(max(0, retries) + 1):
        try:
            response = client.chat.completions.create(
                model=current_app.config.get("GROQ_MODEL", "openai/gpt-oss-120b"),
                temperature=0.3,
                response_format={"type": "json_object"},
                messages=[
                    {"role": "system", "content": system},
                    {"role": "user", "content": f"{user}\n\n{reminder}".strip()},
                ],
            )
            return _parse_json(response.choices[0].message.content)
        except (json.JSONDecodeError, TypeError, ValueError) as error:
            last_error = error
            reminder = "Reminder: return valid JSON only, with no prose or markdown fences."
        except Exception as error:
            last_error = error
            name = type(error).__name__.lower()
            status = getattr(error, "status_code", None)
            if "authentication" in name or status == 401:
                raise AIError("Groq rejected the API key. Create a fresh key in Groq Console and update GROQ_API_KEY.") from error
            if "rate" in name or status == 429:
                message = "The AI service is busy right now. Please wait a moment and try again."
            elif "timeout" in name or "timeout" in str(error).lower():
                message = "The AI service took too long to respond. Please try again."
            else:
                message = "The AI service could not complete this request. Please try again."
            if attempt >= max(0, retries):
                current_app.logger.warning("Groq request failed: %s", type(error).__name__)
                raise AIError(message) from error
            reminder = "Reminder: return valid JSON only. Please try again."

    current_app.logger.warning("Groq returned invalid JSON after retries: %s", last_error)
    raise AIError("Groq returned an unreadable result after retries.") from last_error


def _call_vertex(system, user, retries):
    project = current_app.config.get("VERTEXAI_PROJECT")
    if not project:
        raise AIError("Vertex AI is not configured with a Google Cloud project.")
    try:
        from google import genai
        from google.genai import types

        client = genai.Client(
            vertexai=True,
            project=project,
            location=current_app.config.get("VERTEXAI_LOCATION", "global"),
        )
    except Exception as error:
        current_app.logger.warning("Could not initialize Vertex AI: %s", type(error).__name__)
        raise AIError("Vertex AI is unavailable right now.") from error

    reminder = ""
    last_error = None
    for attempt in range(max(0, retries) + 1):
        try:
            response = client.models.generate_content(
                model=current_app.config.get("VERTEXAI_MODEL", "gemini-3.8-flash"),
                contents=f"{user}\n\n{reminder}".strip(),
                config=types.GenerateContentConfig(
                    system_instruction=system,
                    temperature=0.3,
                    response_mime_type="application/json",
                ),
            )
            return _parse_json(response.text)
        except (json.JSONDecodeError, TypeError, ValueError) as error:
            last_error = error
            reminder = "Reminder: return valid JSON only, with no prose or markdown fences."
        except Exception as error:
            last_error = error
            name = type(error).__name__.lower()
            status = getattr(error, "code", None) or getattr(error, "status_code", None)
            if "rate" in name or status == 429:
                message = "Vertex AI is busy right now. Please try again shortly."
            elif "timeout" in name or "timeout" in str(error).lower():
                message = "Vertex AI took too long to respond. Please try again."
            else:
                message = "Vertex AI could not complete this request."
            if attempt >= max(0, retries):
                current_app.logger.warning("Vertex AI request failed: %s", type(error).__name__)
                raise AIError(message) from error
            reminder = "Reminder: return valid JSON only. Please try again."

    raise AIError("Vertex AI returned an unreadable result after retries.") from last_error


def call_groq_json(system, user, retries=2):
    """Generate a JSON object using the selected provider and configured fallback."""
    try:
        user_id = getattr(g, "user_id", None)
        consume_ai_call(user_id, current_app.config.get("AI_RATE_LIMIT", 60),
                        current_app.config.get("AI_RATE_WINDOW_SECONDS", 3600))
    except RateLimitExceeded as error:
        raise AIRateLimitError(str(error)) from error

    provider = str(current_app.config.get("AI_PROVIDER", "groq")).strip().lower()
    groq_available = bool(current_app.config.get("GROQ_API_KEY"))
    vertex_available = bool(current_app.config.get("VERTEXAI_PROJECT"))
    if provider not in {"groq", "vertex"}:
        raise AIError("AI_PROVIDER must be set to 'groq' or 'vertex'.")

    if provider == "vertex":
        try:
            return _call_vertex(system, user, retries)
        except AIError as vertex_error:
            if groq_available:
                current_app.logger.warning("Vertex AI failed; trying Groq fallback.")
                try:
                    return _call_groq(system, user, retries)
                except AIError as groq_error:
                    raise AIError("Vertex AI and Groq could not complete this request.") from groq_error
            raise vertex_error

    try:
        return _call_groq(system, user, retries)
    except AIError as groq_error:
        fallback_enabled = current_app.config.get("AI_VERTEX_FALLBACK", True)
        if vertex_available and fallback_enabled:
            current_app.logger.warning("Groq failed; trying Vertex AI fallback.")
            try:
                return _call_vertex(system, user, retries)
            except AIError as vertex_error:
                raise AIError("Groq and Vertex AI could not complete this request.") from vertex_error
        raise groq_error


def build_context(chunks, limit=12000):
    """Join chunks up to a character limit, sampling evenly when necessary."""
    usable = [str(chunk).strip() for chunk in (chunks or []) if str(chunk).strip()]
    if not usable or limit <= 0:
        return ""
    joined = "\n\n".join(usable)
    if len(joined) <= limit:
        return joined

    # Pick positions across the full document, then fit their contents to budget.
    count = max(1, min(len(usable), limit // 1000))
    if count == 1:
        indexes = [len(usable) // 2]
    else:
        indexes = [round(i * (len(usable) - 1) / (count - 1)) for i in range(count)]
    separator_cost = 2 * max(0, count - 1)
    excerpt_size = max(1, (limit - separator_cost) // count)
    return "\n\n".join(usable[index][:excerpt_size] for index in indexes)[:limit]
