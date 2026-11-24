"use client";

import Link from "next/link";
import { ArrowLeft, LayoutGrid } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="min-h-screen bg-background text-foreground flex items-center justify-center p-4">
      <div className="max-w-md w-full text-center space-y-5 bg-card p-8 rounded-2xl border border-border shadow-[var(--shadow-card)]">
        <div className="inline-flex items-center rounded-full border border-border bg-surface-sunken px-3 py-1 text-xs font-mono font-medium text-text-muted">
          404 · Not Found
        </div>
        <div className="space-y-1.5">
          <h1 className="text-xl font-semibold text-foreground tracking-[-0.02em]">
            Page not found
          </h1>
          <p className="text-sm text-text-muted leading-relaxed">
            The requested route does not exist, has moved, or is no longer available.
          </p>
        </div>
        <div className="pt-2 flex flex-wrap items-center justify-center gap-2.5">
          <Button asChild variant="outline" size="default">
            <Link href="/" className="gap-2">
              <ArrowLeft className="size-4" strokeWidth={1.75} />
              Go Home
            </Link>
          </Button>
          <Button asChild size="default">
            <Link href="/dashboard" className="gap-2">
              <LayoutGrid className="size-4" strokeWidth={1.75} />
              Open Dashboard
            </Link>
          </Button>
        </div>
      </div>
    </div>
  );
}
