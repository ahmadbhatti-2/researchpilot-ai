# ResearchPilot AI — Database Design

> Scope: schema, column types, constraints, indexes, deletion policy, and retention.
> Target: PostgreSQL, normalized, Alembic-managed migrations.

---

## 1. Principles

- Normalized schema. JSONB is for *flexible metadata*, never for turning the database into
  unstructured JSON.
- Tenant isolation and ownership are enforced **in the backend**, never in the frontend.
- Large extracted page content is stored **outside** graph state and (by default) outside the main
  hot tables — keep a `storage_reference` instead.
- Every FK gets an explicit `ON DELETE` policy. Nothing cascades by accident.
- Timestamps are `timestamptz`, defaulted server-side to `now()`.

---

## 2. Entity relationship overview

```mermaid
erDiagram
    users ||--o{ workspaces : owns
    users ||--o{ workspace_members : joins
    workspaces ||--o{ workspace_members : has
    workspaces ||--o{ projects : contains
    workspaces ||--o{ research_jobs : scopes
    projects ||--o{ research_jobs : groups
    users ||--o{ research_jobs : creates
    research_jobs ||--o{ research_tasks : fans_out
    research_jobs ||--o{ sources : discovers
    research_jobs ||--o{ evidence : extracts
    research_jobs ||--o{ job_events : emits
    research_jobs ||--o| reports : produces
    sources ||--o{ evidence : supports
    reports ||--o{ report_citations : cites
    sources ||--o{ report_citations : referenced_by
    evidence ||--o| report_citations : backs
    workspaces ||--o{ usage_records : meters
    users ||--o{ usage_records : meters
```

---

## 3. Tables

### 3.1 `users`

| Column | Type | Constraints |
|---|---|---|
| `id` | `uuid` | PK, `gen_random_uuid()` |
| `email` | `text` | NOT NULL, **UNIQUE**, stored lowercased |
| `display_name` | `text` | NOT NULL |
| `auth_subject` | `text` | **UNIQUE**, nullable — provider subject id |
| `created_at` | `timestamptz` | NOT NULL, default `now()` |
| `updated_at` | `timestamptz` | NOT NULL, default `now()` |

Indexes: `unique(email)`, `unique(auth_subject) where auth_subject is not null`.

> Passwords are **not** stored here. Prefer a maintained auth solution; if password auth is implemented
> directly it must be hashed (argon2/bcrypt) in a separate `credentials` table.

### 3.2 `workspaces`

| Column | Type | Constraints |
|---|---|---|
| `id` | `uuid` | PK |
| `name` | `text` | NOT NULL, 1–120 chars |
| `owner_id` | `uuid` | NOT NULL → `users(id)` ON DELETE RESTRICT |
| `created_at` | `timestamptz` | NOT NULL |

Index: `(owner_id)`.

### 3.3 `workspace_members`

| Column | Type | Constraints |
|---|---|---|
| `workspace_id` | `uuid` | NOT NULL → `workspaces(id)` ON DELETE CASCADE |
| `user_id` | `uuid` | NOT NULL → `users(id)` ON DELETE CASCADE |
| `role` | `text` | NOT NULL, CHECK in (`owner`,`admin`,`member`,`viewer`) |
| `created_at` | `timestamptz` | NOT NULL |

PK: `(workspace_id, user_id)`. Index: `(user_id)`.

### 3.4 `projects`

| Column | Type | Constraints |
|---|---|---|
| `id` | `uuid` | PK |
| `workspace_id` | `uuid` | NOT NULL → `workspaces(id)` ON DELETE CASCADE |
| `name` | `text` | NOT NULL, 1–200 chars |
| `description` | `text` | NULL |
| `created_at` / `updated_at` | `timestamptz` | NOT NULL |
| `deleted_at` | `timestamptz` | NULL — soft delete |

Index: `(workspace_id, created_at DESC)`.

### 3.5 `research_jobs`

The central table. Every status transition is a real write here, not a cache update.

| Column | Type | Constraints |
|---|---|---|
| `id` | `uuid` | PK |
| `workspace_id` | `uuid` | NOT NULL → `workspaces(id)` ON DELETE CASCADE |
| `project_id` | `uuid` | NULL → `projects(id)` ON DELETE SET NULL |
| `created_by` | `uuid` | NOT NULL → `users(id)` ON DELETE RESTRICT |
| `question` | `text` | NOT NULL, 3–2000 chars |
| `configuration` | `jsonb` | NOT NULL — depth, format, language, audience, exclusions, budget |
| `status` | `text` | NOT NULL, CHECK in (`queued`,`running`,`completed`,`failed`,`cancelled`) |
| `current_stage` | `text` | NULL — human-readable stage name, never a fake percent |
| `progress_metadata` | `jsonb` | NOT NULL default `'{}'` — counts of tasks/sources/evidence |
| `error_summary` | `text` | NULL — **sanitized**, no stack traces or secrets |
| `started_at` | `timestamptz` | NULL |
| `completed_at` | `timestamptz` | NULL |
| `created_at` / `updated_at` | `timestamptz` | NOT NULL |

