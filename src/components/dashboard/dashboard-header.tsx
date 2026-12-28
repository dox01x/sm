"use client";

import Link from "next/link";
import {
  RotateCw,
  Download,
  UserPlus,
  Receipt,
  ClipboardList,
  PenLine,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu } from "@/components/ui/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn, formatInstitutionName } from "@/lib/utils";
import { formatDhakaDate } from "@/lib/date-utils";
import { INSTITUTION_DEFAULTS } from "@/config/terminology";
import { isNavItemVisible, isValidRole } from "@/lib/rbac";
import type { DateRangePreset } from "@/lib/dashboard/dashboard-service";
import { PageHeader } from "@/components/layout/page-header";
import {
  SURFACE_MASTHEAD_ICON,
  SURFACE_MASTHEAD_OUTLINE,
  SURFACE_MASTHEAD_PRIMARY,
  SURFACE_MASTHEAD_SELECT,
} from "@/components/ui/surface";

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
  "7d": "Last 7 days",
  "30d": "Last 30 days",
  this_week: "This week",
  this_month: "This month",
  prev_month: "Previous month",
  this_year: "This year",
  custom: "Custom range",
};

const UPDATED_TIME_FMT = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Dhaka",
  hour: "2-digit",
  minute: "2-digit",
});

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

  if (validRole === "super_admin" || validRole === "admin") {
    return {
      label: "Add student",
      href: "/students?action=new",
      Icon: UserPlus,
    };
  }
  if (isNavItemVisible(validRole, "/finance/tuition/collect")) {
    return {
      label: "Collect fee",
      href: "/finance/tuition/collect",
      Icon: Receipt,
    };
  }
  if (isNavItemVisible(validRole, "/marks")) {
    return {
      label: "Enter marks",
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

function getMastheadTitle(role: string): string {
  switch (role) {
    case "accountant":
      return "Finance overview";
    case "class_teacher":
      return "Class overview";
    case "exam_controller":
      return "Exam overview";
    default:
      return "Overview";
  }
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
  lastUpdated,
  onRangeChange,
  onClassChange,
  onRefresh,
  onExport,
}: Props) {
  void _userName;
  const sessionYear = academicYear?.trim() || String(new Date().getFullYear());
  const displaySchoolName = formatInstitutionName(
    schoolName,
    INSTITUTION_DEFAULTS.name
  );
  const todayLabel = formatDhakaDate(new Date());
  const updatedLabel =
    lastUpdated && lastUpdated.getTime() > 0
      ? UPDATED_TIME_FMT.format(lastUpdated)
      : null;

  const validRole = isValidRole(role) ? role : null;
  const canExportFinance = Boolean(
    validRole && isNavItemVisible(validRole, "/finance")
  );

  const exportOptions = [
    {
      label: "Summary (CSV)",
      onClick: () => onExport("summary", "csv"),
      Icon: <Download className="size-4" strokeWidth={1.75} />,
    },
    ...(canExportFinance
      ? [
          {
            label: "Payments (CSV)",
            onClick: () => onExport("transactions", "csv"),
            Icon: <Download className="size-4" strokeWidth={1.75} />,
          },
          {
            label: "Unpaid fees (CSV)",
            onClick: () => onExport("due", "csv"),
            Icon: <Download className="size-4" strokeWidth={1.75} />,
          },
        ]
      : []),
  ];

  const primaryAction = getDashboardPrimaryAction(role);
  const showClassFilter =
    role !== "class_teacher" && classes && classes.length > 0;
  const showExport = role !== "class_teacher";
  const selectedClassName = selectedClassId
    ? classes.find((c) => c.id === selectedClassId)?.name
    : undefined;

  return (
    <PageHeader
      className="mb-0 pb-4"
      title={getMastheadTitle(role)}
      meta={
        <>
          <span className="font-medium text-foreground/90">
            {displaySchoolName}
          </span>
          <span aria-hidden="true" className="text-text-disabled">
            ·
          </span>
          <span className="whitespace-nowrap">Session {sessionYear}</span>
          <span aria-hidden="true" className="text-text-disabled">
            ·
          </span>
          <span className="whitespace-nowrap">{todayLabel}</span>
          {updatedLabel && (
            <span
              className="hidden md:inline-flex items-center gap-1.5 text-text-muted whitespace-nowrap"
              title="Last refreshed time"
            >
              <span aria-hidden="true" className="text-text-disabled">
                ·
              </span>
              <span>Updated {updatedLabel}</span>
            </span>
          )}
          {selectedClassName && (
            <span className="inline-flex items-center gap-1 rounded-md bg-[var(--accent)] px-2 py-0.5 text-[13px] font-medium text-[var(--accent-foreground)]">
              <span>{selectedClassName}</span>
              <button
                type="button"
                onClick={() => onClassChange(undefined)}
                aria-label={`Clear ${selectedClassName} filter`}
                className="relative inline-flex size-6 items-center justify-center rounded-sm hover:bg-background/40 transition-colors cursor-pointer after:content-[''] after:absolute after:-inset-2 sm:after:inset-0"
              >
                <X className="size-3.5" strokeWidth={2} />
              </button>
            </span>
          )}
        </>
      }
      actionsClassName="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full xl:w-auto shrink-0"
      actions={
        showExport ? (
          <>
            {showClassFilter && (
              <Select
                name="dashboard-class-filter"
                value={selectedClassId || "all"}
                onValueChange={(val) =>
                  onClassChange(val === "all" ? undefined : val)
                }
              >
                <SelectTrigger
                  size="sm"
                  aria-label="Filter by class"
                  className={cn(
                    SURFACE_MASTHEAD_SELECT,
                    "min-w-0 w-full sm:w-[144px]"
                  )}
                >
                  <SelectValue placeholder="All classes" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All classes</SelectItem>
                  {classes.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}

            <Select
              name="dashboard-date-range"
              value={range}
              onValueChange={(val) => onRangeChange(val as DateRangePreset)}
            >
              <SelectTrigger
                size="sm"
                aria-label="Select date range"
                className={cn(
                  SURFACE_MASTHEAD_SELECT,
                  "min-w-0 w-full sm:w-[144px]",
                  !showClassFilter && "col-span-2 sm:col-span-1"
                )}
              >
                <SelectValue>{RANGE_LABELS[range]}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="today">Today</SelectItem>
                <SelectItem value="yesterday">Yesterday</SelectItem>
                <SelectItem value="7d">Last 7 days</SelectItem>
                <SelectItem value="30d">Last 30 days</SelectItem>
                <SelectItem value="this_week">This week</SelectItem>
                <SelectItem value="this_month">This month</SelectItem>
                <SelectItem value="prev_month">Previous month</SelectItem>
                <SelectItem value="this_year">This year</SelectItem>
              </SelectContent>
            </Select>

            <div className="col-span-2 flex items-center gap-2 sm:contents">
              <DropdownMenu
                align="end"
                buttonSize="sm"
                className={cn(
                  primaryAction ? "shrink-0" : "flex-1 min-w-0",
                  "sm:flex-initial"
                )}
                triggerClassName={cn(
                  SURFACE_MASTHEAD_OUTLINE,
                  primaryAction
                    ? "px-3 sm:px-3.5"
                    : "w-full justify-between px-3",
                  "sm:w-auto sm:justify-center"
                )}
                options={exportOptions}
              >
                <span>Export</span>
              </DropdownMenu>

              <Button
                type="button"
                variant="outline"
                size="icon-sm"
                onClick={onRefresh}
                disabled={isRefreshing}
                aria-label="Refresh dashboard"
                title="Refresh dashboard"
                className={SURFACE_MASTHEAD_ICON}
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
                <Button
                  asChild
                  size="sm"
                  className={cn(
                    SURFACE_MASTHEAD_PRIMARY,
                    "flex-1 min-w-0 justify-center px-3.5 sm:flex-initial sm:w-auto whitespace-nowrap"
                  )}
                >
                  <Link href={primaryAction.href}>
                    <primaryAction.Icon className="size-4" strokeWidth={1.75} />
                    <span>{primaryAction.label}</span>
                  </Link>
                </Button>
              )}
            </div>
          </>
        ) : (
          <>
            <div className="col-span-2 flex items-center gap-2 sm:contents">
              <Select
                name="dashboard-date-range"
                value={range}
                onValueChange={(val) => onRangeChange(val as DateRangePreset)}
              >
                <SelectTrigger
                  size="sm"
                  aria-label="Select date range"
                  className={cn(
                    SURFACE_MASTHEAD_SELECT,
                    "flex-1 min-w-0 sm:flex-initial sm:w-[144px]"
                  )}
                >
                  <SelectValue>{RANGE_LABELS[range]}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="today">Today</SelectItem>
                  <SelectItem value="yesterday">Yesterday</SelectItem>
                  <SelectItem value="7d">Last 7 days</SelectItem>
                  <SelectItem value="30d">Last 30 days</SelectItem>
                  <SelectItem value="this_week">This week</SelectItem>
                  <SelectItem value="this_month">This month</SelectItem>
                  <SelectItem value="prev_month">Previous month</SelectItem>
                  <SelectItem value="this_year">This year</SelectItem>
                </SelectContent>
              </Select>

              <Button
                type="button"
                variant="outline"
                size="icon-sm"
                onClick={onRefresh}
                disabled={isRefreshing}
                aria-label="Refresh dashboard"
                title="Refresh dashboard"
                className={SURFACE_MASTHEAD_ICON}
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
            </div>

            {primaryAction && (
              <Button
                asChild
                size="sm"
                className={cn(
                  SURFACE_MASTHEAD_PRIMARY,
                  "col-span-2 w-full sm:w-auto"
                )}
              >
                <Link href={primaryAction.href}>
                  <primaryAction.Icon className="size-4" strokeWidth={1.75} />
                  <span>{primaryAction.label}</span>
                </Link>
              </Button>
            )}
          </>
        )
      }
    />
  );
}
