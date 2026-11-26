"use client";

import { RouteErrorFallback } from "@/components/feedback/route-error-fallback";

export default function ExamsError({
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
      logContext="Exams module error"
      title="Examinations workspace couldn't load"
      description="An unexpected error occurred while loading exam configurations. Please try again or return to the dashboard."
    />
  );
}
