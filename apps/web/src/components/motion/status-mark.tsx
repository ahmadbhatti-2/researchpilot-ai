"use client";

// Status Mark, after the React Bits micro interaction: one small glyph that morphs
// from an idle ring to a spinning arc, then a drawn check. No pulse, no glow.

import { AnimatePresence, motion } from "motion/react";

import { cn } from "@/lib/utils/cn";

type State = "idle" | "running" | "done" | "error";

export function StatusMark({ state, className }: { state: State; className?: string }) {
  return (
    <span
      className={cn("relative inline-flex size-3.5 shrink-0 items-center justify-center", className)}
      aria-hidden
    >
      <AnimatePresence mode="wait" initial={false}>
        {state === "running" ? (
          <motion.span
            key="running"
            className="absolute inset-0"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
          >
            <svg viewBox="0 0 14 14" className="size-3.5" fill="none">
              <circle cx="7" cy="7" r="5" stroke="var(--color-line-strong)" strokeWidth="1.4" />
              <motion.circle
                cx="7"
                cy="7"
                r="5"
                stroke="var(--color-accent)"
                strokeWidth="1.4"
                strokeLinecap="round"
                strokeDasharray="9 23"
                style={{ transformOrigin: "7px 7px" }}
                animate={{ rotate: 360 }}
                transition={{ duration: 0.9, repeat: Infinity, ease: "linear" }}
              />
            </svg>
          </motion.span>
        ) : state === "done" ? (
          <motion.span
            key="done"
            className="absolute inset-0"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
          >
            <svg viewBox="0 0 14 14" className="size-3.5" fill="none">
              <circle cx="7" cy="7" r="5" stroke="var(--color-success)" strokeOpacity="0.35" strokeWidth="1.4" />
              <motion.path
                d="M4.4 7.2 6.2 9l3.4-4.2"
                stroke="var(--color-success)"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                initial={{ pathLength: 0 }}
                animate={{ pathLength: 1 }}
                transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
              />
            </svg>
          </motion.span>
        ) : state === "error" ? (
          <motion.span
            key="error"
            className="absolute inset-0"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
          >
            <svg viewBox="0 0 14 14" className="size-3.5" fill="none">
              <circle cx="7" cy="7" r="5" stroke="var(--color-danger)" strokeOpacity="0.4" strokeWidth="1.4" />
              <path
                d="M5.2 5.2 8.8 8.8M8.8 5.2 5.2 8.8"
                stroke="var(--color-danger)"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
            </svg>
          </motion.span>
        ) : (
          <motion.span
            key="idle"
            className="absolute inset-0"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
          >
            <svg viewBox="0 0 14 14" className="size-3.5" fill="none">
              <circle cx="7" cy="7" r="5" stroke="var(--color-line-strong)" strokeWidth="1.4" />
            </svg>
          </motion.span>
        )}
      </AnimatePresence>
    </span>
  );
}
