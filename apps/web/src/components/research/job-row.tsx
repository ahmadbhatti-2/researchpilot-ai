// One research job rendered as a row: question, status, stage and link.
// Used by the dashboard, reports and project pages.

import Link from "next/link";
import { ChevronRight, Clock, FileText, Loader2, XCircle } from "lucide-react";

import { StatusBadge } from "@/components/research/status-badge";
import type { ResearchListItem } from "@/lib/api/types";
import { relativeTime, stageLabel } from "@/lib/utils/format";

function StatusIcon({ status }: { status: string }) {
  if (status === "running") return <Loader2 className="size-4 animate-spin text-accent" aria-hidden />;
  if (status === "completed") return <FileText className="size-4 text-muted" aria-hidden />;
  if (status === "failed") return <XCircle className="size-4 text-danger" aria-hidden />;
  return <Clock className="size-4 text-muted" aria-hidden />;
}

export function JobRow({ job }: { job: ResearchListItem }) {
  return (
    <Link
      href={`/research/${job.id}`}
      className="group flex items-center gap-3 border-b border-line px-4 py-3 transition-colors duration-150 last:border-b-0 hover:bg-surface-2 sm:px-5"
    >
      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-line bg-surface-2">
        <StatusIcon status={job.status} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-ink">{job.question}</p>
        <p className="mt-0.5 text-xs text-muted">
          {job.status === "running" ? stageLabel(job.current_stage) : relativeTime(job.created_at)}
        </p>
      </div>
      <StatusBadge status={job.status} />
      <ChevronRight
        className="size-4 shrink-0 text-faint transition-colors duration-150 group-hover:text-body"
        aria-hidden
      />
    </Link>
  );
}
