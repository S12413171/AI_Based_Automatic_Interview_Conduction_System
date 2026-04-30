import json
from datetime import datetime, timedelta

import mysql.connector

from utils.db import get_db_connection


def _parse_page_limit(page, limit):
    page_value = int(page)
    limit_value = int(limit)
    if page_value < 1 or limit_value < 1:
        raise ValueError()
    return page_value, min(100, limit_value)


def _domain_exists(cursor, domain_id):
    cursor.execute("SELECT id FROM domains WHERE id = %s", (domain_id,))
    return cursor.fetchone() is not None


def _coerce_time_value(value):
    """Convert a MySQL TIME column value to HH:MM:SS string.
    MySQL connector returns TIME as timedelta, datetime.time, or None."""
    if value is None:
        return None
    if isinstance(value, timedelta):
        total_seconds = int(value.total_seconds())
        hours = total_seconds // 3600
        minutes = (total_seconds % 3600) // 60
        seconds = total_seconds % 60
        return f"{hours:02}:{minutes:02}:{seconds:02}"
    if hasattr(value, "isoformat"):
        return value.isoformat()
    return str(value)


def _serialize_interview_row(row):
    """Serialize all date/time fields in an interview row dict in-place."""
    if row.get("interview_date"):
        row["interview_date"] = row["interview_date"].isoformat()
    for key in ("start_time", "end_time"):
        row[key] = _coerce_time_value(row.get(key))
    value = row.get("created_at")
    if value is None:
        row["created_at"] = None
    elif hasattr(value, "isoformat"):
        row["created_at"] = value.isoformat()
    else:
        row["created_at"] = str(value)


def _qmap_question_row(row):
    return {
        "id": row["id"],
        "question_text": row["question_text"],
        "domain_id": row["domain_id"],
        "domain_name": row.get("domain_name"),
        "question_type": row["question_type"],
        "difficulty": row["difficulty"],
        "keywords": row["keywords"],
        "correct_answer": row["correct_answer"],
        "option_a": row["option_a"],
        "option_b": row["option_b"],
        "option_c": row["option_c"],
        "option_d": row["option_d"],
        "correct_option": row["correct_option"],
        "code_snippet": row["code_snippet"],
        "expected_output": row["expected_output"],
        "created_by": row["created_by"],
        "created_at": row["created_at"].isoformat() if row.get("created_at") else None,
    }


def list_domains():
    connection = None
    cursor = None
    try:
        connection = get_db_connection()
        cursor = connection.cursor(dictionary=True)
        cursor.execute("SELECT id, name FROM domains ORDER BY name ASC")
        return cursor.fetchall(), None, 200
    except mysql.connector.Error:
        return None, "Unable to fetch domains right now", 500
    finally:
        if cursor:
            cursor.close()
        if connection and connection.is_connected():
            connection.close()


def create_domain(name):
    connection = None
    cursor = None
    try:
        connection = get_db_connection()
        cursor = connection.cursor(dictionary=True)
        cursor.execute("INSERT INTO domains (name) VALUES (%s)", (name,))
        connection.commit()
        return {"domain_id": cursor.lastrowid, "name": name}, None, 201
    except mysql.connector.IntegrityError:
        if connection and connection.is_connected():
            connection.rollback()
        return None, "Domain name already exists", 409
    except mysql.connector.Error:
        if connection and connection.is_connected():
            connection.rollback()
        return None, "Unable to create domain right now", 500
    finally:
        if cursor:
            cursor.close()
        if connection and connection.is_connected():
            connection.close()


def update_domain(domain_id, name):
    connection = None
    cursor = None
    try:
        connection = get_db_connection()
        cursor = connection.cursor(dictionary=True)
        cursor.execute("SELECT id FROM domains WHERE id = %s", (domain_id,))
        if not cursor.fetchone():
            return None, "Domain not found", 404
        cursor.execute("UPDATE domains SET name = %s WHERE id = %s", (name, domain_id))
        connection.commit()
        return {"domain_id": domain_id, "name": name}, None, 200
    except mysql.connector.IntegrityError:
        if connection and connection.is_connected():
            connection.rollback()
        return None, "Domain name already exists", 409
    except mysql.connector.Error:
        if connection and connection.is_connected():
            connection.rollback()
        return None, "Unable to update domain right now", 500
    finally:
        if cursor:
            cursor.close()
        if connection and connection.is_connected():
            connection.close()


def delete_domain(domain_id):
    connection = None
    cursor = None
    try:
        connection = get_db_connection()
        cursor = connection.cursor(dictionary=True)
        cursor.execute("DELETE FROM domains WHERE id = %s", (domain_id,))
        if cursor.rowcount == 0:
            return None, "Domain not found", 404
        connection.commit()
        return {"domain_id": domain_id}, None, 200
    except mysql.connector.Error:
        if connection and connection.is_connected():
            connection.rollback()
        return None, "Unable to delete domain right now", 500
    finally:
        if cursor:
            cursor.close()
        if connection and connection.is_connected():
            connection.close()


