"""The only long-running task: run one research job to a persisted report.

The task owns the job lifecycle (running → completed/failed); the graph only knows about research.
That split matters because a crash anywhere must still leave the row in a terminal state, and a
pipeline that thinks about its own bookkeeping is a pipeline that will eventually forget.
"""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any
from uuid import UUID

from app.queue import build_deps

from db.models import ResearchJob
from packages.research_engine.events import record_event
from packages.research_engine.graph import run_pipeline
from packages.research_tools.interfaces.llm import LLMProviderError
from packages.research_tools.interfaces.search import SearchProviderError
from packages.shared.exceptions import JobCancelledError
from packages.shared.metering import meter_job

SAFE_ERROR_TYPES = (SearchProviderError, LLMProviderError, RuntimeError, ValueError)


def _sanitize(exc: BaseException) -> str:
    """Type plus our own message only. Driver internals and keys never reach the database."""
    if isinstance(exc, SAFE_ERROR_TYPES):
        return f"{type(exc).__name__}: {str(exc)[:200]}"
    return type(exc).__name__


async def run_research(ctx: dict[str, Any], job_id: str) -> dict[str, str]:
    deps = build_deps(ctx)
    research_id = UUID(job_id)

    async with deps.sessions() as session:
        job = await session.get(ResearchJob, research_id)
        if job is None:
            return {"status": "not_found"}
        if job.status in ("completed", "cancelled"):
            return {"status": f"already_{job.status}"}

        job.status = "running"
        job.started_at = job.started_at or datetime.now(UTC)
        job.current_stage = "validate_request"
        job.error_summary = None
        question = job.question
        workspace_id = job.workspace_id
        configuration = dict(job.configuration or {})
        await record_event(session, research_id, "job.started", {"status": "running"})
        await session.commit()

    try:
        # The scope is what lets a shared provider bill the right workspace and job.
        with meter_job(workspace_id, research_id):
            state = await run_pipeline(
                research_id=research_id,
                workspace_id=workspace_id,
                question=question,
                context=configuration.get("context"),
                configuration=configuration,
                deps=deps,
            )
    except JobCancelledError:
        # The cancel endpoint already wrote the row and the `job.cancelled` event.
        return {"status": "cancelled"}
    except Exception as exc:  # noqa: BLE001 - a failed job must be recorded, not retried blindly
        summary = _sanitize(exc)
        async with deps.sessions() as session:
            job = await session.get(ResearchJob, research_id)
            if job is not None:
                job.status = "failed"
                job.current_stage = "failed"
                job.error_summary = summary
                job.completed_at = datetime.now(UTC)
                await record_event(session, research_id, "job.failed", {"status": "failed",
                                                                        "error": summary})
                await session.commit()
        return {"status": "failed", "error": summary}

    report_id = state.get("final_report_id")
    async with deps.sessions() as session:
        await record_event(
            session,
            research_id,
            "job.completed",
            {"status": "completed", "report_id": str(report_id) if report_id else None},
        )
        await session.commit()
    return {
        "status": "completed",
        "report_id": str(report_id) if report_id else "",
    }
