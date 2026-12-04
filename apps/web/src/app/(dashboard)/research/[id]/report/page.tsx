"use client";

// Reading view of a finished report: numbered citations, table of contents,
// and copy/export actions.

import { useMemo } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, ExternalLink, FileQuestion } from "lucide-react";

import { ReportActions } from "@/components/reports/report-actions";
import { ReportMarkdown } from "@/components/reports/report-markdown";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState, Skeleton } from "@/components/ui/feedback";
import { ApiError } from "@/lib/api/client";
import { researchApi } from "@/lib/api/endpoints";
import { formatDateTime } from "@/lib/utils/format";
import { extractHeadings, stripLeadingTitle } from "@/lib/utils/markdown";

const VALIDATION_TONES: Record<string, "success" | "warning" | "danger" | "neutral"> = {
  validated: "success",
  passed: "success",
  pending: "warning",
  failed: "danger",
};

export default function ReportPage() {
  const params = useParams<{ id: string }>();
  const id = params.id;

  const report = useQuery({
    queryKey: ["research", id, "report"],
    queryFn: () => researchApi.report(id),
    retry: false,
  });
  const job = useQuery({ queryKey: ["research", id], queryFn: () => researchApi.get(id) });

  const parsed = useMemo(() => {
    if (!report.data) return null;
    const { title, body } = stripLeadingTitle(report.data.content);
    return {
      title: report.data.title || title || job.data?.question || "Research report",
      body,
      headings: extractHeadings(body),
    };
  }, [report.data, job.data]);

  if (report.isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-2/3" />
        <Skeleton className="h-5 w-1/3" />
        <Skeleton className="h-96 w-full" />
      </div>
    );
  }

  if (report.isError || !report.data || !parsed) {
    const missing = report.error instanceof ApiError && report.error.status === 404;
    return (
      <div className="space-y-4">
        <Link
          href={`/research/${id}`}
          className="inline-flex items-center gap-1.5 text-xs text-muted hover:text-ink"
        >
          <ArrowLeft className="size-3.5" aria-hidden />
          Back to the workspace
        </Link>
        <EmptyState
          icon={<FileQuestion className="size-5" />}
          title={missing ? "No report for this job yet" : "Could not load the report"}
          description={
            missing
              ? job.data
                ? `The job is ${job.data.status}. A report exists only after the run completes and passes validation.`
                : "The research job may still be running."
              : ((report.error as Error)?.message ?? "The API is not reachable right now.")
          }
          action={
            <ButtonLink href={`/research/${id}`} variant="secondary">
              Open live workspace
            </ButtonLink>
          }
        />
      </div>
    );
  }

  const data = report.data;
  const validationTone = VALIDATION_TONES[data.validation_status] ?? "neutral";

  return (
    <div className="space-y-6">
      <div>
        <Link
          href={`/research/${id}`}
          className="inline-flex items-center gap-1.5 text-xs text-muted hover:text-ink"
        >
          <ArrowLeft className="size-3.5" aria-hidden />
          Research workspace
        </Link>
        <div className="mt-3 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <h1 className="text-2xl leading-tight font-semibold tracking-tight text-ink">
              {parsed.title}
            </h1>
            <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs text-muted">
              <Badge tone={validationTone}>Validation: {data.validation_status}</Badge>
              <Badge tone="neutral">v{data.version}</Badge>
              <span>{data.citations.length} cited sources</span>
              {job.data ? <span>· {formatDateTime(job.data.created_at)}</span> : null}
            </div>
          </div>
          <ReportActions reportId={data.id} content={data.content} title={parsed.title} />
        </div>
      </div>

      {parsed.headings.length > 0 ? (
        <details className="rounded-card border border-line bg-surface px-4 py-3 lg:hidden">
          <summary className="cursor-pointer text-sm font-medium text-ink">
            On this page ({parsed.headings.length})
          </summary>
          <ul className="mt-2 space-y-1.5">
            {parsed.headings.map((heading) => (
              <li key={heading.id}>
                <a href={`#${heading.id}`} className="text-sm text-muted hover:text-accent">
                  {heading.text}
                </a>
              </li>
            ))}
          </ul>
        </details>
      ) : null}

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_17rem]">
        <div className="min-w-0 space-y-5">
          <Card>
            <CardBody className="px-5 py-6 sm:px-8">
              <ReportMarkdown markdown={parsed.body} />
            </CardBody>
          </Card>

          {data.citations.length > 0 ? (
            <Card id="cited-sources">
              <CardHeader>
                <CardTitle>Cited sources</CardTitle>
              </CardHeader>
              <CardBody className="p-5">
                <ol className="grid gap-3 sm:grid-cols-2">
                  {data.citations.map((citation) => (
                    <li
                      key={citation.citation_key}
                      id={`citation-${citation.citation_key}`}
                      className="scroll-mt-6 rounded-lg border border-line bg-canvas/40 p-3"
                    >
                      <a
                        href={citation.source_url}
                        target="_blank"
                        rel="noreferrer noopener"
                        className="group block text-xs"
                      >
                        <span className="font-medium text-accent">[{citation.citation_key}]</span>
                        <span className="mt-0.5 block line-clamp-2 text-sm text-body group-hover:text-accent">
                          {citation.source_title ?? citation.domain}
                        </span>
                        <span className="mt-1 flex items-center gap-1 text-faint">
                          {citation.domain}
                          <ExternalLink className="size-2.5" aria-hidden />
                        </span>
                      </a>
                    </li>
                  ))}
                </ol>
              </CardBody>
            </Card>
          ) : null}

          <p className="text-xs leading-relaxed text-muted">
            Generated from retrieved web sources. A source marked as a search snippet only supports
            weaker claims, and contradictions are reported rather than resolved by the model.
          </p>
        </div>

        <aside className="hidden lg:block">
          <div className="sticky top-8">
            {parsed.headings.length > 0 ? (
              <nav aria-label="Table of contents" className="rounded-card border border-line bg-surface p-4">
                <p className="text-[0.7rem] font-semibold tracking-[0.08em] text-faint uppercase">
                  On this page
                </p>
                <ul className="mt-2 space-y-1.5">
                  {parsed.headings.map((heading) => (
                    <li key={heading.id}>
                      <a
                        href={`#${heading.id}`}
                        className="block text-sm leading-snug text-muted hover:text-accent"
                      >
                        {heading.text}
                      </a>
                    </li>
                  ))}
                </ul>
              </nav>
            ) : null}
          </div>
        </aside>
      </div>
    </div>
  );
}
