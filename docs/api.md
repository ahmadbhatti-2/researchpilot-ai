# ResearchPilot AI — API Design

> Scope: endpoint contracts, request/response shapes, status codes, the error envelope, and the SSE
> progress stream.
> Base path: `/api/v1`. All endpoints are JSON over HTTPS. Versioning is in the path.

---

## 1. Conventions

| Concern | Rule |
|---|---|
| Auth | Bearer JWT (or session cookie) — `Authorization: Bearer <token>`. Every endpoint except auth + health requires a principal. |
| Tenant scope | `workspace_id` is derived from the principal's membership, **never** trusted from the request body. |
| Validation | Pydantic v2 request/response models. Extra fields: forbidden (`extra="forbid"`). |
| Pagination | Cursor-based: `?limit=20&cursor=<opaque>`. Response: `{ items, next_cursor }`. |
| Idempotency | `POST` endpoints that create resources accept `Idempotency-Key`. Replaying the same key returns the original response, not a duplicate. |
| Rate limits | Per-user and per-workspace. Exceeded → `429` with `Retry-After`. |
| Errors | Uniform envelope (below). No stack traces, no provider payloads, no secrets. |
| Timestamps | ISO 8601 UTC. |
| IDs | UUID v4 strings. |

### Error envelope

```json
{
  "error": {
    "type": "validation_error",
    "message": "question must be at least 3 characters",
    "details": [{"field": "question", "reason": "too_short"}],
    "request_id": "0f5c…"
  }
}
```

`type` ∈ `validation_error | unauthorized | forbidden | not_found | conflict | rate_limited |
provider_error | internal_error`. `request_id` always present — ties the response to a structured log
line (see `docs/security.md` §5).

---

## 2. Authentication and users

### `GET /api/v1/users/me`

Current principal. Used by the frontend on boot.

- **Auth:** required
- **200:** `{ id, email, display_name, workspaces: [{id, name, role}] }`
- **401:** missing/invalid token
- **404:** token valid but user row absent (should not happen; log as an incident)

Authentication endpoints (signup / login / refresh / logout, or provider callbacks) follow the auth
provider's contract, and they are the only unauthenticated endpoints besides `/healthz` and `/readyz`.

---

## 3. Projects

| Method | Path | Purpose | Success |
|---|---|---|---|
| `POST` | `/api/v1/projects` | Create | `201` + project |
| `GET` | `/api/v1/projects` | List (paginated) | `200` + `{items, next_cursor}` |
| `GET` | `/api/v1/projects/{project_id}` | Detail | `200` |
| `PATCH` | `/api/v1/projects/{project_id}` | Rename / describe | `200` |
| `DELETE` | `/api/v1/projects/{project_id}` | Delete (soft) | `204` |

**`POST` body:** `{ name (1–200), description? }`
**`PATCH` body:** any subset of `{ name, description }`

**Status codes:** `400` validation · `401` unauthenticated · `403` not a member · `404` not found in
this workspace · `409` duplicate name in workspace (if enforced) · `429` rate limited.

**Authorization:** caller must be `owner`/`admin`/`member` for write, any role for read.
A `viewer` gets `403` on `POST`/`PATCH`/`DELETE`.

---

## 4. Research jobs

The core resource. Creation must be **fast and asynchronous**.

### `POST /api/v1/research`

Create a job and enqueue it.

**Body:**

```json
{
  "question": "string, 3–2000 chars, required",
  "context": "string, optional",
  "project_id": "uuid, optional",
  "configuration": {
    "depth": "quick | standard | deep",
    "report_format": "markdown | pdf",
    "language": "en",
    "audience": "academic | business | general",
    "domains_include": ["string"],
    "domains_exclude": ["string"],
    "max_sources": 25,
    "max_iterations": 2
  }
}
```

**Behaviour:** validate the body, verify workspace access, insert the `research_jobs` row with
`status='queued'`, enqueue, and return the identifier. The ordering and the outbox handling are fixed
by `docs/architecture.md` §5; the endpoint never runs the research and never returns a finished
report.

