"use client";

import { RouteErrorFallback } from "@/components/feedback/route-error-fallback";

export default function MarksError({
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
      logContext="Marks module error"
      title="Marks tabulation couldn't load"
      description="An unexpected error occurred while loading marks data. Please try again or return to the dashboard."
    />
  );
}
