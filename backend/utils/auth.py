from datetime import datetime, timedelta, timezone
from functools import wraps

import jwt
from flask import request, g

from config import Config
from utils.responses import err


def generate_token(user_id, role):
    payload = {
        "user_id": user_id,
        "role": role,
        "exp": datetime.now(timezone.utc)
        + timedelta(minutes=Config.JWT_EXPIRATION_MINUTES),
        "iat": datetime.now(timezone.utc),
    }
    return jwt.encode(payload, Config.JWT_SECRET_KEY, algorithm=Config.JWT_ALGORITHM)


def jwt_required(fn):
    @wraps(fn)
    def wrapper(*args, **kwargs):
        auth_header = request.headers.get("Authorization", "")
        if not auth_header.startswith("Bearer "):
            return err("Authorization token is missing", 401)

        token = auth_header.split(" ", 1)[1].strip()
        if not token:
            return err("Authorization token is missing", 401)

        try:
            payload = jwt.decode(
                token,
                Config.JWT_SECRET_KEY,
                algorithms=[Config.JWT_ALGORITHM],
            )
        except jwt.ExpiredSignatureError:
            return err("Token has expired", 401)
        except jwt.InvalidTokenError:
            return err("Invalid token", 401)

        user_id = payload.get("user_id")
        role = payload.get("role")
        if not isinstance(user_id, int) or role not in {"admin", "candidate"}:
            return err("Invalid token payload", 401)

        g.current_user = {
            "user_id": user_id,
            "role": role,
        }

        return fn(*args, **kwargs)

    return wrapper


def role_required(*allowed_roles):
    def decorator(fn):
        @wraps(fn)
        @jwt_required
        def wrapper(*args, **kwargs):
            current_user = getattr(g, "current_user", {})
            role = current_user.get("role")

            if role not in allowed_roles:
                return err("Access denied", 403)

            return fn(*args, **kwargs)

        return wrapper

    return decorator
