"""How many `[n]` markers in a report actually point at a stored citation.

A marker without a `report_citations` row is a citation you cannot click through, so this
number is the honest answer to "can a reader audit this report". Run: `make eval-citations`.
"""

from __future__ import annotations

import asyncio
import re
import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from db.models.research_pipeline import Report, ReportCitation
from db.session import Database
from evals._common import Metric, build_parser, finish, load_jobs

MARKER = re.compile(r"\[(\d{1,3})\]")


async def _score_report(session: AsyncSession, report: Report) -> tuple[int, int, list[str]]:
    """Return (markers, resolved markers, unresolved keys) for one report."""
    markers = MARKER.findall(report.content or "")
    keys = set(
        (
            await session.execute(
                select(ReportCitation.citation_key).where(
                    ReportCitation.report_id == report.id
                )
            )
        ).scalars()
    )
    resolved = [marker for marker in markers if marker in keys]
    unresolved = sorted({marker for marker in markers if marker not in keys})
    return len(markers), len(resolved), unresolved


async def measure(
    database_url: str,
    *,
    job_id: uuid.UUID | None = None,
    limit: int = 20,
    threshold: float = 0.95,
) -> list[Metric]:
    database = Database(database_url)
    reports = 0
    markers_total = 0
    resolved_total = 0
    try:
        async with database.session() as session:
            for job in await load_jobs(session, job_id=job_id, limit=limit):
                report = (
                    await session.execute(
                        select(Report)
                        .where(Report.research_job_id == job.id)
                        .order_by(Report.version.desc())
                        .limit(1)
                    )
                ).scalar_one_or_none()
                if report is None:
                    continue
                markers, resolved, unresolved = await _score_report(session, report)
                if not markers:
                    continue
                reports += 1
                markers_total += markers
                resolved_total += resolved
                if unresolved:
                    print(f"note: job {job.id} has unresolved markers {unresolved}")
    finally:
        await database.dispose()

    value = resolved_total / markers_total if markers_total else 0.0
    return [Metric("citation_accuracy", value, threshold, reports)]


if __name__ == "__main__":
    parser = build_parser(
        __doc__ or "",
        threshold=0.95,
        threshold_help="minimum share of markers that resolve to a stored citation",
    )
    args = parser.parse_args()
    raise SystemExit(
        finish(
            asyncio.run(
                measure(
                    args.database_url,
                    job_id=args.job_id,
                    limit=args.limit,
                    threshold=args.threshold,
                )
            )
        )
    )
