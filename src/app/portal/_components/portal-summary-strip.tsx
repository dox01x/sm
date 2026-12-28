"use client";

import { AlertCircle, Bell, CheckCircle2, UserCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SURFACE_CARD } from "@/components/ui/surface";
import { cn, hasBengaliScript } from "@/lib/utils";
import { formatDhakaDate } from "@/lib/date-utils";
import { formatTaka } from "@/lib/finance-utils";
import type { PortalTabId, StudentPortalData } from "@/lib/portal/types";

interface PortalSummaryStripProps {
  data: StudentPortalData;
  todayPeriodsCount: number;
  activeTab: PortalTabId;
  onSelectTab: (tab: PortalTabId) => void;
  onOpenProfile: () => void;
}

/**
 * Guardian-friendly priority-first summary:
 * 1. Actionable "Needs Your Attention" band when tuition dues or urgent notices exist.
 * 2. Comfortable student identity card (15-16px readable copy, 48px touch targets).
 * 3. Clean 4-metric overview strip with 13px sentence-case labels and icon+label statuses.
 */
export function PortalSummaryStrip({
  data,
  todayPeriodsCount,
  activeTab,
  onSelectTab,
  onOpenProfile,
}: PortalSummaryStripProps) {
  const { student, results, attendance, finance, performance, notices } = data;
  const dues = finance.dues;

  const urgentNotice = notices.find(
    (n) => n.priority === "urgent" || n.priority === "high"
  );
  const latestNotice = urgentNotice ?? notices[0] ?? null;
  const latestIsHigh =
    latestNotice !== null &&
    (latestNotice.priority === "urgent" || latestNotice.priority === "high");

  const hasOverallGpa = performance.overallGpa !== null && performance.overallGpa !== undefined;
  const hasLatestGpa =
    results.length > 0 && results[0].gpa !== null && results[0].gpa !== undefined;
  const gpaDisplay = hasOverallGpa
    ? `${Number(performance.overallGpa).toFixed(2)} GPA`
    : hasLatestGpa
      ? `${Number(results[0].gpa).toFixed(2)} GPA`
      : "Pending";

  const metrics: {
    id: PortalTabId;
    label: string;
    value: string;
    valueClass: string;
    hint: string;
    statusType?: "danger" | "success";
    cellBorderClass: string;
  }[] = [
    {
      id: "dues",
      label: "Fees due",
      value: formatTaka(dues.totalOutstanding),
      valueClass:
        dues.totalOutstanding > 0
          ? "text-[var(--danger-text)]"
          : "text-[var(--success-text)]",
      hint: dues.totalOutstanding > 0 ? "Due now" : "All paid",
      statusType: dues.totalOutstanding > 0 ? "danger" : "success",
      cellBorderClass: "border-r border-b lg:border-b-0 border-border",
    },
    {
      id: "results",
      label: "GPA",
      value: gpaDisplay,
      valueClass: "text-primary",
      hint: "Out of 5.00",
      cellBorderClass: "border-b lg:border-b-0 lg:border-r border-border",
    },
    {
      id: "attendance",
      label: "Attendance",
      value: `${attendance.summary.attendanceRate}%`,
      valueClass: "text-foreground",
      hint: `${attendance.summary.presentDays} present`,
      cellBorderClass: "border-r border-border",
    },
    {
      id: "class_routine",
      label: "Today's classes",
      value: `${todayPeriodsCount} ${todayPeriodsCount === 1 ? "Period" : "Periods"}`,
      valueClass: "text-foreground",
      hint: "See routine",
      cellBorderClass: "",
    },
  ];

  return (
    <div className="space-y-4">
      {/* Priority-First Action & Recent Notice Band for Guardians (hide duplicate dues alert on dues tab) */}
      {((dues.totalOutstanding > 0 && activeTab !== "dues") || latestNotice) && (
        <section
          aria-label="Today's priority actions and recent notice"
          className={cn(SURFACE_CARD, "divide-y divide-border overflow-hidden")}
        >
          {dues.totalOutstanding > 0 && activeTab !== "dues" && (
            <div className="p-4 sm:px-6 sm:py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3.5 min-w-0">
                <div className="size-10 rounded-lg bg-[var(--danger-bg)] border border-[var(--danger-border)] text-[var(--danger-text)] flex items-center justify-center shrink-0 mt-0.5">
                  <AlertCircle className="size-5" aria-hidden="true" />
                </div>
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="text-[16px] font-semibold text-foreground leading-snug">
                      Tuition payment pending: {formatTaka(dues.totalOutstanding)}
                    </p>
                    <Badge variant="destructive" withIcon>
                      Action needed
                    </Badge>
                  </div>
                  <p className="text-[15px] text-text-secondary leading-relaxed">
                    Check dues and receipts in the Fees tab.
                  </p>
                </div>
              </div>
              <Button
                type="button"
                size="lg"
                onClick={() => onSelectTab("dues")}
                className="w-full sm:w-auto shrink-0"
              >
                <span>Review dues</span>
              </Button>
            </div>
          )}

          {latestNotice && (
            <div className="p-4 sm:px-6 sm:py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3.5 min-w-0">
                <div
                  className={cn(
                    "size-10 rounded-lg flex items-center justify-center shrink-0 mt-0.5 border",
                    latestIsHigh
                      ? "bg-[var(--danger-bg)] border-[var(--danger-border)] text-[var(--danger-text)]"
                      : "bg-[var(--primary-tint)] border-primary/20 text-[var(--link)]"
                  )}
                >
                  <Bell className="size-5" aria-hidden="true" />
                </div>
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    {latestIsHigh ? (
                      <Badge variant="destructive" withIcon>
                        {latestNotice.priority === "urgent" ? "Urgent" : "Important"}
                      </Badge>
                    ) : (
                      <Badge variant="default">Latest notice</Badge>
                    )}
                    <span className="text-[13px] font-medium text-text-muted tabular-nums">
                      {formatDhakaDate(latestNotice.created_at)}
                    </span>
                  </div>
                  <p
                    lang={hasBengaliScript(latestNotice.title) ? "bn" : undefined}
                    className={cn(
                      "text-[16px] font-semibold text-foreground leading-snug",
                      hasBengaliScript(latestNotice.title) && "font-bengali"
                    )}
                  >
                    {latestNotice.title}
                  </p>
                  {latestNotice.content && (
                    <p
                      lang={hasBengaliScript(latestNotice.content) ? "bn" : undefined}
                      className={cn(
                        "text-[15px] text-text-secondary leading-relaxed line-clamp-1",
                        hasBengaliScript(latestNotice.content) && "font-bengali"
                      )}
                    >
                      {latestNotice.content}
                    </p>
                  )}
                </div>
              </div>
              {activeTab !== "notices" && (
                <Button
                  type="button"
                  size="lg"
                  variant="outline"
                  onClick={() => onSelectTab("notices")}
                  className="w-full sm:w-auto shrink-0"
                >
                  <span>
                    {notices.length > 1
                      ? `All notices (${notices.length})`
                      : "Read notice"}
                  </span>
                </Button>
              )}
            </div>
          )}
        </section>
      )}

      <section
        aria-label="Student Identity and Quick Summary"
        className={cn(SURFACE_CARD, "overflow-hidden")}
      >
        <div className="p-5 sm:p-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start sm:items-center gap-4 min-w-0">
              <div className="size-14 rounded-2xl bg-[var(--accent)] border border-primary/20 text-[var(--accent-foreground)] font-semibold text-xl sm:text-2xl flex items-center justify-center shrink-0">
                {(() => {
                  const cleaned = (student.name || "").replace(/^\[[^\]]*\]\s*/, "").trim();
                  const letter = cleaned.match(/[A-Za-z0-9]/)?.[0] || student.name?.match(/[A-Za-z0-9]/)?.[0];
                  return (letter || "S").toUpperCase();
                })()}
              </div>
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-2.5 flex-wrap">
                  <h1 className="gw-display text-[28px] sm:text-[32px] text-foreground leading-[1.12]">
                    {student.name}
                  </h1>
                  <Badge variant="default" className="font-mono">
                    Roll {student.roll}
                  </Badge>
                  {student.residence_type && (
                    <Badge variant="neutral" className="capitalize">
                      {student.residence_type.replace("_", " ")}
                    </Badge>
                  )}
                </div>
                <p className="text-[15px] text-text-secondary">
                  Class{" "}
                  <strong className="font-medium text-foreground">
                    {student.classes?.name || "—"}
                  </strong>
                  {" · "}Section{" "}
                  <strong className="font-medium text-foreground">
                    {student.sections?.name || "General"}
                  </strong>
                  {" · "}ID{" "}
                  <span className="font-mono text-foreground">
                    {student.student_id || student.roll}
                  </span>
                </p>
              </div>
            </div>

            <div className="shrink-0">
              <Button
                onClick={onOpenProfile}
                variant="outline"
                size="lg"
                className="w-full sm:w-auto gap-2"
              >
                <UserCheck className="size-4 text-primary" strokeWidth={1.75} />
                <span>View Student Details</span>
              </Button>
            </div>
          </div>
        </div>

        {/* Equal 4-column quick-jump KPI strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 border-t border-border bg-surface-sunken/35">
          {metrics.map((m) => {
            const isActive = activeTab === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => onSelectTab(m.id)}
                className={cn(
                  "text-left p-5 sm:p-6 transition-colors cursor-pointer relative min-h-[104px]",
                  "hover:bg-[var(--primary-pale)] dark:hover:bg-[var(--accent)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
                  isActive && "bg-card",
                  m.cellBorderClass
                )}
              >
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="hidden lg:block absolute inset-x-0 top-0 h-[2px] bg-primary"
                  />
                )}
                <span className="text-[13px] font-semibold text-text-muted block">
                  {m.label}
                </span>
                <span
                  className={cn(
                    "kpi-value text-[20px] sm:text-[24px] block mt-1.5 leading-tight",
                    m.valueClass
                  )}
                >
                  {m.value}
                </span>
                <span className="text-[13px] text-text-muted inline-flex items-center gap-1.5 mt-1.5">
                  {m.statusType === "danger" && (
                    <AlertCircle className="size-3.5 text-[var(--danger-text)] shrink-0" aria-hidden="true" />
                  )}
                  {m.statusType === "success" && (
                    <CheckCircle2 className="size-3.5 text-[var(--success-text)] shrink-0" aria-hidden="true" />
                  )}
                  <span>{m.hint}</span>
                </span>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
