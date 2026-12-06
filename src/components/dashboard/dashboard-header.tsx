"use client";

import Link from "next/link";
import {
  RotateCw,
  Download,
  UserPlus,
  Receipt,
  ClipboardList,
  PenLine,
  Calendar,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { DropdownMenu } from "@/components/ui/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { INSTITUTION_DEFAULTS } from "@/config/terminology";
import { isNavItemVisible, isValidRole } from "@/lib/rbac";
import type { DateRangePreset } from "@/lib/dashboard/dashboard-service";

interface Props {
  role: string;
  userName: string;
  academicYear?: string;
  schoolName?: string;
  range: DateRangePreset;
  selectedClassId?: string;
  classes: { id: string; name: string }[];
  isRefreshing: boolean;
  lastUpdated: Date;
  onRangeChange: (range: DateRangePreset) => void;
  onClassChange: (classId?: string) => void;
  onRefresh: () => void;
  onExport: (
    type: "summary" | "transactions" | "due",
    format: "csv" | "json"
  ) => void;
}

const RANGE_LABELS: Record<DateRangePreset, string> = {
  today: "Today",
  yesterday: "Yesterday",
  "7d": "Last 7 Days",
  "30d": "Last 30 Days",
  this_week: "This Week",
  this_month: "This Month",
  prev_month: "Previous Month",
  this_year: "This Year",
  custom: "Custom Range",
};

export interface DashboardPrimaryAction {
  label: string;
  href: string;
  Icon: typeof UserPlus;
}

export function getDashboardPrimaryAction(
  role: string
): DashboardPrimaryAction | null {
  const validRole = isValidRole(role) ? role : null;
  if (!validRole) return null;

  if (isNavItemVisible(validRole, "/students")) {
    return {
      label: "Add Student",
      href: "/students?action=new",
      Icon: UserPlus,
    };
  }
  if (isNavItemVisible(validRole, "/finance/tuition/collect")) {
    return {
      label: "Collect Fee",
      href: "/finance/tuition/collect",
      Icon: Receipt,
    };
  }
  if (isNavItemVisible(validRole, "/marks")) {
    return {
      label: "Enter Marks",
      href: "/marks",
      Icon: PenLine,
    };
  }
  if (isNavItemVisible(validRole, "/exams")) {
    return {
      label: "Examinations",
      href: "/exams",
      Icon: ClipboardList,
    };
  }
  return null;
}

export function DashboardHeader({
  role,
  userName: _userName,
  academicYear,
  schoolName,
  range,
  selectedClassId,
  classes,
  isRefreshing,
  onRangeChange,
  onClassChange,
  onRefresh,
  onExport,
}: Props) {
  const sessionYear = academicYear?.trim() || "2026";
  const displaySchoolName = schoolName?.trim() || INSTITUTION_DEFAULTS.name;
  const validRole = isValidRole(role) ? role : null;
  const canExportFinance = Boolean(
    validRole && isNavItemVisible(validRole, "/finance")
  );

  const exportOptions = [
    {
      label: "Summary Overview (CSV)",
      onClick: () => onExport("summary", "csv"),
      Icon: <Download className="size-4" strokeWidth={1.75} />,
    },
    ...(canExportFinance
      ? [
          {
            label: "Transactions Log (CSV)",
            onClick: () => onExport("transactions", "csv"),
            Icon: <Download className="size-4" strokeWidth={1.75} />,
          },
          {
            label: "Defaulter Register (CSV)",
            onClick: () => onExport("due", "csv"),
            Icon: <Download className="size-4" strokeWidth={1.75} />,
          },
        ]
      : []),
  ];

  const primaryAction = getDashboardPrimaryAction(role);

  return (
    <header className="pb-5 border-b border-border">
      <div className="flex flex-col xl:flex-row xl:items-end xl:justify-between gap-4">
        <div className="min-w-0 flex flex-col gap-1">
          <div className="flex items-center gap-2 flex-wrap">
            <Badge
              variant="secondary"
              className="gap-1.5 px-2.5 h-6 text-[11.5px] font-medium tabular-nums"
            >
              <Calendar className="size-3 text-text-muted" strokeWidth={1.75} />
              Session {sessionYear}
            </Badge>
            <span className="text-[12px] font-medium text-text-muted truncate max-w-[280px]">
              {displaySchoolName}
            </span>
          </div>
          <h1 className="text-[clamp(1.375rem,2.1vw,1.75rem)] font-semibold text-foreground tracking-[-0.025em] leading-tight mt-0.5">
            Academic &amp; Administrative Overview
          </h1>
        </div>

        <div className="flex items-center gap-2 flex-wrap shrink-0">
          {role !== "class_teacher" && classes && classes.length > 0 && (
            <Select
              value={selectedClassId || "all"}
              onValueChange={(val) =>
                onClassChange(val === "all" ? undefined : val)
              }
            >
              <SelectTrigger
                size="sm"
                aria-label="Filter by class"
                className="h-9 text-[12.5px] w-[140px] bg-card"
              >
                <SelectValue placeholder="All Classes" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Classes</SelectItem>
                {classes.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}

          <Select
            value={range}
            onValueChange={(val) => onRangeChange(val as DateRangePreset)}
          >
            <SelectTrigger
              size="sm"
              aria-label="Select date range"
              className="h-9 text-[12.5px] w-[140px] bg-card"
            >
              <SelectValue>{RANGE_LABELS[range]}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="today">Today</SelectItem>
              <SelectItem value="yesterday">Yesterday</SelectItem>
              <SelectItem value="7d">Last 7 Days</SelectItem>
              <SelectItem value="30d">Last 30 Days</SelectItem>
              <SelectItem value="this_week">This Week</SelectItem>
              <SelectItem value="this_month">This Month</SelectItem>
              <SelectItem value="prev_month">Previous Month</SelectItem>
              <SelectItem value="this_year">This Year</SelectItem>
            </SelectContent>
          </Select>

          {role !== "class_teacher" && (
            <DropdownMenu
              align="end"
              buttonSize="sm"
              triggerClassName="h-9 px-3 text-[12.5px]"
              options={exportOptions}
            >
              <span>Export</span>
            </DropdownMenu>
          )}

          <Button
            variant="outline"
            size="icon-sm"
            onClick={onRefresh}
            disabled={isRefreshing}
            aria-label="Refresh dashboard"
            title="Refresh dashboard"
            className="size-9"
          >
            <RotateCw
              className={cn(
                "size-4",
                isRefreshing
                  ? "animate-spin text-primary"
                  : "text-text-secondary"
              )}
              strokeWidth={1.75}
            />
          </Button>

          {primaryAction && (
            <Button asChild size="sm" className="h-9 px-3.5 gap-1.5">
              <Link href={primaryAction.href}>
                <primaryAction.Icon className="size-4" strokeWidth={1.75} />
                <span>{primaryAction.label}</span>
              </Link>
            </Button>
          )}
        </div>
      </div>
    </header>
  );
}
