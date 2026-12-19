from flask import Blueprint, g, jsonify
from routes.auth import login_required
from services.db import get_db
from services.analytics import get_user_analytics

analytics_bp = Blueprint("analytics", __name__, url_prefix="/api/analytics")


@analytics_bp.get("")
@login_required
def analytics():
    return jsonify(get_user_analytics(get_db(), g.user_id))
