"use client";

import { UserCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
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
 * Student identity card + clickable 4-metric KPI strip with fixed mobile 2x2
 * and desktop 4-column hairline grid borders.
 */
export function PortalSummaryStrip({
  data,
  todayPeriodsCount,
  activeTab,
  onSelectTab,
  onOpenProfile,
}: PortalSummaryStripProps) {
  const { student, results, attendance, finance, performance } = data;
  const dues = finance.dues;

  const gpaDisplay = performance.overallGpa
    ? `${performance.overallGpa.toFixed(2)} GPA`
    : results.length > 0 && results[0].gpa
      ? `${Number(results[0].gpa).toFixed(2)} GPA`
      : "Pending";

  const metrics: {
    id: PortalTabId;
    label: string;
    value: string;
    valueClass: string;
    hint: string;
    cellBorderClass: string;
  }[] = [
    {
      id: "dues",
      label: "Outstanding Dues",
      value: formatTaka(dues.totalOutstanding),
      valueClass:
        dues.totalOutstanding > 0
          ? "text-[var(--danger-text)]"
          : "text-[var(--success-text)]",
      hint: dues.totalOutstanding > 0 ? "Action needed" : "Account cleared",
      cellBorderClass: "border-r border-b lg:border-b-0 border-border",
    },
    {
      id: "results",
      label: "Academic GPA",
      value: gpaDisplay,
      valueClass: "text-primary",
      hint: "On 5.00 scale",
      cellBorderClass: "border-b lg:border-b-0 lg:border-r border-border",
    },
    {
      id: "attendance",
      label: "Attendance Rate",
      value: `${attendance.summary.attendanceRate}%`,
      valueClass: "text-foreground",
      hint: `${attendance.summary.presentDays} present days`,
      cellBorderClass: "border-r border-border",
    },
    {
      id: "class_routine",
      label: "Today's Classes",
      value: `${todayPeriodsCount} Periods`,
      valueClass: "text-foreground",
      hint: "View daily schedule",
      cellBorderClass: "",
    },
  ];

  return (
    <section
      aria-label="Student Identity and Quick Summary"
      className="bg-card border border-border rounded-xl shadow-[var(--shadow-card)] overflow-hidden"
    >
      <div className="p-4 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start sm:items-center gap-3.5 min-w-0">
            <div className="size-13 sm:size-14 rounded-xl bg-[var(--primary-tint)] border border-primary/20 text-primary font-semibold text-xl sm:text-2xl flex items-center justify-center shrink-0">
              {student.name ? student.name.charAt(0).toUpperCase() : "S"}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-[clamp(1.25rem,2vw,1.5rem)] font-semibold text-foreground tracking-[-0.02em] leading-tight">
                  {student.name}
                </h2>
                <Badge variant="default" className="font-mono text-[11px]">
                  Roll {student.roll}
                </Badge>
                {student.residence_type && (
                  <Badge variant="neutral" className="capitalize text-[11px]">
                    {student.residence_type.replace("_", " ")}
                  </Badge>
                )}
              </div>
              <p className="text-[13.5px] text-text-secondary mt-1">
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
              size="default"
              className="h-10.5 w-full sm:w-auto text-[13px] font-medium gap-2"
            >
              <UserCheck className="size-4 text-primary" strokeWidth={1.75} />
              Student Details
            </Button>
          </div>
        </div>
      </div>

      {/* Equal 4-column quick-jump KPI strip without overlapping mobile dividers */}
      <div className="grid grid-cols-2 lg:grid-cols-4 border-t border-border bg-surface-sunken/35">
        {metrics.map((m) => {
          const isActive = activeTab === m.id;
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => onSelectTab(m.id)}
              className={cn(
                "text-left p-4 sm:px-5 transition-colors cursor-pointer relative",
                "hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-ring",
                isActive && "bg-card/85",
                m.cellBorderClass
              )}
            >
              {isActive && (
                <span
                  aria-hidden="true"
                  className="hidden lg:block absolute inset-x-0 top-0 h-[2px] bg-primary"
                />
              )}
              <span className="text-[11px] font-medium text-text-muted uppercase tracking-[0.05em] block">
                {m.label}
              </span>
              <span
                className={cn(
                  "kpi-value text-lg sm:text-[22px] block mt-1.5 leading-tight",
                  m.valueClass
                )}
              >
                {m.value}
              </span>
              <span className="text-[11.5px] text-text-muted block mt-1">
                {m.hint}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