def list_questions(domain_id=None):
    connection = None
    cursor = None
    try:
        connection = get_db_connection()
        cursor = connection.cursor(dictionary=True)
        if domain_id is None:
            cursor.execute(
                "SELECT q.*, d.name AS domain_name FROM questions q LEFT JOIN domains d ON d.id = q.domain_id ORDER BY q.id DESC"
            )
        else:
            cursor.execute(
                "SELECT q.*, d.name AS domain_name FROM questions q LEFT JOIN domains d ON d.id = q.domain_id WHERE q.domain_id = %s ORDER BY q.id DESC",
                (domain_id,)
            )
        return [_qmap_question_row(row) for row in cursor.fetchall()], None, 200
    except mysql.connector.Error:
        return None, "Unable to fetch questions right now", 500
    finally:
        if cursor:
            cursor.close()
        if connection and connection.is_connected():
            connection.close()


def get_question(question_id):
    connection = None
    cursor = None
    try:
        connection = get_db_connection()
        cursor = connection.cursor(dictionary=True)
        cursor.execute(
                "SELECT q.*, d.name AS domain_name FROM questions q LEFT JOIN domains d ON d.id = q.domain_id WHERE q.id = %s", 
                (question_id,)
            )
        row = cursor.fetchone()
        if not row:
            return None, "Question not found", 404
        return _qmap_question_row(row), None, 200
    except mysql.connector.Error:
        return None, "Unable to fetch question right now", 500
    finally:
        if cursor:
            cursor.close()
        if connection and connection.is_connected():
            connection.close()


def create_interview_admin(payload):
    connection = None
    cursor = None
    try:
        connection = get_db_connection()
        cursor = connection.cursor(dictionary=True)
        cursor.execute("SELECT id FROM domains WHERE id = %s", (payload["domain_id"],))
        if not cursor.fetchone():
            return None, "Domain not found", 404

        cursor.execute(
            """
            INSERT INTO interviews (
                title, domain_id, created_by, interview_date, start_time, end_time,
                duration_minutes, total_questions, status
            )
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, 'scheduled')
            """,
            (
                payload["title"],
                payload["domain_id"],
                payload["created_by"],
                payload["interview_date"],
                payload["start_time"],
                payload["end_time"],
                payload["duration_minutes"],
                payload["total_questions"],
            ),
        )
        interview_id = cursor.lastrowid

        question_ids = payload.get("question_ids") or []
        if question_ids:
            placeholders = ", ".join(["%s"] * len(question_ids))
            cursor.execute(
                f"SELECT id FROM questions WHERE domain_id = %s AND id IN ({placeholders})",
                (payload["domain_id"], *question_ids),
            )
            existing = {row["id"] for row in cursor.fetchall()}
            missing = sorted(set(question_ids) - existing)
            if missing:
                connection.rollback()
                return None, f"Question IDs not found for domain: {missing}", 404

            for qid in question_ids:
                cursor.execute(
                    "INSERT INTO interview_questions (interview_id, question_id) VALUES (%s, %s)",
                    (interview_id, qid),
                )

        connection.commit()
        return {"interview_id": interview_id}, None, 201
    except mysql.connector.Error:
        if connection and connection.is_connected():
            connection.rollback()
        return None, "Unable to create interview right now", 500
    finally:
        if cursor:
            cursor.close()
        if connection and connection.is_connected():
            connection.close()


def list_interviews_admin(page=1, limit=20):
    connection = None
    cursor = None
    try:
        page, limit = _parse_page_limit(page, limit)
        offset = (page - 1) * limit
        connection = get_db_connection()
        cursor = connection.cursor(dictionary=True)
        cursor.execute("SELECT COUNT(*) AS c FROM interviews")
        total_items = int(cursor.fetchone()["c"])
        cursor.execute(
            """
            SELECT
                i.id, i.title, i.domain_id, d.name AS domain_name, i.created_by,
                i.interview_date, i.start_time, i.end_time, i.duration_minutes,
                i.total_questions, i.status, i.created_at,
                COUNT(iq.id) AS assigned_questions
            FROM interviews i
            LEFT JOIN domains d ON d.id = i.domain_id
            LEFT JOIN interview_questions iq ON iq.interview_id = i.id
            GROUP BY i.id
            ORDER BY i.id DESC
            LIMIT %s OFFSET %s
            """,
            (limit, offset),
        )
        rows = cursor.fetchall()
        for row in rows:
            _serialize_interview_row(row)
        return {
            "interviews": rows,
            "pagination": {
                "page": page,
                "limit": limit,
                "total_items": total_items,
                "total_pages": (total_items + limit - 1) // limit if total_items else 0,
            },
        }, None, 200
    except (mysql.connector.Error, ValueError, TypeError):
        return None, "Unable to fetch interviews right now", 500
    finally:
        if cursor:
            cursor.close()
        if connection and connection.is_connected():
            connection.close()


