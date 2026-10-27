"use client";

import { useState, useCallback, useSyncExternalStore } from "react";

function subscribeToStorage(callback: () => void) {
    if (typeof window === "undefined") return () => {};
    window.addEventListener("storage", callback);
    return () => window.removeEventListener("storage", callback);
}

/**
 * usePromotionReminder — Encapsulates the promotion year reminder logic.
 *
 * Shows a reminder when the calendar year is ahead of the active academic year,
 * and persists dismissal per-year in localStorage.
 */
export function usePromotionReminder(academicYear: string | undefined) {
    const currentYear = new Date().getFullYear();
    const key = `promotion-reminder-dismissed-${currentYear}`;

    const [localDismissed, setLocalDismissed] = useState(false);

    const isStoredDismissed = useSyncExternalStore(
        subscribeToStorage,
        () => (typeof window !== "undefined" ? localStorage.getItem(key) === "1" : true),
        () => true
    );

    const dismissed = localDismissed || isStoredDismissed;

    // Supports both "2025" and split-year formats like "2025-2026":
    // use the END year of the academic session for the comparison.
    const endYearMatch = academicYear ? academicYear.match(/(\d{4})\s*$/) : null;
    const academicEndYear = endYearMatch ? Number(endYearMatch[1]) : NaN;

    const shouldShow =
        !!academicYear &&
        Number.isFinite(academicEndYear) &&
        academicEndYear < currentYear &&
        !dismissed;

    const dismiss = useCallback(() => {
        if (typeof window !== "undefined") {
            localStorage.setItem(key, "1");
        }
        setLocalDismissed(true);
    }, [key]);

    return { shouldShow, currentYear, dismiss };
}
