"use client";

import * as React from "react";
import Link from "next/link";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatDhakaDate, getDhakaDateString } from "@/lib/date-utils";
import { cn } from "@/lib/utils";

export type AttendanceDayStatus = "present" | "late" | "absent" | "leave";

export interface AttendanceCalendarRecord {
  id?: string;
  att_date: string;
  status: string;
  source?: string | null;
}

export type AcademicEventCategory =
  | "Holiday"
  | "Exam"
  | "Event"
  | "Program"
  | "Meeting"
  | "Result"
  | "Other";

export interface AcademicCalendarEventItem {
  id: string;
  title: string;
  category: AcademicEventCategory | string;
  start_date: string;
  end_date?: string | null;
  is_all_day?: boolean | null;
  start_time?: string | null;
  end_time?: string | null;
  color?: string | null;
  description?: string | null;
}

export interface AttendanceCalendarProps {
  records: AttendanceCalendarRecord[];
  events?: AcademicCalendarEventItem[];
  title?: string;
  subtitle?: string;
  compact?: boolean;
  calendarHref?: string;
  className?: string;
}

export const CALENDAR_MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

const CALENDAR_MONTH_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

const CATEGORY_COLOR_MAP: Record<string, string> = {
  Holiday: "#dc2626",
  Exam: "#3B49DF",
  Event: "#157A4A",
  Program: "#B45309",
  Meeting: "#2563EB",
  Result: "#4f46e5",
  Other: "#475569",
};

const CATEGORY_CSS_VAR_MAP: Record<string, string> = {
  Holiday: "var(--danger)",
  Exam: "var(--primary)",
  Event: "var(--success)",
  Program: "var(--warning)",
  Meeting: "var(--info)",
  Result: "var(--chart-2)",
  Other: "var(--chart-6)",
};

const LEGACY_HEX_TO_CSS_VAR: Record<string, string> = {
  "#dc2626": "var(--danger)",
  "#3b49df": "var(--primary)",
  "#157a4a": "var(--success)",
  "#b45309": "var(--warning)",
  "#2563eb": "var(--info)",
  "#4f46e5": "var(--chart-2)",
  "#475569": "var(--chart-6)",
};

const ATTENDANCE_STATUS_META: Record<
  AttendanceDayStatus,
  {
    label: string;
    short: string;
    badgeVariant: "success" | "warning" | "destructive" | "info";
    pillClass: string;
    cellTintClass: string;
  }
> = {
  present: {
    label: "Present",
    short: "P",
    badgeVariant: "success",
    pillClass:
      "bg-[var(--badge-success-bg)] text-[var(--badge-success-text)] border-[var(--badge-success-border)]",
    cellTintClass: "bg-[var(--success-bg)]/45 dark:bg-[var(--success-bg)]/50",
  },
  late: {
    label: "Late",
    short: "L",
    badgeVariant: "warning",
    pillClass:
      "bg-[var(--badge-warning-bg)] text-[var(--badge-warning-text)] border-[var(--badge-warning-border)]",
    cellTintClass: "bg-[var(--warning-bg)]/50 dark:bg-[var(--warning-bg)]/50",
  },
  absent: {
    label: "Absent",
    short: "A",
    badgeVariant: "destructive",
    pillClass:
      "bg-[var(--badge-danger-bg)] text-[var(--badge-danger-text)] border-[var(--badge-danger-border)]",
    cellTintClass: "bg-[var(--danger-bg)]/45 dark:bg-[var(--danger-bg)]/45",
  },
  leave: {
    label: "Leave",
    short: "LV",
    badgeVariant: "info",
    pillClass:
      "bg-[var(--badge-info-bg)] text-[var(--badge-info-text)] border-[var(--badge-info-border)]",
    cellTintClass: "bg-[var(--info-bg)]/45 dark:bg-[var(--info-bg)]/45",
  },
};

export function normalizeAttendanceDayStatus(
  raw?: string | null
): AttendanceDayStatus | null {
  const s = (raw ?? "").trim().toUpperCase();
  if (s === "P" || s === "PRESENT") return "present";
  if (s === "L" || s === "LATE") return "late";
  if (s === "A" || s === "ABSENT") return "absent";
  if (s === "LV" || s === "LEAVE") return "leave";
  return null;
}

