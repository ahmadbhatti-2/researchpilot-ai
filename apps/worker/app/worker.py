"""ARQ worker entrypoint.

Run from `apps/worker`:

    uv run arq app.worker.WorkerSettings

The worker has its own tiny config module instead of importing `apps/api`: both packages are named
`app`, so one process can only see one of them. Anything the two genuinely share belongs in
`packages/`, not a cross-app import.

The worker is a long-running process on purpose: a research job takes minutes, so it cannot live in
a request or a serverless function.
"""

from __future__ import annotations

from functools import partial
from pathlib import Path
from typing import Any

from app.queue import build_database, build_engine_settings, build_page_store
from app.tasks import run_research
from arq.connections import RedisSettings
from pydantic_settings import BaseSettings, SettingsConfigDict

from db.session import Database
from packages.research_tools.providers import (
    build_llm_provider,
    build_page_fetcher,
    build_search_provider,
)
from packages.shared.metering import MeteredSearch, UsageMeter

PROJECT_ROOT = Path(__file__).resolve().parents[3]


class WorkerConfig(BaseSettings):
    model_config = SettingsConfigDict(env_file=PROJECT_ROOT / ".env", extra="ignore")

    database_url: str = (
        "postgresql+asyncpg://researchpilot:researchpilot@localhost:5433/researchpilot"
    )
    redis_url: str = "redis://localhost:6379/0"
    worker_max_jobs: int = 4
    worker_job_timeout: int = 900


config = WorkerConfig()


async def ping(ctx: dict[str, Any]) -> str:
    """Cheap task that proves the worker is consuming the queue."""
    return "pong"


async def startup(ctx: dict[str, Any]) -> None:
    settings = build_engine_settings()
    ctx["engine_settings"] = settings
    ctx["database"] = build_database(config.database_url)
    # Every provider call a job makes writes a usage row; both wrappers are needed for that.
    meter = UsageMeter(
        ctx["database"],
        input_price_per_million=settings.llm_price_input_per_million,
        output_price_per_million=settings.llm_price_output_per_million,
    )
    ctx["usage"] = meter
    ctx["search"] = MeteredSearch(
        build_search_provider(settings.search_provider, settings.search_key), meter
    )
    ctx["llm"] = build_llm_provider(
        settings.llm_provider,
        settings.llm_key,
        model=settings.llm_model,
        base_url=settings.llm_url,
        max_attempts=settings.llm_max_attempts,
        retry_base_seconds=settings.llm_retry_base_seconds,
        retry_max_seconds=settings.llm_retry_max_seconds,
        on_usage=partial(meter.record_llm, settings.llm_provider),
    )
    ctx["pages"] = build_page_store(settings)
    ctx["fetcher"] = build_page_fetcher(
        timeout_seconds=settings.fetch_timeout_seconds,
        max_bytes=settings.fetch_max_bytes,
        max_text_chars=settings.page_text_chars,
        max_redirects=settings.fetch_max_redirects,
    )


async def shutdown(ctx: dict[str, Any]) -> None:
    fetcher = ctx.get("fetcher")
    if fetcher is not None:
        await fetcher.aclose()
    database: Database | None = ctx.get("database")
    if database is not None:
        await database.dispose()


class WorkerSettings:
    functions = [ping, run_research]
    on_startup = startup
    on_shutdown = shutdown
    redis_settings = RedisSettings.from_dsn(config.redis_url)
    max_jobs = config.worker_max_jobs
    job_timeout = config.worker_job_timeout
    keep_result = 3600
    max_tries = 2
