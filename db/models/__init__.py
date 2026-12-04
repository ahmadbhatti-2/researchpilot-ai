"""Import every model module here so Alembic autogenerate sees the full metadata."""

from db.models.base import Base
from db.models.identity import Project, UsageRecord, User, UserCredential, Workspace
from db.models.research_jobs import JOB_STATUSES, JobEvent, ResearchJob
from db.models.research_pipeline import (
    REPORT_VALIDATION_STATUSES,
    TASK_STATUSES,
    Evidence,
    Report,
    ReportCitation,
    ResearchTask,
    Source,
)

__all__ = [
    "Base",
    "Evidence",
    "JOB_STATUSES",
    "JobEvent",
    "Project",
    "REPORT_VALIDATION_STATUSES",
    "Report",
    "ReportCitation",
    "ResearchJob",
    "ResearchTask",
    "Source",
    "TASK_STATUSES",
    "UsageRecord",
    "User",
    "UserCredential",
    "Workspace",
]
