"""Deterministic exam readiness estimator built on StudyAI activity."""

from datetime import date

from services.scheduler import REVISION_TASK, _is_weak, build_schedule
from services.mastery import estimate_topics

DISCLAIMER = "Estimated readiness based on your StudyAI activity. It is not a prediction of exam results."
NOT_ENOUGH_DATA = "Not enough data yet"
PLAN_ASSUMPTIONS = (
    "Plan assumptions: topics have equal weight, unmeasured topics have no demonstrated performance yet, "
    "and the plan assumes you complete the suggested sessions. It uses only activity recorded in StudyAI."
)


def material_subject(material):
    """Return a material's display subject, defaulting to its title."""
    return str(material.get("subject") or material.get("title") or "General").strip() or "General"


def readiness_band(score):
    """Map an integer readiness score to its label band."""
    if score is None:
        return NOT_ENOUGH_DATA
    if score < 40:
        return "Low"
    if score < 70:
        return "Moderate"
    return "Good"


def classify_status(performance, attempt_series=None, has_measured=True):
    """Classify a subject's preparation status using the strict rule order."""
    if not has_measured:
        return NOT_ENOUGH_DATA
    if performance >= 80:
        return "Strong"
    if performance < 50:
        return "Weak"
    series = list(attempt_series or [])
    if len(series) >= 3:
        latest_two_avg = sum(series[-2:]) / 2.0
        earlier_avg = sum(series[:-2]) / len(series[:-2])
        if latest_two_avg - earlier_avg >= 10.0:
            return "Improving"
    return "Needs revision"


def compute_time_pressure(hours_needed, hours_available):
    """Classify available study hours against estimated hours needed."""
    if hours_needed <= 0 or hours_available >= hours_needed * 1.2:
        return "comfortable"
    if hours_available >= hours_needed:
        return "tight"
    return "insufficient"


def compute_revision_ratio(schedule, today=None):
    """Compute done / planned sessions up to ``today`` from the latest schedule."""
    if not schedule:
        return 0.0, 0, 0
    today = today or date.today()
    today_iso = today.isoformat()
    planned = 0
    done = 0
    for day in schedule.get("days") or []:
        day_date = str(day.get("date", ""))[:10]
        if day_date and day_date > today_iso:
            continue
        for session in day.get("sessions") or []:
            planned += 1
            if session.get("done"):
                done += 1
    if planned == 0:
        return 0.0, 0, 0
    return done / planned, done, planned


def _parse_per_topic(attempt):
    per_topic = attempt.get("perTopic", {})
    if isinstance(per_topic, dict):
        return list(per_topic.items())
    return [(item.get("topic", "Key concepts"), item) for item in per_topic]


def _aggregate_attempts(attempts):
    ordered = sorted(attempts or [], key=lambda item: str(item.get("date", "")))
    totals = {}
    for attempt in ordered:
        for name, values in _parse_per_topic(attempt):
            total = int(values.get("total", 0) or 0)
            correct = int(values.get("correct", 0) or 0)
            if total <= 0:
                continue
            key = str(name).strip()
            bucket = totals.setdefault(key, [0, 0])
            bucket[0] += correct
            bucket[1] += total
    accuracy = {topic: (correct * 100.0 / total) for topic, (correct, total) in totals.items() if total > 0}
    return ordered, accuracy


def _subject_attempt_series(ordered_attempts, subject_topic_keys):
    series = []
    for attempt in ordered_attempts:
        correct_sum = 0
        total_sum = 0
        for name, values in _parse_per_topic(attempt):
            if str(name).strip().casefold() not in subject_topic_keys:
                continue
            total = int(values.get("total", 0) or 0)
            correct = int(values.get("correct", 0) or 0)
            if total > 0:
                correct_sum += correct
                total_sum += total
        if total_sum > 0:
            series.append(correct_sum * 100.0 / total_sum)
    return series


