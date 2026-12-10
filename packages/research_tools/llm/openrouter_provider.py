"""OpenRouter (OpenAI-compatible) implementation of `LLMProvider`.

One provider class, one base URL: OpenRouter and any OpenAI-compatible endpoint both speak
`/chat/completions`, so the model name is configuration, not code.

Rate limits are handled here, not in the pipeline: a free model under concurrent calls answers 429
for a few seconds at a time, and that must not turn a half-researched job into a failed row. The SDK
retries are switched off so there is exactly one retry policy, with a long enough backoff to outlast
a provider window. The other 429 — "today's free requests are gone" — cannot be waited out, so it
becomes one honest message instead of five pointless attempts.
"""

from __future__ import annotations

import asyncio
import random
from datetime import UTC, datetime

from langchain_core.messages import HumanMessage, SystemMessage
from langchain_openai import ChatOpenAI
from pydantic import SecretStr

from packages.research_tools.interfaces.llm import LLMProvider, LLMProviderError, UsageCallback

DEFAULT_BASE_URL = "https://openrouter.ai/api/v1"

# A 429 that says "you used today's free requests" is not a burst: waiting seconds cannot fix it.
DAILY_QUOTA_MARKERS = ("free-models-per-day", "openrouter_free_tier_daily", "per day")

# How far one call may grow its output budget while a reasoning model keeps thinking.
OUTPUT_TOKEN_CEILING = 8_000


class OpenAICompatibleLLM(LLMProvider):
    def __init__(
        self,
        api_key: str,
        *,
        model: str,
        base_url: str | None = DEFAULT_BASE_URL,
        name: str = "openrouter",
        timeout_seconds: float = 120.0,
        max_attempts: int = 5,
        retry_base_seconds: float = 2.0,
        retry_max_seconds: float = 30.0,
        on_usage: UsageCallback | None = None,
    ) -> None:
        if not api_key:
            raise LLMProviderError("LLM_API_KEY is not configured", retryable=False)
        self.name = name
        self.model = model
        self._on_usage = on_usage
        self._max_attempts = max(1, max_attempts)
        self._retry_base_seconds = max(0.0, retry_base_seconds)
        self._retry_max_seconds = max(0.0, retry_max_seconds)
        self._client = ChatOpenAI(
            model=model,
            api_key=SecretStr(api_key),
            base_url=base_url or None,
            timeout=timeout_seconds,
            # Our loop below is the only retry policy: two stacked policies double the wait and
            # hide which one gave up.
            max_retries=0,
        )

    async def complete(self, *, system: str, prompt: str, max_tokens: int = 2000) -> str:
        for attempt in range(1, self._max_attempts + 1):
            try:
                return await self._call(system=system, prompt=prompt, max_tokens=max_tokens)
            except LLMProviderError as exc:
                if not exc.retryable or attempt == self._max_attempts:
                    if attempt == 1:
                        raise
                    raise LLMProviderError(
                        f"{exc} (gave up after {attempt} attempts)", retryable=exc.retryable
                    ) from exc
                await asyncio.sleep(self._delay(attempt, exc.retry_after))
        raise LLMProviderError("model call failed", retryable=True)  # pragma: no cover

    def _delay(self, attempt: int, retry_after: float | None) -> float:
        """`Retry-After` wins when the provider sends one, else exponential backoff with jitter.

        Jitter matters because a job calls this with several sources in parallel: without it every
        worker wakes at the same second and walks straight back into the same rate limit.
        """
        if retry_after is not None:
            return min(self._retry_max_seconds, max(0.0, retry_after))
        backoff = self._retry_base_seconds * (2 ** (attempt - 1))
        capped = min(self._retry_max_seconds, backoff)
        return float(capped + random.uniform(0, capped * 0.25))

    async def _call(self, *, system: str, prompt: str, max_tokens: int) -> str:
        budget = max_tokens
        while True:
            response = await self._invoke(system=system, prompt=prompt, max_tokens=budget)
            # Tokens are billed even when the answer never arrives, so this comes first.
            await self._report_usage(response)
            text = _response_text(response)
            if text:
                return text

            # A reasoning model can spend the whole budget thinking and write nothing. One retry
            # with double the room beats failing a page that had a perfectly good answer in it;
            # the ceiling stops that doubling from becoming an unbounded spend.
            finish = _finish_reason(response)
            if finish == "length" and budget < OUTPUT_TOKEN_CEILING:
                budget = min(OUTPUT_TOKEN_CEILING, budget * 2)
                continue
            detail = ""
            if finish == "length":
                detail = " (the model used its whole output budget on reasoning)"
            raise LLMProviderError(f"model returned an empty response{detail}", retryable=True)

    async def _invoke(self, *, system: str, prompt: str, max_tokens: int) -> object:
        try:
            response = await self._client.ainvoke(
                [SystemMessage(content=system), HumanMessage(content=prompt)],
                max_tokens=max_tokens,
            )
        except Exception as exc:  # noqa: BLE001 - vendor exceptions are not our contract
            # The status code is the difference between "retry" and "your model name is gone", so it
            # is kept in the message. The vendor body (and any key echo in it) is not.
            code = getattr(exc, "status_code", None)
            failed = getattr(exc, "response", None)
            quota = _daily_quota_message(failed, self.name)
            if quota:
                raise LLMProviderError(quota, retryable=False) from exc
            permanent = code in (401, 403, 404) or "invalid api key" in str(exc).lower()
            message = f"model call failed (HTTP {code})" if code else "model call failed"
            raise LLMProviderError(
                message,
                retryable=not permanent,
                retry_after=_retry_after(failed),
            ) from exc

        return response

    async def _report_usage(self, response: object) -> None:
        """Hand the vendor's token counts to the caller.

        Usage rows are bookkeeping: a metering failure must never turn a finished model call into a
        failed one, so nothing here is allowed to raise.
        """
        if self._on_usage is None:
            return
        usage = getattr(response, "usage_metadata", None) or {}
        try:
            await self._on_usage(
                int(usage.get("input_tokens") or 0), int(usage.get("output_tokens") or 0)
            )
        except Exception:  # noqa: BLE001 - a lost usage row is not a failed research job
            return


