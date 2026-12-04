"""Research job endpoints.

Creation is fast and asynchronous: validate, insert the job as `queued`, enqueue the id, return 202.
The request never runs research and never returns a report.

Tenant scope: every read filters by the principal's `workspace_id`, so a guessed UUID returns 404
rather than someone else's report.
"""

from __future__ import annotations

import asyncio
import time
from collections.abc import AsyncIterator
from datetime import UTC, date, datetime
from typing import Annotated, Literal
from uuid import UUID

from app.core.config import get_settings
from app.core.principal import Principal, get_principal
from app.core.security import create_stream_token
from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select, text

from db.models import (
    JobEvent,
    Project,
    Report,
    ReportCitation,
    ResearchJob,
    ResearchTask,
    Source,
)
from db.session import Database
from packages.research_engine.events import format_sse, record_event
from packages.shared.constants import DEFAULT_MAX_ITERATIONS, DEFAULT_MAX_SOURCES
from packages.shared.queue import enqueue_research

router = APIRouter()


class ResearchConfiguration(BaseModel):
    model_config = ConfigDict(extra="forbid")

    depth: Literal["quick", "standard", "deep"] = "standard"
    report_format: Literal["markdown", "pdf"] = "markdown"
    language: str = Field(default="en", max_length=20)
    audience: Literal["academic", "business", "general"] = "general"
    domains_include: list[str] = Field(default_factory=list, max_length=20)
    domains_exclude: list[str] = Field(default_factory=list, max_length=20)
    max_sources: int = Field(default=DEFAULT_MAX_SOURCES, ge=1, le=50)
    max_iterations: int = Field(default=DEFAULT_MAX_ITERATIONS, ge=1, le=5)


class ResearchCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    question: str = Field(min_length=3, max_length=2000)
    context: str | None = Field(default=None, max_length=4000)
    project_id: UUID | None = None
    configuration: ResearchConfiguration = Field(default_factory=ResearchConfiguration)


class ResearchCreated(BaseModel):
    id: UUID
    status: str
    created_at: datetime


class ResearchStatus(BaseModel):
    id: UUID
    question: str
    status: str
    current_stage: str | None
    progress: dict[str, object]
    error_summary: str | None
    created_at: datetime
    completed_at: datetime | None


class Citation(BaseModel):
    citation_key: str
    source_url: str
    source_title: str | None
    domain: str


class ResearchReport(BaseModel):
    id: UUID
    research_id: UUID
    title: str
    content: str
    format: str
    version: int
    validation_status: str
    citations: list[Citation]


class ResearchListItem(BaseModel):
    id: UUID
    question: str
    status: str
    project_id: UUID | None
    current_stage: str | None
    created_at: datetime
    completed_at: datetime | None


class ResearchList(BaseModel):
    items: list[ResearchListItem]
    next_cursor: datetime | None


class SourceItem(BaseModel):
    id: UUID
    url: str
    title: str | None
    domain: str
    publication_date: date | None
    extraction_status: str
    retrieved_at: datetime


class TaskItem(BaseModel):
    id: UUID
    task_type: str
    task_description: str
    status: str
    attempts: int
    error_summary: str | None


def _database(request: Request) -> Database:
    return request.app.state.db


async def _owned_job(session, research_id: UUID, principal: Principal) -> ResearchJob:
    """404, never 403: a guessed id must not confirm that a job exists elsewhere."""
    job = await session.get(ResearchJob, research_id)
    if job is None or job.workspace_id != principal.workspace_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="research not found")
    return job


