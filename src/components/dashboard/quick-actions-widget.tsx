"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";

interface ActionItem {
  id: string;
  label: string;
  href: string;
  roles: string[];
}

const ALL_ACTIONS: ActionItem[] = [
  {
    id: "action-collect-fees",
    label: "Collect Fees",
    href: "/finance/tuition/collect",
    roles: ["super_admin", "admin", "accountant"],
  },
  {
    id: "action-take-attendance",
    label: "Take Attendance",
    href: "/attendance",
    roles: ["super_admin", "admin", "class_teacher"],
  },
  {
    id: "action-enter-marks",
    label: "Enter Marks",
    href: "/marks",
    roles: ["super_admin", "admin", "exam_controller", "class_teacher"],
  },
  {
    id: "action-add-student",
    label: "Add Student",
    href: "/students",
    roles: ["super_admin", "admin"],
  },
  {
    id: "action-daily-closing",
    label: "Daily Closing",
    href: "/finance/daily-closing",
    roles: ["super_admin", "admin", "accountant"],
  },
  {
    id: "action-reports",
    label: "Generate Reports",
    href: "/reports",
    roles: ["super_admin", "admin", "accountant", "exam_controller"],
  },
];

interface Props {
  role: string;
}

export function QuickActionsWidget({ role }: Props) {
  const visibleActions = ALL_ACTIONS.filter((a) => a.roles.includes(role)).slice(0, 4);

  if (visibleActions.length === 0) return null;

  return (
    <div className="flex items-center gap-2 flex-wrap mb-4">
      <span className="text-[13px] font-medium text-[#66706B] mr-2">Quick Navigation:</span>
      {visibleActions.map((action) => (
        <Button
          key={action.id}
          asChild
          variant="secondary"
          size="sm"
          className="h-[36px] px-3.5 text-[13px] font-medium"
        >
          <Link href={action.href}>
            {action.label}
          </Link>
        </Button>
      ))}
    </div>
  );
}
