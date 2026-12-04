"use client";

/**
 * The new-research form.
 *
 * Only the question is required; everything else has a defensible default, and the advanced knobs
 * stay collapsed so the first run is one text box and one button.
 */

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { ChevronDown, Loader2 } from "lucide-react";

import { Alert } from "@/components/ui/feedback";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/card";
import { FieldError, FieldHint, Input, Label, Select, Textarea } from "@/components/ui/field";
import { ApiError } from "@/lib/api/client";
import { projectsApi, researchApi } from "@/lib/api/endpoints";
import { cn } from "@/lib/utils/cn";

const schema = z.object({
  question: z.string().min(3, "Ask a slightly longer question").max(2000),
  context: z.string().max(4000).optional(),
  projectId: z.string().optional(),
  depth: z.enum(["quick", "standard", "deep"]),
  audience: z.enum(["general", "business", "academic"]),
  language: z.string().min(2).max(20),
  include: z.string().optional(),
  exclude: z.string().optional(),
  maxSources: z.coerce.number().int().min(1).max(50),
  maxIterations: z.coerce.number().int().min(1).max(5),
});

type FormValues = z.infer<typeof schema>;

const DEPTHS = [
  { value: "quick", label: "Quick", text: "1 planning pass, fewer sources" },
  { value: "standard", label: "Standard", text: "One coverage round" },
  { value: "deep", label: "Deep", text: "Up to two coverage rounds" },
] as const;

const PROCESS = [
  "Plan the research and split it into subquestions",
  "Search the web for each subquestion",
  "Fetch pages and extract quotes as evidence",
  "Check coverage and search again where evidence is thin",
  "Verify each quote against its source page",
  "Write the report from evidence and validate it",
];

function splitDomains(value: string | undefined): string[] {
  return (value ?? "")
    .split(/[,\n]/)
    .map((part) => part.trim())
    .filter(Boolean)
    .slice(0, 20);
}

