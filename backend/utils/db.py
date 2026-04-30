import logging
import os
import threading

import mysql.connector
from mysql.connector import errorcode
from mysql.connector import pooling

from config import Config

_pool_lock = threading.Lock()
_connection_pool = None
_pool_config = None
logger = logging.getLogger(__name__)


def _build_connection_config(auth_plugin=None):
    if not Config.DB_PASSWORD:
        raise ValueError(
            "DB_PASSWORD is empty. Refusing to initialize MySQL connectivity with an empty password."
        )

    config = {
        "host": Config.DB_HOST,
        "port": Config.DB_PORT,
        "user": Config.DB_USER,
        "password": Config.DB_PASSWORD,
        "database": Config.DB_NAME,
    }
    if auth_plugin:
        config["auth_plugin"] = auth_plugin
    return config


def _masked_connection_config(connection_config):
    masked = dict(connection_config)
    masked["password"] = "***"
    return masked


def _log_mysql_error(prefix, error):
    logger.error(
        "%s | errno=%s sqlstate=%s msg=%s",
        prefix,
        getattr(error, "errno", None),
        getattr(error, "sqlstate", None),
        str(error),
    )


def _test_raw_connection(base_config):
    logger.info("Running direct MySQL test connection before pool initialization.")
    logger.info("Direct connection config: %s", _masked_connection_config(base_config))
    try:
        conn = mysql.connector.connect(**base_config)
        conn.close()
        logger.info("Direct MySQL test connection succeeded with default auth plugin behavior.")
        return base_config
    except mysql.connector.Error as error:
        _log_mysql_error("Direct MySQL test connection failed", error)
        if (
            error.errno == errorcode.ER_ACCESS_DENIED_ERROR
            and str(base_config.get("user", "")).lower() == "root"
        ):
            fallback_config = dict(base_config)
            fallback_config["user"] = os.getenv("APP_DB_USER", "appuser")
            fallback_config["password"] = os.getenv("APP_DB_PASSWORD", "1234")
            logger.info(
                "Retrying direct MySQL test with fallback app user. Config: %s",
                _masked_connection_config(fallback_config),
            )
            fallback_conn = mysql.connector.connect(**fallback_config)
            fallback_conn.close()
            logger.info(
                "Direct MySQL test connection succeeded with fallback user '%s'.",
                fallback_config["user"],
            )
            return fallback_config

        should_try_native_plugin = (
            error.errno in (errorcode.ER_ACCESS_DENIED_ERROR, errorcode.ER_NOT_SUPPORTED_AUTH_MODE)
            or "caching_sha2_password" in str(error).lower()
            or "authentication plugin" in str(error).lower()
        )
        if not should_try_native_plugin:
            raise

    native_config = dict(base_config)
    native_config["auth_plugin"] = "mysql_native_password"
    logger.info(
        "Retrying direct MySQL test with explicit auth_plugin=mysql_native_password. Config: %s",
        _masked_connection_config(native_config),
    )
    conn = mysql.connector.connect(**native_config)
    conn.close()
    logger.info("Direct MySQL test connection succeeded using mysql_native_password.")
    return native_config


def _create_pool(connection_config):
    logger.info(
        "Initializing MySQL pool with config=%s pool=%s size=%s",
        _masked_connection_config(connection_config),
        Config.DB_POOL_NAME,
        Config.DB_POOL_SIZE,
    )
    return pooling.MySQLConnectionPool(
        pool_name=Config.DB_POOL_NAME,
        pool_size=Config.DB_POOL_SIZE,
        **connection_config,
    )


def get_db_connection():
    """Return a pooled MySQL connection (pool is created on first use)."""
    global _connection_pool, _pool_config
    try:
        if _connection_pool is None:
            with _pool_lock:
                if _connection_pool is None:
                    base_config = _build_connection_config()
                    _pool_config = _test_raw_connection(base_config)
                    _connection_pool = _create_pool(_pool_config)
        connection = _connection_pool.get_connection()
        if not connection.is_connected():
            connection.reconnect(attempts=2, delay=1)
        return connection
    except mysql.connector.Error as error:
        _log_mysql_error("Failed to get MySQL connection from pool", error)
        if getattr(error, "errno", None) == errorcode.ER_ACCESS_DENIED_ERROR:
            logger.error(
                "Fallback recommendation: create a dedicated MySQL user for the app:\n"
                "CREATE USER 'appuser'@'localhost' IDENTIFIED BY '1234';\n"
                "GRANT ALL PRIVILEGES ON interview_platform_v2.* TO 'appuser'@'localhost';"
            )
        raise
    except ValueError as error:
        logger.error("Invalid DB configuration: %s", error)
        raise


def test_db_connection():
    """
    Validate DB connectivity using a lightweight query.

    Returns:
        bool: True if DB query succeeds, otherwise False.
    """
    connection = None
    cursor = None
    try:
        connection = get_db_connection()
        cursor = connection.cursor()
        cursor.execute("SELECT 1")
        row = cursor.fetchone()
        logger.info("MySQL connectivity test passed: SELECT 1 -> %s", row)
        return True
    except mysql.connector.Error as error:
        _log_mysql_error("MySQL connectivity test failed", error)
        if getattr(error, "errno", None) == errorcode.ER_ACCESS_DENIED_ERROR:
            logger.error(
                "Fallback recommendation: switch to dedicated app credentials (DB_USER=appuser, DB_PASSWORD=1234) "
                "after running:\n"
                "CREATE USER 'appuser'@'localhost' IDENTIFIED BY '1234';\n"
                "GRANT ALL PRIVILEGES ON interview_platform_v2.* TO 'appuser'@'localhost';"
            )
        return False
    except Exception as error:
        logger.exception("Unexpected DB connectivity test failure: %s", error)
        return False
    finally:
        if cursor:
            cursor.close()
        if connection and connection.is_connected():
            connection.close()
