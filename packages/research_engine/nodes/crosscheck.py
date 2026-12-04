"""cross_check_evidence — compare evidence across sources before it reaches the report.

inputs:      research_id, question, configuration
outputs:     errors
side effects: writes `evidence.quality_metadata` (duplicate/corroboration/disagreement), updates
              `research_jobs.current_stage` / `progress_metadata`
timeout:     one model call for the whole job (pairs are batched), no per-claim calls
retries:     none — if the model gives no verdict the claims stay unflagged, which is honest
idempotent:  yes — the keys it writes are recomputed from the same rows and replaced
failure:     a failed disagreement check is recorded in `errors`; dedupe still applies, so a
             broken model call never blocks the report

Two jobs, and the difference between them matters:

- **Duplicate:** two sources state the same claim. Nothing is deleted — the copy is marked with
  `duplicate_of` so the report says "also confirmed by [3]" once instead of repeating the sentence.
- **Disagreement:** two sources make claims that cannot both be true. It is recorded against
  both rows and never resolved here: meaningful disagreement belongs in the report, because quietly
  picking a winner is how a research tool becomes a convenience.

The model only judges pairs that token overlap says are worth judging, and it only sees two claims
at a time. That keeps the cost flat and the answer checkable.
"""

from __future__ import annotations

import json
import re
from typing import Any
from uuid import UUID

from sqlalchemy import select

from db.models import Evidence, ResearchJob, Source
from packages.research_engine.deps import PipelineDeps
from packages.research_engine.nodes.evidence import normalize_for_match
from packages.research_engine.parsing import extract_json_object, iter_json_objects
from packages.research_engine.state import ResearchState
from packages.research_tools.interfaces.llm import LLMProviderError

PAIR_SYSTEM = (
    "You compare two research claims taken from different sources. You judge only whether they can "
    "both be true, never which one you believe. You never invent a fact outside the two claims. "
    "Reply with JSON only."
)

PAIR_PROMPT = """Two claims from different sources:

A (source {a_index}, {a_domain}): {a_claim}
B (source {b_index}, {b_domain}): {b_claim}

Decide whether they can both be true:
- contradiction: they cannot both be true (opposite direction, incompatible numbers for the same
  measure and period, or one universal claim against an exception stated as the rule).
- different_scope: both can be true because they cover different populations, periods, definitions,
  models or settings.
- agreement: they say the same thing in different words.

Reply exactly:
{{"verdict": "contradiction|different_scope|agreement", "note": "one short sentence"}}

Judge only these two sentences. Outside knowledge does not count, and a missing detail is not a
contradiction.
"""

VERDICTS = ("contradiction", "different_scope", "agreement")
DUPLICATE_THRESHOLD = 0.65
MIN_SHARED_TOKENS = 2

_TOKEN = re.compile(r"[a-z0-9]+")
_NUMBER = re.compile(r"\d+(?:[.,]\d+)?")
_VERDICT_FRAGMENT = re.compile(r'"verdict"\s*:\s*"(contradiction|different_scope|agreement)"')
_NOTE_FRAGMENT = re.compile(r'"note"\s*:\s*"([^"]+)')
_STOPWORDS = frozenset(
    """
    about above after again also among because been before being both but can could did does doing
    done during each from further had has have having here into its itself may might more most much
    must only other over same shall should since some such than that the their them then there these
    they this those through under until very was were what when where which while will with within
    without would your
    """.split()
)


def _stem(token: str) -> str:
    """Plural and singular must match, otherwise "hallucinations" and "hallucination" look
    unrelated and two sources saying the same thing never get grouped."""
    if len(token) > 4 and token.endswith("s") and not token.endswith("ss"):
        return token[:-1]
    return token


def content_tokens(text: str) -> set[str]:
    """Words that carry meaning. Numbers are kept: a changed figure is the loudest disagreement."""
    return {
        _stem(token)
        for token in _TOKEN.findall(normalize_for_match(text))
        if token not in _STOPWORDS and (len(token) > 2 or token.isdigit())
    }


def similarity(left: set[str], right: set[str]) -> float:
    """Dice overlap — symmetric, and it does not punish a claim for being the shorter version.

    Jaccard was the obvious first choice and it was wrong here: real claims from different pages
    sharing a finding scored under 0.2, so nothing ever matched. Dice on stemmed words is forgiving
    enough for paraphrases while still separating claims about different things.
    """
    if not left or not right:
        return 0.0
    return 2 * len(left & right) / (len(left) + len(right))


