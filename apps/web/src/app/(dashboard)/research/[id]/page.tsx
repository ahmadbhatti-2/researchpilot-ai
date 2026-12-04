"use client";

// Live workspace for one job: stages, honest progress counts, plan tasks,
// sources and the event stream with cancel/resume.

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  Ban,
  BookOpenCheck,
  FileText,
  RefreshCw,
  Search,
  XCircle,
} from "lucide-react";

import { EventTimeline } from "@/components/research/event-timeline";
import { SourcesList } from "@/components/research/sources-list";
import { StageProgress } from "@/components/research/stage-progress";
import { StatusBadge } from "@/components/research/status-badge";
import { Alert, EmptyState, Skeleton } from "@/components/ui/feedback";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/card";
import { useJobStream } from "@/hooks/use-job-stream";
import { ApiError } from "@/lib/api/client";
import { researchApi } from "@/lib/api/endpoints";
import { formatDateTime, isTerminal, progressLabel, relativeTime, stageLabel } from "@/lib/utils/format";

function Stat({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="rounded-lg border border-line bg-canvas/40 px-3 py-2">
      <p className="text-lg font-semibold text-ink">{value}</p>
      <p className="text-[0.7rem] text-muted">{label}</p>
    </div>
  );
}

export default function ResearchWorkspacePage() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const queryClient = useQueryClient();
  const [actionError, setActionError] = useState<string | null>(null);

  const job = useQuery({
    queryKey: ["research", id],
    queryFn: () => researchApi.get(id),
    refetchInterval: (query) =>
      query.state.data && isTerminal(query.state.data.status) ? false : 4000,
  });

  const tasks = useQuery({
    queryKey: ["research", id, "tasks"],
    queryFn: () => researchApi.tasks(id),
    refetchInterval: job.data && !isTerminal(job.data.status) ? 6000 : false,
  });

  const sources = useQuery({
    queryKey: ["research", id, "sources"],
    queryFn: () => researchApi.sources(id),
    refetchInterval: job.data && !isTerminal(job.data.status) ? 6000 : false,
  });

  const buffered = useJobStream(id, Boolean(job.data && !isTerminal(job.data.status)));

  // Each streamed event means the server wrote something new, so re-read the status lists.
  useEffect(() => {
    if (buffered.events.length === 0) return;
    void queryClient.invalidateQueries({ queryKey: ["research", id] });
    void queryClient.invalidateQueries({ queryKey: ["research", id, "tasks"] });
    void queryClient.invalidateQueries({ queryKey: ["research", id, "sources"] });
  }, [buffered.events.length, queryClient, id]);

  const cancel = useMutation({
    mutationFn: () => researchApi.cancel(id),
    onSuccess: () => {
      setActionError(null);
      void queryClient.invalidateQueries({ queryKey: ["research", id] });
      void queryClient.invalidateQueries({ queryKey: ["research"] });
    },
    onError: (error) =>
      setActionError(error instanceof ApiError ? error.message : "Could not cancel the job"),
  });

  const resume = useMutation({
    mutationFn: () => researchApi.resume(id),
    onSuccess: () => {
      setActionError(null);
      void queryClient.invalidateQueries({ queryKey: ["research", id] });
      void queryClient.invalidateQueries({ queryKey: ["research"] });
    },
    onError: (error) =>
      setActionError(error instanceof ApiError ? error.message : "Could not resume the job"),
  });

  if (job.isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-2/3" />
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (job.isError || !job.data) {
    const notFound = job.error instanceof ApiError && job.error.status === 404;
    return (
      <div className="py-10">
        <EmptyState
          icon={<XCircle className="size-5" />}
          title={notFound ? "Research job not found" : "Could not load this research"}
          description={
            notFound
              ? "It may have been deleted, or it belongs to another workspace."
              : (job.error as Error)?.message ?? "The API is not reachable right now."
          }
          action={<ButtonLink href="/dashboard" variant="secondary">Back to dashboard</ButtonLink>}
        />
      </div>
    );
  }

  const data = job.data;
  const running = data.status === "running" || data.status === "queued";
  const numericProgress = Object.entries(data.progress).filter(
    ([key, value]) => typeof value === "number" && key !== "coverage_round",
  );
  const gaps = Array.isArray(data.progress.coverage_gaps)
    ? (data.progress.coverage_gaps as string[])
    : [];

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/reports"
          className="inline-flex items-center gap-1.5 text-xs text-muted hover:text-ink"
        >
          <ArrowLeft className="size-3.5" aria-hidden />
          All research
        </Link>
        <div className="mt-2 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <h1 className="text-xl leading-snug font-semibold tracking-tight text-ink">
              {data.question}
            </h1>
            <div className="mt-2 flex flex-wrap items-center gap-2.5 text-xs text-muted">
              <StatusBadge status={data.status} />
              <span>Started {formatDateTime(data.created_at)}</span>
              {data.completed_at ? <span>· Finished {relativeTime(data.completed_at)}</span> : null}
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {data.status === "completed" ? (
              <ButtonLink href={`/research/${id}/report`}>
                <BookOpenCheck className="size-4" aria-hidden />
                Open report
              </ButtonLink>
            ) : null}
            {running ? (
              <Button
                variant="secondary"
                loading={cancel.isPending}
                onClick={() => {
                  if (window.confirm("Cancel this job? The worker stops after the current stage.")) {
                    cancel.mutate();
                  }
                }}
              >
                <Ban className="size-4" aria-hidden />
                Cancel
              </Button>
            ) : null}
            {data.status === "failed" || data.status === "cancelled" ? (
              <Button loading={resume.isPending} onClick={() => resume.mutate()}>
                <RefreshCw className="size-4" aria-hidden />
                Resume
              </Button>
            ) : null}
          </div>
        </div>
      </div>

      {actionError ? <Alert tone="error">{actionError}</Alert> : null}
      {data.status === "failed" ? (
        <Alert tone="error" title="This run stopped with an error">
          {data.error_summary ?? "No detail was recorded."} Resuming clears the partial artifacts and
          starts again from planning.
        </Alert>
      ) : null}
      {data.status === "cancelled" ? (
        <Alert tone="info" title="Cancelled">
          The job stopped before writing a report. You can resume it, or start a fresh question.
        </Alert>
      ) : null}
      {buffered.error ? <Alert tone="info">{buffered.error}</Alert> : null}

      <Card>
        <CardBody className="flex flex-col gap-5 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="text-[0.7rem] font-semibold tracking-[0.08em] text-faint uppercase">
              Current phase
            </p>
            <p className="mt-1 text-[0.95rem] font-medium text-ink">{stageLabel(data.current_stage)}</p>
            <p className="mt-0.5 text-xs text-muted">
              {running
                ? "The worker is running. You can close this tab; the job keeps going."
                : data.status === "completed"
                  ? "All stages finished. The report is ready to read."
                  : "This job is not running."}
            </p>
          </div>
          {numericProgress.length > 0 ? (
            <div className="grid shrink-0 grid-cols-2 gap-2 sm:grid-cols-3">
              {numericProgress.slice(0, 6).map(([key, value]) => (
                <Stat key={key} label={progressLabel(key)} value={String(value)} />
              ))}
            </div>
          ) : null}
        </CardBody>
      </Card>

      <div className="grid gap-6 lg:grid-cols-[1fr_1.25fr]">
        <Card className="h-fit">
          <CardHeader>
            <CardTitle>Pipeline</CardTitle>
          </CardHeader>
          <CardBody className="p-5">
            <StageProgress stage={data.current_stage} status={data.status} />
          </CardBody>
        </Card>

        <Card className="h-fit overflow-hidden">
          <EventTimeline events={buffered.events} connected={buffered.connected} />
        </Card>
      </div>

      {gaps.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>Coverage gaps flagged by the agent</CardTitle>
          </CardHeader>
          <CardBody className="flex flex-wrap gap-2 p-5">
            {gaps.map((gap) => (
              <span
                key={gap}
                className="rounded-full border border-warning/25 bg-warning-soft px-2.5 py-1 text-xs text-warning"
              >
                {gap}
              </span>
            ))}
          </CardBody>
        </Card>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="overflow-hidden">
          <CardHeader className="flex items-center justify-between">
            <CardTitle>Research plan</CardTitle>
            <span className="text-xs text-muted">{tasks.data?.length ?? 0} tasks</span>
          </CardHeader>
          {tasks.data && tasks.data.length > 0 ? (
            <ul className="divide-y divide-line">
              {tasks.data.map((task) => (
                <li key={task.id} className="flex items-start gap-3 px-5 py-3">
                  <span
                    className={`mt-1.5 size-2 shrink-0 rounded-full ${
                      task.status === "completed"
                        ? "bg-success"
                        : task.status === "failed"
                          ? "bg-danger"
                          : task.status === "running"
                            ? "animate-pulse bg-accent"
                            : "bg-line-strong"
                    }`}
                    aria-hidden
                  />
                  <div className="min-w-0">
                    <p className="text-sm text-body">{task.task_description}</p>
                    <p className="mt-0.5 text-xs text-faint">
                      {task.task_type.replaceAll("_", " ")} · {task.status}
                      {task.attempts > 1 ? ` · ${task.attempts} attempts` : ""}
                    </p>
                    {task.error_summary ? (
                      <p className="mt-1 text-xs text-danger">{task.error_summary}</p>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-5 py-6 text-sm text-muted">
              {running ? "The planner has not written subquestions yet." : "No tasks were recorded."}
            </p>
          )}
        </Card>

        <Card className="overflow-hidden">
          <CardHeader className="flex items-center justify-between">
            <CardTitle>Sources</CardTitle>
            <span className="text-xs text-muted">{sources.data?.length ?? 0} collected</span>
          </CardHeader>
          {sources.isLoading ? (
            <div className="space-y-3 p-5">
              <Skeleton className="h-5 w-3/4" />
              <Skeleton className="h-5 w-2/3" />
            </div>
          ) : (
            <SourcesList sources={sources.data ?? []} />
          )}
        </Card>
      </div>

      {running ? (
        <p className="flex items-center gap-1.5 text-xs text-faint">
          <Search className="size-3.5" aria-hidden />
          Live updates arrive as each stage finishes; status also refreshes every few seconds.
        </p>
      ) : null}

      {data.status === "completed" ? (
        <Card>
          <CardBody className="flex flex-col items-start gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5">
              <FileText className="mt-0.5 size-4 text-accent" aria-hidden />
              <div>
                <p className="text-sm font-medium text-ink">The report is ready</p>
                <p className="text-xs text-muted">
                  Citations are numbered and link to the sources collected for this job.
                </p>
              </div>
            </div>
            <ButtonLink href={`/research/${id}/report`}>Read report</ButtonLink>
          </CardBody>
        </Card>
      ) : null}
    </div>
  );
}
