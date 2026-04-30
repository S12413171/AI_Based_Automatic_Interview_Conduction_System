"""Standard JSON API envelopes for success and error responses."""

from datetime import datetime, timezone

from flask import jsonify


def _utc_iso():
    return datetime.now(timezone.utc).isoformat()


def ok(message, data=None, status=200, include_meta=True):
    """
    Success: { "message", "data", optional "meta": { "timestamp" } }
    """
    body = {"message": message}
    if data is not None:
        body["data"] = data
    else:
        body["data"] = None
    if include_meta:
        body["meta"] = {"timestamp": _utc_iso()}
    return jsonify(body), status


def err(message, status=400, include_meta=False):
    """Error: { "error": "...", "message": "..." }"""
    body = {"error": message, "message": message}
    if include_meta:
        body["meta"] = {"timestamp": _utc_iso()}
    return jsonify(body), status
