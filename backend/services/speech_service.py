import os
import tempfile

import speech_recognition as sr

# Formats reliably supported by ``speech_recognition.AudioFile`` without extra codecs.
ALLOWED_EXTENSIONS = frozenset({".wav", ".wave", ".flac", ".aiff", ".aif"})


def transcribe_uploaded_audio(file_storage):
    """
    Transcribe audio from a Werkzeug FileStorage using Google Web Speech API.

    Returns (payload_dict_or_none, error_string_or_none, http_status).
    On success or unrecognized speech, error is None.
    """
    if file_storage is None:
        return None, "No file uploaded", 400

    filename = file_storage.filename
    if not filename or not str(filename).strip():
        return None, "No file uploaded", 400

    suffix = os.path.splitext(filename)[1].lower()
    if suffix not in ALLOWED_EXTENSIONS:
        return (
            None,
            "Unsupported audio format. Use WAV, FLAC, or AIFF.",
            400,
        )

    tmp_path = None
    try:
        fd, tmp_path = tempfile.mkstemp(suffix=suffix)
        os.close(fd)
        file_storage.save(tmp_path)

        if not os.path.getsize(tmp_path):
            return None, "Uploaded file is empty", 400

        recognizer = sr.Recognizer()
        try:
            with sr.AudioFile(tmp_path) as source:
                audio = recognizer.record(source)
        except (ValueError, OSError) as exc:
            return None, f"Could not read audio file: {exc}", 400

        try:
            text = recognizer.recognize_google(audio)
        except sr.UnknownValueError:
            return (
                {
                    "transcribed_text": "",
                    "recognition_detail": (
                        "Speech could not be recognized. "
                        "Try clearer audio or a supported format."
                    ),
                },
                None,
                200,
            )
        except sr.RequestError:
            return None, "Speech recognition service is unavailable", 500

        return (
            {
                "transcribed_text": text,
                "recognition_detail": "Speech converted successfully",
            },
            None,
            200,
        )
    finally:
        if tmp_path and os.path.isfile(tmp_path):
            try:
                os.remove(tmp_path)
            except OSError:
                pass
