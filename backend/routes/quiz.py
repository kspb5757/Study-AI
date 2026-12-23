import json
import re

from flask import Blueprint, g, jsonify, request

from routes.auth import login_required
from routes.materials import create_summary, persist_summary, resolve_mode
from services.groq_service import AIError, AIRateLimitError, build_context, call_groq_json
from services.db import get_db
from services.materials_store import full_text, get_chunks
from services.modes import DEFAULT_MODE, mode_instructions, quiz_mode_instructions
from utils import utc_now

quiz_bp = Blueprint("quiz", __name__, url_prefix="/api/quiz")
QUESTION_TYPES = {"mcq", "true_false", "short_answer"}


def owned_quiz(quiz_id):
    quiz = get_db().get("quizzes", quiz_id)
    return quiz if quiz and quiz.get("userId") == g.user_id else None


def public_quiz(quiz):
    return {
        "quizId": quiz["id"],
        "title": quiz.get("title", "Study quiz"),
        "mode": quiz.get("mode", DEFAULT_MODE),
        "requestedCount": quiz.get("requestedCount", len(quiz.get("questions", []))),
        "questions": [{key: question.get(key) for key in ("id", "type", "question", "options", "topic")}
                      for question in quiz.get("questions", [])],
    }


def _normalize_question(item, requested_types, allowed_topics):
    if not isinstance(item, dict):
        return None
    kind = item.get("type")
    question = str(item.get("question", "")).strip()
    topic = str(item.get("topic", "")).strip()
    answer = item.get("answer")
    if kind not in requested_types or kind not in QUESTION_TYPES or not question or not topic or answer is None:
        return None
    topic_lookup = {name.casefold(): name for name in allowed_topics}
    topic = topic_lookup.get(topic.casefold())
    if not topic:
        return None
    answer = str(answer).strip()
    if not answer:
        return None
    if kind == "mcq":
        options = item.get("options")
        if not isinstance(options, list) or len(options) != 4:
            return None
        options = [str(option).strip() for option in options]
        if any(not option for option in options) or len({option.casefold() for option in options}) != 4 or answer not in options:
            return None
    elif kind == "true_false":
        if answer.casefold() not in {"true", "false"}:
            return None
        options = ["True", "False"]
    else:
        options = []
    return {"type": kind, "question": question, "options": options, "answer": answer,
            "explanation": str(item.get("explanation", "")).strip(), "topic": topic}


def create_quiz_from_context(material_ids, context, allowed_topics, count=6, types=None, mode=DEFAULT_MODE, title_fallback="Study quiz", excluded_questions=None, forced_topic=None, remediation_id=None):
    """Generate, validate, store, and return a public quiz from supplied source text."""
    requested_types = list(dict.fromkeys(types or ["mcq", "true_false", "short_answer"]))
    prompt = (
        f"Learning mode: {mode.upper()}.\nStyle requirement: {quiz_mode_instructions(mode)}\n\n"
        f"Create {count} useful questions. Use only these requested types: {', '.join(requested_types)}. "
        "Return a JSON object with title and questions array. Each item must have type, question, options, "
        "answer, explanation, topic. MCQ must have exactly four distinct options and answer must exactly match "
        "one option. True/false options should be [\"True\",\"False\"] and answer must be True or False. "
        f"Short answer options must be []. Every topic must exactly match one of these allowed topics: {allowed_topics}. "
        f"Do not invent, combine, or rephrase topic names."
        + (f" Every question topic must be exactly {forced_topic!r}." if forced_topic else "")
        + (f" Do not repeat these earlier question texts: {excluded_questions}." if excluded_questions else "")
        + f"\n\nSOURCE MATERIAL:\n{context}"
    )
    system_prompt = (
        "You create accurate study quizzes. Use ONLY the provided source material. "
        f"{quiz_mode_instructions(mode)} {mode_instructions(mode)}"
    )
    questions = []
    generated = call_groq_json(system_prompt, prompt)

    def add_valid(items):
        for item in items:
            normalized = _normalize_question(item, requested_types, allowed_topics)
            if normalized:
                normalized["id"] = f"q{len(questions) + 1}"
                questions.append(normalized)
                if len(questions) == count:
                    break

    add_valid(generated.get("questions", []))
    if len(questions) < count:
        missing = count - len(questions)
        retry_prompt = (
            f"Create exactly {missing} additional valid questions. The allowed topics are {allowed_topics}. "
            f"Use only these requested types: {', '.join(requested_types)}. "
            "Return a JSON object with a questions array; every question must include type, question, options, "
            "answer, explanation, topic and use an allowed topic exactly. Do not return invalid or invented topics.\n\n"
            f"SOURCE MATERIAL:\n{context}"
        )
        retry_generated = call_groq_json(system_prompt, retry_prompt)
        add_valid(retry_generated.get("questions", []))
    if not questions:
        raise AIError("The AI service did not return any valid questions. Please try again.")

    title = str(generated.get("title", title_fallback)).strip() or title_fallback
    quiz_id = get_db().add("quizzes", {
        "userId": g.user_id,
        "title": title,
        "mode": mode,
        "questions": questions,
        "requestedCount": count,
        "materialIds": material_ids,
        "createdAt": utc_now(),
        **({"remediationId": remediation_id} if remediation_id else {}),
    })
    return public_quiz(get_db().get("quizzes", quiz_id))


