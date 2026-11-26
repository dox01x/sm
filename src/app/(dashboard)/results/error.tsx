"use client";

import { RouteErrorFallback } from "@/components/feedback/route-error-fallback";

export default function ResultsError({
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
      logContext="Results module error"
      title="Results view couldn't load"
      description="An unexpected error occurred while loading exam results. Please try again or return to the dashboard."
    />
  );
}
