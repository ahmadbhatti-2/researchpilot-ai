"""Coverage: gaps are read, bounded and turned into queries."""

from __future__ import annotations

from packages.research_engine.graph import _after_coverage
from packages.research_engine.nodes.coverage import gap_queries, parse_coverage


def test_covered_subquestions_ask_for_nothing() -> None:
    report = parse_coverage(
        '{"coverage": [{"subquestion": 1, "status": "covered", "query": ""},'
        ' {"subquestion": 2, "status": "missing", "query": "rag latency p95 production"}]}'
    )

    assert gap_queries(report, limit=2) == ["rag latency p95 production"]


def test_partial_counts_as_a_gap() -> None:
    report = parse_coverage(
        '{"coverage": [{"subquestion": 1, "status": "partial", "query": "rag cost per query"}]}'
    )

    assert gap_queries(report, limit=2) == ["rag cost per query"]


def test_gap_queries_are_capped_and_deduped() -> None:
    report = parse_coverage(
        '{"coverage": ['
        '{"subquestion": 1, "status": "missing", "query": "one"},'
        '{"subquestion": 2, "status": "missing", "query": "One"},'
        '{"subquestion": 3, "status": "missing", "query": "three"}]}'
    )

    assert gap_queries(report, limit=2) == ["one", "three"]


def test_unreadable_answer_produces_no_gaps() -> None:
    assert parse_coverage("I could not assess this.") == []
    assert gap_queries([], limit=3) == []


def test_truncated_answer_still_yields_a_gap() -> None:
    report = parse_coverage(
        '{"coverage": [{"subquestion": 1, "status": "missing", "query": "rag p99 latency"}'
    )

    assert gap_queries(report, limit=2) == ["rag p99 latency"]


def test_branch_moves_on_without_gaps() -> None:
    assert _after_coverage({"coverage_gaps": []}) == "verify_claims"
    assert _after_coverage({}) == "verify_claims"
    assert _after_coverage({"coverage_gaps": ["rag p99 latency"]}) == "targeted_search"
