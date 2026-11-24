"use client";

import { useEffect } from "react";
import Link from "next/link";
import { AlertTriangle, RotateCw, LayoutGrid } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function AdministrationError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Administration module error:", error);
  }, [error]);

  return (
    <div
      className="flex min-h-[60vh] flex-col items-center justify-center p-4 text-center"
      role="alert"
    >
      <div className="max-w-md w-full text-center space-y-4 bg-card p-8 rounded-lg border border-border">
        <div className="w-12 h-12 rounded-md bg-destructive/10 text-destructive flex items-center justify-center mx-auto">
          <AlertTriangle className="h-6 w-6" strokeWidth={1.75} aria-hidden />
        </div>
        <div className="space-y-1.5">
          <h1 className="text-xl font-semibold text-foreground">
            Administration view couldn&apos;t load
          </h1>
          <p className="text-sm leading-relaxed text-muted-foreground">
            An unexpected error occurred while loading administration records.
            Please try again or return to the dashboard.
          </p>
          {error.digest && (
            <p className="pt-1 font-mono text-[11px] text-muted-foreground/70">
              Reference: {error.digest}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <Button type="button" onClick={reset} size="default" className="gap-2">
            <RotateCw className="h-4 w-4" strokeWidth={1.75} aria-hidden />
            Try Again
          </Button>
          <Button asChild variant="secondary" size="default" className="gap-2">
            <Link href="/dashboard">
              <LayoutGrid className="h-4 w-4" strokeWidth={1.75} aria-hidden />
              Return to Dashboard
            </Link>
          </Button>
        </div>
      </div>
    </div>
  );
}
