"""Liveness and readiness.

`/healthz` never touches a dependency, so a load balancer can distinguish "process is up" from
"process cannot serve traffic". `/readyz` fails when any dependency is down *and* when the database
is not at migration head: serving against an old schema is a bug, not a degraded state.
"""

from __future__ import annotations

import asyncio
from typing import Literal

from alembic.config import Config
from alembic.script import ScriptDirectory
from app.core.config import PROJECT_ROOT
from fastapi import APIRouter, Request, Response, status
from pydantic import BaseModel
from redis.asyncio import Redis
from sqlalchemy import text

from db.session import Database

router = APIRouter(tags=["health"])

CHECK_TIMEOUT_SECONDS = 3.0


class ComponentStatus(BaseModel):
    ok: bool
    detail: str | None = None


class ReadinessReport(BaseModel):
    status: Literal["ok", "degraded"]
    components: dict[str, ComponentStatus]


def migration_head() -> str | None:
    """Latest revision on disk — what the database is compared against."""
    config = Config(str(PROJECT_ROOT / "alembic.ini"))
    config.set_main_option("script_location", str(PROJECT_ROOT / "db" / "migrations"))
    return ScriptDirectory.from_config(config).get_current_head()


class ReadinessChecker:
    def __init__(self, db: Database, redis: Redis) -> None:
        self._db = db
        self._redis = redis

    async def check(self) -> ReadinessReport:
        database, redis, migrations = await asyncio.gather(
            self._check_database(),
            self._check_redis(),
            self._check_migrations(),
        )
        components = {"database": database, "redis": redis, "migrations": migrations}
        ok = all(component.ok for component in components.values())
        return ReadinessReport(status="ok" if ok else "degraded", components=components)

    async def _check_database(self) -> ComponentStatus:
        try:
            async with asyncio.timeout(CHECK_TIMEOUT_SECONDS):
                async with self._db.engine.connect() as connection:
                    await connection.execute(text("SELECT 1"))
            return ComponentStatus(ok=True)
        except Exception as exc:  # noqa: BLE001 - any failure means "not ready"
            return ComponentStatus(ok=False, detail=_reason(exc))

    async def _check_redis(self) -> ComponentStatus:
        try:
            async with asyncio.timeout(CHECK_TIMEOUT_SECONDS):
                await self._redis.ping()
            return ComponentStatus(ok=True)
        except Exception as exc:  # noqa: BLE001
            return ComponentStatus(ok=False, detail=_reason(exc))

    async def _check_migrations(self) -> ComponentStatus:
        try:
            head = migration_head()
            async with asyncio.timeout(CHECK_TIMEOUT_SECONDS):
                async with self._db.engine.connect() as connection:
                    result = await connection.execute(
                        text("SELECT version_num FROM alembic_version")
                    )
                    current = result.scalar_one_or_none()
            if current == head:
                return ComponentStatus(ok=True, detail=current)
            return ComponentStatus(
                ok=False, detail=f"database at {current or 'none'}, head is {head}"
            )
        except Exception as exc:  # noqa: BLE001
            return ComponentStatus(ok=False, detail=_reason(exc))


def _reason(exc: BaseException) -> str:
    """Class name only — no DSNs, no stack traces, no driver internals."""
    return type(exc).__name__


def get_checker(request: Request) -> ReadinessChecker:
    return request.app.state.readiness


@router.get("/healthz", summary="Liveness")
async def healthz() -> dict[str, str]:
    return {"status": "ok"}


@router.get("/readyz", summary="Readiness")
async def readyz(request: Request, response: Response) -> ReadinessReport:
    report: ReadinessReport = await get_checker(request).check()
    if report.status != "ok":
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    return report
