from flask import Blueprint, g, request

from services.cheating_service import get_cheating_report, get_dfs_violation_tree, list_cheating_logs, log_cheat_event
from utils.access import ensure_candidate
from utils.auth import jwt_required, role_required
from utils.responses import err, ok


cheating_bp = Blueprint("cheating", __name__)


@cheating_bp.route("/cheating/log", methods=["POST"])
@jwt_required
def log_cheating_event():
    denied = ensure_candidate()
    if denied:
        return denied

    data = request.get_json(silent=True) or {}
    interview_id = data.get("interview_id")
    event_type = data.get("event_type")
    details = data.get("details")

    if not isinstance(interview_id, int):
        return err("interview_id must be an integer", 400)

    if not isinstance(event_type, str) or not event_type.strip():
        return err("event_type is required", 400)

    event_type = event_type.strip()
    if details is not None and not isinstance(details, str):
        return err("details must be a string when provided", 400)

    payload, error, status_code = log_cheat_event(
        user_id=g.current_user["user_id"],
        interview_id=interview_id,
        event_type=event_type,
        details=details,
    )
    if error:
        return err(error, status_code)
    return ok("Event logged", data=payload, status=status_code)


@cheating_bp.route("/admin/cheating/<int:interview_id>", methods=["GET"])
@role_required("admin")
def admin_cheating_report(interview_id):
    payload, error, status_code = get_cheating_report(interview_id)
    if error:
        return err(error, status_code)
    return ok("Cheating report retrieved", data=payload, status=200)


@cheating_bp.route("/admin/cheating/logs", methods=["GET"])
@role_required("admin")
def admin_cheating_logs():
    interview_id_arg = request.args.get("interview_id")
    user_id_arg = request.args.get("user_id")

    interview_id = None
    user_id = None
    try:
        if interview_id_arg is not None:
            interview_id = int(interview_id_arg)
        if user_id_arg is not None:
            user_id = int(user_id_arg)
    except ValueError:
        return err("interview_id and user_id must be integers", 400)

    payload, error, status_code = list_cheating_logs(interview_id=interview_id, user_id=user_id)
    if error:
        return err(error, status_code)
    return ok("Cheating logs retrieved", data=payload, status=200)


@cheating_bp.route("/admin/cheating/<int:interview_id>/dfs-tree", methods=["GET"])
@role_required("admin")
def admin_dfs_violation_tree(interview_id):
    user_id_arg = request.args.get("user_id")
    user_id = None
    if user_id_arg is not None:
        try:
            user_id = int(user_id_arg)
        except ValueError:
            return err("user_id must be an integer", 400)
    
    payload, error, status_code = get_dfs_violation_tree(interview_id, user_id)
    if error:
        return err(error, status_code)
    return ok("DFS violation tree retrieved", data=payload, status=200)
