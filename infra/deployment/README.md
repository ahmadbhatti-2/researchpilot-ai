# infra/deployment

Release checklist for shipping a new version. The reasoning behind the setup (why the worker
cannot be serverless, how environments are separated) is in `docs/deployment.md`; this folder
is just the steps to follow.

## Build and publish images

```bash
docker build -f apps/api/Dockerfile        -t $REGISTRY/researchpilot-api:$TAG .
docker build -f apps/worker/Dockerfile     -t $REGISTRY/researchpilot-worker:$TAG .
docker build -f apps/web/Dockerfile        -t $REGISTRY/researchpilot-web:$TAG \
  --build-arg NEXT_PUBLIC_API_URL=$PUBLIC_API_URL .
```

Build all three from the repository root and always with the same `$TAG`, so api, worker and
web that belong to one release can be rolled forward and back together.

## Deploy a release

1. Set the production secrets in the host environment (never in the image or the repo):
   `SECRET_KEY`, `DATABASE_URL`, `REDIS_URL`, `LLM_API_KEY`, `SEARCH_API_KEY`.
2. Run migrations as a one-off task, before the new api starts:
   `alembic upgrade head` (same image, same `DATABASE_URL`).
3. Start or update the api and the worker as separate long-running services.
4. Keep the old tag available until the smoke test passes.

## Verify

- `curl -f https://$HOST/healthz` returns 200.
- `curl -f https://$HOST/readyz` returns 200 (it fails when Postgres or Redis is unreachable).
- `infra/monitoring/healthcheck.sh https://$HOST` passes.
- Log in, create one quick research job, and confirm the worker finishes it with citations.

## Roll back

Re-deploy the previous tag without running migrations; if the release contained a migration,
restore from the pre-deploy database backup instead of reverting the schema.
