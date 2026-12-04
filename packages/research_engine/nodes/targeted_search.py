"""targeted_search.

inputs:      research_id, coverage_gaps, coverage_round, configuration
outputs:     coverage_round, errors
side effects: inserts `sources` for the gap queries (status 'pending'), updates
              `research_jobs.current_stage` / `progress_metadata`
timeout:     provider timeout per query; at most `coverage_queries_per_round` queries
retries:     a failed gap query is recorded and skipped
idempotent:  yes — existing urls are skipped, so a repeated round adds nothing twice
failure:     no new source is not an error here; `evaluate_coverage` already knows the job is thin

The second round exists to fill a hole, not to browse: only the queries the coverage check asked
for run, and the round counter it returns is what stops the graph from going round again.
"""

from __future__ import annotations

from typing import Any
from uuid import UUID

from sqlalchemy import func, select

from db.models import ResearchJob, Source
from packages.research_engine.deps import PipelineDeps
from packages.research_engine.nodes.search import store_search_results
from packages.research_engine.state import ResearchState
from packages.research_tools.interfaces.search import SearchProviderError, SearchResult


async def targeted_search(state: ResearchState, deps: PipelineDeps) -> dict[str, Any]:
    job_id: UUID = state["research_id"]
    errors: list[str] = list(state.get("errors", []))
    gaps = [gap for gap in state.get("coverage_gaps") or [] if gap.strip()]
    round_no = int(state.get("coverage_round") or 0) + 1
    if not gaps:
        return {"coverage_round": round_no, "errors": errors}

    configuration = state.get("configuration") or {}
    include = [d for d in configuration.get("domains_include") or [] if isinstance(d, str)]
    exclude = [d for d in configuration.get("domains_exclude") or [] if isinstance(d, str)]

    results: list[SearchResult] = []
    for query in gaps:
        try:
            results.extend(
                await deps.search.search(
                    query,
                    max_results=deps.settings.results_per_query,
                    include_domains=include,
                    exclude_domains=exclude,
                )
            )
        except SearchProviderError as exc:
            errors.append(f"coverage search failed for one query ({exc})")
        except Exception as exc:  # noqa: BLE001 - one bad query must not kill the job
            errors.append(f"coverage search failed for one query ({type(exc).__name__})")

    async with deps.sessions() as session:
        sources_total = (
            await session.execute(
                select(func.count()).select_from(Source).where(Source.research_job_id == job_id)
            )
        ).scalar_one()

    room = max(0, deps.settings.max_sources_per_job - int(sources_total))
    new_ids, known = await store_search_results(job_id, results, deps, room)

    async with deps.sessions() as session:
        job = await session.get(ResearchJob, job_id)
        if job is not None:
            progress = dict(job.progress_metadata or {})
            progress.update(
                {
                    "coverage_round": round_no,
                    "coverage_queries": gaps,
                    "sources_found": len(known),
                }
            )
            job.progress_metadata = progress
            job.current_stage = "targeted_search"
        await session.commit()

    if not new_ids:
        errors.append("the coverage search returned no page this job did not already have")
    return {"coverage_round": round_no, "errors": errors}
