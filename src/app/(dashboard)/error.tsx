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
        <div className="flex min-h-[60vh] flex-col items-center justify-center p-4 text-center" role="alert">
            <div className="max-w-md w-full text-center space-y-4 bg-surface p-8 rounded-lg border border-border">
                <div className="text-destructive flex items-center justify-center">
                    <AlertTriangle className="h-10 w-10" strokeWidth={1.5} aria-hidden />
                </div>
                <div className="space-y-1">
                    <h1 className="text-xl font-serif font-bold text-foreground">
                        This page couldn&apos;t load
                    </h1>
                    <p className="text-sm leading-relaxed text-muted-foreground">
                        Something went wrong while loading this page. Retrying usually fixes it.
                    </p>
                    {error.digest && (
                        <p className="pt-1 font-mono text-[11px] text-muted-foreground/70">
                            Reference: {error.digest}
                        </p>
                    )}
                </div>
                <div className="flex items-center justify-center gap-3 pt-2">
                    <Button onClick={reset} size="default" className="gap-2">
                        <RotateCw className="h-4 w-4" strokeWidth={1.5} aria-hidden />
                        Try Again
                    </Button>
                    <Button variant="secondary" size="default" className="gap-2" onClick={() => (window.location.href = "/dashboard")}>
                        <LayoutGrid className="h-4 w-4" strokeWidth={1.5} aria-hidden />
                        Return to Dashboard
                    </Button>
                </div>
            </div>
        </div>
    );
}
