"""Pure Python adaptive schedule construction."""

from datetime import date, timedelta
import math


REVISION_TASK = "Revise and redo missed questions"
STUDY_TASK = "Review notes and practise recall"


def _measured_accuracy(topic, accuracy):
    if topic not in accuracy:
        return None
    try:
        value = float(accuracy[topic])
    except (TypeError, ValueError):
        return None
    return max(0.0, min(100.0, value)) if math.isfinite(value) else None


def _accuracy_for(topic, accuracy):
    measured = _measured_accuracy(topic, accuracy)
    return 50.0 if measured is None else measured


def _is_weak(topic, accuracy):
    measured = _measured_accuracy(topic, accuracy)
    return measured is not None and measured < 60


def allocate_topic_slots(topics, slots, accuracy, mastery=None):
    """Allocate integer slot quotas by adaptive weights and largest remainder."""
    topics = list(dict.fromkeys(topics))
    if not topics or slots <= 0:
        return {topic: 0 for topic in topics}
    weights = {topic: 1 + 2 * (1 - (mastery[topic] if mastery and topic in mastery else _accuracy_for(topic, accuracy)) / 100) for topic in topics}
    weight_sum = sum(weights.values())
    exact = {topic: slots * weight / weight_sum for topic, weight in weights.items()}
    quotas = {topic: int(value) for topic, value in exact.items()}
    remainder = slots - sum(quotas.values())
    ranked = sorted(topics, key=lambda topic: (-(exact[topic] - quotas[topic]), topics.index(topic)))
    for topic in ranked[:remainder]:
        quotas[topic] += 1
    return quotas


def _slot_sequence(quotas, topics):
    remaining = dict(quotas)
    sequence = []
    previous = None
    topic_rank = {topic: index for index, topic in enumerate(topics)}
    while sum(remaining.values()):
        available = [topic for topic in topics if remaining.get(topic, 0) and (topic != previous or len(topics) == 1)]
        if not available:
            available = [topic for topic in topics if remaining.get(topic, 0)]
        chosen = max(available, key=lambda topic: (remaining[topic], -topic_rank[topic]))
        sequence.append(chosen)
        remaining[chosen] -= 1
        previous = chosen
    return sequence


def _sessions_from_topics(sequence, accuracy, task, minutes=30):
    sessions = []
    for topic in sequence:
        weak = _is_weak(topic, accuracy)
        if sessions and sessions[-1]["topic"] == topic:
            sessions[-1]["minutes"] += minutes
        else:
            sessions.append({"topic": topic, "minutes": minutes, "task": task,
                             "done": False, "weak": weak})
    return sessions


def build_schedule(topics, exam_date, hours_per_day, accuracy, today=None):
    """Build days from today through the day before an exam (date objects)."""
    today = today or date.today()
    if isinstance(exam_date, str):
        exam_date = date.fromisoformat(exam_date)
    if exam_date <= today:
        raise ValueError("The exam date must be in the future.")
    try:
        hours_per_day = float(hours_per_day)
    except (TypeError, ValueError) as error:
        raise ValueError("Study hours must be a positive number.") from error
    if hours_per_day <= 0:
        raise ValueError("Study hours must be a positive number.")

    topics = list(dict.fromkeys(str(topic).strip() for topic in topics if str(topic).strip()))
    day_count = (exam_date - today).days
    slots_per_day = max(1, int(hours_per_day * 60 // 30))
    if day_count < 3:
        revision_count = 0
    elif day_count < 5:
        revision_count = 1
    else:
        revision_count = 2
    study_day_count = day_count - revision_count
    quotas = allocate_topic_slots(topics, study_day_count * slots_per_day, accuracy)
    sequence = _slot_sequence(quotas, topics) if topics else []
    weak_first = sorted(topics, key=lambda topic: (not _is_weak(topic, accuracy),
                                                   _accuracy_for(topic, accuracy), topics.index(topic)))

    days = []
    cursor = 0
    for day_index in range(day_count):
        current_date = today + timedelta(days=day_index)
        revision = day_index >= study_day_count and revision_count > 0
        if revision:
            order = weak_first
            slot_topics = [order[index % len(order)] for index in range(min(slots_per_day, len(order)))] if order else []
            # Use all revision capacity when there are topics, cycling through the weak-first order.
            if order and slots_per_day > len(slot_topics):
                slot_topics.extend(order[index % len(order)] for index in range(len(slot_topics), slots_per_day))
            sessions = _sessions_from_topics(slot_topics, accuracy, REVISION_TASK)
        else:
            slot_topics = sequence[cursor:cursor + slots_per_day]
            cursor += len(slot_topics)
            sessions = _sessions_from_topics(slot_topics, accuracy, STUDY_TASK)
        days.append({"date": current_date.isoformat(), "revision": revision, "sessions": sessions})
    return days
