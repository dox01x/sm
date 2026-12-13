"use client";

import { useEffect } from "react";
import Link from "next/link";
import { AlertTriangle, LayoutGrid, RotateCw } from "lucide-react";
import { Button } from "@/components/ui/button";

export interface RouteErrorFallbackProps {
  error: Error & { digest?: string };
  reset: () => void;
  title: string;
  description: string;
  logContext: string;
  homeHref?: string;
  homeLabel?: string;
}

export function RouteErrorFallback({
  error,
  reset,
  title,
  description,
  logContext,
  homeHref = "/dashboard",
  homeLabel = "Return to Dashboard",
}: RouteErrorFallbackProps) {
  useEffect(() => {
    console.error(`${logContext}:`, error);
  }, [error, logContext]);

  return (
    <div
      className="flex min-h-[60vh] flex-col items-center justify-center p-4 text-center"
      role="alert"
    >
      <div className="max-w-md w-full text-center space-y-4 bg-card p-8 rounded-xl border border-border">
        <div className="w-12 h-12 rounded-md bg-destructive/10 text-destructive flex items-center justify-center mx-auto">
          <AlertTriangle className="h-6 w-6" strokeWidth={1.75} aria-hidden />
        </div>
        <div className="space-y-1.5">
          <h1 className="gw-display text-[26px] sm:text-[30px] leading-[1.15] text-foreground">{title}</h1>
          <p className="text-sm leading-relaxed text-muted-foreground">
            {description}
          </p>
          {error.digest && (
            <p className="pt-1 font-mono text-[13px] text-muted-foreground/70">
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
            <Link href={homeHref}>
              <LayoutGrid className="h-4 w-4" strokeWidth={1.75} aria-hidden />
              {homeLabel}
            </Link>
          </Button>
        </div>
      </div>
    </div>
  );
}
