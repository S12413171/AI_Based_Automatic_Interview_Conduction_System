from flask import Blueprint, g, request

from services.interview_service import add_question
from services.management_service import (
    create_domain,
    create_interview_admin,
    delete_result_admin,
    delete_domain,
    delete_interview_admin,
    delete_question,
    delete_user_admin,
    get_candidate_submissions,
    get_candidate_dashboard,
    get_candidate_profile,
    get_candidate_results,
    get_interview_details_admin,
    get_interview_submissions_admin,
    get_question,
    get_session_status,
    get_speech_analysis,
    list_domains,
    list_interviews_admin,
    list_questions,
    list_results_admin,
    list_users_admin,
    store_speech_analysis,
    submit_answer_for_session,
    update_domain,
    update_candidate_profile,
    update_interview_admin,
    update_question,
    verify_user_admin,
)
from services.evaluation_service import backward_chaining_score_explanation
from utils.auth import jwt_required, role_required
from utils.responses import err, ok


management_bp = Blueprint("management", __name__)


@management_bp.route("/domains", methods=["GET"])
@jwt_required
def list_domains_route():
    payload, error, code = list_domains()
    if error:
        return err(error, code)
    return ok("Domains retrieved", data=payload, status=200)


@management_bp.route("/admin/domains", methods=["GET"])
@role_required("admin")
def list_admin_domains_route():
    payload, error, code = list_domains()
    if error:
        return err(error, code)
    return ok("Domains retrieved", data=payload, status=200)


@management_bp.route("/admin/domains", methods=["POST"])
@role_required("admin")
def create_domain_route():
    data = request.get_json(silent=True) or {}
    name = (data.get("name") or "").strip()
    if not name:
        return err("name is required", 400)
    payload, error, code = create_domain(name)
    if error:
        return err(error, code)
    return ok("Domain created", data=payload, status=201)


@management_bp.route("/admin/domains/<int:domain_id>", methods=["PUT"])
@role_required("admin")
def update_domain_route(domain_id):
    data = request.get_json(silent=True) or {}
    name = (data.get("name") or "").strip()
    if not name:
        return err("name is required", 400)
    payload, error, code = update_domain(domain_id, name)
    if error:
        return err(error, code)
    return ok("Domain updated", data=payload, status=200)


@management_bp.route("/admin/domains/<int:domain_id>", methods=["DELETE"])
@role_required("admin")
def delete_domain_route(domain_id):
    payload, error, code = delete_domain(domain_id)
    if error:
        return err(error, code)
    return ok("Domain deleted", data=payload, status=200)


@management_bp.route("/questions", methods=["GET"])
@jwt_required
def list_questions_route():
    domain_id_arg = request.args.get("domain_id")
    domain_id = None
    if domain_id_arg is not None:
        try:
            domain_id = int(domain_id_arg)
        except ValueError:
            return err("domain_id must be an integer", 400)
    payload, error, code = list_questions(domain_id=domain_id)
    if error:
        return err(error, code)
    return ok("Questions retrieved", data=payload, status=200)


@management_bp.route("/questions/<int:question_id>", methods=["GET"])
@jwt_required
def get_question_route(question_id):
    payload, error, code = get_question(question_id)
    if error:
        return err(error, code)
    return ok("Question retrieved", data=payload, status=200)


@management_bp.route("/admin/questions", methods=["POST"])
@role_required("admin")
def create_question_route():
    data = request.get_json(silent=True) or {}
    required = ["question_text", "domain_id", "question_type", "difficulty"]
    for key in required:
        if key not in data:
            return err(f"{key} is required", 400)

    payload = {
        "question_text": (data.get("question_text") or "").strip(),
        "domain_id": data.get("domain_id"),
        "question_type": data.get("question_type"),
        "difficulty": data.get("difficulty"),
        "created_by": g.current_user["user_id"],
        "keywords": data.get("keywords"),
        "correct_answer": data.get("correct_answer"),
        "option_a": data.get("option_a"),
        "option_b": data.get("option_b"),
        "option_c": data.get("option_c"),
        "option_d": data.get("option_d"),
        "correct_option": data.get("correct_option"),
        "code_snippet": data.get("code_snippet"),
        "expected_output": data.get("expected_output"),
    }
    question_id, error, code = add_question(**payload)
    if error:
        return err(error, code)
    return ok("Question created", data={"question_id": question_id}, status=201)


@management_bp.route("/admin/questions/<int:question_id>", methods=["PUT"])
@role_required("admin")
def update_question_route(question_id):
    updates = request.get_json(silent=True) or {}
    payload, error, code = update_question(question_id, updates)
    if error:
        return err(error, code)
    return ok("Question updated", data=payload, status=200)


@management_bp.route("/admin/questions/<int:question_id>", methods=["DELETE"])
@role_required("admin")
def delete_question_route(question_id):
    payload, error, code = delete_question(question_id)
    if error:
        return err(error, code)
    return ok("Question deleted", data=payload, status=200)


