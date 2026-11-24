"use client";

import { useMemo, useState } from "react";
import { Calendar, CheckCircle2, Clock, XCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { HeatCalendar, type HeatCalendarDatum } from "@/components/ui/heat-calendar";
import type {
  PortalAttendanceRecord,
  PortalMonthlyAttendance,
} from "@/lib/portal/types";

interface PortalAttendanceTabProps {
  summary: {
    totalDays: number;
    presentDays: number;
    lateDays: number;
    absentDays: number;
    attendanceRate: number;
  };
  monthly: PortalMonthlyAttendance[];
  records: PortalAttendanceRecord[];
}

/**
 * Attendance verification tab featuring a 4-cell metric grid, 16-week
 * 2D HeatCalendar intensity map, and filterable daily verification log.
 */
export function PortalAttendanceTab({
  summary,
  monthly,
  records,
}: PortalAttendanceTabProps) {
  const [filter, setFilter] = useState<"all" | "present" | "late" | "absent">(
    "all"
  );

  const heatmapData: HeatCalendarDatum[] = useMemo(() => {
    return records.map((rec) => {
      const s = (rec.status || "").toLowerCase().trim();
      const iso = (rec.att_date || "").slice(0, 10);
      const formattedDate = iso
        ? new Date(iso).toLocaleDateString("en-US", {
            month: "short",
            day: "numeric",
            year: "numeric",
          })
        : rec.att_date;

      if (s === "p" || s === "present") {
        return {
          date: iso,
          value: 100,
          status: "present",
          label: `Present · ${formattedDate}`,
        };
      }
      if (s === "l" || s === "late") {
        return {
          date: iso,
          value: 60,
          status: "late",
          label: `Late · ${formattedDate}`,
        };
      }
      return {
        date: iso,
        value: 10,
        status: "absent",
        label: `Absent · ${formattedDate}`,
      };
    });
  }, [records]);

  const filteredRecords = useMemo(() => {
    if (filter === "all") return records;
    return records.filter((rec) => {
      const s = (rec.status || "").toLowerCase().trim();
      if (filter === "present") return s === "p" || s === "present";
      if (filter === "late") return s === "l" || s === "late";
      if (filter === "absent") return s === "a" || s === "absent";
      return true;
    });
  }, [records, filter]);

  return (
    <div className="space-y-5">
      {/* 4-cell Summary Grid with crisp mobile 2x2 / desktop 4-column hairline borders */}
      <div className="grid grid-cols-2 sm:grid-cols-4 bg-card border border-border rounded-xl shadow-[var(--shadow-card)] overflow-hidden">
        <div className="p-4 border-r border-b sm:border-b-0 border-border">
          <span className="text-[11px] font-mono font-medium text-text-muted uppercase">
            Working Days
          </span>
          <p className="kpi-value text-xl font-mono text-foreground mt-1">
            {summary.totalDays}
          </p>
        </div>
        <div className="p-4 border-b sm:border-b-0 sm:border-r border-border">
          <span className="text-[11px] font-mono font-medium text-text-muted uppercase">
            Present Days
          </span>
          <p className="kpi-value text-xl font-mono text-[var(--success-text)] mt-1">
            {summary.presentDays}
          </p>
        </div>
        <div className="p-4 border-r border-border">
          <span className="text-[11px] font-mono font-medium text-text-muted uppercase">
            Late Arrivals
          </span>
          <p className="kpi-value text-xl font-mono text-[var(--warning-text)] mt-1">
            {summary.lateDays}
          </p>
        </div>
        <div className="p-4">
          <span className="text-[11px] font-mono font-medium text-text-muted uppercase">
            Absent Days
          </span>
          <p className="kpi-value text-xl font-mono text-[var(--danger-text)] mt-1">
            {summary.absentDays}
          </p>
        </div>
      </div>

      {/* 16-Week 2D Attendance Heatmap */}
      <HeatCalendar
        data={heatmapData}
        weeks={16}
        mode="status"
        title="Attendance Activity (Last 16 Weeks)"
        subtitle={
          monthly.length > 0
            ? `${monthly[0].monthName} ${monthly[0].year}: ${monthly[0].rate}% presence`
            : "Hover over any school day tile to inspect recorded attendance status."
        }
      />

      {/* Filterable Daily Verification Log */}
      <section className="bg-card border border-border rounded-xl shadow-[var(--shadow-card)] overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-border bg-surface-sunken/35 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm sm:text-base font-semibold text-foreground">
              Daily Attendance Verification Log
            </h3>
            <p className="text-xs text-text-secondary mt-0.5">
              Official presence records submitted by the class teacher.
            </p>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {(["all", "present", "late", "absent"] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFilter(f)}
                className={`h-10 px-3.5 rounded-lg text-xs font-medium capitalize transition-colors cursor-pointer shrink-0 ${
                  filter === f
                    ? "bg-primary text-primary-foreground"
                    : "bg-card text-text-secondary hover:bg-surface-hover border border-border-strong/70"
                }`}
              >
                {f}
              </button>
            ))}
          </div>
        </div>

        {filteredRecords.length === 0 ? (
          <div className="p-5">
            <EmptyState
              compact
              icons={[Calendar]}
              title="No attendance entries found"
              description="No recorded entries match the selected attendance status filter."
            />
          </div>
        ) : (
          <div className="divide-y divide-border">
            {filteredRecords.map((rec) => {
              const s = (rec.status || "").toLowerCase().trim();
              const isPres = s === "p" || s === "present";
              const isLat = s === "l" || s === "late";
              return (
                <div
                  key={rec.id}
                  className="p-3.5 sm:px-5 flex items-center justify-between text-xs"
                >
                  <div>
                    <span className="font-semibold text-[13.5px] text-foreground block">
                      {new Date(rec.att_date).toLocaleDateString("en-US", {
                        weekday: "short",
                        month: "short",
                        day: "numeric",
                        year: "numeric",
                      })}
                    </span>
                    <span className="text-[11.5px] text-text-muted capitalize">
                      {rec.source || "Daily Roster"}
                    </span>
                  </div>
                  <div>
                    {isPres ? (
                      <Badge
                        variant="success"
                        className="text-[10.5px] font-mono uppercase gap-1"
                      >
                        <CheckCircle2 className="size-3" /> Present
                      </Badge>
                    ) : isLat ? (
                      <Badge
                        variant="warning"
                        className="text-[10.5px] font-mono uppercase gap-1"
                      >
                        <Clock className="size-3" /> Late
                      </Badge>
                    ) : (
                      <Badge
                        variant="destructive"
                        className="text-[10.5px] font-mono uppercase gap-1"
                      >
                        <XCircle className="size-3" /> Absent
                      </Badge>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
