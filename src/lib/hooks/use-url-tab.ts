"use client";

import { useCallback, useEffect, useState } from "react";

/**
 * Syncs tab state cleanly with a URL query parameter (`?tab=...`) without
 * requiring a Suspense boundary around useSearchParams during Next.js prerender.
 */
export function useUrlTab<T extends string>(
  validTabs: readonly T[],
  defaultTab: T,
  paramName = "tab"
): [T, (next: T) => void] {
  const [activeTab, setActiveTabState] = useState<T>(defaultTab);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const raw = new URLSearchParams(window.location.search).get(paramName);
    if (raw && (validTabs as readonly string[]).includes(raw)) {
      setActiveTabState(raw as T);
    }
    // Only sync on initial mount; subsequent changes go through setActiveTab
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const setActiveTab = useCallback(
    (next: T) => {
      setActiveTabState(next);
      if (typeof window === "undefined") return;
      try {
        const url = new URL(window.location.href);
        if (next === defaultTab) {
          url.searchParams.delete(paramName);
        } else {
          url.searchParams.set(paramName, next);
        }
        window.history.replaceState(null, "", url.pathname + url.search + url.hash);
      } catch {
        // Ignore history errors in restricted environments
      }
    },
    [defaultTab, paramName]
  );

  return [activeTab, setActiveTab];
}
