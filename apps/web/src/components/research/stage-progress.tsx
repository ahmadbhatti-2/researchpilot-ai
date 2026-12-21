// Shows which pipeline stage is running and which finished.
// Stages are shown instead of a percentage no one can compute honestly.

import { motion } from "motion/react";
import { Check } from "lucide-react";

import type { JobStatus } from "@/lib/api/types";
import { cn } from "@/lib/utils/cn";
import { stageLabel } from "@/lib/utils/format";

export const STAGES = [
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

/** Position through the pipeline as a percentage, based on the current stage. */
export function stageProgressPercent(stage: string | null, status: JobStatus): number {
  if (status === "completed") return 100;
  const index = stage ? STAGES.indexOf(stage) : -1;
  if (index < 0) return 0;
  return Math.round(((index + 1) / STAGES.length) * 100);
}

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
          <motion.li
            key={item}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.3, delay: Math.min(index, 6) * 0.04, ease: [0.22, 1, 0.36, 1] }}
            className="relative flex gap-3 pb-3 last:pb-0"
          >
            {index < STAGES.length - 1 ? (
              <span
                className={cn(
                  "absolute top-5 left-[7px] h-[calc(100%-12px)] w-px",
                  done ? "bg-line-strong" : "bg-line",
                )}
                aria-hidden
              />
            ) : null}
            <span className="relative z-10 mt-1" aria-hidden>
              {done ? (
                <span className="flex size-3.5 items-center justify-center rounded-full border border-line-strong bg-surface-2 text-muted">
                  <Check className="size-2.5" />
                </span>
              ) : active ? (
                <span className="flex size-3.5 items-center justify-center rounded-full border border-accent bg-accent-soft">
                  <span className="size-1.5 rounded-full bg-accent" />
                </span>
              ) : (
                <span className="flex size-3.5 items-center justify-center">
                  <span className="size-2 rounded-full border border-line-strong" />
                </span>
              )}
            </span>
            <div className="min-w-0">
              <p
                className={cn(
                  "text-sm transition-colors duration-200",
                  active ? "font-medium text-ink" : done ? "text-body" : "text-faint",
                )}
              >
                {stageLabel(item)}
              </p>
              {active ? <p className="text-xs text-accent">Working on this stage now</p> : null}
            </div>
          </motion.li>
        );
      })}
    </ol>
  );
}
