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
  MoreHorizontal,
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
 * so no role ever sees a tab it cannot access:
 * - super_admin / admin: Dashboard, Students, Exams, Finance (+ More)
 * - class_teacher: Dashboard, Students, Attendance, Marks (+ More)
 * - exam_controller: Dashboard, Exams, Marks, Results (+ More)
 * - accountant: Dashboard, Finance, Collect, Ledger (+ More)
 */
const PRIMARY_CANDIDATES: MobileNavCandidate[] = [
  {
    label: ROUTE_TERMINOLOGY["/dashboard"].title,
    icon: LayoutGrid,
    href: "/dashboard",
    exact: true,
  },
  {
    label: ROUTE_TERMINOLOGY["/students"].title,
    icon: GraduationCap,
    href: "/students",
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
    label: "Attendance",
    fullTitle: ROUTE_TERMINOLOGY["/attendance"].title,
    icon: CalendarCheck,
    href: "/attendance",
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

export function MobileBottomNav({ onOpenMenu }: { onOpenMenu?: () => void }) {
  const pathname = usePathname();
  const { role, loading } = useUserRole();
  const prefersReducedMotion = useReducedMotion();

  const navItems = useMemo(() => {
    if (loading || !role) return [];
    const visible = PRIMARY_CANDIDATES.filter((item) =>
      isNavItemVisible(role, item.href)
    ).slice(0, 4);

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

  const handleOpenMenu = () => {
    if (onOpenMenu) {
      onOpenMenu();
    } else {
      window.dispatchEvent(new CustomEvent("open-mobile-sidebar"));
    }
  };

  return (
    <nav
      aria-label="Mobile Navigation"
      className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-card text-card-foreground border-t border-border pb-[env(safe-area-inset-bottom)]"
    >
      <LayoutGroup id="mobile-bottom-nav">
        <div className="flex items-center justify-around h-[64px] px-1">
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
                  "relative flex flex-col items-center justify-center flex-1 h-full min-w-[56px] min-h-[48px] py-1 text-[11px] font-medium transition-colors select-none",
                  item.active
                    ? "text-primary font-semibold"
                    : "text-text-secondary hover:text-foreground"
                )}
              >
                {item.active &&
                  (prefersReducedMotion ? (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-1.5 inset-y-1.5 rounded-[var(--r-md)] bg-[var(--primary-tint)]"
                    />
                  ) : (
                    <m.span
                      layoutId="mobile-bottom-nav-indicator"
                      transition={SPRING_GENTLE}
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-1.5 inset-y-1.5 rounded-[var(--r-md)] bg-[var(--primary-tint)]"
                    />
                  ))}
                <Icon
                  size={21}
                  strokeWidth={1.75}
                  className={cn(
                    "relative z-10 mb-1 transition-colors",
                    item.active ? "text-primary" : "text-text-muted"
                  )}
                />
                <span className="relative z-10 truncate max-w-[68px] leading-none">
                  {item.label}
                </span>
              </Link>
            );
          })}

          <button
            type="button"
            onClick={handleOpenMenu}
            className="flex flex-col items-center justify-center flex-1 h-full min-w-[56px] min-h-[48px] py-1 text-[11px] font-medium text-text-secondary hover:text-foreground transition-colors select-none cursor-pointer"
            aria-label="Open more navigation options"
          >
            <MoreHorizontal
              size={21}
              strokeWidth={1.75}
              className="mb-1 text-text-muted"
            />
            <span className="leading-none">More</span>
          </button>
        </div>
      </LayoutGroup>
    </nav>
  );
}
