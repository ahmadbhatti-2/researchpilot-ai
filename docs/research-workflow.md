# ResearchPilot AI — Research Workflow (LangGraph)

> Scope: the twelve pipeline stages, the graph topology, the state model, and failure handling.
> This is the heart of the product. Everything else is plumbing around it.

---

## 1. The pipeline at a glance

Twelve stages. Stages 4–9 repeat for every subquestion; stage 9 decides whether to loop.

```mermaid
flowchart TD
    START([START]) --> V[validate_request]
    V --> P[plan_research]
    P --> D[dispatch_research_tasks]
    D --> S[parallel_search]
    S --> F[fetch_and_extract]
    F --> E[extract_evidence]
    E --> DD[deduplicate_evidence]
    DD --> VC[verify_claims]
    VC --> CV[evaluate_coverage]

    CV -->|coverage insufficient<br/>AND budget remains| TR[targeted_research]
    TR --> S

    CV -->|coverage sufficient| SYN[synthesize_report]
    CV -->|budget exhausted| FIN[finish_with_limitations]
    FIN --> SYN

    SYN --> VR[validate_final_report]
    VR --> PR[persist_report]
    PR --> END([END])

    V -.->|materially ambiguous| CLAR[request_clarification]
    CLAR -.-> END
    V -.->|invalid| FAIL[finish_failed]
    P -.->|error| FAIL
    S -.->|error| FAIL
    FAIL -.-> END
```

**Graph state is a reference, not a payload.** Only ids and compact metadata travel between nodes.
Full page text lives in storage; the graph holds `storage_reference`.

---

## 2. Stage-by-stage contract

Each stage below states: what it receives, what it produces, its failure behaviour. These are the
node contracts the implementation must satisfy.

### Stage 1 — `validate_request`

**Input:** research question, optional context, depth, report format, language, domain/source
preferences, exclusions, audience.

**Does:** validates and applies sensible defaults. If the question is *materially* ambiguous, either
ask a clarification question or **state the assumptions explicitly** and continue.

**Output:** normalized `ResearchRequest` + `assumptions: list[str]`.

**Fails when:** question is empty, too short, or exceeds 2000 chars → `422`, no job created.

> Do not silently guess. Any assumption must be visible to the user in the report's limitations
> section.

---

### Stage 2 — `plan_research`

**Output is structured, never prose.** A typed object, not a paragraph the next node has to parse.

The planner must:
1. Restate the objective.
2. Identify key subquestions.
3. Break the work into independent research tasks.
4. Name required evidence types.
5. Name useful source categories.
6. Set a research budget.
7. Define stopping criteria.

**Output:** `ResearchPlan { objective, subquestions[], tasks[], evidence_types[], source_categories[], budget, stopping_criteria }`.

**Writes:** one `research_tasks` row per task, `status='pending'`. Emits `plan.created`.

---

### Stage 3 — `dispatch_research_tasks`

Creates independent tasks such as: academic research, industry/company info, recent news, statistics
and quantitative evidence, competitor analysis, counterarguments and contradictory evidence.

**Parallelism is bounded** by provider limits, concurrency controls, deadlines, and budget.

> Start with **one** agent implementation and a task list, not a swarm of specialists. Add specialists
> only when an eval shows they measurably beat the single agent.

---

### Stage 4 — `parallel_search`

Per task:
1. Generate focused search queries.
2. Call the configured search provider (through `SearchProvider`).
3. Collect candidate results.
4. Normalize URLs.
5. Remove duplicate / near-duplicate sources.
6. Score for relevance and quality.
7. Preserve title, URL, domain, publication date (when available), retrieval time, metadata.
8. Apply source-count and time limits.

**Priority:** primary sources, official docs, research papers, original datasets, credible reporting.

**Hard rule:** never invent search results, URLs, publication dates, or source metadata. If the
provider does not return a date, `publication_date` is `NULL`.

**Writes:** `sources` rows (unique per `canonical_url` per job). Emits `search.completed`,
`source.discovered`.

---

### Stage 5 — `fetch_and_extract`

