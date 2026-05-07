"""Persistance SQLite : agrégats par jour/catégorie + segments de focus."""

import sqlite3
import threading
from datetime import datetime
from pathlib import Path
from typing import Any

_db_lock = threading.Lock()


def _default_db_path() -> Path:
    # backend/devpulse/database/storage.py → backend/data/
    return Path(__file__).resolve().parent.parent.parent / "data" / "devpulse.db"


DB_PATH = _default_db_path()


def get_connection() -> sqlite3.Connection:
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(DB_PATH, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    return conn


def _ensure_focus_sessions_detail(conn: sqlite3.Connection) -> None:
    cols = {row[1] for row in conn.execute("PRAGMA table_info(focus_sessions)")}
    if "detail" not in cols:
        conn.execute("ALTER TABLE focus_sessions ADD COLUMN detail TEXT DEFAULT ''")


def init_db() -> None:
    with _db_lock:
        conn = get_connection()
        try:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS day_totals (
                    day TEXT NOT NULL,
                    category TEXT NOT NULL,
                    seconds INTEGER NOT NULL DEFAULT 0,
                    PRIMARY KEY (day, category)
                );

                CREATE TABLE IF NOT EXISTS focus_sessions (
                    id TEXT PRIMARY KEY,
                    started_at TEXT NOT NULL,
                    ended_at TEXT NOT NULL,
                    process_name TEXT NOT NULL,
                    category TEXT NOT NULL,
                    duration_seconds INTEGER NOT NULL,
                    detail TEXT DEFAULT ''
                );

                CREATE INDEX IF NOT EXISTS idx_focus_sessions_end
                ON focus_sessions (ended_at DESC);
                """
            )
            _ensure_focus_sessions_detail(conn)
            conn.commit()
        finally:
            conn.close()


def add_seconds(day: str, category: str, seconds: int) -> None:
    if seconds <= 0:
        return
    with _db_lock:
        conn = get_connection()
        try:
            conn.execute(
                """
                INSERT INTO day_totals (day, category, seconds)
                VALUES (?, ?, ?)
                ON CONFLICT(day, category) DO UPDATE SET
                    seconds = day_totals.seconds + excluded.seconds
                """,
                (day, category, seconds),
            )
            conn.commit()
        finally:
            conn.close()


def insert_focus_session(
    session_id: str,
    started_at: str,
    ended_at: str,
    process_name: str,
    category: str,
    duration_seconds: int,
    detail: str = "",
) -> None:
    with _db_lock:
        conn = get_connection()
        try:
            conn.execute(
                """
                INSERT OR REPLACE INTO focus_sessions
                (id, started_at, ended_at, process_name, category, duration_seconds, detail)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    session_id,
                    started_at,
                    ended_at,
                    process_name,
                    category,
                    duration_seconds,
                    detail or "",
                ),
            )
            conn.commit()
        finally:
            conn.close()


def totals_for_day(day: str) -> dict[str, int]:
    with _db_lock:
        conn = get_connection()
        try:
            rows = conn.execute(
                "SELECT category, seconds FROM day_totals WHERE day = ?",
                (day,),
            ).fetchall()
            return {r["category"]: int(r["seconds"]) for r in rows}
        finally:
            conn.close()


def totals_between(start_day: str, end_day: str) -> dict[str, int]:
    with _db_lock:
        conn = get_connection()
        try:
            rows = conn.execute(
                """
                SELECT category, SUM(seconds) AS s
                FROM day_totals
                WHERE day >= ? AND day <= ?
                GROUP BY category
                """,
                (start_day, end_day),
            ).fetchall()
            return {r["category"]: int(r["s"]) for r in rows}
        finally:
            conn.close()


def sum_all_non_idle_seconds() -> int:
    with _db_lock:
        conn = get_connection()
        try:
            row = conn.execute(
                """
                SELECT SUM(seconds) AS s FROM day_totals
                WHERE category != 'idle'
                """
            ).fetchone()
            return int(row["s"] or 0)
        finally:
            conn.close()


def daily_total_seconds(day: str) -> int:
    with _db_lock:
        conn = get_connection()
        try:
            row = conn.execute(
                "SELECT SUM(seconds) AS s FROM day_totals WHERE day = ?",
                (day,),
            ).fetchone()
            return int(row["s"] or 0)
        finally:
            conn.close()


def last_sessions(limit: int = 50) -> list[dict[str, Any]]:
    with _db_lock:
        conn = get_connection()
        try:
            rows = conn.execute(
                """
                SELECT id, started_at, ended_at, process_name, category, duration_seconds,
                       COALESCE(detail, '') AS detail
                FROM focus_sessions
                ORDER BY ended_at DESC
                LIMIT ?
                """,
                (limit,),
            ).fetchall()
            return [dict(r) for r in rows]
        finally:
            conn.close()


def session_count_for_day(day: str) -> int:
    with _db_lock:
        conn = get_connection()
        try:
            row = conn.execute(
                """
                SELECT COUNT(*) AS c FROM focus_sessions
                WHERE substr(ended_at, 1, 10) = ?
                """,
                (day,),
            ).fetchone()
            return int(row["c"] or 0)
        finally:
            conn.close()


def delete_session(session_id: str) -> bool:
    with _db_lock:
        conn = get_connection()
        try:
            row = conn.execute(
                "SELECT ended_at, category, duration_seconds FROM focus_sessions WHERE id = ?",
                (session_id,),
            ).fetchone()
            if not row:
                return False
            day = str(row["ended_at"])[:10]
            cat = row["category"]
            sec = int(row["duration_seconds"] or 0)
            conn.execute("DELETE FROM focus_sessions WHERE id = ?", (session_id,))
            if sec > 0:
                prev = conn.execute(
                    "SELECT seconds FROM day_totals WHERE day = ? AND category = ?",
                    (day, cat),
                ).fetchone()
                if prev:
                    new_s = max(0, int(prev["seconds"]) - sec)
                    conn.execute(
                        "UPDATE day_totals SET seconds = ? WHERE day = ? AND category = ?",
                        (new_s, day, cat),
                    )
            conn.commit()
            return True
        finally:
            conn.close()


def distinct_process_count_since(since_day: str) -> int:
    with _db_lock:
        conn = get_connection()
        try:
            row = conn.execute(
                """
                SELECT COUNT(DISTINCT process_name) AS c
                FROM focus_sessions
                WHERE substr(ended_at, 1, 10) >= ?
                """,
                (since_day,),
            ).fetchone()
            return int(row["c"] or 0)
        finally:
            conn.close()


def export_json_snapshot() -> dict:
    with _db_lock:
        conn = get_connection()
        try:
            days = [
                dict(r)
                for r in conn.execute(
                    "SELECT day, category, seconds FROM day_totals ORDER BY day"
                ).fetchall()
            ]
            sess = [
                dict(r)
                for r in conn.execute(
                    "SELECT * FROM focus_sessions ORDER BY ended_at DESC LIMIT 500"
                ).fetchall()
            ]
            return {
                "exported_at": datetime.utcnow().isoformat() + "Z",
                "day_totals": days,
                "sessions": sess,
            }
        finally:
            conn.close()
