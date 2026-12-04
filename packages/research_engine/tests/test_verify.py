"""Verification: a model verdict may never overrule the page it is judging."""

from __future__ import annotations

from packages.research_engine.nodes.verify import (
    apply_grounding,
    quote_in_page,
    unmatched_numbers,
)
from packages.research_engine.parsing import extract_verifications

PAGE = (
    "Retrieval-augmented generation reduced hallucination rates by 42% in the 2024 internal "
    "evaluation. The system also added 120 ms of latency per query on average."
)


def test_quote_found_in_page_ignoring_spacing_and_quotes() -> None:
    page = "The report says \u201ctrust is earned\u201d in every deployment."
    assert quote_in_page('The report says "trust is earned" in every deployment.', page)


def test_quote_that_left_the_page_is_not_found() -> None:
    assert not quote_in_page("RAG cut hallucinations almost in half", PAGE)


def test_number_missing_from_the_quote_is_flagged() -> None:
    assert unmatched_numbers(
        "RAG cut hallucinations by 42% and gave a 3x speedup",
        "reduced hallucination rates by 42%",
    ) == ["3"]


def test_claim_numbers_present_in_quote_are_not_flagged() -> None:
    assert (
        unmatched_numbers(
            "Hallucinations fell 42% in 2024",
            "Retrieval-augmented generation reduced hallucination rates by 42% in the 2024",
        )
        == []
    )


def test_missing_quote_means_unsupported_whatever_the_model_said() -> None:
    assert apply_grounding("supported", quote_found=False, missing_numbers=[]) == "unsupported"


def test_model_supported_is_downgraded_when_the_claim_adds_a_number() -> None:
    assert (
        apply_grounding("supported", quote_found=True, missing_numbers=["3"])
        == "partially_supported"
    )


def test_unknown_or_missing_model_status_stays_unverified() -> None:
    assert apply_grounding(None, quote_found=True, missing_numbers=[]) == "unverified"
    assert apply_grounding("probably true", quote_found=True, missing_numbers=[]) == "unverified"


def test_valid_verdicts_pass_through() -> None:
    for status in ("supported", "partially_supported", "contradicted", "unsupported"):
        assert apply_grounding(status, quote_found=True, missing_numbers=[]) == status


def test_verifier_output_is_parsed_by_index() -> None:
    raw = (
        '{"verifications": [{"index": 1, "status": "supported", "reason": "quote says it"}, '
        '{"index": 2, "status": "contradicted", "reason": "page says otherwise"}]}'
    )

    verdicts = extract_verifications(raw)

    assert verdicts[1]["status"] == "supported"
    assert verdicts[2]["status"] == "contradicted"


def test_truncated_verifier_output_keeps_finished_verdicts() -> None:
    raw = (
        '{"verifications": [{"index": 1, "status": "supported", "reason": "fine"}, '
        '{"index": 2, "status": "partial'
    )

    assert extract_verifications(raw)[1]["status"] == "supported"


def test_garbage_verifier_output_yields_no_verdicts() -> None:
    assert extract_verifications("I could not verify these claims.") == {}
