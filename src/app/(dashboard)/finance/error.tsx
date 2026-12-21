"use client";

import { RouteErrorFallback } from "@/components/feedback/route-error-fallback";

export default function FinanceError({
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
      logContext="Finance module error"
      title="Could not load finance"
      description="Your records are safe. Try again or go back to the dashboard."
    />
  );
}
