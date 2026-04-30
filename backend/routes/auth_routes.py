import logging

import mysql.connector
from flask import Blueprint, request
from werkzeug.security import check_password_hash, generate_password_hash

from utils.auth import generate_token
from utils.db import get_db_connection
from utils.responses import err, ok


logger = logging.getLogger(__name__)

auth_bp = Blueprint("auth", __name__)


@auth_bp.route("/register", methods=["POST"])
def register():
    connection = None
    cursor = None

    try:
        data = request.get_json(silent=True) or {}
        name = (data.get("name") or "").strip()
        email = (data.get("email") or "").strip().lower()
        password = data.get("password") or ""
        role = data.get("role", "candidate")

        if not name or not email or not password:
            return err("name, email and password are required", 400)

        if role not in {"admin", "candidate"}:
            return err("role must be either admin or candidate", 400)

        connection = get_db_connection()
        if not connection or not connection.is_connected():
            logger.error("Database connection unavailable during register")
            return err("Could not connect to database", 503)

        cursor = connection.cursor(dictionary=True)

        cursor.execute("SELECT id FROM users WHERE email = %s", (email,))
        existing_user = cursor.fetchone()
        if existing_user:
            return err("Email already exists", 409)

        hashed_password = generate_password_hash(password)
        cursor.execute(
            """
            INSERT INTO users (name, email, password, role, is_verified)
            VALUES (%s, %s, %s, %s, %s)
            """,
            (name, email, hashed_password, role, 1),
        )
        connection.commit()

        logger.info("User registered: email=%s role=%s", email, role)
        return ok(
            "User registered successfully",
            data={"email": email, "role": role},
            status=201,
        )

    except mysql.connector.IntegrityError as error:
        if connection and connection.is_connected():
            connection.rollback()
        logger.warning("Duplicate email during register: email=%s error=%s", email, error)
        return err("Email already exists", 409)
    except mysql.connector.Error as error:
        if connection and connection.is_connected():
            connection.rollback()
        logger.exception("Database error during register: %s", error)
        return err("Unable to complete registration right now", 500)
    except Exception as error:
        if connection and connection.is_connected():
            connection.rollback()
        logger.exception("Unexpected error during register: %s", error)
        return err("Unexpected server error", 500)
    finally:
        if cursor:
            cursor.close()
        if connection and connection.is_connected():
            connection.close()


@auth_bp.route("/login", methods=["POST"])
def login():
    connection = None
    cursor = None

    try:
        data = request.get_json(silent=True) or {}
        email = (data.get("email") or "").strip().lower()
        password = data.get("password") or ""

        if not email or not password:
            return err("email and password are required", 400)

        connection = get_db_connection()
        if not connection or not connection.is_connected():
            logger.error("Database connection unavailable during login")
            return err("Could not connect to database", 503)

        cursor = connection.cursor(dictionary=True)

        cursor.execute(
            """
            SELECT id, name, email, password, role, is_verified
            FROM users
            WHERE email = %s
            """,
            (email,),
        )
        user = cursor.fetchone()

        if not user or not check_password_hash(user["password"], password):
            return err("Invalid email or password", 401)

        token = generate_token(user_id=user["id"], role=user["role"])
        logger.info("User login: id=%s role=%s", user["id"], user["role"])

        return ok(
            "Login successful",
            data={
                "token": token,
                "user": {
                    "id": user["id"],
                    "name": user["name"],
                    "email": user["email"],
                    "role": user["role"],
                    "is_verified": bool(user["is_verified"]),
                },
            },
            status=200,
        )

    except mysql.connector.Error as error:
        logger.exception("Database error during login: %s", error)
        return err("Unable to process login right now", 500)
    except Exception as error:
        logger.exception("Unexpected error during login: %s", error)
        return err("Unexpected server error", 500)
    finally:
        if cursor:
            cursor.close()
        if connection and connection.is_connected():
            connection.close()
