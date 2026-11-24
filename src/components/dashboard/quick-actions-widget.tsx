"use client";

import Link from "next/link";
import {
  UserPlus,
  CalendarCheck,
  Receipt,
  Printer,
  PenLine,
  ClipboardList,
  BarChart2,
  Sun,
  Banknote,
  CalendarPlus,
  ArrowUpRight,
} from "lucide-react";
import { isNavItemVisible, isValidRole, type UserRole } from "@/lib/rbac";

interface ActionItem {
  id: string;
  label: string;
  href: string;
  roles: UserRole[];
  Icon: typeof UserPlus;
}

const ALL_ACTIONS: ActionItem[] = [
  {
    id: "action-add-student",
    label: "Add Student",
    href: "/students",
    roles: ["super_admin", "admin", "class_teacher"],
    Icon: UserPlus,
  },
  {
    id: "action-take-attendance",
    label: "Take Attendance",
    href: "/attendance",
    roles: ["super_admin", "admin", "class_teacher"],
    Icon: CalendarCheck,
  },
  {
    id: "action-collect-fee",
    label: "Collect Fee",
    href: "/finance/tuition/collect",
    roles: ["super_admin", "admin", "accountant"],
    Icon: Receipt,
  },
  {
    id: "action-print-documents",
    label: "Print Documents",
    href: "/reports",
    roles: ["super_admin", "admin", "accountant"],
    Icon: Printer,
  },
  {
    id: "action-manage-exams",
    label: "Examinations",
    href: "/exams",
    roles: ["exam_controller"],
    Icon: ClipboardList,
  },
  {
    id: "action-enter-marks",
    label: "Enter Marks",
    href: "/marks",
    roles: ["exam_controller", "class_teacher"],
    Icon: PenLine,
  },
  {
    id: "action-attendance-report",
    label: "Attendance Report",
    href: "/attendance/report",
    roles: ["class_teacher"],
    Icon: BarChart2,
  },
  {
    id: "action-results-summary",
    label: "Marksheets & Results",
    href: "/results",
    roles: ["exam_controller"],
    Icon: BarChart2,
  },
  {
    id: "action-exam-schedule",
    label: "Exam Schedule",
    href: "/administration/exam-schedule",
    roles: ["exam_controller"],
    Icon: CalendarPlus,
  },
  {
    id: "action-daily-closing",
    label: "Daily Closing",
    href: "/finance/daily-closing",
    roles: ["accountant"],
    Icon: Sun,
  },
  {
    id: "action-payments-ledger",
    label: "Payments Ledger",
    href: "/finance/payments",
    roles: ["accountant"],
    Icon: Banknote,
  },
];

export function QuickActionsWidget({ role }: { role: string }) {
  if (!isValidRole(role)) return null;

  const visibleActions = ALL_ACTIONS.filter(
    (a) => a.roles.includes(role) && isNavItemVisible(role, a.href)
  ).slice(0, 4);

  if (visibleActions.length === 0) return null;

  return (
    <nav
      aria-label="Quick Actions"
      className="flex flex-wrap items-center gap-2"
    >
      <span className="text-[11px] font-medium uppercase tracking-wider text-text-muted mr-1">
        Quick jump
      </span>
      {visibleActions.map((action) => {
        const Icon = action.Icon;
        return (
          <Link
            key={action.id}
            href={action.href}
            className="group inline-flex items-center gap-2 rounded-lg border border-border bg-card px-3 h-8.5 text-[12.5px] font-medium text-foreground shadow-xs hover:border-border-strong hover:bg-surface-hover transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <Icon
              className="size-3.5 shrink-0 text-text-muted group-hover:text-primary transition-colors"
              strokeWidth={1.75}
            />
            <span>{action.label}</span>
            <ArrowUpRight
              className="size-3 shrink-0 text-text-muted group-hover:text-primary transition-colors"
              strokeWidth={1.75}
            />
          </Link>
        );
      })}
    </nav>
  );
}
