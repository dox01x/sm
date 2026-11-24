"use client";

import { useEffect } from "react";
import Link from "next/link";
import { AlertCircle, RotateCcw, ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function PortalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Portal error:", error);
  }, [error]);

  return (
    <div
      className="min-h-[70vh] flex items-center justify-center p-4"
      role="alert"
    >
      <div className="max-w-md w-full text-center space-y-5 bg-card p-8 rounded-lg border border-border">
        <div className="w-12 h-12 rounded-md bg-destructive/10 text-destructive flex items-center justify-center mx-auto">
          <AlertCircle className="w-6 h-6" aria-hidden />
        </div>
        <div className="space-y-2">
          <h1 className="text-xl font-semibold tracking-tight text-foreground">
            Unable to load portal
          </h1>
          <p className="text-sm leading-relaxed text-muted-foreground">
            Something went wrong while loading this student and guardian portal
            page. Please try again or return to the portal home.
          </p>
          {error.digest && (
            <p className="pt-1 text-xs font-mono text-muted-foreground/70">
              Reference: {error.digest}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <Button onClick={reset} variant="default" className="gap-2">
            <RotateCcw className="w-4 h-4" aria-hidden />
            Try Again
          </Button>
          <Button asChild variant="outline" className="gap-2">
            <Link href="/portal">
              <ArrowLeft className="w-4 h-4" aria-hidden />
              Back to Portal
            </Link>
          </Button>
        </div>
      </div>
    </div>
  );
}
