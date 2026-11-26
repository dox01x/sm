"use client";

import { RouteErrorFallback } from "@/components/feedback/route-error-fallback";

export default function StudentsError({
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
      logContext="Students module error"
      title="Students directory couldn't load"
      description="An unexpected error occurred while loading student records. Please try again or return to the dashboard."
    />
  );
}
