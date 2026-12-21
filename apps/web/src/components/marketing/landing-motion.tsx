"use client";

// Client-side motion pieces for the landing page. Copy lives in the server page.
// Motion is one easing curve, short fade and rise reveals, counters, and a
// product preview that shows the real research pipeline at work.

import { AnimatePresence, animate, motion, useInView, useScroll, useSpring } from "motion/react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check, ChevronDown, Loader2, ShieldCheck } from "lucide-react";

import { StatusMark } from "@/components/motion/status-mark";
import { cn } from "@/lib/utils/cn";

const EASE = [0.22, 1, 0.36, 1] as const;

/* ------------------------------- basic reveal ------------------------------- */

export function Reveal({
  children,
  className,
  delay = 0,
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
}) {
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y: 10 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-60px" }}
      transition={{ duration: 0.5, delay, ease: EASE }}
    >
      {children}
    </motion.div>
  );
}

/* ----------------------------- animated counters ----------------------------- */

export function Counter({
  to,
  decimals = 0,
  suffix = "",
  prefix = "",
  className,
}: {
  to: number;
  decimals?: number;
  suffix?: string;
  prefix?: string;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, margin: "-60px" });
  const [value, setValue] = useState(0);

  useEffect(() => {
    if (!inView) return;
    const controls = animate(0, to, {
      duration: 0.9,
      ease: EASE,
      onUpdate: (v) => setValue(v),
    });
    return () => controls.stop();
  }, [inView, to]);

  return (
    <span ref={ref} className={className}>
      {prefix}
      {value.toFixed(decimals)}
      {suffix}
    </span>
  );
}

/* --------------------------- product preview panel --------------------------- */

const PREVIEW_STAGES = [
  "Plan research questions",
  "Search 6 subquestions",
  "Fetch and extract 18 sources",
  "Extract evidence",
  "Verify claims",
  "Cross-check sources",
  "Write and validate report",
];

const SOURCE_SNIPPETS = [
  { domain: "worldbank.org", title: "Higher education enrolment trends and online learning adoption, 2024" },
  { domain: "unesco.org", title: "Connectivity and learning access in South Asia" },
  { domain: "moe.gov.pk", title: "National education policy annual review" },
];

