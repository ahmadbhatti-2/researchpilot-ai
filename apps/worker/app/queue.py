"""Worker-side dependency assembly.

Built once per worker process in `on_startup` and stored on the ARQ context: one pool, one
search client, one model client, one HTTP client. Building them per job would open a pool for every
research request.
"""

from __future__ import annotations

import logging
from functools import partial
from typing import Any

from db.session import Database
from packages.research_engine.config import EngineSettings
from packages.research_engine.deps import PipelineDeps
from packages.research_tools.interfaces.llm import LLMProviderError
from packages.research_tools.interfaces.search import SearchProviderError
from packages.research_tools.providers import build_llm_provider, build_search_provider
from packages.research_tools.storage.pages import PageStore
from packages.shared.metering import MeteredSearch

logger = logging.getLogger(__name__)


class MissingCredential:
    """Stand-in for a provider whose key is not configured.

    A half-filled `.env` must not kill the worker before it can report anything: the provider is
    built on a promise, and the one job that needs it fails with a sentence a person can act on.
    """

    # Metered wrappers read the provider name, so the stub has to carry one.
    name = "unconfigured"

    def __init__(self, message: str) -> None:
        self._message = message

    async def complete(self, **_kwargs: Any) -> str:
        raise LLMProviderError(self._message, retryable=False)

    async def search(self, *_args: Any, **_kwargs: Any) -> list[Any]:
        raise SearchProviderError(self._message, retryable=False)


def build_database(database_url: str) -> Database:
    return Database(database_url)


def build_engine_settings() -> EngineSettings:
    return EngineSettings()


def build_page_store(settings: EngineSettings) -> PageStore:
    return PageStore(settings.pages_path)


def build_search(ctx: dict[str, Any]) -> Any:
    """Search wrapped in metering, or a stub that explains the missing key at job time."""
    settings: EngineSettings = ctx["engine_settings"]
    try:
        provider: Any = build_search_provider(settings.search_provider, settings.search_key)
    except SearchProviderError as exc:
        logger.warning("search provider unavailable, jobs will fail: %s", exc)
        provider = MissingCredential(str(exc))
    return MeteredSearch(provider, ctx["usage"])


def build_llm(ctx: dict[str, Any]) -> Any:
    """Model client, or a stub that explains the missing key at job time."""
    settings: EngineSettings = ctx["engine_settings"]
    try:
        return build_llm_provider(
            settings.llm_provider,
            settings.llm_key,
            model=settings.llm_model,
            base_url=settings.llm_url,
            max_attempts=settings.llm_max_attempts,
            retry_base_seconds=settings.llm_retry_base_seconds,
            retry_max_seconds=settings.llm_retry_max_seconds,
            on_usage=partial(ctx["usage"].record_llm, settings.llm_provider),
        )
    except LLMProviderError as exc:
        logger.warning("llm provider unavailable, jobs will fail: %s", exc)
        return MissingCredential(str(exc))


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
    "MissingCredential",
    "build_database",
    "build_deps",
    "build_engine_settings",
    "build_llm",
    "build_llm_provider",
    "build_page_store",
    "build_search",
    "build_search_provider",
]
