"""Provider factories.

The engine receives ready-made providers; it never reads env vars or picks a vendor itself. Adding a
provider means teaching this module one more branch, nothing else.
"""

from __future__ import annotations

from packages.research_tools.interfaces.llm import LLMProvider, LLMProviderError, UsageCallback
from packages.research_tools.interfaces.search import SearchProvider, SearchProviderError
from packages.research_tools.llm.openrouter_provider import OpenAICompatibleLLM
from packages.research_tools.retrieval.http_fetcher import HttpPageFetcher
from packages.research_tools.search.tavily_provider import TavilySearchProvider


def build_search_provider(name: str, api_key: str | None) -> SearchProvider:
    normalized = (name or "tavily").strip().lower()
    if normalized == "tavily":
        if not api_key:
            raise SearchProviderError("SEARCH_API_KEY is not configured", retryable=False)
        return TavilySearchProvider(api_key)
    raise SearchProviderError(f"unsupported search provider: {normalized}", retryable=False)


def build_page_fetcher(
    *,
    timeout_seconds: float = 12.0,
    max_bytes: int = 2_000_000,
    max_text_chars: int = 60_000,
    max_redirects: int = 5,
) -> HttpPageFetcher:
    """Only one fetcher implementation exists, and it always goes through the SSRF guard."""
    return HttpPageFetcher(
        timeout_seconds=timeout_seconds,
        max_bytes=max_bytes,
        max_text_chars=max_text_chars,
        max_redirects=max_redirects,
    )


# Endpoints that speak `/chat/completions`; the model name stays configuration.
OPENAI_COMPATIBLE_BASE_URLS = {
    "openrouter": "https://openrouter.ai/api/v1",
    "groq": "https://api.groq.com/openai/v1",
}


def build_llm_provider(
    provider: str,
    api_key: str | None,
    *,
    model: str,
    base_url: str | None = None,
    max_attempts: int = 5,
    retry_base_seconds: float = 2.0,
    retry_max_seconds: float = 30.0,
    on_usage: UsageCallback | None = None,
) -> LLMProvider:
    normalized = (provider or "openrouter").strip().lower()
    if normalized in {"openrouter", "groq", "openai", "openai-compatible"}:
        if not api_key:
            raise LLMProviderError("LLM_API_KEY is not configured", retryable=False)
        return OpenAICompatibleLLM(
            api_key,
            model=model,
            base_url=base_url or OPENAI_COMPATIBLE_BASE_URLS.get(normalized),
            name=normalized,
            max_attempts=max_attempts,
            retry_base_seconds=retry_base_seconds,
            retry_max_seconds=retry_max_seconds,
            on_usage=on_usage,
        )
    raise LLMProviderError(f"unsupported llm provider: {normalized}", retryable=False)