export function NewResearchForm({
  initialQuestion = "",
  initialProjectId = "",
}: {
  initialQuestion?: string;
  initialProjectId?: string;
}) {
  const router = useRouter();
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const projects = useQuery({ queryKey: ["projects"], queryFn: () => projectsApi.list() });

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      question: initialQuestion,
      context: "",
      projectId: initialProjectId,
      depth: "standard",
      audience: "general",
      language: "en",
      include: "",
      exclude: "",
      maxSources: 20,
      maxIterations: 2,
    },
  });

  // The dashboard hands the question over in the URL; keep the textarea in sync once.
  useEffect(() => {
    if (initialQuestion) setValue("question", initialQuestion);
  }, [initialQuestion, setValue]);

  const depth = watch("depth");

  const onSubmit = async (values: FormValues) => {
    setSubmitError(null);
    try {
      const created = await researchApi.create({
        question: values.question.trim(),
        context: values.context?.trim() || null,
        project_id: values.projectId || null,
        configuration: {
          depth: values.depth,
          report_format: "markdown",
          language: values.language,
          audience: values.audience,
          domains_include: splitDomains(values.include),
          domains_exclude: splitDomains(values.exclude),
          max_sources: values.maxSources,
          max_iterations: values.maxIterations,
        },
      });
      router.push(`/research/${created.id}`);
    } catch (error) {
      setSubmitError(
        error instanceof ApiError ? error.message : "Could not start the research. Try again.",
      );
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="grid gap-6 lg:grid-cols-[1.5fr_1fr]">
      <div className="space-y-5">
        {submitError ? (
          <Alert tone="error" title="The job was not created">
            {submitError}
          </Alert>
        ) : null}

        <Card>
          <CardBody className="space-y-4 p-5">
            <div>
              <Label htmlFor="question" hint={`${watch("question")?.length ?? 0}/2000`}>
                Research question
              </Label>
              <Textarea
                id="question"
                rows={4}
                placeholder="What exactly should be researched?"
                aria-invalid={Boolean(errors.question)}
                {...register("question")}
              />
              <FieldError message={errors.question?.message} />
              <FieldHint>One clear question works better than a list of unrelated topics.</FieldHint>
            </div>

            <div>
              <Label htmlFor="context" hint="optional">
                Background or constraints
              </Label>
              <Textarea
                id="context"
                rows={3}
                placeholder="Who is the report for, and what should it focus on?"
                {...register("context")}
              />
              <FieldError message={errors.context?.message} />
            </div>

            <div>
              <Label htmlFor="projectId" hint="optional">
                Project
              </Label>
              <Select id="projectId" {...register("projectId")}>
                <option value="">No project</option>
                {(projects.data?.items ?? []).map((project) => (
                  <option key={project.id} value={project.id}>
                    {project.name}
                  </option>
                ))}
              </Select>
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Research settings</CardTitle>
          </CardHeader>
          <CardBody className="space-y-5 p-5">
            <fieldset>
              <legend className="mb-2 text-sm font-medium text-ink">Depth</legend>
              <div className="grid gap-2 sm:grid-cols-3">
                {DEPTHS.map((option) => (
                  <label
                    key={option.value}
                    className={cn(
                      "cursor-pointer rounded-lg border px-3 py-2.5 transition-colors",
                      depth === option.value
                        ? "border-accent bg-accent-soft/60"
                        : "border-line hover:border-line-strong",
                    )}
                  >
                    <input type="radio" value={option.value} className="sr-only" {...register("depth")} />
                    <span className="block text-sm font-medium text-ink">{option.label}</span>
                    <span className="mt-0.5 block text-xs text-muted">{option.text}</span>
                  </label>
                ))}
              </div>
            </fieldset>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="audience">Audience</Label>
                <Select id="audience" {...register("audience")}>
                  <option value="general">General reader</option>
                  <option value="business">Business / decision maker</option>
                  <option value="academic">Academic</option>
                </Select>
              </div>
              <div>
                <Label htmlFor="language">Output language</Label>
                <Select id="language" {...register("language")}>
                  <option value="en">English</option>
                  <option value="ur">Urdu</option>
                  <option value="es">Spanish</option>
                  <option value="fr">French</option>
                  <option value="de">German</option>
                  <option value="ar">Arabic</option>
                </Select>
              </div>
            </div>

            <div>
              <button
                type="button"
                onClick={() => setAdvancedOpen((open) => !open)}
                aria-expanded={advancedOpen}
                className="flex items-center gap-1.5 text-sm font-medium text-body hover:text-ink"
              >
                <ChevronDown
                  className={cn("size-4 transition-transform", advancedOpen && "rotate-180")}
                  aria-hidden
                />
                Advanced settings
              </button>

              {advancedOpen ? (
                <div className="mt-4 space-y-4 rounded-lg border border-line bg-canvas/40 p-4">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <Label htmlFor="include" hint="optional">
                        Prefer domains
                      </Label>
                      <Input id="include" placeholder="worldbank.org, unesco.org" {...register("include")} />
                      <FieldHint>Comma separated. Others are still allowed.</FieldHint>
                    </div>
                    <div>
                      <Label htmlFor="exclude" hint="optional">
                        Exclude domains
                      </Label>
                      <Input id="exclude" placeholder="pinterest.com" {...register("exclude")} />
                      <FieldHint>Never searched or fetched.</FieldHint>
                    </div>
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <Label htmlFor="maxSources">Max sources</Label>
                      <Input id="maxSources" type="number" min={1} max={50} {...register("maxSources")} />
                      <FieldError message={errors.maxSources?.message} />
                    </div>
                    <div>
                      <Label htmlFor="maxIterations">Coverage rounds</Label>
                      <Input
                        id="maxIterations"
                        type="number"
                        min={1}
                        max={5}
                        {...register("maxIterations")}
                      />
                      <FieldError message={errors.maxIterations?.message} />
                    </div>
                  </div>
                  <p className="text-xs text-muted">
                    Reports are Markdown. PDF export is not available yet, so the format is fixed.
                  </p>
                </div>
              ) : null}
            </div>
          </CardBody>
        </Card>

        <div className="flex items-center justify-end gap-3">
          <Button type="button" variant="ghost" onClick={() => router.back()} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button type="submit" size="lg" loading={isSubmitting}>
            {isSubmitting ? "Starting…" : "Start research"}
          </Button>
        </div>
      </div>

      <aside className="space-y-4">
        <Card>
          <CardHeader>
            <CardTitle>What will happen</CardTitle>
          </CardHeader>
          <CardBody className="p-5">
            <ol className="space-y-3">
              {PROCESS.map((step, index) => (
                <li key={step} className="flex gap-3 text-sm">
                  <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-canvas text-[0.7rem] font-semibold text-muted">
                    {index + 1}
                  </span>
                  <span className="leading-relaxed text-body">{step}</span>
                </li>
              ))}
            </ol>
          </CardBody>
        </Card>

        <div className="rounded-card border border-line bg-canvas/50 p-4 text-xs leading-relaxed text-muted">
          <p className="font-medium text-body">Honest limits</p>
          <p className="mt-1">
            Results depend on what the web search returns and what each page allows us to read.
            Paywalled or blocked pages are skipped, and the report says when a point is not
            established by the sources.
          </p>
        </div>
      </aside>
    </form>
  );
}
