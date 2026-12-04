// Two-column frame for auth screens: the form on the left, product promises on the right.
// It is a server component, so it adds no client JavaScript.

import { CheckCircle2 } from "lucide-react";

import { Logo } from "@/components/layout/logo";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh md:grid-cols-[1fr_1.05fr]">
      <div className="flex flex-col bg-surface px-6 py-8 sm:px-10">
        <Logo />
        <div className="flex flex-1 items-center justify-center py-10">
          <div className="w-full max-w-sm">{children}</div>
        </div>
        <p className="text-center text-xs text-faint">
          Source-backed research. Your data stays in your workspace.
        </p>
      </div>

      <div className="relative hidden overflow-hidden border-l border-line bg-canvas md:block">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_20%_10%,#eef2ff,transparent_55%),radial-gradient(circle_at_80%_80%,#ecfdf3,transparent_50%)]" />
        <div className="relative flex h-full flex-col justify-center px-12">
          <p className="max-w-md text-2xl leading-snug font-medium tracking-tight text-ink">
            “The report is only as good as the evidence you can point to.”
          </p>
          <ul className="mt-8 space-y-3 text-sm text-body">
            {[
              "Live web search for every subquestion",
              "Quotes verified against the source page",
              "Conflicts and limitations stated, not hidden",
            ].map((line) => (
              <li key={line} className="flex items-center gap-2.5">
                <CheckCircle2 className="size-4 text-success" aria-hidden />
                {line}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
