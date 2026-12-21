"use client";

// The first screen after sign-in: ask a question, see running jobs,
// recent reports and a shortcut into projects.

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowRight,
  BookOpenCheck,
  Check,
  Compass,
  FolderOpen,
  Scale,
  Search,
  ShieldCheck,
} from "lucide-react";

import {
  AnimatedNumber,
  FadeIn,
  ScrollReveal,
  Stagger,
  StaggerItem,
} from "@/components/motion/app-motion";
import { MaskText } from "@/components/motion/text-motion";
import { JobRow } from "@/components/research/job-row";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card, CardBody } from "@/components/ui/card";
import { Alert, EmptyState, Skeleton } from "@/components/ui/feedback";
import { researchApi } from "@/lib/api/endpoints";
import { cn } from "@/lib/utils/cn";

type Depth = "quick" | "standard" | "deep";

const DEPTHS: { value: Depth; label: string; hint: string }[] = [
  { value: "quick", label: "Quick", hint: "One planning pass, fewer sources" },
  { value: "standard", label: "Standard", hint: "One coverage round" },
  { value: "deep", label: "Deep", hint: "Up to two coverage rounds" },
];

const QUICK_ACTIONS = [
  {
    title: "Compare options",
    subtitle: "Weigh two tools, products or methods side by side",
    question:
      "Compare the leading tools for small-team project management: features, pricing and limits",
    icon: Scale,
  },
  {
    title: "Brief a topic",
    subtitle: "Get a sourced overview of a market or field",
    question: "What is the market opportunity for online education in Pakistan?",
    icon: Compass,
  },
  {
    title: "Check a claim",
    subtitle: "See what the evidence says about a statement",
    question: "Does remote work reduce or raise team productivity? What does the evidence say?",
    icon: ShieldCheck,
  },
] as const;

function SectionHeading({
  title,
  href,
  linkLabel,
}: {
  title: string;
  href?: string;
  linkLabel?: string;
}) {
  return (
    <div className="mb-3 flex items-center justify-between">
      <h2 className="text-sm font-medium text-ink">{title}</h2>
      {href ? (
        <Link
          href={href}
          className="inline-flex items-center gap-1 text-xs text-muted transition-colors duration-150 hover:text-ink"
        >
          {linkLabel ?? "View all"}
          <ArrowRight className="size-3" aria-hidden />
        </Link>
      ) : null}
    </div>
  );
}

