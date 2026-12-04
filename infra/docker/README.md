# infra/docker

Each app keeps its own image next to the code it builds (`apps/api/Dockerfile`,
`apps/worker/Dockerfile`, `apps/web/Dockerfile`); this folder only holds the production
stack that runs those images together with Postgres and Redis.

```bash
# start everything
docker compose -f infra/docker/compose.prod.yaml up -d --build
# apply migrations once, before the first start
docker compose -f infra/docker/compose.prod.yaml run --rm api uv run --no-sync alembic upgrade head
```

The local dev stack stays in the root `compose.yaml` (database and redis only).
