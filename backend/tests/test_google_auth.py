def google_claims(**overrides):
    claims = {
        "uid": "google-uid-1",
        "email": "student@example.com",
        "email_verified": True,
        "name": "Student",
        "firebase": {"sign_in_provider": "google.com"},
    }
    claims.update(overrides)
    return claims


def test_google_login_accepts_verified_google_token(client, monkeypatch):
    monkeypatch.setattr("routes.auth.verify_firebase_id_token", lambda _token: google_claims())

    response = client.post("/api/auth/google", json={"idToken": "valid-token"})

    assert response.status_code == 200
    assert response.get_json()["user"]["email"] == "student@example.com"


def test_google_login_rejects_unverified_google_token(client, monkeypatch):
    monkeypatch.setattr(
        "routes.auth.verify_firebase_id_token",
        lambda _token: google_claims(email_verified=False),
    )

    response = client.post("/api/auth/google", json={"idToken": "unverified-token"})

    assert response.status_code == 401
    assert response.get_json()["error"] == "Use a Google account with a verified email address."


def test_google_login_rejects_non_google_provider(client, monkeypatch):
    monkeypatch.setattr(
        "routes.auth.verify_firebase_id_token",
        lambda _token: google_claims(firebase={"sign_in_provider": "password"}),
    )

    response = client.post("/api/auth/google", json={"idToken": "password-token"})

    assert response.status_code == 401


def test_google_login_logs_safe_claim_diagnostics(client, monkeypatch, caplog):
    monkeypatch.setattr("routes.auth.verify_firebase_id_token", lambda _token: google_claims())

    with caplog.at_level("INFO"):
        response = client.post("/api/auth/google", json={"idToken": "valid-token"})

    assert response.status_code == 200
    assert "email=student@example.com" in caplog.text
    assert "email_verified=True" in caplog.text
    assert "sign_in_provider=google.com" in caplog.text
    assert "valid-token" not in caplog.text
