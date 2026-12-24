"""Firebase Admin Auth helpers for Google sign-in."""

from flask import current_app


def _firebase_app():
    import firebase_admin
    from firebase_admin import credentials
    try:
        return firebase_admin.get_app()
    except ValueError:
        path = current_app.config.get("FIREBASE_CREDENTIALS_PATH", "")
        credential = credentials.Certificate(path) if path else credentials.ApplicationDefault()
        project_id = current_app.config.get("FIREBASE_PROJECT_ID") or current_app.config.get("GOOGLE_CLOUD_PROJECT")
        return firebase_admin.initialize_app(credential, {"projectId": project_id} if project_id else None)


def verify_firebase_id_token(id_token):
    from firebase_admin import auth
    return auth.verify_id_token(id_token, app=_firebase_app())


def get_firebase_user(uid):
    from firebase_admin import auth
    return auth.get_user(uid, app=_firebase_app())
