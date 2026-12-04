"""fetch_and_extract.

inputs:      research_id, source_ids, configuration
outputs:     errors (one summary line when pages failed)
side effects: `sources.extraction_status` / `storage_reference` / title / author /
              publication_date, page text written to the page store, `research_jobs.current_stage`
              and `progress_metadata`
timeout:     per-page timeout in the fetcher; pages are fetched `fetch_concurrency` at a time
retries:     none — a dead link is recorded, not retried inside the node
idempotent:  yes — only rows still `pending` are fetched, so a re-run skips finished pages
failure:     per page: recorded as `failed` / `blocked` / `paywalled`; the job never aborts because
             one site refused a bot

A failed extraction is a data gap, not a crash. The report says so in its limitations section, which
is the only honest way to ship a partial answer.
"""

from __future__ import annotations

import asyncio
import hashlib
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any
from uuid import UUID

from sqlalchemy import select

from db.models import ResearchJob, Source
from packages.research_engine.deps import PipelineDeps
from packages.research_engine.state import ResearchState
from packages.research_tools.interfaces.fetch import FetchedPage, FetchError


@dataclass(slots=True)
class _Outcome:
    source_id: UUID
    page: FetchedPage | None = None
    reason: str = "failed"
    error: str | None = None
    reference: str | None = None


async def fetch_and_extract(state: ResearchState, deps: PipelineDeps) -> dict[str, Any]:
    job_id: UUID = state["research_id"]
    errors: list[str] = list(state.get("errors", []))
    configuration = state.get("configuration") or {}
    settings = deps.settings

    if not settings.fetch_enabled or configuration.get("fetch_pages") is False:
        errors.append("page fetching is disabled for this job; claims rest on search snippets")
        return {"errors": errors}

    requested = int(configuration.get("max_pages") or settings.fetch_max_pages)
    limit = max(1, min(requested, settings.fetch_max_pages))

    async with deps.sessions() as session:
        pending = list(
            (
                await session.execute(
                    select(Source)
                    .where(
                        Source.research_job_id == job_id,
                        Source.extraction_status == "pending",
                    )
                    .order_by(Source.retrieved_at, Source.id)
                    .limit(limit)
                )
            )
            .scalars()
            .all()
        )
        total_sources = len(
            (
                await session.execute(select(Source.id).where(Source.research_job_id == job_id))
            )
            .scalars()
            .all()
        )

    if not pending:
        return {"errors": errors}

    semaphore = asyncio.Semaphore(max(1, settings.fetch_concurrency))

    async def fetch_one(source: Source) -> _Outcome:
        outcome = _Outcome(source_id=source.id)
        async with semaphore:
            try:
                outcome.page = await deps.fetcher.fetch(source.canonical_url or source.url)
            except FetchError as exc:
                outcome.reason = exc.reason
                outcome.error = str(exc)[:200]
            except Exception as exc:  # noqa: BLE001 - one bad page must not kill the job
                outcome.reason = "failed"
                outcome.error = f"unexpected fetch error ({type(exc).__name__})"
        return outcome

    outcomes = await asyncio.gather(*(fetch_one(source) for source in pending))

    # Write the extracted text before touching the row: a stored reference must never dangle.
    for outcome in outcomes:
        if outcome.page is None:
            continue
        try:
            outcome.reference = await deps.pages.write(
                job_id=job_id, source_id=outcome.source_id, text=outcome.page.text
            )
        except OSError as exc:
            outcome.page = None
            outcome.reason = "failed"
            outcome.error = f"could not store page text ({type(exc).__name__})"

    fetched = 0
    async with deps.sessions() as session:
        for outcome in outcomes:
            source = await session.get(Source, outcome.source_id)
            if source is None:
                continue
            metadata = dict(source.source_metadata or {})
            if outcome.page is not None:
                fetched += 1
                source.extraction_status = "success"
                source.storage_reference = outcome.reference
                source.title = outcome.page.title or source.title
                source.author = outcome.page.author or source.author
                source.publication_date = outcome.page.published_date or source.publication_date
                source.content_hash = hashlib.sha256(
                    outcome.page.text.encode("utf-8")
                ).hexdigest()
                metadata.update(
                    {
                        "final_url": outcome.page.url,
                        "content_type": outcome.page.content_type,
                        "text_chars": len(outcome.page.text),
                        "extracted_at": datetime.now(UTC).isoformat(),
                    }
                )
                metadata.pop("fetch_error", None)
            else:
                source.extraction_status = outcome.reason
                metadata["fetch_error"] = outcome.error or "page could not be extracted"
            source.source_metadata = metadata

        failed = len(outcomes) - fetched
        if failed:
            errors.append(
                f"{failed} of {len(outcomes)} pages could not be extracted; "
                "those claims rest on search snippets only"
            )

        job = await session.get(ResearchJob, job_id)
        if job is not None:
            progress = dict(job.progress_metadata or {})
            progress.update(
                {
                    "pages_attempted": len(outcomes),
                    "pages_fetched": fetched,
                    "pages_failed": failed,
                    "sources_total": total_sources,
                }
            )
            job.progress_metadata = progress
            job.current_stage = "fetch_and_extract"
        await session.commit()

    return {"errors": errors}
