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
      title="Unable to load finance section"
      description="Could not load this finance view due to a temporary data or connection issue. Your financial records remain intact. Retry below or return to the dashboard."
    />
  );
}
