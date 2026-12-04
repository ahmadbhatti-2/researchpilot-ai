"""Cancellation: the graph reads the job row between nodes instead of trusting a memory flag."""

from __future__ import annotations

import asyncio
from types import SimpleNamespace
from typing import Any, cast
from uuid import uuid4

from packages.research_engine.deps import PipelineDeps
from packages.research_engine.graph import cancel_requested


class _Session:
    def __init__(self, job: object) -> None:
        self._job = job

    async def __aenter__(self) -> _Session:
        return self

    async def __aexit__(self, *args: object) -> bool:
        return False

    async def get(self, model: object, key: object) -> object:
        return self._job


class _Sessions:
    def __init__(self, job: object) -> None:
        self._job = job

    def __call__(self) -> _Session:
        return _Session(self._job)


def _deps(job: object) -> PipelineDeps:
    # Cancellation only touches `sessions`, so every provider stays a placeholder.
    empty = cast(Any, None)
    return PipelineDeps(
        sessions=cast(Any, _Sessions(job)),
        search=empty,
        llm=empty,
        settings=empty,
        fetcher=empty,
        pages=empty,
    )


def test_cancelled_row_stops_the_pipeline() -> None:
    deps = _deps(SimpleNamespace(status="cancelled"))

    assert asyncio.run(cancel_requested(uuid4(), deps)) is True


def test_running_row_keeps_the_pipeline_going() -> None:
    deps = _deps(SimpleNamespace(status="running"))

    assert asyncio.run(cancel_requested(uuid4(), deps)) is False


def test_missing_row_does_not_stop_the_pipeline() -> None:
    # The worker owns that case: it fails loudly on its own rather than pretending to cancel.
    assert asyncio.run(cancel_requested(uuid4(), _deps(None))) is False
