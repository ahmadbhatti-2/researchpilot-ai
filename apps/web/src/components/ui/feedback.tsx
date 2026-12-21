// Alert, skeleton and empty-state blocks: the loading, error and empty paths
// of every screen are built from these three pieces.

import type { ReactNode } from "react";
import { AlertCircle, Info } from "lucide-react";

import { cn } from "@/lib/utils/cn";

type Tone = "info" | "error" | "success";

const TONES: Record<Tone, string> = {
  info: "border-line bg-surface-2 text-body",
  error: "border-danger/25 bg-danger-soft text-danger",
  success: "border-success/25 bg-success-soft text-success",
};

export function Alert({
  tone = "info",
  title,
  children,
  className,
}: {
  tone?: Tone;
  title?: string;
  children?: ReactNode;
  className?: string;
}) {
  const Icon = tone === "error" ? AlertCircle : Info;
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={cn("flex gap-2.5 rounded-lg border px-3.5 py-3 text-sm", TONES[tone], className)}
    >
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden />
      <div className="min-w-0">
        {title ? <p className="font-medium text-current">{title}</p> : null}
        {children ? <div className={cn(title && "mt-0.5", "leading-relaxed")}>{children}</div> : null}
      </div>
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-lg bg-surface-2", className)} />;
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon?: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="rounded-card border border-dashed border-line bg-surface px-6 py-14 text-center">
      {icon ? (
        <div className="mx-auto mb-4 flex size-10 items-center justify-center rounded-lg border border-line bg-surface-2 text-muted">
          {icon}
        </div>
      ) : null}
      <p className="text-[0.95rem] font-medium text-ink">{title}</p>
      <p className="mx-auto mt-1 max-w-sm text-sm leading-relaxed text-muted">{description}</p>
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}
