// Sources collected for a job, numbered and linked with their extraction
// status, so a snippet-only source is visibly weaker evidence.

import { ExternalLink } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import type { SourceItem } from "@/lib/api/types";

const TONES: Record<string, "success" | "warning" | "neutral" | "danger"> = {
  extracted: "success",
  fetched: "success",
  blocked: "danger",
  failed: "danger",
  snippet_only: "warning",
  pending: "neutral",
};

export function SourcesList({ sources }: { sources: SourceItem[] }) {
  if (sources.length === 0) {
    return <p className="px-5 py-6 text-sm text-muted">No sources collected yet.</p>;
  }

  return (
    <ul className="divide-y divide-line">
      {sources.map((source, index) => (
        <li key={source.id} className="flex gap-3 px-5 py-3">
          <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded bg-canvas text-[0.7rem] font-medium text-muted">
            {index + 1}
          </span>
          <div className="min-w-0 flex-1">
            <a
              href={source.url}
              target="_blank"
              rel="noreferrer noopener"
              className="group inline-flex items-start gap-1 text-sm font-medium text-ink hover:text-accent"
            >
              <span className="line-clamp-2">{source.title ?? source.domain}</span>
              <ExternalLink className="mt-0.5 size-3 shrink-0 text-faint group-hover:text-accent" aria-hidden />
            </a>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted">
              <span>{source.domain}</span>
              {source.publication_date ? <span>· {source.publication_date}</span> : null}
              <Badge tone={TONES[source.extraction_status] ?? "neutral"}>
                {source.extraction_status.replaceAll("_", " ")}
              </Badge>
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}
