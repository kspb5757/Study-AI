def google_claims(**overrides):
    claims = {
        "uid": "google-uid-1",
        "email": "student@example.com",
        "email_verified": True,
        "name": "Student",
        "firebase": {"sign_in_provider": "google.com"},
        "aud": "study-ai-2c3e2",
    }
    claims.update(overrides)
    return claims


def firebase_user(email="student@example.com", verified=True):
    return type("FirebaseUser", (), {"email": email, "email_verified": verified})()


def test_google_login_accepts_verified_google_token(client, monkeypatch):
    monkeypatch.setattr("routes.auth.verify_firebase_id_token", lambda _token: google_claims())
    monkeypatch.setattr("routes.auth.get_firebase_user", lambda _uid: firebase_user())

    response = client.post("/api/auth/google", json={"idToken": "valid-token"})

    assert response.status_code == 200
    assert response.get_json()["user"]["email"] == "student@example.com"


def test_google_login_rejects_unverified_google_token(client, monkeypatch):
    monkeypatch.setattr(
        "routes.auth.verify_firebase_id_token",
        lambda _token: google_claims(email_verified=False),
    )
    monkeypatch.setattr("routes.auth.get_firebase_user", lambda _uid: firebase_user(verified=False))

    response = client.post("/api/auth/google", json={"idToken": "unverified-token"})

    assert response.status_code == 401
    assert response.get_json()["error"] == "Use a Google account with a verified email address."


def test_google_login_rejects_missing_email(client, monkeypatch):
    claims = google_claims()
    claims.pop("email")
    monkeypatch.setattr("routes.auth.verify_firebase_id_token", lambda _token: claims)
    monkeypatch.setattr("routes.auth.get_firebase_user", lambda _uid: firebase_user(email="", verified=False))

    response = client.post("/api/auth/google", json={"idToken": "missing-email-token"})

    assert response.status_code == 401
    assert "did not provide" in response.get_json()["error"]


def test_google_login_rejects_non_google_provider(client, monkeypatch):
    monkeypatch.setattr(
        "routes.auth.verify_firebase_id_token",
        lambda _token: google_claims(firebase={"sign_in_provider": "password"}),
    )
    monkeypatch.setattr("routes.auth.get_firebase_user", lambda _uid: firebase_user())

    response = client.post("/api/auth/google", json={"idToken": "password-token"})

    assert response.status_code == 401


def test_google_login_rejects_wrong_project(client, app, monkeypatch):
    app.config["FIREBASE_PROJECT_ID"] = "expected-project"
    monkeypatch.setattr(
        "routes.auth.verify_firebase_id_token",
        lambda _token: google_claims(aud="other-project"),
    )
    monkeypatch.setattr("routes.auth.get_firebase_user", lambda _uid: firebase_user())

    response = client.post("/api/auth/google", json={"idToken": "wrong-project-token"})

    assert response.status_code == 401
    assert "wrong Firebase project" in response.get_json()["error"]


def test_google_login_logs_safe_claim_diagnostics(client, monkeypatch, caplog):
    monkeypatch.setattr("routes.auth.verify_firebase_id_token", lambda _token: google_claims())
    monkeypatch.setattr("routes.auth.get_firebase_user", lambda _uid: firebase_user())

    with caplog.at_level("INFO"):
        response = client.post("/api/auth/google", json={"idToken": "valid-token"})

    assert response.status_code == 200
    assert "email=student@example.com" in caplog.text
    assert "email_verified=True" in caplog.text
    assert "sign_in_provider=google.com" in caplog.text
    assert "valid-token" not in caplog.text


def test_google_login_handles_firebase_user_lookup_failure(client, monkeypatch):
    monkeypatch.setattr("routes.auth.verify_firebase_id_token", lambda _token: google_claims())
    monkeypatch.setattr("routes.auth.get_firebase_user", lambda _uid: (_ for _ in ()).throw(RuntimeError("lookup failed")))

    response = client.post("/api/auth/google", json={"idToken": "valid-token"})

    assert response.status_code == 401
    assert "could not be verified" in response.get_json()["error"]
