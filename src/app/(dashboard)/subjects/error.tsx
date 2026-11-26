"use client";

import { RouteErrorFallback } from "@/components/feedback/route-error-fallback";

export default function SubjectsError({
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
      logContext="Subjects module error"
      title="Subjects directory couldn't load"
      description="An unexpected error occurred while loading curriculum subjects. Please try again or return to the dashboard."
    />
  );
}
