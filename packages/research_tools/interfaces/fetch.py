"""Page fetcher contract.

The fetch node does not call `httpx` directly. It asks for a `FetchedPage` and gets either
extracted text plus metadata, or a `FetchError` that says *why* it failed. The reason matters: a
paywall and a dead link are both "no text", but only one of them deserves a retry.

The fetcher is also the only place allowed to make an outbound request to an arbitrary URL, which is
why the SSRF guard lives behind this interface rather than in a node.
"""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass
from datetime import date
from typing import Literal

FetchFailureReason = Literal["blocked", "failed", "paywalled"]


@dataclass(frozen=True, slots=True)
class FetchedPage:
    """Extracted page text plus the metadata we only trust when the page itself states it."""

    url: str  # final URL after redirects, not the URL we asked for
    title: str | None
    text: str
    content_type: str | None = None
    author: str | None = None
    published_date: date | None = None


class FetchError(RuntimeError):
    """Fetch or extraction failed. `reason` maps straight onto `sources.extraction_status`."""

    def __init__(self, message: str, *, reason: FetchFailureReason = "failed") -> None:
        super().__init__(message)
        self.reason: FetchFailureReason = reason


class PageFetcher(ABC):
    name: str

    @abstractmethod
    async def fetch(self, url: str) -> FetchedPage:
        """Return extracted page text; raise `FetchError` instead of returning empty text."""
