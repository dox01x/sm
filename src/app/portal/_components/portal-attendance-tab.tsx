"use client";

import { useMemo, useState } from "react";
import { Calendar, CheckCircle2, Clock, XCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  AttendanceCalendar,
  type AcademicCalendarEventItem,
} from "@/components/attendance/attendance-calendar";
import { formatDhakaDate } from "@/lib/date-utils";
import type {
  PortalAttendanceRecord,
  PortalCalendarEvent,
  PortalExamScheduleItem,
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
  calendarEvents?: PortalCalendarEvent[];
  examSchedules?: PortalExamScheduleItem[];
}

/**
 * Attendance verification tab featuring a 4-cell metric grid, monthly
 * AttendanceCalendar with academic events & scheduled exams, and a filterable daily log.
 */
export function PortalAttendanceTab({
  summary,
  records,
  calendarEvents = [],
  examSchedules = [],
}: PortalAttendanceTabProps) {
  const [filter, setFilter] = useState<"all" | "present" | "late" | "absent">(
    "all"
  );

  const mergedCalendarEvents: AcademicCalendarEventItem[] = useMemo(() => {
    const base: AcademicCalendarEventItem[] = calendarEvents.filter((ev) =>
      Boolean(ev?.start_date)
    );
    const seen = new Set(
      base.map(
        (ev) => `${ev.start_date.slice(0, 10)}:${ev.title.trim().toLowerCase()}`
      )
    );
    const examItems: AcademicCalendarEventItem[] = [];
    for (const sched of examSchedules) {
      const date = (sched.exam_date || "").slice(0, 10);
      if (!date) continue;
      const title =
        [sched.subjects?.name, sched.exams?.name].filter(Boolean).join(" · ") ||
        "Scheduled examination";
      const key = `${date}:${title.trim().toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      examItems.push({
        id: `portal-exam-${sched.id}`,
        title,
        category: "Exam",
        start_date: date,
        end_date: date,
        is_all_day: !sched.start_time,
        start_time: sched.start_time || null,
        end_time: sched.end_time || null,
        color: "var(--primary)",
        description: sched.rooms?.name
          ? `Room: ${sched.rooms.name}`
          : sched.exams?.name || null,
      });
    }
    return [...base, ...examItems];
  }, [calendarEvents, examSchedules]);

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
      <div className="grid grid-cols-2 sm:grid-cols-4 bg-card border border-border rounded-2xl shadow-[var(--shadow-card)] overflow-hidden">
        <div className="p-4 border-r border-b sm:border-b-0 border-border">
          <span className="text-[13px] font-medium text-text-muted">
            School days
          </span>
          <p className="kpi-value text-xl tabular-nums text-foreground mt-1">
            {summary.totalDays}
          </p>
        </div>
        <div className="p-4 border-b sm:border-b-0 sm:border-r border-border">
          <span className="text-[13px] font-medium text-text-muted">
            Present
          </span>
          <p className="kpi-value text-xl tabular-nums text-[var(--success-text)] mt-1">
            {summary.presentDays}
          </p>
        </div>
        <div className="p-4 border-r border-border">
          <span className="text-[13px] font-medium text-text-muted">
            Late
          </span>
          <p className="kpi-value text-xl tabular-nums text-[var(--warning-text)] mt-1">
            {summary.lateDays}
          </p>
        </div>
        <div className="p-4">
          <span className="text-[13px] font-medium text-text-muted">
            Absent
          </span>
          <p className="kpi-value text-xl tabular-nums text-[var(--danger-text)] mt-1">
            {summary.absentDays}
          </p>
        </div>
      </div>

      {/* Monthly Attendance & Academic Calendar */}
      <div className="bg-card border border-border rounded-2xl shadow-[var(--shadow-card)] p-4 sm:p-6">
        <AttendanceCalendar
          records={records}
          events={mergedCalendarEvents}
          title="Attendance & academic calendar"
        />
      </div>

      {/* Filterable Daily Log */}
      <section className="bg-card border border-border rounded-2xl shadow-[var(--shadow-card)] overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-border bg-surface-sunken/35 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-[17px] font-semibold tracking-[-0.015em] text-foreground">
              Daily attendance
            </h2>
          </div>

          <Select
            value={filter}
            onValueChange={(v) =>
              setFilter(v as "all" | "present" | "late" | "absent")
            }
          >
            <SelectTrigger
              aria-label="Filter daily attendance"
              className="w-full sm:w-[164px] h-11 sm:h-10"
            >
              <SelectValue placeholder="All records" />
            </SelectTrigger>
            <SelectContent align="end">
              <SelectItem value="all">All records</SelectItem>
              <SelectItem value="present">Present</SelectItem>
              <SelectItem value="late">Late</SelectItem>
              <SelectItem value="absent">Absent</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {filteredRecords.length === 0 ? (
          <div className="p-5">
            <EmptyState
              compact
              icons={[Calendar]}
              title="No records"
              description="Nothing matches this filter."
            />
          </div>
        ) : (
          <div className="divide-y divide-border">
            {filteredRecords.map((rec) => {
              const s = (rec.status || "").toLowerCase().trim();
              const isPres = s === "p" || s === "present";
              const isLat = s === "l" || s === "late";
              const isLeave = s === "lv" || s === "leave";
              return (
                <div
                  key={rec.id}
                  className="p-3.5 sm:px-5 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <span className="font-semibold text-[13.5px] text-foreground block">
                      {formatDhakaDate(rec.att_date, {
                        weekday: "short",
                        day: "2-digit",
                        month: "short",
                        year: "numeric",
                      })}
                    </span>
                    <span className="text-[13px] text-text-muted capitalize">
                      {rec.source || "Daily roster"}
                    </span>
                  </div>
                  <div className="shrink-0">
                    {isPres ? (
                      <Badge
                        variant="success"
                        className="text-[13px] font-mono gap-1"
                      >
                        <CheckCircle2 className="size-3" /> Present
                      </Badge>
                    ) : isLat ? (
                      <Badge
                        variant="warning"
                        className="text-[13px] font-mono gap-1"
                      >
                        <Clock className="size-3" /> Late
                      </Badge>
                    ) : isLeave ? (
                      <Badge variant="info" className="text-[13px] font-mono gap-1">
                        Leave
                      </Badge>
                    ) : (
                      <Badge
                        variant="destructive"
                        className="text-[13px] font-mono gap-1"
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
