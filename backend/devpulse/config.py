"""Configuration (seuil d'inactivité via DEVPULSE_IDLE_SECONDS)."""

import os

DEFAULT_IDLE_SECONDS = 90


def idle_threshold_seconds() -> int:
    raw = os.environ.get("DEVPULSE_IDLE_SECONDS", "").strip()
    if not raw:
        return DEFAULT_IDLE_SECONDS
    try:
        n = int(raw)
        return max(30, min(3600, n))
    except ValueError:
        return DEFAULT_IDLE_SECONDS
