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
        <Card>
          <CardHeader>
            <CardTitle>Profile</CardTitle>
          </CardHeader>
          <CardBody className="space-y-3 p-5 text-sm">
            <div>
              <p className="text-xs text-muted">Name</p>
              <p className="text-ink">{user?.display_name ?? "—"}</p>
            </div>
            <div>
              <p className="text-xs text-muted">Email</p>
              <p className="text-ink">{user?.email ?? "—"}</p>
            </div>
            <div>
              <p className="text-xs text-muted">Account id</p>
              <p className="font-mono text-xs break-all text-body">{user?.id ?? "—"}</p>
            </div>
            <p className="text-xs text-faint">
              Profile editing and password reset are not implemented in this version.
            </p>
          </CardBody>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Workspace</CardTitle>
          </CardHeader>
          <CardBody className="space-y-3 p-5">
            {user?.workspaces.map((workspace) => (
              <div key={workspace.id} className="rounded-lg border border-line bg-canvas/40 p-3">
                <p className="text-sm font-medium text-ink">{workspace.name}</p>
                <p className="mt-0.5 font-mono text-[0.7rem] break-all text-muted">{workspace.id}</p>
                <p className="mt-1 inline-flex items-center gap-1 text-xs text-success">
                  <ShieldCheck className="size-3.5" aria-hidden />
                  Role: {workspace.role}
                </p>
              </div>
            ))}
            <p className="text-xs text-faint">
              Research and reports are scoped to this workspace. Other accounts cannot read them,
              even with a guessed id.
            </p>
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Usage</CardTitle>
        </CardHeader>
        <CardBody className="p-5">
          {usage.isError ? (
            <Alert tone="error">{(usage.error as Error).message}</Alert>
          ) : usage.isLoading ? (
            <p className="text-sm text-muted">Loading usage…</p>
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-4">
                {[
                  ["Searches", usage.data?.totals.searches ?? 0],
                  ["Input tokens", usage.data?.totals.input_tokens ?? 0],
                  ["Output tokens", usage.data?.totals.output_tokens ?? 0],
                  ["Estimated cost", `$${(usage.data?.totals.estimated_cost ?? 0).toFixed(4)}`],
                ].map(([label, value]) => (
                  <div key={String(label)} className="rounded-lg border border-line bg-canvas/40 px-3 py-2.5">
                    <p className="text-lg font-semibold text-ink">{value}</p>
                    <p className="text-[0.7rem] text-muted">{label}</p>
                  </div>
                ))}
              </div>

              {usage.data && usage.data.buckets.length > 0 ? (
                <table className="mt-4 w-full text-sm">
                  <thead>
                    <tr className="border-b border-line text-left text-xs text-muted">
                      <th className="py-2 font-medium">Day</th>
                      <th className="py-2 text-right font-medium">Searches</th>
                      <th className="py-2 text-right font-medium">Est. cost</th>
                    </tr>
                  </thead>
                  <tbody>
                    {usage.data.buckets.map((bucket) => (
                      <tr key={bucket.key} className="border-b border-line last:border-b-0">
                        <td className="py-2 text-body">{bucket.key}</td>
                        <td className="py-2 text-right text-body">{bucket.searches}</td>
                        <td className="py-2 text-right text-body">
                          ${bucket.estimated_cost.toFixed(4)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <p className="mt-4 text-sm text-muted">
                  No metered usage recorded yet. Provider calls are written here as jobs run.
                </p>
              )}
            </>
          )}
        </CardBody>
      </Card>

      <div className="rounded-card border border-line bg-canvas/50 p-4 text-xs leading-relaxed text-muted">
        <p className="font-medium text-body">Data retention</p>
        <p className="mt-1">
          Research jobs, sources and reports stay in your workspace until you delete them. Fetched
          page text is stored outside the database and can be regenerated by re-running a job.
        </p>
      </div>
    </div>
  );
}
