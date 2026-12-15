"use client";

import Link from "next/link";
import {
  CalendarCheck,
  Receipt,
  PenLine,
  ClipboardList,
  BarChart2,
  Sun,
  Banknote,
  CalendarPlus,
  AlertTriangle,
  BookOpenCheck,
  Send,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { isNavItemVisible, isValidRole, type UserRole } from "@/lib/rbac";
import { getDashboardPrimaryAction } from "./dashboard-header";

interface ActionItem {
  id: string;
  label: string;
  href: string;
  roles: UserRole[];
  Icon: typeof CalendarCheck;
}

const ALL_ACTIONS: ActionItem[] = [
  {
    id: "action-take-attendance",
    label: "Take attendance",
    href: "/attendance?tab=manual",
    roles: ["super_admin", "admin", "class_teacher"],
    Icon: CalendarCheck,
  },
  {
    id: "action-collect-fee",
    label: "Collect fee",
    href: "/finance/tuition/collect",
    roles: ["super_admin", "admin"],
    Icon: Receipt,
  },
  {
    id: "action-results-marksheets",
    label: "Results & marksheets",
    href: "/results",
    roles: ["super_admin", "admin", "exam_controller"],
    Icon: BarChart2,
  },
  {
    id: "action-manage-exams",
    label: "Examinations",
    href: "/exams",
    roles: ["exam_controller"],
    Icon: ClipboardList,
  },
  {
    id: "action-publish-results",
    label: "Publish results",
    href: "/results/publish",
    roles: ["exam_controller"],
    Icon: Send,
  },
  {
    id: "action-enter-marks",
    label: "Enter marks",
    href: "/marks",
    roles: ["super_admin", "admin", "exam_controller", "class_teacher"],
    Icon: PenLine,
  },
  {
    id: "action-attendance-report",
    label: "Attendance report",
    href: "/attendance?tab=report",
    roles: ["class_teacher"],
    Icon: BarChart2,
  },
  {
    id: "action-exam-schedule",
    label: "Exam schedule",
    href: "/administration/exam-schedule",
    roles: ["exam_controller"],
    Icon: CalendarPlus,
  },
  {
    id: "action-daily-closing",
    label: "Daily cash closing",
    href: "/finance/daily-closing",
    roles: ["accountant"],
    Icon: Sun,
  },
  {
    id: "action-payments-ledger",
    label: "Payment receipts",
    href: "/finance/payments",
    roles: ["accountant"],
    Icon: Banknote,
  },
  {
    id: "action-overdue-dues",
    label: "Overdue dues",
    href: "/finance/tuition/overdue",
    roles: ["accountant"],
    Icon: AlertTriangle,
  },
  {
    id: "action-income-expense",
    label: "Income & expense",
    href: "/finance/ledger",
    roles: ["accountant"],
    Icon: BookOpenCheck,
  },
];

function normalizeHrefBase(href: string): string {
  const idx = href.indexOf("?");
  return idx === -1 ? href : href.slice(0, idx);
}

export function QuickActionsWidget({
  role,
  excludeHref,
}: {
  role: string;
  excludeHref?: string;
}) {
  if (!isValidRole(role)) return null;

  const primaryHref =
    excludeHref ?? getDashboardPrimaryAction(role)?.href ?? null;
  const primaryBase = primaryHref ? normalizeHrefBase(primaryHref) : null;

  const seenHrefs = new Set<string>();
  const visibleActions = ALL_ACTIONS.filter((a) => {
    if (!a.roles.includes(role) || !isNavItemVisible(role, a.href)) {
      return false;
    }
    if (
      primaryHref &&
      (a.href === primaryHref ||
        (!primaryHref.includes("?") &&
          normalizeHrefBase(a.href) === primaryBase))
    ) {
      return false;
    }
    if (seenHrefs.has(a.href)) return false;
    seenHrefs.add(a.href);
    return true;
  }).slice(0, 4);

  if (visibleActions.length === 0) return null;

  return (
    <nav
      aria-label="Quick actions"
      className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center"
    >
      {visibleActions.map((action) => {
        const Icon = action.Icon;
        return (
          <Link
            key={action.id}
            href={action.href}
            className={cn(
              "group inline-flex min-w-0 items-center gap-2 rounded-lg border border-border-strong bg-card px-3 py-2 sm:px-3.5 sm:py-0 min-h-11 sm:min-h-10 text-[13px] sm:text-[13.5px] font-medium leading-snug text-foreground hover:border-[var(--link)] hover:text-[var(--link)] hover:bg-[var(--primary-pale)] dark:hover:bg-[var(--accent)]/60 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
              visibleActions.length === 3 && "last:col-span-2 sm:last:col-span-1"
            )}
          >
            <Icon
              className="size-4 shrink-0 text-text-muted group-hover:text-[var(--link)] transition-colors"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <span className="leading-snug sm:whitespace-nowrap">{action.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
