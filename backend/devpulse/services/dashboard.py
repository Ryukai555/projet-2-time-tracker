"""Construction du payload JSON pour GET /api/dashboard."""

from datetime import date, timedelta

from devpulse.database import storage
from devpulse.tracker.activity_tracker import get_tracker


def compute_focus_score(categories: dict[str, int]) -> int:
    non_idle = sum(v for k, v in categories.items() if k != "idle")
    code = categories.get("code", 0)
    if non_idle <= 0:
        return 0
    ratio = code / non_idle
    return max(0, min(100, int(round(ratio * 100))))


def build_dashboard_bundle() -> dict:
    today_d = date.today()
    today = today_d.strftime("%Y-%m-%d")
    today_totals = storage.totals_for_day(today)
    total_prod = storage.sum_all_non_idle_seconds()

    week_list = []
    for i in range(6, -1, -1):
        d = today_d - timedelta(days=i)
        ds = d.strftime("%Y-%m-%d")
        totals = storage.totals_for_day(ds)
        prod = sum(v for k, v in totals.items() if k != "idle")
        py_wd = d.weekday()
        week_list.append(
            {
                "date": ds,
                "weekday_py": py_wd,
                "js_weekday": (py_wd + 1) % 7,
                "productive_seconds": prod,
                "session_count": storage.session_count_for_day(ds),
            }
        )

    sessions = storage.last_sessions(40)
    live = get_tracker().snapshot()
    since_week = (today_d - timedelta(days=7)).strftime("%Y-%m-%d")
    apps_count = storage.distinct_process_count_since(since_week)
    score = compute_focus_score(today_totals)

    insight_slots = []
    for slot in range(7):
        end = today_d - timedelta(days=(6 - slot) * 7)
        start = end - timedelta(days=6)
        total_prod_w = 0
        d = start
        while d <= end:
            ds = d.strftime("%Y-%m-%d")
            totals = storage.totals_for_day(ds)
            total_prod_w += sum(v for k, v in totals.items() if k != "idle")
            d += timedelta(days=1)
        insight_slots.append({"slot": slot, "productive_seconds": total_prod_w})

    return {
        "live": live,
        "today": {
            "day": today,
            "by_category": today_totals,
            "focus_score": score,
        },
        "total_productive_seconds": total_prod,
        "weekly_days": week_list,
        "insight_weeks": insight_slots,
        "distinct_apps_week": apps_count,
        "sessions": sessions,
    }
