"""Shared aggregation for quiz analytics and adaptive study plans."""


def build_analytics(attempts, materials=None, quizzes_by_id=None):
    ordered = sorted(attempts, key=lambda item: item.get("date", ""))
    totals = {}
    material_totals = {}
    materials_by_id = {m["id"]: m for m in (materials or []) if m.get("id")}
    quizzes_map = quizzes_by_id or {}

    for attempt in ordered:
        per_topic = attempt.get("perTopic", {})
        if isinstance(per_topic, dict):
            entries = per_topic.items()
        else:  # Support attempts written by earlier API versions.
            entries = ((item.get("topic", "Key concepts"), item) for item in per_topic)
        for name, values in entries:
            bucket = totals.setdefault(str(name), [0, 0])
            bucket[0] += int(values.get("correct", 0) or 0)
            bucket[1] += int(values.get("total", 0) or 0)

        quiz = quizzes_map.get(attempt.get("quizId")) or {}
        mat_ids = attempt.get("materialIds") or quiz.get("materialIds") or []
        pct = float(attempt.get("percent", 0) or 0)
        for mid in mat_ids:
            m_bucket = material_totals.setdefault(mid, {"sum": 0.0, "count": 0, "best": 0.0})
            m_bucket["sum"] += pct
            m_bucket["count"] += 1
            if pct > m_bucket["best"]:
                m_bucket["best"] = pct

    topic_accuracy = [
        {"topic": topic, "percent": round(correct * 100 / total) if total else 0}
        for topic, (correct, total) in totals.items()
    ]
    material_accuracy = [
        {
            "materialId": mid,
            "title": (materials_by_id.get(mid) or {}).get("title") or "Study material",
            "percent": round(vals["sum"] / vals["count"]) if vals["count"] else 0,
            "bestScore": round(vals["best"]) if vals["count"] else 0,
            "attempts": vals["count"],
        }
        for mid, vals in material_totals.items()
    ]
    percents = [float(item.get("percent", 0) or 0) for item in ordered]
    studied_ids = set(material_totals.keys())
    for m in (materials or []):
        if m.get("summary") or m.get("summaries") or m.get("flashcards") or m.get("flashcardSets"):
            studied_ids.add(m["id"])

    return {
        "average": round(sum(percents) / len(percents)) if percents else 0,
        "totalAttempts": len(ordered),
        "quizzesTaken": len(ordered),
        "bestScore": round(max(percents)) if percents else 0,
        "latestScore": round(percents[-1]) if percents else 0,
        "materialsStudied": len(studied_ids),
        "attempts": [
            {
                "quizId": item.get("quizId"),
                "date": item.get("date"),
                "title": item.get("title"),
                "materialIds": item.get("materialIds") or (quizzes_map.get(item.get("quizId")) or {}).get("materialIds") or [],
                "percent": item.get("percent", 0),
                "score": item.get("score"),
                "total": item.get("total"),
            }
            for item in ordered
        ],
        "topicAccuracy": topic_accuracy,
        "weakTopics": [item for item in topic_accuracy if item["percent"] < 60],
        "strongTopics": [item for item in topic_accuracy if item["percent"] >= 75],
        "materialAccuracy": material_accuracy,
    }


def get_user_analytics(db, user_id):
    attempts = db.query("attempts", userId=user_id)
    materials = db.query("materials", userId=user_id)
    quizzes = {q["id"]: q for q in db.query("quizzes", userId=user_id) if q.get("id")}
    return build_analytics(attempts, materials=materials, quizzes_by_id=quizzes)
