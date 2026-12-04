"""persist_report.

inputs:      report_title, report_markdown, citation_keys, validation_status, research_id
outputs:     final_report_id
side effects: inserts `reports` + `report_citations`, sets `research_jobs.status='completed'`,
              `completed_at`, `current_stage`
timeout:     one transaction
retries:     safe: the version number turns a duplicate insert into a new version
idempotent:  yes — `(research_job_id, version)` is unique and each run appends version n+1
failure:    raises; the worker writes `status='failed'` with a sanitized `error_summary`, so the
             job never stays `running`

Report and terminal status are written in one transaction: a report never exists under a job that is
still running.
"""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

from sqlalchemy import func, select

from db.models import Evidence, Report, ReportCitation, ResearchJob, Source
from packages.research_engine.deps import PipelineDeps
from packages.research_engine.state import ResearchState


async def persist_report(state: ResearchState, deps: PipelineDeps) -> dict[str, Any]:
    job_id = state["research_id"]
    citation_keys: list[str] = list(state.get("citation_keys") or [])

    async with deps.sessions() as session:
        rows = list(
            (
                await session.execute(
                    select(Source)
                    .where(Source.research_job_id == job_id)
                    .order_by(Source.retrieved_at, Source.id)
                )
            )
            .scalars()
            .all()
        )
        # Citation [n] means the nth source in the same order the model was shown.
        by_key = {str(index): row.id for index, row in enumerate(rows, start=1)}

        # A citation points at the evidence that backs it when stage 6 produced any; otherwise the
        # column stays NULL and the report's limitations section says the claim rests on a snippet.
        evidence_by_source: dict[Any, Any] = {}
        evidence_rows = await session.execute(
            select(Evidence.source_id, Evidence.id)
            .where(Evidence.research_job_id == job_id)
            .order_by(Evidence.created_at)
        )
        for row_source_id, row_evidence_id in evidence_rows.all():
            evidence_by_source.setdefault(row_source_id, row_evidence_id)

        next_version = (
            await session.execute(
                select(func.coalesce(func.max(Report.version), 0)).where(
                    Report.research_job_id == job_id
                )
            )
        ).scalar_one() + 1

        report = Report(
            research_job_id=job_id,
            title=state.get("report_title") or state["question"][:200],
            content=state.get("report_markdown") or "",
            format="markdown",
            version=next_version,
            validation_status=state.get("validation_status") or "pending",
        )
        session.add(report)
        await session.flush()

        evidence_backed = 0
        for key in citation_keys:
            source_id = by_key.get(key)
            if source_id is None:
                continue
            evidence_id = evidence_by_source.get(source_id)
            if evidence_id is not None:
                evidence_backed += 1
            session.add(
                ReportCitation(
                    report_id=report.id,
                    source_id=source_id,
                    evidence_id=evidence_id,
                    citation_key=key,
                    report_location="body",
                )
            )

        job = await session.get(ResearchJob, job_id)
        if job is not None:
            job.status = "completed"
            job.current_stage = "persist_report"
            job.completed_at = datetime.now(UTC)
            job.error_summary = None
            progress = dict(job.progress_metadata or {})
            progress["citations_evidence_backed"] = evidence_backed
            job.progress_metadata = progress

        await session.commit()
        report_id = report.id

    return {"final_report_id": report_id}
