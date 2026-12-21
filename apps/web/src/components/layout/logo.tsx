// Brand mark shared by the marketing, auth and signed-in shells.
// Flat wordmark in one text color plus a plain glyph. No gradient tile, no glow.

import Link from "next/link";

import { cn } from "@/lib/utils/cn";

export function Logo({
  href = "/",
  compact = false,
  tone = "dark",
}: {
  href?: string;
  compact?: boolean;
  tone?: "dark" | "light";
}) {
  return (
    <Link
      href={href}
      className="inline-flex items-center gap-2"
      aria-label="ResearchPilot AI"
    >
      <svg
        viewBox="0 0 24 24"
        className={cn("size-5 shrink-0", tone === "light" ? "text-ink" : "text-ink")}
        fill="none"
        aria-hidden
      >
        <path
          d="M5 4.5h9.5a2 2 0 0 1 2 2V20H7a2 2 0 0 1-2-2V4.5Z"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        <path d="M5 4.5V3h11.5M9 9h4.5M9 12.5h4.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
      {!compact ? (
        <span
          className={cn(
            "text-[0.95rem] font-medium tracking-[-0.01em] whitespace-nowrap",
            tone === "light" ? "text-ink" : "text-ink",
          )}
        >
          ResearchPilot <span className="text-muted">AI</span>
        </span>
      ) : null}
    </Link>
  );
}

export function LogoWordmark({ className }: { className?: string }) {
  return <span className={cn("text-sm font-medium text-ink", className)}>ResearchPilot AI</span>;
}
