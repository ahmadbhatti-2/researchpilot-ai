"""parallel_search.

inputs:      subquestions, configuration, research_id
outputs:     source_ids, errors
side effects: inserts `sources` (unique per job + canonical_url), updates `research_tasks.status`,
              updates `research_jobs.current_stage` / `progress_metadata`
timeout:     provider timeout per call; concurrency capped by `search_concurrency`
retries:     retryable provider errors are recorded per task, not retried here
idempotent:  yes — `(research_job_id, canonical_url)` is the key, existing urls are skipped
failure:     a failed query marks its task `failed` and the job continues with the sources it has
"""

from __future__ import annotations

import asyncio
import hashlib
from datetime import UTC, datetime
from typing import Any
from uuid import UUID

from sqlalchemy import select, update

from db.models import ResearchJob, ResearchTask, Source
from packages.research_engine.deps import PipelineDeps
from packages.research_engine.state import ResearchState
from packages.research_tools.deduplication.urls import canonicalize_url, domain_of
from packages.research_tools.interfaces.search import SearchProviderError, SearchResult

SEARCH_SYSTEM_PREFIX = "Answer with sources."


def _content_hash(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


async def parallel_search(state: ResearchState, deps: PipelineDeps) -> dict[str, Any]:
    configuration = state.get("configuration") or {}
    job_id: UUID = state["research_id"]
    errors: list[str] = list(state.get("errors", []))
    subquestions = state.get("subquestions") or [state["question"]]

    max_sources = int(configuration.get("max_sources") or deps.settings.max_sources_per_job)
    include = [d for d in configuration.get("domains_include") or [] if isinstance(d, str)]
    exclude = [d for d in configuration.get("domains_exclude") or [] if isinstance(d, str)]

    semaphore = asyncio.Semaphore(max(1, deps.settings.search_concurrency))

    async def run_query(query: str) -> tuple[str, list[SearchResult] | SearchProviderError]:
        async with semaphore:
            try:
                results = await deps.search.search(
                    query,
                    max_results=deps.settings.results_per_query,
                    include_domains=include,
                    exclude_domains=exclude,
                )
                return query, results
            except SearchProviderError as exc:
                return query, exc
            except Exception as exc:  # noqa: BLE001 - one bad query must not kill the job
                return query, SearchProviderError(type(exc).__name__, retryable=True)

    outcomes = await asyncio.gather(*(run_query(question) for question in subquestions))

    failed_queries: set[str] = set()
    results: list[SearchResult] = []
    for query, outcome in outcomes:
        if isinstance(outcome, SearchProviderError):
            failed_queries.add(query)
            errors.append(f"search failed for one subquestion ({outcome})")
            continue
        results.extend(outcome)

    _new_ids, known = await store_search_results(job_id, results, deps, max_sources)

    async with deps.sessions() as session:
        for description in subquestions:
            await session.execute(
                update(ResearchTask)
                .where(
                    ResearchTask.research_job_id == job_id,
                    ResearchTask.task_description == description,
                )
                .values(
                    status="failed" if description in failed_queries else "completed",
                    attempts=ResearchTask.attempts + 1,
                )
            )

        job = await session.get(ResearchJob, job_id)
        if job is not None:
            metadata = dict(job.progress_metadata or {})
            metadata.update(
                {
                    "subquestions": len(subquestions),
                    "searches_run": len(subquestions) - len(failed_queries),
                    "sources_found": len(known),
                }
            )
            job.progress_metadata = metadata
            job.current_stage = "parallel_search"

        await session.commit()

    all_ids = await _source_ids_for_job(job_id, deps)
    return {"source_ids": all_ids, "errors": errors}


async def store_search_results(
    job_id: UUID, results: list[SearchResult], deps: PipelineDeps, limit: int
) -> tuple[list[UUID], set[str]]:
    """Insert the sources this job does not have yet, keyed on the canonical url.

    Shared by the first search and by the coverage round: a second round must add pages, never
    re-insert the ones already fetched.
    """
    seen: dict[str, SearchResult] = {}
    for result in results:
        try:
            canonical = canonicalize_url(result.url)
        except ValueError:
            continue
        seen.setdefault(canonical, result)

    new_ids: list[UUID] = []
    async with deps.sessions() as session:
        existing = await session.execute(
            select(Source.canonical_url).where(Source.research_job_id == job_id)
        )
        known = set(existing.scalars().all())

        for canonical, result in list(seen.items())[: max(0, limit)]:
            if canonical in known:
                continue
            source = Source(
                research_job_id=job_id,
                url=result.url,
                canonical_url=canonical,
                title=result.title or None,
                domain=domain_of(canonical),
                publication_date=result.published_date,
                retrieved_at=datetime.now(UTC),
                content_hash=_content_hash(result.snippet),
                extraction_status="pending",
                source_metadata={"snippet": result.snippet[: deps.settings.snippet_chars]},
            )
            session.add(source)
            new_ids.append(source.id)
            known.add(canonical)

        await session.commit()

    return new_ids, known


async def _source_ids_for_job(job_id: UUID, deps: PipelineDeps) -> list[UUID]:
    async with deps.sessions() as session:
        rows = await session.execute(
            select(Source.id)
            .where(Source.research_job_id == job_id)
            .order_by(Source.retrieved_at, Source.id)
        )
        return list(rows.scalars().all())
