"""
Classification des applications par nom d'exécutable (Windows).

Catégories stockées : code | web | communication | other
L'inactivité est gérée séparément → catégorie "idle" dans day_totals.
"""

from __future__ import annotations

CODE_EXECUTABLES = frozenset(
    {
        "cursor.exe",
        "code.exe",
        "pycharm64.exe",
        "devenv.exe",
    }
)

WEB_EXECUTABLES = frozenset(
    {
        "chrome.exe",
        "firefox.exe",
        "msedge.exe",
    }
)

COMM_EXECUTABLES = frozenset(
    {
        "discord.exe",
        "outlook.exe",
        "thunderbird.exe",
        "teams.exe",
        "slack.exe",
        "ms-teams.exe",
        "olk.exe",
    }
)


def normalize_exe(name: str) -> str:
    if not name:
        return ""
    base = name.strip().split("\\")[-1].split("/")[-1]
    return base.lower()


def categorize(process_name: str) -> str:
    exe = normalize_exe(process_name)
    if not exe:
        return "other"
    if exe in CODE_EXECUTABLES:
        return "code"
    if exe in WEB_EXECUTABLES:
        return "web"
    if exe in COMM_EXECUTABLES:
        return "communication"
    return "other"
