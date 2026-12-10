"""synthesize_report.

inputs:      question, subquestions, source_ids, errors
outputs:     report_title, report_markdown
side effects: none (persistence belongs to the next node)
timeout:     one model call
retries:     none inside the node — the worker owns retries
idempotent:  yes, it is a pure read + model call
failure:    raises; the worker marks the job `failed` with a sanitized summary

What the model sees per source: the evidence rows (claim + verbatim quote) with the verdict `
verify_claims` gave them, and the search snippet only as a fallback. That ordering is the point of
the whole pipeline — the report is written from quotes that were checked against real page text,
and a quote that failed the check is labelled as such instead of being quietly dropped.

The bibliography is generated from the `sources` rows, never by the model: a bibliography the model
can hallucinate is not a bibliography.
"""

from __future__ import annotations

import re
from typing import Any

from sqlalchemy import select

from db.models import Evidence, Source
from packages.research_engine.deps import PipelineDeps
from packages.research_engine.state import ResearchState

SYNTH_SYSTEM = (
    "You are a research analyst writing from retrieved sources only. You never claim something the "
    "provided sources do not support. Where sources disagree, you say so, not pick a side. "
    "You cite with bracketed numbers that refer to the numbered source list. When a source has a "
    "quote, you may only present the claim the quote actually supports."
)

SYNTH_PROMPT = """Research question: {question}

Subquestions explored:
{subquestions}

Numbered sources (the only allowed citations):
{sources}

Disagreements already detected between sources (report both sides, do not pick one):
{conflicts}

Write a Markdown report with these sections in order:
# <title>
## Executive Summary
## Key Findings
## Detailed Analysis
## Conflicting Evidence and Alternative Interpretations
## Limitations and Research Gaps
## Conclusion

Rules:
- Cite claims with [n] using only the numbers above.
- Prefer sources that carry a quote; a source marked "search snippet only" supports weaker claims.
- A quote marked [contradicted] or [unsupported] is not a finding: leave it out, or say the sources
  do not establish that point.
- A quote marked [unverified] is unconfirmed: use it for context, not as a settled fact.
- Where the disagreement list shows two sources apart, present both and name the difference; never
  merge them into one statement.
- If a point is not in the sources, say it is not established by the retrieved sources.
- Do not add a reference list; it is appended automatically.
- Be specific, no filler."""


