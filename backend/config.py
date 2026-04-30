import os
import logging
from dotenv import load_dotenv


logger = logging.getLogger(__name__)
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DOTENV_PATH = os.path.join(BASE_DIR, ".env")
DOTENV_LOADED = load_dotenv(dotenv_path=DOTENV_PATH, override=False)


def _get_env(*keys, default=None):
    for key in keys:
        value = os.getenv(key)
        if value is not None and str(value).strip() != "":
            return value
    return default


def _get_int_env(*keys, default):
    value = _get_env(*keys, default=str(default))
    try:
        return int(value)
    except (TypeError, ValueError):
        return int(default)


class Config:
    DB_HOST = _get_env("DB_HOST", "MYSQL_HOST", default="localhost")
    DB_PORT = _get_int_env("DB_PORT", "MYSQL_PORT", default=3306)
    DB_USER = _get_env("DB_USER", "MYSQL_USER", default="root")
    DB_PASSWORD = _get_env("DB_PASSWORD", "MYSQL_PASSWORD", default="Saurabh@123")
    DB_NAME = _get_env("DB_NAME", "MYSQL_DATABASE", default="interview_platform_v2")

    DB_POOL_NAME = _get_env("DB_POOL_NAME", default="interview_pool")
    DB_POOL_SIZE = _get_int_env("DB_POOL_SIZE", default=5)

    JWT_SECRET_KEY = _get_env("JWT_SECRET_KEY", default="change-this-secret")
    JWT_ALGORITHM = _get_env("JWT_ALGORITHM", default="HS256")
    JWT_EXPIRATION_MINUTES = _get_int_env("JWT_EXPIRATION_MINUTES", default=60)

    LOG_LEVEL = _get_env("LOG_LEVEL", default="INFO")
    MAX_UPLOAD_MB = _get_int_env("MAX_UPLOAD_MB", default=16)

    # Development server (python app.py / flask run)
    FLASK_HOST = _get_env("FLASK_HOST", default="127.0.0.1")
    FLASK_PORT = _get_int_env("FLASK_PORT", default=5000)
    FLASK_DEBUG = _get_env("FLASK_DEBUG", default="true").lower() in ("1", "true", "yes")


logger.info("Dotenv load attempted from: %s (loaded=%s)", DOTENV_PATH, DOTENV_LOADED)
logger.info(
    "DB env at startup: DB_HOST=%s DB_USER=%s DB_PASSWORD=%s",
    Config.DB_HOST,
    Config.DB_USER,
    Config.DB_PASSWORD,
)
