"use client";

/**
 * The signed-in layout: quiet sidebar on desktop, slide-over on mobile.
 *
 * It also owns the route guard, so every page inside gets the same "redirect to /login" behaviour
 * without repeating a check in each file.
 */

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import {
  BookOpenCheck,
  ChevronRight,
  FolderOpen,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  Settings,
  ShieldCheck,
  X,
} from "lucide-react";

import { AmbientBackdrop } from "@/components/layout/ambient-backdrop";
import { LoadingScreen } from "@/components/layout/loading-screen";
import { Logo } from "@/components/layout/logo";
import { PageTransition } from "@/components/motion/app-motion";
import { useSession } from "@/lib/auth/session";
import { cn } from "@/lib/utils/cn";

const NAV = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/projects", label: "Projects", icon: FolderOpen },
  { href: "/reports", label: "Saved reports", icon: BookOpenCheck },
  { href: "/settings", label: "Settings", icon: Settings },
];

function isActive(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

function currentLabel(pathname: string): string {
  if (pathname.startsWith("/research/new")) return "New research";
  if (pathname.startsWith("/research/") && pathname.endsWith("/report")) return "Report";
  if (pathname.startsWith("/research/")) return "Live workspace";
  if (pathname.startsWith("/projects/")) return "Project";
  const match = NAV.find((entry) => isActive(pathname, entry.href));
  return match?.label ?? "Workspace";
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const { status, user, logout } = useSession();
  const router = useRouter();
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    if (status === "guest") {
      router.replace(`/login?next=${encodeURIComponent(pathname)}`);
    }
  }, [status, router, pathname]);

  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  if (status !== "authenticated") {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-canvas">
        <LoadingScreen />
      </div>
    );
  }

  const workspace = user?.workspaces[0];
  const initials = (user?.display_name ?? "?")
    .split(" ")
    .map((part) => part[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

  const sidebar = (
    <div className="flex h-full flex-col gap-5 overflow-hidden bg-night px-3 py-4 text-ink">
      <div className="flex items-center justify-between px-2 pt-1">
        <Logo href="/dashboard" />
        <button
          type="button"
          onClick={() => setMenuOpen(false)}
          className="rounded-md p-1.5 text-muted transition-colors duration-150 hover:bg-surface-2 hover:text-ink md:hidden"
          aria-label="Close navigation"
        >
          <X className="size-4" />
        </button>
      </div>

      <Link
        href="/research/new"
        className="mx-0.5 inline-flex h-9 items-center justify-center gap-2 rounded-lg bg-ink px-3 text-sm font-medium text-canvas transition-colors duration-150 hover:bg-[#e3dcd0] active:scale-[0.98]"
      >
        <Plus className="size-4" aria-hidden />
        New research
      </Link>

      <nav className="flex flex-1 flex-col gap-1" aria-label="Main">
        <p className="mb-1 px-3 text-[11px] text-faint">Workspace</p>
        {NAV.map(({ href, label, icon: Icon }) => {
          const active = isActive(pathname, href);
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "group relative flex h-9 items-center gap-2.5 rounded-lg px-3 text-sm transition-colors duration-150",
                active ? "font-medium text-ink" : "text-muted hover:bg-surface hover:text-ink",
              )}
            >
              {active ? (
                <motion.span
                  layoutId="sidebar-active"
                  className="absolute inset-0 rounded-lg border border-line bg-surface-2"
                  transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                  aria-hidden
                />
              ) : null}
              <Icon
                className={cn("relative z-10 size-4 shrink-0", active ? "text-accent" : "text-muted")}
                aria-hidden
              />
              <span className="relative z-10">{label}</span>
            </Link>
          );
        })}
      </nav>

      <div className="rounded-lg border border-line px-3 py-2.5 text-xs">
        <p className="flex items-center gap-2 font-medium text-body">
          <ShieldCheck className="size-3.5 shrink-0 text-muted" aria-hidden />
          {workspace?.name ?? "Workspace"}
        </p>
        <p className="mt-1 text-muted">Private to your account</p>
      </div>

      <div className="flex items-center gap-2.5 border-t border-line px-1 pt-3">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full border border-line bg-surface-2 text-xs font-medium text-body">
          {initials}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-ink">{user?.display_name}</p>
          <p className="truncate text-xs text-muted">{user?.email}</p>
        </div>
        <button
          type="button"
          onClick={logout}
          className="rounded-md p-1.5 text-muted transition-colors duration-150 hover:bg-surface-2 hover:text-danger"
          aria-label="Sign out"
          title="Sign out"
        >
          <LogOut className="size-4" />
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-dvh md:grid md:grid-cols-[15.5rem_1fr]">
      <aside className="hidden border-r border-line md:sticky md:top-0 md:block md:h-dvh">
        {sidebar}
      </aside>

      <AnimatePresence>
        {menuOpen ? (
          <motion.div
            className="fixed inset-0 z-40 md:hidden"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
          >
            <div
              className="absolute inset-0 bg-black/60"
              onClick={() => setMenuOpen(false)}
              aria-hidden
            />
            <motion.aside
              className="absolute inset-y-0 left-0 w-72 border-r border-line"
              initial={{ x: -288 }}
              animate={{ x: 0 }}
              exit={{ x: -288 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            >
              {sidebar}
            </motion.aside>
          </motion.div>
        ) : null}
      </AnimatePresence>

      <div className="relative min-w-0 bg-canvas">
        <AmbientBackdrop />
        <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-line bg-canvas px-4 md:hidden">
          <button
            type="button"
            onClick={() => setMenuOpen(true)}
            className="rounded-md p-1.5 text-muted transition-colors duration-150 hover:bg-surface-2 hover:text-ink"
            aria-label="Open navigation"
          >
            <Menu className="size-5" />
          </button>
          <Logo href="/dashboard" />
        </header>

        <header className="sticky top-0 z-30 hidden h-14 items-center justify-between gap-4 border-b border-line bg-canvas px-8 md:flex">
          <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-muted">
            <span>Workspace</span>
            <ChevronRight className="size-3.5 text-faint" aria-hidden />
            <span className="font-medium text-body">{currentLabel(pathname)}</span>
          </nav>
          <span className="flex items-center gap-1.5 text-xs text-muted">
            <span className="size-1.5 rounded-full bg-success" aria-hidden />
            {workspace?.name ?? "Private workspace"}
          </span>
        </header>

        <main className="relative z-10 mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 md:px-8 md:py-9">
          <PageTransition>{children}</PageTransition>
        </main>
      </div>
    </div>
  );
}
