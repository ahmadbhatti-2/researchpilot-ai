# ResearchPilot AI

ResearchPilot AI turns one research question into a report you can check. It plans the research, searches
the web, fetches pages, extracts evidence, verifies claims, compares sources for disagreements, and
writes a report with numbered citations that each point at a stored source.

The rule the product is built around: a statement may only appear in the report if a page actually
supports it. A claim without a verbatim quote from the fetched page text is dropped, not softened.

## How a job runs

```
plan → search → fetch + extract pages → extract evidence (quotes)
     → coverage check (one targeted search round at most)
     → verify claims → cross-check sources → synthesize → validate → persist
```

Every stage is one node of a LangGraph graph. The worker owns the job's lifecycle
(`queued → running → completed / failed / cancelled`) and writes one durable event per finished stage,
so the browser can follow progress over SSE and a cancelled job really stops.

## Stack

| Part | What it is |
| --- | --- |
| API | FastAPI, async SQLAlchemy 2.0, JWT auth, SSE events |
| Worker | ARQ (Redis queue), runs the LangGraph pipeline |
| Database | PostgreSQL 16 (Alembic migrations) |
| Providers | OpenRouter, Groq or any OpenAI-compatible LLM, Tavily search |
| Web | Next.js App Router, TypeScript, Tailwind |

## Quickstart

Requires Python 3.12+, [uv](https://docs.astral.sh/uv/), Node.js 20+ with `pnpm`, and Docker.

```bash
# 1. infrastructure (Postgres on host port 5433, Redis on 6379)
docker compose up -d db redis

# 2. env + dependencies
cp .env.example .env          # then fill LLM_API_KEY and SEARCH_API_KEY
uv sync
pnpm install

# 3. schema
uv run alembic upgrade head

# 4. API, worker and web (each in its own terminal)
uv run uvicorn app.main:app --reload --app-dir apps/api --port 8000
cd apps/worker && uv run --project .. arq app.worker.WorkerSettings
pnpm --filter web dev
```

The web app runs on <http://localhost:3000> and calls the API on <http://localhost:8000>.

## Configuration

All settings live in `.env`; `.env.example` documents every key.

| Variable | Meaning |
| --- | --- |
| `DATABASE_URL` | Must use the `asyncpg` driver; port is the host port from `compose.yaml` |
| `REDIS_URL` | Queue for the worker |
| `LLM_PROVIDER` / `LLM_MODEL` / `LLM_API_KEY` | `openrouter` (default), `groq`, or any OpenAI-compatible endpoint via `LLM_BASE_URL` |
| `LLM_MAX_ATTEMPTS`, `LLM_RETRY_BASE_SECONDS`, `LLM_RETRY_MAX_SECONDS` | Retry policy for rate-limited model calls |
| `SEARCH_PROVIDER` / `SEARCH_API_KEY` | `tavily` |
| `CORS_ORIGINS` | Comma-separated; never `*` together with credentials |

The default model is a free OpenRouter model, so a fresh checkout runs without credits. A free account
has a daily request budget: when it is gone the job fails with a clear message instead of retrying for
minutes, and a paid model or credits are the fix.

Groq is the other zero-cost option: `LLM_PROVIDER=groq` with `LLM_MODEL=openai/gpt-oss-120b` needs no
card and no base URL (the adapter knows Groq's endpoint). Its free tier is much tighter - 8K tokens
*per request* and 200K per day - so a single request over that ceiling is answered with HTTP 413.
`SYNTH_PROMPT_CHARS` (default 11000) keeps the writer's source list under it, and a blank key never
breaks startup: the worker starts and the job fails with a clear message when a model is actually used.

## Development commands

```bash
uv run pytest -q                       # all tests
uv run pytest tests/unit               # one directory
uv run ruff check .                    # lint
uv run mypy -p packages.research_tools -p packages.research_engine
pnpm --filter web dev                  # frontend
pnpm --filter web typecheck
uv run python -m evals.citation_accuracy   # evals score finished jobs from the DB
uv run python -m evals.evidence_coverage
uv run python -m evals.report_quality
uv run python -m evals.regression --write-baseline   # then drop the flag to compare
```

The `Makefile` wraps the same commands (`make help`). The eval scripts live in `evals/` and read
`DATABASE_URL`, so they score real stored reports instead of fixtures.

## Does it actually work

115 tests cover unit, integration, security and end-to-end paths. The evals run against real jobs in
the database, so they measure the product and not a fixture:

| Signal | Before | Now |
| --- | --- | --- |
| Evidence coverage (fetched pages that yielded a quote) | 0.375 | 0.783 |
| Citations that resolve to a stored source | 1.000 | 1.000 |
| Reports passing every structural check | - | 0.944 |

These numbers come from a small sample (three finished jobs on the Groq free tier), so treat them as
a regression guard rather than a benchmark. `evals/regression.py` keeps the last accepted values and
fails when a change makes them worse.

## Layout

```
apps/api       FastAPI app: auth, projects, research jobs, reports, usage
apps/worker    ARQ worker: job lifecycle, pipeline entrypoint
apps/web       Next.js frontend
packages/research_engine   LangGraph pipeline: nodes, prompts, events, policies
packages/research_tools    Provider adapters: LLM, search, fetching, page storage
packages/shared            Settings-free shared code (errors, usage metering)
db             SQLAlchemy models and Alembic migrations
docs           API, architecture, database, deployment, workflow and security notes
```

## Documentation

- `docs/architecture.md` — how the API, worker and pipeline fit together
- `docs/research-workflow.md` — every pipeline stage and its rules
- `docs/api.md` — endpoints, payloads, errors
- `docs/database.md` — tables and their invariants
- `docs/deployment.md` — local setup, production notes
- `docs/security.md` — auth, SSRF guard, secret handling
