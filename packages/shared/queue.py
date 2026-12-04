"""Producer side of the job queue.

Lives in `packages/` because both apps are importable as `app` and therefore cannot import each
other. The API only ever enqueues; it never runs research inside a request.
"""

from __future__ import annotations

from arq import create_pool
from arq.connections import ArqRedis, RedisSettings

from packages.shared.constants import RESEARCH_TASK_NAME


async def create_queue(redis_url: str) -> ArqRedis:
    return await create_pool(RedisSettings.from_dsn(redis_url))


async def enqueue_research(queue: ArqRedis, job_id: str) -> None:
    """Enqueue by id only. Never pass the job payload: the worker reads it from the database."""
    await queue.enqueue_job(RESEARCH_TASK_NAME, job_id)
