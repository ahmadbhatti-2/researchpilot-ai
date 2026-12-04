from __future__ import annotations

from collections.abc import Iterator

import pytest
from app.api.health import ComponentStatus, ReadinessReport
from app.main import create_app
from fastapi.testclient import TestClient


class StubChecker:
    def __init__(self, report: ReadinessReport) -> None:
        self._report = report
        self.calls = 0

    async def check(self) -> ReadinessReport:
        self.calls += 1
        return self._report


@pytest.fixture
def client() -> Iterator[TestClient]:
    # Not used as a context manager, so the lifespan never runs: these tests exercise the routes and
    # inject a stub checker instead of opening a database or Redis connection.
    test_client = TestClient(create_app(), raise_server_exceptions=False)
    try:
        yield test_client
    finally:
        test_client.close()


def test_healthz_does_not_touch_dependencies(client: TestClient) -> None:
    response = client.get("/healthz")

    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_readyz_reports_every_component(client: TestClient) -> None:
    client.app.state.readiness = StubChecker(
        ReadinessReport(
            status="ok",
            components={
                "database": ComponentStatus(ok=True),
                "redis": ComponentStatus(ok=True),
                "migrations": ComponentStatus(ok=True, detail="0001"),
            },
        )
    )

    response = client.get("/readyz")

    assert response.status_code == 200
    assert response.json()["components"]["migrations"] == {"ok": True, "detail": "0001"}


def test_readyz_is_503_when_a_dependency_is_down(client: TestClient) -> None:
    client.app.state.readiness = StubChecker(
        ReadinessReport(
            status="degraded",
            components={
                "database": ComponentStatus(ok=False, detail="ConnectionRefusedError"),
                "redis": ComponentStatus(ok=True),
                "migrations": ComponentStatus(ok=False, detail="database at none, head is 0001"),
            },
        )
    )

    response = client.get("/readyz")

    assert response.status_code == 503
    assert response.json()["status"] == "degraded"
