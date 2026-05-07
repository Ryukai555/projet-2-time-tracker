from fastapi import APIRouter, HTTPException

from devpulse.database import storage

router = APIRouter(tags=["sessions"])


@router.get("/history/sessions")
def history_sessions(limit: int = 40):
    raw = storage.last_sessions(limit)
    return {"sessions": raw}


@router.delete("/sessions/{session_id}")
def delete_history_session(session_id: str):
    ok = storage.delete_session(session_id)
    if not ok:
        raise HTTPException(status_code=404, detail="Session inconnue")
    return {"ok": True, "id": session_id}


@router.get("/export/json")
def export_json():
    return storage.export_json_snapshot()
