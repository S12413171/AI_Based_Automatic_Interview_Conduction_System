from flask import Blueprint, g, request

from services.evaluation_service import submit_interview_answers
from utils.access import ensure_candidate
from utils.auth import jwt_required
from utils.responses import err, ok


answer_bp = Blueprint("answers", __name__)


@answer_bp.route("/answers/submit", methods=["POST"])
@jwt_required
def submit_answers():
    denied = ensure_candidate()
    if denied:
        return denied

    data = request.get_json(silent=True) or {}
    interview_id = data.get("interview_id")
    answers = data.get("answers")

    if not isinstance(interview_id, int):
        return err("interview_id must be an integer", 400)

    payload, error, status_code = submit_interview_answers(
        user_id=g.current_user["user_id"],
        interview_id=interview_id,
        answers_payload=answers,
    )
    if error:
        return err(error, status_code)
    return ok("Answers submitted and evaluated", data=payload, status=200)