def update_interview_admin(interview_id, updates):
    connection = None
    cursor = None
    try:
        connection = get_db_connection()
        cursor = connection.cursor(dictionary=True)
        cursor.execute("SELECT id FROM interviews WHERE id = %s", (interview_id,))
        if not cursor.fetchone():
            return None, "Interview not found", 404
        if "domain_id" in updates:
            if not isinstance(updates.get("domain_id"), int):
                return None, "domain_id must be an integer", 400
            if not _domain_exists(cursor, updates["domain_id"]):
                return None, "Domain not found", 404

        allowed = {
            "title",
            "domain_id",
            "interview_date",
            "start_time",
            "end_time",
            "duration_minutes",
            "total_questions",
            "status",
        }
        set_parts = []
        params = []
        for key, value in updates.items():
            if key in allowed:
                set_parts.append(f"{key} = %s")
                params.append(value)

        if not set_parts:
            return None, "No updatable fields provided", 400

        params.append(interview_id)
        cursor.execute(
            f"UPDATE interviews SET {', '.join(set_parts)} WHERE id = %s",
            tuple(params),
        )

        question_ids = updates.get("question_ids")
        if isinstance(question_ids, list):
            cursor.execute("DELETE FROM interview_questions WHERE interview_id = %s", (interview_id,))
            unique_qids = list(dict.fromkeys([qid for qid in question_ids if isinstance(qid, int)]))
            if unique_qids:
                placeholders = ", ".join(["%s"] * len(unique_qids))
                cursor.execute(
                    f"SELECT id FROM questions WHERE id IN ({placeholders})",
                    tuple(unique_qids),
                )
                existing = {r["id"] for r in cursor.fetchall()}
                missing = sorted(set(unique_qids) - existing)
                if missing:
                    connection.rollback()
                    return None, f"Question IDs not found: {missing}", 404
                for qid in unique_qids:
                    cursor.execute(
                        "INSERT INTO interview_questions (interview_id, question_id) VALUES (%s, %s)",
                        (interview_id, qid),
                    )

        connection.commit()
        return {"interview_id": interview_id}, None, 200
    except mysql.connector.Error:
        if connection and connection.is_connected():
            connection.rollback()
        return None, "Unable to update interview right now", 500
    finally:
        if cursor:
            cursor.close()
        if connection and connection.is_connected():
            connection.close()


def delete_interview_admin(interview_id):
    connection = None
    cursor = None
    try:
        connection = get_db_connection()
        cursor = connection.cursor(dictionary=True)
        cursor.execute("DELETE FROM interviews WHERE id = %s", (interview_id,))
        if cursor.rowcount == 0:
            return None, "Interview not found", 404
        connection.commit()
        return {"interview_id": interview_id}, None, 200
    except mysql.connector.Error:
        if connection and connection.is_connected():
            connection.rollback()
        return None, "Unable to delete interview right now", 500
    finally:
        if cursor:
            cursor.close()
        if connection and connection.is_connected():
            connection.close()


def update_question(question_id, updates):
    connection = None
    cursor = None
    try:
        connection = get_db_connection()
        cursor = connection.cursor(dictionary=True)
        cursor.execute("SELECT id FROM questions WHERE id = %s", (question_id,))
        if not cursor.fetchone():
            return None, "Question not found", 404
        if "domain_id" in updates:
            if not isinstance(updates.get("domain_id"), int):
                return None, "domain_id must be an integer", 400
            if not _domain_exists(cursor, updates["domain_id"]):
                return None, "Domain not found", 404
        if "question_type" in updates and updates.get("question_type") not in {
            "text",
            "mcq",
            "coding",
        }:
            return None, "question_type must be text, mcq, or coding", 400
        if "correct_option" in updates:
            option = updates.get("correct_option")
            if option is not None:
                option = str(option).strip().upper()
                if option not in {"A", "B", "C", "D"}:
                    return None, "correct_option must be one of A, B, C, D", 400
                updates["correct_option"] = option

        allowed = {
            "question_text",
            "domain_id",
            "question_type",
            "difficulty",
            "keywords",
            "correct_answer",
            "option_a",
            "option_b",
            "option_c",
            "option_d",
            "correct_option",
            "code_snippet",
            "expected_output",
        }
        set_parts = []
        params = []
        for key, value in updates.items():
            if key in allowed:
                set_parts.append(f"{key} = %s")
                params.append(value)
        if not set_parts:
            return None, "No updatable fields provided", 400
        params.append(question_id)
        cursor.execute(f"UPDATE questions SET {', '.join(set_parts)} WHERE id = %s", tuple(params))
        connection.commit()
        return {"question_id": question_id}, None, 200
    except mysql.connector.Error:
        if connection and connection.is_connected():
            connection.rollback()
        return None, "Unable to update question right now", 500
    finally:
        if cursor:
            cursor.close()
        if connection and connection.is_connected():
            connection.close()


