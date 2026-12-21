// Two-column frame for auth screens: the form on the left, a live product panel on the right.
// Quiet surfaces and hairlines; the right panel adds no blobs or color washes.

import Link from "next/link";
import { ArrowLeft, Lock } from "lucide-react";

import { Logo } from "@/components/layout/logo";
import { AuthShowcase } from "@/components/marketing/auth-showcase";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-dvh bg-canvas text-ink">
      <div className="mx-auto grid min-h-dvh max-w-[88rem] lg:grid-cols-[minmax(0,0.92fr)_minmax(0,1.08fr)]">
        <div className="flex flex-col px-6 py-6 sm:px-10 lg:px-14">
          <div className="flex items-center justify-between">
            <Logo />
            <Link
              href="/"
              className="group inline-flex items-center gap-1.5 text-xs text-muted transition-colors duration-150 hover:text-ink"
            >
              <ArrowLeft className="size-3.5 transition-transform duration-150 group-hover:-translate-x-0.5" aria-hidden />
              Back to home
            </Link>
          </div>

          <div className="flex flex-1 items-center justify-center py-10">
            <div className="w-full max-w-[25rem]">{children}</div>
          </div>

          <p className="flex items-center justify-center gap-1.5 text-xs text-faint">
            <Lock className="size-3" aria-hidden />
            Source-backed research. Your data stays in your workspace.
          </p>
        </div>

        <div className="hidden items-center justify-center border-l border-line bg-surface px-8 py-12 lg:flex xl:px-14">
          <AuthShowcase />
        </div>
      </div>
    </div>
  );
}
