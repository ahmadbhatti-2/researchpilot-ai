"""Graph wiring for the research pipeline.

plan → search → fetch_and_extract → extract_evidence → evaluate_coverage, which either sends the
thin subquestions through one targeted search round (→ fetch_and_extract again) or moves on to
verify_claims → cross_check_evidence → synthesize → validate → persist.

The only branch in the graph is the coverage round, and it is bounded by `coverage_max_rounds`:
without that counter a gap that no page can fill would search forever.

Dependencies are bound with `functools.partial` at build time, so nodes stay plain async functions
and a test can swap the providers without touching the graph.
"""

from __future__ import annotations

from functools import partial
from typing import Any, cast
from uuid import UUID

from langgraph.graph import END, START, StateGraph

from db.models import ResearchJob
from packages.research_engine.deps import PipelineDeps
from packages.research_engine.events import record_stage
from packages.research_engine.nodes.coverage import evaluate_coverage
from packages.research_engine.nodes.crosscheck import cross_check_evidence
from packages.research_engine.nodes.evidence import extract_evidence
from packages.research_engine.nodes.fetch import fetch_and_extract
from packages.research_engine.nodes.persist import persist_report
from packages.research_engine.nodes.plan import plan_research
from packages.research_engine.nodes.search import parallel_search
from packages.research_engine.nodes.synthesize import synthesize_report
from packages.research_engine.nodes.targeted_search import targeted_search
from packages.research_engine.nodes.validate import validate_final_report
from packages.research_engine.nodes.verify import verify_claims
from packages.research_engine.state import ResearchState
from packages.shared.exceptions import JobCancelledError


def _after_coverage(state: ResearchState) -> str:
    """A non-empty gap list means one more search round; anything else moves on."""
    return "targeted_search" if state.get("coverage_gaps") else "verify_claims"


def build_graph(deps: PipelineDeps) -> Any:
    graph = StateGraph(ResearchState)
    graph.add_node("plan_research", partial(plan_research, deps=deps))
    graph.add_node("parallel_search", partial(parallel_search, deps=deps))
    graph.add_node("fetch_and_extract", partial(fetch_and_extract, deps=deps))
    graph.add_node("extract_evidence", partial(extract_evidence, deps=deps))
    graph.add_node("evaluate_coverage", partial(evaluate_coverage, deps=deps))
    graph.add_node("targeted_search", partial(targeted_search, deps=deps))
    graph.add_node("verify_claims", partial(verify_claims, deps=deps))
    graph.add_node("cross_check_evidence", partial(cross_check_evidence, deps=deps))
    graph.add_node("synthesize_report", partial(synthesize_report, deps=deps))
    graph.add_node("validate_final_report", partial(validate_final_report, deps=deps))
    graph.add_node("persist_report", partial(persist_report, deps=deps))

    graph.add_edge(START, "plan_research")
    graph.add_edge("plan_research", "parallel_search")
    graph.add_edge("parallel_search", "fetch_and_extract")
    graph.add_edge("fetch_and_extract", "extract_evidence")
    graph.add_edge("extract_evidence", "evaluate_coverage")
    graph.add_conditional_edges(
        "evaluate_coverage",
        _after_coverage,
        {"targeted_search": "targeted_search", "verify_claims": "verify_claims"},
    )
    # The gap round re-enters the same fetch/extract pair, which only picks up the pages it added.
    graph.add_edge("targeted_search", "fetch_and_extract")
    graph.add_edge("verify_claims", "cross_check_evidence")
    graph.add_edge("cross_check_evidence", "synthesize_report")
    graph.add_edge("synthesize_report", "validate_final_report")
    graph.add_edge("validate_final_report", "persist_report")
    graph.add_edge("persist_report", END)
    return graph.compile()


async def cancel_requested(research_id: UUID, deps: PipelineDeps) -> bool:
    async with deps.sessions() as session:
        job = await session.get(ResearchJob, research_id)
        return job is not None and job.status == "cancelled"


async def run_pipeline(
    *,
    research_id: UUID,
    workspace_id: UUID,
    question: str,
    context: str | None,
    configuration: dict[str, Any],
    deps: PipelineDeps,
) -> ResearchState:
    initial: ResearchState = {
        "research_id": research_id,
        "workspace_id": workspace_id,
        "question": question,
        "context": context,
        "configuration": configuration,
        "errors": [],
    }
    final: ResearchState = initial.copy()
    # Node-by-node instead of ainvoke: a finished node is exactly when one durable event is due.
    async for chunk in build_graph(deps).astream(initial, stream_mode="updates"):
        for node, update in chunk.items():
            final.update(cast("ResearchState", update or {}))
            await record_stage(research_id, node, deps)
        # Cancellation is a database fact, checked between nodes: the current node finishes,
        # the next one never starts, and no report is written for a job nobody wants.
        if await cancel_requested(research_id, deps):
            raise JobCancelledError(f"job {research_id} cancelled")
    return final
