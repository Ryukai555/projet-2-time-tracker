from fastapi import FastAPI

from devpulse.api.routers import dashboard, health, sessions, stats


def register_routes(app: FastAPI) -> None:
    app.include_router(health.router, prefix="/api")
    app.include_router(stats.router, prefix="/api")
    app.include_router(sessions.router, prefix="/api")
    app.include_router(dashboard.router, prefix="/api")
