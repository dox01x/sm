"use client";

import Link from "next/link";
import {
  Receipt,
  CalendarCheck,
  BookOpen,
  UserPlus,
  Megaphone,
  CreditCard,
  AlertCircle,
  FileSpreadsheet,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

interface ActionItem {
  id: string;
  label: string;
  desc: string;
  href: string;
  icon: LucideIcon;
  color: string;
  bg: string;
  roles: string[];
}

const ALL_ACTIONS: ActionItem[] = [
  {
    id: "action-collect-fees",
    label: "Collect Fees",
    desc: "Record payment receipt",
    href: "/finance/tuition/collect",
    icon: Receipt,
    color: "text-secondary",
    bg: "bg-secondary-soft border-secondary/30",
    roles: ["super_admin", "admin", "accountant"],
  },
  {
    id: "action-take-attendance",
    label: "Take Attendance",
    desc: "Daily student presence",
    href: "/attendance",
    icon: CalendarCheck,
    color: "text-secondary",
    bg: "bg-secondary-soft border-secondary/30",
    roles: ["super_admin", "admin", "class_teacher"],
  },
  {
    id: "action-enter-marks",
    label: "Enter Marks",
    desc: "Exam marks entry",
    href: "/marks",
    icon: BookOpen,
    color: "text-info",
    bg: "bg-info-soft border-info/30",
    roles: ["super_admin", "admin", "exam_controller", "class_teacher"],
  },
  {
    id: "action-add-student",
    label: "Add Student",
    desc: "New admission",
    href: "/students",
    icon: UserPlus,
    color: "text-primary",
    bg: "bg-primary-soft border-primary/20",
    roles: ["super_admin", "admin"],
  },
  {
    id: "action-daily-closing",
    label: "Daily Closing",
    desc: "Reconcile daily cash",
    href: "/finance/daily-closing",
    icon: CreditCard,
    color: "text-secondary",
    bg: "bg-secondary-soft border-secondary/30",
    roles: ["super_admin", "admin", "accountant"],
  },
  {
    id: "action-view-dues",
    label: "Overdue Fees",
    desc: "Defaulter student list",
    href: "/finance/tuition/overdue",
    icon: AlertCircle,
    color: "text-warning",
    bg: "bg-warning-soft border-warning/30",
    roles: ["super_admin", "admin", "accountant"],
  },
  {
    id: "action-post-notice",
    label: "Post Notice",
    desc: "School circular",
    href: "/administration/notice",
    icon: Megaphone,
    color: "text-accent",
    bg: "bg-warning-soft border-warning/30",
    roles: ["super_admin", "admin"],
  },
  {
    id: "action-reports",
    label: "Reports",
    desc: "Analytics & export",
    href: "/reports",
    icon: FileSpreadsheet,
    color: "text-info",
    bg: "bg-info-soft border-info/30",
    roles: ["super_admin", "admin", "accountant", "exam_controller"],
  },
];

interface Props {
  role: string;
}

export function QuickActionsWidget({ role }: Props) {
  const visibleActions = ALL_ACTIONS.filter((a) => a.roles.includes(role));

  if (visibleActions.length === 0) return null;

  return (
    <div className="space-y-2.5">
      <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Quick Actions</h3>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
        {visibleActions.map((action) => (
          <Link key={action.id} href={action.href} className="group block focus-visible:outline-none">
            <div className="bg-card rounded-lg p-3 border border-border hover:border-foreground/30 hover:shadow-xs transition-all h-full flex items-center gap-2.5 active:scale-[0.99]">
              <div className="h-8 w-8 rounded-md bg-muted/50 border border-border flex items-center justify-center text-muted-foreground group-hover:text-foreground group-hover:bg-muted transition-colors shrink-0">
                <action.icon size={16} strokeWidth={1.8} />
              </div>
              <div className="min-w-0 flex-1">
                <h4 className="text-xs font-medium text-foreground group-hover:text-primary transition-colors truncate">
                  {action.label}
                </h4>
                <p className="text-[10.5px] text-muted-foreground truncate">
                  {action.desc}
                </p>
              </div>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}
