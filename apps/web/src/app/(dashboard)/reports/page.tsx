"use client";

// All research jobs with status filters; completed rows open their report.
// Pagination note explains that only the newest page is shown.

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { BookOpenCheck, Plus } from "lucide-react";

import { JobRow } from "@/components/research/job-row";
import { ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Alert, EmptyState, Skeleton } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { researchApi } from "@/lib/api/endpoints";
import { cn } from "@/lib/utils/cn";
import type { JobStatus } from "@/lib/api/types";

const FILTERS: Array<{ label: string; value: JobStatus | "all" }> = [
  { label: "All", value: "all" },
  { label: "Running", value: "running" },
  { label: "Completed", value: "completed" },
  { label: "Failed", value: "failed" },
  { label: "Cancelled", value: "cancelled" },
];

export default function ReportsPage() {
  const [filter, setFilter] = useState<JobStatus | "all">("all");

  const jobs = useQuery({
    queryKey: ["research", "reports", filter],
    queryFn: () =>
      researchApi.list({ limit: 50, ...(filter === "all" ? {} : { status: filter }) }),
  });

  return (
    <div>
      <PageHeader
        eyebrow="Library"
        title="Saved reports"
        description="Every research job you have started, with its report once the run completes."
        actions={
          <ButtonLink href="/research/new" size="sm">
            <Plus className="size-3.5" aria-hidden />
            New research
          </ButtonLink>
        }
      />

      <div className="mb-4 flex flex-wrap gap-1.5" role="tablist" aria-label="Filter by status">
        {FILTERS.map((option) => (
          <button
            key={option.value}
            type="button"
            role="tab"
            aria-selected={filter === option.value}
            onClick={() => setFilter(option.value)}
            className={cn(
              "rounded-full border px-3 py-1.5 text-xs font-medium transition-colors",
              filter === option.value
                ? "border-accent/25 bg-accent-soft text-accent"
                : "border-line bg-surface text-muted hover:text-ink",
            )}
          >
            {option.label}
          </button>
        ))}
      </div>

      {jobs.isError ? (
        <Alert tone="error" title="Could not load research">
          {(jobs.error as Error).message}
        </Alert>
      ) : jobs.isLoading ? (
        <Card>
          <div className="space-y-4 p-5">
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="h-4 w-3/5" />
          </div>
        </Card>
      ) : (jobs.data?.items.length ?? 0) === 0 ? (
        <EmptyState
          icon={<BookOpenCheck className="size-5" />}
          title={filter === "all" ? "Nothing here yet" : `No ${filter} jobs`}
          description={
            filter === "all"
              ? "Start a research question and its progress will show up here."
              : "Try another status filter, or start a new research job."
          }
          action={<ButtonLink href="/research/new">Start research</ButtonLink>}
        />
      ) : (
        <Card>
          {jobs.data?.items.map((job) => (
            <JobRow key={job.id} job={job} />
          ))}
        </Card>
      )}

      {jobs.data?.next_cursor ? (
        <p className="mt-4 text-center text-xs text-muted">
          Showing the newest 50 jobs. Older ones are still available through the API.
        </p>
      ) : null}
    </div>
  );
}
