"""
Suivi Windows : fenêtre active + inactivité (GetLastInputInfo).
ctypes + psutil — uniquement Windows.
"""

from __future__ import annotations

import ctypes
import threading
import time
import uuid
from datetime import datetime
from typing import Any

import psutil

from devpulse.config import idle_threshold_seconds
from devpulse.database import storage
from devpulse.tracker.categories import categorize

user32 = ctypes.windll.user32
kernel32 = ctypes.windll.kernel32


class LASTINPUTINFO(ctypes.Structure):
    _fields_ = [("cbSize", ctypes.c_uint), ("dwTime", ctypes.c_uint)]


def _idle_seconds() -> float:
    lii = LASTINPUTINFO()
    lii.cbSize = ctypes.sizeof(LASTINPUTINFO)
    if not user32.GetLastInputInfo(ctypes.byref(lii)):
        return 0.0
    tick = kernel32.GetTickCount()
    elapsed_ms = tick - lii.dwTime
    return max(0.0, elapsed_ms / 1000.0)


def _foreground_pid() -> int | None:
    hwnd = user32.GetForegroundWindow()
    if not hwnd:
        return None
    pid = ctypes.c_ulong(0)
    user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
    return int(pid.value) if pid.value else None


def _process_name(pid: int | None) -> str:
    if pid is None:
        return "unknown"
    try:
        return psutil.Process(pid).name()
    except (psutil.NoSuchProcess, psutil.AccessDenied):
        return "unknown"


class ActivityTracker:
    def __init__(self, tick_seconds: float = 1.0):
        self.tick_seconds = tick_seconds
        self._thread: threading.Thread | None = None
        self._stop = threading.Event()
        self.lock = threading.Lock()
        self.current_process: str = ""
        self.current_category: str = "other"
        self.last_tick_iso: str = ""
        self._idle_threshold = idle_threshold_seconds()

    def snapshot(self) -> dict[str, Any]:
        with self.lock:
            return {
                "process": self.current_process,
                "category": self.current_category,
                "last_tick_at": self.last_tick_iso,
                "idle_threshold_seconds": self._idle_threshold,
            }

    def start(self) -> None:
        if self._thread and self._thread.is_alive():
            return
        self._stop.clear()
        self._thread = threading.Thread(target=self._run, daemon=True)
        self._thread.start()

    def stop(self) -> None:
        self._stop.set()
        if self._thread:
            self._thread.join(timeout=2.0)

    def _run(self) -> None:
        storage.init_db()
        seg_start: datetime | None = None
        seg_proc = ""
        seg_cat = ""

        while not self._stop.is_set():
            now = datetime.now()
            day = now.strftime("%Y-%m-%d")
            idle_sec = _idle_seconds()
            pid = _foreground_pid()
            proc = _process_name(pid)

            idle_sec_threshold = idle_threshold_seconds()
            if idle_sec >= idle_sec_threshold:
                cat = "idle"
            else:
                cat = categorize(proc)

            with self.lock:
                self.current_process = proc
                self.current_category = cat
                self.last_tick_iso = now.isoformat()
                self._idle_threshold = idle_sec_threshold

            if seg_start is None:
                seg_start = now
                seg_proc = proc
                seg_cat = cat
            elif proc != seg_proc or cat != seg_cat:
                dur = int((now - seg_start).total_seconds())
                if dur > 0:
                    storage.insert_focus_session(
                        str(uuid.uuid4()),
                        seg_start.isoformat(),
                        now.isoformat(),
                        seg_proc,
                        seg_cat,
                        dur,
                    )
                seg_start = now
                seg_proc = proc
                seg_cat = cat

            storage.add_seconds(day, cat, 1)
            time.sleep(self.tick_seconds)


_tracker_instance: ActivityTracker | None = None


def get_tracker() -> ActivityTracker:
    global _tracker_instance
    if _tracker_instance is None:
        _tracker_instance = ActivityTracker()
    return _tracker_instance
