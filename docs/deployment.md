# ResearchPilot AI — Local Development and Deployment

> Scope: local setup, environment variables, compose services, deployment shape, health checks, and
> post-deploy smoke tests.
> Target: a reproducible local setup and a single-region deployment with separate API and worker
> processes.

---

## 1. Local architecture

```mermaid
flowchart LR
    subgraph host["Host machine"]
        FE["Next.js dev server<br/>:3000"]
        API["FastAPI (uvicorn)<br/>:8000"]
        WK["arq worker"]
    end
    subgraph docker["Docker Compose"]
        PG[("PostgreSQL<br/>:5433")]
        RD[("Redis<br/>:6379")]
    end
    FE --> API
    API --> PG
    API --> RD
    WK --> PG
    WK --> RD
    WK --> EXT[[Tavily / LLM<br/>external]]
```

**Default local workflow:** Postgres and Redis in Docker; API, worker, and frontend run on the host for
fast reload. Compose can also run the API and worker in containers, which is how the container image
is exercised (see the commented services in `compose.yaml`).

Either is acceptable — the frontend may run locally through the package manager or inside a container.

---

## 2. Prerequisites

| Tool | Purpose |
|---|---|
| Python 3.12 | Runtime (`requires-python = ">=3.12"`) |
| `uv` | Dependency + workspace management |
| Docker Desktop | Postgres + Redis |
| Node.js 20+ and `pnpm` | Frontend |
| Git | Version control |

---

## 3. First-time setup

```bash
# 1. Environment file
cp .env.example .env
# then fill in SEARCH_API_KEY (Tavily) and LLM_API_KEY

# 2. Start infrastructure
docker compose up -d db redis

# 3. Install backend dependencies
uv sync

# 4. Apply migrations
uv run alembic upgrade head

# 5. Run the API
uv run uvicorn app.main:app --reload --app-dir apps/api --port 8000

# 6. Run the worker
uv run arq app.worker.WorkerSettings --watch apps/worker
```

Frontend:

```bash
pnpm install
pnpm --filter web dev
```

---

## 4. Environment variables

`SEARCH_PROVIDER` and `LLM_PROVIDER` select the implementation; the keys are secrets.

### Required

| Variable | Example | Notes |
|---|---|---|
| `APP_ENV` | `development` | `development` \| `production` |
| `SECRET_KEY` | 64-char random | Session/JWT signing. Generate with `python -c "import secrets;print(secrets.token_urlsafe(64))"` |
| `DATABASE_URL` | `postgresql+asyncpg://researchpilot:researchpilot@localhost:5433/researchpilot` | Must use `asyncpg` driver. Port is the host port from `compose.yaml` |
| `REDIS_URL` | `redis://localhost:6379/0` | Queue + cache |
| `SEARCH_PROVIDER` | `tavily` | Implementation selector |
| `SEARCH_API_KEY` | `tvly-…` | Tavily key. **Never commit.** |
| `LLM_PROVIDER` | `openai` | Implementation selector |
| `LLM_API_KEY` | `sk-…` | **Never commit.** |

### Optional

| Variable | Default | Notes |
|---|---|---|
| `CORS_ORIGINS` | `http://localhost:3000` | Comma-separated. Never `*` with credentials in production |
| `LANGSMITH_API_KEY` | unset | Tracing. Unset = no tracing, app still runs |
| `SENTRY_DSN` | unset | Error tracking. Unset = no reporting |
| `MAX_SOURCES_PER_JOB` | `25` | Budget guard |
| `MAX_ITERATIONS` | `2` | Coverage loop guard |
| `JOB_TIMEOUT_SECONDS` | `600` | Wall-clock guard |
| `MAX_PAGE_BYTES` | `5000000` | Retrieval size limit |
| `FETCH_TIMEOUT_SECONDS` | `20` | Per-request |
| `STORAGE_BACKEND` | `local` | `local` \| `s3` for large page text |
| `STORAGE_PATH` | `./.data/sources` | Local artifact root — must be gitignored |

### Rules

- `.env` is gitignored; `.env.example` is committed and contains **no real values**.
- The app must start with **only the required variables set** — missing optional keys degrade a
  feature, they do not crash boot.
- A missing required key fails fast at startup with a clear message (`pydantic-settings` validation),
  not at the first request.
- No secret ever reaches the frontend bundle. Nothing secret goes in `NEXT_PUBLIC_*`.

> Search calls use the real Tavily API, so local runs need a working key and cost money. Automated
> tests therefore inject a fake `SearchProvider` at the interface and never hit the network.

---

## 5. Development commands

| Task | Command |
|---|---|
| Install | `uv sync` |
| Run API | `uv run uvicorn app.main:app --reload --app-dir apps/api` |
| Run worker | `uv run arq app.worker.WorkerSettings` |
| Migrate | `uv run alembic upgrade head` |
| New migration | `uv run alembic revision --autogenerate -m "message"` |
| Downgrade one | `uv run alembic downgrade -1` |
| Tests (all) | `uv run pytest` |
| Tests (unit only) | `uv run pytest tests/unit` |
| Lint | `uv run ruff check .` |
| Format | `uv run ruff format .` |
| Type check | `uv run mypy -p packages.research_tools -p packages.research_engine` |
| Frontend dev | `pnpm dev:web` |
| Frontend build | `pnpm build:web` |
| Frontend typecheck | `pnpm typecheck:web` |
| Compose up | `docker compose up -d` |
| Compose logs | `docker compose logs -f api worker` |

`pytest` config in `pyproject.toml`: `asyncio_mode = "auto"`, testpaths include `tests/` and the
per-package test dirs.

---

## 6. Compose services

`compose.yaml` services:

