"use client";

// Profile, workspace and recorded usage for this account.
// No API keys or secrets are ever rendered here.

import { useQuery } from "@tanstack/react-query";
import { LogOut, ShieldCheck } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { usageApi } from "@/lib/api/endpoints";
import { useSession } from "@/lib/auth/session";

export default function SettingsPage() {
  const { user, logout } = useSession();
  const usage = useQuery({ queryKey: ["usage", "day"], queryFn: () => usageApi.get("day") });

  const initials = (user?.display_name ?? "?")
    .split(" ")
    .map((part) => part[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

  const totals = [
    { label: "Searches", value: String(usage.data?.totals.searches ?? 0) },
    { label: "Input tokens", value: String(usage.data?.totals.input_tokens ?? 0) },
    { label: "Output tokens", value: String(usage.data?.totals.output_tokens ?? 0) },
    { label: "Estimated cost", value: `$${(usage.data?.totals.estimated_cost ?? 0).toFixed(4)}` },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Account"
        title="Settings"
        description="Your profile, workspace and the usage recorded for this account."
        actions={
          <Button variant="secondary" size="sm" onClick={logout}>
            <LogOut className="size-3.5" aria-hidden />
            Sign out
          </Button>
        }
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="h-full">
          <CardHeader className="flex items-center gap-3">
            <span className="flex size-10 items-center justify-center rounded-full border border-line bg-surface-2 text-sm font-medium text-body">
              {initials}
            </span>
            <div>
              <CardTitle>Profile</CardTitle>
              <p className="mt-0.5 text-xs text-muted">Signed-in account</p>
            </div>
          </CardHeader>
          <CardBody className="space-y-4 p-5 text-sm">
            <div className="rounded-lg border border-line bg-surface-2 px-3.5 py-3">
              <p className="text-xs text-muted">Name</p>
              <p className="mt-1 text-ink">{user?.display_name ?? "—"}</p>
            </div>
            <div className="rounded-lg border border-line bg-surface-2 px-3.5 py-3">
              <p className="text-xs text-muted">Email</p>
              <p className="mt-1 text-ink">{user?.email ?? "—"}</p>
            </div>
            <div className="rounded-lg border border-line bg-surface-2 px-3.5 py-3">
              <p className="text-xs text-muted">Account id</p>
              <p className="mt-1 font-mono text-xs break-all text-body">{user?.id ?? "—"}</p>
            </div>
            <p className="text-xs leading-relaxed text-faint">
              Profile editing and password reset are not implemented in this version.
            </p>
          </CardBody>
        </Card>

        <Card className="h-full">
          <CardHeader className="flex items-center gap-3">
            <span className="flex size-10 items-center justify-center rounded-lg border border-line bg-surface-2 text-muted">
              <ShieldCheck className="size-5" aria-hidden />
            </span>
            <div>
              <CardTitle>Workspace</CardTitle>
              <p className="mt-0.5 text-xs text-muted">Private research space</p>
            </div>
          </CardHeader>
          <CardBody className="space-y-3 p-5">
            {user?.workspaces.map((workspace) => (
              <div key={workspace.id} className="rounded-lg border border-line bg-surface-2 p-3.5">
                <p className="text-sm font-medium text-ink">{workspace.name}</p>
                <p className="mt-0.5 font-mono text-[10px] break-all text-muted">{workspace.id}</p>
                <p className="mt-2 inline-flex items-center gap-1.5 text-xs text-muted">
                  <ShieldCheck className="size-3 text-faint" aria-hidden />
                  Role: {workspace.role}
                </p>
              </div>
            ))}
            <p className="text-xs leading-relaxed text-faint">
              Research and reports are scoped to this workspace. Other accounts cannot read them,
              even with a guessed id.
            </p>
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex items-center justify-between">
          <CardTitle>Usage</CardTitle>
          <span className="text-xs text-muted">Today</span>
        </CardHeader>
        <CardBody className="p-5">
          {usage.isError ? (
            <Alert tone="error">{(usage.error as Error).message}</Alert>
          ) : usage.isLoading ? (
            <p className="text-sm text-muted">Loading usage…</p>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {totals.map(({ label, value }) => (
                  <div key={label} className="rounded-lg border border-line bg-surface-2 p-3.5">
                    <p className="font-mono text-lg leading-none font-medium text-ink tabular-nums">
                      {value}
                    </p>
                    <p className="mt-2 text-xs text-muted">{label}</p>
                  </div>
                ))}
              </div>

              {usage.data && usage.data.buckets.length > 0 ? (
                <div className="mt-4 overflow-x-auto rounded-lg border border-line">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-line text-left text-xs text-muted">
                        <th className="px-4 py-2.5 font-normal">Day</th>
                        <th className="px-4 py-2.5 text-right font-normal">Searches</th>
                        <th className="px-4 py-2.5 text-right font-normal">Est. cost</th>
                      </tr>
                    </thead>
                    <tbody>
                      {usage.data.buckets.map((bucket) => (
                        <tr key={bucket.key} className="border-b border-line last:border-b-0 hover:bg-surface-2">
                          <td className="px-4 py-2.5 font-mono text-xs text-body">{bucket.key}</td>
                          <td className="px-4 py-2.5 text-right text-body tabular-nums">{bucket.searches}</td>
                          <td className="px-4 py-2.5 text-right font-mono text-xs text-body tabular-nums">
                            ${bucket.estimated_cost.toFixed(4)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="mt-4 rounded-lg border border-dashed border-line px-4 py-5 text-center text-sm text-muted">
                  No metered usage recorded yet. Provider calls are written here as jobs run.
                </p>
              )}
            </>
          )}
        </CardBody>
      </Card>

      <div className="rounded-card border border-line bg-surface p-4 text-xs leading-relaxed text-muted">
        <p className="text-[13px] font-medium text-body">Data retention</p>
        <p className="mt-1">
          Research jobs, sources and reports stay in your workspace until you delete them. Fetched
          page text is stored outside the database and can be regenerated by re-running a job.
        </p>
      </div>
    </div>
  );
}