@quiz_bp.post("/generate")
@login_required
def generate_quiz():
    body = request.get_json(silent=True) or {}
    mode, mode_error = resolve_mode(body)
    if mode_error:
        return jsonify(error=mode_error), 400
    count = body.get("count", 6)
    types = body.get("types", ["mcq", "true_false", "short_answer"])
    if not isinstance(count, int) or isinstance(count, bool) or not 1 <= count <= 30:
        return jsonify(error="Choose between 1 and 30 questions."), 400
    if not isinstance(types, list) or not types or any(not isinstance(kind, str) or kind not in QUESTION_TYPES for kind in types):
        return jsonify(error="Choose at least one supported question type."), 400

    materials = get_db().query("materials", userId=g.user_id)
    if body.get("materialId"):
        materials = [material for material in materials if material["id"] == body["materialId"]]
    elif body.get("topic"):
        topic = str(body["topic"]).strip().casefold()
        materials = [material for material in materials if topic and (
            any(topic in str(value).casefold() for value in material.get("topics", [])) or
            topic in material.get("preview", "").casefold() or
            topic in full_text(material["id"]).casefold())]
    else:
        return jsonify(error="Choose a material or topic for this quiz."), 400
    if not materials:
        return jsonify(error="No study materials match this quiz. Upload notes or choose another topic."), 404

    allowed_topics = []
    known_topics = set()
    for material in materials:
        topics = [str(topic).strip() for topic in (material.get("topics") or []) if str(topic).strip()]
        if not topics:
            try:
                summary = (material.get("summaries") or {}).get(mode) or material.get("summary")
                if not summary or len(summary.get("topics", [])) < 3:
                    summary = create_summary(material, mode=mode)
                persist_summary(material, mode, summary)
                topics = [str(topic).strip() for topic in (material.get("topics") or []) if str(topic).strip()]
            except AIRateLimitError as error:
                return jsonify(error=str(error)), 429
            except AIError as error:
                return jsonify(error=str(error)), 502
        for topic in topics:
            folded = topic.casefold()
            if folded not in known_topics:
                known_topics.add(folded)
                allowed_topics.append(topic)
    if not allowed_topics:
        return jsonify(error="No usable topics were found in the selected materials."), 400

    chunks = []
    for material in materials:
        chunks.extend(chunk["text"] for chunk in get_chunks(material["id"]))
    context = build_context(chunks, limit=12000)
    raw_excluded = body.get("excludedQuestions")
    excluded_questions = (
        [str(q).strip()[:240] for q in raw_excluded if str(q).strip()][:30]
        if isinstance(raw_excluded, list) else None
    )
    try:
        quiz = create_quiz_from_context(
            [material["id"] for material in materials],
            context,
            allowed_topics,
            count=count,
            types=types,
            mode=mode,
            excluded_questions=excluded_questions or None,
        )
    except AIRateLimitError as error:
        return jsonify(error=str(error)), 429
    except AIError as error:
        return jsonify(error=str(error)), 502
    return jsonify(quiz), 201


@quiz_bp.get("/attempts")
@login_required
def list_attempts():
    attempts = get_db().query("attempts", userId=g.user_id)
    attempts.sort(key=lambda item: item.get("date", ""), reverse=True)
    return jsonify([{
        "id": item.get("id"),
        "quizId": item.get("quizId"),
        "title": item.get("title"),
        "materialIds": item.get("materialIds") or [],
        "date": item.get("date"),
        "percent": item.get("percent", 0),
        "score": item.get("score"),
        "total": item.get("total"),
        "answers": item.get("answers"),
        "results": item.get("results"),
        "perTopic": item.get("perTopic"),
    } for item in attempts])


@quiz_bp.get("/<quiz_id>")
@login_required
def get_quiz(quiz_id):
    quiz = owned_quiz(quiz_id)
    if not quiz:
        return jsonify(error="Quiz not found."), 404
    return jsonify(public_quiz(quiz))


