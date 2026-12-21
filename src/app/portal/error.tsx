"use client";

import { RouteErrorFallback } from "@/components/feedback/route-error-fallback";

export default function PortalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <RouteErrorFallback
      error={error}
      reset={reset}
      logContext="Portal error"
      title="Could not load portal"
      description="Something went wrong. Try again or go back."
      homeHref="/portal"
      homeLabel="Back to Portal"
    />
  );
}
