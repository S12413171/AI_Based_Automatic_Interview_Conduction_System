from flask import Blueprint

from services.analytics_service import get_dashboard_metrics
from utils.auth import role_required
from utils.responses import err, ok


dashboard_bp = Blueprint("dashboard", __name__)


@dashboard_bp.route("/admin/dashboard", methods=["GET"])
@role_required("admin")
def admin_dashboard():
    payload, error, status_code = get_dashboard_metrics()
    if error:
        return err(error, status_code)
    return ok("Dashboard metrics retrieved", data=payload, status=200)