export function getEventDotColor(event: Pick<AcademicCalendarEventItem, "category" | "color">): string {
  const candidate = (event.color ?? "").trim();
  if (/^#[0-9a-fA-F]{3,8}$/.test(candidate)) {
    return candidate;
  }
  return CATEGORY_COLOR_MAP[event.category] ?? CATEGORY_COLOR_MAP.Other;
}

function getEventDotCssColor(event: Pick<AcademicCalendarEventItem, "category" | "color">): string {
  const candidate = (event.color ?? "").trim();
  if (/^var\(--[a-z0-9-]+\)$/i.test(candidate)) {
    return candidate;
  }
  if (/^#[0-9a-fA-F]{3,8}$/.test(candidate)) {
    return LEGACY_HEX_TO_CSS_VAR[candidate.toLowerCase()] ?? candidate;
  }
  return CATEGORY_CSS_VAR_MAP[event.category] ?? CATEGORY_CSS_VAR_MAP.Other;
}

export interface CalendarGridCell {
  iso: string;
  day: number;
  inCurrentMonth: boolean;
  isFriday: boolean;
}

function toIso(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/**
 * Builds a complete Sun-Sat monthly calendar matrix (35 or 42 cells) with leading/trailing days.
 */
export function buildMonthCalendarCells(
  year: number,
  month: number
): CalendarGridCell[] {
  const firstDow = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const prevMonthYear = month === 1 ? year - 1 : year;
  const prevMonth = month === 1 ? 12 : month - 1;
  const daysInPrevMonth = new Date(Date.UTC(prevMonthYear, prevMonth, 0)).getUTCDate();
  const nextMonthYear = month === 12 ? year + 1 : year;
  const nextMonth = month === 12 ? 1 : month + 1;

  const cells: CalendarGridCell[] = [];

  for (let i = firstDow - 1; i >= 0; i--) {
    const day = daysInPrevMonth - i;
    const dow = cells.length % 7;
    cells.push({
      iso: toIso(prevMonthYear, prevMonth, day),
      day,
      inCurrentMonth: false,
      isFriday: dow === 5,
    });
  }

  for (let d = 1; d <= daysInMonth; d++) {
    const dow = (firstDow + d - 1) % 7;
    cells.push({
      iso: toIso(year, month, d),
      day: d,
      inCurrentMonth: true,
      isFriday: dow === 5,
    });
  }

  let nextDay = 1;
  while (cells.length % 7 !== 0) {
    const dow = cells.length % 7;
    cells.push({
      iso: toIso(nextMonthYear, nextMonth, nextDay),
      day: nextDay,
      inCurrentMonth: false,
      isFriday: dow === 5,
    });
    nextDay += 1;
  }

  return cells;
}

export function getEventsForDate(
  events: readonly AcademicCalendarEventItem[],
  iso: string
): AcademicCalendarEventItem[] {
  return events.filter((ev) => {
    const start = (ev.start_date || "").slice(0, 10);
    const end = (ev.end_date || start).slice(0, 10);
    return Boolean(start) && start <= iso && end >= iso;
  });
}

export function getEventsForMonth(
  events: readonly AcademicCalendarEventItem[],
  year: number,
  month: number
): AcademicCalendarEventItem[] {
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const monthStart = toIso(year, month, 1);
  const monthEnd = toIso(year, month, daysInMonth);
  return events
    .filter((ev) => {
      const start = (ev.start_date || "").slice(0, 10);
      const end = (ev.end_date || start).slice(0, 10);
      return Boolean(start) && start <= monthEnd && end >= monthStart;
    })
    .sort((a, b) => a.start_date.localeCompare(b.start_date));
}

function formatEventDateSpan(startDate: string, endDate?: string | null): string {
  const s = startDate.slice(0, 10);
  const e = (endDate || startDate).slice(0, 10);
  const [sy, sm, sd] = s.split("-").map(Number);
  if (!sy || !sm || !sd) return s;
  const startLabel = `${CALENDAR_MONTH_SHORT[sm - 1]} ${sd}`;
  if (e === s) return startLabel;
  const [ey, em, ed] = e.split("-").map(Number);
  if (!ey || !em || !ed) return startLabel;
  if (sy === ey && sm === em) return `${startLabel}–${ed}`;
  return `${startLabel} – ${CALENDAR_MONTH_SHORT[em - 1]} ${ed}`;
}

function formatEventTimeRange(ev: AcademicCalendarEventItem): string {
  if (ev.is_all_day !== false && !ev.start_time) return "All day";
  const s = ev.start_time ? String(ev.start_time).slice(0, 5) : "";
  const e = ev.end_time ? String(ev.end_time).slice(0, 5) : "";
  if (s && e) return `${s} – ${e}`;
  if (s) return s;
  return "All day";
}

function getCategoryBadgeVariant(
  category: string
): "destructive" | "default" | "success" | "warning" | "info" | "neutral" {
  switch (category) {
    case "Holiday":
      return "destructive";
    case "Exam":
      return "default";
    case "Event":
      return "success";
    case "Program":
      return "warning";
    case "Meeting":
      return "info";
    default:
      return "neutral";
  }
}

/**
 * Real monthly student attendance calendar with overlaid institutional academic events.
 * Designed to "The Orderly Academy" standard: quiet Slate hairlines, crisp tabular dates,
 * semantic status markers, and an inline selected-day & month-events inspector.
 */
export function AttendanceCalendar({
  records,
  events = [],
  title = "Attendance calendar",
  subtitle,
  compact = false,
  calendarHref,
  className,
}: AttendanceCalendarProps) {
  const todayIso = React.useMemo(() => getDhakaDateString(), []);
  const [todayYear, todayMonth] = React.useMemo(() => {
    const [y, m] = todayIso.split("-").map(Number);
    return [y || new Date().getFullYear(), m || new Date().getMonth() + 1];
  }, [todayIso]);

  const [viewYear, setViewYear] = React.useState(todayYear);
  const [viewMonth, setViewMonth] = React.useState(todayMonth);
  const [selectedIso, setSelectedIso] = React.useState(todayIso);

  const attendanceByDate = React.useMemo(() => {
    const map = new Map<
      string,
      { status: AttendanceDayStatus; source?: string | null }
    >();
    for (const rec of records) {
      const iso = (rec.att_date || "").slice(0, 10);
      const status = normalizeAttendanceDayStatus(rec.status);
      if (iso && status && !map.has(iso)) {
        map.set(iso, { status, source: rec.source });
      }
    }
    return map;
  }, [records]);

  const latestRecordIso = React.useMemo(() => {
    let latest: string | null = null;
    for (const iso of attendanceByDate.keys()) {
      if (!latest || iso > latest) latest = iso;
    }
    return latest;
  }, [attendanceByDate]);

  const cells = React.useMemo(
    () => buildMonthCalendarCells(viewYear, viewMonth),
    [viewYear, viewMonth]
  );

  const monthPrefix = `${viewYear}-${String(viewMonth).padStart(2, "0")}-`;

  const monthSummary = React.useMemo(() => {
    let present = 0;
    let late = 0;
    let absent = 0;
    let leave = 0;
    for (const [iso, entry] of attendanceByDate.entries()) {
      if (!iso.startsWith(monthPrefix)) continue;
      if (entry.status === "present") present += 1;
      else if (entry.status === "late") late += 1;
      else if (entry.status === "absent") absent += 1;
      else if (entry.status === "leave") leave += 1;
    }
    const recorded = present + late + absent + leave;
    const rateDenom = present + late + absent;
    const rate =
      rateDenom > 0 ? Math.round(((present + late) / rateDenom) * 100) : null;
    return { present, late, absent, leave, recorded, rate };
  }, [attendanceByDate, monthPrefix]);

  const monthEvents = React.useMemo(
    () => getEventsForMonth(events, viewYear, viewMonth),
    [events, viewYear, viewMonth]
  );

  const eventsByDate = React.useMemo(() => {
    const map = new Map<string, AcademicCalendarEventItem[]>();
    for (const cell of cells) {
      const list = getEventsForDate(events, cell.iso);
      if (list.length > 0) map.set(cell.iso, list);
    }
    return map;
  }, [cells, events]);

  const selectedAttendance = attendanceByDate.get(selectedIso) ?? null;
  const selectedEvents = React.useMemo(
    () => getEventsForDate(events, selectedIso),
    [events, selectedIso]
  );
  const selectedIsFriday = React.useMemo(() => {
    const [y, m, d] = selectedIso.split("-").map(Number);
    if (!y || !m || !d) return false;
    return new Date(Date.UTC(y, m - 1, d)).getUTCDay() === 5;
  }, [selectedIso]);

  const goToMonth = (nextYear: number, nextMonth: number, focusIso?: string) => {
    setViewYear(nextYear);
    setViewMonth(nextMonth);
    if (focusIso) {
      setSelectedIso(focusIso);
      return;
    }
    if (nextYear === todayYear && nextMonth === todayMonth) {
      setSelectedIso(todayIso);
    } else {
      setSelectedIso(toIso(nextYear, nextMonth, 1));
    }
  };

  const handlePrevMonth = () => {
    if (viewMonth === 1) goToMonth(viewYear - 1, 12);
    else goToMonth(viewYear, viewMonth - 1);
  };

  const handleNextMonth = () => {
    if (viewMonth === 12) goToMonth(viewYear + 1, 1);
    else goToMonth(viewYear, viewMonth + 1);
  };

  const handleJumpToday = () => {
    goToMonth(todayYear, todayMonth, todayIso);
  };

  const handleJumpToIso = (iso: string) => {
    const [y, m] = iso.split("-").map(Number);
    if (y && m) {
      goToMonth(y, m, iso);
    }
  };

  const isViewingCurrentMonth =
    viewYear === todayYear && viewMonth === todayMonth;

  const latestRecordMonthDiffers =
    Boolean(latestRecordIso) &&
    monthSummary.recorded === 0 &&
    !latestRecordIso!.startsWith(monthPrefix);

  const latestRecordLabel = React.useMemo(() => {
    if (!latestRecordIso) return "";
    const [y, m] = latestRecordIso.split("-").map(Number);
    if (!y || !m) return latestRecordIso;
    return `${CALENDAR_MONTH_SHORT[m - 1]} ${y}`;
  }, [latestRecordIso]);

  const summaryLine = React.useMemo(() => {
    if (subtitle) return subtitle;
    if (monthSummary.recorded === 0) {
      return monthEvents.length > 0
        ? `No attendance recorded · ${monthEvents.length} academic ${monthEvents.length === 1 ? "event" : "events"}`
        : "No attendance recorded this month";
    }
    const parts: string[] = [
      `${monthSummary.present} present`,
      ...(monthSummary.late > 0 ? [`${monthSummary.late} late`] : []),
      `${monthSummary.absent} absent`,
      ...(monthSummary.leave > 0 ? [`${monthSummary.leave} leave`] : []),
    ];
    if (monthSummary.rate !== null) {
      parts.push(`${monthSummary.rate}% rate`);
    }
    return parts.join(" · ");
  }, [subtitle, monthSummary, monthEvents.length]);

  return (
    <div className={cn("space-y-4", className)}>
      {/* Calendar Header & Month Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-[17px] font-semibold tracking-[-0.015em] text-foreground tabular-nums">
              {CALENDAR_MONTH_NAMES[viewMonth - 1]} {viewYear}
            </h2>
            <span className="text-[13px] font-medium text-text-muted">
              · {title}
            </span>
          </div>
          <p className="text-[13px] text-text-secondary tabular-nums mt-0.5">
            {summaryLine}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {latestRecordMonthDiffers && latestRecordIso && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => handleJumpToIso(latestRecordIso)}
              className="h-11 sm:h-9 rounded-lg border-border-strong bg-card text-[13px]"
            >
              Latest: {latestRecordLabel}
            </Button>
          )}
          {!isViewingCurrentMonth && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleJumpToday}
              className="h-11 sm:h-9 rounded-lg border-border-strong bg-card text-[13px]"
            >
              Today
            </Button>
          )}
          <div className="inline-flex items-center rounded-lg border border-border-strong bg-card overflow-hidden">
            <button
              type="button"
              onClick={handlePrevMonth}
              aria-label="Previous month"
              className="h-11 w-11 sm:h-9 sm:w-9 inline-flex items-center justify-center text-text-secondary hover:text-foreground hover:bg-[var(--primary-pale)] dark:hover:bg-[var(--accent)]/60 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring"
            >
              <ChevronLeft className="size-4" strokeWidth={1.75} />
            </button>
            <span className="w-px h-5 bg-border" aria-hidden="true" />
            <button
              type="button"
              onClick={handleNextMonth}
              aria-label="Next month"
              className="h-11 w-11 sm:h-9 sm:w-9 inline-flex items-center justify-center text-text-secondary hover:text-foreground hover:bg-[var(--primary-pale)] dark:hover:bg-[var(--accent)]/60 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring"
            >
              <ChevronRight className="size-4" strokeWidth={1.75} />
            </button>
          </div>
        </div>
      </div>

      {/* 7-Column Hairline Calendar Matrix */}
      <div className="rounded-xl border border-border overflow-hidden bg-card">
        <div className="grid grid-cols-7 border-b border-border bg-background/70">
          {WEEKDAYS.map((day, idx) => (
            <div
              key={day}
              className={cn(
                "py-2 px-1 text-center text-[12.5px] font-semibold",
                idx === 5
                  ? "text-[var(--danger-text)]"
                  : "text-text-muted"
              )}
            >
              {day}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7">
          {cells.map((cell, idx) => {
            const att = attendanceByDate.get(cell.iso);
            const attMeta = att ? ATTENDANCE_STATUS_META[att.status] : null;
            const dayEvents = eventsByDate.get(cell.iso) ?? [];
            const isToday = cell.iso === todayIso;
            const isSelected = cell.iso === selectedIso;
            const isLastCol = idx % 7 === 6;
            const isLastRow = idx >= cells.length - 7;

            const ariaParts = [formatDhakaDate(cell.iso)];
            if (attMeta) ariaParts.push(attMeta.label);
            else if (cell.isFriday) ariaParts.push("Friday weekly holiday");
            if (dayEvents.length > 0) {
              ariaParts.push(dayEvents.map((e) => e.title).join(", "));
            }

            return (
              <button
                key={cell.iso}
                type="button"
                onClick={() => {
                  setSelectedIso(cell.iso);
                  if (!cell.inCurrentMonth) {
                    const [y, m] = cell.iso.split("-").map(Number);
                    if (y && m) {
                      setViewYear(y);
                      setViewMonth(m);
                    }
                  }
                }}
                aria-label={ariaParts.join(" · ")}
                aria-pressed={isSelected}
                className={cn(
                  "group relative flex flex-col justify-between text-left p-1.5 sm:p-2 transition-colors duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring",
                  compact
                    ? "min-h-[58px] sm:min-h-[72px]"
                    : "min-h-[64px] sm:min-h-[86px]",
                  !isLastCol && "border-r border-border",
                  !isLastRow && "border-b border-border",
                  !cell.inCurrentMonth && "bg-background/50 opacity-50",
                  cell.inCurrentMonth &&
                    !attMeta &&
                    cell.isFriday &&
                    "bg-[var(--danger-bg)]/25",
                  cell.inCurrentMonth && attMeta && attMeta.cellTintClass,
                  cell.inCurrentMonth &&
                    !isSelected &&
                    "hover:bg-[var(--primary-pale)]/55 dark:hover:bg-[var(--accent)]/40",
                  isSelected &&
                    "ring-2 ring-inset ring-primary bg-[var(--primary-pale)]/60 dark:bg-[var(--accent)]/45 z-[1]"
                )}
              >
                {/* Top row: Date numeral + Attendance badge */}
                <div className="flex items-center justify-between gap-1 w-full">
                  <span
                    className={cn(
                      "inline-flex items-center justify-center tabular-nums text-[12.5px] font-semibold leading-none",
                      isToday
                        ? "size-6 rounded-md bg-primary text-primary-foreground"
                        : cell.isFriday && cell.inCurrentMonth
                          ? "text-[var(--danger-text)] px-0.5"
                          : cell.inCurrentMonth
                            ? "text-foreground px-0.5"
                            : "text-text-muted px-0.5"
                    )}
                  >
                    {cell.day}
                  </span>

                  {attMeta && (
                    <span
                      className={cn(
                        "inline-flex items-center justify-center rounded px-1.5 h-5 text-[13px] font-semibold border leading-none tabular-nums shrink-0",
                        attMeta.pillClass
                      )}
                      title={attMeta.label}
                    >
                      {attMeta.short}
                    </span>
                  )}
                </div>

                {/* Bottom row: Academic events (titles on sm+, clean dots on mobile) */}
                <div className="mt-1.5 w-full space-y-1">
                  {dayEvents.length > 0 && (
                    <>
                      {/* Mobile dots */}
                      <div className="flex sm:hidden items-center gap-1 flex-wrap">
                        {dayEvents.slice(0, 3).map((ev) => (
                          <span
                            key={ev.id}
                            className="size-1.5 rounded-full shrink-0"
                            style={{ backgroundColor: getEventDotCssColor(ev) }}
                          />
                        ))}
                        {dayEvents.length > 3 && (
                          <span className="text-[13px] font-medium text-text-muted tabular-nums leading-none">
                            +{dayEvents.length - 3}
                          </span>
                        )}
                      </div>

                      {/* Tablet/Desktop compact event strips */}
                      <div className="hidden sm:flex flex-col gap-1">
                        {dayEvents.slice(0, compact ? 1 : 2).map((ev) => (
                          <span
                            key={ev.id}
                            className="inline-flex items-center gap-1.5 w-full rounded px-1.5 py-0.5 text-[13px] font-medium text-foreground bg-card/90 dark:bg-card/85 border border-border/80 truncate leading-tight"
                            title={`${ev.category}: ${ev.title}`}
                          >
                            <span
                              aria-hidden="true"
                              className="size-1.5 rounded-full shrink-0"
                              style={{ backgroundColor: getEventDotCssColor(ev) }}
                            />
                            <span className="truncate">{ev.title}</span>
                          </span>
                        ))}
                        {dayEvents.length > (compact ? 1 : 2) && (
                          <span className="text-[13px] font-medium text-text-muted px-1 tabular-nums leading-none">
                            +{dayEvents.length - (compact ? 1 : 2)} more
                          </span>
                        )}
                      </div>
                    </>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Selected Day Inspector + Month Academic Events */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-1">
        {/* Selected Day Details */}
        <div className="lg:col-span-6 rounded-xl border border-border bg-background/60 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-[13px] font-semibold text-text-muted">
                Selected day
              </p>
              <p className="text-[15px] font-semibold text-foreground tabular-nums mt-0.5">
                {formatDhakaDate(selectedIso, {
                  weekday: "long",
                  day: "2-digit",
                  month: "short",
                  year: "numeric",
                })}
              </p>
            </div>
            {selectedAttendance ? (
              <Badge
                variant={
                  ATTENDANCE_STATUS_META[selectedAttendance.status].badgeVariant
                }
                dot
              >
                {ATTENDANCE_STATUS_META[selectedAttendance.status].label}
              </Badge>
            ) : selectedIsFriday ? (
              <Badge variant="destructive">Weekly holiday</Badge>
            ) : (
              <Badge variant="neutral">No attendance</Badge>
            )}
          </div>

          {selectedAttendance?.source && (
            <p className="text-[13px] text-text-muted capitalize">
              Recorded via {selectedAttendance.source}
            </p>
          )}

          {selectedEvents.length > 0 ? (
            <div className="space-y-2 pt-2 border-t border-border">
              <p className="text-[12.5px] font-semibold text-text-muted">
                Academic events on this day
              </p>
              <div className="space-y-2">
                {selectedEvents.map((ev) => (
                  <div
                    key={ev.id}
                    className="rounded-lg border border-border bg-card p-3 space-y-1"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          aria-hidden="true"
                          className="size-2 rounded-full shrink-0"
                          style={{ backgroundColor: getEventDotCssColor(ev) }}
                        />
                        <span className="text-[13.5px] font-semibold text-foreground truncate">
                          {ev.title}
                        </span>
                      </div>
                      <Badge
                        variant={getCategoryBadgeVariant(ev.category)}
                        className="h-5 px-2 text-[13px]"
                      >
                        {ev.category}
                      </Badge>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12.5px] text-text-muted tabular-nums">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="size-3" strokeWidth={1.75} />
                        {formatEventTimeRange(ev)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {formatEventDateSpan(ev.start_date, ev.end_date)}
                      </span>
                    </div>
                    {ev.description && (
                      <p className="text-[13px] text-text-secondary leading-relaxed pt-0.5">
                        {ev.description}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <p className="text-[13px] text-text-muted pt-2 border-t border-border">
              {selectedIsFriday
                ? "Friday is the institutional weekly holiday."
                : "No academic events scheduled on this date."}
            </p>
          )}
        </div>

        {/* Academic Events This Month */}
        <div className="lg:col-span-6 rounded-xl border border-border bg-background/60 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CalendarDays
                className="size-4 text-primary shrink-0"
                strokeWidth={1.75}
              />
              <p className="text-[13.5px] font-semibold text-foreground">
                Academic events in {CALENDAR_MONTH_NAMES[viewMonth - 1]}
              </p>
            </div>
            {calendarHref && (
              <Link
                href={calendarHref}
                className="inline-flex items-center gap-1 text-[12.5px] font-medium text-[var(--link)] hover:underline shrink-0"
              >
                <span>Calendar</span>
                <ExternalLink className="size-3" strokeWidth={1.75} />
              </Link>
            )}
          </div>

          {monthEvents.length === 0 ? (
            <p className="text-[13px] text-text-muted py-3">
              No institutional holidays, exams, or programs scheduled in{" "}
              {CALENDAR_MONTH_NAMES[viewMonth - 1]} {viewYear}.
            </p>
          ) : (
            <div className="space-y-1.5 max-h-48 overflow-y-auto thin-scrollbar pr-0.5">
              {monthEvents.map((ev) => {
                const startIso = ev.start_date.slice(0, 10);
                const isSelectedEv = selectedEvents.some((s) => s.id === ev.id);
                return (
                  <button
                    key={ev.id}
                    type="button"
                    onClick={() => handleJumpToIso(startIso)}
                    className={cn(
                      "w-full text-left rounded-lg border px-3 py-2 flex items-center justify-between gap-2.5 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-ring",
                      isSelectedEv
                        ? "border-primary bg-[var(--primary-pale)]/55 dark:bg-[var(--accent)]/40"
                        : "border-border bg-card hover:bg-[var(--primary-pale)]/40 dark:hover:bg-[var(--accent)]/30"
                    )}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        aria-hidden="true"
                        className="size-2 rounded-full shrink-0"
                        style={{ backgroundColor: getEventDotCssColor(ev) }}
                      />
                      <span className="text-[13px] font-medium text-foreground truncate">
                        {ev.title}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-[13px] text-text-muted tabular-nums">
                        {formatEventDateSpan(ev.start_date, ev.end_date)}
                      </span>
                      <Badge
                        variant={getCategoryBadgeVariant(ev.category)}
                        className="h-5 px-1.5 text-[13px]"
                      >
                        {ev.category}
                      </Badge>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Quiet Footer Legend */}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-[12.5px] text-text-muted pt-1">
        <div className="flex flex-wrap items-center gap-3.5">
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-full bg-[var(--success)]" />
            Present (P)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-full bg-[var(--warning)]" />
            Late (L)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-full bg-[var(--danger)]" />
            Absent (A)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-full bg-[var(--info)]" />
            Leave (LV)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-sm bg-[var(--danger-bg)] border border-[var(--danger-border)]" />
            Friday holiday
          </span>
        </div>
        <span className="text-[12.5px] text-text-muted">
          Select any day to view status and events
        </span>
      </div>
    </div>
  );
}
