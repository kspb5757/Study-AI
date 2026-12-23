from collections import defaultdict
from services.db import get_db
from services.mastery import estimate_mastery
from services.materials_store import get_chunks
from services.retrieval import retrieve


def topic_overview(user_id):
    rows = get_db().query("attempts", userId=user_id)
    rows.sort(key=lambda row: row.get("date", ""))
    materials_by_id = {m["id"]: m for m in get_db().query("materials", userId=user_id) if m.get("id")}
    quizzes_by_id = {q["id"]: q for q in get_db().query("quizzes", userId=user_id) if q.get("id")}

    topics, type_totals = {}, defaultdict(lambda: {"correct": 0, "total": 0})
    wrong_questions = []

    for attempt in rows:
        quiz = quizzes_by_id.get(attempt.get("quizId")) or get_db().get("quizzes", attempt.get("quizId")) or {}
        if quiz and quiz.get("userId") and quiz.get("userId") != user_id:
            quiz = {}
        material_id = (attempt.get("materialIds") or quiz.get("materialIds") or [None])[0]
        for topic, counts in (attempt.get("perTopic") or {}).items():
            key = (topic, material_id)
            entry = topics.setdefault(key, {"topic": topic, "materialId": material_id, "percents": [], "lastPracticed": attempt.get("date")})
            if counts.get("total"):
                entry["percents"].append(round(counts.get("correct", 0) * 100 / counts["total"]))
            entry["lastPracticed"] = attempt.get("date")
        for kind, counts in (attempt.get("perType") or {}).items():
            type_totals[kind]["correct"] += counts.get("correct", 0)
            type_totals[kind]["total"] += counts.get("total", 0)

        results = attempt.get("results") or []
        answers = attempt.get("answers") or {}
        q_by_id = {q.get("id"): q for q in (quiz.get("questions") or [])}
        for res in results:
            if res.get("correct") is False:
                q_obj = q_by_id.get(res.get("questionId")) or {}
                wrong_questions.append({
                    "quizId": attempt.get("quizId"),
                    "quizTitle": attempt.get("title") or quiz.get("title") or "Study quiz",
                    "date": attempt.get("date"),
                    "topic": q_obj.get("topic") or "Key concepts",
                    "question": q_obj.get("question") or "",
                    "yourAnswer": answers.get(res.get("questionId"), ""),
                    "correctAnswer": res.get("correctAnswer") or q_obj.get("answer") or "",
                    "explanation": res.get("explanation") or q_obj.get("explanation") or "",
                })

    output = []
    for entry in topics.values():
        scores = entry["percents"]; latest = scores[-1] if scores else 0; previous = scores[-2] if len(scores) > 1 else latest
        model = estimate_mastery(entry["topic"], rows)
        status_score = round(model["mastery"] * 100) if model["confidence"] >= 0.4 else latest
        mat = materials_by_id.get(entry["materialId"]) or {}
        pages_to_revise = []
        if entry["materialId"] and mat:
            chunks = retrieve(get_chunks(entry["materialId"]), entry["topic"], top_k=4)
            pages_to_revise = sorted({c.get("page") for c in chunks if c.get("page")})
        output.append({
            "topic": entry["topic"],
            "materialId": entry["materialId"],
            "materialTitle": mat.get("title") or "Study material",
            "attempts": len(scores),
            "firstPercent": scores[0] if scores else 0,
            "latestPercent": latest,
            "mastery": model["mastery"],
            "confidence": model["confidence"],
            "pagesToRevise": pages_to_revise,
            "trend": "improving" if latest >= previous + 10 else "declining" if latest <= previous - 10 else "flat",
            "status": "mastered" if status_score >= 80 else "on track" if status_score >= 60 else "struggling",
            "lastPracticed": entry["lastPracticed"],
        })
    output.sort(key=lambda row: (row["status"] != "struggling", row["latestPercent"], row["topic"]))

    total_correct = sum(v["correct"] for v in type_totals.values()); total_questions = sum(v["total"] for v in type_totals.values())
    eligible = {k: v for k, v in type_totals.items() if v["total"] >= 3}
    strongest = max(eligible, key=lambda k: eligible[k]["correct"] / eligible[k]["total"]) if eligible else None
    weakest = min(eligible, key=lambda k: eligible[k]["correct"] / eligible[k]["total"]) if eligible else None
    remediations = get_db().query("remediations", userId=user_id)
    completed = sum(1 for row in remediations if row.get("status") == "completed")

    wrong_questions.sort(key=lambda item: item.get("date", ""), reverse=True)
    return {
        "topics": output,
        "wrongQuestions": [q for q in wrong_questions if q.get("question")][:12],
        "behaviour": {
            "strongestType": strongest,
            "weakestType": weakest,
            "averageScore": round(total_correct * 100 / total_questions) if total_questions else 0,
            "quizzesTaken": len(rows),
            "remediationsCompleted": completed,
        },
    }
