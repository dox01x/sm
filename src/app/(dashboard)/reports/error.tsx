"use client";

import { RouteErrorFallback } from "@/components/feedback/route-error-fallback";

export default function ReportsError({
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
      logContext="Reports module error"
      title="Reports & analytics couldn't load"
      description="An unexpected error occurred while generating reports. Please try again or return to the dashboard."
    />
  );
}
