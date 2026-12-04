"""Metered usage for the caller's workspace.

Numbers come from `usage_records`, which the worker writes per provider call — never from a running
job's memory. The query is always filtered by the principal's workspace, so one tenant can never
read another tenant's bill.
"""

from __future__ import annotations

from datetime import UTC, date, datetime, time
from typing import Annotated, Literal

from app.core.principal import Principal, get_principal
from fastapi import APIRouter, Depends, Query, Request
from pydantic import BaseModel
from sqlalchemy import Text, cast, func, select

from db.models import UsageRecord
from db.session import Database

router = APIRouter()


class UsageTotals(BaseModel):
    searches: int
    input_tokens: int
    output_tokens: int
    estimated_cost: float


class UsageBucket(BaseModel):
    key: str
    searches: int
    estimated_cost: float


class UsageReport(BaseModel):
    totals: UsageTotals
    buckets: list[UsageBucket]


@router.get("", response_model=UsageReport)
async def read_usage(
    request: Request,
    principal: Annotated[Principal, Depends(get_principal)],
    date_from: Annotated[date | None, Query(alias="from")] = None,
    date_to: Annotated[date | None, Query(alias="to")] = None,
    group_by: Literal["day", "provider", "job"] = "day",
) -> UsageReport:
    key = {
        "day": func.to_char(UsageRecord.created_at, "YYYY-MM-DD"),
        "provider": UsageRecord.provider,
        "job": cast(UsageRecord.research_job_id, Text),
    }[group_by]

    query = (
        select(
            key,
            func.coalesce(func.sum(UsageRecord.search_count), 0),
            func.coalesce(func.sum(UsageRecord.input_usage), 0),
            func.coalesce(func.sum(UsageRecord.output_usage), 0),
            func.coalesce(func.sum(UsageRecord.estimated_cost), 0),
        )
        .where(UsageRecord.workspace_id == principal.workspace_id)
        .group_by(key)
        .order_by(key)
    )
    if date_from is not None:
        query = query.where(UsageRecord.created_at >= datetime.combine(date_from, time.min, UTC))
    if date_to is not None:
        query = query.where(UsageRecord.created_at < datetime.combine(date_to, time.min, UTC))

    database: Database = request.app.state.db
    async with database.session() as session:
        rows = (await session.execute(query)).all()

    buckets = [
        UsageBucket(key=row[0] or "unassigned", searches=int(row[1]), estimated_cost=float(row[4]))
        for row in rows
    ]
    return UsageReport(
        totals=UsageTotals(
            searches=sum(row[1] for row in rows),
            input_tokens=sum(row[2] for row in rows),
            output_tokens=sum(row[3] for row in rows),
            estimated_cost=round(sum(float(row[4]) for row in rows), 6),
        ),
        buckets=buckets,
    )