| Service | Image | Port | Health check |
|---|---|---|---|
| `db` | `postgres:16` | 5433 → 5432 | `pg_isready` |
| `redis` | `redis:7-alpine` | 6379 | `redis-cli ping` |
| `api` | built from `infra/docker/Dockerfile.api` | 8000 | `GET /readyz` |
| `worker` | built from `infra/docker/Dockerfile.worker` | — | process-level heartbeat |

Notes:
- The **worker must be a long-running container**, never a serverless function. A function with a
  request timeout cannot host a multi-minute research job.
- Volumes persist Postgres data and the local artifact directory.
- `api` and `worker` share the same image with different entrypoints.
- `depends_on` with `condition: service_healthy` — starting the API before Postgres is ready is the
  most common local-setup failure.

---

## 7. Deployment architecture

Recommended initial shape:

| Component | Target | Why |
|---|---|---|
| Frontend | Vercel or equivalent | Next.js native hosting |
| API | Container hosting (Fly.io / Railway / Render / Cloud Run) | Needs WebSockets/SSE + long-lived connections |
| Worker | **Separate** long-running container service | Long jobs, no request timeout |
| Database | Managed PostgreSQL | Backups, migrations, connection pooling |
| Queue/cache | Managed Redis | Durability, no local disk |
| Artifacts | S3-compatible object storage **if required** | Large page text |
| Monitoring | Error + metrics service | Sentry + platform metrics |

**Before selecting any platform, verify:** current pricing, background-worker support, SSE/long-lived
connection support, deployment limits, and connection-pool limits. Do not assume — check current docs
and pricing rather than working from memory.

### Environment separation

- `development` and `production` use **separate** databases, Redis instances, and API keys.
- Production secrets live in the platform's secret manager, never in a committed file.
- `APP_ENV=production` must enable: secure cookies, HSTS, strict CORS, disabled debug/reload,
  sanitized errors.

---

## 8. Health checks and readiness

| Endpoint | Checks | Used by |
|---|---|---|
| `GET /healthz` | Process alive. No dependencies. | Load balancer liveness |
| `GET /readyz` | DB reachable · migrations at head · Redis reachable | Load balancer readiness, container health check |
| Worker heartbeat | Redis key refreshed each loop | Worker monitoring / stuck-job detection |

- `/readyz` returns `503` with a component breakdown when a dependency is down.
- **Migrations at head is part of readiness** — serving traffic against an old schema is a bug.
- Worker health is tracked separately: a live API with a dead worker means every job sits in `queued`.

---

## 9. Migrations in deployment

1. Build image containing migration files.
2. Run `alembic upgrade head` as a **release/pre-deploy step** — not in the API container's start
   command if multiple replicas would race.
3. Abort the deploy if migration fails.
4. Keep the previous image available for rollback.

`downgrade()` must work for every revision or rollback is fiction.

---

## 10. Smoke tests (post-deploy)

Run these against the deployed environment before calling a deployment done.

| # | Check | Expected |
|---|---|---|
| 1 | `GET /healthz` | `200` |
| 2 | `GET /readyz` | `200`, all components `ok` |
| 3 | Sign in | Session established, `GET /users/me` returns the user |
| 4 | `POST /research` | `202` + job id within ~1s |
| 5 | `GET /research/{id}` polled | `status` advances `queued → running → completed` |
| 6 | SSE stream | Events arrive; reconnect with `Last-Event-ID` replays |
| 7 | `GET /reports/{id}` | Non-empty Markdown with `[n]` markers |
| 8 | `GET /reports/{id}/citations` | Every marker resolves to a source |
| 9 | Cross-tenant probe | Another account cannot read the job (`404`) |
| 10 | `POST /research/{id}/cancel` on a running job | `202`, ends `cancelled` |
| 11 | `GET /usage` | Reflects the searches/LLM calls just made |
| 12 | Delete the job | Row gone **and** stored page text gone |
| 13 | Worker restart mid-job | Job resumes or fails cleanly — never stuck in `running` |

---

## 11. Observability in practice

- **Structured JSON logs** with `request_id` and `research_id` on every line.
- **Metrics:** job duration, job failure rate, provider latency, provider error rate, searches per
  job, queue depth, worker heartbeat age.
- **Tracing (optional):** LangSmith if useful — unset key means no tracing, app unaffected.
- **Error tracking:** Sentry, with PII scrubbing on.
- **Alerts worth having on day one:** queue depth growing, worker heartbeat stale, provider error rate
  spike, `/readyz` failing.

---

## 12. Operational runbook

- **Stuck job** (`running` past timeout, no recent event): inspect `job_events`, check worker logs,
  cancel then resume, or mark failed with a sanitized reason.
- **Failed job:** read `error_summary`; distinguish permanent (404, blocked domain, bad key) from
  transient (timeout, 429). Only transient gets retried.
- **Provider outage:** circuit breaker opens, jobs queue rather than fail, users see "provider
  unavailable" instead of a traceback.
- **Database restore:** documented backup schedule, restore procedure, and a tested restore.
- **Incident:** preserve `request_id`s and `research_id`s, never paste secrets into the ticket.

---

## 13. Troubleshooting

| Symptom | Likely cause |
|---|---|
| API starts, every request 500 | `DATABASE_URL` missing `+asyncpg`, or DB not ready |
| `/readyz` 503 on deploy | Migrations not at head |
| Jobs stuck in `queued` | Worker not running, or enqueue failed after commit |
| Jobs stuck in `running` | Worker died, or timeout not enforced |
| Empty SSE stream | Auth token not passed to the stream endpoint |
| `ImportError: app.worker` | Running uvicorn with the wrong `--app-dir` |
| Trafilatura returns empty text | JS-rendered page — record `extraction_status='failed'`, don't retry forever |
| Search 401 | `SEARCH_API_KEY` missing or the wrong provider selected |
