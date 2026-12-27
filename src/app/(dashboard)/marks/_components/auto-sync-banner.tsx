"use client";

import React from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

interface AutoSyncBannerProps {
    enabled: boolean;
    intervalSec: number;
    syncStatus: "idle" | "syncing" | "error";
    lastSyncTime: Date | null;
    onStop: () => void;
}

/**
 * Indicator bar displayed when Google Sheets auto-sync is active.
 * Shows sync interval, status, and a stop button.
 */
const AutoSyncBanner = React.memo(function AutoSyncBanner({
    enabled,
    intervalSec,
    syncStatus,
    lastSyncTime,
    onStop,
}: AutoSyncBannerProps) {
    if (!enabled) return null;

    return (
        <Card className="border-[var(--success-border)] bg-[var(--success-bg)]">
            <CardContent className="flex flex-wrap items-center justify-between gap-2 py-3">
                <div className="flex items-center gap-2 min-w-0">
                    <span className="inline-flex h-2.5 w-2.5 shrink-0 rounded-full bg-[var(--success)]" />
                    <p className="text-[13px] text-[var(--success-text)] font-medium">
                        Auto-Sync ON — every {intervalSec}s
                        {syncStatus === "syncing" && " (syncing…)"}
                        {syncStatus === "error" && " (error, retrying…)"}
                        {lastSyncTime && syncStatus === "idle" &&
                            ` — last: ${lastSyncTime.toLocaleTimeString()}`}
                    </p>
                </div>
                <Button variant="outline" size="sm" onClick={onStop} className="h-8.5 sm:h-8">
                    Stop Sync
                </Button>
            </CardContent>
        </Card>
    );
});

AutoSyncBanner.displayName = "AutoSyncBanner";

export default AutoSyncBanner;
