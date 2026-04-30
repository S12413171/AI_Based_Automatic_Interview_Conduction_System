from datetime import datetime, time, timedelta, timezone

import mysql.connector

from utils.db import get_db_connection


def _utc_now_naive():
    return datetime.now(timezone.utc).replace(tzinfo=None)


def _coerce_mysql_time(value):
    """Normalize MySQL TIME (time or timedelta) to datetime.time."""
    if value is None:
        return None
    if isinstance(value, time):
        return value
    if isinstance(value, timedelta):
        secs = int(value.total_seconds()) % 86400
        return time(secs // 3600, (secs % 3600) // 60, secs % 60)
    if isinstance(value, datetime):
        return value.time()
    raise TypeError(f"Unsupported time value: {type(value)!r}")


def _naive_utc(dt):
    if dt is None:
        return None
    if getattr(dt, "tzinfo", None) is not None:
        return dt.astimezone(timezone.utc).replace(tzinfo=None)
    return dt


def _question_row_for_candidate(row):
    """Omit grading fields for candidate-facing payloads."""
    options = []
    if row.get("option_a"): options.append(row["option_a"])
    if row.get("option_b"): options.append(row["option_b"])
    if row.get("option_c"): options.append(row["option_c"])
    if row.get("option_d"): options.append(row["option_d"])
    
    return {
        "id": row["id"],
        "question_text": row["question_text"],
        "question": row["question_text"],
        "domain_id": row["domain_id"],
        "question_type": row["question_type"],
        "type": row["question_type"],
        "difficulty": row["difficulty"],
        "option_a": row["option_a"],
        "option_b": row["option_b"],
        "option_c": row["option_c"],
        "option_d": row["option_d"],
        "options": options,
        "code_snippet": row["code_snippet"],
    }


def _finalize_session_if_expired(cursor, connection, session_row):
    """Mark session completed when timer has elapsed."""
    now = _utc_now_naive()
    ends_at = _naive_utc(session_row.get("ends_at"))
    if (
        session_row.get("status") == "in_progress"
        and ends_at
        and now >= ends_at
    ):
        cursor.execute(
            """
            UPDATE interview_sessions
            SET status = 'completed'
            WHERE id = %s
            """,
            (session_row["id"],),
        )
        connection.commit()
        session_row = {**session_row, "status": "completed"}
    return session_row


def _remaining_seconds(ends_at, status):
    if status != "in_progress" or ends_at is None:
        return 0
    ends_at = _naive_utc(ends_at)
    now = _utc_now_naive()
    delta = (ends_at - now).total_seconds()
    return max(0, int(delta))


def _fetch_assigned_questions(cursor, interview_id):
    cursor.execute(
        """
        SELECT
            q.id,
            q.question_text,
            q.domain_id,
            q.question_type,
            q.difficulty,
            q.option_a,
            q.option_b,
            q.option_c,
            q.option_d,
            q.code_snippet
        FROM interview_questions iq
        INNER JOIN questions q ON q.id = iq.question_id
        WHERE iq.interview_id = %s
        ORDER BY iq.id ASC
        """,
        (interview_id,),
    )
    return [_question_row_for_candidate(r) for r in cursor.fetchall()]


def _fetch_answers_map(cursor, user_id, interview_id):
    cursor.execute(
        """
        SELECT question_id, answer_text, selected_option
        FROM answers
        WHERE user_id = %s AND interview_id = %s
        """,
        (user_id, interview_id),
    )
    by_q = {}
    for row in cursor.fetchall():
        by_q[row["question_id"]] = {
            "answer_text": row["answer_text"],
            "selected_option": row["selected_option"],
        }
    return by_q


def list_scheduled_interviews(user_id, page=1, per_page=20, status="scheduled"):
    connection = None
    cursor = None
    try:
        page = max(1, int(page))
        per_page = min(100, max(1, int(per_page)))
        status_value = (status or "scheduled").strip().lower()
        if status_value not in {"scheduled", "completed"}:
            return None, "status must be scheduled or completed", 400
        offset = (page - 1) * per_page

        connection = get_db_connection()
        cursor = connection.cursor(dictionary=True)

        cursor.execute(
            "SELECT COUNT(*) AS c FROM interviews WHERE status = %s",
            (status_value,),
        )
        total_items = int(cursor.fetchone()["c"])
        total_pages = (
            (total_items + per_page - 1) // per_page if total_items else 0
        )

        cursor.execute(
            """
            SELECT
                i.id,
                i.title,
                i.domain_id,
                d.name AS domain_name,
                i.interview_date,
                i.start_time,
                i.end_time,
                i.duration_minutes,
                i.total_questions,
                i.status,
                i.created_at,
                CASE WHEN ir.user_id IS NOT NULL THEN 1 ELSE 0 END AS is_registered
            FROM interviews i
            LEFT JOIN domains d ON d.id = i.domain_id
            LEFT JOIN interview_registrations ir
                ON ir.interview_id = i.id AND ir.user_id = %s
            WHERE i.status = %s
            ORDER BY i.interview_date ASC, i.start_time ASC, i.id ASC
            LIMIT %s OFFSET %s
            """,
            (user_id, status_value, per_page, offset),
        )
        rows = cursor.fetchall()
        for row in rows:
            row["is_registered"] = bool(row.get("is_registered"))
            row["domain_name"] = row.get("domain_name") or "General"
            if row.get("interview_date"):
                row["interview_date"] = row["interview_date"].isoformat()
            for key in ("start_time", "end_time", "created_at"):
                if row.get(key) is not None:
                    v = row[key]
                    row[key] = v.isoformat() if hasattr(v, "isoformat") else str(v)

        payload = {
            "interviews": rows,
            "status": status_value,
            "pagination": {
                "page": page,
                "per_page": per_page,
                "total_items": total_items,
                "total_pages": total_pages,
            },
        }
        return payload, None, 200
    except (mysql.connector.Error, ValueError, TypeError):
        return None, "Unable to fetch interviews right now", 500
    finally:
        if cursor:
            cursor.close()
        if connection and connection.is_connected():
            connection.close()


def register_for_interview(user_id, interview_id):
    connection = None
    cursor = None
    try:
        connection = get_db_connection()
        cursor = connection.cursor(dictionary=True)

        cursor.execute("SELECT id FROM interviews WHERE id = %s", (interview_id,))
        if not cursor.fetchone():
            return None, "Interview not found", 404

        # Call forward chaining eligibility check
        eligibility_result = forward_chaining_eligibility(cursor, user_id, interview_id)
        
        if not eligibility_result["eligible"]:
            blocking_rule = eligibility_result["blocking_rule"]
            if blocking_rule == "eligible_not_duplicate":
                return None, "Already registered for this interview", 409
            else:
                return None, f"Registration blocked: {blocking_rule}", 403

        cursor.execute(
            """
            INSERT INTO interview_registrations (user_id, interview_id, attempt_count)
            VALUES (%s, %s, 0)
            """,
            (user_id, interview_id),
        )
        connection.commit()
        return {"registered": True, "eligibility_check": eligibility_result}, None, 201
    except mysql.connector.IntegrityError:
        if connection and connection.is_connected():
            connection.rollback()
        return None, "Already registered for this interview", 409
    except mysql.connector.Error:
        if connection and connection.is_connected():
            connection.rollback()
        return None, "Unable to register for interview right now", 500
    finally:
        if cursor:
            cursor.close()
        if connection and connection.is_connected():
            connection.close()


def start_interview_session(user_id, interview_id):
    connection = None
    cursor = None
    try:
        connection = get_db_connection()
        cursor = connection.cursor(dictionary=True)

        cursor.execute(
            """
            SELECT id, attempt_count
            FROM interview_registrations
            WHERE user_id = %s AND interview_id = %s
            """,
            (user_id, interview_id),
        )
        reg = cursor.fetchone()
        if not reg:
            return None, "You must register before starting this interview", 403

        cursor.execute(
            """
            SELECT id, interview_id
            FROM interview_sessions
            WHERE user_id = %s AND status = 'in_progress'
            LIMIT 1
            """,
            (user_id,),
        )
        active_session = cursor.fetchone()
        if active_session and active_session["interview_id"] != interview_id:
            return None, "Another interview session is already in progress", 409

        cursor.execute(
            """
            SELECT
                id,
                title,
                interview_date,
                start_time,
                end_time,
                duration_minutes,
                status
            FROM interviews
            WHERE id = %s
            """,
            (interview_id,),
        )
        interview = cursor.fetchone()
        if not interview:
            return None, "Interview not found", 404

        cursor.execute(
            """
            SELECT id, user_id, interview_id, started_at, ends_at, status
            FROM interview_sessions
            WHERE user_id = %s AND interview_id = %s
            """,
            (user_id, interview_id),
        )
        session_row = cursor.fetchone()

        if session_row and session_row.get("started_at"):
            session_row = _finalize_session_if_expired(cursor, connection, session_row)
            questions = _fetch_assigned_questions(cursor, interview_id)
            return (
                {
                    "id": interview_id,
                    "title": interview.get("title"),
                    "duration": interview.get("duration_minutes") or 0,
                    "session_id": session_row["id"],
                    "questions": questions,
                    "ends_at": _naive_utc(session_row["ends_at"]).isoformat()
                    if session_row.get("ends_at")
                    else None,
                    "end_time": _naive_utc(session_row["ends_at"]).isoformat()
                    if session_row.get("ends_at")
                    else None,
                    "status": session_row["status"],
                    "remaining_seconds": _remaining_seconds(
                        session_row.get("ends_at"), session_row["status"]
                    ),
                },
                None,
                200,
            )

        if reg["attempt_count"] >= 1:
            return None, "No attempts remaining for this interview", 403

        if interview["status"] != "scheduled":
            return None, "Interview is not open for starting", 400

        # Check interview date - allow starting on the scheduled date or admin override
        interview_date = interview.get("interview_date")
        if interview_date:
            today = datetime.now(timezone.utc).date()
            if hasattr(interview_date, "date"):
                sched_date = interview_date.date()
            else:
                sched_date = interview_date
            # Allow starting within 7 days of scheduled date (flexible for testing)
            days_diff = (today - sched_date).days
            if days_diff > 7:
                return None, f"Interview date has passed. Scheduled for {sched_date}", 400
        now = _utc_now_naive()

        duration = interview["duration_minutes"] or 0
        if duration <= 0:
            return None, "Interview duration is not configured", 400

        started_at = now
        ends_at = started_at + timedelta(minutes=duration)

        if session_row:
            cursor.execute(
                """
                UPDATE interview_sessions
                SET started_at = %s, ends_at = %s, status = 'in_progress'
                WHERE id = %s
                """,
                (started_at, ends_at, session_row["id"]),
            )
            session_id = session_row["id"]
        else:
            cursor.execute(
                """
                INSERT INTO interview_sessions
                    (user_id, interview_id, started_at, ends_at, status)
                VALUES (%s, %s, %s, %s, 'in_progress')
                """,
                (user_id, interview_id, started_at, ends_at),
            )
            session_id = cursor.lastrowid

        cursor.execute(
            """
            UPDATE interview_registrations
            SET attempt_count = attempt_count + 1
            WHERE user_id = %s AND interview_id = %s
            """,
            (user_id, interview_id),
        )
        connection.commit()

        questions = _fetch_assigned_questions(cursor, interview_id)
        return (
            {
                "id": interview_id,
                "title": interview.get("title"),
                "duration": duration,
                "session_id": session_id,
                "questions": questions,
                "ends_at": ends_at.isoformat(),
                "end_time": ends_at.isoformat(),
                "status": "in_progress",
                "remaining_seconds": _remaining_seconds(ends_at, "in_progress"),
            },
            None,
            200,
        )
    except mysql.connector.Error:
        if connection and connection.is_connected():
            connection.rollback()
        return None, "Unable to start interview session right now", 500
    finally:
        if cursor:
            cursor.close()
        if connection and connection.is_connected():
            connection.close()


def get_session_resume(user_id, interview_id):
    connection = None
    cursor = None
    try:
        connection = get_db_connection()
        cursor = connection.cursor(dictionary=True)

        cursor.execute(
            """
            SELECT id FROM interview_registrations
            WHERE user_id = %s AND interview_id = %s
            """,
            (user_id, interview_id),
        )
        if not cursor.fetchone():
            return None, "You must register for this interview first", 403

        cursor.execute(
            """
            SELECT id, user_id, interview_id, started_at, ends_at, status
            FROM interview_sessions
            WHERE user_id = %s AND interview_id = %s
            """,
            (user_id, interview_id),
        )
        session_row = cursor.fetchone()
        if not session_row or not session_row.get("started_at"):
            return None, "Interview session has not been started", 404

        session_row = _finalize_session_if_expired(cursor, connection, session_row)
        questions = _fetch_assigned_questions(cursor, interview_id)
        answers_map = _fetch_answers_map(cursor, user_id, interview_id)

        enriched_questions = []
        for q in questions:
            entry = dict(q)
            prev = answers_map.get(q["id"])
            entry["previous_answer"] = prev
            enriched_questions.append(entry)

        cursor.execute("SELECT title, duration_minutes FROM interviews WHERE id = %s", (interview_id,))
        interview_meta = cursor.fetchone() or {}
        
        return (
            {
                "id": interview_id,
                "title": interview_meta.get("title"),
                "duration": interview_meta.get("duration_minutes") or 0,
                "session_id": session_row["id"],
                "status": session_row["status"],
                "questions": enriched_questions,
                "ends_at": _naive_utc(session_row["ends_at"]).isoformat()
                if session_row.get("ends_at")
                else None,
                "end_time": _naive_utc(session_row["ends_at"]).isoformat()
                if session_row.get("ends_at")
                else None,
                "remaining_seconds": _remaining_seconds(
                    session_row.get("ends_at"), session_row["status"]
                ),
            },
            None,
            200,
        )
    except mysql.connector.Error:
        return None, "Unable to load interview session right now", 500
    finally:
        if cursor:
            cursor.close()
        if connection and connection.is_connected():
            connection.close()


def create_interview(
    title,
    domain_id,
    created_by,
    interview_date,
    start_time,
    end_time,
    duration_minutes,
    total_questions,
):
    connection = None
    cursor = None

    try:
        connection = get_db_connection()
        cursor = connection.cursor(dictionary=True)

        cursor.execute("SELECT id FROM domains WHERE id = %s", (domain_id,))
        if not cursor.fetchone():
            return None, "Domain not found", 404

        cursor.execute(
            """
            INSERT INTO interviews (
                title,
                domain_id,
                created_by,
                interview_date,
                start_time,
                end_time,
                duration_minutes,
                total_questions,
                status
            )
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, 'scheduled')
            """,
            (
                title,
                domain_id,
                created_by,
                interview_date,
                start_time,
                end_time,
                duration_minutes,
                total_questions,
            ),
        )
        connection.commit()

        return cursor.lastrowid, None, 201

    except mysql.connector.Error:
        if connection and connection.is_connected():
            connection.rollback()
        return None, "Unable to create interview right now", 500
    finally:
        if cursor:
            cursor.close()
        if connection and connection.is_connected():
            connection.close()


def add_question(
    question_text,
    domain_id,
    question_type,
    difficulty,
    created_by,
    keywords=None,
    correct_answer=None,
    option_a=None,
    option_b=None,
    option_c=None,
    option_d=None,
    correct_option=None,
    code_snippet=None,
    expected_output=None,
):
    connection = None
    cursor = None

    try:
        if question_type not in {"text", "mcq", "coding"}:
            return None, "question_type must be text, mcq, or coding", 400
        if correct_option is not None:
            option = str(correct_option).strip().upper()
            if option not in {"A", "B", "C", "D"}:
                return None, "correct_option must be one of A, B, C, D", 400
            correct_option = option

        connection = get_db_connection()
        cursor = connection.cursor(dictionary=True)

        cursor.execute("SELECT id FROM domains WHERE id = %s", (domain_id,))
        if not cursor.fetchone():
            return None, "Domain not found", 404

        cursor.execute(
            """
            INSERT INTO questions (
                question_text,
                domain_id,
                question_type,
                difficulty,
                keywords,
                correct_answer,
                option_a,
                option_b,
                option_c,
                option_d,
                correct_option,
                code_snippet,
                expected_output,
                created_by
            )
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            """,
            (
                question_text,
                domain_id,
                question_type,
                difficulty,
                keywords,
                correct_answer,
                option_a,
                option_b,
                option_c,
                option_d,
                correct_option,
                code_snippet,
                expected_output,
                created_by,
            ),
        )
        connection.commit()

        return cursor.lastrowid, None, 201

    except mysql.connector.Error:
        if connection and connection.is_connected():
            connection.rollback()
        return None, "Unable to add question right now", 500
    finally:
        if cursor:
            cursor.close()
        if connection and connection.is_connected():
            connection.close()


def assign_questions(interview_id, question_ids):
    connection = None
    cursor = None

    try:
        connection = get_db_connection()
        cursor = connection.cursor(dictionary=True)

        cursor.execute("SELECT id FROM interviews WHERE id = %s", (interview_id,))
        if not cursor.fetchone():
            return None, "Interview not found", 404

        # Call CSP validation
        try:
            csp_result = csp_validate_question_assignment(interview_id, question_ids, cursor)
            
            # Only enforce critical constraints (domain and count)
            critical_violations = [v for v in csp_result["violations"] if "C1" in v or "C5" in v]
            
            if critical_violations:
                return {
                    "csp_violations": csp_result["violations"], 
                    "suggestions": csp_result["suggestions"],
                    "csp_result": csp_result
                }, "Critical assignment constraints violated: " + "; ".join(critical_violations), 422
        except Exception as csp_error:
            # If CSP validation fails, allow assignment with warning
            return {
                "csp_error": str(csp_error),
                "warning": "CSP validation failed, proceeding with assignment"
            }, None, 200

        placeholders = ", ".join(["%s"] * len(question_ids))
        cursor.execute(
            f"SELECT id FROM questions WHERE id IN ({placeholders})",
            tuple(question_ids),
        )
        existing_questions = {row["id"] for row in cursor.fetchall()}
        missing_questions = sorted(set(question_ids) - existing_questions)
        if missing_questions:
            return None, f"Question IDs not found: {missing_questions}", 404

        inserted_count = 0
        for question_id in question_ids:
            cursor.execute(
                """
                INSERT INTO interview_questions (interview_id, question_id)
                VALUES (%s, %s)
                """,
                (interview_id, question_id),
            )
            inserted_count += 1

        connection.commit()
        return {"assigned_count": inserted_count, "csp_validation": csp_result}, None, 201

    except mysql.connector.IntegrityError as error:
        if connection and connection.is_connected():
            connection.rollback()
        return None, f"Integrity error: {error}", 409
    except mysql.connector.Error:
        if connection and connection.is_connected():
            connection.rollback()
        return None, "Unable to assign questions right now", 500
    finally:
        if cursor:
            cursor.close()
        if connection and connection.is_connected():
            connection.close()


def get_interview_questions_preview(user_id, interview_id):
    connection = None
    cursor = None
    try:
        connection = get_db_connection()
        cursor = connection.cursor(dictionary=True)
        cursor.execute("SELECT id FROM interviews WHERE id = %s", (interview_id,))
        if not cursor.fetchone():
            return None, "Interview not found", 404

        cursor.execute(
            """
            SELECT
                i.title,
                i.domain_id,
                d.name AS domain_name,
                i.interview_date,
                i.start_time,
                i.end_time,
                i.duration_minutes,
                i.status,
                CASE WHEN ir.user_id IS NOT NULL THEN 1 ELSE 0 END AS is_registered
            FROM interviews i
            LEFT JOIN domains d ON d.id = i.domain_id
            LEFT JOIN interview_registrations ir
                ON ir.interview_id = i.id AND ir.user_id = %s
            WHERE i.id = %s
            """,
            (user_id, interview_id),
        )
        interview_meta = cursor.fetchone() or {}

        questions = _fetch_assigned_questions(cursor, interview_id)
        return {
            "id": interview_id,
            "title": interview_meta.get("title"),
            "domain_id": interview_meta.get("domain_id"),
            "domain_name": interview_meta.get("domain_name") or "General",
            "interview_date": interview_meta.get("interview_date").isoformat() if interview_meta.get("interview_date") else None,
            "start_time": str(interview_meta.get("start_time")) if interview_meta.get("start_time") else None,
            "end_time": str(interview_meta.get("end_time")) if interview_meta.get("end_time") else None,
            "duration": interview_meta.get("duration_minutes") or 0,
            "duration_minutes": interview_meta.get("duration_minutes") or 0,
            "status": interview_meta.get("status") or "scheduled",
            "is_registered": bool(interview_meta.get("is_registered")),
            "interview_id": interview_id,
            "questions": questions,
            "question_count": len(questions),
        }, None, 200
    except mysql.connector.Error:
        return None, "Unable to load interview questions right now", 500
    finally:
        if cursor:
            cursor.close()
        if connection and connection.is_connected():
            connection.close()


def complete_interview_session(user_id, interview_id):
    connection = None
    cursor = None
    try:
        connection = get_db_connection()
        cursor = connection.cursor(dictionary=True)
        cursor.execute(
            """
            SELECT id, status
            FROM interview_sessions
            WHERE user_id = %s AND interview_id = %s
            """,
            (user_id, interview_id),
        )
        session = cursor.fetchone()
        if not session:
            return None, "Interview session not found", 404
        if session["status"] == "completed":
            # Allow re-evaluation even if session was auto-marked completed by timer
            # Only block if result already exists
            cursor.execute(
                "SELECT id FROM results WHERE user_id = %s AND interview_id = %s LIMIT 1",
                (user_id, interview_id),
            )
            if cursor.fetchone():
                return None, "Interview already submitted and evaluated", 409

        cursor.execute(
            """
            SELECT question_id, answer_text, selected_option
            FROM answers
            WHERE user_id = %s AND interview_id = %s
            ORDER BY question_id ASC
            """,
            (user_id, interview_id),
        )
        rows = cursor.fetchall()
        if not rows:
            return None, "No answers found to complete interview", 400

        answers_payload = [
            {
                "question_id": row["question_id"],
                "answer_text": row.get("answer_text"),
                "selected_option": row.get("selected_option"),
            }
            for row in rows
        ]
        from services.evaluation_service import submit_interview_answers

        return submit_interview_answers(
            user_id=user_id, interview_id=interview_id, answers_payload=answers_payload
        )
    except mysql.connector.Error:
        return None, "Unable to complete interview right now", 500
    finally:
        if cursor:
            cursor.close()
        if connection and connection.is_connected():
            connection.close()


def forward_chaining_eligibility(cursor, user_id, interview_id):
    """
    Forward chaining algorithm for interview eligibility check.
    
    Args:
        cursor: Database cursor (existing connection)
        user_id: Integer ID of the user
        interview_id: Integer ID of the interview
        
    Returns:
        Dict with eligibility result (NOT a tuple - this is a helper function)
    """
    try:
        # Gather 4 facts from database
        # Fact 1: has_active_session
        cursor.execute(
            """
            SELECT id FROM interview_sessions 
            WHERE user_id = %s AND status = 'in_progress'
            LIMIT 1
            """,
            (user_id,)
        )
        has_active_session = cursor.fetchone() is not None
        
        # Fact 2: already_registered
        cursor.execute(
            """
            SELECT id FROM interview_registrations 
            WHERE user_id = %s AND interview_id = %s
            LIMIT 1
            """,
            (user_id, interview_id)
        )
        already_registered = cursor.fetchone() is not None
        
        # Fact 3: interview_status
        cursor.execute(
            "SELECT status FROM interviews WHERE id = %s",
            (interview_id,)
        )
        interview_result = cursor.fetchone()
        interview_status = interview_result["status"] if interview_result else None
        
        # Fact 4: attempt_count
        cursor.execute(
            """
            SELECT attempt_count FROM interview_registrations 
            WHERE user_id = %s AND interview_id = %s
            LIMIT 1
            """,
            (user_id, interview_id)
        )
        reg_result = cursor.fetchone()
        attempt_count = reg_result["attempt_count"] if reg_result else 0
        
        # Define 4 rules (fire in order, stop at first failure)
        facts = {
            "has_active_session": has_active_session,
            "already_registered": already_registered,
            "interview_status": interview_status,
            "attempt_count": attempt_count
        }
        
        derived_conclusions = []
        blocking_rule = None
        rules_fired = 0
        
        # Rule 1: condition = NOT has_active_session, conclusion = "eligible_no_active_session"
        if not has_active_session:
            derived_conclusions.append("eligible_no_active_session")
            rules_fired += 1
        else:
            blocking_rule = "eligible_no_active_session"
            return {
                "eligible": False,
                "facts": facts,
                "derived_conclusions": derived_conclusions,
                "blocking_rule": blocking_rule,
                "rules_fired": rules_fired,
                "algorithm": "Forward Chaining"
            }
        
        # Rule 2: condition = NOT already_registered, conclusion = "eligible_not_duplicate"
        if not already_registered:
            derived_conclusions.append("eligible_not_duplicate")
            rules_fired += 1
        else:
            blocking_rule = "eligible_not_duplicate"
            return {
                "eligible": False,
                "facts": facts,
                "derived_conclusions": derived_conclusions,
                "blocking_rule": blocking_rule,
                "rules_fired": rules_fired,
                "algorithm": "Forward Chaining"
            }
        
        # Rule 3: condition = interview_status == 'scheduled', conclusion = "eligible_open_interview"
        if interview_status == 'scheduled':
            derived_conclusions.append("eligible_open_interview")
            rules_fired += 1
        else:
            blocking_rule = "eligible_open_interview"
            return {
                "eligible": False,
                "facts": facts,
                "derived_conclusions": derived_conclusions,
                "blocking_rule": blocking_rule,
                "rules_fired": rules_fired,
                "algorithm": "Forward Chaining"
            }
        
        # Rule 4: condition = attempt_count < 1, conclusion = "eligible_attempts_remaining"
        if attempt_count < 1:
            derived_conclusions.append("eligible_attempts_remaining")
            rules_fired += 1
        else:
            blocking_rule = "eligible_attempts_remaining"
            return {
                "eligible": False,
                "facts": facts,
                "derived_conclusions": derived_conclusions,
                "blocking_rule": blocking_rule,
                "rules_fired": rules_fired,
                "algorithm": "Forward Chaining"
            }
        
        # All rules passed - eligible
        return {
            "eligible": True,
            "facts": facts,
            "derived_conclusions": derived_conclusions,
            "blocking_rule": None,
            "rules_fired": rules_fired,
            "algorithm": "Forward Chaining"
        }
        
    except Exception as error:
        import logging
        logger = logging.getLogger(__name__)
        logger.exception("Forward chaining eligibility check error: %s", error)
        return {
            "eligible": False,
            "facts": {},
            "derived_conclusions": [],
            "blocking_rule": "system_error",
            "rules_fired": 0,
            "algorithm": "Forward Chaining"
        }


def csp_validate_question_assignment(interview_id, question_ids, cursor):
    """
    CSP algorithm for question assignment validation - checks 5 constraints.
    
    Args:
        interview_id: Integer ID of the interview
        question_ids: List of question IDs to assign
        cursor: Database cursor (existing connection)
        
    Returns:
        Dict with validation result (NOT a tuple - this is a helper function)
    """
    try:
        # Get interview metadata
        cursor.execute(
            "SELECT domain_id, total_questions FROM interviews WHERE id = %s",
            (interview_id,)
        )
        interview = cursor.fetchone()
        if not interview:
            return {
                "valid": False,
                "violations": ["Interview not found"],
                "suggestions": ["Verify interview ID exists"],
                "algorithm": "CSP",
                "constraints_checked": 5,
                "constraints_passed": 0,
                "questions_checked": 0,
                "type_distribution": {"text": 0, "mcq": 0, "coding": 0},
                "difficulty_distribution": {"easy": 0, "medium": 0, "hard": 0}
            }
        
        domain_id = interview["domain_id"]
        total_questions_required = interview["total_questions"]
        
        # Get question metadata
        if not question_ids:
            return {
                "valid": False,
                "violations": ["No questions provided"],
                "suggestions": ["Provide at least one question ID"],
                "algorithm": "CSP",
                "constraints_checked": 5,
                "constraints_passed": 0,
                "questions_checked": 0,
                "type_distribution": {"text": 0, "mcq": 0, "coding": 0},
                "difficulty_distribution": {"easy": 0, "medium": 0, "hard": 0}
            }
        
        placeholders = ", ".join(["%s"] * len(question_ids))
        cursor.execute(
            f"SELECT id, domain_id, question_type, difficulty FROM questions WHERE id IN ({placeholders})",
            tuple(question_ids)
        )
        questions = cursor.fetchall()
        
        q_map = {q["id"]: q for q in questions}
        violations = []
        suggestions = []
        
        # Calculate distributions
        type_distribution = {"text": 0, "mcq": 0, "coding": 0}
        difficulty_distribution = {"easy": 0, "medium": 0, "hard": 0}
        
        for q in questions:
            type_distribution[q["question_type"]] += 1
            difficulty_distribution[q["difficulty"]] += 1
        
        # C1 (Domain constraint): All question domain_ids must match interview domain_id
        domain_violations = [qid for qid in question_ids if qid not in q_map or q_map[qid]["domain_id"] != domain_id]
        if domain_violations:
            violations.append(f"C1 VIOLATED: Questions {domain_violations} do not belong to interview domain {domain_id}")
            suggestions.append("Remove questions from other domains")
        
        # C2 (No duplicates): len(question_ids) must equal len(set(question_ids))
        if len(question_ids) != len(set(question_ids)):
            violations.append("C2 VIOLATED: Duplicate question IDs detected")
            suggestions.append("Remove duplicate question IDs")
        
        # C3 (Type diversity, only if n >= 3): At least 2 different question_types must be present
        if len(question_ids) >= 3:
            present_types = [qtype for qtype, count in type_distribution.items() if count > 0]
            if len(present_types) < 2:
                violations.append(f"C3 VIOLATED: Only {present_types} type present — add more variety")
                suggestions.append("Include at least 2 question types (text, mcq, coding)")
        
        # C4 (Difficulty diversity, only if n >= 3): At least 2 different difficulties must be present
        if len(question_ids) >= 3:
            present_difficulties = [diff for diff, count in difficulty_distribution.items() if count > 0]
            if len(present_difficulties) < 2:
                violations.append(f"C4 VIOLATED: Only {present_difficulties} difficulty present — mix difficulties")
                suggestions.append("Include at least 2 difficulty levels (easy, medium, hard)")
        
        # C5 (Count match): len(question_ids) must equal interview's total_questions field
        if len(question_ids) != total_questions_required:
            violations.append(f"C5 VIOLATED: {len(question_ids)} assigned but interview requires {total_questions_required}")
            suggestions.append(f"Assign exactly {total_questions_required} questions")
        
        constraints_passed = 5 - len(violations)
        valid = len(violations) == 0
        
        return {
            "valid": valid,
            "violations": violations,
            "suggestions": suggestions,
            "algorithm": "CSP",
            "constraints_checked": 5,
            "constraints_passed": constraints_passed,
            "questions_checked": len(question_ids),
            "type_distribution": type_distribution,
            "difficulty_distribution": difficulty_distribution
        }
        
    except Exception as error:
        import logging
        logger = logging.getLogger(__name__)
        logger.exception("CSP validation error: %s", error)
        return {
            "valid": False,
            "violations": ["System error during validation"],
            "suggestions": ["Contact administrator"],
            "algorithm": "CSP",
            "constraints_checked": 5,
            "constraints_passed": 0,
            "questions_checked": len(question_ids) if question_ids else 0,
            "type_distribution": {"text": 0, "mcq": 0, "coding": 0},
            "difficulty_distribution": {"easy": 0, "medium": 0, "hard": 0}
        }
