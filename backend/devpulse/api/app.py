from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from devpulse.api.routers import register_routes
from devpulse.database import storage
from devpulse.tracker.activity_tracker import get_tracker


@asynccontextmanager
async def lifespan(app: FastAPI):
    storage.init_db()
    get_tracker().start()
    yield
    get_tracker().stop()


def create_app() -> FastAPI:
    app = FastAPI(
        title="DevPulse Tracker API",
        description="Suivi d'activité Windows pour le tableau de bord DevPulse",
        version="1.0.0",
        lifespan=lifespan,
    )
    app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    register_routes(app)
    return app


app = create_app()
