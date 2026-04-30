from datetime import datetime

from flask import Blueprint, g, request

from services.interview_service import add_question, assign_questions, create_interview
from services.recommendation_service import bfs_suggest_questions
from utils.auth import role_required
from utils.db import get_db_connection
from utils.responses import err, ok


admin_bp = Blueprint("admin", __name__)


def _validate_date(value):
    try:
        datetime.strptime(value, "%Y-%m-%d")
        return True
    except (ValueError, TypeError):
        return False


def _validate_time(value):
    try:
        datetime.strptime(value, "%H:%M:%S")
        return True
    except (ValueError, TypeError):
        return False


@admin_bp.route("/admin/create_interview", methods=["POST"])
@role_required("admin")
def create_interview_route():
    data = request.get_json(silent=True) or {}

    title = (data.get("title") or "").strip()
    domain_id = data.get("domain_id")
    interview_date = data.get("interview_date")
    start_time = data.get("start_time")
    end_time = data.get("end_time")
    duration_minutes = data.get("duration_minutes")
    total_questions = data.get("total_questions")
    created_by = g.current_user["user_id"]

    if not title:
        return err("title is required", 400)

    if not isinstance(domain_id, int):
        return err("domain_id must be an integer", 400)

    if not _validate_date(interview_date):
        return err("interview_date must be in YYYY-MM-DD format", 400)

    if not _validate_time(start_time) or not _validate_time(end_time):
        return err("start_time and end_time must be HH:MM:SS", 400)

    if not isinstance(duration_minutes, int) or duration_minutes <= 0:
        return err("duration_minutes must be a positive integer", 400)

    if not isinstance(total_questions, int) or total_questions <= 0:
        return err("total_questions must be a positive integer", 400)

    interview_id, error, status_code = create_interview(
        title=title,
        domain_id=domain_id,
        created_by=created_by,
        interview_date=interview_date,
        start_time=start_time,
        end_time=end_time,
        duration_minutes=duration_minutes,
        total_questions=total_questions,
    )

    if error:
        return err(error, status_code)

    return ok(
        "Interview created successfully",
        data={"interview_id": interview_id},
        status=201,
    )


@admin_bp.route("/admin/add_question", methods=["POST"])
@role_required("admin")
def add_question_route():
    data = request.get_json(silent=True) or {}

    question_text = (data.get("question_text") or "").strip()
    domain_id = data.get("domain_id")
    question_type = data.get("question_type")
    difficulty = data.get("difficulty")
    created_by = g.current_user["user_id"]

    if not question_text:
        return err("question_text is required", 400)

    if not isinstance(domain_id, int):
        return err("domain_id must be an integer", 400)

    if question_type not in {"text", "mcq", "coding"}:
        return err("question_type must be text, mcq, or coding", 400)

    if difficulty not in {"easy", "medium", "hard"}:
        return err("difficulty must be easy, medium, or hard", 400)

    payload = {
        "question_text": question_text,
        "domain_id": domain_id,
        "question_type": question_type,
        "difficulty": difficulty,
        "created_by": created_by,
        "keywords": None,
        "correct_answer": None,
        "option_a": None,
        "option_b": None,
        "option_c": None,
        "option_d": None,
        "correct_option": None,
        "code_snippet": None,
        "expected_output": None,
    }

    if question_type == "text":
        keywords = (data.get("keywords") or "").strip()
        correct_answer = (data.get("correct_answer") or "").strip()
        if not keywords or not correct_answer:
            return err("keywords and correct_answer are required for text", 400)
        payload["keywords"] = keywords
        payload["correct_answer"] = correct_answer

    elif question_type == "mcq":
        option_a = (data.get("option_a") or "").strip()
        option_b = (data.get("option_b") or "").strip()
        option_c = (data.get("option_c") or "").strip()
        option_d = (data.get("option_d") or "").strip()
        correct_option = (data.get("correct_option") or "").strip().upper()

        if not all([option_a, option_b, option_c, option_d]):
            return err(
                "option_a, option_b, option_c, option_d are required for mcq",
                400,
            )
        if correct_option not in {"A", "B", "C", "D"}:
            return err("correct_option must be one of A, B, C, D", 400)

        payload["option_a"] = option_a
        payload["option_b"] = option_b
        payload["option_c"] = option_c
        payload["option_d"] = option_d
        payload["correct_option"] = correct_option

    elif question_type == "coding":
        code_snippet = (data.get("code_snippet") or "").strip()
        expected_output = (data.get("expected_output") or "").strip()
        if not code_snippet or not expected_output:
            return err(
                "code_snippet and expected_output are required for coding",
                400,
            )
        payload["code_snippet"] = code_snippet
        payload["expected_output"] = expected_output

    question_id, error, status_code = add_question(**payload)
    if error:
        return err(error, status_code)

    return ok(
        "Question added successfully",
        data={"question_id": question_id},
        status=201,
    )


@admin_bp.route("/admin/assign_questions", methods=["POST"])
@role_required("admin")
def assign_questions_route():
    data = request.get_json(silent=True) or {}

    interview_id = data.get("interview_id")
    question_ids = data.get("question_ids")

    if not isinstance(interview_id, int):
        return err("interview_id must be an integer", 400)

    if not isinstance(question_ids, list) or not question_ids:
        return err("question_ids must be a non-empty list", 400)

    if not all(isinstance(question_id, int) for question_id in question_ids):
        return err("all question_ids must be integers", 400)

    unique_question_ids = list(dict.fromkeys(question_ids))

    result, error, status_code = assign_questions(
        interview_id=interview_id,
        question_ids=unique_question_ids,
    )

    if error:
        if status_code == 422 and isinstance(result, dict):
            # Handle CSP validation errors with detailed response
            return err(error, status_code, data=result)
        return err(error, status_code)

    return ok(
        "Questions assigned successfully",
        data={
            "interview_id": interview_id,
            "assigned_count": result.get("assigned_count", 0),
            "csp_validation": result.get("csp_validation"),
        },
        status=201,
    )


@admin_bp.route("/admin/interviews/<int:interview_id>/suggest-questions", methods=["POST"])
@role_required("admin")
def suggest_questions_route(interview_id):
    data = request.get_json(silent=True) or {}
    target_distribution = data.get("target_distribution", {"text": 2, "mcq": 2, "coding": 1})
    
    connection = None
    cursor = None
    
    try:
        connection = get_db_connection()
        cursor = connection.cursor(dictionary=True)
        
        # Get domain_id for this interview
        cursor.execute("SELECT domain_id FROM interviews WHERE id = %s", (interview_id,))
        interview = cursor.fetchone()
        if not interview:
            return err("Interview not found", 404)
        
        domain_id = interview["domain_id"]
        
        # Call BFS recommendation service
        payload, error, status_code = bfs_suggest_questions(domain_id, target_distribution)
        if error:
            return err(error, status_code)
        
        return ok("Question suggestions generated", data=payload, status=200)
        
    except mysql.connector.Error:
        return err("Database error while fetching interview", 500)
    finally:
        if cursor:
            cursor.close()
        if connection and connection.is_connected():
            connection.close()
