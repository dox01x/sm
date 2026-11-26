"use client";

import { RouteErrorFallback } from "@/components/feedback/route-error-fallback";

export default function SettingsError({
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
      logContext="Settings module error"
      title="Settings couldn't load"
      description="An unexpected error occurred while loading system settings. Please try again or return to the dashboard."
    />
  );
}
