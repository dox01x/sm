"use client";

import { RouteErrorFallback } from "@/components/feedback/route-error-fallback";

export default function AttendanceError({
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
      logContext="Attendance module error"
      title="Attendance view couldn't load"
      description="An unexpected error occurred while loading attendance data. Please try again or return to the dashboard."
    />
  );
}