export function ProductPreview() {
  const [stage, setStage] = useState(3);

  useEffect(() => {
    const id = window.setInterval(() => {
      setStage((current) => (current >= PREVIEW_STAGES.length ? 1 : current + 1));
    }, 2200);
    return () => window.clearInterval(id);
  }, []);

  const clamped = Math.min(stage, PREVIEW_STAGES.length);
  const percent = Math.round((clamped / PREVIEW_STAGES.length) * 100);
  const snippet = SOURCE_SNIPPETS[stage % SOURCE_SNIPPETS.length] ?? SOURCE_SNIPPETS[0]!;
  const done = stage >= PREVIEW_STAGES.length;

  return (
    <div className="overflow-hidden rounded-card border border-line bg-surface">
      <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
        <p className="min-w-0 truncate font-mono text-[11px] text-muted">
          research / market opportunity for online education in Pakistan
        </p>
        <span className="flex shrink-0 items-center gap-1.5 font-mono text-[11px] text-muted">
          <StatusMark state={done ? "done" : "running"} />
          {done ? "Validated" : "Running"}
        </span>
      </div>

      <div className="grid sm:grid-cols-[1.35fr_1fr]">
        <div className="border-b border-line p-5 sm:border-r sm:border-b-0">
          <div className="flex items-center justify-between">
            <p className="text-xs text-muted">Current phase</p>
            <span className="font-mono text-xs text-faint tabular-nums">{percent}%</span>
          </div>
          <AnimatePresence mode="wait" initial={false}>
            <motion.p
              key={done ? "done" : PREVIEW_STAGES[clamped - 1]}
              initial={{ opacity: 0, y: 4, filter: "blur(4px)" }}
              animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
              exit={{ opacity: 0, y: -4, filter: "blur(4px)" }}
              transition={{ duration: 0.22, ease: EASE }}
              className="mt-1.5 flex items-center gap-2 text-sm font-medium text-ink"
            >
              {done ? (
                <>
                  <ShieldCheck className="size-4 shrink-0 text-success" aria-hidden />
                  Report validated against stored sources
                </>
              ) : (
                <>
                  <Loader2 className="size-4 shrink-0 animate-spin text-accent" aria-hidden />
                  {PREVIEW_STAGES[clamped - 1]}
                </>
              )}
            </motion.p>
          </AnimatePresence>
          <div className="mt-3 h-1 overflow-hidden rounded-full bg-surface-2">
            <motion.div
              className="h-full origin-left rounded-full bg-accent"
              initial={false}
              animate={{ scaleX: percent / 100 }}
              transition={{ duration: 0.6, ease: EASE }}
            />
          </div>

          <ul className="mt-4 space-y-2">
            {PREVIEW_STAGES.slice(0, 6).map((label, index) => {
              const isDone = index < clamped;
              const isActive = index === clamped - 1 && !done;
              return (
                <li key={label} className="flex items-center gap-2.5 text-[13px]">
                  {isDone ? (
                    <Check className="size-4 shrink-0 text-success" aria-hidden />
                  ) : isActive ? (
                    <Loader2 className="size-4 shrink-0 animate-spin text-accent" aria-hidden />
                  ) : (
                    <span className="size-4 shrink-0" aria-hidden />
                  )}
                  <span className={cn(isDone || isActive ? "text-body" : "text-faint")}>{label}</span>
                </li>
              );
            })}
          </ul>
        </div>

        <div className="space-y-4 p-5">
          <div>
            <p className="text-xs text-muted">Collected</p>
            <div className="mt-2 space-y-2 text-sm">
              {(
                [
                  [18, "sources"],
                  [34, "quotes"],
                  [12, "supported claims"],
                ] as const
              ).map(([value, label]) => (
                <div key={label} className="flex items-baseline justify-between gap-3">
                  <span className="text-muted">{label}</span>
                  <span className="font-mono text-ink tabular-nums">{value}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="border-t border-line pt-3">
            <p className="text-xs text-muted">Reading source</p>
            <AnimatePresence mode="wait">
              <motion.div
                key={snippet.domain}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.2, ease: EASE }}
              >
                <p className="mt-1 line-clamp-2 text-[13px] leading-snug text-body">{snippet.title}</p>
                <p className="mt-1 font-mono text-[11px] text-faint">{snippet.domain}</p>
              </motion.div>
            </AnimatePresence>
          </div>

          <div className="border-t border-line pt-3">
            <p className="text-xs text-muted">Verbatim quote</p>
            <p className="mt-1 text-[13px] leading-relaxed text-body">
              “Only claims backed by a quote from the fetched page reach the report.”
              <span className="ml-1 font-mono text-[11px] text-accent">[3]</span>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------- stage flow -------------------------------- */

export function StageFlow({ steps }: { steps: { title: string; text: string }[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start 0.85", "end 0.6"] });
  const progress = useSpring(scrollYProgress, { stiffness: 120, damping: 30, restDelta: 0.001 });

  return (
    <div ref={ref} className="mt-10">
      <div className="mb-6 hidden h-px w-full overflow-hidden bg-line lg:block" aria-hidden>
        <motion.div className="h-full origin-left bg-accent" style={{ scaleX: progress }} />
      </div>
      <ol className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {steps.map((step, index) => (
        <motion.li
          key={step.title}
          initial={{ opacity: 0, y: 10 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-60px" }}
          transition={{ duration: 0.45, delay: Math.min(index, 5) * 0.05, ease: EASE }}
          className="rounded-card border border-line bg-surface p-5 transition-colors duration-150 hover:border-line-strong"
        >
          <span className="font-mono text-xs text-faint tabular-nums">
            {String(index + 1).padStart(2, "0")}
          </span>
          <p className="mt-2 text-sm font-medium text-ink">{step.title}</p>
          <p className="mt-1.5 text-sm leading-relaxed text-muted">{step.text}</p>
        </motion.li>
      ))}
      </ol>
    </div>
  );
}

/* ---------------------------------- FAQ ------------------------------------ */

export function FaqAccordion({ items }: { items: { q: string; a: string }[] }) {
  const [open, setOpen] = useState<number | null>(0);
  return (
    <div className="divide-y divide-line overflow-hidden rounded-card border border-line bg-surface">
      {items.map((item, index) => {
        const isOpen = open === index;
        return (
          <div key={item.q}>
            <button
              type="button"
              onClick={() => setOpen(isOpen ? null : index)}
              aria-expanded={isOpen}
              className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left text-sm font-medium text-ink transition-colors duration-150 hover:text-white"
            >
              {item.q}
              <ChevronDown
                className={cn(
                  "size-4 shrink-0 text-muted transition-transform duration-200",
                  isOpen && "rotate-180",
                )}
                aria-hidden
              />
            </button>
            <AnimatePresence initial={false}>
              {isOpen ? (
                <motion.p
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.18, ease: EASE }}
                  className="px-5 pb-4 text-sm leading-relaxed text-muted"
                >
                  {item.a}
                </motion.p>
              ) : null}
            </AnimatePresence>
          </div>
        );
      })}
    </div>
  );
}

/* ------------------------ citation example (bento) ------------------------- */

export function CitationVisual() {
  const [active, setActive] = useState(3);
  const sources = [
    { n: 3, domain: "worldbank.org", label: "Education statistics (2024)" },
    { n: 7, domain: "unesco.org", label: "Connectivity and learning access" },
  ];

  const marker = (n: number) => (
    <button
      type="button"
      onMouseEnter={() => setActive(n)}
      onFocus={() => setActive(n)}
      onClick={() => setActive(n)}
      aria-label={`Highlight source ${n}`}
      className={cn(
        "mx-1 rounded px-1 py-0.5 font-mono text-[11px] transition-colors duration-150",
        active === n ? "bg-accent text-canvas" : "bg-accent-soft text-accent",
      )}
    >
      {n}
    </button>
  );

  return (
    <div className="mt-5 rounded-lg border border-line bg-canvas p-4 text-[13px] leading-relaxed text-body">
      Access to online education in Pakistan is uneven across provinces
      {marker(3)}. While urban enrolment has grown, rural connectivity remains a documented barrier
      {marker(7)}.
      <div className="mt-4 space-y-1 border-t border-line pt-3 font-mono text-[11px]">
        {sources.map((source) => {
          const isActive = active === source.n;
          return (
            <button
              key={source.n}
              type="button"
              onMouseEnter={() => setActive(source.n)}
              onFocus={() => setActive(source.n)}
              onClick={() => setActive(source.n)}
              className={cn(
                "flex w-full items-center gap-2 rounded px-1.5 py-1 text-left transition-colors duration-150",
                isActive ? "bg-accent-soft text-body" : "text-muted hover:text-body",
              )}
            >
              <span className={isActive ? "text-accent" : "text-faint"}>[{source.n}]</span>
              <span>
                {source.domain} — {source.label}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* ------------------------- pipeline strip (bento) -------------------------- */

export function PipelineVisual() {
  const steps = ["Search", "Extract", "Verify", "Cross-check", "Write"];
  return (
    <div className="mt-5 rounded-lg border border-line bg-canvas p-4">
      <ol className="flex flex-wrap items-center gap-x-2 gap-y-1.5 text-xs text-muted">
        {steps.map((step, index) => (
          <li key={step} className="flex items-center gap-2">
            <span className="font-mono text-[11px] text-faint tabular-nums">
              {String(index + 1).padStart(2, "0")}
            </span>
            <span className="text-body">{step}</span>
            {index < steps.length - 1 ? (
              <span className="h-px w-4 bg-line-strong" aria-hidden />
            ) : null}
          </li>
        ))}
      </ol>
    </div>
  );
}