@router.post("", status_code=status.HTTP_202_ACCEPTED, response_model=ResearchCreated)
async def create_research(
    payload: ResearchCreate,
    request: Request,
    principal: Annotated[Principal, Depends(get_principal)],
) -> ResearchCreated:
    database = _database(request)

    async with database.session() as session:
        if payload.project_id is not None:
            project = await session.get(Project, payload.project_id)
            if project is None or project.workspace_id != principal.workspace_id:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND, detail="project not found"
                )

        configuration = payload.configuration.model_dump()
        configuration["context"] = payload.context

        job = ResearchJob(
            workspace_id=principal.workspace_id,
            project_id=payload.project_id,
            created_by=principal.user_id,
            question=payload.question.strip(),
            configuration=configuration,
            status="queued",
        )
        session.add(job)
        await session.commit()
        job_id, created_at = job.id, job.created_at
        # The client can already be listening when this returns, so the first event is durable.
        await record_event(session, job_id, "job.created", {"status": "queued"})
        await session.commit()

    queue = request.app.state.queue
    try:
        await enqueue_research(queue, str(job_id))
    except Exception as exc:  # noqa: BLE001 - queue is a dependency like any other
        # The row stays `queued`: reconciliation can pick it up once Redis is healthy again.
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"queue unavailable, job {job_id} was stored but not enqueued",
        ) from exc

    return ResearchCreated(id=job_id, status="queued", created_at=created_at)


@router.get("", response_model=ResearchList)
async def list_research(
    request: Request,
    principal: Annotated[Principal, Depends(get_principal)],
    job_status: Annotated[str | None, Query(alias="status")] = None,
    project_id: UUID | None = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
    cursor: datetime | None = None,
) -> ResearchList:
    """Newest first, keyset paging: `next_cursor` is the last row's `created_at`.

    `cursor` means "older than this", so pages stay stable while new jobs arrive at the top.
    """
    query = select(ResearchJob).where(ResearchJob.workspace_id == principal.workspace_id)
    if job_status is not None:
        query = query.where(ResearchJob.status == job_status)
    if project_id is not None:
        query = query.where(ResearchJob.project_id == project_id)
    if cursor is not None:
        query = query.where(ResearchJob.created_at < cursor)
    query = query.order_by(ResearchJob.created_at.desc()).limit(limit + 1)

    async with _database(request).session() as session:
        rows = list((await session.scalars(query)).all())

    more = len(rows) > limit
    rows = rows[:limit]
    return ResearchList(
        items=[
            ResearchListItem(
                id=row.id,
                question=row.question,
                status=row.status,
                project_id=row.project_id,
                current_stage=row.current_stage,
                created_at=row.created_at,
                completed_at=row.completed_at,
            )
            for row in rows
        ],
        next_cursor=rows[-1].created_at if more else None,
    )


@router.get("/{research_id}", response_model=ResearchStatus)
async def get_research(
    research_id: UUID,
    request: Request,
    principal: Annotated[Principal, Depends(get_principal)],
) -> ResearchStatus:
    async with _database(request).session() as session:
        job = await session.get(ResearchJob, research_id)
        if job is None or job.workspace_id != principal.workspace_id:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="research not found")
        return ResearchStatus(
            id=job.id,
            question=job.question,
            status=job.status,
            current_stage=job.current_stage,
            progress=dict(job.progress_metadata or {}),
            error_summary=job.error_summary,
            created_at=job.created_at,
            completed_at=job.completed_at,
        )


RESUMABLE_STATUSES = ("failed", "cancelled")

# Rows left behind by a dead or cancelled run. Citations go with their report (cascade), and sources
# go last because evidence points at them.
_ARTIFACT_DELETES = (
    "DELETE FROM reports WHERE research_job_id = :job_id",
    "DELETE FROM evidence WHERE research_job_id = :job_id",
    "DELETE FROM sources WHERE research_job_id = :job_id",
    "DELETE FROM research_tasks WHERE research_job_id = :job_id",
)


