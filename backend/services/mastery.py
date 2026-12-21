"""A simple Bayesian learner model, not deep learning."""
from datetime import datetime, timezone
import math
HALF_LIFE_DAYS = 14.0
def _date(value):
    try:
        parsed = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
        return parsed.replace(tzinfo=parsed.tzinfo or timezone.utc)
    except (TypeError, ValueError): return datetime.now(timezone.utc)
def estimate_mastery(topic, attempts, today=None):
    now = _date(today) if today else datetime.now(timezone.utc); alpha = beta = effective = 1.0
    for attempt in attempts or []:
        counts = (attempt.get("perTopic") or {}).get(topic)
        if not counts or not counts.get("total"): continue
        weight = 0.5 ** (max(0, (now - _date(attempt.get("date"))).total_seconds() / 86400) / HALF_LIFE_DAYS)
        total = float(counts["total"]); correct = max(0, min(total, float(counts.get("correct", 0))))
        alpha += correct * weight; beta += (total - correct) * weight; effective += total * weight
    return {"topic": topic, "mastery": alpha / (alpha + beta), "confidence": 1 - math.exp(-effective / 4)}
def estimate_topics(attempts, topics=None, today=None):
    names = topics or sorted({topic for row in attempts or [] for topic in (row.get("perTopic") or {})})
    return {topic: estimate_mastery(topic, attempts, today=today) for topic in names}
