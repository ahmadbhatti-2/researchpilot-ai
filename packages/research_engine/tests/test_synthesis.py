"""What the writer is shown: one copy of a duplicated claim, both sides of a disagreement."""

from __future__ import annotations

from types import SimpleNamespace
from typing import Any
from uuid import UUID, uuid4

from packages.research_engine.nodes.synthesize import (
    _ensure_limitations,
    _format_conflicts,
    _format_sources,
)


def evidence(
    claim: str, *, status: str = "supported", metadata: dict[str, Any] | None = None
) -> Any:
    return SimpleNamespace(
        id=uuid4(),
        source_id=uuid4(),
        claim=claim,
        supporting_excerpt=f"{claim} (quote)",
        evidence_type="direct",
        verification_status=status,
        quality_metadata=metadata or {},
    )


def source(source_id: UUID) -> Any:
    return SimpleNamespace(
        id=source_id,
        title="Example",
        canonical_url="https://example.com/a",
        domain="example.com",
        publication_date=None,
        source_metadata={},
    )


def test_corroboration_is_attributed_instead_of_repeated() -> None:
    item = evidence("RAG reduced hallucinations by 42%")
    text = _format_sources(
        [source(item.source_id)],
        snippet_chars=100,
        evidence_by_source={item.source_id: [item]},
        corroboration={item.id: [3, 7]},
    )

    assert "also stated by [3], [7]" in text


def test_disagreement_is_written_once_with_both_sides() -> None:
    left = evidence("RAG cut latency by 75%")
    right = evidence("RAG added 900 ms of latency")
    entry = {
        "evidence_id": str(right.id),
        "source_index": 4,
        "other_claim": right.claim,
        "note": "one says it cut latency, the other says it added it",
    }
    left.quality_metadata = {"disagreement": [entry]}
    right.quality_metadata = {
        "disagreement": [
            {
                "evidence_id": str(left.id),
                "source_index": 1,
                "other_claim": left.claim,
                "note": "one says it added latency, the other says it cut it",
            }
        ]
    }

    text = _format_conflicts([left, right], {left.source_id: 1, right.source_id: 4})

    assert text.count("difference:") == 1
    assert left.claim in text
    assert right.claim in text
    assert "[1]" in text and "[4]" in text


def test_no_disagreement_says_so() -> None:
    assert _format_conflicts([], {}) == "(none detected)"


def test_missing_limitations_section_is_added_before_the_conclusion() -> None:
    body = "## Key Findings\n\nA fact [1].\n\n## Conclusion\n\nIt matters [1]."

    fixed = _ensure_limitations(body, ["example.com: page text was missing from storage"])

    assert fixed.index("## Limitations and Research Gaps") < fixed.index("## Conclusion")
    assert "page text was missing" in fixed


def test_existing_limitations_section_is_left_alone() -> None:
    body = "## Key Findings\n\nA fact [1].\n\n## Limitations and Research Gaps\n\nOnly two sources."

    assert _ensure_limitations(body, []) == body