Indexes:
- `(workspace_id, created_at DESC)` — list view
- `(status, created_at)` — worker/queue reconciliation and stuck-job sweeps
- `(project_id)`

CHECK: `completed_at IS NULL OR started_at IS NULL OR completed_at >= started_at`.

### 3.6 `research_tasks`

One row per subquestion / parallel research branch produced by the planner.

| Column | Type | Constraints |
|---|---|---|
| `id` | `uuid` | PK |
| `research_job_id` | `uuid` | NOT NULL → `research_jobs(id)` ON DELETE CASCADE |
| `task_type` | `text` | NOT NULL — `academic`,`news`,`statistics`,`competitor`,`counterargument`,… |
| `task_description` | `text` | NOT NULL |
| `status` | `text` | NOT NULL, CHECK in (`pending`,`running`,`completed`,`failed`,`skipped`) |
| `attempts` | `int` | NOT NULL default 0 |
| `result_reference` | `text` | NULL — pointer to evidence/source ids, not the payload |
| `error_summary` | `text` | NULL |
| `created_at` / `updated_at` | `timestamptz` | NOT NULL |

Index: `(research_job_id, status)`.

### 3.7 `sources`

Compact metadata only. Full page text lives behind `storage_reference`.

| Column | Type | Constraints |
|---|---|---|
| `id` | `uuid` | PK |
| `research_job_id` | `uuid` | NOT NULL → `research_jobs(id)` ON DELETE CASCADE |
| `url` | `text` | NOT NULL |
| `canonical_url` | `text` | NOT NULL — normalized: lowercase host, no fragment, no tracking params |
| `title` | `text` | NULL |
| `domain` | `text` | NOT NULL — derived from canonical_url |
| `author` | `text` | NULL |
| `publication_date` | `date` | NULL — **never invented**; null when unknown |
| `retrieved_at` | `timestamptz` | NOT NULL |
| `content_hash` | `text` | NOT NULL — sha256 of extracted text, used for dedupe |
| `extraction_status` | `text` | NOT NULL, CHECK in (`pending`,`success`,`failed`,`blocked`,`paywalled`) |
| `storage_reference` | `text` | NULL — path/key for the extracted full text |
| `metadata` | `jsonb` | NOT NULL default `'{}'` — search score, provider payload subset |

Indexes:
- `unique(research_job_id, canonical_url)` — Stage 4 duplicate removal
- `(research_job_id, content_hash)` — near-duplicate detection
- `(domain)`

### 3.8 `evidence`

Atomic, source-traceable claim records. This table is why the product can claim citations are real.

| Column | Type | Constraints |
|---|---|---|
| `id` | `uuid` | PK |
| `research_job_id` | `uuid` | NOT NULL → `research_jobs(id)` ON DELETE CASCADE |
| `source_id` | `uuid` | NOT NULL → `sources(id)` ON DELETE CASCADE |
| `claim` | `text` | NOT NULL |
| `supporting_excerpt` | `text` | NOT NULL — the actual passage |
| `evidence_type` | `text` | NOT NULL — `direct`,`indirect`,`contextual` |
| `verification_status` | `text` | NOT NULL, CHECK in (`unverified`,`supported`,`partially_supported`,`contradicted`,`unsupported`) |
| `quality_metadata` | `jsonb` | NOT NULL default `'{}'` — confidence, section ref, subquestion id |
| `created_at` | `timestamptz` | NOT NULL |

Indexes: `(research_job_id, verification_status)`, `(source_id)`.

### 3.9 `reports`

| Column | Type | Constraints |
|---|---|---|
| `id` | `uuid` | PK |
| `research_job_id` | `uuid` | NOT NULL → `research_jobs(id)` ON DELETE CASCADE |
| `title` | `text` | NOT NULL |
| `content` | `text` | NOT NULL — Markdown source of truth |
| `format` | `text` | NOT NULL default `markdown` |
| `version` | `int` | NOT NULL default 1 |
| `validation_status` | `text` | NOT NULL, CHECK in (`pending`,`validated`,`validated_with_limitations`,`failed`) |
| `created_at` / `updated_at` | `timestamptz` | NOT NULL |

Unique: `(research_job_id, version)`. Index: `(research_job_id)`.

### 3.10 `report_citations`

The join that makes every `[1]`, `[2]` in the report traceable. Inserted only for citations whose
`source_id` exists.

| Column | Type | Constraints |
|---|---|---|
| `id` | `uuid` | PK |
| `report_id` | `uuid` | NOT NULL → `reports(id)` ON DELETE CASCADE |
| `source_id` | `uuid` | NOT NULL → `sources(id)` ON DELETE RESTRICT |
| `citation_key` | `text` | NOT NULL — the marker used in the body, e.g. `1` |
| `report_location` | `text` | NULL — section anchor / character offset |
| `evidence_id` | `uuid` | NULL → `evidence(id)` ON DELETE SET NULL |
| `created_at` | `timestamptz` | NOT NULL |