@management_bp.route("/admin/interviews", methods=["POST"])
@role_required("admin")
def create_interview_admin_route():
    data = request.get_json(silent=True) or {}
    for key in [
        "title",
        "domain_id",
        "interview_date",
        "start_time",
        "end_time",
        "duration_minutes",
        "total_questions",
    ]:
        if key not in data:
            return err(f"{key} is required", 400)
    data["created_by"] = g.current_user["user_id"]
    payload, error, code = create_interview_admin(data)
    if error:
        return err(error, code)
    return ok("Interview created", data=payload, status=201)


@management_bp.route("/admin/interviews", methods=["GET"])
@role_required("admin")
def list_interviews_admin_route():
    try:
        page = int(request.args.get("page", 1))
        limit = int(request.args.get("limit", 20))
    except (TypeError, ValueError):
        return err("page and limit must be integers", 400)
    if page < 1 or limit < 1:
        return err("page and limit must be positive", 400)
    payload, error, code = list_interviews_admin(page=page, limit=limit)
    if error:
        return err(error, code)
    return ok("Interviews retrieved", data=payload, status=200)


@management_bp.route("/admin/interviews/<int:interview_id>", methods=["GET"])
@role_required("admin")
def get_interview_details_admin_route(interview_id):
    payload, error, code = get_interview_details_admin(interview_id)
    if error:
        return err(error, code)
    return ok("Interview details retrieved", data=payload, status=200)


@management_bp.route("/admin/interviews/<int:interview_id>/submissions", methods=["GET"])
@role_required("admin")
def get_interview_submissions_admin_route(interview_id):
    payload, error, code = get_interview_submissions_admin(interview_id)
    if error:
        return err(error, code)
    return ok("Interview submissions retrieved", data=payload, status=200)


@management_bp.route("/admin/interviews/<int:interview_id>", methods=["PUT"])
@role_required("admin")
def update_interview_admin_route(interview_id):
    data = request.get_json(silent=True) or {}
    payload, error, code = update_interview_admin(interview_id, data)
    if error:
        return err(error, code)
    return ok("Interview updated", data=payload, status=200)


@management_bp.route("/admin/interviews/<int:interview_id>", methods=["DELETE"])
@role_required("admin")
def delete_interview_admin_route(interview_id):
    payload, error, code = delete_interview_admin(interview_id)
    if error:
        return err(error, code)
    return ok("Interview deleted", data=payload, status=200)


@management_bp.route("/admin/users", methods=["GET"])
@role_required("admin")
def list_users_route():
    try:
        page = int(request.args.get("page", 1))
        limit = int(request.args.get("limit", 20))
    except (TypeError, ValueError):
        return err("page and limit must be integers", 400)
    if page < 1 or limit < 1:
        return err("page and limit must be positive", 400)
    payload, error, code = list_users_admin(page=page, limit=limit)
    if error:
        return err(error, code)
    return ok("Users retrieved", data=payload, status=200)


@management_bp.route("/admin/users/<int:user_id>", methods=["DELETE"])
@role_required("admin")
def delete_user_route(user_id):
    payload, error, code = delete_user_admin(user_id)
    if error:
        return err(error, code)
    return ok("User deleted", data=payload, status=200)


@management_bp.route("/admin/users/<int:user_id>/verify", methods=["PUT"])
@role_required("admin")
def verify_user_route(user_id):
    data = request.get_json(silent=True) or {}
    value = data.get("is_verified")
    if not isinstance(value, bool):
        return err("is_verified must be a boolean", 400)
    payload, error, code = verify_user_admin(user_id, value)
    if error:
        return err(error, code)
    return ok("User verification updated", data=payload, status=200)


@management_bp.route("/candidate/dashboard", methods=["GET"])
@role_required("candidate")
def candidate_dashboard_route():
    payload, error, code = get_candidate_dashboard(g.current_user["user_id"])
    if error:
        return err(error, code)
    return ok("Candidate dashboard retrieved", data=payload, status=200)


@management_bp.route("/candidate/profile", methods=["GET"])
@role_required("candidate")
def candidate_profile_route():
    payload, error, code = get_candidate_profile(g.current_user["user_id"])
    if error:
        return err(error, code)
    return ok("Candidate profile retrieved", data=payload, status=200)


@management_bp.route("/candidate/profile", methods=["PUT"])
@role_required("candidate")
def update_candidate_profile_route():
    data = request.get_json(silent=True) or {}
    payload, error, code = update_candidate_profile(
        user_id=g.current_user["user_id"],
        name=data.get("name"),
    )
    if error:
        return err(error, code)
    return ok("Candidate profile updated", data=payload, status=200)


@management_bp.route("/candidate/results", methods=["GET"])
@role_required("candidate")
def candidate_results_route():
    payload, error, code = get_candidate_results(g.current_user["user_id"])
    if error:
        return err(error, code)
    return ok("Candidate results retrieved", data=payload, status=200)


