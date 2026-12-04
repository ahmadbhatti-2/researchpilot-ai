"""Typed graph state.

A reference, not a payload: ids and compact metadata travel between nodes; page text and provider
payloads do not. A checkpoint replay stays cheap and secrets stay out of anything that might be
logged or persisted.
"""

from __future__ import annotations

from typing import Any, TypedDict
from uuid import UUID


class ResearchState(TypedDict, total=False):
    # Identity and scope — every DB read filters by workspace_id.
    research_id: UUID
    workspace_id: UUID
    question: str
    context: str | None
    configuration: dict[str, Any]

    # plan_research output.
    subquestions: list[str]

    # parallel_search output: ids only, never the page bodies.
    source_ids: list[UUID]

    # evaluate_coverage / targeted_search: the quotes a thin subquestion asked for, and how many
    # extra rounds have already run. The round counter is what stops the loop.
    coverage_gaps: list[str]
    coverage_round: int

    # synthesize_report + validate_final_report output.
    report_title: str
    report_markdown: str
    citation_keys: list[str]
    validation_status: str
    final_report_id: UUID | None

    # Non-fatal problems, already sanitized. Surfaced as report limitations, not stack traces.
    errors: list[str]
