"use client";

import { RouteErrorFallback } from "@/components/feedback/route-error-fallback";

export default function PortalError({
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
      logContext="Portal error"
      title="Unable to load portal"
      description="Something went wrong while loading this student and guardian portal page. Please try again or return to the portal home."
      homeHref="/portal"
      homeLabel="Back to Portal"
    />
  );
}
