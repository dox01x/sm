"use client";

import { RouteErrorFallback } from "@/components/feedback/route-error-fallback";

export default function FinanceError({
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
      logContext="Finance module error"
      title="Finance view couldn't load"
      description="Something went wrong while loading this finance section. Your financial records remain safe. Please retry or return to the dashboard."
    />
  );
}
