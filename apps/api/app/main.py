from __future__ import annotations

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from app.api.health import ReadinessChecker
from app.api.health import router as health_router
from app.api.v1.router import api_router
from app.core.config import Settings, get_settings
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from redis.asyncio import Redis

from db.session import Database
from packages.shared.queue import create_queue

API_PREFIX = "/api/v1"


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    settings: Settings = get_settings()
    app.state.settings = settings
    app.state.db = Database(settings.database_url, echo=settings.sql_echo)
    app.state.redis = Redis.from_url(
        settings.redis_url,
        decode_responses=True,
        socket_connect_timeout=3,
        socket_timeout=3,
    )
    app.state.readiness = ReadinessChecker(app.state.db, app.state.redis)
    # `None` when Redis is unreachable: the API still serves reads, and POST /research returns 503
    # instead of pretending a job was enqueued.
    try:
        app.state.queue = await create_queue(settings.redis_url)
    except Exception:  # noqa: BLE001 - readiness already reports the real problem
        app.state.queue = None
    try:
        yield
    finally:
        if app.state.queue is not None:
            await app.state.queue.aclose()
        await app.state.redis.aclose()
        await app.state.db.dispose()


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title="ResearchPilot AI",
        version="0.1.0",
        description="Source-backed deep research API.",
        lifespan=lifespan,
    )
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    app.include_router(health_router)
    app.include_router(api_router, prefix=API_PREFIX)
    return app


app = create_app()
