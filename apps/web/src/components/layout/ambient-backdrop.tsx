/**
 * Quiet ambient backdrop for the workspace: a drifting dot matrix and one warm
 * lamp light. Sits behind every page, never takes pointer events, and goes
 * still when the user prefers reduced motion.
 */
export function AmbientBackdrop() {
  return (
    <div className="ambient-backdrop" aria-hidden>
      <div className="ambient-grid" />
      <div className="ambient-lamp" />
    </div>
  );
}
