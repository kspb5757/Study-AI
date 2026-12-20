from datetime import datetime, timezone

from services.modes import DEFAULT_MODE, MODES


def utc_now():
    return datetime.now(timezone.utc).isoformat()


def public_user(user):
    if not user:
        return None
    mode = user.get("learningMode")
    if not isinstance(mode, str) or mode not in MODES:
        mode = DEFAULT_MODE
    return {
        "id": user.get("id"),
        "name": user.get("name"),
        "email": user.get("email"),
        "learningMode": mode,
    }


def public_quiz(quiz):
    if not quiz:
        return None
    return {
        "quizId": quiz["id"],
        "title": quiz.get("title", "Study quiz"),
        "questions": quiz.get("questions", []),
    }
