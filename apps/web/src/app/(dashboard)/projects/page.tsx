"use client";

// Project list with inline creation and a delete that keeps the reports.
// Projects are optional, so the empty state explains why to use them.

import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FolderOpen, Plus, Trash2 } from "lucide-react";

import { Alert, EmptyState, Skeleton } from "@/components/ui/feedback";
import { Button } from "@/components/ui/button";
import { Card, CardBody } from "@/components/ui/card";
import { FieldError, Input, Label, Textarea } from "@/components/ui/field";
import { PageHeader } from "@/components/ui/page-header";
import { ApiError } from "@/lib/api/client";
import { projectsApi } from "@/lib/api/endpoints";
import { relativeTime } from "@/lib/utils/format";

export default function ProjectsPage() {
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  const projects = useQuery({ queryKey: ["projects"], queryFn: () => projectsApi.list() });

  const create = useMutation({
    mutationFn: () => projectsApi.create({ name: name.trim(), description: description.trim() || null }),
    onSuccess: () => {
      setName("");
      setDescription("");
      setOpen(false);
      setFormError(null);
      void queryClient.invalidateQueries({ queryKey: ["projects"] });
    },
    onError: (error) =>
      setFormError(error instanceof ApiError ? error.message : "Could not create the project"),
  });

  const remove = useMutation({
    mutationFn: (id: string) => projectsApi.remove(id),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["projects"] }),
  });

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (name.trim().length === 0) {
      setFormError("Give the project a name");
      return;
    }
    create.mutate();
  };

  return (
    <div>
      <PageHeader
        eyebrow="Organize"
        title="Projects"
        description="Group research by client, course or topic. Deleting a project keeps its reports."
        actions={
          <Button size="sm" variant={open ? "secondary" : "primary"} onClick={() => setOpen((value) => !value)}>
            <Plus className="size-3.5" aria-hidden />
            {open ? "Close" : "New project"}
          </Button>
        }
      />

      {open ? (
        <Card className="mb-5">
          <CardBody className="p-5">
            <form onSubmit={submit} className="space-y-4">
              <div>
                <Label htmlFor="name">Project name</Label>
                <Input
                  id="name"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="e.g. Online education market — Pakistan"
                  maxLength={200}
                />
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
                  placeholder="What belongs in this project?"
                />
              </div>
              <FieldError message={formError ?? undefined} />
              <div className="flex justify-end">
                <Button type="submit" loading={create.isPending}>
                  Create project
                </Button>
              </div>
            </form>
          </CardBody>
        </Card>
      ) : null}

      {projects.isError ? (
        <Alert tone="error" title="Could not load projects">
          {(projects.error as Error).message}
        </Alert>
      ) : projects.isLoading ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
        </div>
      ) : (projects.data?.items.length ?? 0) === 0 ? (
        <EmptyState
          icon={<FolderOpen className="size-5" />}
          title="No projects yet"
          description="Projects are optional. Create one when you want reports for one topic kept together."
          action={<Button onClick={() => setOpen(true)}>Create a project</Button>}
        />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {projects.data?.items.map((project) => (
            <Card key={project.id} className="group">
              <CardBody className="flex h-full flex-col p-4">
                <div className="flex items-start justify-between gap-2">
                  <Link
                    href={`/projects/${project.id}`}
                    className="min-w-0 text-sm font-medium text-ink hover:text-accent"
                  >
                    {project.name}
                  </Link>
                  <button
                    type="button"
                    aria-label={`Delete ${project.name}`}
                    className="rounded p-1 text-faint opacity-0 transition-opacity hover:bg-danger-soft hover:text-danger group-hover:opacity-100 focus:opacity-100"
                    onClick={() => {
                      if (window.confirm("Delete this project? Its reports stay available.")) {
                        remove.mutate(project.id);
                      }
                    }}
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </div>
                <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-muted">
                  {project.description ?? "No description"}
                </p>
                <p className="mt-auto pt-3 text-[0.7rem] text-faint">
                  Updated {relativeTime(project.updated_at)}
                </p>
              </CardBody>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
