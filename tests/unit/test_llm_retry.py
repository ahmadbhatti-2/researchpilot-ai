"""Retry behaviour of the LLM provider.

A 429 from a free model must wait and retry, not fail the job; a bad key must fail immediately.
"""

from __future__ import annotations

import types

import pytest

from packages.research_tools.interfaces.llm import LLMProviderError
from packages.research_tools.llm.openrouter_provider import OpenAICompatibleLLM, _retry_after


class _Boom(Exception):
    def __init__(
        self,
        status_code: int,
        retry_after: str | None = None,
        body: str = "",
        reset: str | None = None,
    ) -> None:
        super().__init__(body or "boom")
        self.status_code = status_code
        headers = {"retry-after": retry_after} if retry_after else {}
        if reset is not None:
            headers["x-ratelimit-reset"] = reset
        self.response = types.SimpleNamespace(headers=headers, text=body)


class _FakeClient:
    """Stands in for `ChatOpenAI`: raises the queued failures, then answers."""

    def __init__(self, failures: list[Exception], answer: str = "ok") -> None:
        self._failures = failures
        self._answer = answer
        self.calls = 0

    async def ainvoke(self, messages: object, max_tokens: int = 0) -> object:
        self.calls += 1
        if self._failures:
            raise self._failures.pop(0)
        return types.SimpleNamespace(content=self._answer)


def _provider(
    failures: list[Exception], *, max_attempts: int = 5, retry_max_seconds: float = 30.0
) -> tuple[OpenAICompatibleLLM, _FakeClient]:
    provider = OpenAICompatibleLLM(
        "test-key",
        model="test-model",
        max_attempts=max_attempts,
        retry_max_seconds=retry_max_seconds,
    )
    client = _FakeClient(failures)
    provider._client = client  # type: ignore[assignment]  # the vendor client is the seam
    return provider, client


def _capture_sleep(monkeypatch: pytest.MonkeyPatch) -> list[float]:
    delays: list[float] = []

    async def fake_sleep(seconds: float) -> None:
        delays.append(seconds)

    monkeypatch.setattr("asyncio.sleep", fake_sleep)
    return delays


async def test_rate_limit_is_retried_until_it_succeeds(monkeypatch: pytest.MonkeyPatch) -> None:
    delays = _capture_sleep(monkeypatch)
    provider, client = _provider([_Boom(429), _Boom(429)])

    assert await provider.complete(system="s", prompt="p") == "ok"
    assert client.calls == 3
    assert len(delays) == 2
    assert delays[1] > delays[0]  # exponential backoff, not a tight loop


async def test_retry_after_header_wins(monkeypatch: pytest.MonkeyPatch) -> None:
    delays = _capture_sleep(monkeypatch)
    provider, _client = _provider([_Boom(429, retry_after="7")])

    await provider.complete(system="s", prompt="p")
    assert delays == [7.0]


async def test_bad_key_is_not_retried(monkeypatch: pytest.MonkeyPatch) -> None:
    delays = _capture_sleep(monkeypatch)
    provider, client = _provider([_Boom(401)])

    with pytest.raises(LLMProviderError) as caught:
        await provider.complete(system="s", prompt="p")
    assert caught.value.retryable is False
    assert delays == []
    assert client.calls == 1


async def test_gives_up_after_max_attempts(monkeypatch: pytest.MonkeyPatch) -> None:
    delays = _capture_sleep(monkeypatch)
    provider, client = _provider([_Boom(429)] * 3, max_attempts=3, retry_max_seconds=1.0)

    with pytest.raises(LLMProviderError) as caught:
        await provider.complete(system="s", prompt="p")
    assert client.calls == 3
    assert len(delays) == 2
    assert all(delay <= 1.25 for delay in delays)  # cap plus jitter
    assert "gave up after 3 attempts" in str(caught.value)


async def test_daily_free_limit_fails_fast_with_a_usable_message(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Waiting cannot refill a daily budget, so one call and a sentence the user can act on."""
    delays = _capture_sleep(monkeypatch)
    provider, client = _provider(
        [
            _Boom(
                429,
                body='{"error":{"message":"Rate limit exceeded: free-models-per-day"}}',
                reset="1796083200000",
            )
        ]
    )

    with pytest.raises(LLMProviderError) as caught:
        await provider.complete(system="s", prompt="p")
    message = str(caught.value)
    assert caught.value.retryable is False
    assert delays == []
    assert client.calls == 1
    assert "daily free-model limit reached" in message
    assert "resets" in message
    assert "HTTP 429" not in message


class _BudgetClient:
    """Answers in order, remembering the `max_tokens` each call was given."""

    def __init__(self, replies: list[types.SimpleNamespace]) -> None:
        self._replies = replies
        self.budgets: list[int] = []

    async def ainvoke(self, messages: object, max_tokens: int = 0) -> object:
        self.budgets.append(max_tokens)
        return self._replies.pop(0)


def _reply(content: str, finish_reason: str, usage: dict[str, int] | None = None) -> object:
    return types.SimpleNamespace(
        content=content,
        response_metadata={"finish_reason": finish_reason},
        usage_metadata=usage,
    )


def _budget_provider(replies: list[object]) -> tuple[OpenAICompatibleLLM, _BudgetClient]:
    provider = OpenAICompatibleLLM("test-key", model="test-model")
    client = _BudgetClient(replies)  # type: ignore[arg-type]
    provider._client = client  # type: ignore[assignment]
    return provider, client


async def test_reasoning_that_ate_the_budget_is_retried_with_more_room() -> None:
    """A reasoning model can answer empty at `finish_reason=length`; that is worth one retry."""
    provider, client = _budget_provider([_reply("", "length"), _reply("{\"claims\": []}", "stop")])

    assert await provider.complete(system="s", prompt="p", max_tokens=1600) == '{"claims": []}'
    assert client.budgets == [1600, 3200]


async def test_output_budget_growth_stops_at_the_ceiling() -> None:
    provider, client = _budget_provider([_reply("", "length"), _reply("ok", "stop")])

    await provider.complete(system="s", prompt="p", max_tokens=6_000)
    assert client.budgets == [6_000, 8_000]


async def test_empty_answer_for_another_reason_is_not_retried_with_more_tokens() -> None:
    provider, client = _budget_provider([_reply("", "stop") for _ in range(5)])

    with pytest.raises(LLMProviderError) as caught:
        await provider.complete(system="s", prompt="p")
    assert caught.value.retryable is True
    # The retry loop runs again, but never guesses that a bigger budget would have helped.
    assert set(client.budgets) == {2000}


def test_retry_after_is_read_only_when_numeric() -> None:
    assert _retry_after(types.SimpleNamespace(headers={"retry-after": "12"})) == 12.0
    assert _retry_after(types.SimpleNamespace(headers={"retry-after": "Wed, 21 Oct"})) is None
    assert _retry_after(None) is None
