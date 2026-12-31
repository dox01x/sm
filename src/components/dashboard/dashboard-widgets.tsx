"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  CalendarClock,
  ChevronRight,
  Clock,
  FileCheck2,
  Megaphone,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { VercelTabs, type Tab as VercelTab } from "@/components/ui/vercel-tabs";
import { formatTaka } from "@/lib/finance-utils";
import { isNavItemVisible, type UserRole } from "@/lib/rbac";
import { cn, hasBengaliScript } from "@/lib/utils";
import { DASH_CARD, DASH_LINK, DASH_SECTION_TITLE } from "./dashboard-chrome";
import type { ActivityItem, DashboardData, TransactionItem } from "./types";

/* ───────────────────────────────────────────────────────────────────────────
   1. GOAL GAUGE CARD (Corbel semicircle gauge + live breakdown rows)
   ─────────────────────────────────────────────────────────────────────────── */

export interface GaugeBreakdownRow {
  label: string;
  value: string;
  tone?: "default" | "success" | "warning" | "danger" | "muted";
  href?: string;
}

interface GoalGaugeCardProps {
  title: string;
  subtitle: string;
  percentage: number | null;
  centerLabel: string;
  centerSublabel: string;
  rows: GaugeBreakdownRow[];
  footerLabel?: string;
  footerHref?: string;
  className?: string;
}

const ARC_RADIUS = 82;
const ARC_CIRCUMFERENCE = Math.PI * ARC_RADIUS;

export function GoalGaugeCard({
  title,
  subtitle,
  percentage,
  centerLabel,
  centerSublabel,
  rows,
  footerLabel,
  footerHref,
  className,
}: GoalGaugeCardProps) {
  const clamped =
    percentage === null ? 0 : Math.max(0, Math.min(100, Math.round(percentage)));
  const dashOffset = ARC_CIRCUMFERENCE * (1 - clamped / 100);

  const strokeColor =
    percentage === null
      ? "var(--border-strong)"
      : clamped >= 80
        ? "var(--chart-1)"
        : clamped >= 50
          ? "var(--warning)"
          : "var(--danger)";

  const statusMeta: {
    label: string;
    variant: "success" | "warning" | "destructive";
  } | null =
    percentage === null
      ? null
      : clamped >= 80
        ? { label: "On track", variant: "success" }
        : clamped >= 50
          ? { label: "Needs attention", variant: "warning" }
          : { label: "Below target", variant: "destructive" };

  return (
    <section
      aria-label={title}
      className={cn(
        DASH_CARD,
        "p-4 sm:p-6 flex flex-col justify-between gap-4",
        className
      )}
    >
      <div>
        <div className="pb-3.5 border-b border-border">
          <h2 className={DASH_SECTION_TITLE}>{title}</h2>
          <p className="text-[13px] text-text-muted mt-0.5">{subtitle}</p>
        </div>

        {/* Semicircle Gauge */}
        <div className="pt-5 pb-3 flex flex-col items-center">
          <div className="relative w-full max-w-[236px]">
            <svg
              viewBox="0 0 200 108"
              className="w-full h-auto overflow-visible"
              role="img"
              aria-label={`${title}: ${centerLabel} ${centerSublabel}${statusMeta ? ` (${statusMeta.label})` : ""}`}
            >
              <path
                d="M 18 100 A 82 82 0 0 1 182 100"
                fill="none"
                stroke="var(--secondary)"
                strokeWidth="12"
                strokeLinecap="round"
              />
              {clamped > 0 && (
                <path
                  d="M 18 100 A 82 82 0 0 1 182 100"
                  fill="none"
                  stroke={strokeColor}
                  strokeWidth="12"
                  strokeLinecap="round"
                  strokeDasharray={ARC_CIRCUMFERENCE}
                  strokeDashoffset={dashOffset}
                  className="transition-[stroke-dashoffset] duration-300 ease-out"
                />
              )}
            </svg>
            <div className="absolute inset-x-0 bottom-1 flex flex-col items-center text-center pointer-events-none">
              <span className="text-[30px] leading-none font-semibold tracking-[-0.025em] text-foreground tabular-nums">
                {centerLabel}
              </span>
            </div>
          </div>
          <div className="mt-2 flex flex-wrap items-center justify-center gap-2 text-center">
            <span className="text-xs font-medium text-text-muted tabular-nums">
              {centerSublabel}
            </span>
            {statusMeta && (
              <Badge
                variant={statusMeta.variant}
                withIcon
                className="text-xs h-6 px-2"
              >
                {statusMeta.label}
              </Badge>
            )}
          </div>
        </div>

        {/* Hairline Key-Value Breakdown */}
        {rows.length > 0 && (
          <dl className="mt-3 divide-y divide-border border-t border-border">
            {rows.map((row) => {
              const valueClass =
                row.tone === "success"
                  ? "text-[var(--success-text)]"
                  : row.tone === "warning"
                    ? "text-[var(--warning-text)]"
                    : row.tone === "danger"
                      ? "text-[var(--danger-text)]"
                      : row.tone === "muted"
                        ? "text-text-muted"
                        : "text-foreground";

              return (
                <div
                  key={row.label}
                  className="py-2.5 flex items-center justify-between gap-3 text-[13.5px]"
                >
                  <dt className="text-text-secondary truncate">{row.label}</dt>
                  <dd
                    className={cn(
                      "font-semibold tabular-nums whitespace-nowrap shrink-0",
                      valueClass
                    )}
                  >
                    {row.href ? (
                      <Link
                        href={row.href}
                        className="hover:underline text-[var(--link)]"
                      >
                        {row.value}
                      </Link>
                    ) : (
                      row.value
                    )}
                  </dd>
                </div>
              );
            })}
          </dl>
        )}
      </div>

      {footerLabel && footerHref && (
        <div className="pt-3 border-t border-border flex items-center justify-between text-[13px]">
          <span className="text-text-muted">Live ledger summary</span>
          <Link
            href={footerHref}
            className={cn(DASH_LINK, "whitespace-nowrap shrink-0")}
          >
            {footerLabel}
          </Link>
        </div>
      )}
    </section>
  );
}

