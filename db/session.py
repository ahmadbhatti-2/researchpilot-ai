"""Async engine and session factory.

There is deliberately no module-level engine here: the URL comes from settings at application
startup, so a test can build a `Database` against a different URL without touching global state.
"""

from __future__ import annotations

from collections.abc import AsyncIterator
from contextlib import AbstractAsyncContextManager, asynccontextmanager
from dataclasses import dataclass, field
from typing import Any

from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

SessionFactory = async_sessionmaker[AsyncSession]


def create_engine(database_url: str, *, echo: bool = False, **options: Any) -> AsyncEngine:
    """Build an async engine.

    `pool_pre_ping` avoids handing out dead connections after a database restart.
    """
    return create_async_engine(
        database_url,
        echo=echo,
        pool_pre_ping=True,
        **options,
    )


def create_session_factory(engine: AsyncEngine) -> SessionFactory:
    return async_sessionmaker(engine, expire_on_commit=False, autoflush=False)


@asynccontextmanager
async def session_scope(factory: SessionFactory) -> AsyncIterator[AsyncSession]:
    """Session that rolls back on exception and always closes."""
    session = factory()
    try:
        yield session
    except BaseException:
        await session.rollback()
        raise
    finally:
        await session.close()


@dataclass(slots=True)
class Database:
    """Owns the engine for one process."""

    url: str
    echo: bool = False
    engine: AsyncEngine = field(init=False)
    sessions: SessionFactory = field(init=False)

    def __post_init__(self) -> None:
        self.engine = create_engine(self.url, echo=self.echo)
        self.sessions = create_session_factory(self.engine)

    def session(self) -> AbstractAsyncContextManager[AsyncSession]:
        return session_scope(self.sessions)

    async def dispose(self) -> None:
        await self.engine.dispose()
