"""SSRF guard tests: every blocked target from `docs/security.md` gets a case here."""

from __future__ import annotations

import pytest

from packages.research_tools.retrieval.url_guard import (
    BlockedTarget,
    ensure_public,
    parse_target,
    resolve_redirect,
)


@pytest.mark.parametrize(
    "url",
    [
        "file:///etc/passwd",
        "ftp://example.com/x",
        "gopher://example.com:70/_x",
        "data:text/html,<h1>x</h1>",
        "javascript:alert(1)",
        "http://localhost/",
        "http://localhost:5432/",
        "http://foo.localhost/",
        "http://metadata.google.internal/computeMetadata/v1/",
        "http://127.0.0.1/",
        "http://127.1.2.3:8000/",
        "http://169.254.169.254/latest/meta-data/iam/",
        "http://10.0.0.5/",
        "http://172.16.4.1/",
        "http://192.168.1.1/",
        "http://100.100.100.200/",
        "http://[::1]/",
        "http://[fe80::1]/",
        "http://[fd00::1]/",
        "http://user:pass@example.com/",
        "http://example.com\\@169.254.169.254/",
        "http://example.com/a b",
    ],
)
def test_blocked_targets_are_rejected(url: str) -> None:
    with pytest.raises(BlockedTarget):
        parse_target(url)


def test_public_url_passes_and_is_normalized() -> None:
    target = parse_target("HTTPS://Example.com/Post?x=1#frag")

    assert target.host == "example.com"
    assert target.port == 443
    assert target.url == "https://example.com/Post?x=1"


def test_port_defaults_are_scheme_aware() -> None:
    assert parse_target("http://example.com/").port == 80
    assert parse_target("https://example.com/").port == 443


def test_one_private_answer_blocks_the_whole_host() -> None:
    """The classic DNS-rebinding set-up: a public A record plus a private one."""
    with pytest.raises(BlockedTarget):
        ensure_public("rebind.example", ["93.184.216.34", "127.0.0.1"])


def test_all_public_answers_are_allowed() -> None:
    assert ensure_public("example.com", ["93.184.216.34", "93.184.216.34"]) == ("93.184.216.34",)


def test_empty_answer_is_not_silently_allowed() -> None:
    with pytest.raises(BlockedTarget):
        ensure_public("example.com", [])


def test_redirect_is_revalidated_not_just_joined() -> None:
    assert (
        resolve_redirect("https://example.com/a", "/b")
        == "https://example.com/b"
    )
    with pytest.raises(BlockedTarget):
        resolve_redirect("https://example.com/a", "http://169.254.169.254/")
