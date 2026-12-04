"""Durable job events, one per finished stage, plus their SSE wire format.

The payload repeats the numbers `GET /research/{id}` already returns, so the stream and the status
endpoint can never disagree. `record_event` takes a transaction-level advisory lock on the job
before numbering: the API and the worker can write at the same moment, and a duplicate sequence
number would break replay for a reconnecting client.
"""

from __future__ import annotations

import json
from typing import Any
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from db.models import JobEvent, ResearchJob
from packages.research_engine.deps import PipelineDeps

STAGE_EVENTS: dict[str, tuple[str, str]] = {
    "plan_research": ("plan.created", "Research questions planned"),
    "parallel_search": ("search.completed", "Web search results collected"),
    "fetch_and_extract": ("source.discovered", "Source pages fetched and extracted"),
    "extract_evidence": ("evidence.extracted", "Quotes extracted as evidence"),
    "evaluate_coverage": ("coverage.evaluated", "Coverage of the subquestions assessed"),
    "targeted_search": ("search.targeted", "Extra search for the thin subquestions"),
    "verify_claims": ("verification.completed", "Evidence checked against its source page"),
    "cross_check_evidence": ("crosscheck.completed", "Duplicates and conflicts checked"),
    "synthesize_report": ("report.generating", "Report drafted from the evidence"),
    "validate_final_report": ("report.validated", "Draft checked before saving"),
    "persist_report": ("report.persisted", "Report saved"),
}


async def record_event(
    session: AsyncSession,
    job_id: UUID,
    event_type: str,
    payload: dict[str, Any] | None = None,
) -> JobEvent:
    await session.execute(select(func.pg_advisory_xact_lock(func.hashtext(str(job_id)))))
    last = await session.scalar(
        select(func.max(JobEvent.sequence_number)).where(JobEvent.research_job_id == job_id)
    )
    event = JobEvent(
        research_job_id=job_id,
        sequence_number=(last or 0) + 1,
        event_type=event_type,
        payload=payload or {},
    )
    session.add(event)
    # Sessions run with autoflush off, so the next call in the same transaction must see this row.
    await session.flush()
    return event


async def record_stage(job_id: UUID, node: str, deps: PipelineDeps) -> None:
    """One event after a node commits, carrying the progress that node just wrote."""
    event_type, message = STAGE_EVENTS.get(node, (f"{node}.completed", node.replace("_", " ")))
    async with deps.sessions() as session:
        job = await session.get(ResearchJob, job_id)
        if job is None:
            return
        await record_event(
            session,
            job_id,
            event_type,
            {"stage": node, "message": message, "progress": dict(job.progress_metadata or {})},
        )
        await session.commit()


def format_sse(event_id: int, event_type: str, payload: dict[str, Any]) -> str:
    """One SSE frame. `id:` is the job's sequence number, so `Last-Event-ID` works as-is."""
    data = json.dumps(payload, separators=(",", ":"), default=str)
    return f"id: {event_id}\nevent: {event_type}\ndata: {data}\n\n"
