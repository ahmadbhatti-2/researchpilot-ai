/** Small formatting helpers shared by lists, timelines and report metadata. */

export const STAGE_LABELS: Record<string, string> = {
  queued: "Queued",
  plan_research: "Planning the research",
  parallel_search: "Searching the web",
  fetch_and_extract: "Reading source pages",
  extract_evidence: "Extracting evidence",
  evaluate_coverage: "Checking coverage",
  targeted_search: "Filling coverage gaps",
  verify_claims: "Verifying claims",
  cross_check_evidence: "Cross-checking sources",
  synthesize_report: "Writing the report",
  validate_final_report: "Validating the draft",
  persist_report: "Saving the report",
  completed: "Completed",
  failed: "Failed",
  cancelled: "Cancelled",
};

export function stageLabel(stage: string | null | undefined): string {
  if (!stage) return "Waiting to start";
  return STAGE_LABELS[stage] ?? stage.replaceAll("_", " ");
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return "—";
  return new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return "—";
  return new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(new Date(value));
}

export function relativeTime(value: string | null | undefined): string {
  if (!value) return "—";
  const then = new Date(value).getTime();
  const seconds = Math.round((then - Date.now()) / 1000);
  const formatter = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
  const steps: Array<[Intl.RelativeTimeFormatUnit, number]> = [
    ["second", 60],
    ["minute", 60],
    ["hour", 24],
    ["day", 7],
    ["week", 4.35],
    ["month", 12],
    ["year", Number.POSITIVE_INFINITY],
  ];

  let amount = seconds;
  for (const [unit, size] of steps) {
    if (Math.abs(amount) < size || unit === "year") return formatter.format(Math.round(amount), unit);
    amount /= size;
  }
  return formatter.format(Math.round(amount), "year");
}

/** `sources_found` -> "Sources found". Progress keys are a fixed backend vocabulary. */
export function progressLabel(key: string): string {
  const words = key.replaceAll("_", " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export function isTerminal(status: string): boolean {
  return status === "completed" || status === "failed" || status === "cancelled";
}

export function shortId(id: string): string {
  return id.slice(0, 8);
}
