"""plan_research.

inputs:      question, context, configuration, research_id
outputs:     subquestions, errors
side effects: inserts `research_tasks` (status='pending'), updates `research_jobs.current_stage`
timeout:     bounded by the model call inside the provider
retries:     one parse retry inside the node, then a single-question fallback
idempotent:  no — the worker deletes existing tasks for a re-run before planning
failure:     record error and continue with the fallback plan (a job that cannot plan has failed,
             so the worker catches anything this node raises and marks `failed`)
"""

from __future__ import annotations

import json
from typing import Any

from sqlalchemy import delete, update

from db.models import ResearchJob, ResearchTask
from packages.research_engine.deps import PipelineDeps
from packages.research_engine.parsing import extract_json_object
from packages.research_engine.state import ResearchState

PLAN_SYSTEM = (
    "You are a meticulous research planner. You break a research question into independent "
    "subquestions that together would answer it. Reply with JSON only, no prose, no code fences."
)

PLAN_PROMPT = """Research question: {question}

Additional context: {context}

Produce at most {max_subquestions} subquestions. Each must be a specific, searchable question.

Reply exactly in this shape:
{{"objective": "one sentence", "subquestions": ["question 1", "question 2"]}}"""


def _clean_subquestions(raw: Any, limit: int, fallback: str) -> list[str]:
    if not isinstance(raw, list):
        return [fallback]
    cleaned = [str(item).strip() for item in raw if str(item).strip()]
    deduped: list[str] = []
    for item in cleaned:
        if item.lower() not in {existing.lower() for existing in deduped}:
            deduped.append(item)
    return deduped[:limit] or [fallback]


async def plan_research(state: ResearchState, deps: PipelineDeps) -> dict[str, Any]:
    question = state["question"]
    context = state.get("context") or "none"
    errors: list[str] = list(state.get("errors", []))
    limit = deps.settings.max_subquestions

    subquestions: list[str] = []
    for attempt in range(2):
        try:
            raw = await deps.llm.complete(
                system=PLAN_SYSTEM,
                prompt=PLAN_PROMPT.format(
                    question=question, context=context, max_subquestions=limit
                ),
                max_tokens=800,
            )
            subquestions = _clean_subquestions(
                extract_json_object(raw).get("subquestions"), limit, question
            )
            break
        except (ValueError, json.JSONDecodeError) as exc:
            if attempt == 0:
                continue
            errors.append(
                f"planner output was unusable ({type(exc).__name__}); used the question as one task"
            )
            subquestions = [question]

    async with deps.sessions() as session:
        await session.execute(
            delete(ResearchTask).where(ResearchTask.research_job_id == state["research_id"])
        )
        session.add_all(
            [
                ResearchTask(
                    research_job_id=state["research_id"],
                    task_type="general",
                    task_description=subquestion,
                    status="pending",
                )
                for subquestion in subquestions
            ]
        )
        await session.execute(
            update(ResearchJob)
            .where(ResearchJob.id == state["research_id"])
            .values(current_stage="plan_research")
        )
        await session.commit()

    return {"subquestions": subquestions, "errors": errors}
