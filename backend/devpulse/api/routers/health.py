from fastapi import APIRouter

from devpulse.tracker.activity_tracker import get_tracker

router = APIRouter(tags=["health"])


@router.get("/health")
def health():
    return {"status": "ok", "service": "devpulse-tracker"}


@router.get("/live")
def live():
    return get_tracker().snapshot()