def delete_question(question_id):
    connection = None
    cursor = None
    try:
        connection = get_db_connection()
        cursor = connection.cursor(dictionary=True)
        cursor.execute("DELETE FROM questions WHERE id = %s", (question_id,))
        if cursor.rowcount == 0:
            return None, "Question not found", 404
        connection.commit()
        return {"question_id": question_id}, None, 200
    except mysql.connector.Error:
        if connection and connection.is_connected():
            connection.rollback()
        return None, "Unable to delete question right now", 500
    finally:
        if cursor:
            cursor.close()
        if connection and connection.is_connected():
            connection.close()


def list_users_admin(page=1, limit=20):
    connection = None
    cursor = None
    try:
        page, limit = _parse_page_limit(page, limit)
        offset = (page - 1) * limit
        connection = get_db_connection()
        cursor = connection.cursor(dictionary=True)
        cursor.execute("SELECT COUNT(*) AS c FROM users")
        total_items = int(cursor.fetchone()["c"])
        cursor.execute(
            """
            SELECT id, name, email, role, is_verified, created_at
            FROM users
            ORDER BY id DESC
            LIMIT %s OFFSET %s
            """,
            (limit, offset),
        )
        rows = cursor.fetchall()
        for row in rows:
            row["is_verified"] = bool(row.get("is_verified"))
            row["created_at"] = row["created_at"].isoformat() if row.get("created_at") else None
        return {
            "users": rows,
            "pagination": {
                "page": page,
                "limit": limit,
                "total_items": total_items,
                "total_pages": (total_items + limit - 1) // limit if total_items else 0,
            },
        }, None, 200
    except (mysql.connector.Error, ValueError, TypeError):
        return None, "Unable to fetch users right now", 500
    finally:
        if cursor:
            cursor.close()
        if connection and connection.is_connected():
            connection.close()


def delete_user_admin(user_id):
    connection = None
    cursor = None
    try:
        connection = get_db_connection()
        cursor = connection.cursor(dictionary=True)
        cursor.execute("DELETE FROM users WHERE id = %s", (user_id,))
        if cursor.rowcount == 0:
            return None, "User not found", 404
        connection.commit()
        return {"user_id": user_id}, None, 200
    except mysql.connector.Error:
        if connection and connection.is_connected():
            connection.rollback()
        return None, "Unable to delete user right now", 500
    finally:
        if cursor:
            cursor.close()
        if connection and connection.is_connected():
            connection.close()


def verify_user_admin(user_id, is_verified):
    connection = None
    cursor = None
    try:
        connection = get_db_connection()
        cursor = connection.cursor(dictionary=True)
        cursor.execute("UPDATE users SET is_verified = %s WHERE id = %s", (1 if is_verified else 0, user_id))
        if cursor.rowcount == 0:
            return None, "User not found", 404
        connection.commit()
        return {"user_id": user_id, "is_verified": bool(is_verified)}, None, 200
    except mysql.connector.Error:
        if connection and connection.is_connected():
            connection.rollback()
        return None, "Unable to verify user right now", 500
    finally:
        if cursor:
            cursor.close()
        if connection and connection.is_connected():
            connection.close()


def get_candidate_profile(user_id):
    connection = None
    cursor = None
    try:
        connection = get_db_connection()
        cursor = connection.cursor(dictionary=True)
        cursor.execute(
            """
            SELECT id, name, email, role, is_verified, created_at
            FROM users
            WHERE id = %s AND role = 'candidate'
            LIMIT 1
            """,
            (user_id,),
        )
        user = cursor.fetchone()
        if not user:
            return None, "Candidate profile not found", 404
        if user.get("created_at"):
            user["created_at"] = user["created_at"].isoformat()
        user["is_verified"] = bool(user.get("is_verified"))
        return user, None, 200
    except mysql.connector.Error:
        return None, "Unable to load profile right now", 500
    finally:
        if cursor:
            cursor.close()
        if connection and connection.is_connected():
            connection.close()


