import io
from unittest.mock import patch

from conftest import register_user
from services.groq_service import AIRateLimitError


def _upload_txt(client, token, filename="notes.txt", text=b"Photosynthesis converts light energy into chemical energy. Light reactions capture ATP and NADPH. Calvin cycle fixes carbon dioxide."):
    res = client.post(
        "/api/materials/upload",
        data={"file": (io.BytesIO(text), filename)},
        headers={"Authorization": f"Bearer {token}"},
        content_type="multipart/form-data",
    )
    assert res.status_code in (200, 201), res.get_json()
    return res.get_json()


def _mock_quiz_json(system_prompt, user_prompt):
    if "summary" in system_prompt.lower() or "topics" in user_prompt.lower() and "questions" not in user_prompt.lower():
        return {
            "title": "Biology Notes",
            "overview": "Overview of photosynthesis.",
            "keyPoints": ["Light reactions", "Calvin cycle"],
            "topics": ["Light Reactions", "Calvin Cycle", "ATP Synthesis"],
            "glossary": [],
        }
    return {
        "title": "Photosynthesis Quiz",
        "questions": [
            {
                "type": "mcq",
                "question": "Where do light reactions capture energy?",
                "options": ["ATP and NADPH", "Glucose", "Oxygen only", "Starch"],
                "answer": "ATP and NADPH",
                "explanation": "Light reactions produce ATP and NADPH.",
                "topic": "Light Reactions",
            },
            {
                "type": "true_false",
                "question": "The Calvin cycle fixes carbon dioxide.",
                "options": ["True", "False"],
                "answer": "True",
                "explanation": "Calvin cycle uses ATP/NADPH to fix CO2.",
                "topic": "Calvin Cycle",
            },
        ],
    }


def test_quiz_retakes_material_stats_excluded_questions_and_two_account_isolation(client):
    user_a = register_user(client, name="Alice", email="alice@example.test")
    user_b = register_user(client, name="Bob", email="bob@example.test")
    token_a = user_a["token"]
    token_b = user_b["token"]

    with patch("routes.materials.call_groq_json", side_effect=_mock_quiz_json), \
         patch("routes.quiz.call_groq_json", side_effect=_mock_quiz_json) as mock_quiz_ai:
        mat_a = _upload_txt(client, token_a, "alice-bio.txt")
        mat_b = _upload_txt(client, token_b, "bob-bio.txt")

        # User A generates a quiz -> answers/explanations must not be exposed
        gen_res = client.post(
            "/api/quiz/generate",
            json={"materialId": mat_a["id"], "count": 2, "types": ["mcq", "true_false"], "mode": "balanced"},
            headers={"Authorization": f"Bearer {token_a}"},
        )
        assert gen_res.status_code == 201
        quiz_a = gen_res.get_json()
        for q in quiz_a["questions"]:
            assert "answer" not in q
            assert "explanation" not in q

        # Attempt 1 (50% - 1 of 2 correct)
        sub1 = client.post(
            f"/api/quiz/{quiz_a['quizId']}/submit",
            json={"answers": {"q1": "ATP and NADPH", "q2": "False"}},
            headers={"Authorization": f"Bearer {token_a}"},
        )
        assert sub1.status_code == 200
        assert sub1.get_json()["percent"] == 50

        # Retake same quiz -> Attempt 2 (100% - 2 of 2 correct)
        sub2 = client.post(
            f"/api/quiz/{quiz_a['quizId']}/submit",
            json={"answers": {"q1": "ATP and NADPH", "q2": "True"}},
            headers={"Authorization": f"Bearer {token_a}"},
        )
        assert sub2.status_code == 200
        assert sub2.get_json()["percent"] == 100

        # New quiz with excludedQuestions
        gen2 = client.post(
            "/api/quiz/generate",
            json={
                "materialId": mat_a["id"],
                "count": 2,
                "types": ["mcq", "true_false"],
                "mode": "balanced",
                "excludedQuestions": ["Where do light reactions capture energy?"],
            },
            headers={"Authorization": f"Bearer {token_a}"},
        )
        assert gen2.status_code == 201
        last_prompt = mock_quiz_ai.call_args[0][1]
        assert "Where do light reactions capture energy?" in last_prompt

        # User A attempts & analytics
        attempts_a = client.get("/api/quiz/attempts", headers={"Authorization": f"Bearer {token_a}"}).get_json()
        assert len(attempts_a) == 2
        assert all(mat_a["id"] in item["materialIds"] for item in attempts_a)

        analytics_a = client.get("/api/analytics", headers={"Authorization": f"Bearer {token_a}"}).get_json()
        assert analytics_a["totalAttempts"] == 2
        assert analytics_a["bestScore"] == 100
        assert analytics_a["average"] == 75
        mat_stat = next(m for m in analytics_a["materialAccuracy"] if m["materialId"] == mat_a["id"])
        assert mat_stat["attempts"] == 2
        assert mat_stat["bestScore"] == 100

        # User B takes 1 quiz on their own material (0% - 0 of 2)
        gen_b = client.post(
            "/api/quiz/generate",
            json={"materialId": mat_b["id"], "count": 2, "types": ["mcq", "true_false"], "mode": "balanced"},
            headers={"Authorization": f"Bearer {token_b}"},
        )
        assert gen_b.status_code == 201
        quiz_b = gen_b.get_json()
        sub_b = client.post(
            f"/api/quiz/{quiz_b['quizId']}/submit",
            json={"answers": {"q1": "Glucose", "q2": "False"}},
            headers={"Authorization": f"Bearer {token_b}"},
        )
        assert sub_b.status_code == 200
        assert sub_b.get_json()["percent"] == 0

        # Strict isolation: User B only sees their 1 attempt, cannot read User A's quiz
        attempts_b = client.get("/api/quiz/attempts", headers={"Authorization": f"Bearer {token_b}"}).get_json()
        assert len(attempts_b) == 1
        assert attempts_b[0]["quizId"] == quiz_b["quizId"]

        analytics_b = client.get("/api/analytics", headers={"Authorization": f"Bearer {token_b}"}).get_json()
        assert analytics_b["totalAttempts"] == 1
        assert analytics_b["bestScore"] == 0

        forbidden = client.get(f"/api/quiz/{quiz_a['quizId']}", headers={"Authorization": f"Bearer {token_b}"})
        assert forbidden.status_code == 404


def test_quiz_generate_returns_429_on_ai_rate_limit(client):
    user = register_user(client, name="Sam", email="sam@example.test")
    token = user["token"]
    with patch("routes.materials.call_groq_json", side_effect=_mock_quiz_json):
        mat = _upload_txt(client, token, "sam-bio.txt")

    with patch("routes.quiz.call_groq_json", side_effect=AIRateLimitError("Rate limit reached. Try again shortly.")):
        res = client.post(
            "/api/quiz/generate",
            json={"materialId": mat["id"], "count": 2, "types": ["mcq"], "mode": "balanced"},
            headers={"Authorization": f"Bearer {token}"},
        )
        assert res.status_code == 429
        assert "Rate limit" in res.get_json()["error"]
