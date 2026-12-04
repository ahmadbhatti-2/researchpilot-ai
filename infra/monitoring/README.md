# infra/monitoring

What to watch in production and how to check it without extra infrastructure. The project has
no metrics endpoint yet, so monitoring today means the health probes, structured logs, and the
optional Sentry/LangSmith keys from `.env`.

## Health

```bash
infra/monitoring/healthcheck.sh https://your-host      # exit 1 when something is down
```

`/healthz` is liveness only (process is up); `/readyz` also checks Postgres and Redis and
returns 503 when a dependency is down. Point an uptime monitor at `/readyz` and page on
non-200 for two consecutive checks.

## Worker

The worker exposes no HTTP port. Watch it through the queue: if `jobs` in Redis keeps growing
while no `usage_records` rows appear, the worker is down or stuck. Restarting it is safe —
`arq` re-delivers jobs that were interrupted.

## Logs and errors

- API and worker log JSON lines through `structlog`; ship stdout to your log platform.
- Set `SENTRY_DSN` to collect exceptions once exception reporting is wired in.
- Set `LANGSMITH_API_KEY` to trace the research graph run by run.
- Spend is visible per user through `/api/v1/usage` (`usage_records`), which is the cheapest
  early-warning signal for a runaway job.