def update_candidate_profile(user_id, name):
    connection = None
    cursor = None
    try:
        cleaned_name = (name or "").strip()
        if len(cleaned_name) < 2:
            return None, "name must be at least 2 characters", 400
        if len(cleaned_name) > 120:
            return None, "name is too long", 400

        connection = get_db_connection()
        cursor = connection.cursor(dictionary=True)
        cursor.execute(
            """
            UPDATE users
            SET name = %s
            WHERE id = %s AND role = 'candidate'
            """,
            (cleaned_name, user_id),
        )
        if cursor.rowcount == 0:
            return None, "Candidate profile not found", 404
        connection.commit()
        return {"id": user_id, "name": cleaned_name}, None, 200
    except mysql.connector.Error:
        if connection and connection.is_connected():
            connection.rollback()
        return None, "Unable to update profile right now", 500
    finally:
        if cursor:
            cursor.close()
        if connection and connection.is_connected():
            connection.close()


def get_candidate_dashboard(user_id):
    connection = None
    cursor = None
    try:
        connection = get_db_connection()
        cursor = connection.cursor(dictionary=True)

        cursor.execute("SELECT COUNT(*) AS c FROM results WHERE user_id = %s", (user_id,))
        attempts = int(cursor.fetchone()["c"])

        cursor.execute(
            """
            SELECT
                COALESCE(AVG(total_score), 0) AS avg_total_score,
                SUM(CASE WHEN result_status = 'pass' THEN 1 ELSE 0 END) AS pass_count,
                SUM(CASE WHEN result_status = 'fail' THEN 1 ELSE 0 END) AS fail_count
            FROM results
            WHERE user_id = %s
            """,
            (user_id,),
        )
        summary = cursor.fetchone() or {}

        cursor.execute(
            """
            SELECT COUNT(*) AS c
            FROM interview_registrations ir
            INNER JOIN interviews i ON i.id = ir.interview_id
            WHERE ir.user_id = %s AND i.status = 'scheduled'
            """,
            (user_id,),
        )
        upcoming = int(cursor.fetchone()["c"])

        cursor.execute(
            """
            SELECT
                r.id, r.interview_id, i.title, r.total_score, r.average_score,
                r.result_status, r.completed_at
            FROM results r
            INNER JOIN interviews i ON i.id = r.interview_id
            WHERE r.user_id = %s
            ORDER BY r.completed_at DESC
            """,
            (user_id,),
        )
        rows = cursor.fetchall()
        for row in rows:
            row["completed_at"] = row["completed_at"].isoformat() if row.get("completed_at") else None

        payload = {
            "attempts": attempts,
            "pass_count": int(summary.get("pass_count") or 0),
            "fail_count": int(summary.get("fail_count") or 0),
            "average_total_score": float(summary.get("avg_total_score") or 0),
            "performance": rows,
            "upcoming_interviews": upcoming,
        }
        return payload, None, 200
    except mysql.connector.Error:
        return None, "Unable to load candidate dashboard right now", 500
    finally:
        if cursor:
            cursor.close()
        if connection and connection.is_connected():
            connection.close()


def get_session_status(user_id, session_id):
    connection = None
    cursor = None
    try:
        connection = get_db_connection()
        cursor = connection.cursor(dictionary=True)
        cursor.execute(
            """
            SELECT id, interview_id, started_at, ends_at, status
            FROM interview_sessions
            WHERE id = %s AND user_id = %s
            """,
            (session_id, user_id),
        )
        session = cursor.fetchone()
        if not session:
            return None, "Session not found", 404
        now = datetime.utcnow()
        ends_at = session.get("ends_at")
        if session["status"] == "in_progress" and ends_at and now > ends_at:
            cursor.execute("UPDATE interview_sessions SET status = 'completed' WHERE id = %s", (session_id,))
            connection.commit()
            session["status"] = "completed"
        remaining = 0
        if session["status"] == "in_progress" and ends_at:
            remaining = max(0, int((ends_at - now).total_seconds()))
        return {
            "session_id": session["id"],
            "interview_id": session["interview_id"],
            "status": session["status"],
            "started_at": session["started_at"].isoformat() if session.get("started_at") else None,
            "ends_at": ends_at.isoformat() if ends_at else None,
            "remaining_seconds": remaining,
        }, None, 200
    except mysql.connector.Error:
        if connection and connection.is_connected():
            connection.rollback()
        return None, "Unable to fetch session status right now", 500
    finally:
        if cursor:
            cursor.close()
        if connection and connection.is_connected():
            connection.close()


