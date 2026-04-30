import logging

from flask import Blueprint, g, request

from services.speech_service import transcribe_uploaded_audio
from utils.access import ensure_candidate
from utils.auth import jwt_required
from utils.responses import err, ok


logger = logging.getLogger(__name__)

speech_bp = Blueprint("speech", __name__)


@speech_bp.route("/speech-to-text", methods=["POST"])
@jwt_required
def speech_to_text():
    denied = ensure_candidate()
    if denied:
        return denied

    if "file" not in request.files:
        return err("No file uploaded", 400)

    upload = request.files["file"]
    payload, error, status_code = transcribe_uploaded_audio(upload)
    if error:
        logger.warning("Speech-to-text failed: %s", error)
        return err(error, status_code)

    has_text = bool((payload.get("transcribed_text") or "").strip())
    summary = (
        "Speech converted successfully"
        if has_text
        else "Speech could not be recognized"
    )

    return ok(
        summary,
        data={
            "transcribed_text": payload.get("transcribed_text", ""),
            "recognition_detail": payload.get("recognition_detail"),
        },
        status=status_code,
    )
