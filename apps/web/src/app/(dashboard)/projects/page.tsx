"use client";

// Project list with inline creation and a delete that keeps the reports.
// Projects are optional, so the empty state explains why to use them.

import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import { ArrowUpRight, FolderOpen, Plus, Trash2 } from "lucide-react";

import { Stagger, StaggerItem } from "@/components/motion/app-motion";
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

      <AnimatePresence initial={false}>
        {open ? (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
          >
            <Card className="mb-6">
              <CardBody className="p-5">
                <form onSubmit={submit} className="space-y-4">
                  <div>
                    <Label htmlFor="name">Project name</Label>
                    <Input
                      id="name"
                      value={name}
                      onChange={(event) => setName(event.target.value)}
                      placeholder="e.g. Online education market, Pakistan"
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
          </motion.div>
        ) : null}
      </AnimatePresence>

      {projects.isError ? (
        <Alert tone="error" title="Could not load projects">
          {(projects.error as Error).message}
        </Alert>
      ) : projects.isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <Skeleton className="h-32 rounded-card" />
          <Skeleton className="h-32 rounded-card" />
        </div>
      ) : (projects.data?.items.length ?? 0) === 0 ? (
        <EmptyState
          icon={<FolderOpen className="size-4" />}
          title="No projects yet"
          description="Projects are optional. Create one when you want reports for one topic kept together."
          action={<Button onClick={() => setOpen(true)}>Create a project</Button>}
        />
      ) : (
        <Stagger className="grid gap-4 sm:grid-cols-2">
          {projects.data?.items.map((project) => (
            <StaggerItem key={project.id} className="h-full">
              <div className="group h-full rounded-card border border-line bg-surface p-5 transition-colors duration-150 hover:border-line-strong">
                <div className="flex items-start justify-between gap-3">
                  <FolderOpen className="size-4 shrink-0 text-muted" aria-hidden />
                  <button
                    type="button"
                    aria-label={`Delete ${project.name}`}
                    className="rounded-md p-1.5 text-faint opacity-0 transition-colors duration-150 hover:bg-danger-soft hover:text-danger group-hover:opacity-100 focus:opacity-100"
                    onClick={() => {
                      if (window.confirm("Delete this project? Its reports stay available.")) {
                        remove.mutate(project.id);
                      }
                    }}
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </div>
                <Link
                  href={`/projects/${project.id}`}
                  className="group/link mt-3.5 flex items-start justify-between gap-2"
                >
                  <span className="min-w-0 text-[0.95rem] leading-snug font-medium text-ink">
                    {project.name}
                  </span>
                  <ArrowUpRight className="mt-0.5 size-4 shrink-0 text-faint" aria-hidden />
                </Link>
                <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-muted">
                  {project.description ?? "No description"}
                </p>
                <p className="mt-4 pt-1 text-[11px] text-faint">
                  Updated {relativeTime(project.updated_at)}
                </p>
              </div>
            </StaggerItem>
          ))}
        </Stagger>
      )}
    </div>
  );
}
