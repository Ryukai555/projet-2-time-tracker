from datetime import date, timedelta

from fastapi import APIRouter

from devpulse.database import storage

router = APIRouter(prefix="/stats", tags=["stats"])


@router.get("/total")
def stats_total():
    seconds = storage.sum_all_non_idle_seconds()
    return {"total_productive_seconds": seconds}


@router.get("/daily")
def stats_daily(day: str | None = None):
    if day is None:
        day = date.today().strftime("%Y-%m-%d")
    totals = storage.totals_for_day(day)
    total_day = sum(totals.values())
    return {"day": day, "by_category": totals, "total_seconds": total_day}


@router.get("/weekly")
def stats_weekly():
    today = date.today()
    days_payload = []
    for i in range(6, -1, -1):
        d = today - timedelta(days=i)
        ds = d.strftime("%Y-%m-%d")
        totals = storage.totals_for_day(ds)
        prod = sum(v for k, v in totals.items() if k != "idle")
        py_wd = d.weekday()
        js_wd = (py_wd + 1) % 7
        days_payload.append(
            {
                "date": ds,
                "weekday_py": py_wd,
                "js_weekday": js_wd,
                "productive_seconds": prod,
                "session_count": storage.session_count_for_day(ds),
                "total_seconds": sum(totals.values()),
                "by_category": totals,
            }
        )
    return {"days": days_payload}


@router.get("/insights")
def stats_insights():
    today = date.today()
    slots = []
    for slot in range(7):
        end = today - timedelta(days=(6 - slot) * 7)
        start = end - timedelta(days=6)
        total_prod = 0
        d = start
        while d <= end:
            ds = d.strftime("%Y-%m-%d")
            totals = storage.totals_for_day(ds)
            total_prod += sum(v for k, v in totals.items() if k != "idle")
            d += timedelta(days=1)
        slots.append(
            {
                "slot": slot,
                "week_label": f"S{7 - slot}",
                "productive_seconds": total_prod,
            }
        )
    return {"weeks": slots}
