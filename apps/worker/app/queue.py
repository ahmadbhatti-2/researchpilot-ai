"""Worker-side dependency assembly.

Built once per worker process in `on_startup` and stored on the ARQ context: one pool, one
search client, one model client, one HTTP client. Building them per job would open a pool for every
research request.
"""

from __future__ import annotations

from typing import Any

from db.session import Database
from packages.research_engine.config import EngineSettings
from packages.research_engine.deps import PipelineDeps
from packages.research_tools.providers import build_llm_provider, build_search_provider
from packages.research_tools.storage.pages import PageStore


def build_database(database_url: str) -> Database:
    return Database(database_url)


def build_engine_settings() -> EngineSettings:
    return EngineSettings()


def build_page_store(settings: EngineSettings) -> PageStore:
    return PageStore(settings.pages_path)


def build_deps(ctx: dict[str, Any]) -> PipelineDeps:
    settings: EngineSettings = ctx["engine_settings"]
    database: Database = ctx["database"]
    return PipelineDeps(
        sessions=database.sessions,
        search=ctx["search"],
        llm=ctx["llm"],
        settings=settings,
        fetcher=ctx["fetcher"],
        pages=ctx["pages"],
    )


__all__ = [
    "build_database",
    "build_deps",
    "build_engine_settings",
    "build_llm_provider",
    "build_page_store",
    "build_search_provider",
]
