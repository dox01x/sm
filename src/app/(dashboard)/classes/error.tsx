"use client";

import { RouteErrorFallback } from "@/components/feedback/route-error-fallback";

export default function ClassesError({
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
      logContext="Classes module error"
      title="Classes & sections couldn't load"
      description="An unexpected error occurred while loading classes. Please try again or return to the dashboard."
    />
  );
}
