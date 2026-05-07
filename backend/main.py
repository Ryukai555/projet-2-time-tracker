"""
Point d'entrée Uvicorn : `python -m uvicorn main:app --host 127.0.0.1 --port 8765`
"""

from devpulse.api.app import app

__all__ = ["app"]
