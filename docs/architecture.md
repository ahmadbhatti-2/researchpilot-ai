# ResearchPilot AI — System Architecture

> Scope: system context, module boundaries, the job-creation flow, data ownership, the stack, and the
> architectural rules the implementation is held to.

---

## 1. What the system does

A user submits a research question. The system plans subquestions, searches the web, fetches and
extracts page content, pulls out atomic evidence, checks claims against that evidence, loops for
coverage if needed, then writes a **citation-backed report** whose every citation points at a real
persisted source record.

The product is a research backend with a UI on top. It is **not** a chatbot and **not** a notebook.
Reliability and traceability matter more than visual flourish.

---

## 2. System context

```mermaid
flowchart TD
    U[Browser] --> FE[Next.js frontend<br/>apps/web]
    FE -->|REST /api/v1| API[FastAPI backend<br/>apps/api]
    FE -.->|SSE progress stream| API
    API --> AUTH[Authentication<br/>and authorization]
    AUTH --> PG[(PostgreSQL<br/>durable app data)]
    API -->|enqueue| RD[(Redis<br/>queue + cache)]
    RD --> WK[Research worker<br/>apps/worker]
    WK --> LG[LangGraph workflow<br/>packages/research_engine]
    LG --> TOOLS[Tool providers<br/>packages/research_tools]
    TOOLS --> SEARCH[[Search provider<br/>Tavily]]
    TOOLS --> WEB[[Web fetch<br/>HTTPX]]
    TOOLS --> EXT[[Extraction<br/>Trafilatura]]
    TOOLS --> LLM[[LLM provider]]
    LG -->|evidence + report| PG
    WK -->|job_events| PG
    PG -.->|replay on reconnect| API
```

### Reading the diagram

- The **frontend never talks to the worker.** It creates a job via REST and watches it via SSE.
- The **API never runs research synchronously.** It validates, persists, enqueues, returns `202`.
- The **worker owns the LangGraph run.** It is a long-running process, not a serverless function.
- **PostgreSQL is the source of truth.** Redis holds work and cache; losing Redis must not lose data.
- **All external providers sit behind interfaces** in `packages/research_tools/interfaces/`.

---

## 3. Module boundaries

Five modules, separated deliberately. Each has one clear owner of state.

| Module | Location | Owns | Must not |
|---|---|---|---|
| Frontend | `apps/web` | Rendering, routing, SSE client, form validation | Enforce permissions, hold secrets |
| API | `apps/api` | HTTP contract, authn/authz, persistence, enqueue, SSE fan-out | Run research, call LLM/search directly |
| Worker | `apps/worker` | Job lifecycle, graph execution, retries, cancellation | Serve HTTP to browsers |
| Research engine | `packages/research_engine` | Graph nodes, planning, routing, synthesis | Do network I/O directly — goes through tools |
| Research tools | `packages/research_tools` | Provider interfaces + implementations, extraction, dedupe, citation formatting | Know about HTTP routes or DB sessions |

Shared types and enums live in `packages/shared/` — imported by all four backend modules.

### Why the engine does not do I/O

`research_engine` depends only on the **interfaces** in `research_tools/interfaces/`. That is what
lets a node be unit-tested with a fake provider, and what makes swapping Tavily for another provider
a one-line config change rather than a rewrite. The application must never be coupled to a single
vendor.

---

## 4. Where the code lives

```
apps/
  web/    Next.js app router — routes, features, components, lib/api client
  api/    FastAPI — routers, schemas, deps, middleware, core config
  worker/ arq worker — job entrypoint, graph invocation, event emission
packages/
  research_engine/  LangGraph graph, nodes, state, agents, prompts, policies
  research_tools/   search, retrieval, extraction, citations, dedupe, interfaces
  shared/           shared models and enums
db/
  models/           SQLAlchemy ORM models
  repositories/     data access layer (no ORM in routers or nodes)
  migrations/       Alembic revisions
tests/              cross-cutting: unit, integration, e2e, security
evals/              research-quality datasets and scoring scripts
infra/             docker, deployment, monitoring
```

