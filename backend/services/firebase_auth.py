"""Firebase Admin Auth helpers for Google sign-in and account deletion."""

from flask import current_app


def _firebase_app():
    import firebase_admin
    from firebase_admin import credentials

    try:
        return firebase_admin.get_app()
    except ValueError:
        credentials_path = current_app.config.get("FIREBASE_CREDENTIALS_PATH", "")
        credential = credentials.Certificate(credentials_path) if credentials_path else credentials.ApplicationDefault()
        project_id = current_app.config.get("FIREBASE_PROJECT_ID") or current_app.config.get("GOOGLE_CLOUD_PROJECT")
        options = {"projectId": project_id} if project_id else None
        return firebase_admin.initialize_app(credential, options=options)


def verify_firebase_id_token(id_token):
    from firebase_admin import auth

    return auth.verify_id_token(id_token, app=_firebase_app())


def get_firebase_user(uid):
    """Return the server-side Firebase user record for a verified UID."""
    if not isinstance(uid, str) or not uid.strip():
        raise ValueError("A Firebase UID is required.")
    from firebase_admin import auth

    return auth.get_user(uid, app=_firebase_app())


def delete_firebase_user(uid):
    from firebase_admin import auth

    auth.delete_user(uid, app=_firebase_app())