def _keyword_fallback(student_answer, model_answer):
    words = lambda value: {word for word in re.findall(r"[a-z0-9]+", value.casefold()) if len(word) > 2}
    expected, submitted = words(str(model_answer)), words(str(student_answer))
    if not expected or not submitted:
        return False
    return len(expected & submitted) / len(expected) >= 0.5


@quiz_bp.post("/<quiz_id>/submit")
@login_required
def submit_quiz(quiz_id):
    quiz = owned_quiz(quiz_id)
    if not quiz:
        return jsonify(error="Quiz not found."), 404
    body = request.get_json(silent=True) or {}
    answers = body.get("answers", {})
    if not isinstance(answers, dict):
        return jsonify(error="Answers must be provided as an object."), 400

    questions = quiz.get("questions", [])
    short_questions = [question for question in questions if question.get("type") == "short_answer"]
    short_grades = {}
    if short_questions:
        grade_request = [{
            "questionId": question["id"],
            "question": question.get("question", ""),
            "modelAnswer": question.get("answer", ""),
            "studentAnswer": str(answers.get(question["id"], "")).strip(),
        } for question in short_questions]
        try:
            grade_response = call_groq_json(
                "Grade every short answer fairly. Return a JSON object with a grades array; each item must contain questionId, score from 0 to 1, and concise feedback. Include every provided questionId exactly once.",
                "Grade these answers as a batch.\n" + json.dumps(grade_request, ensure_ascii=False),
            )
            grade_rows = grade_response if isinstance(grade_response, list) else grade_response.get("grades", [])
            for row in grade_rows:
                if not isinstance(row, dict) or row.get("questionId") not in {q["id"] for q in short_questions}:
                    continue
                try:
                    grade_score = max(0.0, min(1.0, float(row["score"])))
                except (KeyError, TypeError, ValueError):
                    continue
                short_grades[row["questionId"]] = {
                    "correct": grade_score >= 0.7,
                    "feedback": str(row.get("feedback", "Your answer was reviewed.")),
                }
        except Exception:
            # A failed provider call or rate limit never blocks quiz submission.
            short_grades = {}

    fallback_feedback = "Graded by key ideas because the AI service was unavailable"
    results, topic_totals = [], {}
    for question in questions:
        question_id = question["id"]
        topic = question.get("topic", "Key concepts")
        student_answer = str(answers.get(question_id, "")).strip()
        correct_answer = str(question.get("answer", ""))
        feedback = "Correct." if student_answer.casefold() == correct_answer.casefold() else "Review the correct answer and explanation."
        if question["type"] == "short_answer":
            grade = short_grades.get(question_id)
            if grade:
                correct = grade["correct"]
                feedback = grade["feedback"]
            else:
                correct = _keyword_fallback(student_answer, correct_answer)
                feedback = fallback_feedback
        else:
            correct = student_answer.casefold() == correct_answer.casefold()

        bucket = topic_totals.setdefault(topic, {"correct": 0, "total": 0})
        bucket["total"] += 1
        bucket["correct"] += int(correct)
        results.append({"questionId": question_id, "correct": correct, "correctAnswer": correct_answer,
                        "explanation": question.get("explanation", ""), "feedback": feedback})

    total = len(results)
    score = sum(result["correct"] for result in results)
    percent = round(score * 100 / total) if total else 0
    per_type = {}
    for question, result in zip(questions, results):
        bucket = per_type.setdefault(question.get("type"), {"correct": 0, "total": 0})
        bucket["total"] += 1
        bucket["correct"] += int(result["correct"])
    response = {"score": score, "total": total, "percent": percent, "perTopic": topic_totals, "perType": per_type, "results": results}
    get_db().add("attempts", {
        "userId": g.user_id,
        "quizId": quiz_id,
        "title": quiz.get("title"),
        "materialIds": quiz.get("materialIds") or [],
        "date": utc_now(),
        "score": score,
        "total": total,
        "percent": percent,
        "perTopic": topic_totals,
        "perType": per_type,
        "answers": answers,
        "results": results,
    })
    remediation_id = quiz.get("remediationId")
    if remediation_id:
        remediation = get_db().get("remediations", remediation_id)
        if remediation and remediation.get("userId") == g.user_id and remediation.get("status") == "started":
            before = remediation.get("baselinePercent", 0)
            delta = percent - before
            get_db().update("remediations", remediation_id, {"resultPercent": percent, "delta": delta, "status": "completed"})
            message = "improved" if delta > 0 else "unchanged" if delta == 0 else "dropped"
            response["remediation"] = {"topic": remediation.get("topic"), "before": before, "after": percent, "delta": delta,
                                        "message": f"{message}; recommend another round" if percent < 60 else message}
    return jsonify(response)