---

## 5. Job creation path (the critical flow)

The job-creation path has exactly one required shape. Any deviation is a design bug.

```mermaid
sequenceDiagram
    participant B as Browser
    participant A as FastAPI
    participant D as PostgreSQL
    participant R as Redis
    participant W as Worker

    B->>A: POST /api/v1/research
    A->>A: validate request (Pydantic)
    A->>A: authorize workspace access
    A->>D: INSERT research_jobs (status=queued)
    A->>D: INSERT job_events (job.created)
    A->>R: enqueue research_id
    A-->>B: 202 Accepted {research_id, status}
    B->>A: GET /api/v1/research/{id}/events (SSE)
    R->>W: pick up job
    W->>D: status=running, job.started
    W->>W: run LangGraph
    W->>D: persist sources, evidence, report, events
    A-->>B: stream job.completed
    B->>A: GET /api/v1/reports/{report_id}
```

**The enqueue reliability problem.** A DB commit followed by a separate enqueue can leave a job
`queued` forever if the enqueue fails. This needs a documented pattern, not a comment.

**Decided: transactional outbox.** The job row and an outbox row commit in one transaction; a small
dispatcher moves outbox rows to Redis and marks them sent. A periodic reconciler that re-enqueues
`queued` rows older than N seconds stays as a safety net — it does not replace the outbox.

Rationale: the cheaper reconciler-only approach still leaves a window where a job sits unqueued, and it
needs a scan interval slow enough to be uncostly and fast enough to feel instant. The outbox removes
the window; the reconciler only covers a dispatcher that died mid-flight. Reversing it later means rewriting the
job-creation path, so it is recorded as an ADR.

---

## 6. Architectural requirements (binding)

These are acceptance criteria for the architecture, not suggestions.

- [ ] API endpoints never execute a research workflow synchronously.
- [ ] Job creation returns promptly with an identifier and `202 Accepted`.
- [ ] The worker executes research asynchronously.
- [ ] The frontend shows job status and progress.
- [ ] Reconnecting to a job recovers current status and recent events.
- [ ] Failed tasks support controlled retries.
- [ ] Users can cancel eligible jobs.
- [ ] Resumability is designed around durable graph checkpoints **and** persisted job state.
- [ ] Large page content and artifacts are stored **outside** graph state; only references and
      compact metadata go inside it.
- [ ] Database transactions and idempotency are used where appropriate.
- [ ] The system does **not** claim exactly-once execution unless it truly guarantees it.
- [ ] Provider-specific code stays behind interfaces.

---

## 7. Tech stack

| Concern | Choice |
|---|---|
| Python | 3.12, `uv` workspace (`package = false`) |
| API | FastAPI `>=0.115`, uvicorn[standard] |
| Validation | Pydantic v2, pydantic-settings |
| DB | SQLAlchemy 2 async, asyncpg, Alembic |
| Queue | Redis + **arq** |
| Orchestration | LangGraph `>=0.2`, langchain-core |
| LLM | langchain-openai |
| Search | **tavily-python** |
| Fetch | httpx |
| Extract | trafilatura |
| Streaming | sse-starlette |
| Retries | tenacity |
| Logging | structlog |
| Serialization | orjson |
| Lint / types | ruff (line 100, py312), mypy strict |
| Tests | pytest, `asyncio_mode = auto` |

**Frontend.** Next.js app router + TypeScript + Tailwind + pnpm; SSE through the browser's native
`EventSource`; server state through TanStack Query. One transport and one cache layer cover a
list/detail/stream UI, so no global state library is added until a concrete need appears.

---

## 8. Minimal vertical slice

The smallest end-to-end path: *one research question produces a source-backed report through a
working backend workflow.* This is a subset of the tree in §4, not a different structure.