**Responses:**

| Code | Meaning |
|---|---|
| `202` | `{ id, status: "queued", created_at }` |
| `400` | validation error |
| `401` / `403` | unauthenticated / no workspace access |
| `422` | question materially unusable |
| `429` | rate limited or quota exhausted |
| `503` | queue unavailable — **job must not be left `queued`**; return the failure instead |

> `202` is deliberate. If any implementation path returns `200` with a finished report, the
> architecture has been violated.

### `GET /api/v1/research`

List jobs, filtered and paginated.

**Query:** `status?`, `project_id?`, `limit` (1–100, default 20), `cursor?`
**200:** `{ items: [JobSummary], next_cursor }`
`JobSummary`: `{ id, question, status, project_id, current_stage, created_at, completed_at }`

Newest first. `cursor` is the previous page's `next_cursor` (ISO 8601 `created_at`) and means
"older than this", so pages do not shift while new jobs arrive at the top; `next_cursor` is `null`
on the last page. The summary carries no `report_id` — read `GET /research/{id}/report` once the
status is `completed`.

### `GET /api/v1/research/{research_id}`

Full status.

**200:** `{ id, question, configuration, status, current_stage, progress_metadata,
error_summary, started_at, completed_at, report_id, source_count, evidence_count,
task_counts: {pending, running, completed, failed} }`

`progress_metadata` carries **counts and real stage names**, never a fabricated percentage.

### `GET /api/v1/research/{research_id}/events`

**SSE stream.** This is the live-progress channel.

- **Auth:** required. EventSource cannot set headers — use a short-lived signed stream token as a
  query parameter, or a cookie-authenticated same-origin endpoint. Do not accept a bare long-lived JWT
  in the URL.
- **Authorization:** caller must have access to the job. Otherwise `404` (the same answer every
  other read gives, so a guessed UUID learns nothing).
- **Query:** `after?` — replay from that sequence number; the standard `Last-Event-ID` header
  overrides it.
- **`id:`** = `job_events.sequence_number` → enables `Last-Event-ID` replay.
- **`event:`** = `event_type` (`job.created`, `job.started`, `plan.created`, `search.completed`,
  `search.targeted`, `source.discovered`, `evidence.extracted`, `coverage.evaluated`,
  `verification.completed`, `crosscheck.completed`, `report.generating`, `report.validated`,
  `report.persisted`, `job.completed`, `job.failed`, `job.cancelled`, `job.resumed`).
- **`stream.end`** closes a finished stream once the terminal event has been delivered.
- **Heartbeat:** periodic comment line keeps proxies from closing the connection.
- **On reconnect:** replay from `Last-Event-ID`; if unknown, fall back to
  `GET /research/{id}` + recent events.
- **Disconnect does not cancel the job.**
- **Never leak** internal secrets, provider payloads, or exception details in `payload`.

### `POST /api/v1/research/{research_id}/cancel`

Cancel a `queued` or `running` job.

- **202:** the job status object with `status: "cancelled"` — the row flips immediately, so there is
  no separate `cancelling` state for the client to poll.
- **409:** job already `completed` / `failed` / `cancelled`.
- Emits `job.cancelled` right away; an open SSE stream then delivers `stream.end` and closes.
- Cooperative on the worker side: it re-reads the row between nodes, so the node in flight finishes
  and the remaining nodes — including `persist_report` — never run.

### `POST /api/v1/research/{research_id}/resume`

Run a `failed` or `cancelled` job again from the plan stage.

- **202:** `{ id, status: "queued", created_at }`
- **409:** job is `queued`, `running` or `completed`.
- Partial `reports` / `evidence` / `sources` / `research_tasks` rows from the dead run are deleted
  first: the new run would otherwise collide with `canonical_url_per_job`, and stale evidence under
  a fresh report is worse than none.
- Emits `job.resumed`.

### `GET /api/v1/research/{research_id}/sources`

**200:** `[{ id, url, title, domain, publication_date, extraction_status, retrieved_at }]`

A plain array, not a page: one job can hold at most `max_sources` (default 50) rows.

