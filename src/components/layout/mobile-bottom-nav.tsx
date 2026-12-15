"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useMemo } from "react";
import { LayoutGroup, m, useReducedMotion } from "framer-motion";
import type { LucideIcon } from "lucide-react";
import {
  Banknote,
  BarChart2,
  CalendarCheck,
  ClipboardList,
  FileText,
  GraduationCap,
  LayoutGrid,
  PenLine,
  Receipt,
  Wallet,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useUserRole } from "@/lib/hooks/use-user-role";
import { isNavItemVisible } from "@/lib/rbac";
import { isActive } from "@/config/navigation";
import { NAV_GROUP_LABELS, ROUTE_TERMINOLOGY } from "@/config/terminology";
import { SPRING_GENTLE } from "@/components/motion";

interface MobileNavCandidate {
  label: string;
  fullTitle?: string;
  icon: LucideIcon;
  href: string;
  exact?: boolean;
  matchPrefixes?: string[];
}

/**
 * Prioritized primary mobile navigation candidates.
 * Every slot is strictly filtered through `isNavItemVisible(role, href)`
 * so no role ever sees a tab it cannot access, with Dashboard centered:
 * - super_admin / admin: Students, Attendance, Dashboard, Exams, Finance
 * - class_teacher: Students, Dashboard, Attendance, Marks
 * - exam_controller: Exams, Marks, Dashboard, Results, Reports
 * - accountant: Finance, Collect, Dashboard, Ledger, Reports
 */
const DASHBOARD_ITEM: MobileNavCandidate = {
  label: ROUTE_TERMINOLOGY["/dashboard"].title,
  icon: LayoutGrid,
  href: "/dashboard",
  exact: true,
};

const SECONDARY_CANDIDATES: MobileNavCandidate[] = [
  {
    label: ROUTE_TERMINOLOGY["/students"].title,
    icon: GraduationCap,
    href: "/students",
  },
  {
    label: "Attendance",
    fullTitle: ROUTE_TERMINOLOGY["/attendance"].title,
    icon: CalendarCheck,
    href: "/attendance",
  },
  {
    label: "Exams",
    fullTitle: ROUTE_TERMINOLOGY["/exams"].title,
    icon: ClipboardList,
    href: "/exams",
    matchPrefixes: ["/exams", "/marks", "/results", "/administration/exam-schedule"],
  },
  {
    label: NAV_GROUP_LABELS.finance,
    fullTitle: ROUTE_TERMINOLOGY["/finance"].title,
    icon: Wallet,
    href: "/finance",
    matchPrefixes: ["/finance"],
  },
  {
    label: "Marks",
    fullTitle: ROUTE_TERMINOLOGY["/marks"].title,
    icon: PenLine,
    href: "/marks",
  },
  {
    label: "Results",
    fullTitle: ROUTE_TERMINOLOGY["/results"].title,
    icon: BarChart2,
    href: "/results",
  },
  {
    label: "Collect",
    fullTitle: ROUTE_TERMINOLOGY["/finance/tuition/collect"].title,
    icon: Receipt,
    href: "/finance/tuition/collect",
  },
  {
    label: "Ledger",
    fullTitle: ROUTE_TERMINOLOGY["/finance/ledger"].title,
    icon: Banknote,
    href: "/finance/ledger",
  },
  {
    label: "Reports",
    fullTitle: ROUTE_TERMINOLOGY["/reports"].title,
    icon: FileText,
    href: "/reports",
  },
];

export function MobileBottomNav() {
  const pathname = usePathname();
  const { role, loading } = useUserRole();
  const prefersReducedMotion = useReducedMotion();

  const navItems = useMemo(() => {
    if (loading || !role) return [];
    const others = SECONDARY_CANDIDATES.filter((item) =>
      isNavItemVisible(role, item.href)
    ).slice(0, 4);

    const visible = [...others];
    if (isNavItemVisible(role, DASHBOARD_ITEM.href)) {
      visible.splice(Math.floor(others.length / 2), 0, DASHBOARD_ITEM);
    }

    const visibleHrefs = visible.map((v) => v.href);

    return visible.map((item) => {
      if (!pathname) return { ...item, active: false };
      if (isActive(item.href, pathname, item.exact)) {
        return { ...item, active: true };
      }
      if (!item.matchPrefixes) return { ...item, active: false };

      // Only activate via broad prefix if no sibling visible tab is a more specific match
      const siblingMatchesDirectly = visibleHrefs.some(
        (otherHref) =>
          otherHref !== item.href &&
          (pathname === otherHref || pathname.startsWith(otherHref + "/"))
      );
      if (siblingMatchesDirectly) return { ...item, active: false };

      const matchedPrefix = item.matchPrefixes.some(
        (p) => pathname === p || pathname.startsWith(p + "/")
      );
      return { ...item, active: matchedPrefix };
    });
  }, [role, loading, pathname]);

  if (navItems.length === 0) return null;

  return (
    <nav
      aria-label="Mobile Navigation"
      className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-card text-card-foreground border-t border-border pb-[env(safe-area-inset-bottom)]"
    >
      <LayoutGroup id="mobile-bottom-nav">
        <div className="grid grid-flow-col auto-cols-fr items-stretch h-[64px] px-1 gap-0.5 max-w-full">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                title={item.fullTitle ?? item.label}
                aria-label={item.fullTitle ?? item.label}
                aria-current={item.active ? "page" : undefined}
                className={cn(
                  "group relative flex flex-col items-center justify-center min-w-0 w-full h-full min-h-[48px] px-0.5 py-1.5 rounded-lg transition-colors select-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring active:scale-[0.97]",
                  item.active
                    ? "text-[var(--link)] font-semibold"
                    : "text-text-secondary hover:text-foreground font-medium"
                )}
              >
                <span className="relative flex items-center justify-center w-12 h-7 rounded-lg mb-1">
                  {item.active &&
                    (prefersReducedMotion ? (
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 rounded-lg bg-[var(--primary-tint)]"
                      />
                    ) : (
                      <m.span
                        layoutId="mobile-bottom-nav-indicator"
                        transition={SPRING_GENTLE}
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 rounded-lg bg-[var(--primary-tint)]"
                      />
                    ))}
                  <Icon
                    size={19}
                    strokeWidth={item.active ? 2 : 1.75}
                    className={cn(
                      "relative z-10 transition-colors",
                      item.active
                        ? "text-[var(--accent-foreground)]"
                        : "text-text-muted group-hover:text-foreground"
                    )}
                    aria-hidden="true"
                  />
                </span>
                <span className="w-full px-0.5 text-center truncate text-[11.5px] leading-none tracking-[-0.01em]">
                  {item.label}
                </span>
              </Link>
            );
          })}
        </div>
      </LayoutGroup>
    </nav>
  );
}
