from datetime import datetime, timedelta, timezone
from functools import wraps

import jwt
from flask import Blueprint, current_app, g, jsonify, request
from werkzeug.security import check_password_hash, generate_password_hash

from services.db import COLLECTIONS, get_db
from services.firebase_auth import delete_firebase_user, get_firebase_user, verify_firebase_id_token
from services.modes import DEFAULT_MODE, MODES
from utils import public_user, utc_now


auth_bp = Blueprint("auth", __name__, url_prefix="/api/auth")


def login_required(view):
    @wraps(view)
    def wrapped(*args, **kwargs):
        header = request.headers.get("Authorization", "")
        scheme, _, token = header.partition(" ")
        if scheme.lower() != "bearer" or not token:
            return jsonify(error="A bearer token is required."), 401
        try:
            claims = jwt.decode(token, current_app.config["JWT_SECRET"], algorithms=["HS256"])
            user_id = claims.get("sub")
            if not user_id or not get_db().get("users", user_id):
                return jsonify(error="Your session is no longer valid."), 401
        except jwt.ExpiredSignatureError:
            return jsonify(error="Your session has expired. Please sign in again."), 401
        except jwt.InvalidTokenError:
            return jsonify(error="The bearer token is invalid."), 401
        g.user_id = user_id
        return view(*args, **kwargs)

    return wrapped


def issue_token(user_id):
    now = datetime.now(timezone.utc)
    expiry = now + timedelta(days=current_app.config.get("JWT_DAYS", 7))
    return jwt.encode({"sub": user_id, "iat": now, "exp": expiry}, current_app.config["JWT_SECRET"], algorithm="HS256")


@auth_bp.post("/register")
def register():
    body = request.get_json(silent=True) or {}
    name = str(body.get("name", "")).strip()
    email = str(body.get("email", "")).strip().lower()
    password = body.get("password")
    if not name or not email or not isinstance(password, str):
        return jsonify(error="Name, email, and password are required."), 400
    if "@" not in email or len(password) < 8:
        return jsonify(error="Enter a valid email and a password with at least 8 characters."), 400
    db = get_db()
    if db.query("users", email=email):
        return jsonify(error="An account with that email already exists."), 400
    user_id = db.add("users", {
        "name": name,
        "email": email,
        "passwordHash": generate_password_hash(password),
        "learningMode": DEFAULT_MODE,
        "createdAt": utc_now(),
    })
    user = db.get("users", user_id)
    return jsonify(token=issue_token(user_id), user=public_user(user)), 201


@auth_bp.post("/login")
def login():
    body = request.get_json(silent=True) or {}
    email = str(body.get("email", "")).strip().lower()
    password = body.get("password")
    if not email or not isinstance(password, str):
        return jsonify(error="Email and password are required."), 400
    users = get_db().query("users", email=email)
    if not users or not check_password_hash(users[0].get("passwordHash", ""), password):
        return jsonify(error="Email or password is incorrect."), 401
    user = users[0]
    return jsonify(token=issue_token(user["id"]), user=public_user(user))