def submit_answer_for_session(
    user_id,
    session_id,
    question_id,
    answer_text=None,
    selected_option=None,
    video_url=None,
    create_if_missing=True,
):
    connection = None
    cursor = None
    try:
        connection = get_db_connection()
        cursor = connection.cursor(dictionary=True)

        cursor.execute(
            """
            SELECT id, interview_id, status
            FROM interview_sessions
            WHERE id = %s AND user_id = %s
            """,
            (session_id, user_id),
        )
        session = cursor.fetchone()
        if not session:
            return None, "Session not found", 404
        if session["status"] != "in_progress":
            return None, "Session is not active", 400

        cursor.execute(
            """
            SELECT q.id, q.question_type
            FROM interview_questions iq
            INNER JOIN questions q ON q.id = iq.question_id
            WHERE iq.interview_id = %s AND q.id = %s
            """,
            (session["interview_id"], question_id),
        )
        question = cursor.fetchone()
        if not question:
            return None, "Question is not assigned to this interview", 400

        effective_text = answer_text
        if video_url:
            blob = json.dumps({"video_url": video_url}, ensure_ascii=True)
            effective_text = blob if not effective_text else f"{effective_text}\nVIDEO:{blob}"

        cursor.execute(
            """
            SELECT id FROM answers
            WHERE user_id = %s AND interview_id = %s AND question_id = %s
            """,
            (user_id, session["interview_id"], question_id),
        )
        existing = cursor.fetchone()
        if existing:
            cursor.execute(
                """
                UPDATE answers
                SET answer_text = %s, selected_option = %s
                WHERE id = %s
                """,
                (effective_text, selected_option, existing["id"]),
            )
            answer_id = existing["id"]
        else:
            if not create_if_missing:
                return None, "Answer not found for this session/question", 404
            cursor.execute(
                """
                INSERT INTO answers (user_id, interview_id, question_id, answer_text, selected_option)
                VALUES (%s, %s, %s, %s, %s)
                """,
                (user_id, session["interview_id"], question_id, effective_text, selected_option),
            )
            answer_id = cursor.lastrowid
        connection.commit()
        return {
            "answer_id": answer_id,
            "session_id": session_id,
            "question_id": question_id,
        }, None, 200
    except mysql.connector.Error:
        if connection and connection.is_connected():
            connection.rollback()
        return None, "Unable to submit answer right now", 500
    finally:
        if cursor:
            cursor.close()
        if connection and connection.is_connected():
            connection.close()


def store_speech_analysis(user_id, session_id, question_id, analysis_result):
    connection = None
    cursor = None
    try:
        connection = get_db_connection()
        cursor = connection.cursor(dictionary=True)

        cursor.execute(
            "SELECT interview_id FROM interview_sessions WHERE id = %s AND user_id = %s",
            (session_id, user_id),
        )
        session = cursor.fetchone()
        if not session:
            return None, "Session not found", 404

        marker = f"[SPEECH_ANALYSIS]{json.dumps(analysis_result, ensure_ascii=True)}"
        cursor.execute(
            """
            UPDATE answers
            SET ai_feedback = CASE
                WHEN ai_feedback IS NULL OR ai_feedback = '' THEN %s
                ELSE CONCAT(ai_feedback, '\n', %s)
            END
            WHERE user_id = %s AND interview_id = %s AND question_id = %s
            """,
            (marker, marker, user_id, session["interview_id"], question_id),
        )
        if cursor.rowcount == 0:
            return None, "Answer not found for this session/question", 404
        connection.commit()
        return {"session_id": session_id, "question_id": question_id}, None, 200
    except mysql.connector.Error:
        if connection and connection.is_connected():
            connection.rollback()
        return None, "Unable to store speech analysis right now", 500
    finally:
        if cursor:
            cursor.close()
        if connection and connection.is_connected():
            connection.close()


def get_speech_analysis(user_id, session_id):
    connection = None
    cursor = None
    try:
        connection = get_db_connection()
        cursor = connection.cursor(dictionary=True)
        cursor.execute(
            "SELECT interview_id FROM interview_sessions WHERE id = %s AND user_id = %s",
            (session_id, user_id),
        )
        session = cursor.fetchone()
        if not session:
            return None, "Session not found", 404
        cursor.execute(
            """
            SELECT question_id, ai_feedback
            FROM answers
            WHERE user_id = %s AND interview_id = %s AND ai_feedback IS NOT NULL
            """,
            (user_id, session["interview_id"]),
        )
        rows = cursor.fetchall()
        payload = []
        for row in rows:
            feedback = row.get("ai_feedback") or ""
            for part in feedback.split("\n"):
                if part.startswith("[SPEECH_ANALYSIS]"):
                    raw = part[len("[SPEECH_ANALYSIS]"):]
                    try:
                        parsed = json.loads(raw)
                    except json.JSONDecodeError:
                        parsed = {"raw": raw}
                    payload.append({"question_id": row["question_id"], "analysis": parsed})
        return {"session_id": session_id, "results": payload}, None, 200
    except mysql.connector.Error:
        return None, "Unable to fetch speech analysis right now", 500
    finally:
        if cursor:
            cursor.close()
        if connection and connection.is_connected():
            connection.close()


