"use client";

import { RouteErrorFallback } from "@/components/feedback/route-error-fallback";

export default function AuthError({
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
      logContext="Authentication error"
      title="Authentication error"
      description="An unexpected issue occurred while loading the sign-in page. Please try again or return to the login screen."
      homeHref="/login"
      homeLabel="Back to Sign In"
    />
  );
}
