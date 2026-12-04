"""Report reads and export.

A report is never fetched by id alone: the join to `research_jobs` carries the workspace check, so a
guessed report id from another tenant is indistinguishable from a missing one. Export streams the
stored Markdown; `pdf` says 501 instead of handing back a broken file.
"""

from __future__ import annotations

import re
from datetime import date, datetime
from typing import Annotated, Literal
from uuid import UUID

from app.core.principal import Principal, get_principal
from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from pydantic import BaseModel, ConfigDict
from sqlalchemy import select

from db.models import Report, ReportCitation, ResearchJob, Source
from db.session import Database

router = APIRouter()


class ReportDetail(BaseModel):
    id: UUID
    research_job_id: UUID
    title: str
    content: str
    format: str
    version: int
    validation_status: str
    created_at: datetime
    updated_at: datetime


class CitationItem(BaseModel):
    citation_key: str
    source_id: UUID
    url: str
    title: str | None
    domain: str
    publication_date: date | None
    evidence_id: UUID | None
    report_location: str | None


class ExportRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    format: Literal["markdown", "pdf"] = "markdown"


async def _owned_report(session, report_id: UUID, principal: Principal) -> Report:
    row = (
        await session.execute(
            select(Report)
            .join(ResearchJob, ResearchJob.id == Report.research_job_id)
            .where(Report.id == report_id, ResearchJob.workspace_id == principal.workspace_id)
        )
    ).scalar_one_or_none()
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="report not found")
    return row


@router.get("/{report_id}", response_model=ReportDetail)
async def get_report(
    report_id: UUID,
    request: Request,
    principal: Annotated[Principal, Depends(get_principal)],
) -> ReportDetail:
    database: Database = request.app.state.db
    async with database.session() as session:
        report = await _owned_report(session, report_id, principal)
        return ReportDetail(
            id=report.id,
            research_job_id=report.research_job_id,
            title=report.title,
            content=report.content,
            format=report.format,
            version=report.version,
            validation_status=report.validation_status,
            created_at=report.created_at,
            updated_at=report.updated_at,
        )


@router.get("/{report_id}/citations", response_model=list[CitationItem])
async def get_citations(
    report_id: UUID,
    request: Request,
    principal: Annotated[Principal, Depends(get_principal)],
) -> list[CitationItem]:
    database: Database = request.app.state.db
    async with database.session() as session:
        await _owned_report(session, report_id, principal)
        rows = (
            await session.execute(
                select(ReportCitation, Source)
                .join(Source, Source.id == ReportCitation.source_id)
                .where(ReportCitation.report_id == report_id)
                .order_by(ReportCitation.citation_key)
            )
        ).all()

    return [
        CitationItem(
            citation_key=citation.citation_key,
            source_id=source.id,
            url=source.url,
            title=source.title,
            domain=source.domain,
            publication_date=source.publication_date,
            evidence_id=citation.evidence_id,
            report_location=citation.report_location,
        )
        for citation, source in rows
    ]


@router.post("/{report_id}/export")
async def export_report(
    report_id: UUID,
    payload: ExportRequest,
    request: Request,
    principal: Annotated[Principal, Depends(get_principal)],
) -> Response:
    if payload.format == "pdf":
        raise HTTPException(
            status_code=status.HTTP_501_NOT_IMPLEMENTED, detail="pdf export is not implemented"
        )

    database: Database = request.app.state.db
    async with database.session() as session:
        report = await _owned_report(session, report_id, principal)
        title, content = report.title, report.content

    filename = re.sub(r"[^a-z0-9]+", "-", title.lower()).strip("-")[:80] or "report"
    return Response(
        content=content,
        media_type="text/markdown; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}.md"'},
    )