def get_interview_details_admin(interview_id):
    connection = None
    cursor = None
    try:
        connection = get_db_connection()
        cursor = connection.cursor(dictionary=True)
        cursor.execute(
            """
            SELECT
                i.id, i.title, i.domain_id, d.name AS domain_name, i.created_by,
                i.interview_date, i.start_time, i.end_time, i.duration_minutes,
                i.total_questions, i.status, i.created_at
            FROM interviews i
            LEFT JOIN domains d ON d.id = i.domain_id
            WHERE i.id = %s
            """,
            (interview_id,),
        )
        interview = cursor.fetchone()
        if not interview:
            return None, "Interview not found", 404

        # Use the shared helper — handles timedelta, date, datetime, and None
        _serialize_interview_row(interview)

        cursor.execute(
            """
            SELECT
                q.id, q.question_text, q.domain_id, q.question_type, q.difficulty,
                q.option_a, q.option_b, q.option_c, q.option_d, q.code_snippet, q.created_at
            FROM interview_questions iq
            INNER JOIN questions q ON q.id = iq.question_id
            WHERE iq.interview_id = %s
            ORDER BY iq.id ASC
            """,
            (interview_id,),
        )
        questions = cursor.fetchall()
        for row in questions:
            row["created_at"] = row["created_at"].isoformat() if row.get("created_at") else None

        interview["questions"] = questions
        interview["assigned_questions"] = len(questions)
        return interview, None, 200
    except mysql.connector.Error:
        return None, "Unable to fetch interview details right now", 500
    finally:
        if cursor:
            cursor.close()
        if connection and connection.is_connected():
            connection.close()


def get_interview_submissions_admin(interview_id):
    connection = None
    cursor = None
    try:
        connection = get_db_connection()
        cursor = connection.cursor(dictionary=True)

        cursor.execute("SELECT id, title FROM interviews WHERE id = %s", (interview_id,))
        interview = cursor.fetchone()
        if not interview:
            return None, "Interview not found", 404

        cursor.execute(
            """
            SELECT
                a.id AS answer_id,
                a.user_id,
                u.name AS user_name,
                u.email AS user_email,
                a.question_id,
                q.question_text,
                q.question_type,
                a.answer_text,
                a.selected_option,
                a.score,
                a.similarity_score,
                a.ai_feedback
            FROM answers a
            INNER JOIN users u ON u.id = a.user_id
            INNER JOIN questions q ON q.id = a.question_id
            WHERE a.interview_id = %s
            ORDER BY a.user_id ASC, a.question_id ASC, a.id ASC
            """,
            (interview_id,),
        )
        submissions = cursor.fetchall()
        payload = {
            "interview_id": interview_id,
            "interview_title": interview.get("title"),
            "submissions": submissions,
        }
        return payload, None, 200
    except mysql.connector.Error:
        return None, "Unable to fetch submissions right now", 500
    finally:
        if cursor:
            cursor.close()
        if connection and connection.is_connected():
            connection.close()


def list_results_admin(user_id=None, interview_id=None, page=1, limit=20):
    connection = None
    cursor = None
    try:
        page, limit = _parse_page_limit(page, limit)
        offset = (page - 1) * limit
        connection = get_db_connection()
        cursor = connection.cursor(dictionary=True)
        count_query = """
            SELECT COUNT(*) AS c
            FROM results r
            WHERE 1=1
        """
        query = """
            SELECT
                r.id,
                r.user_id,
                u.name AS user_name,
                u.email AS user_email,
                r.interview_id,
                i.title AS interview_title,
                r.total_score,
                r.average_score,
                r.result_status,
                r.completed_at
            FROM results r
            INNER JOIN users u ON u.id = r.user_id
            INNER JOIN interviews i ON i.id = r.interview_id
            WHERE 1=1
        """
        params = []
        count_params = []
        if user_id is not None:
            query += " AND r.user_id = %s"
            count_query += " AND r.user_id = %s"
            params.append(user_id)
            count_params.append(user_id)
        if interview_id is not None:
            query += " AND r.interview_id = %s"
            count_query += " AND r.interview_id = %s"
            params.append(interview_id)
            count_params.append(interview_id)
        cursor.execute(count_query, tuple(count_params))
        total_items = int(cursor.fetchone()["c"])
        query += " ORDER BY r.completed_at DESC, r.id DESC LIMIT %s OFFSET %s"
        params.extend([limit, offset])
        cursor.execute(query, tuple(params))
        rows = cursor.fetchall()
        for row in rows:
            row["completed_at"] = row["completed_at"].isoformat() if row.get("completed_at") else None
        return {
            "results": rows,
            "pagination": {
                "page": page,
                "limit": limit,
                "total_items": total_items,
                "total_pages": (total_items + limit - 1) // limit if total_items else 0,
            },
        }, None, 200
    except (mysql.connector.Error, ValueError, TypeError):
        return None, "Unable to fetch results right now", 500
    finally:
        if cursor:
            cursor.close()
        if connection and connection.is_connected():
            connection.close()