@auth_bp.post("/google")
def google_login():
    body = request.get_json(silent=True) or {}
    id_token = body.get("idToken")
    if not isinstance(id_token, str) or not id_token.strip():
        return jsonify(error="A Google sign-in token is required."), 400
    try:
        claims = verify_firebase_id_token(id_token)
    except Exception as error:
        current_app.logger.warning("Google sign-in token verification failed: %s", type(error).__name__)
        return jsonify(error="Google sign-in could not be verified. Please try again."), 401

    firebase_uid = claims.get("uid")
    firebase_claims = claims.get("firebase") or {}
    is_google_provider = firebase_claims.get("sign_in_provider") == "google.com"
    expected_project = current_app.config.get("FIREBASE_PROJECT_ID")
    token_project = claims.get("aud")
    try:
        firebase_user = get_firebase_user(firebase_uid) if firebase_uid else None
    except Exception as error:
        current_app.logger.warning("Firebase user lookup failed: %s", type(error).__name__)
        return jsonify(error="Google account could not be verified. Please try again."), 401
    email = str(getattr(firebase_user, "email", "") or "").strip().lower()
    email_verified = bool(getattr(firebase_user, "email_verified", False))
    current_app.logger.info(
        "Google auth claims: email=%s email_verified=%s sign_in_provider=%s project=%s",
        email or "<missing>",
        claims.get("email_verified"),
        firebase_claims.get("sign_in_provider", "<missing>"),
        claims.get("aud", "<missing>"),
    )
    if not firebase_uid or not email:
        return jsonify(error="Google did not provide a verified email address. Check the Google account permissions and try again."), 401
    if not email_verified or not is_google_provider:
        current_app.logger.warning(
            "Google auth rejected: has_uid=%s has_email=%s email_verified=%s sign_in_provider=%s",
            bool(firebase_uid),
            bool(email),
            email_verified,
            firebase_claims.get("sign_in_provider", "<missing>"),
        )
        return jsonify(error="Use a Google account with a verified email address."), 401
    if expected_project and token_project != expected_project:
        current_app.logger.warning("Google auth rejected: token project=%s expected project=%s", token_project, expected_project)
        return jsonify(error="Google sign-in is connected to the wrong Firebase project."), 401

    db = get_db()
    users = db.query("users", firebaseUid=firebase_uid)
    if users:
        user = users[0]
        updates = {}
        if user.get("email") != email:
            updates["email"] = email
        display_name = str(claims.get("name", "")).strip()
        if display_name and not user.get("name"):
            updates["name"] = display_name
        if updates:
            db.update("users", user["id"], updates)
            user = db.get("users", user["id"])
    else:
        email_matches = db.query("users", email=email)
        if email_matches:
            user = email_matches[0]
            if user.get("firebaseUid") and user["firebaseUid"] != firebase_uid:
                return jsonify(
                    error="This email is linked to a different Google account. Sign in with your existing account first, then link this Google account.",
                    code="GOOGLE_ACCOUNT_CONFLICT",
                ), 409
            db.update("users", user["id"], {"firebaseUid": firebase_uid, "authProvider": "google"})
            user = db.get("users", user["id"])
        else:
            user_id = db.add("users", {
                "name": str(claims.get("name", "")).strip() or email.split("@", 1)[0],
                "email": email,
                "firebaseUid": firebase_uid,
                "authProvider": "google",
                "learningMode": DEFAULT_MODE,
                "createdAt": utc_now(),
            })
            user = db.get("users", user_id)

    return jsonify(token=issue_token(user["id"]), user=public_user(user))


@auth_bp.get("/me")
@login_required
def me():
    return jsonify(user=public_user(get_db().get("users", g.user_id)))


@auth_bp.patch("/me")
@login_required
def update_me():
    body = request.get_json(silent=True) or {}
    if "learningMode" not in body:
        return jsonify(error="learningMode is required."), 400
    mode = body.get("learningMode")
    if not isinstance(mode, str) or mode not in MODES:
        return jsonify(error="Choose a valid learning mode: beginner, exam, or deep."), 400
    db = get_db()
    db.update("users", g.user_id, {"learningMode": mode})
    return jsonify(user=public_user(db.get("users", g.user_id)))


@auth_bp.delete("/me")
@login_required
def delete_me():
    db = get_db()
    user = db.get("users", g.user_id)
    if user and user.get("firebaseUid"):
        try:
            delete_firebase_user(user["firebaseUid"])
        except Exception as error:
            current_app.logger.warning("Google account deletion failed: %s", type(error).__name__)
            return jsonify(error="We could not delete your Google sign-in account. Please try again."), 502
    for collection in COLLECTIONS:
        for document in db.query(collection, userId=g.user_id):
            db.delete(collection, document["id"])
    db.delete("users", g.user_id)
    return "", 204
