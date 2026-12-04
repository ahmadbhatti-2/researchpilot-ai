"""validate_final_report.

inputs:      report_markdown, source_ids
outputs:     validation_status, citation_keys, report_markdown (invalid markers removed), errors
side effects: none
timeout:     none (pure string work, no network)
retries:     n/a
idempotent:  yes
failure:    cannot raise on bad input — it degrades to `validated_with_limitations`

The hard rule from the blueprint: a citation that does not map to a persisted source is removed and
recorded, never left in the report.
"""

from __future__ import annotations

import re
from typing import Any

from sqlalchemy import select

from db.models import Evidence, Source
from packages.research_engine.deps import PipelineDeps
from packages.research_engine.state import ResearchState

CITATION_PATTERN = re.compile(r"\[(\d+)\]")


def filter_citations(
    markdown: str, valid_count: int
) -> tuple[str, set[str], set[str]]:
    """Keep `[n]` only when source `n` exists; drop the rest. Pure, so it is unit-testable."""
    used: set[str] = set()
    dropped: set[str] = set()

    def replace(match: re.Match[str]) -> str:
        key = match.group(1)
        if 1 <= int(key) <= valid_count:
            used.add(key)
            return match.group(0)
        dropped.add(key)
        return ""

    return CITATION_PATTERN.sub(replace, markdown), used, dropped


async def validate_final_report(state: ResearchState, deps: PipelineDeps) -> dict[str, Any]:
    markdown = state.get("report_markdown") or ""
    errors: list[str] = list(state.get("errors", []))

    async with deps.sessions() as session:
        sources = list(
            (
                await session.execute(
                    select(Source).where(Source.research_job_id == state["research_id"])
                )
            )
            .scalars()
            .all()
        )
        source_ids_with_evidence = set(
            (
                await session.execute(
                    select(Evidence.source_id).where(
                        Evidence.research_job_id == state["research_id"]
                    )
                )
            )
            .scalars()
            .all()
        )

    valid_count = len(sources)
    cleaned, used, dropped = filter_citations(markdown, valid_count)
    snippet_only = [source for source in sources if source.id not in source_ids_with_evidence]

    if valid_count == 0:
        status = "failed"
        errors.append("report has no sources, nothing could be validated")
    elif not used:
        # Zero citations means no verifiable claim; say so instead of implying otherwise.
        status = "validated_with_limitations"
        errors.append("report contains no citations to retrieved sources")
    elif dropped:
        status = "validated_with_limitations"
        errors.append(f"removed {len(dropped)} citation marker(s) that referenced no stored source")
    else:
        status = "validated"

    # Honest limitation: a citation to a page we never extracted is a citation to a search snippet.
    if used and snippet_only:
        errors.append(
            f"{len(snippet_only)} of {valid_count} cited sources rest on search snippets, "
            "not extracted page text"
        )

    return {
        "report_markdown": cleaned,
        "citation_keys": sorted(used, key=int),
        "validation_status": status,
        "errors": errors,
    }
