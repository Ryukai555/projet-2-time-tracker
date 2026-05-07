"""
Suivi Windows : fenêtre active (titre inclus) + inactivité via GetLastInputInfo (clavier/souris).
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
from devpulse.tracker.categories import categorize, communication_detail_label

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


def _foreground_hwnd() -> int:
    return int(user32.GetForegroundWindow() or 0)


def _foreground_pid(hwnd: int) -> int | None:
    if not hwnd:
        return None
    pid = ctypes.c_ulong(0)
    user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
    return int(pid.value) if pid.value else None


def _window_title(hwnd: int) -> str:
    if not hwnd:
        return ""
    length = user32.GetWindowTextLengthW(hwnd)
    if length <= 0:
        return ""
    buf = ctypes.create_unicode_buffer(length + 2)
    user32.GetWindowTextW(hwnd, buf, length + 2)
    return (buf.value or "").strip()


def _process_name(pid: int | None) -> str:
    if pid is None:
        return "unknown"
    try:
        return psutil.Process(pid).name()
    except (psutil.NoSuchProcess, psutil.AccessDenied):
        return "unknown"


def _snapshot_detail(cat: str, proc: str, title: str) -> str:
    if cat != "communication":
        return ""
    return communication_detail_label(proc, title)


class ActivityTracker:
    def __init__(self, tick_seconds: float = 1.0):
        self.tick_seconds = tick_seconds
        self._thread: threading.Thread | None = None
        self._stop = threading.Event()
        self.lock = threading.Lock()
        self.current_process: str = ""
        self.current_category: str = "other"
        self.current_window_title: str = ""
        self.last_tick_iso: str = ""
        self._idle_threshold = idle_threshold_seconds()
        self._last_idle_seconds: float = 0.0

    def snapshot(self) -> dict[str, Any]:
        with self.lock:
            proc = self.current_process
            cat = self.current_category
            title = self.current_window_title
            label = proc
            if cat == "communication":
                hint = communication_detail_label(proc, title)
                if hint:
                    label = f"{hint} · {proc}"
                else:
                    label = proc
            elif cat == "idle":
                label = "Inactivité (aucune entrée clavier/souris)"
            detail = _snapshot_detail(cat, proc, title)
            return {
                "process": proc,
                "category": cat,
                "window_title": title[:220] if title else "",
                "activity_label": label,
                "detail": detail,
                "last_tick_at": self.last_tick_iso,
                "idle_threshold_seconds": self._idle_threshold,
                "idle_seconds": round(self._last_idle_seconds, 1),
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
        seg_title = ""

        while not self._stop.is_set():
            now = datetime.now()
            day = now.strftime("%Y-%m-%d")
            idle_sec = _idle_seconds()
            hwnd = _foreground_hwnd()
            pid = _foreground_pid(hwnd)
            proc = _process_name(pid)
            title = _window_title(hwnd)

            idle_sec_threshold = idle_threshold_seconds()
            if idle_sec >= idle_sec_threshold:
                cat = "idle"
            else:
                cat = categorize(proc, title)

            with self.lock:
                self.current_process = proc
                self.current_category = cat
                self.current_window_title = title
                self.last_tick_iso = now.isoformat()
                self._idle_threshold = idle_sec_threshold
                self._last_idle_seconds = idle_sec

            if seg_start is None:
                seg_start = now
                seg_proc = proc
                seg_cat = cat
                seg_title = title
            else:
                prev_detail = _snapshot_detail(seg_cat, seg_proc, seg_title)
                next_detail = _snapshot_detail(cat, proc, title)
                if (
                    proc != seg_proc
                    or cat != seg_cat
                    or prev_detail != next_detail
                ):
                    dur = int((now - seg_start).total_seconds())
                    if dur > 0:
                        detail = _snapshot_detail(seg_cat, seg_proc, seg_title)
                        storage.insert_focus_session(
                            str(uuid.uuid4()),
                            seg_start.isoformat(),
                            now.isoformat(),
                            seg_proc,
                            seg_cat,
                            dur,
                            detail,
                        )
                    seg_start = now
                    seg_proc = proc
                    seg_cat = cat
                    seg_title = title

            storage.add_seconds(day, cat, 1)
            time.sleep(self.tick_seconds)


_tracker_instance: ActivityTracker | None = None


def get_tracker() -> ActivityTracker:
    global _tracker_instance
    if _tracker_instance is None:
        _tracker_instance = ActivityTracker()
    return _tracker_instance
