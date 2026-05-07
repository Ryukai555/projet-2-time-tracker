from fastapi import APIRouter

from devpulse.services.dashboard import build_dashboard_bundle

router = APIRouter(tags=["dashboard"])


@router.get("/dashboard")
def dashboard_bundle():
    return build_dashboard_bundle()