Full extracted text is **not** returned here. A separate detail endpoint (post-MVP) may serve it,
gated by retention policy.

### `GET /api/v1/research/{research_id}/tasks`

**200:** `[{ id, task_type, task_description, status, attempts, error_summary }]`

Planner order, plain array (a job has as many rows as the plan produced subquestions).

---

## 5. Reports

### `GET /api/v1/reports/{report_id}`

**200:** `{ id, research_job_id, title, content, format, version, validation_status,
created_at, updated_at }`

`content` is Markdown. `validation_status` distinguishes `validated` from
`validated_with_limitations` — the UI must surface the difference.

### `PATCH /api/v1/reports/{report_id}`

Only when report editing is implemented. Body: `{ title?, content? }`.
Editing increments `version` and re-runs citation validation. **200.**

### `GET /api/v1/reports/{report_id}/citations`

**200:** `[{ citation_key, source_id, url, title, domain, publication_date, evidence_id,
report_location }]`

Every citation maps to a real `sources` row. An empty result on a report containing `[n]` markers is a
bug, not a valid state.

### `POST /api/v1/reports/{report_id}/export`

Async-safe export request.

**Body:** `{ "format": "markdown" | "pdf" }`
**Responses:** `202` + `{ export_id, status }` for queued export, or `200` streaming bytes for small
Markdown exports. `422` for an unsupported format. `501` if the format is not implemented — say so
plainly rather than returning a broken file.

Supported in MVP: `markdown`. `pdf` is scoped separately.

---

## 6. Usage

### `GET /api/v1/usage`

**Query:** `from?`, `to?`, `group_by?` ∈ `day | provider | job`

**200:**

```json
{
  "totals": {"searches": 0, "input_tokens": 0, "output_tokens": 0, "estimated_cost": 0},
  "buckets": [{"key": "2026-11-23", "searches": 0, "estimated_cost": 0}]
}
```

Scoped to the caller's workspace. A user must never see another workspace's usage.

---

## 7. Health and operations

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/healthz` | Liveness — process is up. No DB call. |
| `GET` | `/readyz` | Readiness — DB reachable, migrations at head, Redis reachable. |
| `GET` | `/metrics` | If a metrics endpoint is exposed; otherwise scraped by the platform. |

Every deployment exposes API liveness **and** readiness endpoints, a worker health signal, and a
database migration check. `/readyz` failing when migrations are behind is intentional.

---

## 8. Status code policy

| Code | When |
|---|---|
| `200` | Read succeeded |
| `201` | Resource created synchronously |
| `202` | Accepted for async work (research creation, cancel, resume) |
| `204` | Deleted, no body |
| `400` | Malformed request / validation |
| `401` | Missing or invalid credentials |
| `403` | Authenticated but not authorized (wrong workspace, insufficient role) |
| `404` | Not found **or** exists in another workspace (never leak existence) |
| `409` | State conflict (cancel a finished job, duplicate idempotency key with different body) |
| `422` | Semantically unusable (question too vague to act on) |
| `429` | Rate limited / quota exceeded |
| `500` | Unexpected server error (sanitized) |
| `502`/`503` | Upstream provider failure / service unavailable |

**`404` over `403` for cross-tenant access** on read paths: returning `403` reveals that the id exists.

---

## 9. Rate limits and quotas

| Scope | Limit | Notes |
|---|---|---|
| `POST /research` | per user + per workspace | The expensive one |
| Search calls | `max_searches_per_job` | Enforced in the engine, surfaced in `usage_records` |
| All reads | generous per-IP + per-user | Do not rate-limit a polling frontend into failure |
| SSE connections | per user | Cap concurrent streams; release on disconnect |

Exceeded → `429` with `Retry-After` and a `rate_limited` error envelope.

---

## 10. Non-goals in this API version

- No GraphQL. REST only.
- No WebSocket endpoint — SSE is the chosen channel.
- No public API keys / third-party developer access in MVP.
- No admin endpoints in MVP.
- No billing endpoints (`subscriptions` is out of scope).
