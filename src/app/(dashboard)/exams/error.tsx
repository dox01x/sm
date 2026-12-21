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
      title="Examinations page couldn't load"
      description="Something went wrong loading exams. Try again or go back to the dashboard."
    />
  );
}
