// 404 screen with one clear way back into the product.
// It does not leak whether a guessed id exists in another workspace.

import { ButtonLink } from "@/components/ui/button";
import { Logo } from "@/components/layout/logo";

export default function NotFound() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center px-6 text-center">
      <Logo />
      <p className="mt-8 text-sm font-medium text-faint">404</p>
      <h1 className="mt-1 text-2xl font-semibold text-ink">This page does not exist</h1>
      <p className="mt-2 max-w-sm text-sm text-muted">
        The link may be old, or the research job it pointed to may have been deleted.
      </p>
      <ButtonLink href="/dashboard" className="mt-6">
        Go to dashboard
      </ButtonLink>
    </div>
  );
}
