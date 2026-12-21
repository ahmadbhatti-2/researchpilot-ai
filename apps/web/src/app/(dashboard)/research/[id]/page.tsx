"use client";

// Live workspace for one job: stages, honest progress counts, plan tasks,
// sources and the event stream with cancel/resume.

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { motion } from "motion/react";
import {
  ArrowLeft,
  ArrowRight,
  Ban,
  BookOpenCheck,
  Circle,
  FileText,
  Loader2,
  RefreshCw,
  XCircle,
} from "lucide-react";

import { EventTimeline } from "@/components/research/event-timeline";
import { SourcesList } from "@/components/research/sources-list";
import { StageProgress, STAGES, stageProgressPercent } from "@/components/research/stage-progress";
import { StatusBadge } from "@/components/research/status-badge";
import { DoneMark } from "@/components/ui/done-mark";
import { Alert, EmptyState, Skeleton } from "@/components/ui/feedback";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/card";
import { useJobStream } from "@/hooks/use-job-stream";
import { ApiError } from "@/lib/api/client";
import { researchApi } from "@/lib/api/endpoints";
import { cn } from "@/lib/utils/cn";
import { formatDateTime, isTerminal, progressLabel, relativeTime, stageLabel } from "@/lib/utils/format";

const EASE = [0.22, 1, 0.36, 1] as const;

function Stat({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="rounded-lg border border-line bg-surface-2 px-3.5 py-2.5">
      <p className="font-mono text-base font-medium text-ink tabular-nums">{value}</p>
      <p className="mt-0.5 text-[11px] text-muted">{label}</p>
    </div>
  );
}

const TASK_STATUS_LABELS: Record<string, string> = {
  completed: "Done",
  running: "In progress",
  failed: "Failed",
};

