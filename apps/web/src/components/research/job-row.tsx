// One research job rendered as a row: question, status, stage and link.
// Used by the dashboard, reports and project pages.

import Link from "next/link";
import { ChevronRight } from "lucide-react";

import { StatusBadge } from "@/components/research/status-badge";
import type { ResearchListItem } from "@/lib/api/types";
import { relativeTime, stageLabel } from "@/lib/utils/format";

export function JobRow({ job }: { job: ResearchListItem }) {
  return (
    <Link
      href={`/research/${job.id}`}
      className="group flex items-center gap-4 border-b border-line px-5 py-3.5 last:border-b-0 hover:bg-canvas/60"
    >
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-ink">{job.question}</p>
        <p className="mt-0.5 text-xs text-muted">
          {job.status === "running" ? stageLabel(job.current_stage) : relativeTime(job.created_at)}
        </p>
      </div>
      <StatusBadge status={job.status} />
      <ChevronRight
        className="size-4 shrink-0 text-faint transition-transform group-hover:translate-x-0.5"
        aria-hidden
      />
    </Link>
  );
}