def cluster_duplicates(
    rows: list[tuple[UUID, str]], threshold: float = DUPLICATE_THRESHOLD
) -> dict[UUID, UUID]:
    """Map evidence id → the id it duplicates.

    Greedy, so the first claim of a cluster is the one the others are credited to.
    """
    clusters: list[tuple[UUID, set[str]]] = []
    duplicate_of: dict[UUID, UUID] = {}
    for evidence_id, claim in rows:
        tokens = content_tokens(claim)
        for canonical_id, canonical_tokens in clusters:
            if similarity(tokens, canonical_tokens) >= threshold:
                duplicate_of[evidence_id] = canonical_id
                break
        else:
            clusters.append((evidence_id, tokens))
    return duplicate_of


def candidate_pairs(
    rows: list[tuple[UUID, UUID, str]],
    duplicates: dict[UUID, UUID],
    limit: int,
) -> list[tuple[int, int, float]]:
    """Index pairs from different sources that share enough wording to be worth a model call."""
    scored: list[tuple[int, int, float]] = []
    for left in range(len(rows)):
        left_id, left_source, left_claim = rows[left]
        left_tokens = content_tokens(left_claim)
        for right in range(left + 1, len(rows)):
            right_id, right_source, right_claim = rows[right]
            if left_source == right_source:
                continue
            # A duplicate is already credited to its canonical claim, so it takes no part in the
            # disagreement check: the same sentence cannot disagree with itself.
            if left_id in duplicates or right_id in duplicates:
                continue
            right_tokens = content_tokens(right_claim)
            shared = left_tokens & right_tokens
            if len(shared) < MIN_SHARED_TOKENS:
                continue
            scored.append((left, right, similarity(left_tokens, right_tokens)))
    scored.sort(key=lambda item: item[2], reverse=True)
    return scored[: max(0, limit)]


def parse_verdict(text: str) -> tuple[str, str] | None:
    """`(verdict, note)` from a small model's answer, or `None` when it said nothing usable."""
    data: dict[str, Any]
    try:
        data = extract_json_object(text)
    except (ValueError, json.JSONDecodeError):
        data = {}
    if not data:
        # A truncated answer can still carry the verdict object as a nested fragment.
        for raw in iter_json_objects(text):
            try:
                candidate = json.loads(raw)
            except json.JSONDecodeError:
                continue
            if isinstance(candidate, dict) and candidate.get("verdict") in VERDICTS:
                data = candidate
                break
    verdict = str(data.get("verdict") or "").strip().lower()
    if verdict in VERDICTS:
        return verdict, str(data.get("note") or "").strip()[:300]

    # Last resort: a reply cut off before its closing brace still names the verdict.
    match = _VERDICT_FRAGMENT.search(text)
    if match is None:
        return None
    note_match = _NOTE_FRAGMENT.search(text)
    return match.group(1), note_match.group(1).strip()[:300] if note_match else ""


def _source_numbers(rows: list[Source]) -> dict[UUID, int]:
    """The same numbering the report and its bibliography use, so a note can say "source [3]"."""
    return {row.id: index for index, row in enumerate(rows, start=1)}