function TaskBullet({ status }: { status: string }) {
  if (status === "completed") return <DoneMark className="size-4 text-muted" />;
  if (status === "failed") return <XCircle className="size-4 text-danger" aria-hidden />;
  if (status === "running") return <Loader2 className="size-4 animate-spin text-accent" aria-hidden />;
  return <Circle className="size-4 text-faint" aria-hidden />;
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
        <Skeleton className="h-36 w-full rounded-card" />
        <div className="grid gap-6 lg:grid-cols-[1fr_1.25fr]">
          <Skeleton className="h-80 w-full rounded-card" />
          <Skeleton className="h-80 w-full rounded-card" />
        </div>
      </div>
    );
  }

  if (job.isError || !job.data) {
    const notFound = job.error instanceof ApiError && job.error.status === 404;
    return (
      <div className="py-10">
        <EmptyState
          icon={<XCircle className="size-4" />}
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
  const completed = data.status === "completed";
  const stageIndex = data.current_stage ? STAGES.indexOf(data.current_stage) : -1;
  const stageNumber = completed ? STAGES.length : stageIndex >= 0 ? stageIndex + 1 : 0;
  const percent = stageProgressPercent(data.current_stage, data.status);
  const numericProgress = Object.entries(data.progress).filter(
    ([key, value]) => typeof value === "number" && key !== "coverage_round",
  );
  const gaps = Array.isArray(data.progress.coverage_gaps)
    ? (data.progress.coverage_gaps as string[])
    : [];

  return (
    <div className="space-y-6">
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: EASE }}
        className="rounded-card border border-line bg-surface p-5 sm:p-6"
      >
        <Link
          href="/reports"
          className="group inline-flex items-center gap-1.5 text-xs text-muted transition-colors duration-150 hover:text-ink"
        >
          <ArrowLeft className="size-3.5 transition-transform duration-150 group-hover:-translate-x-0.5" aria-hidden />
          All research
        </Link>

        <div className="mt-3 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <h1 className="text-xl leading-snug font-medium tracking-[-0.01em] text-ink sm:text-[1.4rem]">
              {data.question}
            </h1>
            <div className="mt-2.5 flex flex-wrap items-center gap-2.5 text-xs text-muted">
              <StatusBadge status={data.status} />
              <span>Started {formatDateTime(data.created_at)}</span>
              {data.completed_at ? <span>· Finished {relativeTime(data.completed_at)}</span> : null}
            </div>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {completed ? (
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

        <div className="mt-5">
          <div className="flex items-center justify-between text-xs">
            <span className="text-body">
              {completed ? "Pipeline complete" : `Stage ${Math.max(stageNumber, 0)} of ${STAGES.length}`}
            </span>
            <span className="font-mono text-muted tabular-nums">{percent}%</span>
          </div>
          <div className="mt-2 h-1 overflow-hidden rounded-full bg-surface-2">
            <motion.div
              className="h-full origin-left rounded-full bg-accent"
              initial={false}
              animate={{ scaleX: percent / 100 }}
              transition={{ duration: 0.6, ease: EASE }}
            />
          </div>
        </div>
      </motion.div>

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
            <p className="text-xs text-muted">Current phase</p>
            <p className="mt-1 text-[1.05rem] font-medium text-ink">{stageLabel(data.current_stage)}</p>
            <p className="mt-1 text-xs leading-relaxed text-muted">
              {running
                ? "The worker is running. You can close this tab; the job keeps going."
                : completed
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
          <CardHeader className="flex items-center justify-between">
            <CardTitle>Pipeline</CardTitle>
            <span className="font-mono text-[11px] text-faint tabular-nums">{percent}%</span>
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
                className="rounded-md border border-warning/25 bg-warning-soft px-2 py-1 text-xs text-warning"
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
            <span className="font-mono text-[11px] text-muted tabular-nums">
              {tasks.data?.length ?? 0} tasks
            </span>
          </CardHeader>
          {tasks.data && tasks.data.length > 0 ? (
            <ul className="divide-y divide-line">
              {tasks.data.map((task) => (
                <li
                  key={task.id}
                  className="flex items-start gap-3 px-5 py-3 transition-colors duration-150 hover:bg-surface-2"
                >
                  <span className="mt-0.5 shrink-0">
                    <TaskBullet status={task.status} />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm leading-snug text-body">{task.task_description}</p>
                    <p className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-faint">
                      <span className="font-mono">{task.task_type.replaceAll("_", " ")}</span>
                      <span
                        className={cn(
                          task.status === "completed"
                            ? "text-muted"
                            : task.status === "failed"
                              ? "text-danger"
                              : task.status === "running"
                                ? "text-accent"
                                : "text-muted",
                        )}
                      >
                        {TASK_STATUS_LABELS[task.status] ?? task.status}
                      </span>
                      {task.attempts > 1 ? <span>{task.attempts} attempts</span> : null}
                    </p>
                    {task.error_summary ? (
                      <p className="mt-1 text-xs text-danger">{task.error_summary}</p>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-5 py-8 text-center text-sm text-muted">
              {running ? "The planner has not written subquestions yet." : "No tasks were recorded."}
            </p>
          )}
        </Card>

        <Card className="overflow-hidden">
          <CardHeader className="flex items-center justify-between">
            <CardTitle>Sources</CardTitle>
            <span className="font-mono text-[11px] text-muted tabular-nums">
              {sources.data?.length ?? 0} collected
            </span>
          </CardHeader>
          {sources.isLoading ? (
            <div className="space-y-3 p-5">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-5/6" />
              <Skeleton className="h-10 w-3/4" />
            </div>
          ) : (
            <SourcesList sources={sources.data ?? []} />
          )}
        </Card>
      </div>

      {running ? (
        <p className="text-xs text-faint">
          Live updates arrive as each stage finishes. Status also refreshes every few seconds.
        </p>
      ) : null}

      {completed ? (
        <div className="rounded-card border border-line bg-surface p-5 sm:p-6">
          <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <FileText className="mt-0.5 size-5 shrink-0 text-muted" aria-hidden />
              <div>
                <p className="text-[0.95rem] font-medium text-ink">The report is ready</p>
                <p className="mt-0.5 text-xs leading-relaxed text-muted">
                  Citations are numbered and link to the sources collected for this job.
                </p>
              </div>
            </div>
            <ButtonLink href={`/research/${id}/report`}>
              Read report
              <ArrowRight className="size-4" aria-hidden />
            </ButtonLink>
          </div>
        </div>
      ) : null}
    </div>
  );
}