def _response_text(response: object) -> str:
    content = getattr(response, "content", "")
    if isinstance(content, list):  # some providers return content blocks
        content = "".join(
            part.get("text", "") if isinstance(part, dict) else str(part) for part in content
        )
    return str(content).strip()


def _finish_reason(response: object) -> str | None:
    metadata = getattr(response, "response_metadata", None) or {}
    reason = metadata.get("finish_reason") if isinstance(metadata, dict) else None
    return str(reason) if reason else None


def _daily_quota_message(response: object | None, provider: str = "openrouter") -> str | None:
    """A clear, actionable sentence when the free daily budget is gone, else None.

    Retrying this is pointless and the raw `HTTP 429` tells the user nothing, so the wait deadline
    from the provider is turned into something a person can act on.
    """
    if response is None:
        return None
    try:
        body = str(getattr(response, "text", "") or "").lower()
    except Exception:  # noqa: BLE001 - body is a vendor detail, not a contract
        return None
    if not any(marker in body for marker in DAILY_QUOTA_MARKERS):
        return None
    reset = _header(response, "x-ratelimit-reset")
    when = ""
    if reset:
        try:
            moment = datetime.fromtimestamp(float(reset) / 1000, tz=UTC)
            when = f"; resets {moment:%Y-%m-%d %H:%M} UTC"
        except (TypeError, ValueError):
            when = ""
    return (
        f"daily free-model limit reached{when} ({provider} quota: add credits or switch LLM_MODEL)"
    )


def _header(response: object | None, name: str) -> str | None:
    headers = getattr(response, "headers", None)
    if not headers:
        return None
    try:
        value = headers.get(name)
    except Exception:  # noqa: BLE001 - headers are a vendor detail, a miss just means no value
        return None
    return None if value is None else str(value)


def _retry_after(response: object | None) -> float | None:
    """Seconds from a `Retry-After` header, if the failed call carried a usable one."""
    value = _header(response, "retry-after")
    if value is None:
        return None
    try:
        return float(str(value).strip())
    except ValueError:
        return None