@router.post(
    "/{research_id}/cancel",
    status_code=status.HTTP_202_ACCEPTED,
    response_model=ResearchStatus,
)
async def cancel_research(
    research_id: UUID,
    request: Request,
    principal: Annotated[Principal, Depends(get_principal)],
) -> ResearchStatus:
    """Flip the row now; the worker stops after its current node, before any report is saved.

    Already-finished work is a conflict, not a cancel: a completed report is real and is never
    thrown away by a late click.
    """
    async with _database(request).session() as session:
        job = await _owned_job(session, research_id, principal)
        if job.status in TERMINAL_STATUSES:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT, detail=f"job already {job.status}"
            )
        job.status = "cancelled"
        job.current_stage = "cancelled"
        job.completed_at = datetime.now(UTC)
        await record_event(session, research_id, "job.cancelled", {"status": "cancelled"})
        await session.commit()

        return ResearchStatus(
            id=job.id,
            question=job.question,
            status=job.status,
            current_stage=job.current_stage,
            progress=dict(job.progress_metadata or {}),
            error_summary=job.error_summary,
            created_at=job.created_at,
            completed_at=job.completed_at,
        )


@router.post(
    "/{research_id}/resume",
    status_code=status.HTTP_202_ACCEPTED,
    response_model=ResearchCreated,
)
async def resume_research(
    research_id: UUID,
    request: Request,
    principal: Annotated[Principal, Depends(get_principal)],
) -> ResearchCreated:
    """Run a failed or cancelled job again from the plan stage.

    Leftover rows are deleted first: a second run would collide with `canonical_url_per_job`, and
    stale evidence under a fresh report is worse than none.
    """
    async with _database(request).session() as session:
        job = await _owned_job(session, research_id, principal)
        if job.status not in RESUMABLE_STATUSES:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"job is {job.status}; only failed or cancelled jobs can resume",
            )
        for statement in _ARTIFACT_DELETES:
            await session.execute(text(statement), {"job_id": research_id})
        job.status = "queued"
        job.current_stage = None
        job.error_summary = None
        job.started_at = None
        job.completed_at = None
        job.progress_metadata = {}
        await record_event(session, research_id, "job.resumed", {"status": "queued"})
        await session.commit()
        created_at = job.created_at

    try:
        await enqueue_research(request.app.state.queue, str(research_id))
    except Exception as exc:  # noqa: BLE001 - queue is a dependency like any other
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"job {research_id} is queued in the database but not enqueued",
        ) from exc
    return ResearchCreated(id=research_id, status="queued", created_at=created_at)


@router.get("/{research_id}/report", response_model=ResearchReport)
async def get_report(
    research_id: UUID,
    request: Request,
    principal: Annotated[Principal, Depends(get_principal)],
) -> ResearchReport:
    async with _database(request).session() as session:
        job = await session.get(ResearchJob, research_id)
        if job is None or job.workspace_id != principal.workspace_id:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="research not found")

        report = await session.scalar(
            select(Report)
            .where(Report.research_job_id == research_id)
            .order_by(Report.version.desc())
            .limit(1)
        )
        if report is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"no report yet (job status: {job.status})",
            )

        rows = await session.execute(
            select(ReportCitation.citation_key, Source.url, Source.title, Source.domain)
            .join(Source, Source.id == ReportCitation.source_id)
            .where(ReportCitation.report_id == report.id)
            .order_by(ReportCitation.citation_key)
        )
        citations = [
            Citation(
                citation_key=key,
                source_url=url,
                source_title=title,
                domain=domain,
            )
            for key, url, title, domain in rows.all()
        ]

        return ResearchReport(
            id=report.id,
            research_id=research_id,
            title=report.title,
            content=report.content,
            format=report.format,
            version=report.version,
            validation_status=report.validation_status,
            citations=citations,
        )


@router.get("/{research_id}/sources", response_model=list[SourceItem])
async def list_sources(
    research_id: UUID,
    request: Request,
    principal: Annotated[Principal, Depends(get_principal)],
) -> list[SourceItem]:
    """The URLs the report was built on, so every `[n]` has something to resolve to."""
    async with _database(request).session() as session:
        await _owned_job(session, research_id, principal)
        rows = await session.scalars(
            select(Source)
            .where(Source.research_job_id == research_id)
            .order_by(Source.retrieved_at)
        )
        return [
            SourceItem(
                id=row.id,
                url=row.url,
                title=row.title,
                domain=row.domain,
                publication_date=row.publication_date,
                extraction_status=row.extraction_status,
                retrieved_at=row.retrieved_at,
            )
            for row in rows.all()
        ]