def build_readiness_plan(all_topics, completed_keys, exam_date, hours_per_day, accuracy, today=None):
    """Reuse ``build_schedule`` while giving completed topics ONLY revision slots."""
    today = today or date.today()
    unique_topics = list(dict.fromkeys(str(t).strip() for t in all_topics if str(t).strip()))
    incomplete = [t for t in unique_topics if t.casefold() not in completed_keys]
    completed = [t for t in unique_topics if t.casefold() in completed_keys]

    days = build_schedule(incomplete, exam_date, hours_per_day, accuracy, today=today)
    if completed and days:
        revision_days = [day for day in days if day.get("revision")]
        if not revision_days:
            days[-1]["revision"] = True
            revision_days = [days[-1]]
        for idx, topic in enumerate(completed):
            target_day = revision_days[idx % len(revision_days)]
            existing_topics = {s["topic"].casefold() for s in target_day["sessions"]}
            if topic.casefold() not in existing_topics:
                target_day["sessions"].append({
                    "topic": topic,
                    "minutes": 30,
                    "task": REVISION_TASK,
                    "done": False,
                    "weak": _is_weak(topic, accuracy),
                })
    return days


def compute_readiness(
    materials,
    attempts,
    latest_schedule,
    exam_date,
    hours_per_day,
    subjects_filter=None,
    completed_topics=None,
    today=None,
):
    """Compute deterministic per-subject and overall exam readiness estimates."""
    today = today or date.today()
    if isinstance(exam_date, str):
        exam_date = date.fromisoformat(exam_date)
    if exam_date <= today:
        raise ValueError("The exam date must be in the future.")
    hours_per_day = float(hours_per_day)
    if hours_per_day <= 0:
        raise ValueError("Study hours must be a positive number.")

    filter_keys = {
        str(s).strip().casefold() for s in (subjects_filter or []) if isinstance(s, str) and s.strip()
    }
    completed_keys = {
        str(t).strip().casefold() for t in (completed_topics or []) if isinstance(t, str) and t.strip()
    }

    grouped = {}
    for material in materials or []:
        subject = material_subject(material)
        if filter_keys and subject.casefold() not in filter_keys:
            continue
        bucket = grouped.setdefault(subject, [])
        for topic in (material.get("topics") or []):
            clean = str(topic).strip()
            if clean and clean not in bucket:
                bucket.append(clean)

    ordered_attempts, raw_accuracy = _aggregate_attempts(attempts)
    mastery_by_topic = estimate_topics(attempts, today=today)
    accuracy_by_key = {k.casefold(): (value["mastery"] * 100 if value["confidence"] >= 0.4 else raw_accuracy[k]) for k, value in mastery_by_topic.items()}
    revision_ratio, revision_done, revision_planned = compute_revision_ratio(latest_schedule, today=today)

    subject_rows = []
    all_topics = []
    seen_topic_keys = set()
    uncovered_topics = []
    weak_topics = []
    has_any_activity = revision_done > 0

    for subject, topics in grouped.items():
        topic_keys = {t.casefold() for t in topics}
        for topic in topics:
            key = topic.casefold()
            if key not in seen_topic_keys:
                seen_topic_keys.add(key)
                all_topics.append(topic)

        measured_values = [accuracy_by_key[t.casefold()] for t in topics if t.casefold() in accuracy_by_key]
        has_measured = len(measured_values) > 0
        # Stabilize values such as 0.8 + 0.4, which otherwise become
        # 59.999999... and can lower the final integer score unexpectedly.
        performance = round(sum(measured_values) / len(measured_values), 10) if has_measured else 0.0
        covered_count = sum(
            1 for t in topics if (t.casefold() in completed_keys or t.casefold() in accuracy_by_key)
        )
        if has_measured or any(t.casefold() in completed_keys for t in topics):
            has_any_activity = True

        coverage = (covered_count / len(topics)) if topics else 0.0
        readiness = round(0.5 * performance + 0.3 * coverage * 100 + 0.2 * revision_ratio * 100)
        series = _subject_attempt_series(ordered_attempts, topic_keys)
        status = classify_status(performance, series, has_measured=has_measured)

        for topic in topics:
            key = topic.casefold()
            is_covered = key in completed_keys or key in accuracy_by_key
            if not is_covered and topic not in uncovered_topics:
                uncovered_topics.append(topic)
            if key in accuracy_by_key and accuracy_by_key[key] < 60 and topic not in weak_topics:
                weak_topics.append(topic)

        subject_rows.append({
            "subject": subject,
            "topics": topics,
            "topicCount": len(topics),
            "measuredTopicCount": len(measured_values),
            "performance": round(performance) if has_measured else None,
            "coverage": round(coverage * 100),
            "revision": round(revision_ratio * 100),
            "readiness": readiness if (has_measured or covered_count > 0 or revision_done > 0) else None,
            "status": status,
            "_rawPerformance": performance,
            "_rawCoverage": coverage,
            "_rawReadiness": readiness,
        })

    days_available = (exam_date - today).days
    hours_available = round(days_available * hours_per_day, 1)
    hours_needed = round(1.0 * len(uncovered_topics) + 1.5 * len(weak_topics), 1)
    pressure = compute_time_pressure(hours_needed, hours_available)

    has_enough_data = bool(all_topics) and has_any_activity
    if has_enough_data:
        weight_sum = sum(max(1, row["topicCount"]) for row in subject_rows if row["topicCount"] > 0)
        weighted_rows = [row for row in subject_rows if row["topicCount"] > 0]
        overall_readiness = round(
            sum(row["_rawReadiness"] * row["topicCount"] for row in weighted_rows) / weight_sum
        )
        overall_perf = round(
            sum(row["_rawPerformance"] * row["topicCount"] for row in weighted_rows) / weight_sum
        )
        overall_cov = round(
            sum(row["_rawCoverage"] * 100 * row["topicCount"] for row in weighted_rows) / weight_sum
        )
        overall_rev = round(revision_ratio * 100)
        label = readiness_band(overall_readiness)
    else:
        overall_readiness = None
        overall_perf = None
        overall_cov = None
        overall_rev = round(revision_ratio * 100) if revision_planned else None
        label = NOT_ENOUGH_DATA

    # Strip internal floats from response.
    clean_subjects = [
        {key: val for key, val in row.items() if not key.startswith("_")}
        for row in subject_rows
    ]

    accuracy_for_scheduler = {}
    for topic in all_topics:
        key = topic.casefold()
        if key in accuracy_by_key:
            accuracy_for_scheduler[topic] = round(accuracy_by_key[key])

    plan_days = build_readiness_plan(
        all_topics, completed_keys, exam_date, hours_per_day, accuracy_for_scheduler, today=today
    )

    return {
        "hasEnoughData": has_enough_data,
        "readiness": overall_readiness,
        "label": label,
        "disclaimer": DISCLAIMER,
        "components": {
            "performance": overall_perf,
            "coverage": overall_cov,
            "revision": overall_rev,
        },
        "subjects": clean_subjects,
        "hoursNeeded": hours_needed,
        "hoursAvailable": hours_available,
        "daysRemaining": days_available,
        "timePressure": pressure,
        "uncoveredTopics": uncovered_topics,
        "weakTopics": weak_topics,
        "plan": plan_days,
        "planAssumptions": PLAN_ASSUMPTIONS,
    }


def fallback_explanation(prediction):
    """Deterministic 2-sentence explanation used if the AI call is unavailable."""
    if not prediction.get("hasEnoughData"):
        return (
            "There is not enough StudyAI activity yet to estimate your exam readiness. "
            "The plan below is a provisional starting plan: it assumes equal topic weight and that you complete the suggested sessions. "
            "Take a quiz or mark completed topics to replace these assumptions with your activity."
        )
    comps = prediction["components"]
    return (
        f"Your estimated readiness is {prediction['readiness']}% ({prediction['label']}), "
        f"combining {comps['performance']}% performance, {comps['coverage']}% topic coverage, "
        f"and {comps['revision']}% revision completion. "
        f"You have {prediction['hoursAvailable']} hours available versus roughly "
        f"{prediction['hoursNeeded']} hours needed ({prediction['timePressure']})."
    )
