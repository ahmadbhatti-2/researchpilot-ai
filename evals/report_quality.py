"""Cheap structural checks on stored reports: length, headings, citations, no placeholders.

This is not a judge model, it only catches the failure seen in practice: a report that looks
finished but is empty, uncited, or still full of `TODO`. Run: `make eval-quality`.
"""

from __future__ import annotations

import asyncio
import re
import uuid

from sqlalchemy import select

from db.models.research_pipeline import Report
from db.session import Database
from evals._common import Metric, build_parser, finish, load_jobs

MARKER = re.compile(r"\[(\d{1,3})\]")
HEADING = re.compile(r"^#{2,3} \S", re.MULTILINE)
PLACEHOLDER = re.compile(r"\b(TODO|TBD|lorem ipsum|placeholder|FIXME)\b", re.IGNORECASE)
MIN_CHARS = 800
MIN_HEADINGS = 3
MIN_CITATIONS = 3


def _checks(report: Report) -> dict[str, bool]:
    content = report.content or ""
    return {
        "title": bool((report.title or "").strip()),
        "length": len(content) >= MIN_CHARS,
        "headings": len(HEADING.findall(content)) >= MIN_HEADINGS,
        "citations": len(set(MARKER.findall(content))) >= MIN_CITATIONS,
        "limitations": "limitations" in content.lower(),
        "no_placeholder": PLACEHOLDER.search(content) is None,
    }


async def measure(
    database_url: str,
    *,
    job_id: uuid.UUID | None = None,
    limit: int = 20,
    threshold: float = 0.8,
) -> list[Metric]:
    database = Database(database_url)
    reports = 0
    checks_passed = 0
    checks_total = 0
    clean_reports = 0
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
                checks = _checks(report)
                reports += 1
                checks_passed += sum(checks.values())
                checks_total += len(checks)
                if all(checks.values()):
                    clean_reports += 1
                failed = [name for name, ok in checks.items() if not ok]
                if failed:
                    print(f"note: job {job.id} failed checks {failed}")
    finally:
        await database.dispose()

    score = checks_passed / checks_total if checks_total else 0.0
    clean = clean_reports / reports if reports else 0.0
    return [
        Metric("report_quality_score", score, threshold, reports),
        Metric("reports_fully_clean", clean, threshold, reports),
    ]


if __name__ == "__main__":
    parser = build_parser(
        __doc__ or "",
        threshold=0.8,
        threshold_help="minimum share of structural checks a report must pass",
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
