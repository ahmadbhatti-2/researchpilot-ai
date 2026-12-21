// Centered spinner with a label, used while the session boots
// and while route segments load.

export function LoadingScreen({ label = "Loading your workspace" }: { label?: string }) {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 text-sm text-muted">
      <span
        className="size-5 animate-spin rounded-full border-2 border-line-strong border-t-accent"
        aria-hidden
      />
      {label}
    </div>
  );
}
