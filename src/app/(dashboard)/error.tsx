"use client";

import { useEffect } from "react";
import { AlertTriangle, RotateCw, LayoutGrid } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function DashboardError({
    error,
    reset,
}: {
    error: Error & { digest?: string };
    reset: () => void;
}) {
    useEffect(() => {
        console.error(error);
    }, [error]);

    return (
        <div className="flex min-h-[60vh] flex-col items-center justify-center gap-5 text-center animate-fade" role="alert">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-danger/20 bg-danger-soft">
                <AlertTriangle className="h-7 w-7 text-danger" strokeWidth={1.8} aria-hidden />
            </div>
            <div className="max-w-md space-y-1.5">
                <h1 className="text-lg font-semibold tracking-tight text-foreground">
                    This page couldn&apos;t load
                </h1>
                <p className="text-sm leading-relaxed text-muted-foreground">
                    Something went wrong while loading this module. Your data is safe —
                    retrying usually fixes it.
                </p>
                {error.digest && (
                    <p className="pt-1 font-mono text-[11px] text-muted-foreground/70">
                        Reference: {error.digest}
                    </p>
                )}
            </div>
            <div className="flex items-center gap-2.5">
                <Button onClick={reset} size="sm" className="gap-1.5">
                    <RotateCw className="h-3.5 w-3.5" aria-hidden />
                    Try again
                </Button>
                <Button variant="outline" size="sm" className="gap-1.5" onClick={() => (window.location.href = "/dashboard")}>
                    <LayoutGrid className="h-3.5 w-3.5" aria-hidden />
                    Back to dashboard
                </Button>
            </div>
        </div>
    );
}
