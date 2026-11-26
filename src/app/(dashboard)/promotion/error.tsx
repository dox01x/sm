"use client";

import { RouteErrorFallback } from "@/components/feedback/route-error-fallback";

export default function PromotionError({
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
      logContext="Promotion module error"
      title="Promotion workspace couldn't load"
      description="An unexpected error occurred while loading yearly promotion tools. Please try again or return to the dashboard."
    />
  );
}
