// Newest-first list of streamed job events with connection state.
// It is read-only: the job itself keeps running if this tab closes.

import { Radio } from "lucide-react";

import type { JobStreamEvent } from "@/hooks/use-job-stream";
import { formatDateTime, stageLabel } from "@/lib/utils/format";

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
      <div className="flex items-center justify-between border-b border-line px-5 py-3">
        <p className="text-sm font-medium text-ink">Live activity</p>
        <span className="flex items-center gap-1.5 text-xs text-muted">
          <Radio className={connected ? "size-3.5 text-success" : "size-3.5 text-faint"} aria-hidden />
          {connected ? "Connected" : "Polling status"}
        </span>
      </div>

      {ordered.length === 0 ? (
        <p className="px-5 py-6 text-sm text-muted">Waiting for the first event…</p>
      ) : (
        <ul className="max-h-[26rem] overflow-y-auto">
          {ordered.map((event) => {
            const stage = typeof event.data.stage === "string" ? event.data.stage : null;
            const message =
              typeof event.data.message === "string"
                ? event.data.message
                : (LABELS[event.type] ?? event.type);
            return (
              <li
                key={`${event.id}-${event.type}-${event.receivedAt}`}
                className="border-b border-line px-5 py-2.5 last:border-b-0"
              >
                <div className="flex items-baseline justify-between gap-3">
                  <p className="text-sm text-body">{message}</p>
                  <time className="shrink-0 text-[0.7rem] text-faint" dateTime={new Date(event.receivedAt).toISOString()}>
                    {formatDateTime(new Date(event.receivedAt).toISOString()).split(",").pop()}
                  </time>
                </div>
                <p className="mt-0.5 text-xs text-faint">
                  {stage ? stageLabel(stage) : event.type}
                  {event.id ? ` · #${event.id}` : ""}
                </p>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
