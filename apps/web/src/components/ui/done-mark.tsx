// Quiet completion marks: a hairline ring with a small drawn check.
// Uses ink tones with a single copper check instead of a saturated green, so a
// finished item reads like a printed seal, not a default status pill.

import type { ReactNode } from "react";

import { cn } from "@/lib/utils/cn";

export function DoneMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 14 14" fill="none" className={cn("size-3.5 shrink-0", className)} aria-hidden>
      <circle cx="7" cy="7" r="5.5" stroke="currentColor" strokeOpacity="0.3" strokeWidth="1" />
      <path
        d="M4.4 7.2 6.2 9l3.4-4.2"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function DonePill({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border border-line-strong/70 bg-surface-2 py-0.5 pr-2.5 pl-1.5 text-xs text-body",
        className,
      )}
    >
      <DoneMark className="size-3.5 text-accent" />
      {children}
    </span>
  );
}
