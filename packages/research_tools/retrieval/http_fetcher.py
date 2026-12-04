"""HTTP implementation of `PageFetcher`: guarded fetch, size cap, main-text extraction.

The interesting decisions:

- `follow_redirects=False` on purpose. httpx would follow a `302` to `http://169.254.169.254/`
  happily; here every hop is re-validated by `url_guard` before the next request is made.
- the body is streamed and cut off at `max_bytes`, so one 400 MB video cannot exhaust the worker.
- `trust_env=False` so an operator's proxy variables cannot silently route research traffic.
- HTML parsing (trafilatura) is CPU work, so it runs in a thread instead of blocking the event loop.
"""

from __future__ import annotations

import asyncio
from datetime import date

import httpx
import trafilatura

from packages.research_tools.interfaces.fetch import FetchedPage, FetchError
from packages.research_tools.retrieval.url_guard import (
    BlockedTarget,
    parse_target,
    resolve_redirect,
    resolve_target,
)

REDIRECT_STATUSES = frozenset({301, 302, 303, 307, 308})
BLOCKED_STATUSES = frozenset({401, 403, 451})
PAYWALLED_STATUSES = frozenset({402})
ALLOWED_CONTENT_TYPES = ("text/html", "application/xhtml+xml", "text/plain")
MIN_TEXT_CHARS = 200

DEFAULT_USER_AGENT = (
    "ResearchPilotBot/0.1 (+https://researchpilot.example/bot; "
    "research crawler; respects robots.txt)"
)


def _parse_date(raw: str | None) -> date | None:
    if not raw:
        return None
    try:
        return date.fromisoformat(raw[:10])
    except ValueError:
        return None


def _extract_text(payload: bytes, url: str) -> tuple[str, dict[str, str | None]]:
    """trafilatura call, kept separate so it can be tested without a socket."""
    try:
        metadata = trafilatura.extract_metadata(payload, default_url=url)
        text = trafilatura.extract(
            payload,
            url=url,
            include_comments=False,
            include_tables=True,
            favor_precision=True,
        )
    except Exception as exc:  # noqa: BLE001 - a parser bug is an extraction failure, not a crash
        raise FetchError(f"html extraction failed ({type(exc).__name__})") from exc

    if not text or len(text.strip()) < MIN_TEXT_CHARS:
        raise FetchError("page had no extractable main text")

    fields: dict[str, str | None] = {
        "title": getattr(metadata, "title", None),
        "author": getattr(metadata, "author", None),
        "date": getattr(metadata, "date", None),
    }
    return text.strip(), fields


class HttpPageFetcher:
    """`PageFetcher` over httpx. One instance per worker process."""

    name = "http"

    def __init__(
        self,
        *,
        timeout_seconds: float = 10.0,
        max_bytes: int = 2_000_000,
        max_text_chars: int = 60_000,
        max_redirects: int = 5,
        user_agent: str = DEFAULT_USER_AGENT,
        client: httpx.AsyncClient | None = None,
    ) -> None:
        self._timeout = timeout_seconds
        self._max_bytes = max_bytes
        self._max_text_chars = max_text_chars
        self._max_redirects = max_redirects
        self._user_agent = user_agent
        self._client = client
        self._owns_client = client is None

    def _get_client(self) -> httpx.AsyncClient:
        if self._client is None:
            self._client = httpx.AsyncClient(
                timeout=httpx.Timeout(self._timeout),
                follow_redirects=False,
                trust_env=False,
                headers={"User-Agent": self._user_agent},
            )
        return self._client

    async def aclose(self) -> None:
        if self._client is not None and self._owns_client:
            await self._client.aclose()
            self._client = None

    async def fetch(self, url: str) -> FetchedPage:
        try:
            current = parse_target(url).url
        except BlockedTarget as exc:
            raise FetchError(str(exc), reason="blocked") from exc

        client = self._get_client()
        for _hop in range(self._max_redirects + 1):
            try:
                target = await resolve_target(current)
            except BlockedTarget as exc:
                # Includes DNS failures: treated as blocked so they are never retried in a loop.
                raise FetchError(str(exc), reason="blocked") from exc

            try:
                async with client.stream(
                    "GET",
                    target.url,
                    headers={"Accept": "text/html,application/xhtml+xml,text/plain;q=0.9"},
                ) as response:
                    if response.status_code in REDIRECT_STATUSES:
                        location = response.headers.get("location")
                        if not location:
                            raise FetchError("redirect without a location header")
                        try:
                            current = resolve_redirect(str(response.url), location)
                        except BlockedTarget as exc:
                            raise FetchError(str(exc), reason="blocked") from exc
                        continue

                    self._raise_for_status(response.status_code)

                    content_type = (response.headers.get("content-type") or "").split(";")[0]
                    if content_type and not content_type.strip().lower().startswith(
                        ALLOWED_CONTENT_TYPES
                    ):
                        raise FetchError(f"unsupported content type: {content_type.strip()}")

                    payload = await self._read_capped(response)
                    final_url = str(response.url)
            except httpx.TimeoutException as exc:
                raise FetchError("page fetch timed out") from exc
            except httpx.HTTPError as exc:
                raise FetchError(f"page fetch failed ({type(exc).__name__})") from exc

            text, fields = await asyncio.to_thread(_extract_text, payload, final_url)
            return FetchedPage(
                url=final_url,
                title=fields["title"],
                text=text[: self._max_text_chars],
                content_type=content_type or None,
                author=fields["author"],
                published_date=_parse_date(fields["date"]),
            )

        raise FetchError(f"too many redirects (> {self._max_redirects})")

    @staticmethod
    def _raise_for_status(status_code: int) -> None:
        if status_code in BLOCKED_STATUSES:
            raise FetchError(f"page refused the request (HTTP {status_code})", reason="blocked")
        if status_code in PAYWALLED_STATUSES:
            raise FetchError(f"page requires payment (HTTP {status_code})", reason="paywalled")
        if status_code >= 400:
            raise FetchError(f"page returned HTTP {status_code}")

    async def _read_capped(self, response: httpx.Response) -> bytes:
        chunks: list[bytes] = []
        total = 0
        async for chunk in response.aiter_bytes():
            total += len(chunk)
            if total > self._max_bytes:
                chunks.append(chunk[: len(chunk) - (total - self._max_bytes)])
                break
            chunks.append(chunk)
        return b"".join(chunks)
