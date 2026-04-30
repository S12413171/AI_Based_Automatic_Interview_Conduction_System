"""Role checks for route guards."""

from flask import g

from utils.responses import err


def ensure_candidate():
    """
    Returns an error response tuple if the current user is not a candidate,
    otherwise None.
    """
    if g.current_user.get("role") != "candidate":
        return err("Only candidates can access this resource", 403)
    return None