def get_candidate_results(user_id):
    connection = None
    cursor = None
    try:
        connection = get_db_connection()
        cursor = connection.cursor(dictionary=True)

        cursor.execute(
            """
            SELECT
                r.id,
                r.interview_id,
                i.title AS interview_title,
                d.name AS domain_name,
                r.total_score,
                r.average_score,
                r.result_status, r.completed_at
            FROM results r
            INNER JOIN interviews i ON i.id = r.interview_id
            LEFT JOIN domains d ON d.id = i.domain_id
            WHERE r.user_id = %s
            ORDER BY r.completed_at DESC, r.id DESC
            """,
            (user_id,),
        )
        rows = cursor.fetchall()
        for row in rows:
            row["completed_at"] = row["completed_at"].isoformat() if row.get("completed_at") else None

        attempts = len(rows)
        pass_count = sum(1 for row in rows if row.get("result_status") == "pass")
        fail_count = sum(1 for row in rows if row.get("result_status") == "fail")
        avg_total = (
            round(sum(float(row.get("total_score") or 0) for row in rows) / attempts, 4)
            if attempts
            else 0.0
        )
        payload = {
            "attempts": attempts,
            "pass_count": pass_count,
            "fail_count": fail_count,
            "average_total_score": avg_total,
            "results": rows,
        }
        return payload, None, 200
    except mysql.connector.Error:
        return None, "Unable to fetch candidate results right now", 500
    finally:
        if cursor:
            cursor.close()
        if connection and connection.is_connected():
            connection.close()


def get_candidate_submissions(user_id, interview_id):
    connection = None
    cursor = None
    try:
        connection = get_db_connection()
        cursor = connection.cursor(dictionary=True)
        cursor.execute(
            """
            SELECT i.id, i.title, d.name AS domain_name
            FROM interviews i
            LEFT JOIN domains d ON d.id = i.domain_id
            WHERE i.id = %s
            """,
            (interview_id,),
        )
        interview = cursor.fetchone()
        if not interview:
            return None, "Interview not found", 404

        cursor.execute(
            """
            SELECT total_score, average_score, result_status
            FROM results
            WHERE user_id = %s AND interview_id = %s
            ORDER BY id DESC
            LIMIT 1
            """,
            (user_id, interview_id),
        )
        result_row = cursor.fetchone() or {}

        cursor.execute(
            """
            SELECT
                a.id AS answer_id,
                a.question_id,
                q.question_text,
                q.question_type,
                q.difficulty,
                a.answer_text,
                a.selected_option,
                a.score,
                a.similarity_score,
                a.ai_feedback
            FROM answers a
            INNER JOIN questions q ON q.id = a.question_id
            WHERE a.user_id = %s AND a.interview_id = %s
            ORDER BY a.question_id ASC, a.id ASC
            """,
            (user_id, interview_id),
        )
        submissions_list = cursor.fetchall()
        
        cursor.execute(
            """
            SELECT TIMESTAMPDIFF(SECOND, started_at, ends_at) AS time_taken_seconds
            FROM interview_sessions
            WHERE user_id = %s AND interview_id = %s AND status = 'completed'
            LIMIT 1
            """,
            (user_id, interview_id),
        )
        session_row = cursor.fetchone()
        time_taken = session_row["time_taken_seconds"] if session_row else None
        
        return {
            "interview_id": interview_id,
            "interview_title": interview.get("title"),
            "domain_name": interview.get("domain_name"),
            "total_score": result_row.get("total_score"),
            "average_score": result_row.get("average_score"),
            "result_status": result_row.get("result_status"),
            "submissions": submissions_list,
            "time_taken_seconds": time_taken,
        }, None, 200
    except mysql.connector.Error:
        return None, "Unable to fetch submissions right now", 500
        if connection and connection.is_connected():
            connection.close()


def delete_result_admin(result_id):
    connection = None
    cursor = None
    try:
        connection = get_db_connection()
        cursor = connection.cursor(dictionary=True)
        cursor.execute("DELETE FROM results WHERE id = %s", (result_id,))
        if cursor.rowcount == 0:
            return None, "Result not found", 404
        connection.commit()
        return {"result_id": result_id}, None, 200
    except mysql.connector.Error:
        if connection and connection.is_connected():
            connection.rollback()
        return None, "Unable to delete result right now", 500
    finally:
        if cursor:
            cursor.close()
        if connection and connection.is_connected():
            connection.close()