export default function DashboardPage() {
  const router = useRouter();
  const [question, setQuestion] = useState("");
  const [depth, setDepth] = useState<Depth>("standard");
  const [sending, setSending] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const jobs = useQuery({
    queryKey: ["research", "dashboard"],
    queryFn: () => researchApi.list({ limit: 12 }),
  });

  const items = jobs.data?.items ?? [];
  const active = items.filter((job) => job.status === "running" || job.status === "queued");
  const completed = items.filter((job) => job.status === "completed");

  const start = (event: React.FormEvent) => {
    event.preventDefault();
    if (sending) return;
    setSending(true);
    const trimmed = question.trim();
    const target = trimmed
      ? `/research/new?question=${encodeURIComponent(trimmed)}&depth=${depth}`
      : `/research/new?depth=${depth}`;
    // Let the button show its sent state for a beat before the page changes.
    window.setTimeout(() => router.push(target), 380);
  };

  const stats = [
    { label: "Recent runs", value: items.length },
    { label: "Completed", value: completed.length },
    { label: "Running now", value: active.length },
    { label: "Reports ready", value: completed.length },
  ];

  return (
    <div className="space-y-8">
      <section className="mx-auto max-w-2xl pt-2 text-center sm:pt-6">
        <h1 className="mt-2 font-serif text-[2.5rem] leading-[1.08] tracking-[-0.015em] text-ink sm:text-[3rem]">
          <MaskText text="What should we look into?" delay={0.08} />
        </h1>

        <FadeIn delay={0.28}>
          <p className="mx-auto mt-3 max-w-lg text-sm leading-relaxed text-muted sm:text-[0.95rem]">
            Ask one clear question. ResearchPilot searches the web, checks each quote and writes a
            report with numbered citations.
          </p>
        </FadeIn>

        <FadeIn delay={0.36}>
          <form
            onSubmit={start}
            className="mt-7 rounded-card border border-line bg-surface p-2 text-left transition-colors duration-150 focus-within:border-line-strong"
          >
            <textarea
              ref={inputRef}
              value={question}
              onChange={(event) => setQuestion(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  event.currentTarget.form?.requestSubmit();
                }
              }}
              rows={2}
              placeholder="Ask a research question…"
              aria-label="Research question"
              className="block w-full resize-none bg-transparent px-3 pt-3 pb-1 text-[0.95rem] leading-relaxed text-ink placeholder:text-faint focus:outline-none"
            />
            <div className="mt-1 flex flex-wrap items-center justify-between gap-2 px-1.5 pb-0.5">
              <div
                className="flex items-center gap-1"
                role="group"
                aria-label="Research depth"
              >
                {DEPTHS.map((option) => {
                  const selected = depth === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => setDepth(option.value)}
                      aria-pressed={selected}
                      title={option.hint}
                      className={cn(
                        "rounded-md border px-2.5 py-1.5 text-xs transition-colors duration-150",
                        selected
                          ? "border-line bg-surface-2 text-ink"
                          : "border-transparent text-muted hover:text-ink",
                      )}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-2.5">
                <span className="hidden items-center gap-1.5 text-[11px] text-faint sm:flex">
                  <kbd className="rounded border border-line bg-canvas px-1.5 py-0.5 font-mono text-[10px]">
                    Enter
                  </kbd>
                  to start
                </span>
                <Button type="submit" size="md" className="h-9 min-w-[9.5rem] px-3.5">
                  <AnimatePresence mode="wait" initial={false}>
                    <motion.span
                      key={sending ? "sent" : "idle"}
                      className="inline-flex items-center gap-2"
                      initial={{ opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                    >
                      {sending ? "Starting" : "Start research"}
                      {sending ? (
                        <Check className="size-4" aria-hidden />
                      ) : (
                        <ArrowRight className="size-4" aria-hidden />
                      )}
                    </motion.span>
                  </AnimatePresence>
                </Button>
              </div>
            </div>
          </form>
          <p className="mt-2.5 text-left text-xs text-faint">
            {DEPTHS.find((option) => option.value === depth)?.hint}. You can still change sources,
            audience and language on the next screen.
          </p>
        </FadeIn>

        <Stagger className="mt-5 grid gap-2.5 text-left sm:grid-cols-3" delay={0.46}>
          {QUICK_ACTIONS.map(({ title, subtitle, question: prompt, icon: Icon }) => (
            <StaggerItem key={title} className="h-full">
              <button
                type="button"
                onClick={() => {
                  setQuestion(prompt);
                  inputRef.current?.focus();
                }}
                className="group flex h-full w-full flex-col rounded-card border border-line bg-surface p-4 text-left transition-colors duration-150 hover:border-line-strong hover:bg-surface-2"
              >
                <span className="flex size-8 items-center justify-center rounded-lg border border-line bg-surface-2 text-muted transition-colors duration-150 group-hover:text-accent">
                  <Icon className="size-4" aria-hidden />
                </span>
                <span className="mt-3 text-sm font-medium text-ink">{title}</span>
                <span className="mt-1 text-xs leading-relaxed text-muted">{subtitle}</span>
              </button>
            </StaggerItem>
          ))}
        </Stagger>
      </section>

      {jobs.isError ? (
        <Alert tone="error" title="Could not load your research">
          {(jobs.error as Error).message}
        </Alert>
      ) : null}

      <ScrollReveal className="grid grid-cols-2 gap-3 lg:grid-cols-4" delay={0.05}>
        {stats.map(({ label, value }) => (
          <div key={label} className="h-full rounded-card border border-line bg-surface p-4">
            {jobs.isLoading ? (
              <Skeleton className="h-7 w-12" />
            ) : (
              <AnimatedNumber
                value={value}
                className="block font-mono text-[1.75rem] leading-none font-medium text-ink tabular-nums"
              />
            )}
            <p className="mt-3 text-xs text-muted">{label}</p>
          </div>
        ))}
      </ScrollReveal>

      <ScrollReveal className="grid gap-8 lg:grid-cols-[1.5fr_1fr]" delay={0.08}>
        <section>
          {active.length > 0 ? (
            <div className="mb-8">
              <SectionHeading title="In progress" href="/reports" linkLabel="All research" />
              <Card className="overflow-hidden">
                {active.map((job) => (
                  <JobRow key={job.id} job={job} />
                ))}
              </Card>
            </div>
          ) : null}

          <SectionHeading title="Recent research" href="/reports" linkLabel="View all" />
          {jobs.isLoading ? (
            <Card>
              <div className="space-y-4 p-5">
                <Skeleton className="h-9 w-full" />
                <Skeleton className="h-9 w-full" />
                <Skeleton className="h-9 w-3/4" />
              </div>
            </Card>
          ) : items.length === 0 ? (
            <EmptyState
              icon={<Search className="size-4" />}
              title="No research yet"
              description="Ask your first question above. The report will cite every source it used."
              action={<ButtonLink href="/research/new">New research</ButtonLink>}
            />
          ) : (
            <Card className="overflow-hidden">
              {items.slice(0, 6).map((job) => (
                <JobRow key={job.id} job={job} />
              ))}
            </Card>
          )}
        </section>

        <div className="space-y-8">
          <section>
            <SectionHeading title="Saved reports" href="/reports" linkLabel="View all" />
            {jobs.isLoading ? (
              <Card>
                <div className="space-y-3 p-5">
                  <Skeleton className="h-12 w-full" />
                  <Skeleton className="h-12 w-full" />
                </div>
              </Card>
            ) : (
              <Card className="overflow-hidden">
                {completed.length === 0 ? (
                  <CardBody className="py-10 text-center">
                    <BookOpenCheck className="mx-auto size-5 text-faint" aria-hidden />
                    <p className="mt-3 text-sm text-muted">Finished reports will appear here.</p>
                  </CardBody>
                ) : (
                  completed.slice(0, 4).map((job) => (
                    <Link
                      key={job.id}
                      href={`/research/${job.id}/report`}
                      className="block border-b border-line px-4 py-3 transition-colors duration-150 last:border-b-0 hover:bg-surface-2"
                    >
                      <div className="flex items-start gap-3">
                        <BookOpenCheck className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden />
                        <div className="min-w-0 flex-1">
                          <p className="line-clamp-2 text-sm leading-snug font-medium text-body">
                            {job.question}
                          </p>
                          <p className="mt-1 text-xs text-faint">Open report</p>
                        </div>
                        <ArrowRight className="mt-1 size-3.5 shrink-0 text-faint" aria-hidden />
                      </div>
                    </Link>
                  ))
                )}
              </Card>
            )}
          </section>

          <section>
            <SectionHeading title="Projects" href="/projects" linkLabel="Manage" />
            <div className="rounded-card border border-line bg-surface p-5">
              <div className="flex items-center gap-3">
                <FolderOpen className="size-4 shrink-0 text-muted" aria-hidden />
                <p className="text-sm font-medium text-ink">Group related research</p>
              </div>
              <p className="mt-2 text-sm leading-relaxed text-muted">
                Projects keep reports for one client, course or topic together.
              </p>
              <div className="mt-4">
                <ButtonLink href="/projects" variant="secondary" size="sm">
                  Open projects
                  <ArrowRight className="size-3.5" aria-hidden />
                </ButtonLink>
              </div>
            </div>
          </section>
        </div>
      </ScrollReveal>
    </div>
  );
}