def _format_sources(
    rows: list[Source],
    snippet_chars: int,
    evidence_by_source: dict[Any, list[Evidence]] | None = None,
    corroboration: dict[Any, list[int]] | None = None,
    budget_chars: int | None = None,
) -> str:
    """The numbered source list the writer may cite.

    `budget_chars` keeps the whole block inside the model's per-request ceiling (Groq's free tier
    answers HTTP 413 above 8K tokens *per request*, answer included). Every citation number is
    always kept, because a missing number would break the report; the text under it is shortened
    instead - first the search snippets, then the quote excerpts.
    """
    evidence_by_source = evidence_by_source or {}
    corroboration = corroboration or {}

    heads: list[str] = []
    snippets: list[str] = []
    for index, row in enumerate(rows, start=1):
        published = row.publication_date.isoformat() if row.publication_date else "unknown"
        heads.append(
            f"[{index}] {row.title or row.canonical_url}\n"
            f"    url: {row.canonical_url}\n"
            f"    published: {published}\n"
        )
        snippets.append(str((row.source_metadata or {}).get("snippet", ""))[:snippet_chars])

    quotes_per_row = [evidence_by_source.get(row.id) or [] for row in rows]
    no_quote = [index for index, quotes in enumerate(quotes_per_row) if not quotes]
    blocks = [
        _format_evidence(quotes, corroboration) for quotes in quotes_per_row
    ]

    allowance = snippet_chars
    excerpt_ratio = 1.0
    if budget_chars is not None:
        fixed = sum(len(head) for head in heads) + sum(len(block) for block in blocks)
        snippet_total = sum(min(len(snippets[i]), allowance) for i in no_quote)
        over = fixed + snippet_total - budget_chars
        if over > 0 and no_quote:
            # Snippets are the cheapest text to lose: the quote above them says the same things.
            # A very large source list can leave no room at all, and a citation number is worth
            # more than the paragraph under it.
            allowance = max(0, (budget_chars - fixed) // len(no_quote))
            over = fixed + allowance * len(no_quote) - budget_chars
        excerpt_chars = sum(
            len(item.supporting_excerpt) for quotes in quotes_per_row for item in quotes
        )
        if over > 0 and excerpt_chars:
            excerpt_ratio = max(0.15, (excerpt_chars - over) / excerpt_chars)
            blocks = [
                _format_evidence(quotes, corroboration, excerpt_ratio) for quotes in quotes_per_row
            ]

    lines: list[str] = []
    for index in range(len(rows)):
        snippet = snippets[index][:allowance] if not quotes_per_row[index] else ""
        excerpt_line = f"    excerpt: {snippet}\n" if snippet else ""
        lines.append(f"{heads[index]}{excerpt_line}{blocks[index]}")
    return "\n".join(lines)


def _format_evidence(
    quotes: list[Evidence], corroboration: dict[Any, list[int]], excerpt_ratio: float = 1.0
) -> str:
    if not quotes:
        return "    evidence: none (search snippet only)"
    parts: list[str] = []
    for item in quotes:
        also = corroboration.get(item.id) or []
        # Two sources making the same claim is stronger evidence, so it is said once and credited
        # instead of repeated as a second finding.
        suffix = f" (also stated by {', '.join(f'[{n}]' for n in also)})" if also else ""
        excerpt = item.supporting_excerpt
        if excerpt_ratio < 1.0:
            excerpt = excerpt[: max(80, int(len(excerpt) * excerpt_ratio))]
        parts.append(
            f"    - [{item.verification_status}] ({item.evidence_type}) "
            f"{item.claim}{suffix}\n      quote: {excerpt}"
        )
    return "    evidence:\n" + "\n".join(parts)


def _format_conflicts(rows: list[Evidence], number_by_source: dict[Any, int]) -> str:
    """One line per detected disagreement, written so the writer can keep both sides."""
    lines: list[str] = []
    seen: set[tuple[str, str]] = set()
    for item in rows:
        for entry in (item.quality_metadata or {}).get("disagreement") or []:
            other = str(entry.get("evidence_id") or "")
            first, second = sorted((str(item.id), other))
            key = (first, second)
            if not other or key in seen:
                continue
            seen.add(key)
            mine = number_by_source.get(item.source_id, 0)
            theirs = entry.get("source_index") or 0
            lines.append(
                f"- [{mine}] {item.claim}\n"
                f"  against [{theirs}] {entry.get('other_claim') or 'the other source'}"
                f"\n  difference: {entry.get('note') or 'the two claims cannot both be true'}"
            )
    return "\n".join(lines) if lines else "(none detected)"


LIMITATIONS_HEADING = re.compile(r"^#{1,3}.*\blimitations?\b", re.IGNORECASE | re.MULTILINE)
CONCLUSION_HEADING = re.compile(r"^#{1,3}\s*(conclusion|closing)", re.IGNORECASE | re.MULTILINE)
DEFAULT_LIMITATION = (
    "- The retrieved sources did not answer every part of the question; the findings above are "
    "limited to the cited sources."
)


def _ensure_limitations(body: str, notes: list[str]) -> str:
    """A report without a limitations section is not finished: the section is added when the model
    forgets it, from the retrieval problems the pipeline actually hit (never invented caveats)."""
    if LIMITATIONS_HEADING.search(body):
        return body

    lines = [f"- {note}" for note in notes] or [DEFAULT_LIMITATION]
    section = "## Limitations and Research Gaps\n\n" + "\n".join(lines)
    closing = CONCLUSION_HEADING.search(body)
    if closing:
        head = body[: closing.start()].rstrip()
        return f"{head}\n\n{section}\n\n{body[closing.start() :].lstrip()}"
    return f"{body.rstrip()}\n\n{section}"


def _split_title(markdown: str, question: str) -> tuple[str, str]:
    lines = markdown.splitlines()
    if lines and lines[0].lstrip().startswith("#"):
        return lines[0].lstrip("# ").strip() or question, "\n".join(lines[1:]).lstrip()
    return question[:200], markdown


def _bibliography(rows: list[Source]) -> str:
    lines = ["## Sources", ""]
    for index, row in enumerate(rows, start=1):
        title = row.title or row.domain
        published = f" ({row.publication_date.isoformat()})" if row.publication_date else ""
        lines.append(f"{index}. [{title}]({row.url}) — {row.domain}{published}")
    return "\n".join(lines)


async def synthesize_report(state: ResearchState, deps: PipelineDeps) -> dict[str, Any]:
    async with deps.sessions() as session:
        rows = (
            (
                await session.execute(
                    select(Source)
                    .where(Source.research_job_id == state["research_id"])
                    .order_by(Source.retrieved_at, Source.id)
                )
            )
            .scalars()
            .all()
        )

    if not rows:
        raise RuntimeError("no sources were retrieved, nothing to synthesize")

    async with deps.sessions() as session:
        evidence_rows = list(
            (
                await session.execute(
                    select(Evidence)
                    .where(Evidence.research_job_id == state["research_id"])
                    .order_by(Evidence.source_id, Evidence.created_at)
                )
            )
            .scalars()
            .all()
        )

    # A duplicate is a second source saying the same thing, not a second finding: it is dropped here
    # and credited to the canonical claim instead of repeating the sentence in the report.
    duplicates = [
        item for item in evidence_rows if (item.quality_metadata or {}).get("duplicate_of")
    ]
    canonical = [
        item for item in evidence_rows if not (item.quality_metadata or {}).get("duplicate_of")
    ]

    evidence_by_source: dict[Any, list[Evidence]] = {}
    for item in canonical:
        evidence_by_source.setdefault(item.source_id, []).append(item)

    number_by_source = {row.id: index for index, row in enumerate(rows, start=1)}
    evidence_source = {item.id: item.source_id for item in evidence_rows}
    corroboration: dict[Any, list[int]] = {}
    for item in duplicates:
        duplicate_id = item.id
        if duplicate_id is None:
            continue
        canonical_id = (item.quality_metadata or {}).get("duplicate_of")
        if canonical_id is None:
            continue
        # The duplicate's own source is what gets the corroboration note.
        duplicate_source = evidence_source.get(duplicate_id)
        if duplicate_source is None:
            continue
        number = number_by_source.get(duplicate_source)
        if number:
            corroboration.setdefault(canonical_id, []).append(number)

    subquestions = state.get("subquestions") or []
    limitations = state.get("errors") or []
    prompt = SYNTH_PROMPT.format(
        question=state["question"],
        subquestions="\n".join(f"- {q}" for q in subquestions) or "- (none)",
        sources=_format_sources(
            list(rows),
            deps.settings.snippet_chars,
            evidence_by_source,
            corroboration,
            budget_chars=deps.settings.synth_prompt_chars,
        ),
        conflicts=_format_conflicts(canonical, number_by_source),
    )
    if limitations:
        prompt += "\n\nAlso mention these retrieval problems under Limitations:\n" + "\n".join(
            f"- {item}" for item in limitations
        )

    body = await deps.llm.complete(
        system=SYNTH_SYSTEM, prompt=prompt, max_tokens=deps.settings.llm_max_tokens
    )
    title, rest = _split_title(body, state["question"])
    rest = _ensure_limitations(rest.strip(), limitations)
    markdown = f"# {title}\n\n{rest}\n\n{_bibliography(list(rows))}\n"

    return {
        "report_title": title[:300],
        "report_markdown": markdown,
        "source_ids": [row.id for row in rows],
    }