@router.get("/{research_id}/tasks", response_model=list[TaskItem])
async def list_tasks(
    research_id: UUID,
    request: Request,
    principal: Annotated[Principal, Depends(get_principal)],
) -> list[TaskItem]:
    """The planner's subquestions, so the UI can show which ones are still working."""
    async with _database(request).session() as session:
        await _owned_job(session, research_id, principal)
        rows = await session.scalars(
            select(ResearchTask)
            .where(ResearchTask.research_job_id == research_id)
            .order_by(ResearchTask.created_at)
        )
        return [
            TaskItem(
                id=row.id,
                task_type=row.task_type,
                task_description=row.task_description,
                status=row.status,
                attempts=row.attempts,
                error_summary=row.error_summary,
            )
            for row in rows.all()
        ]


POLL_SECONDS = 1.0
HEARTBEAT_SECONDS = 15.0
TERMINAL_STATUSES = {"completed", "failed", "cancelled"}


class StreamToken(BaseModel):
    token: str
    expires_in: int


@router.post("/{research_id}/stream-token", response_model=StreamToken)
async def create_job_stream_token(
    research_id: UUID,
    request: Request,
    principal: Annotated[Principal, Depends(get_principal)],
) -> StreamToken:
    """Short-lived token for the EventSource URL: the browser cannot send auth headers."""
    async with _database(request).session() as session:
        await _owned_job(session, research_id, principal)
    settings = get_settings()
    return StreamToken(
        token=create_stream_token(principal.user_id, settings.jwt_secret), expires_in=60
    )


@router.get("/{research_id}/events")
async def stream_research_events(
    research_id: UUID,
    request: Request,
    principal: Annotated[Principal, Depends(get_principal)],
    after: int = 0,
) -> StreamingResponse:
    """Live progress as Server-Sent Events.

    Durable events are replayed from `after` (or the standard `Last-Event-ID` header), then new ones
    follow as the worker writes them. Closing the tab only ends this read; the job keeps running.
    """
    header = request.headers.get("last-event-id", "")
    if header.isdigit():
        after = int(header)

    async with _database(request).session() as session:
        job = await session.get(ResearchJob, research_id)
        if job is None or job.workspace_id != principal.workspace_id:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="research not found")

    return StreamingResponse(
        _event_stream(request, research_id, principal.workspace_id, after),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


async def _event_stream(
    request: Request, research_id: UUID, workspace_id: UUID, after: int
) -> AsyncIterator[str]:
    database = _database(request)
    heartbeat_at = time.monotonic() + HEARTBEAT_SECONDS
    while True:
        async with database.session() as session:
            job = await session.get(ResearchJob, research_id)
            if job is None or job.workspace_id != workspace_id:
                return
            status = job.status
            rows = await session.scalars(
                select(JobEvent)
                .where(JobEvent.research_job_id == research_id, JobEvent.sequence_number > after)
                .order_by(JobEvent.sequence_number)
                .limit(100)
            )
            batch = [(row.sequence_number, row.event_type, row.payload) for row in rows.all()]

        for sequence, event_type, payload in batch:
            after = sequence
            yield format_sse(sequence, event_type, payload)
        if batch:
            continue
        if status in TERMINAL_STATUSES:
            yield format_sse(after, "stream.end", {"status": status})
            return
        if time.monotonic() >= heartbeat_at:
            heartbeat_at = time.monotonic() + HEARTBEAT_SECONDS
            yield ": ping\n\n"
        await asyncio.sleep(POLL_SECONDS)
        if await request.is_disconnected():
            return
