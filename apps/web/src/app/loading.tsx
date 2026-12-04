// Route-level loading placeholder, so navigation never shows a blank screen.
// The label is generic because it can appear on any segment.

import { LoadingScreen } from "@/components/layout/loading-screen";

export default function Loading() {
  return (
    <div className="flex min-h-dvh items-center justify-center">
      <LoadingScreen />
    </div>
  );
}
