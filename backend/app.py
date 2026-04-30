import logging
from flask import Flask
from flask_cors import CORS

from config import Config

# ROUTES
from routes.auth_routes import auth_bp
from routes.admin_routes import admin_bp
from routes.interview_routes import interview_bp
from routes.answer_routes import answer_bp
from routes.dashboard_routes import dashboard_bp
from routes.cheating_routes import cheating_bp
from routes.speech_routes import speech_bp
from routes.management_routes import management_bp

# UTILS
from utils.db import test_db_connection
from utils.responses import ok, err
from utils.logging_config import configure_logging


def create_app():
    app = Flask(__name__)
    app.config.from_object(Config)

    # Enable CORS
    CORS(app)

    # Logging
    configure_logging(app)

    # File upload limit
    app.config["MAX_CONTENT_LENGTH"] = Config.MAX_UPLOAD_MB * 1024 * 1024

    # Register Blueprints
    app.register_blueprint(auth_bp)
    app.register_blueprint(admin_bp)
    app.register_blueprint(interview_bp)
    app.register_blueprint(answer_bp)
    app.register_blueprint(dashboard_bp)
    app.register_blueprint(cheating_bp)
    app.register_blueprint(speech_bp)
    app.register_blueprint(management_bp)

    # ===== DB TEST =====
    if test_db_connection():
        app.logger.info("✅ Database connected successfully")
    else:
        app.logger.error("❌ Database connection failed")

    # ===== HEALTH CHECK =====
    @app.route("/", methods=["GET"])
    def health():
        return ok("Flask backend is running", data={"status": "ok"})

    # ===== ERROR HANDLERS =====
    @app.errorhandler(404)
    def not_found(e):
        return err("Route not found", 404)

    @app.errorhandler(500)
    def internal_error(e):
        return err("Internal server error", 500)

    @app.before_request
    def log_request_info():
        from flask import request
        app.logger.info("Request: %s %s", request.method, request.url)

    return app


# Create app instance
app = create_app()


# ===== RUN SERVER =====
if __name__ == "__main__":
    logging.info(f"🚀 Server running at http://{Config.FLASK_HOST}:{Config.FLASK_PORT}")
    app.run(
        host=Config.FLASK_HOST,
        port=Config.FLASK_PORT,
        debug=Config.FLASK_DEBUG
    )