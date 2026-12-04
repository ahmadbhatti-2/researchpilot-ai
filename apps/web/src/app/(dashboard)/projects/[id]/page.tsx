"use client";

// One project: rename it, read its description, and see the research attached to it.
// The new-research button carries the project id into the form.

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Check, Pencil, Plus } from "lucide-react";

import { JobRow } from "@/components/research/job-row";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card, CardBody } from "@/components/ui/card";
import { Alert, EmptyState, Skeleton } from "@/components/ui/feedback";
import { Input, Label, Textarea } from "@/components/ui/field";
import { ApiError } from "@/lib/api/client";
import { projectsApi, researchApi } from "@/lib/api/endpoints";

export default function ProjectDetailPage() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [saveError, setSaveError] = useState<string | null>(null);

  const project = useQuery({ queryKey: ["projects", id], queryFn: () => projectsApi.get(id) });
  const jobs = useQuery({
    queryKey: ["research", "project", id],
    queryFn: () => researchApi.list({ project_id: id, limit: 50 }),
  });

  useEffect(() => {
    if (!project.data) return;
    setName(project.data.name);
    setDescription(project.data.description ?? "");
  }, [project.data]);

  const update = useMutation({
    mutationFn: () =>
      projectsApi.update(id, { name: name.trim(), description: description.trim() || null }),
    onSuccess: () => {
      setEditing(false);
      setSaveError(null);
      void queryClient.invalidateQueries({ queryKey: ["projects"] });
      void queryClient.invalidateQueries({ queryKey: ["projects", id] });
    },
    onError: (error) =>
      setSaveError(error instanceof ApiError ? error.message : "Could not save the project"),
  });

  if (project.isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-1/3" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }

  if (project.isError || !project.data) {
    return (
      <div className="space-y-4">
        <Link href="/projects" className="inline-flex items-center gap-1.5 text-xs text-muted hover:text-ink">
          <ArrowLeft className="size-3.5" aria-hidden />
          Projects
        </Link>
        <EmptyState
          icon={<Pencil className="size-5" />}
          title="Project not found"
          description="It may have been deleted, or it belongs to another workspace."
          action={<ButtonLink href="/projects" variant="secondary">All projects</ButtonLink>}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <Link href="/projects" className="inline-flex items-center gap-1.5 text-xs text-muted hover:text-ink">
          <ArrowLeft className="size-3.5" aria-hidden />
          Projects
        </Link>

        <div className="mt-2 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <h1 className="text-2xl font-semibold tracking-tight text-ink">{project.data.name}</h1>
            <p className="mt-1 max-w-2xl text-sm text-muted">
              {project.data.description ?? "No description yet."}
            </p>
          </div>
          <div className="flex shrink-0 gap-2">
            <Button variant="secondary" size="sm" onClick={() => setEditing((value) => !value)}>
              <Pencil className="size-3.5" aria-hidden />
              Edit
            </Button>
            <ButtonLink href={`/research/new?project=${id}`} size="sm">
              <Plus className="size-3.5" aria-hidden />
              New research
            </ButtonLink>
          </div>
        </div>
      </div>

      {editing ? (
        <Card>
          <CardBody className="space-y-3 p-5">
            <div>
              <Label htmlFor="name">Name</Label>
              <Input id="name" value={name} onChange={(event) => setName(event.target.value)} />
            </div>
            <div>
              <Label htmlFor="description" hint="optional">
                Description
              </Label>
              <Textarea
                id="description"
                rows={2}
                value={description}
                onChange={(event) => setDescription(event.target.value)}
              />
            </div>
            {saveError ? <Alert tone="error">{saveError}</Alert> : null}
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setEditing(false)}>
                Cancel
              </Button>
              <Button loading={update.isPending} onClick={() => update.mutate()}>
                <Check className="size-4" aria-hidden />
                Save
              </Button>
            </div>
          </CardBody>
        </Card>
      ) : null}

      <section>
        <h2 className="mb-2.5 text-sm font-semibold text-ink">Research in this project</h2>
        {jobs.isError ? (
          <Alert tone="error">{(jobs.error as Error).message}</Alert>
        ) : (jobs.data?.items.length ?? 0) === 0 ? (
          <EmptyState
            icon={<Plus className="size-5" />}
            title="No research in this project"
            description="Attach a research question to this project when you create it, and its report shows up here."
            action={<ButtonLink href="/research/new">Start research</ButtonLink>}
          />
        ) : (
          <Card>
            {jobs.data?.items.map((job) => (
              <JobRow key={job.id} job={job} />
            ))}
          </Card>
        )}
      </section>
    </div>
  );
}
