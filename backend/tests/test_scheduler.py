from datetime import date
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from services.scheduler import allocate_topic_slots, build_schedule


def test_largest_remainder_gives_more_slots_to_weaker_topics():
    quotas = allocate_topic_slots(["Strong", "Weak"], 7, {"Strong": 90, "Weak": 30})
    assert sum(quotas.values()) == 7
    assert quotas["Weak"] > quotas["Strong"]


def test_unmeasured_topic_uses_neutral_fifty_percent_weight():
    quotas = allocate_topic_slots(["Unmeasured", "Measured at 50"], 6, {"Measured at 50": 50})
    assert quotas == {"Unmeasured": 3, "Measured at 50": 3}


def test_days_end_the_day_before_exam_and_revision_thresholds():
    today = date(2026, 1, 1)
    for days_until_exam, expected_revision_days in [(2, 0), (3, 1), (4, 1), (5, 2)]:
        exam = date.fromordinal(today.toordinal() + days_until_exam)
        days = build_schedule(["A", "B"], exam, 1, {}, today=today)
        assert len(days) == days_until_exam
        assert days[-1]["date"] == date.fromordinal(exam.toordinal() - 1).isoformat()
        assert sum(day["revision"] for day in days) == expected_revision_days


def test_sessions_have_expected_shape_and_revision_task():
    today = date(2026, 1, 1)
    exam = date(2026, 1, 6)
    days = build_schedule(["Strong", "Weak", "Unmeasured"], exam, 1,
                          {"Strong": 90, "Weak": 20}, today=today)
    assert days[-1]["revision"] is True
    assert days[-1]["sessions"][0]["topic"] == "Weak"
    assert days[-1]["sessions"][0]["task"] == "Revise and redo missed questions"
    for day in days:
        for session in day["sessions"]:
            assert set(session) == {"topic", "minutes", "task", "done", "weak"}
            assert session["done"] is False


def test_unknown_accuracy_is_neutral_and_all_slots_are_allocated():
    days = build_schedule(["Only"], date(2026, 1, 4), 1, {}, today=date(2026, 1, 1))
    study_slots = sum(session["minutes"] // 30 for day in days for session in day["sessions"] if not day["revision"])
    assert study_slots == 4
    assert all(session["weak"] is False for day in days for session in day["sessions"])


def test_past_exam_date_is_rejected():
    import pytest

    with pytest.raises(ValueError, match="future"):
        build_schedule(["A"], date(2025, 12, 31), 1, {}, today=date(2026, 1, 1))
