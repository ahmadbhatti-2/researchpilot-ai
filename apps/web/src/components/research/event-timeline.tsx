// Newest-first list of streamed job events with connection state.
// It is read-only: the job itself keeps running if this tab closes.

import { motion } from "motion/react";

import type { JobStreamEvent } from "@/hooks/use-job-stream";
import { formatDateTime, stageLabel } from "@/lib/utils/format";
import { cn } from "@/lib/utils/cn";

const LABELS: Record<string, string> = {
  "job.created": "Job queued",
  "job.resumed": "Job resumed",
  "job.cancelled": "Job cancelled",
  "job.completed": "Job completed",
  "job.failed": "Job failed",
  "stream.end": "Stream closed",
  "report.persisted": "Report saved",
};

export function EventTimeline({
  events,
  connected,
}: {
  events: JobStreamEvent[];
  connected: boolean;
}) {
  const ordered = [...events].reverse();

  return (
    <div>
      <div className="flex items-center justify-between border-b border-line px-5 py-4">
        <p className="text-sm font-medium text-ink">Live activity</p>
        <span className="flex items-center gap-1.5 font-mono text-[11px] text-muted">
          <span
            className={cn("size-1.5 rounded-full", connected ? "bg-success" : "bg-faint")}
            aria-hidden
          />
          {connected ? "Connected" : "Polling status"}
        </span>
      </div>

      {ordered.length === 0 ? (
        <p className="px-5 py-10 text-center text-sm text-muted">Waiting for the first event…</p>
      ) : (
        <ul className="scroll-slim max-h-[26rem] overflow-y-auto">
          {ordered.map((event) => {
            const stage = typeof event.data.stage === "string" ? event.data.stage : null;
            const message =
              typeof event.data.message === "string"
                ? event.data.message
                : (LABELS[event.type] ?? event.type);
            return (
              <motion.li
                key={`${event.id}-${event.type}-${event.receivedAt}`}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
                className="border-b border-line px-5 py-3 last:border-b-0"
              >
                <div className="flex items-baseline justify-between gap-3">
                  <p className="flex items-center gap-2 text-sm text-body">
                    <span className="size-1 shrink-0 rounded-full bg-accent" aria-hidden />
                    {message}
                  </p>
                  <time
                    className="shrink-0 font-mono text-[10px] text-faint"
                    dateTime={new Date(event.receivedAt).toISOString()}
                  >
                    {formatDateTime(new Date(event.receivedAt).toISOString()).split(",").pop()}
                  </time>
                </div>
                <p className="mt-0.5 pl-3 text-xs text-faint">
                  {stage ? stageLabel(stage) : event.type}
                  {event.id ? ` · #${event.id}` : ""}
                </p>
              </motion.li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
