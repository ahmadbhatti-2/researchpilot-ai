// Shows which pipeline stage is running and which finished.
// Stages are shown instead of a percentage no one can compute honestly.

import { Check, Circle, Dot } from "lucide-react";

import type { JobStatus } from "@/lib/api/types";
import { cn } from "@/lib/utils/cn";
import { stageLabel } from "@/lib/utils/format";

const STAGES = [
  "plan_research",
  "parallel_search",
  "fetch_and_extract",
  "extract_evidence",
  "evaluate_coverage",
  "targeted_search",
  "verify_claims",
  "cross_check_evidence",
  "synthesize_report",
  "validate_final_report",
  "persist_report",
];

/**
 * Shows which pipeline stage is running and which are already finished.
 * It deliberately shows stages, not a percentage: the pipeline cannot know a true completion
 * fraction, and a fake number would be worse than none.
 */
export function StageProgress({ stage, status }: { stage: string | null; status: JobStatus }) {
  const currentIndex = stage ? STAGES.indexOf(stage) : -1;
  const finished = status === "completed";

  return (
    <ol className="space-y-0">
      {STAGES.map((item, index) => {
        const done = finished || index < currentIndex;
        const active = item === stage && status === "running";
        return (
          <li key={item} className="relative flex gap-3 pb-3 last:pb-0">
            {index < STAGES.length - 1 ? (
              <span
                className={cn(
                  "absolute top-5 left-[7px] h-[calc(100%-12px)] w-px",
                  done ? "bg-success/40" : "bg-line",
                )}
                aria-hidden
              />
            ) : null}
            <span className="relative z-10 mt-1" aria-hidden>
              {done ? (
                <span className="flex size-3.5 items-center justify-center rounded-full bg-success text-white">
                  <Check className="size-2.5" />
                </span>
              ) : active ? (
                <span className="flex size-3.5 items-center justify-center rounded-full border-2 border-accent bg-surface">
                  <span className="size-1.5 animate-pulse rounded-full bg-accent" />
                </span>
              ) : index === currentIndex + 1 && status === "running" ? (
                <Circle className="size-3.5 text-line-strong" />
              ) : (
                <Dot className="size-3.5 text-line-strong" />
              )}
            </span>
            <div className="min-w-0">
              <p
                className={cn(
                  "text-sm",
                  active ? "font-medium text-ink" : done ? "text-body" : "text-faint",
                )}
              >
                {stageLabel(item)}
              </p>
              {active ? (
                <p className="text-xs text-muted">Working on this stage now</p>
              ) : null}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
