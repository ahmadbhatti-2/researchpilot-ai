"""Duplicate removal decisions live here, so they are tested here."""

from __future__ import annotations

import pytest

from packages.research_tools.deduplication.urls import canonicalize_url, domain_of


def test_tracking_params_fragment_and_www_are_stripped() -> None:
    assert (
        canonicalize_url("https://WWW.Example.com/Post/?utm_source=x&id=7#section")
        == "https://example.com/Post?id=7"
    )


def test_two_links_to_the_same_article_collapse_to_one_key() -> None:
    first = canonicalize_url("http://example.com/a/b/?fbclid=123")
    second = canonicalize_url("https://www.example.com/a/b")

    assert first == second


def test_domain_drops_www() -> None:
    assert domain_of("https://www.example.com/x") == "example.com"


@pytest.mark.parametrize("bad", ["", "not-a-url", "ftp://example.com/x", "/relative"])
def test_non_http_urls_are_rejected(bad: str) -> None:
    with pytest.raises(ValueError):
        canonicalize_url(bad)