Fetch permitted pages with timeouts and size limits. Extract: title, main text, author (when
available), publication date (when available), canonical URL, relevant sections, retrieval timestamp,
extraction status.

**Must handle gracefully:** inaccessible pages, paywalls, malformed HTML, rate limits, extraction
failures. A failed extraction sets `extraction_status='failed'` — it does not abort the job.

**Storage:** full text goes to storage behind `storage_reference`; the `sources` row keeps only
compact metadata. Do not store unnecessary personal information or excessive raw content.

---

### Stage 6 — `extract_evidence`

Extract atomic claims. Each `evidence` row carries: claim text, supporting quotation, source id,
source URL, section/location, publication date, evidence type, confidence/quality, associated
subquestion, and whether it is **direct / indirect / contextual**.

**Hard rule:** evidence must be traceable to an actual source. Never present a model-generated
statement as externally verified evidence without source support.

---

### Stage 7 — `deduplicate_evidence`

- Detect duplicate sources (same `content_hash`, or same canonical URL after redirect).
- Detect repeated claims across sources.
- Identify **contradictory** evidence.
- Distinguish factual disagreement from differences in scope, definitions, geography, or time period.
- **Preserve meaningful disagreement** — do not silently pick a side.
- Give newer sources priority **only when recency is relevant**. Newer ≠ more accurate.

---

### Stage 8 — `verify_claims`

A verifier/critic assesses:
- Does the source actually support the claim?
- Does the citation point to the correct source?
- Does the claim overstate the evidence?
- Are dates, quantities, names, comparisons consistent?
- Is the evidence current enough for the question?
- Has counterevidence been considered?
- Is uncertainty clearly expressed?

**Hard rule:** an LLM confidence score is **not** proof of truth. Use explicit evidence checks and
preserve uncertainty.

**Writes:** `evidence.verification_status` ∈ `supported | partially_supported | contradicted |
unsupported`. Emits `verification.completed`.

---

### Stage 9 — `evaluate_coverage`

Tracks: planned tasks, completed tasks, unresolved questions, source coverage, evidence quality,
important missing information, contradictory findings, remaining budget.

Routing:

| Condition | Route |
|---|---|
| Coverage insufficient **and** budget remains **and** `iteration_count < max_iterations` | → `targeted_research` → Stage 4 |
| Coverage sufficient | → `synthesize_report` |
| Budget exhausted | → `finish_with_limitations` → `synthesize_report` |

**Loop guards (all configurable, all required):** iteration limit, timeout, source limit, token
budget, cost limit. Without these the graph can loop forever and burn credits.

Emits `coverage.evaluated`.

---

### Stage 10 — `synthesize_report`

Structured report containing, in order:
1. Title
2. Executive summary
3. Key findings
4. Detailed analysis
5. Thematic sections
6. Comparison tables where appropriate
7. Quantitative findings and charts where justified
8. **Conflicting evidence and alternative interpretations**
9. **Limitations and research gaps**
10. Recommendations, if requested
11. Conclusion
12. Numbered citations
13. Source bibliography

**Hard rule:** citations must connect to persisted `sources` rows. The writer may **not** invent
citation identifiers or unsupported references. If a claim has no source, it is written as
"not established by the retrieved sources", not as a fact.

Emits `report.generating`.

---

### Stage 11 — `validate_final_report`

Before completion:
- Validate citation identifiers — each maps to a real `sources.id`.
- Check factual claims have supporting evidence where required.
- Check structure and completeness.
- Flag unsupported / weakly supported claims.
- Ensure the report does not misrepresent source findings.
- Store the report + version metadata.
- Persist final job status.

**If validation fails:** repair the section, or record the limitation. **Never** mark research as
fully verified when it is not. That is the difference between `validated` and
`validated_with_limitations`.

Emits `report.validated`.

---

### Stage 12 — `persist_report`

**Does:** writes the `reports` row and its `report_citations` rows, sets
`research_jobs.status='completed'` with `completed_at`, and emits `job.completed`. The terminal status
is written in the same transaction as the report, so a report never exists under a job that is still
`running`.

