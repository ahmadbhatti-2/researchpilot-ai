// Brand mark shared by the marketing, auth and signed-in shells.
// One component keeps the wordmark and icon in sync.

import Link from "next/link";

import { cn } from "@/lib/utils/cn";

export function Logo({ href = "/", compact = false }: { href?: string; compact?: boolean }) {
  return (
    <Link href={href} className="inline-flex items-center gap-2.5" aria-label="ResearchPilot AI">
      <span className="flex size-8 items-center justify-center rounded-lg bg-accent text-white">
        <svg viewBox="0 0 24 24" className="size-4" fill="none" aria-hidden>
          <path
            d="M12 3 4.5 7v5c0 4.4 3.2 7.7 7.5 9 4.3-1.3 7.5-4.6 7.5-9V7L12 3Z"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          <path d="M9 12h6M12 9v6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      </span>
      {!compact ? (
        <span className="text-[0.98rem] font-semibold tracking-tight text-ink">
          ResearchPilot<span className="text-accent"> AI</span>
        </span>
      ) : null}
    </Link>
  );
}

export function LogoWordmark({ className }: { className?: string }) {
  return <span className={cn("text-sm font-semibold text-ink", className)}>ResearchPilot AI</span>;
}
