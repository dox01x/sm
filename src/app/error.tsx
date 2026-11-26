"use client";

import { RouteErrorFallback } from "@/components/feedback/route-error-fallback";

export default function GlobalError({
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
      logContext="Application error"
      title="Something went wrong!"
      description="An unexpected error occurred while processing your request. Please try again or contact support."
      homeHref="/dashboard"
      homeLabel="Go to Dashboard"
    />
  );
}