**Output:** `final_report_id`.

**Fails when:** the write fails → `finish_failed` with a sanitized `error_summary`. The job never stays
`running` on an exception.

> The pipeline's responsibility ends here, at a persisted and validated report with resolvable
> citations. Reading, exporting, and organizing that report are API and UI concerns.

---

## 3. Graph state model

Typed, minimal, reference-based.

| Field | Type | Purpose |
|---|---|---|
| `research_id` | `UUID` | Job identity |
| `workspace_id` | `UUID` | Tenant scope — every read must filter by it |
| `question` | `str` | Original question |
| `context` | `str \| None` | User-supplied background |
| `configuration` | `dict` | Depth, format, language, audience, exclusions, budgets |
| `research_plan` | `ResearchPlan \| None` | Stage 2 output |
| `pending_tasks` | `list[UUID]` | Task ids still to run |
| `completed_tasks` | `list[UUID]` | Task ids done |
| `source_ids` | `list[UUID]` | Discovered sources (ids only) |
| `evidence_ids` | `list[UUID]` | Extracted evidence (ids only) |
| `unresolved_questions` | `list[str]` | Gaps found by coverage eval |
| `coverage_score` | `float \| None` | 0–1, computed by Stage 9 |
| `iteration_count` | `int` | Loop guard |
| `budget_remaining` | `dict` | searches, tokens, cost, seconds |
| `final_report_id` | `UUID \| None` | Stage 11 output |
| `errors` | `list[ErrorRecord]` | Non-fatal errors, sanitized |
| `cancellation_requested` | `bool` | Checked at every node boundary |

**Explicitly not in state:** page text, HTML, LLM prompts, provider payloads, secrets.

---

## 4. Node contract template

Every node must document, in code:

```
inputs:     which state fields it reads
outputs:    which state fields it writes
side effects: which tables it writes, which events it emits
timeout:    wall-clock limit
retries:    how many, with what backoff, and which errors are retryable
idempotent: yes/no — and the key that makes it so
failure:    abort job | record error and continue | route to finish_with_limitations
```

Nodes that write to the DB must be **idempotent** so a LangGraph checkpoint replay does not duplicate
sources or evidence. Natural keys: `(research_job_id, canonical_url)` for sources,
`(research_job_id, source_id, claim_hash)` for evidence.

---

## 5. Cancellation and resumability

- **Cancellation:** `cancellation_requested` is set via the API and re-read from the DB at each node
  boundary. A cancelled job stops at the next boundary, persists what it has, and emits
  `job.cancelled`. It must not leave the job stuck in `running`.
- **Resumability:** LangGraph checkpoints + persisted job state, designed together. In-memory state is
  never the only source of truth for a production job.
- **Disconnect ≠ cancel.** A browser closing the SSE stream must never stop research.
- **Retries:** controlled, with exponential backoff and jitter. Permanent failures (404, blocked
  domain, invalid API key) are **not** retried indefinitely.

---

## 6. Budget and loop limits

| Limit | Purpose |
|---|---|
| `max_iterations` | Coverage loop guard |
| `max_searches_per_job` | Search credit guard |
| `max_sources_per_job` | Storage + cost guard |
| `job_timeout_seconds` | Wall-clock guard |
| `token_budget` | LLM cost guard |
| `cost_limit` | Hard stop on estimated spend |
| `per_query_timeout`, `max_page_bytes` | Retrieval guard |

All default conservatively and all are configurable. Exceeding a budget routes to
`finish_with_limitations` — the report still ships, honestly labelled.

---

## 7. Unresolved design questions

1. **Re-entry point for `targeted_research`.** Re-enter at `parallel_search` (reusing the plan) or at
   `dispatch_research_tasks` (re-planning)? Re-planning is more accurate and more expensive.
2. **Agent topology.** The default is one agent with a task list; a specialized agent is added only
   when an eval shows it measurably beats the single agent.
3. **Verification granularity.** Inline per evidence (cheap calls, many of them) or batched per
   subquestion (fewer, noisier calls)?
