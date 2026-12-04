"""Compare today's eval numbers against a stored baseline and fail on a real drop.

Run `--write-baseline` after a known-good run to record the numbers, then run it plain in CI
(or after a prompt/model change) to catch a regression that unit tests cannot see.
"""

from __future__ import annotations

import asyncio
import json
import pathlib
import uuid

from evals._common import Metric, build_parser, finish
from evals.citation_accuracy import measure as measure_citations
from evals.evidence_coverage import measure as measure_evidence
from evals.report_quality import measure as measure_quality

BASELINE_PATH = pathlib.Path(__file__).parent / "datasets" / "baseline.json"


async def measure_all(database_url: str, job_id: uuid.UUID | None, limit: int) -> list[Metric]:
    """All eval numbers with the bar switched off; only the baseline matters here."""
    measured: list[Metric] = []
    measured += await measure_citations(database_url, job_id=job_id, limit=limit, threshold=0.0)
    measured += await measure_evidence(database_url, job_id=job_id, limit=limit, threshold=0.0)
    measured += await measure_quality(database_url, job_id=job_id, limit=limit, threshold=0.0)
    return measured


async def measure(
    database_url: str,
    *,
    job_id: uuid.UUID | None = None,
    limit: int = 20,
    tolerance: float = 0.1,
) -> list[Metric]:
    measured = await measure_all(database_url, job_id, limit)
    if not BASELINE_PATH.exists():
        print(f"no baseline at {BASELINE_PATH}; run with --write-baseline first")
        return []

    baseline = json.loads(BASELINE_PATH.read_text(encoding="utf-8"))
    results: list[Metric] = []
    for metric in measured:
        # 10% slack by default: an eval that fires on noise gets ignored.
        recorded = baseline.get(metric.name, 0.0)
        results.append(
            Metric(
                f"{metric.name} (baseline {recorded:.3f})",
                metric.value,
                recorded * (1.0 - tolerance),
                metric.sample,
            )
        )
    return results


async def write_baseline(database_url: str, job_id: uuid.UUID | None, limit: int) -> int:
    measured = await measure_all(database_url, job_id, limit)
    if not measured:
        print("no data: run a research job first")
        return 2
    BASELINE_PATH.parent.mkdir(parents=True, exist_ok=True)
    payload = {metric.name: round(metric.value, 4) for metric in measured}
    BASELINE_PATH.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
    print(f"wrote {BASELINE_PATH}")
    for name, value in payload.items():
        print(f"  {name}: {value:.3f}")
    return 0


if __name__ == "__main__":
    parser = build_parser(
        __doc__ or "",
        threshold=0.0,
        threshold_help="unused; the bar comes from datasets/baseline.json",
    )
    parser.add_argument(
        "--tolerance",
        type=float,
        default=0.1,
        help="allowed relative drop before a metric counts as a regression",
    )
    parser.add_argument(
        "--write-baseline", action="store_true", help="record the current numbers as the baseline"
    )
    args = parser.parse_args()
    if args.write_baseline:
        raise SystemExit(
            asyncio.run(write_baseline(args.database_url, args.job_id, args.limit))
        )
    raise SystemExit(
        finish(
            asyncio.run(
                measure(
                    args.database_url,
                    job_id=args.job_id,
                    limit=args.limit,
                    tolerance=args.tolerance,
                )
            )
        )
    )
