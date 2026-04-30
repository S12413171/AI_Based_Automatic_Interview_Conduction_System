from flask import Blueprint, g, request

from services.interview_service import (
    complete_interview_session,
    get_session_resume,
    get_interview_questions_preview,
    list_scheduled_interviews,
    register_for_interview,
    start_interview_session,
)
from services.scheduler_service import astar_interview_order
from services.evaluation_service import ao_star_pass_path
from utils.access import ensure_candidate
from utils.auth import jwt_required
from utils.responses import err, ok


interview_bp = Blueprint("interviews", __name__)


@interview_bp.route("/interviews", methods=["GET"])
@jwt_required
def list_interviews():
    denied = ensure_candidate()
    if denied:
        return denied

    try:
        page = int(request.args.get("page", 1))
        per_page = int(request.args.get("per_page", 20))
    except (TypeError, ValueError):
        return err("page and per_page must be integers", 400)
    status = (request.args.get("status") or "scheduled").strip().lower()
    if status not in {"scheduled", "completed"}:
        return err("status must be scheduled or completed", 400)

    if page < 1 or per_page < 1:
        return err("page and per_page must be positive", 400)

    user_id = g.current_user["user_id"]
    payload, error, status_code = list_scheduled_interviews(
        user_id=user_id, page=page, per_page=per_page, status=status
    )
    if error:
        return err(error, status_code)
    return ok("Scheduled interviews retrieved", data=payload, status=200)


@interview_bp.route("/interviews/register", methods=["POST"])
@jwt_required
def register_interview():
    denied = ensure_candidate()
    if denied:
        return denied

    data = request.get_json(silent=True) or {}
    interview_id = data.get("interview_id")
    if not isinstance(interview_id, int):
        return err("interview_id must be an integer", 400)

    user_id = g.current_user["user_id"]
    _, error, status_code = register_for_interview(
        user_id=user_id, interview_id=interview_id
    )
    if error:
        return err(error, status_code)
    return ok(
        "Registered successfully",
        data={"interview_id": interview_id},
        status=201,
    )


@interview_bp.route("/interviews/start", methods=["POST"])
@jwt_required
def start_interview():
    denied = ensure_candidate()
    if denied:
        return denied

    data = request.get_json(silent=True) or {}
    interview_id = data.get("interview_id")
    if not isinstance(interview_id, int):
        return err("interview_id must be an integer", 400)

    user_id = g.current_user["user_id"]
    payload, error, status_code = start_interview_session(
        user_id=user_id, interview_id=interview_id
    )
    if error:
        return err(error, status_code)
    return ok("Interview session ready", data=payload, status=200)


@interview_bp.route("/interviews/session/<int:interview_id>", methods=["GET"])
@jwt_required
def get_interview_session(interview_id):
    denied = ensure_candidate()
    if denied:
        return denied

    user_id = g.current_user["user_id"]
    payload, error, status_code = get_session_resume(
        user_id=user_id, interview_id=interview_id
    )
    if error:
        return err(error, status_code)
    return ok("Interview session retrieved", data=payload, status=200)


@interview_bp.route("/interviews/<int:interview_id>/questions", methods=["GET"])
@jwt_required
def preview_interview_questions(interview_id):
    denied = ensure_candidate()
    if denied:
        return denied

    user_id = g.current_user["user_id"]
    payload, error, status_code = get_interview_questions_preview(
        user_id=user_id, interview_id=interview_id
    )
    if error:
        return err(error, status_code)
    return ok("Interview questions preview retrieved", data=payload, status=200)


@interview_bp.route("/interviews/<int:interview_id>/complete", methods=["POST"])
@jwt_required
def complete_interview(interview_id):
    denied = ensure_candidate()
    if denied:
        return denied

    user_id = g.current_user["user_id"]
    payload, error, status_code = complete_interview_session(
        user_id=user_id, interview_id=interview_id
    )
    if error:
        return err(error, status_code)
    return ok("Interview completed", data=payload, status=200)


@interview_bp.route("/interviews/recommended-order", methods=["GET"])
@jwt_required
def get_recommended_order():
    denied = ensure_candidate()
    if denied:
        return denied

    user_id = g.current_user["user_id"]
    payload, error, status_code = astar_interview_order(user_id)
    if error:
        return err(error, status_code)
    return ok("Interview order recommendation retrieved", data=payload, status=200)


@interview_bp.route("/interviews/<int:interview_id>/pass-paths", methods=["GET"])
@jwt_required
def get_pass_paths(interview_id):
    denied = ensure_candidate()
    if denied:
        return denied

    user_id = g.current_user["user_id"]
    payload, error, status_code = ao_star_pass_path(user_id, interview_id)
    if error:
        return err(error, status_code)
    return ok("Pass path analysis retrieved", data=payload, status=200)
