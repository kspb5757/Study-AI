def test_google_login_accepts_verified_google_user(client, monkeypatch):
    monkeypatch.setattr("routes.auth.verify_firebase_id_token", lambda _: {"uid": "uid-1", "email": "user@example.com", "firebase": {"sign_in_provider": "google.com"}, "aud": "study-ai-2c3e2"})
    monkeypatch.setattr("routes.auth.get_firebase_user", lambda _: type("User", (), {"email": "user@example.com", "email_verified": True, "provider_data": []})())
    response = client.post("/api/auth/google", json={"idToken": "token"})
    assert response.status_code == 200


def test_google_login_rejects_unverified_user(client, monkeypatch):
    monkeypatch.setattr("routes.auth.verify_firebase_id_token", lambda _: {"uid": "uid-1", "firebase": {"sign_in_provider": "google.com"}, "aud": "study-ai-2c3e2"})
    monkeypatch.setattr("routes.auth.get_firebase_user", lambda _: type("User", (), {"email": "user@example.com", "email_verified": False, "provider_data": []})())
    response = client.post("/api/auth/google", json={"idToken": "token"})
    assert response.status_code == 401