@management_bp.route("/admin/results", methods=["GET"])
@role_required("admin")
def admin_results_route():
    try:
        page = int(request.args.get("page", 1))
        limit = int(request.args.get("limit", 20))
    except (TypeError, ValueError):
        return err("page and limit must be integers", 400)
    if page < 1 or limit < 1:
        return err("page and limit must be positive", 400)
    interview_id = request.args.get("interview_id")
    interview_id_value = None
    if interview_id is not None:
        try:
            interview_id_value = int(interview_id)
        except ValueError:
            return err("interview_id must be an integer", 400)
    payload, error, code = list_results_admin(
        interview_id=interview_id_value, page=page, limit=limit
    )
    if error:
        return err(error, code)
    return ok("Results retrieved", data=payload, status=200)


@management_bp.route("/admin/results/<int:user_id>", methods=["GET"])
@role_required("admin")
def admin_results_by_user_route(user_id):
    try:
        page = int(request.args.get("page", 1))
        limit = int(request.args.get("limit", 20))
    except (TypeError, ValueError):
        return err("page and limit must be integers", 400)
    if page < 1 or limit < 1:
        return err("page and limit must be positive", 400)
    payload, error, code = list_results_admin(user_id=user_id, page=page, limit=limit)
    if error:
        return err(error, code)
    return ok("User results retrieved", data=payload, status=200)


@management_bp.route("/interviews/sessions/<int:session_id>/status", methods=["GET"])
@role_required("candidate")
def session_status_route(session_id):
    payload, error, code = get_session_status(g.current_user["user_id"], session_id)
    if error:
        return err(error, code)
    return ok("Session status retrieved", data=payload, status=200)


@management_bp.route("/answers/session/<int:session_id>/question/<int:question_id>", methods=["POST"])
@role_required("candidate")
def submit_answer_session_route(session_id, question_id):
    data = request.get_json(silent=True) or {}
    payload, error, code = submit_answer_for_session(
        user_id=g.current_user["user_id"],
        session_id=session_id,
        question_id=question_id,
        answer_text=data.get("answer_text"),
        selected_option=data.get("selected_option"),
        video_url=data.get("video_url"),
    )
    if error:
        return err(error, code)
    return ok("Answer saved", data=payload, status=200)


@management_bp.route("/answers/session/<int:session_id>/question/<int:question_id>", methods=["PUT"])
@role_required("candidate")
def update_answer_session_route(session_id, question_id):
    data = request.get_json(silent=True) or {}
    has_answer_text = "answer_text" in data
    has_selected_option = "selected_option" in data
    if not has_answer_text and not has_selected_option:
        return err("answer_text or selected_option is required", 400)
    payload, error, code = submit_answer_for_session(
        user_id=g.current_user["user_id"],
        session_id=session_id,
        question_id=question_id,
        answer_text=data.get("answer_text"),
        selected_option=data.get("selected_option"),
        video_url=data.get("video_url"),
        create_if_missing=False,
    )
    if error:
        return err(error, code)
    return ok("Answer updated", data=payload, status=200)


@management_bp.route("/candidate/submissions/<int:interview_id>", methods=["GET"])
@role_required("candidate")
def candidate_submissions_route(interview_id):
    payload, error, code = get_candidate_submissions(
        user_id=g.current_user["user_id"], interview_id=interview_id
    )
    if error:
        return err(error, code)
    return ok("Candidate submissions retrieved", data=payload, status=200)


@management_bp.route("/admin/results/<int:result_id>", methods=["DELETE"])
@role_required("admin")
def delete_result_route(result_id):
    payload, error, code = delete_result_admin(result_id)
    if error:
        return err(error, code)
    return ok("Result deleted", data=payload, status=200)


@management_bp.route("/speech-analysis/session/<int:session_id>/question/<int:question_id>", methods=["POST"])
@role_required("candidate")
def store_speech_analysis_route(session_id, question_id):
    data = request.get_json(silent=True) or {}
    analysis_result = data.get("analysis_result")
    if not isinstance(analysis_result, dict):
        return err("analysis_result must be an object", 400)
    payload, error, code = store_speech_analysis(
        user_id=g.current_user["user_id"],
        session_id=session_id,
        question_id=question_id,
        analysis_result=analysis_result,
    )
    if error:
        return err(error, code)
    return ok("Speech analysis stored", data=payload, status=200)


@management_bp.route("/speech-analysis/session/<int:session_id>", methods=["GET"])
@role_required("candidate")
def get_speech_analysis_route(session_id):
    payload, error, code = get_speech_analysis(
        user_id=g.current_user["user_id"],
        session_id=session_id,
    )
    if error:
        return err(error, code)
    return ok("Speech analysis results retrieved", data=payload, status=200)


@management_bp.route("/candidate/submissions/<int:interview_id>/question/<int:question_id>/explain", methods=["GET"])
@role_required("candidate")
def explain_score_route(interview_id, question_id):
    payload, error, code = backward_chaining_score_explanation(
        g.current_user["user_id"], interview_id, question_id
    )
    if error:
        return err(error, code)
    return ok("Score explanation retrieved", data=payload, status=200)
