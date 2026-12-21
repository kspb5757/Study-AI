from services.ocr import _provider_error
from services.groq_service import AIError, AIRateLimitError


class FakeError(Exception):
    pass


def test_ocr_connection_error_is_actionable():
    error = _provider_error(FakeError("connection refused"))
    assert isinstance(error, AIError)
    assert "unreachable" in str(error)


def test_ocr_rate_limit_is_distinct():
    error = FakeError("rate limit")
    error.status_code = 429
    assert isinstance(_provider_error(error), AIRateLimitError)


def test_ocr_auth_error_does_not_expose_credentials():
    error = _provider_error(FakeError("authentication failed"))
    assert "credentials" in str(error)
    assert "sk-" not in str(error)


def test_ocr_model_error_is_actionable():
    error = _provider_error(FakeError("model does not support image input"))
    assert "model" in str(error).lower()
    assert "image" in str(error).lower()
