"""Events: one per graph node, and a wire format a browser's EventSource can parse."""

from __future__ import annotations

import json

from packages.research_engine.events import STAGE_EVENTS, format_sse


def test_every_graph_node_has_an_event() -> None:
    # Deliberately a literal list: rename a node in the graph and this fails until it is mapped,
    # which is cheaper than a silently missing stage in the UI.
    nodes = {
        "plan_research",
        "parallel_search",
        "fetch_and_extract",
        "extract_evidence",
        "evaluate_coverage",
        "targeted_search",
        "verify_claims",
        "cross_check_evidence",
        "synthesize_report",
        "validate_final_report",
        "persist_report",
    }

    assert nodes <= set(STAGE_EVENTS)


def test_frame_carries_id_event_and_one_line_of_json() -> None:
    frame = format_sse(7, "search.completed", {"stage": "parallel_search", "progress": {"a": 1}})

    assert frame.startswith("id: 7\nevent: search.completed\n")
    assert frame.endswith("\n\n")
    payload = [line for line in frame.splitlines() if line.startswith("data: ")]
    assert len(payload) == 1
    assert json.loads(payload[0][len("data: ") :]) == {
        "stage": "parallel_search",
        "progress": {"a": 1},
    }
