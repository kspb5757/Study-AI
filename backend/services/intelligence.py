from collections import defaultdict
from services.db import get_db
from services.mastery import estimate_mastery

def topic_overview(user_id):
    rows = get_db().query("attempts", userId=user_id)
    rows.sort(key=lambda row: row.get("date", ""))
    topics, type_totals = {}, defaultdict(lambda: {"correct": 0, "total": 0})
    for attempt in rows:
        quiz = get_db().get("quizzes", attempt.get("quizId")) or {}
        material_id = (quiz.get("materialIds") or [None])[0]
        for topic, counts in (attempt.get("perTopic") or {}).items():
            key = (topic, material_id)
            entry = topics.setdefault(key, {"topic": topic, "materialId": material_id, "percents": [], "lastPracticed": attempt.get("date")})
            if counts.get("total"):
                entry["percents"].append(round(counts.get("correct", 0) * 100 / counts["total"]))
            entry["lastPracticed"] = attempt.get("date")
        for kind, counts in (attempt.get("perType") or {}).items():
            type_totals[kind]["correct"] += counts.get("correct", 0)
            type_totals[kind]["total"] += counts.get("total", 0)
    output = []
    for entry in topics.values():
        scores = entry["percents"]; latest = scores[-1] if scores else 0; previous = scores[-2] if len(scores) > 1 else latest
        model = estimate_mastery(entry["topic"], rows)
        status_score = round(model["mastery"] * 100) if model["confidence"] >= 0.4 else latest
        output.append({"topic": entry["topic"], "materialId": entry["materialId"], "attempts": len(scores), "firstPercent": scores[0] if scores else 0, "latestPercent": latest, "mastery": model["mastery"], "confidence": model["confidence"],
                       "trend": "improving" if latest >= previous + 10 else "declining" if latest <= previous - 10 else "flat",
                       "status": "mastered" if status_score >= 80 else "on track" if status_score >= 60 else "struggling", "lastPracticed": entry["lastPracticed"]})
    output.sort(key=lambda row: (row["status"] != "struggling", row["latestPercent"], row["topic"]))
    total_correct = sum(v["correct"] for v in type_totals.values()); total_questions = sum(v["total"] for v in type_totals.values())
    eligible = {k: v for k, v in type_totals.items() if v["total"] >= 3}
    strongest = max(eligible, key=lambda k: eligible[k]["correct"] / eligible[k]["total"]) if eligible else None
    weakest = min(eligible, key=lambda k: eligible[k]["correct"] / eligible[k]["total"]) if eligible else None
    completed = sum(1 for row in get_db().query("remediations", userId=user_id) if row.get("status") == "completed")
    return {"topics": output, "behaviour": {"strongestType": strongest, "weakestType": weakest, "averageScore": round(total_correct * 100 / total_questions) if total_questions else 0, "quizzesTaken": len(rows), "remediationsCompleted": completed}}