| File | Purpose |
|---|---|
| `packages/shared/models/` | enums: `JobStatus`, `TaskStatus`, `EvidenceType`, `ExtractionStatus` |
| `packages/research_tools/interfaces/search.py` | `SearchProvider` ABC + `SearchResult` model |
| `packages/research_tools/search/tavily_provider.py` | Tavily implementation of the interface |
| `packages/research_tools/retrieval/fetch.py` | HTTPX client with timeouts, size limits, SSRF guard |
| `packages/research_tools/extraction/extract.py` | Trafilatura wrapper → normalized page |
| `packages/research_engine/state.py` | Typed graph state |
| `packages/research_engine/graph.py` | Graph wiring + conditional routing |
| `packages/research_engine/nodes/` | One file per node (validate → persist_report) |
| `db/models/` | `research_jobs`, `sources`, `evidence`, `reports` only |
| `apps/api/app/main.py` + one router | Health check + `POST /api/v1/research` + `GET /research/{id}` |
| `tests/unit/` | provider interface test with a fake, extraction test on a static HTML fixture |

Not in this slice: worker, queue, SSE, auth, frontend, workspace and tenant tables, exports.

---

## 9. Non-goals for the MVP

Do not start here:

- No elaborate landing page before the backend is reliable.
- No billing / subscription system (`subscriptions` table is out of scope).
- No collaboration features.
- No DOCX export (Markdown + PDF only if time allows).
- No multi-model A/B harness.
- No mobile app.

---

## 10. Decisions

### 10.1 Settled

| # | Decision | Choice | Reason | Constraint it imposes |
|---|---|---|---|---|
| 1 | Enqueue reliability | Transactional outbox, with a reconciler as safety net (§5) | The reconciler alone still leaves a window where a job sits unqueued | Recorded as an ADR, because reversing it means rewriting the job-creation path |
| 2 | Frontend stack | Next.js app router, TypeScript, Tailwind, pnpm, TanStack Query, native `EventSource` | One transport and one cache layer cover a list/detail/stream UI | No second state library |
| 3 | Search provider boundary | Tavily behind `SearchProvider`; tests use a fake implementation | Production uses the real API; pipeline correctness must not depend on network availability | Tests never call the network and never need a live key |
| 4 | `subscriptions` table | Not created | No billing in the MVP | Never referenced by an authorization path |
| 5 | Research execution | Always asynchronous through the worker | A multi-minute workflow cannot live inside a request | No endpoint runs the graph |

**On the fake provider.** A fake has to simulate timeouts, `429`s, empty result sets, and malformed
payloads anyway — that is what the pipeline tests need. A mock kept only for manual runs would
duplicate a real key without adding a test surface.

### 10.2 Open

| # | Question | Options | Current leaning | Consequence if the leaning is wrong |
|---|---|---|---|---|
| 1 | Graph checkpoint store | Postgres saver / Redis saver | Postgres saver | Redis-only checkpoints disappear with Redis and break resumability |
| 2 | Large-page storage | Local disk / S3-compatible | Local disk behind a `StorageBackend` interface | A multi-instance deployment loses artifacts; the interface keeps the swap small |
| 3 | Auth provider | Any vendor, or first-party | Unspecified — the contract below is what the backend depends on | A vendor that cannot be verified server-side in FastAPI forces a rewrite |
| 4 | Second search provider (academic) | Any vendor | Not needed for the MVP | Cheap to add later, because `SearchProvider` is already an interface |

**Auth contract.** The provider is deliberately unspecified, because it has to be checked against
server-side token verification in FastAPI before it is committed to. What the backend depends on is
fixed:

- One `auth_subject` string per identity, stable across logins, stored on `users`.
- A single dependency resolves the principal from a bearer token or session cookie and derives
  `workspace_id` from the stored membership — never from the request body or query (see
  `docs/security.md` §2).
- Provider-specific verification lives in one module; nothing else imports a vendor SDK.
- Switching providers rewrites that module and adds one migration for `auth_subject`.

A candidate that cannot be validated server-side, or that ties identity to its own frontend, is
disqualified regardless of price.
