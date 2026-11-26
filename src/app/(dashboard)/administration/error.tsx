"use client";

import { RouteErrorFallback } from "@/components/feedback/route-error-fallback";

export default function AdministrationError({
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
      logContext="Administration module error"
      title="Administration module couldn't load"
      description="An unexpected error occurred while loading this administration section. Please try again or return to the dashboard."
    />
  );
}
