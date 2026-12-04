"""LLM provider contract.

Same reason as the search interface: vendor SDKs stay inside `research_tools/`, so the engine can be
tested with a fake model and the vendor can be replaced without editing prompts.
"""

from __future__ import annotations

from abc import ABC, abstractmethod
from collections.abc import Awaitable, Callable

# Called with (input_tokens, output_tokens) after a successful call, when the vendor reported them.
# The engine never writes usage itself; that keeps vendor token counts out of the pipeline.
UsageCallback = Callable[[int, int], Awaitable[None]]


class LLMProviderError(RuntimeError):
    def __init__(
        self, message: str, *, retryable: bool = False, retry_after: float | None = None
    ) -> None:
        super().__init__(message)
        self.retryable = retryable
        # Seconds the provider asked us to wait (`Retry-After`), when it said so.
        self.retry_after = retry_after


class LLMProvider(ABC):
    name: str

    @abstractmethod
    async def complete(self, *, system: str, prompt: str, max_tokens: int = 2000) -> str:
        """Single-turn completion. Returns text; raises `LLMProviderError` on failure."""
