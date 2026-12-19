from datetime import datetime, timezone


def utc_now():
    return datetime.now(timezone.utc).isoformat()


def public_user(user):
    if not user:
        return None
    return {key: user.get(key) for key in ("id", "name", "email")}


def public_quiz(quiz):
    if not quiz:
        return None
    return {
        "quizId": quiz["id"],
        "title": quiz.get("title", "Study quiz"),
        "questions": quiz.get("questions", []),
    }