Unique: `(report_id, citation_key)`. Index: `(source_id)`.

> `ON DELETE RESTRICT` on `source_id` is intentional: deleting a cited source must be an explicit
> act with a defined policy, not a silent break of a published report.

### 3.11 `job_events`

Durable event log. SSE is a *delivery* mechanism over this table, not the source of truth.

| Column | Type | Constraints |
|---|---|---|
| `id` | `uuid` | PK |
| `research_job_id` | `uuid` | NOT NULL → `research_jobs(id)` ON DELETE CASCADE |
| `sequence_number` | `bigint` | NOT NULL — monotonic per job, used as SSE `id:` |
| `event_type` | `text` | NOT NULL — see list below |
| `payload` | `jsonb` | NOT NULL default `'{}'` — sanitized, no secrets |
| `created_at` | `timestamptz` | NOT NULL |

Unique: `(research_job_id, sequence_number)`. Index: `(research_job_id, sequence_number)`.

Event types: `job.created`, `job.started`, `plan.created`, `task.started`,
`search.completed`, `source.discovered`, `evidence.extracted`, `verification.completed`,
`coverage.evaluated`, `report.generating`, `report.validated`, `job.completed`, `job.failed`,
`job.cancelled`.

### 3.12 `usage_records`

| Column | Type | Constraints |
|---|---|---|
| `id` | `uuid` | PK |
| `workspace_id` | `uuid` | NOT NULL → `workspaces(id)` ON DELETE CASCADE |
| `user_id` | `uuid` | NULL → `users(id)` ON DELETE SET NULL |
| `research_job_id` | `uuid` | NULL → `research_jobs(id)` ON DELETE SET NULL |
| `provider` | `text` | NOT NULL — `tavily`, `openai`, … |
| `operation` | `text` | NOT NULL — `search`, `chat`, `embedding` |
| `input_usage` | `int` | NOT NULL default 0 — tokens |
| `output_usage` | `int` | NOT NULL default 0 |
| `search_count` | `int` | NOT NULL default 0 |
| `estimated_cost` | `numeric(12,6)` | NOT NULL default 0 |
| `created_at` | `timestamptz` | NOT NULL |

Indexes: `(workspace_id, created_at DESC)`, `(research_job_id)`.

### 3.13 `subscriptions` — no table

There is no billing in the MVP, so this table has no definition here. If billing is added it gets its
own design, and it is never wired into an authorization path.

---

## 4. Relationship and deletion policy

| Parent → Child | On delete | Reason |
|---|---|---|
| `workspaces` → `projects`, `research_jobs` | CASCADE | Deleting a workspace removes its data (retention policy) |
| `projects` → `research_jobs` | SET NULL | A job survives losing its folder |
| `research_jobs` → `tasks`, `sources`, `evidence`, `reports`, `job_events` | CASCADE | Job is the aggregate root |
| `sources` → `evidence` | CASCADE | Evidence without a source is not evidence |
| `reports` → `report_citations` | CASCADE | Citations belong to a report |
| `sources` → `report_citations` | RESTRICT | Never silently break a published report |
| `users` → `research_jobs` (`created_by`) | RESTRICT | Preserve authorship for audit |

---

## 5. Retention and privacy

Retention is a documented lifecycle plus a working delete path.

- **Deletion is a cascade, artifacts included.** Deleting a `research_job` must also remove rows
  behind `sources.storage_reference` (files/objects). A DB row disappearing while the page text
  stays on disk is a privacy bug.
- **Do not store unnecessary personal data.** Page `author` is optional and may be null; do not scrape
  profile pages, comments, or email addresses.
- **Scope audit events.** `job_events.payload` must never contain a URL query string with tokens,
  full page content, or provider secrets.
- **Cross-tenant leakage is the primary risk.** Every repository query must filter by
  `workspace_id` derived from the authenticated principal — never from a client-supplied field.

---

## 6. Migration rules

- One Alembic revision per logical change. No "misc fixes" revisions.
- Every revision has a working `downgrade()`.
- Adding a NOT NULL column to a populated table ships in three steps (nullable → backfill → constraint).
- `alembic upgrade head` is part of `compose.yaml` startup or a documented init step, not a manual
  afterthought.

---

## 7. Unresolved design questions

1. **Checkpoint storage.** LangGraph checkpoint tables in this schema (schema-qualified) or in Redis?
   Postgres keeps resumability intact when Redis is lost.
2. **Evidence confidence.** Is `quality_metadata` enough, or should `confidence` be a first-class
   indexed column? A column only pays for itself if claims are queried by confidence.
3. **Source primacy.** Is `sources.is_primary` needed for source-quality scoring, or is it derivable
   from `metadata`?
