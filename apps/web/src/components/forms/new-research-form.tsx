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
import { AnimatePresence, motion } from "motion/react";
import { ArrowRight, Check, ChevronDown, Info } from "lucide-react";

import { Alert } from "@/components/ui/feedback";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/card";
import { FieldError, FieldHint, Input, Label, Select, Textarea } from "@/components/ui/field";
import { ApiError } from "@/lib/api/client";
import { projectsApi, researchApi } from "@/lib/api/endpoints";
import { cn } from "@/lib/utils/cn";

const EASE = [0.22, 1, 0.36, 1] as const;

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
  initialDepth = "standard",
}: {
  initialQuestion?: string;
  initialProjectId?: string;
  initialDepth?: "quick" | "standard" | "deep";
}) {
  const router = useRouter();
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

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
      depth: initialDepth,
      audience: "general",
      language: "en",
      include: "",
      exclude: "",
      maxSources: 20,
      maxIterations: 2,
    },
  });

  // The dashboard hands the question and depth over in the URL; keep the form in sync once.
  useEffect(() => {
    if (initialQuestion) setValue("question", initialQuestion);
  }, [initialQuestion, setValue]);

  useEffect(() => {
    setValue("depth", initialDepth);
  }, [initialDepth, setValue]);

  const depth = watch("depth");
  const question = watch("question");
  const questionReady = (question ?? "").trim().length >= 3;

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
      setSent(true);
      // Hold the sent state for a beat so the click has a visible result.
      await new Promise((resolve) => setTimeout(resolve, 420));
      router.push(`/research/${created.id}`);
    } catch (error) {
      setSubmitError(
        error instanceof ApiError ? error.message : "Could not start the research. Try again.",
      );
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="grid gap-6 lg:grid-cols-[1.55fr_1fr]">
      <div className="space-y-5">
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: EASE }}
        >
          {submitError ? (
            <Alert tone="error" title="The job was not created" className="mb-4">
              {submitError}
            </Alert>
          ) : null}

          <Card className="overflow-hidden">
            <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
              <div>
                <p className="text-sm font-medium text-ink">Research brief</p>
                <p className="text-xs text-muted">One clear question works best</p>
              </div>
              <div className="flex items-center gap-3">
                <AnimatePresence initial={false}>
                  {questionReady && !errors.question ? (
                    <motion.span
                      key="ready"
                      className="inline-flex items-center gap-1 text-[11px] text-success"
                      initial={{ opacity: 0, scale: 0.7 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.7 }}
                      transition={{ duration: 0.18, ease: EASE }}
                    >
                      <Check className="size-3.5" aria-hidden />
                      Ready
                    </motion.span>
                  ) : null}
                </AnimatePresence>
                <span className="font-mono text-[11px] text-faint tabular-nums">
                  {question?.length ?? 0}/2000
                </span>
              </div>
            </div>
            <CardBody className="space-y-5 p-5">
              <div>
                <Label htmlFor="question">Research question</Label>
                <Textarea
                  id="question"
                  rows={4}
                  placeholder="What exactly should be researched?"
                  aria-invalid={Boolean(errors.question)}
                  className="min-h-28 text-[0.95rem] leading-relaxed"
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
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, delay: 0.05, ease: EASE }}
        >
          <Card>
            <CardHeader>
              <CardTitle>Research settings</CardTitle>
            </CardHeader>
            <CardBody className="space-y-6 p-5">
              <fieldset>
                <legend className="mb-2.5 text-[13px] font-medium text-ink">Depth</legend>
                <div className="grid gap-2.5 sm:grid-cols-3">
                  {DEPTHS.map((option) => {
                    const selected = depth === option.value;
                    return (
                      <label
                        key={option.value}
                        className={cn(
                          "relative cursor-pointer rounded-lg border p-3.5 transition-colors duration-150",
                          selected
                            ? "border-accent/50 bg-accent-soft"
                            : "border-line bg-surface-2 hover:border-line-strong",
                        )}
                      >
                        <input type="radio" value={option.value} className="sr-only" {...register("depth")} />
                        <div className="flex items-center justify-between">
                          <span
                            className={cn(
                              "text-sm font-medium",
                              selected ? "text-ink" : "text-body",
                            )}
                          >
                            {option.label}
                          </span>
                          {selected ? (
                            <Check className="size-3.5 text-accent" aria-hidden />
                          ) : null}
                        </div>
                        <span className="mt-1 block text-xs leading-snug text-muted">
                          {option.text}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <Label htmlFor="audience">Audience</Label>
                  <Select id="audience" {...register("audience")}>
                    <option value="general">General reader</option>
                    <option value="business">Business or decision maker</option>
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

              <div className="border-t border-line pt-5">
                <button
                  type="button"
                  onClick={() => setAdvancedOpen((open) => !open)}
                  aria-expanded={advancedOpen}
                  className="inline-flex items-center gap-2 text-sm font-medium text-body transition-colors duration-150 hover:text-ink"
                >
                  <ChevronDown
                    className={cn(
                      "size-4 text-muted transition-transform duration-200",
                      advancedOpen && "rotate-180",
                    )}
                    aria-hidden
                  />
                  Advanced settings
                </button>

                <AnimatePresence initial={false}>
                  {advancedOpen ? (
                    <motion.div
                      initial={{ opacity: 0, y: -4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={{ duration: 0.18, ease: EASE }}
                    >
                      <div className="mt-4 space-y-4 rounded-lg border border-line bg-canvas p-4">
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
                        <p className="flex items-start gap-1.5 text-xs text-muted">
                          <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                          Reports are Markdown. PDF export is not available yet, so the format is fixed.
                        </p>
                      </div>
                    </motion.div>
                  ) : null}
                </AnimatePresence>
              </div>
            </CardBody>
          </Card>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, delay: 0.1, ease: EASE }}
          className="flex items-center justify-end gap-3"
        >
          <Button type="button" variant="ghost" onClick={() => router.back()} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button type="submit" size="lg" loading={isSubmitting && !sent} className="min-w-[10rem]">
            <AnimatePresence mode="wait" initial={false}>
              <motion.span
                key={sent ? "sent" : isSubmitting ? "starting" : "idle"}
                className="inline-flex items-center gap-2"
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.16, ease: EASE }}
              >
                {sent ? "Research started" : isSubmitting ? "Starting…" : "Start research"}
                {sent ? (
                  <Check className="size-4" aria-hidden />
                ) : !isSubmitting ? (
                  <ArrowRight className="size-4" aria-hidden />
                ) : null}
              </motion.span>
            </AnimatePresence>
          </Button>
        </motion.div>
      </div>

      <aside className="space-y-4">
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, delay: 0.08, ease: EASE }}
        >
          <Card>
            <CardHeader>
              <CardTitle>What will happen</CardTitle>
            </CardHeader>
            <CardBody className="p-5">
              <ol className="relative space-y-4">
                <span
                  className="absolute top-3 bottom-3 left-[11px] w-px bg-line"
                  aria-hidden
                />
                {PROCESS.map((step, index) => (
                  <li key={step} className="relative flex gap-3 text-sm">
                    <span className="relative z-10 flex size-6 shrink-0 items-center justify-center rounded-full border border-line bg-surface-2 font-mono text-[10px] text-muted tabular-nums">
                      {index + 1}
                    </span>
                    <span className="pt-0.5 leading-relaxed text-body">{step}</span>
                  </li>
                ))}
              </ol>
            </CardBody>
          </Card>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, delay: 0.12, ease: EASE }}
          className="rounded-card border border-line bg-surface p-4 text-xs leading-relaxed text-muted"
        >
          <p className="flex items-center gap-2 text-[13px] font-medium text-ink">
            <Info className="size-3.5 text-muted" aria-hidden />
            Honest limits
          </p>
          <p className="mt-1.5">
            Results depend on what the web search returns and what each page allows us to read.
            Paywalled or blocked pages are skipped, and the report says when a point is not
            established by the sources.
          </p>
        </motion.div>
      </aside>
    </form>
  );
}
