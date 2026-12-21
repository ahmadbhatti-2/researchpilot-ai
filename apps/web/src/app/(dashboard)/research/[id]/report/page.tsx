"use client";

// Reading view of a finished report: numbered citations, table of contents,
// and copy/export actions.

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft, ArrowUpRight, ExternalLink, FileQuestion, List } from "lucide-react";

import { ReadingProgress, ScrollReveal } from "@/components/motion/app-motion";
import { ReportActions } from "@/components/reports/report-actions";
import { ReportMarkdown } from "@/components/reports/report-markdown";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState, Skeleton } from "@/components/ui/feedback";
import { DonePill } from "@/components/ui/done-mark";
import { ApiError } from "@/lib/api/client";
import { researchApi } from "@/lib/api/endpoints";
import { cn } from "@/lib/utils/cn";
import { formatDateTime } from "@/lib/utils/format";
import { extractHeadings, stripLeadingTitle } from "@/lib/utils/markdown";

const VALIDATION_TONES: Record<string, "warning" | "danger" | "neutral"> = {
  pending: "warning",
  failed: "danger",
};

const PASSED_VALIDATION = new Set(["validated", "passed"]);

export default function ReportPage() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const [activeId, setActiveId] = useState<string | null>(null);
  const [tocOpen, setTocOpen] = useState(false);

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

  // Scroll-spy: highlight the section currently being read in the table of contents.
  useEffect(() => {
    const headings = parsed?.headings ?? [];
    if (headings.length === 0) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        const first = visible[0];
        if (first) setActiveId(first.target.id);
      },
      { rootMargin: "-90px 0px -68% 0px", threshold: 0 },
    );
    for (const heading of headings) {
      const element = document.getElementById(heading.id);
      if (element) observer.observe(element);
    }
    return () => observer.disconnect();
  }, [parsed]);

  if (report.isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-36 w-full rounded-card" />
        <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_17rem]">
          <Skeleton className="h-[28rem] w-full rounded-card" />
          <Skeleton className="hidden h-56 w-full rounded-card lg:block" />
        </div>
      </div>
    );
  }

  if (report.isError || !report.data || !parsed) {
    const missing = report.error instanceof ApiError && report.error.status === 404;
    return (
      <div className="space-y-4">
        <Link
          href={`/research/${id}`}
          className="group inline-flex items-center gap-1.5 text-xs text-muted transition-colors duration-150 hover:text-ink"
        >
          <ArrowLeft className="size-3.5 transition-transform duration-150 group-hover:-translate-x-0.5" aria-hidden />
          Back to the workspace
        </Link>
        <EmptyState
          icon={<FileQuestion className="size-4" />}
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

  return (
    <div className="space-y-6">
      <ReadingProgress />

      {/* Sticky book bar: title, sources jump and a contents list while reading. */}
      <div className="sticky top-14 z-20 -mx-4 -mb-1 -mt-6 border-b border-line bg-canvas/85 px-4 backdrop-blur sm:-mx-6 sm:px-6 md:-mx-8 md:px-8 md:-mt-9">
        <div className="flex h-11 items-center justify-between gap-3">
          <p className="min-w-0 flex-1 truncate font-serif text-[15px] text-body">
            {parsed.title}
          </p>
          <div className="flex shrink-0 items-center gap-1 text-xs">
            {data.citations.length > 0 ? (
              <a
                href="#cited-sources"
                className="rounded-md px-2 py-1.5 text-muted transition-colors duration-150 hover:bg-surface-2 hover:text-ink"
              >
                Sources{" "}
                <span className="font-mono text-[11px] tabular-nums">{data.citations.length}</span>
              </a>
            ) : null}
            {parsed.headings.length > 0 ? (
              <button
                type="button"
                onClick={() => setTocOpen((open) => !open)}
                aria-expanded={tocOpen}
                className="inline-flex items-center gap-1.5 rounded-md px-2 py-1.5 text-muted transition-colors duration-150 hover:bg-surface-2 hover:text-ink lg:hidden"
              >
                <List className="size-3.5" aria-hidden />
                Contents
              </button>
            ) : null}
          </div>
        </div>
        <AnimatePresence initial={false}>
          {tocOpen ? (
            <motion.nav
              aria-label="Table of contents"
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              className="overflow-hidden lg:hidden"
            >
              <ul className="scroll-slim max-h-72 space-y-0.5 overflow-y-auto border-t border-line py-2">
                {parsed.headings.map((heading) => (
                  <li key={heading.id}>
                    <a
                      href={`#${heading.id}`}
                      onClick={() => setTocOpen(false)}
                      className="block rounded-md px-2 py-1.5 text-[13px] text-muted transition-colors duration-150 hover:bg-surface-2 hover:text-ink"
                    >
                      {heading.text}
                    </a>
                  </li>
                ))}
              </ul>
            </motion.nav>
          ) : null}
        </AnimatePresence>
      </div>

      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
        className="rounded-card border border-line bg-surface p-5 sm:p-7"
      >
        <Link
          href={`/research/${id}`}
          className="group inline-flex items-center gap-1.5 text-xs text-muted transition-colors duration-150 hover:text-ink"
        >
          <ArrowLeft className="size-3.5 transition-transform duration-150 group-hover:-translate-x-0.5" aria-hidden />
          Research workspace
        </Link>

        <div className="mt-4 flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <p className="text-xs text-muted">Research report</p>
            <h1 className="mt-2 font-serif text-[2rem] leading-[1.12] tracking-[-0.015em] text-ink sm:text-[2.35rem]">
              {parsed.title}
            </h1>
            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-muted">
              {PASSED_VALIDATION.has(data.validation_status) ? (
                <DonePill>
                  {data.validation_status === "passed" ? "Passed" : "Validated"}
                </DonePill>
              ) : (
                <Badge tone={VALIDATION_TONES[data.validation_status] ?? "neutral"}>
                  Validation: {data.validation_status}
                </Badge>
              )}
              <Badge tone="neutral">v{data.version}</Badge>
              <span>{data.citations.length} cited sources</span>
              {job.data ? <span>· {formatDateTime(job.data.created_at)}</span> : null}
            </div>
          </div>
          <div className="shrink-0">
            <ReportActions reportId={data.id} content={data.content} title={parsed.title} />
          </div>
        </div>
      </motion.div>

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_17rem]">
        <div className="min-w-0 space-y-5">
          <Card>
            <CardBody className="px-5 py-6 sm:px-9 sm:py-8">
              <ReportMarkdown markdown={parsed.body} />
            </CardBody>
          </Card>

          {data.citations.length > 0 ? (
            <ScrollReveal>
            <Card id="cited-sources" className="scroll-mt-32">
              <CardHeader className="flex items-center justify-between">
                <CardTitle>Cited sources</CardTitle>
                <span className="font-mono text-[11px] text-muted tabular-nums">
                  {data.citations.length} sources
                </span>
              </CardHeader>
              <CardBody className="p-5">
                <ol className="grid gap-3 sm:grid-cols-2">
                  {data.citations.map((citation) => (
                    <li key={citation.citation_key} id={`citation-${citation.citation_key}`} className="scroll-mt-6">
                      <a
                        href={citation.source_url}
                        target="_blank"
                        rel="noreferrer noopener"
                        className="flex h-full gap-3 rounded-lg border border-line bg-surface-2 p-3.5 transition-colors duration-150 hover:border-line-strong hover:bg-raised"
                      >
                        <span className="flex size-6 shrink-0 items-center justify-center rounded-md border border-accent/25 bg-accent-soft font-mono text-[11px] text-accent">
                          {citation.citation_key}
                        </span>
                        <span className="min-w-0 flex-1 text-xs">
                          <span className="line-clamp-2 block text-sm leading-snug font-medium text-body">
                            {citation.source_title ?? citation.domain}
                          </span>
                          <span className="mt-1.5 flex items-center gap-1 font-mono text-[10px] text-faint">
                            {citation.domain}
                            <ExternalLink className="size-2.5" aria-hidden />
                          </span>
                        </span>
                        <ArrowUpRight className="size-3.5 shrink-0 text-faint" aria-hidden />
                      </a>
                    </li>
                  ))}
                </ol>
              </CardBody>
            </Card>
            </ScrollReveal>
          ) : null}

          <ScrollReveal>
          <p className="rounded-lg border border-line bg-surface px-4 py-3 text-xs leading-relaxed text-muted">
            Generated from retrieved web sources. A source marked as a search snippet only supports
            weaker claims, and contradictions are reported rather than resolved by the model.
          </p>
          </ScrollReveal>
        </div>

        <aside className="hidden lg:block">
          <div className="sticky top-[6.75rem] space-y-4">
            {parsed.headings.length > 0 ? (
              <nav
                aria-label="Table of contents"
                className="rounded-card border border-line bg-surface p-4"
              >
                <p className="text-xs text-muted">On this page</p>
                <ul className="mt-3 space-y-0.5">
                  {parsed.headings.map((heading) => {
                    const active = activeId === heading.id;
                    return (
                      <li key={heading.id}>
                        <a
                          href={`#${heading.id}`}
                          className={cn(
                            "relative block border-l py-1.5 pl-3 text-[13px] leading-snug transition-colors duration-150",
                            active
                              ? "border-accent font-medium text-ink"
                              : "border-line text-muted hover:border-line-strong hover:text-body",
                          )}
                        >
                          <AnimatePresence initial={false}>
                            {active ? (
                              <motion.span
                                layoutId="toc-active"
                                className="absolute inset-y-0 -left-px w-0.5 bg-accent"
                                transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                                aria-hidden
                              />
                            ) : null}
                          </AnimatePresence>
                          {heading.text}
                        </a>
                      </li>
                    );
                  })}
                </ul>
              </nav>
            ) : null}

            <div className="rounded-card border border-line bg-surface p-4 text-xs leading-relaxed text-muted">
              <p className="font-medium text-body">How to read this</p>
              <p className="mt-1">
                Numbers like{" "}
                <span className="rounded bg-accent-soft px-1 py-0.5 font-mono text-[10px] text-accent">
                  3
                </span>{" "}
                link to the exact source below the report.
              </p>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
