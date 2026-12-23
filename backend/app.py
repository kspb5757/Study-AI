import os
import tempfile

from flask import Flask, jsonify
from flask_cors import CORS

from config import Config
from routes.analytics import analytics_bp
from routes.intelligence import intelligence_bp
from routes.auth import auth_bp
from routes.exam import exam_bp
from routes.materials import materials_bp
from routes.quiz import quiz_bp
from routes.schedule import schedule_bp
from routes.tutor import tutor_bp
from services.db import create_db


def create_app(config_object=None):
    app = Flask(__name__)
    if isinstance(config_object, dict):
        app.config.from_object(Config)
        app.config.update(config_object)
    else:
        app.config.from_object(config_object or Config)
    jwt_secret = app.config.get("JWT_SECRET")
    jwt_secret_bytes = str(jwt_secret or "").encode("utf-8")
    if jwt_secret == "dev-only-change-me" or len(jwt_secret_bytes) < 32:
        raise RuntimeError("Set a private JWT_SECRET of at least 32 bytes before starting the Firestore-backed API.")
    app.config["MAX_CONTENT_LENGTH"] = int(app.config.get("MAX_UPLOAD_MB", 50)) * 1024 * 1024
    if app.config.get("TESTING") and not (isinstance(config_object, dict) and config_object.get("STORAGE_PATH")):
        app.config["STORAGE_PATH"] = tempfile.mkdtemp(prefix="studyai-test-storage-")
        app.config["STORAGE_BACKEND"] = "memory"
    origins = ["http://localhost:5173", "http://127.0.0.1:5173"]
    extra = app.config.get("CORS_ORIGINS", "")
    if isinstance(extra, str):
        origins.extend(origin.strip() for origin in extra.split(",") if origin.strip())
    elif extra:
        origins.extend(extra)
    CORS(app, resources={r"/api/*": {"origins": "*" if "*" in origins else origins}})
    app.extensions["studyai_db"] = app.config.get("DB_INSTANCE") or create_db(app.config)

    app.register_blueprint(auth_bp)
    app.register_blueprint(materials_bp)
    app.register_blueprint(quiz_bp)
    app.register_blueprint(schedule_bp)
    app.register_blueprint(tutor_bp)
    app.register_blueprint(exam_bp)
    app.register_blueprint(analytics_bp)
    app.register_blueprint(intelligence_bp)

    @app.get("/api/health")
    def health():
        return jsonify(status="ok")

    @app.errorhandler(400)
    def bad_request(error):
        return jsonify(error=getattr(error, "description", "The request is invalid.")), 400

    @app.errorhandler(401)
    def unauthorized(error):
        return jsonify(error=getattr(error, "description", "Authentication is required.")), 401

    @app.errorhandler(404)
    def not_found(error):
        return jsonify(error="The requested resource was not found."), 404

    @app.errorhandler(413)
    def too_large(_error):
        return jsonify(error=f"Uploads must be {app.config['MAX_UPLOAD_MB']} MB or smaller."), 413

    @app.errorhandler(500)
    def server_error(_error):
        app.logger.exception("Unhandled API error")
        return jsonify(error="Something went wrong on the server."), 500

    @app.errorhandler(429)
    def too_many_requests(error):
        response = jsonify(error=getattr(error, "description", "AI provider rate limit reached. Please retry shortly."))
        response.headers["Retry-After"] = str(getattr(error, "retry_after", 30))
        return response, 429

    return app


if __name__ == "__main__":
    debug = os.getenv("FLASK_DEBUG", "0").strip() == "1"
    create_app().run(host="0.0.0.0", port=5000, debug=debug)
