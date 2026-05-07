"""
Classification : exécutables + titre de fenêtre pour le webmail / webapps.

Ordre : code → applis communication natives → navigateur + titre « communication » → web → autre.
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

WEB_BROWSERS = frozenset(
    {
        "chrome.exe",
        "firefox.exe",
        "msedge.exe",
        "brave.exe",
        "vivaldi.exe",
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


def browser_title_is_communication(title_lower: str) -> bool:
    """Gmail, Outlook / Teams / Slack web, visioconférence, etc."""
    if not title_lower:
        return False
    needles = (
        "gmail",
        "mail.google",
        "inbox -",
        "boîte de réception",
        "boite de reception",
        "outlook.live",
        "outlook.office",
        "outlook web",
        "teams.microsoft",
        "microsoft teams",
        "slack.com",
        "slack —",
        "slack -",
        "slack |",
        " | slack",
        "meet.google",
        "zoom.us",
        "webex",
        "mail.yahoo",
    )
    return any(n in title_lower for n in needles)


def communication_detail_label(process_name: str, window_title: str) -> str:
    """Libellé court pour l’historique (sessions)."""
    exe = normalize_exe(process_name)
    tl = window_title.lower()
    if exe in WEB_BROWSERS:
        if "gmail" in tl or "mail.google" in tl or ("inbox" in tl and "mail" in tl):
            return "Gmail"
        if "outlook" in tl or "outlook.office" in tl or "outlook.live" in tl:
            return "Outlook (navigateur)"
        if "teams.microsoft" in tl or "microsoft teams" in tl:
            return "Teams (navigateur)"
        if "slack.com" in tl or "slack |" in tl or " | slack" in tl:
            return "Slack (navigateur)"
        if "meet.google" in tl:
            return "Google Meet"
    mapping = {
        "discord.exe": "Discord",
        "outlook.exe": "Outlook",
        "olk.exe": "Outlook",
        "thunderbird.exe": "Thunderbird",
        "teams.exe": "Teams",
        "ms-teams.exe": "Teams",
        "slack.exe": "Slack",
    }
    return mapping.get(exe, "")


def categorize(process_name: str, window_title: str = "") -> str:
    exe = normalize_exe(process_name)
    title_lower = (window_title or "").lower()

    if not exe or exe == "unknown":
        return "other"

    if exe in CODE_EXECUTABLES:
        return "code"

    if exe in COMM_EXECUTABLES:
        return "communication"

    if exe in WEB_BROWSERS:
        if browser_title_is_communication(title_lower):
            return "communication"
        return "web"

    return "other"
