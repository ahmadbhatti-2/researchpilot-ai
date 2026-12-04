"""evaluate_coverage.

inputs:      research_id, question, subquestions, coverage_round
outputs:     coverage_gaps (search queries), errors
side effects: updates `research_jobs.current_stage` / `progress_metadata`
timeout:     one model call
retries:     none — an unreadable answer stops the loop instead of guessing gaps
idempotent:  yes — it only reads evidence and writes the decision for this round
failure:     a failed call returns no gaps, so the pipeline moves on with what it has

The loop is bounded on purpose. One extra search round is enough to fix a thin subquestion; more
than that turns a research job into an open-ended crawl. `coverage_round` is the only thing between
a gap and an infinite graph, so it is checked before the model is even called.
"""

from __future__ import annotations

import json
from typing import Any
from uuid import UUID

from sqlalchemy import select

from db.models import Evidence, ResearchJob
from packages.research_engine.deps import PipelineDeps
from packages.research_engine.parsing import extract_json_object, iter_json_objects
from packages.research_engine.state import ResearchState
from packages.research_tools.interfaces.llm import LLMProviderError

COVERAGE_SYSTEM = (
    "You audit research coverage. You are given a question's subquestions and the claims that were "
    "actually extracted, and you say which subquestions the evidence does not answer yet. "
    "You never assume the evidence is complete and you never invent findings. Reply with JSON only."
)

COVERAGE_PROMPT = """Subquestions:
{listing}

Claims extracted so far (the only evidence available):
{claims}

For every subquestion, decide whether the claims answer it:
- covered: at least one claim speaks to it directly.
- partial: the evidence touches it but leaves the main part open.
- missing: nothing here answers it.

For partial or missing, write one specific search query that would find the missing piece. Leave
the query empty for covered.

Reply exactly in this shape:
{{"coverage": [{{"subquestion": 1,
  "status": "covered|partial|missing", "query": "a search query"}}]}}

Only these three statuses. A claim on a nearby topic is not coverage.
"""

COVERAGE_STATUSES = ("covered", "partial", "missing")


def parse_coverage(text: str) -> list[dict[str, Any]]:
    """Readable coverage entries, salvaged from a truncated answer where possible."""
    data: dict[str, Any]
    try:
        data = extract_json_object(text)
    except (ValueError, json.JSONDecodeError):
        data = {}
    items = data.get("coverage") if isinstance(data, dict) else None
    if not isinstance(items, list):
        items = []
        for raw in iter_json_objects(text):
            try:
                candidate = json.loads(raw)
            except json.JSONDecodeError:
                continue
            if isinstance(candidate, dict) and candidate.get("status") in COVERAGE_STATUSES:
                items.append(candidate)
    return [item for item in items if isinstance(item, dict)]


def gap_queries(report: list[dict[str, Any]], limit: int) -> list[str]:
    """Queries worth one more search round. A covered subquestion asks for nothing."""
    queries: list[str] = []
    for item in report:
        if str(item.get("status") or "").lower() not in {"partial", "missing"}:
            continue
        query = str(item.get("query") or "").strip()
        if query and query.lower() not in {existing.lower() for existing in queries}:
            queries.append(query[:300])
    return queries[: max(0, limit)]


async def evaluate_coverage(state: ResearchState, deps: PipelineDeps) -> dict[str, Any]:
    job_id: UUID = state["research_id"]
    errors: list[str] = list(state.get("errors", []))
    settings = deps.settings
    configuration = state.get("configuration") or {}
    subquestions = state.get("subquestions") or [state["question"]]
    round_no = int(state.get("coverage_round") or 0)

    if not settings.coverage_enabled or configuration.get("coverage_check") is False:
        return {"coverage_gaps": [], "errors": errors}
    if round_no >= settings.coverage_max_rounds:
        return {"coverage_gaps": []}

    async with deps.sessions() as session:
        evidence = list(
            (
                await session.execute(
                    select(Evidence)
                    .where(Evidence.research_job_id == job_id)
                    .order_by(Evidence.created_at, Evidence.id)
                    .limit(settings.verify_max_evidence)
                )
            )
            .scalars()
            .all()
        )

    if not evidence:
        # Nothing to audit and the same queries would return the same pages: report it, do not loop.
        errors.append("no evidence was extracted, so coverage could not be assessed")
        return {"coverage_gaps": [], "errors": errors}

    listing = "\n".join(f"{index}. {question}" for index, question in enumerate(subquestions, 1))
    claims = "\n".join(f"- {item.claim}" for item in evidence)[: settings.coverage_evidence_chars]

    try:
        raw = await deps.llm.complete(
            system=COVERAGE_SYSTEM,
            prompt=COVERAGE_PROMPT.format(listing=listing, claims=claims),
            max_tokens=900,
        )
    except LLMProviderError as exc:
        errors.append(f"coverage could not be assessed ({exc}); the job continued with its sources")
        return {"coverage_gaps": [], "errors": errors}

    report = parse_coverage(raw)
    gaps = gap_queries(report, settings.coverage_queries_per_round)
    counts = {
        status: sum(1 for item in report if str(item.get("status") or "").lower() == status)
        for status in COVERAGE_STATUSES
    }
    if report and not gaps:
        note = "every subquestion is backed by evidence"
    elif report:
        thin = counts["partial"] + counts["missing"]
        note = f"{thin} subquestion(s) still thin; one more search round ran"
    else:
        note = "the coverage answer was unreadable, so no extra round was started"

    async with deps.sessions() as session:
        job = await session.get(ResearchJob, job_id)
        if job is not None:
            progress = dict(job.progress_metadata or {})
            progress.update(
                {
                    "coverage_round": round_no,
                    "coverage_covered": counts["covered"],
                    "coverage_partial": counts["partial"],
                    "coverage_missing": counts["missing"],
                    "coverage_gaps": gaps,
                    "coverage_note": note,
                }
            )
            job.progress_metadata = progress
            job.current_stage = "evaluate_coverage"
        await session.commit()

    return {"coverage_gaps": gaps, "errors": errors}
