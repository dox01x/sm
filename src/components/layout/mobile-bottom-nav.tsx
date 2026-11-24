"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useMemo } from "react";
import { LayoutGroup, motion, useReducedMotion } from "framer-motion";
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
import { SPRING_GENTLE } from "@/components/motion";

interface MobileNavCandidate {
  label: string;
  icon: LucideIcon;
  href: string;
  exact?: boolean;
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
  { label: "Dashboard", icon: LayoutGrid, href: "/dashboard", exact: true },
  { label: "Students", icon: GraduationCap, href: "/students" },
  { label: "Exams", icon: ClipboardList, href: "/exams" },
  { label: "Finance", icon: Wallet, href: "/finance", exact: true },
  { label: "Attendance", icon: CalendarCheck, href: "/attendance" },
  { label: "Marks", icon: PenLine, href: "/marks" },
  { label: "Results", icon: BarChart2, href: "/results", exact: true },
  { label: "Collect", icon: Receipt, href: "/finance/tuition/collect" },
  { label: "Ledger", icon: Banknote, href: "/finance/payments" },
  { label: "Reports", icon: FileText, href: "/reports" },
];

export function MobileBottomNav({ onOpenMenu }: { onOpenMenu?: () => void }) {
  const pathname = usePathname();
  const { role, loading } = useUserRole();
  const prefersReducedMotion = useReducedMotion();

  const navItems = useMemo(() => {
    if (loading || !role) return [];
    return PRIMARY_CANDIDATES.filter((item) =>
      isNavItemVisible(role, item.href)
    )
      .slice(0, 4)
      .map((item) => ({
        ...item,
        active: isActive(item.href, pathname, item.exact),
      }));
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
      className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-card/95 backdrop-blur-xs text-card-foreground border-t border-border pb-[env(safe-area-inset-bottom)]"
    >
      <LayoutGroup id="mobile-bottom-nav">
        <div className="flex items-center justify-around h-[64px] px-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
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
                    <motion.span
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