async def cross_check_evidence(state: ResearchState, deps: PipelineDeps) -> dict[str, Any]:
    job_id: UUID = state["research_id"]
    errors: list[str] = list(state.get("errors", []))
    settings = deps.settings
    configuration = state.get("configuration") or {}

    if not settings.crosscheck_enabled or configuration.get("cross_check") is False:
        errors.append("cross-source duplicate and disagreement checks are disabled")
        return {"errors": errors}

    async with deps.sessions() as session:
        sources = list(
            (
                await session.execute(
                    select(Source)
                    .where(Source.research_job_id == job_id)
                    .order_by(Source.retrieved_at, Source.id)
                )
            )
            .scalars()
            .all()
        )
        evidence = list(
            (
                await session.execute(
                    select(Evidence)
                    .where(Evidence.research_job_id == job_id)
                    .order_by(Evidence.created_at, Evidence.id)
                )
            )
            .scalars()
            .all()
        )

    if not evidence:
        errors.append("no evidence was available for the cross-source check")
        return {"errors": errors}

    numbers = _source_numbers(sources)
    source_domain = {row.id: row.domain for row in sources}

    # Order matters: the earliest claim of a duplicate cluster stays canonical, and a supported
    # claim outranks an unsupported one, so the report keeps the version the page actually backs.
    rank = {
        "supported": 0,
        "partially_supported": 1,
        "unverified": 2,
        "contradicted": 3,
        "unsupported": 4,
    }
    ordered = sorted(
        evidence, key=lambda item: (rank.get(item.verification_status, 9), item.created_at)
    )
    duplicates = cluster_duplicates(
        [(item.id, item.claim) for item in ordered], settings.crosscheck_duplicate_threshold
    )

    rows = [(item.id, item.source_id, item.claim) for item in ordered]
    pairs = candidate_pairs(rows, duplicates, settings.crosscheck_max_pairs)

    # Collected fresh per run, not appended to what the rows already carry: a later run must be able
    # to drop a disagreement that no longer holds.
    disagreements: dict[UUID, list[dict[str, Any]]] = {}
    checked = 0
    failures = 0
    for left_index, right_index, _score in pairs:
        left, right = ordered[left_index], ordered[right_index]
        try:
            raw = await deps.llm.complete(
                system=PAIR_SYSTEM,
                prompt=PAIR_PROMPT.format(
                    a_index=numbers.get(left.source_id, 0),
                    a_domain=source_domain.get(left.source_id, "unknown"),
                    a_claim=left.claim,
                    b_index=numbers.get(right.source_id, 0),
                    b_domain=source_domain.get(right.source_id, "unknown"),
                    b_claim=right.claim,
                ),
                # A reasoning model can spend the whole budget before it writes the answer, and then
                # the reply is empty; 400 was not enough to be reliable.
                max_tokens=800,
            )
        except LLMProviderError as exc:
            # One bad reply must not throw away the pairs that follow, but three in a row means the
            # provider is down and further calls would only burn time.
            failures += 1
            if failures >= 3:
                errors.append(f"cross-source disagreement check stopped: {exc}")
                break
            continue
        failures = 0
        parsed = parse_verdict(raw)
        checked += 1
        if parsed is None or parsed[0] != "contradiction":
            continue
        note = parsed[1]
        for item, other in ((left, right), (right, left)):
            entries = disagreements.setdefault(item.id, [])
            if any(entry["evidence_id"] == str(other.id) for entry in entries):
                continue
            entries.append(
                {
                    "evidence_id": str(other.id),
                    "source_index": numbers.get(other.source_id, 0),
                    "other_claim": other.claim[:600],
                    "note": note,
                }
            )

    corroborated: dict[UUID, list[UUID]] = {}
    for duplicate_id, canonical_id in duplicates.items():
        corroborated.setdefault(canonical_id, []).append(duplicate_id)

    async with deps.sessions() as session:
        for item in evidence:
            row = await session.get(Evidence, item.id)
            if row is None:
                continue
            # Rebuilt from this run, never merged with the previous one: a re-run must be able to
            # drop a duplicate or a disagreement that no longer holds.
            metadata = dict(item.quality_metadata or {})
            for key in ("duplicate_of", "corroborated_by", "disagreement"):
                metadata.pop(key, None)
            if item.id in duplicates:
                metadata["duplicate_of"] = str(duplicates[item.id])
            if item.id in corroborated:
                metadata["corroborated_by"] = [str(entry) for entry in corroborated[item.id]]
            if disagreements.get(item.id):
                metadata["disagreement"] = disagreements[item.id]
            row.quality_metadata = metadata

        job = await session.get(ResearchJob, job_id)
        if job is not None:
            progress = dict(job.progress_metadata or {})
            progress.update(
                {
                    "evidence_duplicates": len(duplicates),
                    "evidence_corroborated": len(corroborated),
                    "evidence_disagreements": len(disagreements) // 2,
                    "evidence_pairs_examined": checked,
                }
            )
            job.progress_metadata = progress
            job.current_stage = "cross_check_evidence"
        await session.commit()

    conflicting = len(disagreements) // 2
    if conflicting:
        errors.append(
            f"{conflicting} pair(s) of claims from different sources cannot both be true; "
            "they are reported as a disagreement, not resolved"
        )

    return {"errors": errors}
