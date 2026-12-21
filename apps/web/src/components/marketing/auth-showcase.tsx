"use client";

// Product panel on the auth screens. It walks through one research run so the
// right side shows what the product does, in the same quiet style as the app.

import { AnimatePresence, animate, motion } from "motion/react";
import { useEffect, useState } from "react";
import { Check, Loader2 } from "lucide-react";

import { StatusMark } from "@/components/motion/status-mark";
import { cn } from "@/lib/utils/cn";

const EASE = [0.22, 1, 0.36, 1] as const;

const STEPS = [
  "Plan research into subquestions",
  "Search the web for each subquestion",
  "Fetch pages and extract quotes",
  "Verify every quote against its source",
  "Write and validate the report",
];

const SOURCES = [
  { domain: "worldbank.org", title: "Higher education enrolment and online learning adoption, 2024" },
  { domain: "unesco.org", title: "Connectivity and learning access in South Asia" },
  { domain: "moe.gov.pk", title: "National education policy annual review" },
];

function useCount(target: number) {
  const [value, setValue] = useState(0);
  useEffect(() => {
    const controls = animate(0, target, {
      duration: 1.1,
      ease: EASE,
      onUpdate: (v) => setValue(v),
    });
    return () => controls.stop();
  }, [target]);
  return Math.round(value);
}

export function AuthShowcase() {
  const [step, setStep] = useState(1);
  const [run, setRun] = useState(0);

  useEffect(() => {
    const id = window.setInterval(() => {
      setStep((current) => {
        if (current >= STEPS.length) {
          setRun((value) => value + 1);
          return 1;
        }
        return current + 1;
      });
    }, 1700);
    return () => window.clearInterval(id);
  }, []);

  const done = step >= STEPS.length;
  const percent = Math.round((Math.min(step, STEPS.length) / STEPS.length) * 100);
  const source = SOURCES[step % SOURCES.length] ?? SOURCES[0]!;
  const sources = useCount(18);
  const quotes = useCount(34);
  const verified = useCount(12);

  return (
    <div className="w-full max-w-[30rem]">
      <div className="mb-4 flex items-center justify-between">
        <p className="text-xs text-muted">Live run</p>
        <p className="flex items-center gap-1.5 font-mono text-[11px] text-muted">
          <StatusMark state={done ? "done" : "running"} />
          {done ? "Validated" : "Running"}
        </p>
      </div>

      <div className="overflow-hidden rounded-card border border-line bg-canvas">
        <div className="border-b border-line px-4 py-3">
          <p className="text-xs text-muted">Research question</p>
          <p className="mt-1 text-sm leading-snug font-medium text-ink">
            What is the market opportunity for online education in Pakistan?
          </p>
        </div>

        <div className="p-4 sm:p-5">
          <div className="flex items-center justify-between text-xs text-muted">
            <span>{done ? "Report validated" : STEPS[step - 1]}</span>
            <span className="font-mono text-faint tabular-nums">{percent}%</span>
          </div>
          <div className="mt-2 h-1 overflow-hidden rounded-full bg-surface-2">
            <motion.div
              className="h-full origin-left rounded-full bg-accent"
              initial={false}
              animate={{ scaleX: percent / 100 }}
              transition={{ duration: 0.6, ease: EASE }}
            />
          </div>

          <ul className="mt-4 space-y-1.5">
            {STEPS.map((label, index) => {
              const isDone = step > index;
              const isActive = step - 1 === index;
              return (
                <li
                  key={label}
                  className={cn(
                    "flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-[13px] transition-colors duration-200",
                    isActive ? "bg-surface-2 text-ink" : "text-muted",
                  )}
                >
                  {isDone ? (
                    <Check className="size-4 shrink-0 text-success" aria-hidden />
                  ) : isActive ? (
                    <Loader2 className="size-4 shrink-0 animate-spin text-accent" aria-hidden />
                  ) : (
                    <span className="size-4 shrink-0" aria-hidden />
                  )}
                  {label}
                </li>
              );
            })}
          </ul>

          <div className="mt-5 grid grid-cols-3 gap-3 border-t border-line pt-4">
            {(
              [
                [sources, "sources"],
                [quotes, "quotes"],
                [verified, "verified"],
              ] as const
            ).map(([value, label]) => (
              <div key={label}>
                <p className="font-mono text-lg leading-none font-medium text-ink tabular-nums">
                  {value}
                </p>
                <p className="mt-1 text-[11px] text-muted">{label}</p>
              </div>
            ))}
          </div>

          <div className="mt-4 border-t border-line pt-4">
            <p className="text-xs text-muted">Reading source</p>
            <AnimatePresence mode="wait">
              <motion.div
                key={`${source.domain}-${run}`}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.2, ease: EASE }}
              >
                <p className="mt-1 line-clamp-2 text-xs leading-snug text-body">{source.title}</p>
                <p className="mt-1 font-mono text-[11px] text-faint">{source.domain}</p>
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
      </div>

      <p className="mt-5 text-center text-[13px] leading-relaxed text-muted">
        “The report is only as good as the evidence you can point to.”
      </p>
    </div>
  );
}
