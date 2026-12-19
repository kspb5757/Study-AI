"""Shared aggregation for quiz analytics and adaptive study plans."""


def build_analytics(attempts):
    ordered = sorted(attempts, key=lambda item: item.get("date", ""))
    totals = {}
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

    topic_accuracy = [
        {"topic": topic, "percent": round(correct * 100 / total) if total else 0}
        for topic, (correct, total) in totals.items()
    ]
    return {
        "average": round(sum(float(item.get("percent", 0) or 0) for item in ordered) / len(ordered)) if ordered else 0,
        "attempts": [{"date": item.get("date"), "title": item.get("title"), "percent": item.get("percent", 0)}
                     for item in ordered],
        "topicAccuracy": topic_accuracy,
        "weakTopics": [item for item in topic_accuracy if item["percent"] < 60],
    }


def get_user_analytics(db, user_id):
    return build_analytics(db.query("attempts", userId=user_id))
