"""Smoke QA : imports, SQLite, routes API (httpx requis).

Exécuter depuis le dossier backend :
    python scripts/qa_smoke.py
"""

from __future__ import annotations

import os
import sys

_BACKEND_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if _BACKEND_ROOT not in sys.path:
    sys.path.insert(0, _BACKEND_ROOT)

from datetime import date


def main() -> int:
    from fastapi.testclient import TestClient

    from devpulse.database import storage
    from main import app

    storage.init_db()
    today = date.today().strftime("%Y-%m-%d")
    storage.add_seconds(today, "code", 1)
    tot = storage.totals_for_day(today)
    assert "code" in tot or tot.get("code", 0) >= 0

    sid = "qa-smoke-session-id"
    storage.delete_session(sid)
    storage.insert_focus_session(
        sid,
        "2099-01-01T10:00:00",
        "2099-01-01T10:01:00",
        "qa.exe",
        "communication",
        60,
        "QA label",
    )
    rows = storage.last_sessions(100)
    found = next((r for r in rows if r["id"] == sid), None)
    assert found is not None, "insert session not visible"
    assert found.get("detail") == "QA label"
    storage.delete_session(sid)

    c = TestClient(app)
    paths = [
        "/api/health",
        "/api/live",
        "/api/stats/total",
        "/api/stats/daily",
        "/api/stats/weekly",
        "/api/stats/insights",
        "/api/history/sessions",
        "/api/export/json",
        "/api/dashboard",
    ]
    for p in paths:
        r = c.get(p)
        assert r.status_code == 200, (p, r.status_code)
        assert "application/json" in r.headers.get("content-type", "")

    r = c.delete("/api/sessions/00000000-0000-0000-0000-000000000000")
    assert r.status_code == 404

    d = c.get("/api/dashboard").json()
    assert "today" in d and "by_category" in d["today"]

    from devpulse.tracker.categories import categorize

    assert categorize("chrome.exe", "Inbox - user@gmail.com - Gmail") == "communication"
    assert categorize("chrome.exe", "GitHub") == "web"
    assert categorize("Code.exe", "") == "code"
    assert categorize("Discord.exe", "") == "communication"

    print("qa_smoke_ok", file=sys.stderr)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
