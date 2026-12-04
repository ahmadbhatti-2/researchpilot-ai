// Maps backend status strings to human labels and colors.
// The running state also pulses, so progress is visible at a glance.

import { Badge } from "@/components/ui/badge";
import type { JobStatus } from "@/lib/api/types";

const LABELS: Record<JobStatus, string> = {
  queued: "Queued",
  running: "Running",
  completed: "Completed",
  failed: "Failed",
  cancelled: "Cancelled",
};

const TONES = {
  queued: "neutral",
  running: "accent",
  completed: "success",
  failed: "danger",
  cancelled: "warning",
} as const;

export function StatusBadge({ status }: { status: JobStatus | string }) {
  const value = (status in LABELS ? status : "queued") as JobStatus;
  return (
    <Badge tone={TONES[value]}>
      <span
        className={`size-1.5 rounded-full ${
          value === "running" ? "animate-pulse bg-accent" : "bg-current opacity-70"
        }`}
        aria-hidden
      />
      {LABELS[value]}
    </Badge>
  );
}

export { LABELS as STATUS_LABELS };
