"""Shared helpers for the eval scripts in this folder.

Each eval reads finished research jobs straight from Postgres, so it scores what the product
really stored instead of a handmade fixture. A script prints one line per metric and exits
non-zero when a threshold is missed, which makes `make eval` usable in CI.
"""

from __future__ import annotations

import argparse
import os
import uuid
from collections.abc import Sequence
from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from db.models.research_jobs import ResearchJob

# Same default as `.env.example`, so an eval run works on a fresh clone without exporting anything.
DEFAULT_DATABASE_URL = (
    "postgresql+asyncpg://researchpilot:researchpilot@localhost:5433/researchpilot"
)


@dataclass(slots=True)
class Metric:
    """One scored number, its bar, and how many items it was computed from."""

    name: str
    value: float
    threshold: float
    sample: int

    @property
    def passed(self) -> bool:
        return self.value >= self.threshold

    def line(self) -> str:
        mark = "PASS" if self.passed else "FAIL"
        return f"{mark}  {self.name}: {self.value:.3f} (bar {self.threshold:.2f}, n={self.sample})"


def build_parser(
    description: str, *, threshold: float, threshold_help: str
) -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description=description)
    parser.add_argument("--job-id", type=uuid.UUID, default=None, help="score one job only")
    parser.add_argument("--limit", type=int, default=20, help="how many recent jobs to score")
    parser.add_argument("--threshold", type=float, default=threshold, help=threshold_help)
    parser.add_argument(
        "--database-url",
        default=os.environ.get("DATABASE_URL", DEFAULT_DATABASE_URL),
        help="async SQLAlchemy URL (defaults to $DATABASE_URL)",
    )
    return parser


async def load_jobs(
    session: AsyncSession,
    *,
    job_id: uuid.UUID | None = None,
    limit: int = 20,
    status: str = "completed",
) -> list[ResearchJob]:
    """Finished jobs, newest first. One job id skips the status filter on purpose."""
    if job_id is not None:
        job = await session.get(ResearchJob, job_id)
        return [job] if job is not None else []

    query = (
        select(ResearchJob)
        .where(ResearchJob.status == status)
        .order_by(ResearchJob.created_at.desc())
        .limit(limit)
    )
    return list((await session.execute(query)).scalars())


def finish(metrics: Sequence[Metric]) -> int:
    """Print the metrics and turn them into an exit code: 0 pass, 1 fail, 2 no data."""
    for metric in metrics:
        print(metric.line())
    if not metrics:
        print("no data: run a research job first (see README quickstart)")
        return 2
    return 0 if all(metric.passed for metric in metrics) else 1