/* ───────────────────────────────────────────────────────────────────────────
   2. DAILY ACTIVITY MATRIX (Corbel heatmap powered by real period records)
   ─────────────────────────────────────────────────────────────────────────── */

interface DailyMatrixProps {
  canViewFinance: boolean;
  canViewAttendance: boolean;
  attendanceTrend: DashboardData["attendance"]["attendanceTrend"];
  collectionTrend: NonNullable<DashboardData["finance"]>["collectionTrend"];
  onDateClick?: (date: string, mode: "attendance" | "finance") => void;
  className?: string;
}

function getIntensityTone(ratio: number): string {
  if (ratio <= 0) return "bg-surface-sunken border-border text-text-muted";
  if (ratio < 0.35)
    return "bg-primary/15 border-primary/20 text-foreground dark:bg-primary/20";
  if (ratio < 0.65)
    return "bg-primary/35 border-primary/30 text-foreground dark:bg-primary/40";
  if (ratio < 0.85)
    return "bg-primary/65 border-primary/50 text-white dark:bg-primary/70 dark:text-slate-950";
  return "bg-primary border-primary text-primary-foreground";
}

export function DailyActivityMatrix({
  canViewFinance,
  canViewAttendance,
  attendanceTrend,
  collectionTrend,
  onDateClick,
  className,
}: DailyMatrixProps) {
  const canToggleMode = canViewFinance && canViewAttendance;
  const defaultMode: "attendance" | "finance" =
    canViewAttendance && attendanceTrend.length > 0
      ? "attendance"
      : canViewFinance
        ? "finance"
        : "attendance";
  const [mode, setMode] = useState<"attendance" | "finance">(defaultMode);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);

  const effectiveMode: "attendance" | "finance" = canToggleMode
    ? mode
    : canViewFinance
      ? "finance"
      : "attendance";
  const canOpenActiveDay =
    Boolean(onDateClick) &&
    ((effectiveMode === "finance" && canViewFinance) ||
      (effectiveMode === "attendance" && canViewAttendance));

  const cells = useMemo(() => {
    if (effectiveMode === "finance") {
      const slice = collectionTrend.slice(-28);
      const maxTotal = Math.max(...slice.map((d) => d.total), 1);
      return slice.map((d) => ({
        date: d.date,
        label: d.formattedDate,
        shortDay: d.formattedDate.split(" ")[0] ?? d.formattedDate,
        primaryValue: formatTaka(d.total),
        detail: `Cash ${formatTaka(d.cash)} · Digital ${formatTaka(d.online)}`,
        ratio: d.total > 0 ? d.total / maxTotal : 0,
        numericValue: d.total,
      }));
    }

    const slice = attendanceTrend.slice(-28);
    return slice.map((d) => ({
      date: d.date,
      label: d.formattedDate,
      shortDay: d.formattedDate.split(" ")[0] ?? d.formattedDate,
      primaryValue: `${d.rate}%`,
      detail: `${d.present} present · ${d.absent} absent`,
      ratio: d.rate / 100,
      numericValue: d.rate,
    }));
  }, [effectiveMode, attendanceTrend, collectionTrend]);

  const activeCell =
    cells.find((c) => c.date === selectedDate) ?? cells[cells.length - 1] ?? null;

  const peakCell = useMemo(() => {
    if (cells.length === 0) return null;
    return cells.reduce((best, cur) =>
      cur.numericValue > best.numericValue ? cur : best
    );
  }, [cells]);

  return (
    <section
      aria-label="Daily activity intensity"
      className={cn(DASH_CARD, "p-4 sm:p-6 flex flex-col justify-between gap-4", className)}
    >
      <div className="space-y-4">
        <div className="pb-3.5 border-b border-border flex flex-wrap items-center justify-between gap-2.5">
          <div>
            <h2 className={DASH_SECTION_TITLE}>Daily activity</h2>
            <p className="text-[13px] text-text-muted mt-0.5">
              {effectiveMode === "finance"
                ? "Daily fee collection intensity across recorded days"
                : "Daily attendance rate across recorded days"}
            </p>
          </div>

          {canToggleMode && (
            <div
              role="group"
              aria-label="Matrix metric"
              className="inline-flex rounded-lg border border-border bg-background p-0.5 shrink-0"
            >
              <button
                type="button"
                onClick={() => {
                  setMode("attendance");
                  setSelectedDate(null);
                }}
                aria-pressed={effectiveMode === "attendance"}
                className={cn(
                  "px-2.5 min-h-9 sm:min-h-7.5 rounded-md text-xs transition-colors cursor-pointer",
                  effectiveMode === "attendance"
                    ? "bg-card text-foreground font-semibold shadow-xs"
                    : "text-text-muted hover:text-foreground font-medium"
                )}
              >
                Attendance
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode("finance");
                  setSelectedDate(null);
                }}
                aria-pressed={effectiveMode === "finance"}
                className={cn(
                  "px-2.5 min-h-9 sm:min-h-7.5 rounded-md text-xs transition-colors cursor-pointer",
                  effectiveMode === "finance"
                    ? "bg-card text-foreground font-semibold shadow-xs"
                    : "text-text-muted hover:text-foreground font-medium"
                )}
              >
                Collections
              </button>
            </div>
          )}
        </div>

        {cells.length === 0 ? (
          <div className="py-10 text-center space-y-1">
            <p className="text-[14px] font-medium text-foreground">
              No daily records in this period
            </p>
            <p className="text-[13px] text-text-muted">
              Daily cells appear automatically as attendance or payments are recorded.
            </p>
          </div>
        ) : (
          <>
            {/* Selected Day Readout (Tap/Focus friendly on mobile & desktop) */}
            {activeCell && (
              <div className="rounded-xl border border-border bg-background px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-medium text-text-muted tabular-nums">
                    {activeCell.label}
                  </p>
                  <p className="text-[13px] text-text-secondary tabular-nums truncate">
                    {activeCell.detail}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-[16px] font-semibold text-foreground tabular-nums">
                    {activeCell.primaryValue}
                  </span>
                  {canOpenActiveDay && onDateClick && (
                    <button
                      type="button"
                      onClick={() => onDateClick(activeCell.date, effectiveMode)}
                      className="text-xs font-medium text-[var(--link)] hover:underline cursor-pointer min-h-9 px-1.5 inline-flex items-center"
                    >
                      Open day
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Real Day Density Grid (7 columns = weekly cadence) */}
            <div
              role="group"
              aria-label="Recorded days"
              className="grid grid-cols-7 gap-1.5 sm:gap-2"
            >
              {cells.map((cell) => {
                const isSelected = activeCell?.date === cell.date;
                return (
                  <button
                    key={cell.date}
                    type="button"
                    onClick={() => setSelectedDate(cell.date)}
                    onMouseEnter={() => setSelectedDate(cell.date)}
                    onFocus={() => setSelectedDate(cell.date)}
                    aria-label={`${cell.label}: ${cell.primaryValue}, ${cell.detail}`}
                    aria-pressed={isSelected}
                    className={cn(
                      "min-h-11 rounded-lg border text-xs font-medium tabular-nums flex flex-col items-center justify-center transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring",
                      getIntensityTone(cell.ratio),
                      isSelected && "ring-2 ring-ring ring-offset-1 ring-offset-card"
                    )}
                  >
                    <span>{cell.shortDay}</span>
                  </button>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* Quiet Footer Legend */}
      <div className="pt-3 border-t border-border flex flex-wrap items-center justify-between gap-2 text-xs text-text-muted">
        <span className="tabular-nums">
          {peakCell
            ? `Peak ${peakCell.label}: ${peakCell.primaryValue}`
            : `${cells.length} recorded days`}
        </span>
        <div className="inline-flex items-center gap-1.5" aria-hidden="true">
          <span>Lower</span>
          <span className="size-3 rounded-[3px] bg-surface-sunken border border-border" />
          <span className="size-3 rounded-[3px] bg-primary/20" />
          <span className="size-3 rounded-[3px] bg-primary/50" />
          <span className="size-3 rounded-[3px] bg-primary" />
          <span>Higher</span>
        </div>
      </div>
    </section>
  );
}

/* ───────────────────────────────────────────────────────────────────────────
   3. ACADEMIC SNAPSHOT CARD (Upcoming exams + GPA distribution)
   ─────────────────────────────────────────────────────────────────────────── */

interface AcademicSnapshotCardProps {
  role: UserRole;
  academic: DashboardData["academic"];
  className?: string;
}

export function AcademicSnapshotCard({
  role,
  academic,
  className,
}: AcademicSnapshotCardProps) {
  const canOpenSchedule = isNavItemVisible(role, "/administration/exam-schedule");
  const canOpenResults = isNavItemVisible(role, "/results");

  const totalGraded = useMemo(
    () => academic.gpaDistribution.reduce((sum, g) => sum + g.count, 0),
    [academic.gpaDistribution]
  );

  return (
    <section
      aria-label="Academic and examination summary"
      className={cn(
        DASH_CARD,
        "p-4 sm:p-6 flex flex-col justify-between gap-4",
        className
      )}
    >
      <div className="space-y-4">
        <div className="pb-3.5 border-b border-border flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className={DASH_SECTION_TITLE}>Academics &amp; exams</h2>
            <p className="text-[13px] text-text-muted mt-0.5 tabular-nums">
              {academic.totalExams} exams · {academic.configuredSubjectsCount} subjects
              {academic.passRate !== null && academic.passRate !== undefined
                ? ` · ${academic.passRate}% pass rate`
                : ""}
            </p>
          </div>
          {canOpenResults && (
            <Link href="/results" className={cn(DASH_LINK, "shrink-0")}>
              Results
            </Link>
          )}
        </div>

        {/* Upcoming Exams */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[13px] font-semibold text-text-secondary">
              Upcoming exam schedule
            </h3>
            {canOpenSchedule && academic.upcomingExams.length > 0 && (
              <Link
                href="/administration/exam-schedule"
                className="text-xs font-medium text-[var(--link)] hover:underline"
              >
                Full schedule
              </Link>
            )}
          </div>

          {academic.upcomingExams.length === 0 ? (
            <p className="rounded-xl border border-border bg-background px-3.5 py-3 text-[13px] text-text-muted">
              No upcoming exam papers scheduled right now.
            </p>
          ) : (
            <ul className="divide-y divide-border rounded-xl border border-border overflow-hidden">
              {academic.upcomingExams.slice(0, 4).map((exam) => (
                <li
                  key={`${exam.date}-${exam.subject}-${exam.className}`}
                  className="px-3.5 py-2.5 flex items-center justify-between gap-3 bg-card"
                >
                  <div className="min-w-0">
                    <p className="text-[13.5px] font-medium text-foreground truncate">
                      {exam.subject}
                    </p>
                    <p className="text-xs text-text-muted truncate">
                      {exam.className}
                    </p>
                  </div>
                  <div className="text-right shrink-0 tabular-nums">
                    <p className="text-[13px] font-semibold text-foreground">
                      {exam.formattedDate}
                    </p>
                    {exam.time && (
                      <p className="text-xs text-text-muted">{exam.time}</p>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* GPA Distribution Bars */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[13px] font-semibold text-text-secondary">
              Published grade distribution
            </h3>
            <span className="text-xs text-text-muted tabular-nums">
              {totalGraded.toLocaleString()} graded
            </span>
          </div>

          {totalGraded === 0 ? (
            <p className="rounded-xl border border-border bg-background px-3.5 py-3 text-[13px] text-text-muted">
              Grade breakdown appears once exam results are published.
            </p>
          ) : (
            <div className="space-y-2">
              {academic.gpaDistribution.map((row) => {
                const pct = Math.round((row.count / totalGraded) * 100);
                return (
                  <div
                    key={row.grade}
                    className="grid grid-cols-[2.75rem_1fr_4.5rem] items-center gap-2.5 text-[13px] tabular-nums"
                  >
                    <span className="font-semibold text-foreground">
                      {row.grade}
                    </span>
                    <div className="h-2 rounded-full bg-secondary overflow-hidden">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${Math.max(pct, row.count > 0 ? 4 : 0)}%`,
                          backgroundColor: row.color || "var(--chart-1)",
                        }}
                      />
                    </div>
                    <span className="text-right text-text-secondary">
                      {row.count} ({pct}%)
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <div className="pt-3 border-t border-border flex items-center justify-between text-[13px] tabular-nums">
        <span className="text-text-muted">
          {academic.totalResultsPublished.toLocaleString()} results published
          {typeof academic.aPlusCount === "number" && academic.aPlusCount > 0
            ? ` · ${academic.aPlusCount} A+`
            : ""}
        </span>
        {isNavItemVisible(role, "/exams") && (
          <Link href="/exams" className={cn(DASH_LINK, "shrink-0")}>
            Manage exams
          </Link>
        )}
      </div>
    </section>
  );
}

/* ───────────────────────────────────────────────────────────────────────────
   4. OPERATIONS DESK CARD (Today's Schedule, Pending Approvals & Notices)
   ─────────────────────────────────────────────────────────────────────────── */

interface OperationsDeskCardProps {
  role: UserRole;
  operations?: DashboardData["operations"];
  className?: string;
}

type OpsTab = "schedule" | "approvals" | "notices";

export function OperationsDeskCard({
  role,
  operations,
  className,
}: OperationsDeskCardProps) {
  const canSeeApprovals =
    role === "super_admin" || role === "admin" || role === "accountant";
  const canOpenRoutine = isNavItemVisible(role, "/administration/routine");
  const canOpenNotice = isNavItemVisible(role, "/administration/notice");
  const canOpenLeaves = isNavItemVisible(role, "/administration/leaves");
  const canOpenOverrides = isNavItemVisible(role, "/admit-cards");

  const schedule = operations?.todayClassPreview ?? [];
  const showScheduleTab =
    role === "class_teacher" ||
    role === "subject_teacher" ||
    schedule.length > 0;
  const pendingLeaves = operations?.pendingLeaves ?? [];
  const notices = operations?.publishedNotices ?? [];
  const pendingOnline = operations?.pendingOnlinePaymentCount ?? 0;
  const pendingOverrides = operations?.pendingAdmitOverrideCount ?? 0;
  const totalApprovals =
    (operations?.pendingLeaveCount ?? pendingLeaves.length) +
    pendingOnline +
    pendingOverrides;

  const defaultTab: OpsTab =
    canSeeApprovals && totalApprovals > 0
      ? "approvals"
      : showScheduleTab && schedule.length > 0
        ? "schedule"
        : notices.length > 0
          ? "notices"
          : canSeeApprovals
            ? "approvals"
            : showScheduleTab
              ? "schedule"
              : "notices";

  const [activeTab, setActiveTab] = useState<OpsTab>(defaultTab);

  const tabs: { id: OpsTab; label: string; count: number }[] = [
    ...(showScheduleTab
      ? [
          {
            id: "schedule" as const,
            label: "Today's classes",
            count: operations?.todayClassesCount ?? schedule.length,
          },
        ]
      : []),
    ...(canSeeApprovals
      ? [{ id: "approvals" as const, label: "Approvals", count: totalApprovals }]
      : []),
    { id: "notices", label: "Notices", count: notices.length },
  ];

  const resolvedTab = tabs.some((t) => t.id === activeTab)
    ? activeTab
    : tabs[0].id;

  const vercelTabs: VercelTab[] = tabs.map((tab) => ({
    id: `ops-${tab.id}`,
    label: tab.label,
    badge: tab.count > 0 ? tab.count : undefined,
  }));

  return (
    <section
      aria-label="Daily operations and notices"
      className={cn(
        DASH_CARD,
        "p-4 sm:p-6 flex flex-col justify-between gap-4",
        className
      )}
    >
      <div className="space-y-4">
        <VercelTabs
          variant="underline"
          tabs={vercelTabs}
          activeTab={`ops-${resolvedTab}`}
          onTabChange={(id) => setActiveTab(id.replace(/^ops-/, "") as OpsTab)}
          panelIdPrefix="panel"
        />

        {/* Tab 1: Today's Routine */}
        {resolvedTab === "schedule" && (
          <div
            role="tabpanel"
            id="panel-ops-schedule"
            aria-labelledby="tab-ops-schedule"
            className="space-y-2"
          >
            {schedule.length === 0 ? (
              <div className="py-8 text-center space-y-1">
                <Clock
                  className="size-5 mx-auto text-text-muted"
                  strokeWidth={1.6}
                  aria-hidden="true"
                />
                <p className="text-[14px] font-medium text-foreground">
                  No routine slots scheduled today
                </p>
                <p className="text-[13px] text-text-muted">
                  Weekly holidays or unconfigured routines show empty here.
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-border">
                {schedule.slice(0, 6).map((slot) => (
                  <li
                    key={slot.id}
                    className="py-2.5 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-[13.5px] font-medium text-foreground truncate">
                        {slot.subjectName}
                      </p>
                      <p className="text-xs text-text-muted truncate">
                        {slot.className}
                      </p>
                    </div>
                    <span className="text-xs font-medium text-text-secondary tabular-nums whitespace-nowrap shrink-0">
                      {slot.startTime} – {slot.endTime}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {/* Tab 2: Pending Approvals */}
        {resolvedTab === "approvals" && (
          <div
            role="tabpanel"
            id="panel-ops-approvals"
            aria-labelledby="tab-ops-approvals"
            className="space-y-2.5"
          >
            {totalApprovals === 0 ? (
              <div className="py-8 text-center space-y-1">
                <FileCheck2
                  className="size-5 mx-auto text-[var(--success-text)]"
                  strokeWidth={1.6}
                  aria-hidden="true"
                />
                <p className="text-[14px] font-medium text-foreground">
                  All approvals are up to date
                </p>
                <p className="text-[13px] text-text-muted">
                  No pending leave requests, online payments, or admit overrides.
                </p>
              </div>
            ) : (
              <>
                {(pendingOnline > 0 || pendingOverrides > 0) && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {pendingOnline > 0 && (
                      <Link
                        href="/finance/payments"
                        className="rounded-xl border border-border bg-background px-3.5 py-2.5 hover:border-primary/60 transition-colors flex items-center justify-between gap-2"
                      >
                        <span className="text-[13px] font-medium text-foreground">
                          Online payments
                        </span>
                        <Badge variant="warning" className="tabular-nums">
                          {pendingOnline}
                        </Badge>
                      </Link>
                    )}
                    {pendingOverrides > 0 && (
                      <Link
                        href="/admit-cards?view=overrides"
                        className="rounded-xl border border-border bg-background px-3.5 py-2.5 hover:border-primary/60 transition-colors flex items-center justify-between gap-2"
                      >
                        <span className="text-[13px] font-medium text-foreground">
                          Admit overrides
                        </span>
                        <Badge variant="warning" className="tabular-nums">
                          {pendingOverrides}
                        </Badge>
                      </Link>
                    )}
                  </div>
                )}

                {pendingLeaves.length > 0 && (
                  <ul className="divide-y divide-border rounded-xl border border-border overflow-hidden">
                    {pendingLeaves.slice(0, 4).map((leave) => (
                      <li
                        key={leave.id}
                        className="px-3.5 py-2.5 flex items-start justify-between gap-3 bg-card"
                      >
                        <div className="min-w-0">
                          <p className="text-[13.5px] font-medium text-foreground truncate">
                            {leave.teacherName}
                          </p>
                          <p className="text-xs text-text-muted truncate">
                            {leave.reason || "Leave request"}
                          </p>
                        </div>
                        <span className="text-xs text-text-secondary tabular-nums whitespace-nowrap shrink-0">
                          {leave.startDate}
                          {leave.endDate && leave.endDate !== leave.startDate
                            ? ` – ${leave.endDate}`
                            : ""}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}
          </div>
        )}

        {/* Tab 3: Published Notices */}
        {resolvedTab === "notices" && (
          <div
            role="tabpanel"
            id="panel-ops-notices"
            aria-labelledby="tab-ops-notices"
          >
            {notices.length === 0 ? (
              <div className="py-8 text-center space-y-1">
                <Megaphone
                  className="size-5 mx-auto text-text-muted"
                  strokeWidth={1.6}
                  aria-hidden="true"
                />
                <p className="text-[14px] font-medium text-foreground">
                  No published notices yet
                </p>
                <p className="text-[13px] text-text-muted">
                  Active school notices and circulars appear here.
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-border">
                {notices.slice(0, 5).map((notice) => {
                  const isUrgent =
                    notice.priority === "urgent" || notice.priority === "high";
                  const row = (
                    <div className="py-2.5 flex items-start justify-between gap-3">
                      <div className="min-w-0 space-y-0.5">
                        <p
                          lang={hasBengaliScript(notice.title) ? "bn" : undefined}
                          className={cn(
                            "text-[13.5px] font-medium text-foreground line-clamp-2",
                            hasBengaliScript(notice.title) && "font-bengali"
                          )}
                        >
                          {notice.title}
                        </p>
                        <p className="text-xs text-text-muted tabular-nums">
                          {notice.formattedDate}
                        </p>
                      </div>
                      {isUrgent && (
                        <Badge variant="destructive" className="shrink-0">
                          Urgent
                        </Badge>
                      )}
                    </div>
                  );
                  return (
                    <li key={notice.id}>
                      {canOpenNotice ? (
                        <Link
                          href="/administration/notice"
                          className="block hover:bg-surface-hover -mx-2 px-2 rounded-lg transition-colors"
                        >
                          {row}
                        </Link>
                      ) : (
                        row
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}
      </div>

      {/* Contextual Footer Link */}
      <div className="pt-3 border-t border-border flex items-center justify-between text-[13px]">
        <span className="text-text-muted inline-flex items-center gap-1.5">
          <CalendarClock className="size-3.5" aria-hidden="true" />
          <span>
            {resolvedTab === "schedule"
              ? `${operations?.todayClassesCount ?? schedule.length} scheduled today`
              : resolvedTab === "approvals"
                ? `${totalApprovals} pending review`
                : `${notices.length} active ${notices.length === 1 ? "notice" : "notices"}`}
          </span>
        </span>
        {resolvedTab === "schedule" && canOpenRoutine && (
          <Link href="/administration/routine" className={DASH_LINK}>
            Class routine
          </Link>
        )}
        {resolvedTab === "approvals" &&
          (canOpenLeaves ? (
            <Link href="/administration/leaves" className={DASH_LINK}>
              Review leaves
            </Link>
          ) : canOpenOverrides ? (
            <Link href="/admit-cards?view=overrides" className={DASH_LINK}>
              Review overrides
            </Link>
          ) : null)}
        {resolvedTab === "notices" && canOpenNotice && (
          <Link href="/administration/notice" className={DASH_LINK}>
            Notice board
          </Link>
        )}
      </div>
    </section>
  );
}

/* ───────────────────────────────────────────────────────────────────────────
   5. RECEIPTS & ACTIVITY CARD (Corbel open orders + live audit feed)
   ─────────────────────────────────────────────────────────────────────────── */

interface ReceiptsAndActivityCardProps {
  canViewFinance: boolean;
  transactions: TransactionItem[];
  activity: ActivityItem[];
  viewAllActivityHref: string | null;
  className?: string;
}

function getActivityTypeLabel(item: ActivityItem): string {
  switch (item.type) {
    case "payment":
      return "Payment";
    case "attendance":
      return "Attendance";
    case "exam":
      return "Exam";
    case "admission":
      return "Admission";
    case "approval":
      return "Approval";
    default:
      return "Notice";
  }
}

export function ReceiptsAndActivityCard({
  canViewFinance,
  transactions,
  activity,
  viewAllActivityHref,
  className,
}: ReceiptsAndActivityCardProps) {
  const [tab, setTab] = useState<"receipts" | "activity">(
    canViewFinance && transactions.length > 0 ? "receipts" : "activity"
  );
  const activeTab = canViewFinance ? tab : "activity";

  const feedTabs: VercelTab[] = [
    { id: "feed-receipts", label: "Recent receipts" },
    { id: "feed-activity", label: "Activity" },
  ];

  return (
    <section
      aria-label={canViewFinance ? "Recent receipts and activity" : "Recent activity"}
      className={cn(
        DASH_CARD,
        "overflow-hidden flex flex-col justify-between",
        className
      )}
    >
      <div>
        <div
          className={cn(
            "px-4 sm:px-6 border-b border-border flex items-center justify-between gap-3",
            canViewFinance ? "pt-2" : "py-4"
          )}
        >
          {canViewFinance ? (
            <VercelTabs
              variant="underline"
              tabs={feedTabs}
              activeTab={`feed-${activeTab}`}
              onTabChange={(id) =>
                setTab(id === "feed-receipts" ? "receipts" : "activity")
              }
              panelIdPrefix="panel"
              className="flex-1 min-w-0 -mb-px"
            />
          ) : (
            <h2 className={DASH_SECTION_TITLE}>Recent activity</h2>
          )}

          {activeTab === "receipts" ? (
            <Link
              href="/finance/payments"
              className={cn(DASH_LINK, "whitespace-nowrap shrink-0")}
            >
              All receipts
            </Link>
          ) : (
            viewAllActivityHref && (
              <Link
                href={viewAllActivityHref}
                className={cn(DASH_LINK, "whitespace-nowrap shrink-0")}
              >
                View all
              </Link>
            )
          )}
        </div>

        <div
          role={canViewFinance ? "tabpanel" : undefined}
          id={canViewFinance ? `panel-feed-${activeTab}` : undefined}
          aria-labelledby={canViewFinance ? `tab-feed-${activeTab}` : undefined}
        >
          {activeTab === "receipts" ? (
            transactions.length === 0 ? (
              <div className="py-12 px-5 text-center space-y-1">
                <p className="text-[14px] font-medium text-foreground">
                  No tuition receipts recorded yet
                </p>
                <p className="text-[13px] text-text-muted">
                  Completed cash and digital payments appear here live.
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-border">
                {transactions.slice(0, 7).map((tx) => (
                  <li
                    key={tx.id}
                    className="px-4 sm:px-6 py-3 hover:bg-surface-hover transition-colors flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="text-[13.5px] font-medium text-foreground truncate">
                          {tx.studentName}
                        </p>
                        {tx.roll && (
                          <span className="text-xs text-text-muted tabular-nums shrink-0">
                            #{tx.roll}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-text-muted truncate mt-0.5 tabular-nums">
                        {tx.className} · {tx.feeType} · {tx.receiptNumber}
                      </p>
                    </div>
                    <div className="text-right shrink-0 space-y-0.5">
                      <p className="text-[13.5px] font-semibold text-foreground tabular-nums whitespace-nowrap">
                        {formatTaka(tx.amount)}
                      </p>
                      <p className="text-xs text-text-muted tabular-nums whitespace-nowrap">
                        {tx.method === "ONLINE" ? "Digital" : "Cash"} ·{" "}
                        {tx.formattedDate}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )
          ) : activity.length === 0 ? (
            <div className="py-12 px-5 text-center space-y-1">
              <p className="text-[14px] font-medium text-foreground">
                No recent activity yet
              </p>
              <p className="text-[13px] text-text-muted">
                New attendance logs, payments, admissions, and notices show here.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-border">
              {activity.slice(0, 7).map((item) => {
                const badgeVariant =
                  item.badgeVariant === "success"
                    ? "success"
                    : item.badgeVariant === "destructive"
                      ? "destructive"
                      : item.badgeVariant === "warning"
                        ? "warning"
                        : "neutral";

                const content = (
                  <div className="px-4 sm:px-6 py-3 flex items-center justify-between gap-3 hover:bg-surface-hover transition-colors">
                    <div className="min-w-0">
                      <p className="text-[13.5px] font-medium text-foreground truncate">
                        {item.title}
                      </p>
                      <p className="text-xs text-text-muted truncate mt-0.5">
                        {item.description}
                      </p>
                    </div>
                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <Badge variant={badgeVariant} className="text-xs px-2">
                        {getActivityTypeLabel(item)}
                      </Badge>
                      <span className="text-xs text-text-muted tabular-nums whitespace-nowrap">
                        {item.formattedTime}
                      </span>
                    </div>
                  </div>
                );

                return (
                  <li key={item.id}>
                    {item.href ? (
                      <Link href={item.href} className="block">
                        {content}
                      </Link>
                    ) : (
                      content
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>

      <div className="px-4 sm:px-6 py-3.5 border-t border-border flex items-center justify-between gap-2 text-[13px] text-text-muted">
        <span className="tabular-nums">
          {activeTab === "receipts"
            ? `Showing ${Math.min(transactions.length, 7)} latest ${Math.min(transactions.length, 7) === 1 ? "receipt" : "receipts"}`
            : `Showing ${Math.min(activity.length, 7)} latest ${Math.min(activity.length, 7) === 1 ? "event" : "events"}`}
        </span>
        {activeTab === "receipts" ? (
          <Link
            href="/finance/tuition/collect"
            className="inline-flex items-center gap-0.5 text-[13px] font-medium text-[var(--link)] hover:underline"
          >
            <span>Collect fee</span>
            <ChevronRight className="size-3.5" aria-hidden="true" />
          </Link>
        ) : (
          viewAllActivityHref && (
            <Link
              href={viewAllActivityHref}
              className="inline-flex items-center gap-0.5 text-[13px] font-medium text-[var(--link)] hover:underline"
            >
              <span>Open log</span>
              <ChevronRight className="size-3.5" aria-hidden="true" />
            </Link>
          )
        )}
      </div>
    </section>
  );
}
