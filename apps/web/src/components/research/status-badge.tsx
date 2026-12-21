// Maps backend status strings to human labels and quiet tones.
// Running carries a small accent dot; Complete uses a copper check seal.
// Nothing pulses or glows.

import { Badge } from "@/components/ui/badge";
import { DonePill } from "@/components/ui/done-mark";
import type { JobStatus } from "@/lib/api/types";

const LABELS: Record<JobStatus, string> = {
  queued: "Queued",
  running: "Running",
  completed: "Complete",
  failed: "Failed",
  cancelled: "Cancelled",
};

const TONES = {
  queued: "neutral",
  running: "accent",
  failed: "danger",
  cancelled: "warning",
} as const;

export function StatusBadge({ status }: { status: JobStatus | string }) {
  const value = (status in LABELS ? status : "queued") as JobStatus;
  if (value === "completed") return <DonePill>{LABELS.completed}</DonePill>;
  return (
    <Badge tone={TONES[value]}>
      <span className="size-1.5 rounded-full bg-current" aria-hidden />
      {LABELS[value]}
    </Badge>
  );
}

export { LABELS as STATUS_LABELS };
