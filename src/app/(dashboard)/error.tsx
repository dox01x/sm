"use client";

import { RouteErrorFallback } from "@/components/feedback/route-error-fallback";

export default function DashboardError({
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
      logContext="Dashboard page error"
      title="This page couldn't load"
      description="Something went wrong while loading this page. Retrying usually fixes it."
    />
  );
}
