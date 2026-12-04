"use client";

// The first screen after sign-in: ask a question, see running jobs,
// recent reports and a shortcut into projects.

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, BookOpenCheck, FolderOpen, Search } from "lucide-react";

import { JobRow } from "@/components/research/job-row";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert, EmptyState, Skeleton } from "@/components/ui/feedback";
import { researchApi } from "@/lib/api/endpoints";
import { useSession } from "@/lib/auth/session";

export default function DashboardPage() {
  const { user } = useSession();
  const router = useRouter();
  const [question, setQuestion] = useState("");

  const jobs = useQuery({
    queryKey: ["research", "dashboard"],
    queryFn: () => researchApi.list({ limit: 12 }),
  });

  const items = jobs.data?.items ?? [];
  const active = items.filter((job) => job.status === "running" || job.status === "queued");
  const completed = items.filter((job) => job.status === "completed");
  const firstName = user?.display_name?.split(" ")[0] ?? "there";

  const start = (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = question.trim();
    router.push(trimmed ? `/research/new?question=${encodeURIComponent(trimmed)}` : "/research/new");
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm text-muted">Welcome back, {firstName}</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-ink">
          What do you need to research?
        </h1>
      </div>

      <Card>
        <CardBody className="p-4 sm:p-5">
          <form onSubmit={start} className="flex flex-col gap-2.5 sm:flex-row">
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-faint"
                aria-hidden
              />
              <input
                value={question}
                onChange={(event) => setQuestion(event.target.value)}
                placeholder="e.g. Compare the leading project management tools for small businesses"
                aria-label="Research question"
                className="h-11 w-full rounded-lg border border-line-strong bg-surface pr-3 pl-9 text-sm text-ink placeholder:text-faint focus:border-accent focus:ring-2 focus:ring-accent/15 focus:outline-none"
              />
            </div>
            <Button type="submit" size="lg" className="sm:w-auto">
              Start research
              <ArrowRight className="size-4" aria-hidden />
            </Button>
          </form>
          <p className="mt-2.5 text-xs text-muted">
            You will review the depth, sources and language on the next screen before it runs.
          </p>
        </CardBody>
      </Card>

      {jobs.isError ? (
        <Alert tone="error" title="Could not load your research">
          {(jobs.error as Error).message}
        </Alert>
      ) : null}

      {active.length > 0 ? (
        <section>
          <div className="mb-2.5 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-ink">In progress</h2>
            <Link href="/reports" className="text-xs text-muted hover:text-ink">
              All research
            </Link>
          </div>
          <Card>
            {active.map((job) => (
              <JobRow key={job.id} job={job} />
            ))}
          </Card>
        </section>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <section>
          <div className="mb-2.5 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-ink">Recent research</h2>
            <Link href="/reports" className="text-xs text-muted hover:text-ink">
              View all
            </Link>
          </div>
          {jobs.isLoading ? (
            <Card>
              <div className="space-y-3 p-5">
                <Skeleton className="h-4 w-3/4" />
                <Skeleton className="h-4 w-2/3" />
                <Skeleton className="h-4 w-1/2" />
              </div>
            </Card>
          ) : items.length === 0 ? (
            <EmptyState
              icon={<Search className="size-5" />}
              title="No research yet"
              description="Ask your first question above. The report will cite every source it used."
              action={<ButtonLink href="/research/new">New research</ButtonLink>}
            />
          ) : (
            <Card>
              {items.slice(0, 6).map((job) => (
                <JobRow key={job.id} job={job} />
              ))}
            </Card>
          )}
        </section>

        <div className="space-y-6">
          <section>
            <div className="mb-2.5 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-ink">Saved reports</h2>
              <Link href="/reports" className="text-xs text-muted hover:text-ink">
                View all
              </Link>
            </div>
            <Card>
              {completed.length === 0 ? (
                <CardBody className="py-6 text-center">
                  <BookOpenCheck className="mx-auto size-5 text-faint" aria-hidden />
                  <p className="mt-2 text-sm text-muted">Finished reports will appear here.</p>
                </CardBody>
              ) : (
                completed.slice(0, 4).map((job) => (
                  <Link
                    key={job.id}
                    href={`/research/${job.id}/report`}
                    className="block border-b border-line px-4 py-3 last:border-b-0 hover:bg-canvas/60"
                  >
                    <p className="line-clamp-2 text-sm font-medium text-ink">{job.question}</p>
                    <p className="mt-0.5 text-xs text-muted">Open report</p>
                  </Link>
                ))
              )}
            </Card>
          </section>

          <section>
            <div className="mb-2.5 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-ink">Projects</h2>
              <Link href="/projects" className="text-xs text-muted hover:text-ink">
                Manage
              </Link>
            </div>
            <Card>
              <CardHeader className="flex items-center gap-2 py-3">
                <FolderOpen className="size-4 text-muted" aria-hidden />
                <CardTitle>Group related research</CardTitle>
              </CardHeader>
              <CardBody className="text-sm text-muted">
                Projects keep reports for one topic together, so a client or course stays in one place.
                <div className="mt-3">
                  <ButtonLink href="/projects" variant="secondary" size="sm">
                    Open projects
                  </ButtonLink>
                </div>
              </CardBody>
            </Card>
          </section>
        </div>
      </div>
    </div>
  );
}
