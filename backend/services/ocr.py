"""Vision transcription with an OCR-specific quota."""
import base64
from io import BytesIO
from flask import current_app, g
from services.groq_service import AIError, AIRateLimitError, _parse_json
from services.rate_limit import RateLimitExceeded, consume_ai_call

OCR_INSTRUCTION = ("Transcribe this page exactly as written. Keep numbering, code, symbols and indentation. "
                   "Write [illegible] for words you cannot read. Do not summarise, correct or add anything. "
                   "Return JSON {text, confidence} where confidence is 0 to 1.")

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

def transcribe_page(image_bytes, mime_type="image/jpeg", retries=2):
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
            client = Groq(api_key=current_app.config.get("GROQ_API_KEY"), timeout=30.0, max_retries=0)
            response = client.chat.completions.create(model=model, temperature=0,
                response_format={"type": "json_object"}, messages=[
                    {"role": "system", "content": OCR_INSTRUCTION},
                    {"role": "user", "content": [{"type": "text", "text": OCR_INSTRUCTION},
                        {"type": "image_url", "image_url": {"url": f"data:{mime_type};base64,{encoded}"}}]}])
            result = _parse_json(response.choices[0].message.content)
        except (AIRateLimitError, GroqRateLimitError) as error:
            if isinstance(error, GroqRateLimitError):
                raise AIRateLimitError("OCR is rate-limited. Please wait and try again.") from error
            raise
        except Exception as error:
            current_app.logger.exception("Groq OCR request failed (%s)", type(error).__name__)
            raise AIError("The OCR service could not complete this request. Please try again.") from error
    else:
        try:
            from google import genai
            from google.genai import types
            client = genai.Client(vertexai=True, project=current_app.config.get("VERTEXAI_PROJECT"), location=current_app.config.get("VERTEXAI_LOCATION", "global"))
            response = client.models.generate_content(model=model, contents=[OCR_INSTRUCTION, types.Part.from_bytes(data=image_bytes, mime_type=mime_type)], config=types.GenerateContentConfig(response_mime_type="application/json"))
            result = _parse_json(response.text)
        except Exception as error:
            raise AIError("The OCR service could not complete this request. Please try again.") from error
    text = str(result.get("text") or "")
    confidence = max(0, min(1, float(result.get("confidence", 0))))
    return {"text": text, "confidence": confidence}
