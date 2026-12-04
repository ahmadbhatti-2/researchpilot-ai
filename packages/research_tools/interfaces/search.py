"""Search provider contract.

The engine depends on this ABC, never on Tavily's SDK. Swapping providers (or adding a second one
for failover) must not touch a single graph node.
"""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from datetime import date
from typing import Any


@dataclass(frozen=True, slots=True)
class SearchResult:
    """One candidate source, normalized. Missing fields stay `None` — never guessed."""

    title: str
    url: str
    snippet: str
    score: float | None = None
    published_date: date | None = None
    raw: dict[str, Any] = field(default_factory=dict, compare=False)


class SearchProviderError(RuntimeError):
    """Provider failed. `retryable` tells the queue whether trying again can help."""

    def __init__(self, message: str, *, retryable: bool = False) -> None:
        super().__init__(message)
        self.retryable = retryable


class SearchProvider(ABC):
    name: str

    @abstractmethod
    async def search(
        self,
        query: str,
        *,
        max_results: int = 5,
        include_domains: list[str] | None = None,
        exclude_domains: list[str] | None = None,
    ) -> list[SearchResult]:
        """Return candidate results. Must raise `SearchProviderError` instead of inventing data."""
