"""Usage metering: the usage page has to see every call a job made.

These run without a database: the meter only needs something with a `session()` context manager, and
one failing write must not be allowed to fail the job.
"""

from __future__ import annotations

import types
from contextlib import asynccontextmanager
from uuid import uuid4

from packages.research_tools.interfaces.search import SearchProvider, SearchResult
from packages.research_tools.llm.openrouter_provider import OpenAICompatibleLLM
from packages.shared.metering import MeteredSearch, UsageMeter, meter_job


class _FakeDatabase:
    """Collects the rows the meter would have inserted."""

    def __init__(self, *, fail: bool = False) -> None:
        self.rows: list[object] = []
        self._fail = fail

    @asynccontextmanager
    async def session(self):  # noqa: ANN201 - mirrors `Database.session()`
        rows, fail = self.rows, self._fail

        class _Session:
            def add(self, row: object) -> None:
                if fail:
                    raise RuntimeError("database is gone")
                rows.append(row)

            async def commit(self) -> None:
                return None

        yield _Session()


def _meter(database: _FakeDatabase, **prices: float) -> UsageMeter:
    return UsageMeter(database, **prices)  # type: ignore[arg-type]  # only `session()` is used


async def test_call_outside_a_job_is_not_billed() -> None:
    database = _FakeDatabase()

    await _meter(database).record(provider="openrouter", operation="llm.complete", input_usage=10)

    assert database.rows == []


async def test_call_inside_a_job_names_its_workspace_and_job() -> None:
    database = _FakeDatabase()
    workspace_id, job_id = uuid4(), uuid4()
    meter = _meter(database)

    with meter_job(workspace_id, job_id):
        await meter.record_llm("openrouter", 120, 40)

    assert len(database.rows) == 1
    row = database.rows[0]
    assert (row.workspace_id, row.research_job_id) == (workspace_id, job_id)  # type: ignore[attr-defined]
    assert (row.input_usage, row.output_usage) == (120, 40)  # type: ignore[attr-defined]
    assert row.operation == "llm.complete"  # type: ignore[attr-defined]


async def test_cost_comes_from_the_configured_price() -> None:
    database = _FakeDatabase()
    meter = _meter(database, input_price_per_million=2.0, output_price_per_million=8.0)

    with meter_job(uuid4(), uuid4()):
        await meter.record_llm("openrouter", 1_000_000, 1_000_000)

    assert float(database.rows[0].estimated_cost) == 10.0  # type: ignore[attr-defined]


async def test_a_broken_database_does_not_raise() -> None:
    meter = _meter(_FakeDatabase(fail=True))

    with meter_job(uuid4(), uuid4()):
        await meter.record_llm("openrouter", 10, 5)  # no exception escapes


async def test_scope_is_cleared_after_the_job() -> None:
    database = _FakeDatabase()
    meter = _meter(database)

    with meter_job(uuid4(), uuid4()):
        pass
    await meter.record_llm("openrouter", 10, 5)

    assert database.rows == []


class _FakeSearch(SearchProvider):
    name = "tavily"

    async def search(self, query: str, **_: object) -> list[SearchResult]:
        return [SearchResult(title="t", url="https://example.com", snippet="s")]


async def test_search_records_one_search_and_returns_the_results() -> None:
    database = _FakeDatabase()

    with meter_job(uuid4(), uuid4()):
        results = await MeteredSearch(_FakeSearch(), _meter(database)).search("q")

    assert [result.url for result in results] == ["https://example.com"]
    assert len(database.rows) == 1
    assert database.rows[0].search_count == 1  # type: ignore[attr-defined]
    assert database.rows[0].provider == "tavily"  # type: ignore[attr-defined]


class _FakeClient:
    def __init__(self, usage: dict[str, int] | None) -> None:
        self._usage = usage

    async def ainvoke(self, messages: object, max_tokens: int = 0) -> object:
        return types.SimpleNamespace(content="ok", usage_metadata=self._usage)


async def test_provider_reports_the_vendors_token_counts() -> None:
    seen: list[tuple[int, int]] = []

    async def on_usage(input_tokens: int, output_tokens: int) -> None:
        seen.append((input_tokens, output_tokens))

    provider = OpenAICompatibleLLM("test-key", model="test-model", on_usage=on_usage)
    provider._client = _FakeClient({"input_tokens": 31, "output_tokens": 7})  # type: ignore[assignment]

    assert await provider.complete(system="s", prompt="p") == "ok"
    assert seen == [(31, 7)]


async def test_a_failing_usage_callback_does_not_fail_the_call() -> None:
    async def on_usage(input_tokens: int, output_tokens: int) -> None:
        raise RuntimeError("billing is down")

    provider = OpenAICompatibleLLM("test-key", model="test-model", on_usage=on_usage)
    provider._client = _FakeClient(None)  # type: ignore[assignment]

    assert await provider.complete(system="s", prompt="p") == "ok"
