"use client";

// Last-resort error boundary. Retrying re-renders the route instead of reloading the tab.
// Research jobs keep running on the server while the UI recovers.

import { Button } from "@/components/ui/button";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center px-6 text-center">
      <h1 className="text-xl font-semibold text-ink">Something went wrong</h1>
      <p className="mt-2 max-w-md text-sm text-muted">
        {error.message || "The page could not be rendered."} You can try again — your research jobs
        keep running on the server.
      </p>
      <Button className="mt-6" onClick={reset}>
        Try again
      </Button>
    </div>
  );
}
