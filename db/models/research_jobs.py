from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Text,
    UniqueConstraint,
    desc,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from db.models.base import Base, Timestamps, UUIDPrimaryKey

JOB_STATUSES = ("queued", "running", "completed", "failed", "cancelled")


class ResearchJob(UUIDPrimaryKey, Timestamps, Base):
    """The central row: every status transition is a real write here, not a cache update."""

    __tablename__ = "research_jobs"

    workspace_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False
    )
    project_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("projects.id", ondelete="SET NULL"), nullable=True
    )
    created_by: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="RESTRICT"), nullable=False
    )
    question: Mapped[str] = mapped_column(Text, nullable=False)
    configuration: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False)
    status: Mapped[str] = mapped_column(Text, nullable=False, server_default=text("'queued'"))
    current_stage: Mapped[str | None] = mapped_column(Text, nullable=True)
    progress_metadata: Mapped[dict[str, Any]] = mapped_column(
        JSONB, nullable=False, server_default=text("'{}'::jsonb")
    )
    error_summary: Mapped[str | None] = mapped_column(Text, nullable=True)
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    __table_args__ = (
        CheckConstraint(
            "status IN ('queued', 'running', 'completed', 'failed', 'cancelled')",
            name="status_valid",
        ),
        CheckConstraint(
            "char_length(question) BETWEEN 3 AND 2000",
            name="question_length",
        ),
        CheckConstraint(
            "completed_at IS NULL OR started_at IS NULL OR completed_at >= started_at",
            name="completed_after_started",
        ),
        Index("ix_research_jobs_workspace_id_created_at", "workspace_id", desc("created_at")),
        Index("ix_research_jobs_status_created_at", "status", "created_at"),
        Index("ix_research_jobs_project_id", "project_id"),
    )


class JobEvent(UUIDPrimaryKey, Base):
    """Durable progress log for one job.

    `sequence_number` is per job and gap-free, so a client that reconnects with its last id replays
    exactly what it missed. Rows are append-only: nothing here is edited, and a finished job keeps
    its trail for the UI to render.
    """

    __tablename__ = "job_events"

    research_job_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("research_jobs.id", ondelete="CASCADE"), nullable=False
    )
    sequence_number: Mapped[int] = mapped_column(nullable=False)
    event_type: Mapped[str] = mapped_column(Text, nullable=False)
    payload: Mapped[dict[str, Any]] = mapped_column(
        JSONB, nullable=False, server_default=text("'{}'::jsonb")
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    __table_args__ = (
        UniqueConstraint("research_job_id", "sequence_number", name="sequence_per_job"),
        Index(
            "ix_job_events_research_job_id_sequence_number",
            "research_job_id",
            "sequence_number",
        ),
    )
