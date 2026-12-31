"use client";

import * as React from "react";
import { usePathname } from "next/navigation";
import { isNavItemVisible, type UserRole } from "@/lib/rbac";

const STORAGE_KEY = "erp_nav_frequency_v1";
const MAX_TRACKED_ROUTES = 30;

interface RouteVisitRecord {
  count: number;
  lastVisited: number;
}

type FrequencyMap = Record<string, RouteVisitRecord>;

/**
 * Curated high-frequency daily workflows per role before personal visit
 * history accumulates (Frequency of Use principle).
 */
const ROLE_DEFAULT_FREQUENT_HREFS: Record<UserRole, readonly string[]> = {
  super_admin: ["/attendance", "/finance/tuition/collect", "/students"],
  admin: ["/attendance", "/finance/tuition/collect", "/students"],
  accountant: [
    "/finance/tuition/collect",
    "/finance/payments",
    "/finance/tuition/overdue",
  ],
  class_teacher: ["/attendance", "/marks", "/students"],
  subject_teacher: ["/marks", "/homework", "/results"],
  exam_controller: ["/exams", "/marks", "/admit-cards"],
};

function readFrequencyMap(): FrequencyMap {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object") return {};
    return parsed as FrequencyMap;
  } catch {
    return {};
  }
}

function writeFrequencyMap(map: FrequencyMap) {
  if (typeof window === "undefined") return;
  try {
    const entries = Object.entries(map)
      .sort((a, b) => b[1].count - a[1].count || b[1].lastVisited - a[1].lastVisited)
      .slice(0, MAX_TRACKED_ROUTES);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(entries)));
  } catch {
    // Ignore storage quota or restricted-mode errors
  }
}

/**
 * Tracks route visit frequency per browser session and returns the user's
 * top N most-frequently-used authorized routes for quick access in Sidebar
 * and Command Palette.
 */
export function useNavFrequency(
  role: UserRole | null,
  knownHrefs: readonly string[],
  limit = 3
): string[] {
  const pathname = usePathname();
  const [freqMap, setFreqMap] = React.useState<FrequencyMap>({});
  const lastRecordedRef = React.useRef<string | null>(null);

  // Hydrate stored frequency map on mount
  React.useEffect(() => {
    setFreqMap(readFrequencyMap());
  }, []);

  // Record visit when navigating to a known module route (excluding /dashboard home)
  React.useEffect(() => {
    if (!pathname || pathname === "/dashboard" || knownHrefs.length === 0) return;

    // Match the most specific known nav href
    const matched = [...knownHrefs]
      .sort((a, b) => b.length - a.length)
      .find((href) => pathname === href || pathname.startsWith(`${href}/`));

    if (!matched || matched === "/dashboard" || lastRecordedRef.current === matched) {
      return;
    }

    lastRecordedRef.current = matched;
    setFreqMap((prev) => {
      const existing = prev[matched];
      const next: FrequencyMap = {
        ...prev,
        [matched]: {
          count: (existing?.count ?? 0) + 1,
          lastVisited: Date.now(),
        },
      };
      writeFrequencyMap(next);
      return next;
    });
  }, [pathname, knownHrefs]);

  return React.useMemo(() => {
    if (!role) return [];
    const allowedSet = new Set(
      knownHrefs.filter((href) => href !== "/dashboard" && isNavItemVisible(role, href))
    );

    // Score combines visit count + light relative recency boost (pure, deterministic)
    const eligibleEntries = Object.entries(freqMap).filter(
      ([href, rec]) => allowedSet.has(href) && rec.count >= 2
    );
    const latestVisit = eligibleEntries.reduce(
      (max, [, rec]) => Math.max(max, rec.lastVisited),
      0
    );
    const rankedVisited = eligibleEntries
      .sort((a, b) => {
        const recencyA =
          latestVisit > 0
            ? Math.max(0, 1 - (latestVisit - a[1].lastVisited) / (14 * 86_400_000))
            : 0;
        const recencyB =
          latestVisit > 0
            ? Math.max(0, 1 - (latestVisit - b[1].lastVisited) / (14 * 86_400_000))
            : 0;
        return b[1].count + recencyB * 1.5 - (a[1].count + recencyA * 1.5);
      })
      .map(([href]) => href);

    const defaults = (ROLE_DEFAULT_FREQUENT_HREFS[role] ?? []).filter((href) =>
      allowedSet.has(href)
    );

    const merged: string[] = [];
    for (const href of [...rankedVisited, ...defaults]) {
      if (!merged.includes(href)) {
        merged.push(href);
        if (merged.length >= limit) break;
      }
    }

    return merged;
  }, [role, knownHrefs, freqMap, limit]);
}
