"use client";

/**
 * The signed-in layout: sidebar on desktop, slide-over on mobile.
 *
 * It also owns the route guard, so every page inside gets the same "redirect to /login" behaviour
 * without repeating a check in each file.
 */

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BookOpenCheck,
  FolderOpen,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  Settings,
  ShieldCheck,
  X,
} from "lucide-react";

import { LoadingScreen } from "@/components/layout/loading-screen";
import { Logo } from "@/components/layout/logo";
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
      <div className="flex min-h-dvh items-center justify-center">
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
    <div className="flex h-full flex-col gap-6 px-3 py-4">
      <div className="flex items-center justify-between px-2">
        <Logo href="/dashboard" />
        <button
          type="button"
          onClick={() => setMenuOpen(false)}
          className="rounded-md p-1.5 text-muted hover:bg-canvas md:hidden"
          aria-label="Close navigation"
        >
          <X className="size-4" />
        </button>
      </div>

      <Link
        href="/research/new"
        className="mx-1 inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-accent px-3 text-sm font-medium text-white transition-colors hover:bg-accent-hover"
      >
        <Plus className="size-4" aria-hidden />
        New research
      </Link>

      <nav className="flex flex-1 flex-col gap-0.5" aria-label="Main">
        {NAV.map(({ href, label, icon: Icon }) => {
          const active = isActive(pathname, href);
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm transition-colors",
                active
                  ? "bg-accent-soft font-medium text-accent"
                  : "text-body hover:bg-canvas",
              )}
            >
              <Icon className="size-4" aria-hidden />
              {label}
            </Link>
          );
        })}
      </nav>

      <div className="rounded-lg border border-line bg-canvas/60 px-3 py-2.5 text-xs text-muted">
        <p className="flex items-center gap-1.5 font-medium text-body">
          <ShieldCheck className="size-3.5 text-success" aria-hidden />
          {workspace?.name ?? "Workspace"}
        </p>
        <p className="mt-0.5">Private to your account</p>
      </div>

      <div className="flex items-center gap-2.5 border-t border-line px-1 pt-3">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-accent-soft text-xs font-semibold text-accent">
          {initials}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-ink">{user?.display_name}</p>
          <p className="truncate text-xs text-muted">{user?.email}</p>
        </div>
        <button
          type="button"
          onClick={logout}
          className="rounded-md p-1.5 text-muted transition-colors hover:bg-canvas hover:text-danger"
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
      <aside className="hidden border-r border-line bg-surface md:sticky md:top-0 md:block md:h-dvh">
        {sidebar}
      </aside>

      {menuOpen ? (
        <div className="fixed inset-0 z-40 md:hidden">
          <div
            className="absolute inset-0 bg-ink/30"
            onClick={() => setMenuOpen(false)}
            aria-hidden
          />
          <aside className="absolute inset-y-0 left-0 w-72 border-r border-line bg-surface shadow-xl">
            {sidebar}
          </aside>
        </div>
      ) : null}

      <div className="min-w-0">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-line bg-surface/90 px-4 backdrop-blur md:hidden">
          <button
            type="button"
            onClick={() => setMenuOpen(true)}
            className="rounded-md p-1.5 text-body hover:bg-canvas"
            aria-label="Open navigation"
          >
            <Menu className="size-5" />
          </button>
          <Logo href="/dashboard" />
        </header>
        <main className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 md:py-8">{children}</main>
      </div>
    </div>
  );
}
