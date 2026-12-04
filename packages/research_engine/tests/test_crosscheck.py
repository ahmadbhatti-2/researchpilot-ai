"""Cross-source checks: duplicates are merged, disagreements are kept."""

from __future__ import annotations

from uuid import UUID, uuid4

from packages.research_engine.nodes.crosscheck import (
    candidate_pairs,
    cluster_duplicates,
    content_tokens,
    parse_verdict,
    similarity,
)


def ids(count: int) -> list[UUID]:
    return [uuid4() for _ in range(count)]


def test_numbers_survive_tokenization_because_a_changed_figure_is_the_signal() -> None:
    assert {"42", "latency"} <= content_tokens("Latency fell by 42% with RAG.")


def test_common_words_are_ignored() -> None:
    assert content_tokens("The system was also faster than that") == {"system", "faster"}


def test_similarity_is_symmetric() -> None:
    left = content_tokens("RAG reduced hallucinations by 42 percent")
    right = content_tokens("hallucinations fell 42 percent with RAG")
    assert similarity(left, right) == similarity(right, left)


def test_same_claim_in_different_words_is_marked_as_a_duplicate() -> None:
    first, second = ids(2)
    mapping = cluster_duplicates(
        [
            (first, "RAG reduced hallucination rates by 42% in the internal evaluation"),
            (second, "RAG reduced hallucination rates by 42% in an internal evaluation"),
        ]
    )

    assert mapping == {second: first}


def test_unrelated_claims_are_not_duplicates() -> None:
    first, second = ids(2)
    mapping = cluster_duplicates(
        [
            (first, "RAG reduced hallucination rates by 42% in the internal evaluation"),
            (second, "Index freshness was the hardest part to keep correct"),
        ]
    )

    assert mapping == {}


def test_plural_and_singular_are_the_same_word() -> None:
    assert content_tokens("hallucinations") == content_tokens("hallucination")


def test_paraphrased_claim_is_still_grouped() -> None:
    first, second = ids(2)
    mapping = cluster_duplicates(
        [
            (first, "RAG reduced hallucination rates by 42% in the production evaluation"),
            (second, "RAG cut hallucination rates by 42% in production evaluations"),
        ]
    )

    assert mapping == {second: first}


def test_canonical_claim_is_the_one_given_first() -> None:
    canonical, copy = ids(2)
    mapping = cluster_duplicates(
        [
            (canonical, "Retrieval quality decides how good a RAG system is"),
            (copy, "Retrieval quality decides how good the RAG system is"),
        ]
    )

    assert mapping == {copy: canonical}


def test_pairs_skip_the_same_source_and_duplicates() -> None:
    first, second, third = ids(3)
    source_a, source_b = uuid4(), uuid4()
    rows = [
        (first, source_a, "RAG cut latency by 75% using extractive snippets"),
        (second, source_a, "RAG cut latency by 75% using extractive snippets today"),
        (third, source_b, "RAG added 120 ms of latency per query"),
    ]

    pairs = candidate_pairs(rows, {second: first}, limit=10)

    # Same source (a) and the duplicate pair are both out; only a↔b is worth a model call.
    assert pairs == [(0, 2, similarity(content_tokens(rows[0][2]), content_tokens(rows[2][2])))]


def test_pair_limit_is_respected() -> None:
    source_a, source_b = uuid4(), uuid4()
    rows = [
        (uuid4(), source_a, f"RAG retrieval latency measured at 120 ms per query run {i}")
        for i in range(4)
    ] + [(uuid4(), source_b, "RAG retrieval latency measured at 240 ms per query")]

    assert len(candidate_pairs(rows, {}, limit=2)) == 2


def test_verdict_is_parsed_and_unknown_verdicts_are_dropped() -> None:
    assert parse_verdict('{"verdict": "contradiction", "note": "one says up, one says down"}') == (
        "contradiction",
        "one says up, one says down",
    )
    assert parse_verdict('{"verdict": "probably", "note": "x"}') is None


def test_truncated_verdict_is_still_usable() -> None:
    raw = '{"verdict": "contradiction", "note": "the numbers disagree so these cannot both be true'
    parsed = parse_verdict(raw)

    assert parsed is not None
    assert parsed[0] == "contradiction"


def test_no_verdict_in_plain_prose() -> None:
    assert parse_verdict("These two claims look different to me.") is None
