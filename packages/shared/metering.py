"""Usage metering for the jobs this worker runs.

The usage page reads `usage_records` and nothing else, so every provider call a job makes lands one
row there: token counts for the model, a search count for the search provider.

The providers are built once per worker process and shared by every job, so which job a call belongs
to comes from a context variable the task sets around the pipeline. A call made outside a job (a
health check) has no workspace to bill and writes nothing.

A metering failure never fails a research job: a missing bill line is bookkeeping, a thrown-away
report is not.
"""

from __future__ import annotations

import logging
from collections.abc import Iterator
from contextlib import contextmanager
from contextvars import ContextVar
from uuid import UUID

from db.models import UsageRecord
from db.session import Database
from packages.research_tools.interfaces.search import SearchProvider, SearchResult

logger = logging.getLogger(__name__)

# (workspace_id, research_job_id) of the job currently running in this task.
_scope: ContextVar[tuple[UUID, UUID] | None] = ContextVar("usage_scope", default=None)


@contextmanager
def meter_job(workspace_id: UUID, research_job_id: UUID) -> Iterator[None]:
    """Attribute each provider call made inside this block to one job."""
    token = _scope.set((workspace_id, research_job_id))
    try:
        yield
    finally:
        _scope.reset(token)


class UsageMeter:
    """Writes one `usage_records` row per provider call."""

    def __init__(
        self,
        database: Database,
        *,
        input_price_per_million: float = 0.0,
        output_price_per_million: float = 0.0,
    ) -> None:
        self._database = database
        # Zero is the correct price for a free model; a paid one sets these from settings.
        self._input_price = max(0.0, input_price_per_million)
        self._output_price = max(0.0, output_price_per_million)

    async def record(
        self,
        *,
        provider: str,
        operation: str,
        input_usage: int = 0,
        output_usage: int = 0,
        search_count: int = 0,
    ) -> None:
        scope = _scope.get()
        if scope is None:
            return
        workspace_id, research_job_id = scope
        tokens = max(0, input_usage), max(0, output_usage)
        cost = (tokens[0] * self._input_price + tokens[1] * self._output_price) / 1_000_000
        try:
            async with self._database.session() as session:
                session.add(
                    UsageRecord(
                        workspace_id=workspace_id,
                        research_job_id=research_job_id,
                        provider=provider,
                        operation=operation,
                        input_usage=tokens[0],
                        output_usage=tokens[1],
                        search_count=max(0, search_count),
                        estimated_cost=cost,
                    )
                )
                await session.commit()
        except Exception:  # noqa: BLE001 - billing must not take a job down with it
            logger.warning("usage record could not be written", exc_info=True)

    async def record_llm(self, provider: str, input_tokens: int, output_tokens: int) -> None:
        await self.record(
            provider=provider,
            operation="llm.complete",
            input_usage=input_tokens,
            output_usage=output_tokens,
        )


class MeteredSearch(SearchProvider):
    """Same search results, plus the count the usage page reads."""

    def __init__(self, delegate: SearchProvider, meter: UsageMeter) -> None:
        self.name = delegate.name
        self._delegate = delegate
        self._meter = meter

    async def search(
        self,
        query: str,
        *,
        max_results: int = 5,
        include_domains: list[str] | None = None,
        exclude_domains: list[str] | None = None,
    ) -> list[SearchResult]:
        results = await self._delegate.search(
            query,
            max_results=max_results,
            include_domains=include_domains,
            exclude_domains=exclude_domains,
        )
        await self._meter.record(provider=self.name, operation="search", search_count=1)
        return results
