"""The evidence rule: a claim without a verbatim quote from the page is not evidence."""

from __future__ import annotations

from packages.research_engine.nodes.evidence import (
    excerpt_supported,
    normalize_for_match,
    validate_claims,
    verbatim_quote,
)
from packages.research_engine.parsing import extract_claims

PAGE = (
    "Retrieval-augmented generation reduced hallucination rates by 42% in the 2024 internal "
    "evaluation. The system also added 120 ms of latency per query on average. "
    "Teams reported that index freshness was the hardest part to keep correct."
)


def test_exact_quote_is_supported() -> None:
    assert excerpt_supported(
        "Retrieval-augmented generation reduced hallucination rates by 42%", PAGE
    )


def test_whitespace_and_curly_quotes_do_not_fail_the_match() -> None:
    page = "The report says \u201ctrust is earned\u201d in every deployment, not assumed at launch."
    assert excerpt_supported("The report says \"trust is earned\" in every\n deployment", page)


def test_paraphrase_is_not_a_verbatim_quote() -> None:
    assert not excerpt_supported(
        "RAG cut hallucinations almost in half during an internal test", PAGE
    )


def test_paraphrase_falls_back_to_the_pages_own_sentence() -> None:
    quote = verbatim_quote(
        "RAG cut hallucination rates by 42 percent in the 2024 internal evaluation", PAGE
    )

    # The stored quote is the page's sentence, never the model's rewrite.
    assert quote == (
        "Retrieval-augmented generation reduced hallucination rates by 42% in the 2024 internal "
        "evaluation."
    )


def test_quote_from_a_long_paragraph_is_found() -> None:
    """A punctuation-free block is one "sentence" over the length cap; a window of it is still a
    verbatim quote, so the page must not be dropped."""
    paragraph = " ".join(
        f"Section {i} covers the deployment notes for the governed retrieval pipeline in detail"
        for i in range(18)
    )

    quote = verbatim_quote(
        "Section 12 covers the deployment notes for the governed retrieval pipeline", paragraph
    )

    assert quote is not None
    assert quote in paragraph
    assert len(quote) <= 600


def test_unrelated_excerpt_has_no_fallback() -> None:
    assert verbatim_quote("Kubernetes autoscaling reduced our cloud bill by half", PAGE) is None


def test_fallback_will_not_drop_a_statistic() -> None:
    page = (
        "The root cause in most enterprise deployments is ungoverned retrieval data."
        " RAG on governed data achieved 85-92% retrieval accuracy."
    )

    quote = verbatim_quote(
        "RAG on governed data achieves 85-92% retrieval accuracy versus 45-60% elsewhere", page
    )

    assert quote == "RAG on governed data achieved 85-92% retrieval accuracy."
    assert verbatim_quote(
        "RAG on governed data achieves 93-97% retrieval accuracy versus 45-60% elsewhere", page
    ) is None


def test_too_short_excerpt_is_rejected() -> None:
    assert not excerpt_supported("latency", PAGE)


def test_claims_without_support_are_dropped() -> None:
    raw = [
        {
            "claim": "RAG cut hallucinations by 42%.",
            "excerpt": "reduced hallucination rates by 42% in the 2024 internal evaluation",
            "evidence_type": "direct",
            "topic": "benefits",
        },
        {
            "claim": "RAG is cheaper than fine-tuning.",
            "excerpt": "RAG is always cheaper than fine-tuning a model of the same size",
            "evidence_type": "direct",
        },
    ]

    kept = validate_claims(raw, PAGE, limit=5)

    assert [item["claim"] for item in kept] == ["RAG cut hallucinations by 42%."]
    assert kept[0]["evidence_type"] == "direct"


def test_duplicate_claims_and_unknown_types_are_normalized() -> None:
    excerpt = "index freshness was the hardest part to keep correct"
    raw = [
        {"claim": "Freshness is hard.", "excerpt": excerpt, "evidence_type": "guess"},
        {"claim": "freshness   is hard.", "excerpt": excerpt, "evidence_type": "direct"},
    ]

    kept = validate_claims(raw, PAGE, limit=5)

    assert len(kept) == 1
    assert kept[0]["evidence_type"] == "contextual"


def test_limit_is_respected() -> None:
    raw = [
        {"claim": f"Claim {i}", "excerpt": "index freshness was the hardest part to keep correct"}
        for i in range(10)
    ]
    assert len(validate_claims(raw, PAGE, limit=3)) == 3


def test_truncated_json_is_salvaged_instead_of_thrown_away() -> None:
    """A model that hits its token cap mid-object still yields the claims it finished."""
    truncated = (
        '{"claims": [{"claim": "A", "excerpt": "first quote here", "evidence_type": "direct"}, '
        '{"claim": "B", "excerpt": "second quote that got cut'
    )

    claims = extract_claims(truncated)

    assert [item["claim"] for item in claims] == ["A"]


def test_normalizer_is_case_and_space_insensitive() -> None:
    assert normalize_for_match("  A\tB\n C ") == "a b c"
