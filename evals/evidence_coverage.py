"""Did every page we managed to fetch leave behind at least one usable claim?

`evidence` rows are the only thing a report is allowed to say, so a fetched source with zero
evidence is wasted work (or a silent extraction failure). Run: `make eval-evidence`.
"""

from __future__ import annotations

import asyncio
import uuid

from sqlalchemy import func, select

from db.models.research_pipeline import Evidence, Source
from db.session import Database
from evals._common import Metric, build_parser, finish, load_jobs


async def measure(
    database_url: str,
    *,
    job_id: uuid.UUID | None = None,
    limit: int = 20,
    threshold: float = 0.5,
    per_source_threshold: float = 1.0,
) -> list[Metric]:
    database = Database(database_url)
    extracted_total = 0
    covered_total = 0
    evidence_total = 0
    jobs_seen = 0
    try:
        async with database.session() as session:
            for job in await load_jobs(session, job_id=job_id, limit=limit):
                extracted = (
                    await session.execute(
                        select(func.count())
                        .select_from(Source)
                        .where(
                            Source.research_job_id == job.id,
                            Source.extraction_status == "success",
                        )
                    )
                ).scalar_one()
                if not extracted:
                    continue
                claims_per_source = (
                    select(Evidence.source_id, func.count().label("claims"))
                    .where(Evidence.research_job_id == job.id)
                    .group_by(Evidence.source_id)
                    .subquery()
                )
                covered_sources = (
                    await session.execute(select(func.count()).select_from(claims_per_source))
                ).scalar_one()
                claims = (
                    await session.execute(
                        select(func.count())
                        .select_from(Evidence)
                        .where(Evidence.research_job_id == job.id)
                    )
                ).scalar_one()
                jobs_seen += 1
                extracted_total += extracted
                covered_total += covered_sources
                evidence_total += claims
                if covered_sources < extracted:
                    print(
                        f"note: job {job.id} has {extracted - covered_sources} extracted source(s) "
                        "without any evidence"
                    )
    finally:
        await database.dispose()

    coverage = covered_total / extracted_total if extracted_total else 0.0
    per_source = evidence_total / covered_total if covered_total else 0.0
    return [
        Metric("evidence_coverage", coverage, threshold, jobs_seen),
        Metric("evidence_per_source", per_source, per_source_threshold, covered_total),
    ]


if __name__ == "__main__":
    parser = build_parser(
        __doc__ or "",
        threshold=0.5,
        threshold_help="minimum share of fetched pages that produce at least one claim",
    )
    parser.add_argument(
        "--per-source-threshold",
        type=float,
        default=1.0,
        help="minimum claims per page that produced evidence",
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
                    per_source_threshold=args.per_source_threshold,
                )
            )
        )
    )
