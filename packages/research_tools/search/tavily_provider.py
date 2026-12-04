"""Tavily implementation of `SearchProvider`.

Thin on purpose: call the API, normalize the payload, map failures onto two buckets — retryable
(rate limit, timeout, 5xx) and permanent (bad key, bad request). Retrying a bad key forever just
burns the job's wall-clock budget.
"""

from __future__ import annotations

from datetime import date, datetime
from typing import Any

from tavily import AsyncTavilyClient

from packages.research_tools.interfaces.search import (
    SearchProvider,
    SearchProviderError,
    SearchResult,
)

RETRYABLE_MARKERS = ("429", "rate limit", "timeout", "timed out", "502", "503", "504")
PERMANENT_MARKERS = ("401", "403", "unauthorized", "invalid api key", "forbidden")


def _parse_date(value: Any) -> date | None:
    """Providers sometimes return a date, sometimes a full timestamp, sometimes nothing."""
    if not value or not isinstance(value, str):
        return None
    text = value.strip()
    for pattern in ("%Y-%m-%d", "%Y-%m-%dT%H:%M:%S", "%Y-%m-%d %H:%M:%S"):
        try:
            return datetime.strptime(text[: len(pattern) + 2].strip(), pattern).date()
        except ValueError:
            continue
    try:
        return datetime.fromisoformat(text.replace("Z", "+00:00")).date()
    except ValueError:
        return None


class TavilySearchProvider(SearchProvider):
    name = "tavily"

    def __init__(self, api_key: str, *, search_depth: str = "advanced") -> None:
        if not api_key:
            raise SearchProviderError("SEARCH_API_KEY is not configured", retryable=False)
        self._client = AsyncTavilyClient(api_key=api_key)
        self._search_depth = search_depth

    async def search(
        self,
        query: str,
        *,
        max_results: int = 5,
        include_domains: list[str] | None = None,
        exclude_domains: list[str] | None = None,
    ) -> list[SearchResult]:
        params: dict[str, Any] = {
            "query": query,
            "search_depth": self._search_depth,
            "max_results": max_results,
            "include_answer": False,
            "include_raw_content": False,
        }
        if include_domains:
            params["include_domains"] = include_domains
        if exclude_domains:
            params["exclude_domains"] = exclude_domains

        try:
            payload = await self._client.search(**params)
        except Exception as exc:  # noqa: BLE001 - SDK raises bare exceptions
            raise self._as_provider_error(exc) from exc

        results: list[SearchResult] = []
        for item in payload.get("results", []) or []:
            url = (item.get("url") or "").strip()
            if not url:
                continue
            results.append(
                SearchResult(
                    title=(item.get("title") or "").strip(),
                    url=url,
                    snippet=(item.get("content") or "").strip(),
                    score=item.get("score"),
                    published_date=_parse_date(item.get("published_date")),
                    raw={"provider": self.name, "score": item.get("score")},
                )
            )
        return results

    @staticmethod
    def _as_provider_error(exc: Exception) -> SearchProviderError:
        message = str(exc)
        lowered = message.lower()
        if any(marker in lowered for marker in PERMANENT_MARKERS):
            return SearchProviderError("search provider rejected the credentials", retryable=False)
        if any(marker in lowered for marker in RETRYABLE_MARKERS):
            return SearchProviderError(
                "search provider is rate limited or unavailable", retryable=True
            )
        return SearchProviderError("search provider call failed", retryable=True)
