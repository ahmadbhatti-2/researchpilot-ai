"""Citation validation is the guard that stops a hallucinated `[7]` reaching a reader."""

from __future__ import annotations

from packages.research_engine.nodes.validate import filter_citations


def test_keeps_markers_that_point_at_a_real_source() -> None:
    cleaned, used, dropped = filter_citations("Claim one [1] and claim two [2].", valid_count=2)

    assert cleaned == "Claim one [1] and claim two [2]."
    assert used == {"1", "2"}
    assert dropped == set()


def test_drops_markers_beyond_the_source_list() -> None:
    cleaned, used, dropped = filter_citations("Real [1] but invented [7].", valid_count=2)

    assert "[7]" not in cleaned
    assert used == {"1"}
    assert dropped == {"7"}


def test_zero_sources_drops_every_marker() -> None:
    cleaned, used, dropped = filter_citations("Everything [1].", valid_count=0)

    assert cleaned == "Everything ."
    assert used == set()
    assert dropped == {"1"}
