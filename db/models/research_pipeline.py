"""Tables the research pipeline writes while a job runs.

These five tables only make sense together, so they live in one module: a job fans out into
`research_tasks`, each task discovers `sources`, sources back `evidence`, and a finished job yields
one `reports` row whose `report_citations` point back at real source ids. That chain is the whole
product promise — every `[1]` in a report resolves to a row here.
"""

from __future__ import annotations

import uuid
from datetime import date, datetime
from typing import Any

from sqlalchemy import (
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Text,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from db.models.base import Base, Timestamps, UUIDPrimaryKey

TASK_STATUSES = ("pending", "running", "completed", "failed", "skipped")
EXTRACTION_STATUSES = ("pending", "success", "failed", "blocked", "paywalled")
EVIDENCE_TYPES = ("direct", "indirect", "contextual")
VERIFICATION_STATUSES = (
    "unverified",
    "supported",
    "partially_supported",
    "contradicted",
    "unsupported",
)
REPORT_VALIDATION_STATUSES = (
    "pending",
    "validated",
    "validated_with_limitations",
    "failed",
)


class ResearchTask(UUIDPrimaryKey, Timestamps, Base):
    """One row per subquestion the planner produced. Progress is counted from here, not guessed."""

    __tablename__ = "research_tasks"

    research_job_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("research_jobs.id", ondelete="CASCADE"), nullable=False
    )
    task_type: Mapped[str] = mapped_column(Text, nullable=False)
    task_description: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(Text, nullable=False, server_default=text("'pending'"))
    attempts: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    result_reference: Mapped[str | None] = mapped_column(Text, nullable=True)
    error_summary: Mapped[str | None] = mapped_column(Text, nullable=True)

    __table_args__ = (
        CheckConstraint(
            "status IN ('pending', 'running', 'completed', 'failed', 'skipped')",
            name="status_valid",
        ),
        Index("ix_research_tasks_research_job_id_status", "research_job_id", "status"),
    )


class Source(UUIDPrimaryKey, Base):
    """Compact metadata only — extracted page text belongs behind `storage_reference`."""

    __tablename__ = "sources"

    research_job_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("research_jobs.id", ondelete="CASCADE"), nullable=False
    )
    url: Mapped[str] = mapped_column(Text, nullable=False)
    canonical_url: Mapped[str] = mapped_column(Text, nullable=False)
    title: Mapped[str | None] = mapped_column(Text, nullable=True)
    domain: Mapped[str] = mapped_column(Text, nullable=False)
    author: Mapped[str | None] = mapped_column(Text, nullable=True)
    # Null when the provider did not return a date. Never invented.
    publication_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    retrieved_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    content_hash: Mapped[str] = mapped_column(Text, nullable=False)
    extraction_status: Mapped[str] = mapped_column(
        Text, nullable=False, server_default=text("'pending'")
    )
    storage_reference: Mapped[str | None] = mapped_column(Text, nullable=True)
    # `metadata` is reserved on the declarative base, hence the trailing underscore.
    source_metadata: Mapped[dict[str, Any]] = mapped_column(
        "metadata", JSONB, nullable=False, server_default=text("'{}'::jsonb")
    )

    __table_args__ = (
        CheckConstraint(
            "extraction_status IN ('pending', 'success', 'failed', 'blocked', 'paywalled')",
            name="extraction_status_valid",
        ),
        UniqueConstraint("research_job_id", "canonical_url", name="canonical_url_per_job"),
        Index("ix_sources_research_job_id_content_hash", "research_job_id", "content_hash"),
        Index("ix_sources_domain", "domain"),
    )


class Evidence(UUIDPrimaryKey, Base):
    """Atomic, source-traceable claim. Evidence without a source is not evidence."""

    __tablename__ = "evidence"

    research_job_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("research_jobs.id", ondelete="CASCADE"), nullable=False
    )
    source_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("sources.id", ondelete="CASCADE"), nullable=False
    )
    claim: Mapped[str] = mapped_column(Text, nullable=False)
    supporting_excerpt: Mapped[str] = mapped_column(Text, nullable=False)
    evidence_type: Mapped[str] = mapped_column(Text, nullable=False)
    verification_status: Mapped[str] = mapped_column(
        Text, nullable=False, server_default=text("'unverified'")
    )
    quality_metadata: Mapped[dict[str, Any]] = mapped_column(
        JSONB, nullable=False, server_default=text("'{}'::jsonb")
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    __table_args__ = (
        CheckConstraint(
            "evidence_type IN ('direct', 'indirect', 'contextual')",
            name="evidence_type_valid",
        ),
        CheckConstraint(
            "verification_status IN ('unverified', 'supported', 'partially_supported', "
            "'contradicted', 'unsupported')",
            name="verification_status_valid",
        ),
        Index(
            "ix_evidence_research_job_id_verification_status",
            "research_job_id",
            "verification_status",
        ),
        Index("ix_evidence_source_id", "source_id"),
    )


class Report(UUIDPrimaryKey, Timestamps, Base):
    """Markdown source of truth. A second version is a second row, never an overwrite."""

    __tablename__ = "reports"

    research_job_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("research_jobs.id", ondelete="CASCADE"), nullable=False
    )
    title: Mapped[str] = mapped_column(Text, nullable=False)
    content: Mapped[str] = mapped_column(Text, nullable=False)
    format: Mapped[str] = mapped_column(Text, nullable=False, server_default=text("'markdown'"))
    version: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("1"))
    validation_status: Mapped[str] = mapped_column(
        Text, nullable=False, server_default=text("'pending'")
    )

    __table_args__ = (
        CheckConstraint(
            "validation_status IN ('pending', 'validated', 'validated_with_limitations', 'failed')",
            name="validation_status_valid",
        ),
        UniqueConstraint("research_job_id", "version", name="research_job_id_version"),
        Index("ix_reports_research_job_id", "research_job_id"),
    )


class ReportCitation(UUIDPrimaryKey, Base):
    """The join that makes `[1]`, `[2]` traceable. Only real source ids are stored."""

    __tablename__ = "report_citations"

    report_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("reports.id", ondelete="CASCADE"), nullable=False
    )
    # RESTRICT on purpose: deleting a cited source must be an explicit act, not a silent break.
    source_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("sources.id", ondelete="RESTRICT"), nullable=False
    )
    citation_key: Mapped[str] = mapped_column(Text, nullable=False)
    report_location: Mapped[str | None] = mapped_column(Text, nullable=True)
    evidence_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("evidence.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    __table_args__ = (
        UniqueConstraint("report_id", "citation_key", name="report_citation_key"),
        Index("ix_report_citations_source_id", "source_id"),
    )
