"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import { matchesClassName } from "@/lib/class-normalization";
import { cn } from "@/lib/utils";
import { isNavItemVisible, isValidRole } from "@/lib/rbac";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { DASH_CARD, DASH_LINK, DASH_SECTION_TITLE } from "./dashboard-chrome";
import type { DashboardData } from "./types";

interface ClassOverviewTableProps {
  role: string;
  canViewFinance: boolean;
  canViewAttendance?: boolean;
  selectedClassId?: string;
  students: DashboardData["students"];
  attendance: DashboardData["attendance"];
  finance?: DashboardData["finance"];
  onSelectClass?: (classId?: string) => void;
  className?: string;
}

interface UnifiedClassRow {
  classId?: string;
  className: string;
  orderIndex: number;
  studentCount: number;
  attendanceRate: number | null;
  attendancePresent: number;
  attendanceTotal: number;
  due: number;
  expected: number;
  collected: number;
}

type SortKey = "grade" | "students" | "attendance" | "due";
type SortDir = "asc" | "desc";

export function ClassOverviewTable({
  role,
  canViewFinance,
  canViewAttendance = true,
  selectedClassId,
  students,
  attendance,
  finance,
  onSelectClass,
  className,
}: ClassOverviewTableProps) {
  const [sortKey, setSortKey] = useState<SortKey>("grade");
  const [sortDir, setSortDir] = useState<SortDir>("asc");
  const [focusOnly, setFocusOnly] = useState(false);

  const validRole = isValidRole(role) ? role : null;
  const canViewStudents = !validRole || isNavItemVisible(validRole, "/students");
  const canViewClasses = !validRole || isNavItemVisible(validRole, "/classes");
  const canFilterByClass = role !== "class_teacher" && Boolean(onSelectClass);

  const baseRows: UnifiedClassRow[] = useMemo(() => {
    const dueList = finance?.dueByClass ?? [];
    const attList = attendance.classAttendance ?? [];
    return students.classDistribution.map((cls, idx) => {
      const att = attList.find((a) =>
        matchesClassName(a.className, cls.className)
      );
      const dueItem = dueList.find((d) =>
        matchesClassName(d.className, cls.className)
      );
      return {
        classId: cls.classId,
        className: cls.className,
        orderIndex: idx,
        studentCount: cls.count,
        attendanceRate: att && att.total > 0 ? att.rate : null,
        attendancePresent: att?.present ?? 0,
        attendanceTotal: att?.total ?? 0,
        due: dueItem?.due ?? 0,
        expected: dueItem?.expected ?? 0,
        collected: dueItem?.collected ?? 0,
      };
    });
  }, [students.classDistribution, attendance.classAttendance, finance?.dueByClass]);

  const attentionCount = useMemo(
    () =>
      baseRows.filter(
        (r) =>
          (canViewAttendance &&
            r.attendanceRate !== null &&
            r.attendanceRate < 75) ||
          (canViewFinance && r.due > 0)
      ).length,
    [baseRows, canViewAttendance, canViewFinance]
  );

  const rows = useMemo(() => {
    const filtered =
      focusOnly && attentionCount > 0
        ? baseRows.filter(
            (r) =>
              (canViewAttendance &&
                r.attendanceRate !== null &&
                r.attendanceRate < 75) ||
              (canViewFinance && r.due > 0)
          )
        : baseRows;

    const sorted = [...filtered].sort((a, b) => {
      let cmp = 0;
      switch (sortKey) {
        case "grade":
          cmp = a.orderIndex - b.orderIndex;
          break;
        case "students":
          cmp = a.studentCount - b.studentCount;
          break;
        case "attendance": {
          const aVal = a.attendanceRate ?? -1;
          const bVal = b.attendanceRate ?? -1;
          cmp = aVal - bVal;
          break;
        }
        case "due":
          cmp = a.due - b.due;
          break;
      }
      return sortDir === "asc" ? cmp : -cmp;
    });

    return sorted;
  }, [baseRows, focusOnly, attentionCount, canViewAttendance, canViewFinance, sortKey, sortDir]);

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir(key === "grade" ? "asc" : "desc");
    }
  };

  const renderSortIcon = (key: SortKey) => {
    if (sortKey !== key) {
      return (
        <ArrowUpDown
          className="size-3.5 text-text-disabled shrink-0"
          strokeWidth={1.75}
          aria-hidden="true"
        />
      );
    }
    return sortDir === "asc" ? (
      <ArrowUp
        className="size-3.5 text-primary shrink-0"
        strokeWidth={2}
        aria-hidden="true"
      />
    ) : (
      <ArrowDown
        className="size-3.5 text-primary shrink-0"
        strokeWidth={2}
        aria-hidden="true"
      />
    );
  };

  const maxStudents = Math.max(...baseRows.map((r) => r.studentCount), 1);
  const attLabel =
    attendance.classAttendanceScope === "period"
      ? "Attendance (avg)"
      : attendance.today.dateLabel === "Today"
        ? "Attendance"
        : `Attendance (${attendance.today.dateLabel})`;

  const otherGenderCount =
    (students.genderDistribution.other || 0) +
    (students.genderDistribution.unspecified || 0);

  return (
    <section
      aria-label="Class status"
      className={cn(
        DASH_CARD,
        "overflow-hidden flex flex-col justify-between",
        className
      )}
    >
      <div>
        <div className="px-4 sm:px-6 py-4 border-b border-border flex flex-wrap items-center justify-between gap-2.5">
          <div className="min-w-0">
            <h2 className={DASH_SECTION_TITLE}>Classes</h2>
            <p className="text-[13px] text-text-muted mt-0.5 tabular-nums">
              {students.genderDistribution.male} boys ·{" "}
              {students.genderDistribution.female} girls
              {otherGenderCount > 0 ? ` · ${otherGenderCount} unspecified` : ""}
            </p>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {attentionCount > 0 && attentionCount < baseRows.length && (
              <Select
                value={focusOnly ? "focus" : "all"}
                onValueChange={(v) => setFocusOnly(v === "focus")}
              >
                <SelectTrigger
                  aria-label="Filter classes"
                  size="sm"
                  className="w-[156px]"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent align="end">
                  <SelectItem value="all">All classes</SelectItem>
                  <SelectItem value="focus">
                    Needs focus ({attentionCount})
                  </SelectItem>
                </SelectContent>
              </Select>
            )}

            {canViewStudents && (
              <Link
                href="/students"
                className={cn(DASH_LINK, "whitespace-nowrap shrink-0")}
              >
                All students
              </Link>
            )}
          </div>
        </div>

        {rows.length === 0 ? (
          <div className="py-12 px-4 sm:px-6 text-center text-[14px] text-text-muted">
            {baseRows.length === 0
              ? "No classes or students yet."
              : "No classes match this filter."}
          </div>
        ) : (
          <>
            {/* Mobile compact card rows */}
            <div className="sm:hidden divide-y divide-border">
              {rows.map((row) => {
                const isSelected = Boolean(
                  selectedClassId && row.classId === selectedClassId
                );
                const isLowAtt =
                  row.attendanceRate !== null && row.attendanceRate < 75;
                return (
                  <div
                    key={row.classId || row.className}
                    className={cn(
                      "px-4 py-3.5 space-y-2 transition-colors",
                      isSelected && "bg-[var(--accent)]/40"
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      {canFilterByClass &&
                      row.classId &&
                      row.classId !== "unassigned" ? (
                        <button
                          type="button"
                          onClick={() =>
                            onSelectClass?.(
                              isSelected ? undefined : row.classId
                            )
                          }
                          className="text-left text-[14.5px] font-semibold text-[var(--link)] hover:underline cursor-pointer min-h-11 inline-flex items-center min-w-0 truncate"
                        >
                          <span className="truncate">{row.className}</span>
                        </button>
                      ) : (
                        <span className="text-[14.5px] font-semibold text-foreground min-w-0 truncate">
                          {row.className}
                        </span>
                      )}
                      <span className="text-[13.5px] font-semibold text-foreground tabular-nums shrink-0 whitespace-nowrap">
                        {row.studentCount} students
                      </span>
                    </div>

                    {(canViewAttendance || canViewFinance) && (
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[13px] tabular-nums">
                        {canViewAttendance && (
                          <span
                            className={
                              isLowAtt
                                ? "font-medium text-[var(--warning-text)]"
                                : "text-text-secondary"
                            }
                          >
                            {attLabel}:{" "}
                            {row.attendanceRate !== null
                              ? `${row.attendanceRate}% (${row.attendancePresent}/${row.attendanceTotal})`
                              : "Not marked"}
                          </span>
                        )}
                        {canViewFinance && (
                          <span
                            className={
                              row.due > 0
                                ? "font-medium text-[var(--warning-text)]"
                                : row.studentCount === 0 || row.expected === 0
                                  ? "text-text-muted"
                                  : "font-medium text-[var(--success-text)]"
                            }
                          >
                            {row.due > 0
                              ? `Due BDT ${row.due.toLocaleString()}`
                              : row.studentCount === 0
                                ? "Due —"
                                : row.expected > 0
                                  ? "Settled"
                                  : "No fee set"}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Desktop sortable table */}
            <div className="hidden sm:block overflow-x-auto thin-scrollbar">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-border bg-surface-sunken/50 h-10">
                    <th
                      className="px-6 text-[12.5px] font-semibold text-text-muted"
                      aria-sort={
                        sortKey === "grade"
                          ? sortDir === "asc"
                            ? "ascending"
                            : "descending"
                          : "none"
                      }
                    >
                      <button
                        type="button"
                        onClick={() => handleSort("grade")}
                        className="inline-flex items-center gap-1 hover:text-foreground transition-colors cursor-pointer"
                      >
                        <span>Class</span>
                        {renderSortIcon("grade")}
                      </button>
                    </th>
                    <th
                      className="px-4 text-[12.5px] font-semibold text-text-muted"
                      aria-sort={
                        sortKey === "students"
                          ? sortDir === "asc"
                            ? "ascending"
                            : "descending"
                          : "none"
                      }
                    >
                      <button
                        type="button"
                        onClick={() => handleSort("students")}
                        className="inline-flex items-center gap-1 hover:text-foreground transition-colors cursor-pointer"
                      >
                        <span>Students</span>
                        {renderSortIcon("students")}
                      </button>
                    </th>
                    {canViewAttendance && (
                      <th
                        className="px-4 text-[12.5px] font-semibold text-text-muted text-right"
                        aria-sort={
                          sortKey === "attendance"
                            ? sortDir === "asc"
                              ? "ascending"
                              : "descending"
                            : "none"
                        }
                      >
                        <button
                          type="button"
                          onClick={() => handleSort("attendance")}
                          className="inline-flex items-center justify-end gap-1 ml-auto hover:text-foreground transition-colors cursor-pointer"
                        >
                          <span>{attLabel}</span>
                          {renderSortIcon("attendance")}
                        </button>
                      </th>
                    )}
                    {canViewFinance && (
                      <th
                        className="px-6 text-[12.5px] font-semibold text-text-muted text-right"
                        aria-sort={
                          sortKey === "due"
                            ? sortDir === "asc"
                              ? "ascending"
                              : "descending"
                            : "none"
                        }
                      >
                        <button
                          type="button"
                          onClick={() => handleSort("due")}
                          className="inline-flex items-center justify-end gap-1 ml-auto hover:text-foreground transition-colors cursor-pointer"
                        >
                          <span>Due</span>
                          {renderSortIcon("due")}
                        </button>
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {rows.map((row) => {
                    const isSelected = Boolean(
                      selectedClassId && row.classId === selectedClassId
                    );
                    const isLowAtt =
                      row.attendanceRate !== null && row.attendanceRate < 75;
                    const barPct =
                      maxStudents > 0
                        ? (row.studentCount / maxStudents) * 100
                        : 0;

                    return (
                      <tr
                        key={row.classId || row.className}
                        className={cn(
                          "h-12 hover:bg-[var(--primary-pale)]/55 dark:hover:bg-[var(--accent)]/40 transition-colors",
                          isSelected && "bg-[var(--accent)]/45"
                        )}
                      >
                        <td className="px-6 text-[14px] font-medium text-foreground whitespace-nowrap">
                          {canFilterByClass &&
                          row.classId &&
                          row.classId !== "unassigned" ? (
                            <button
                              type="button"
                              onClick={() =>
                                onSelectClass?.(
                                  isSelected ? undefined : row.classId
                                )
                              }
                              title={
                                isSelected
                                  ? `Clear filter (${row.className})`
                                  : `Filter dashboard by ${row.className}`
                              }
                              className={cn(
                                "text-left font-medium transition-colors cursor-pointer hover:text-[var(--link)] focus-visible:outline-none focus-visible:underline",
                                isSelected && "text-[var(--link)] font-semibold"
                              )}
                            >
                              {row.className}
                            </button>
                          ) : (
                            row.className
                          )}
                        </td>

                        <td className="px-4 whitespace-nowrap">
                          <div className="flex items-center gap-2.5">
                            <span className="text-[14px] font-semibold text-foreground tabular-nums w-8">
                              {row.studentCount}
                            </span>
                            <div className="w-20 h-1.5 rounded-full bg-secondary overflow-hidden">
                              <div
                                className="h-full rounded-full bg-primary/85"
                                style={{
                                  width: `${Math.max(
                                    barPct,
                                    row.studentCount > 0 ? 6 : 0
                                  )}%`,
                                }}
                              />
                            </div>
                          </div>
                        </td>

                        {canViewAttendance && (
                          <td className="px-4 text-[13.5px] text-right tabular-nums whitespace-nowrap">
                            {row.attendanceRate !== null ? (
                              <span
                                title={`${row.attendancePresent}/${row.attendanceTotal} present`}
                                className={cn(
                                  "font-semibold",
                                  isLowAtt
                                    ? "text-[var(--warning-text)]"
                                    : "text-foreground"
                                )}
                              >
                                {row.attendanceRate}%
                              </span>
                            ) : (
                              <span className="text-text-muted">—</span>
                            )}
                          </td>
                        )}

                        {canViewFinance && (
                          <td className="px-6 text-[13.5px] text-right tabular-nums whitespace-nowrap">
                            {row.due > 0 ? (
                              <span className="font-semibold text-[var(--warning-text)]">
                                BDT {row.due.toLocaleString()}
                              </span>
                            ) : row.studentCount === 0 ? (
                              <span className="text-text-muted">—</span>
                            ) : row.expected > 0 ? (
                              <span className="font-medium text-[var(--success-text)]">
                                Settled
                              </span>
                            ) : (
                              <span
                                className="text-text-muted"
                                title="No tuition fee set for this class"
                              >
                                No fee set
                              </span>
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      <div className="px-4 sm:px-6 py-3.5 border-t border-border flex flex-wrap items-center justify-between gap-2 text-[13px]">
        <span className="text-text-muted tabular-nums">
          {students.totalStudents.toLocaleString()} students across{" "}
          {baseRows.length} {baseRows.length === 1 ? "class" : "classes"}
        </span>
        {canViewClasses && (
          <Link
            href="/classes"
            className={cn(DASH_LINK, "whitespace-nowrap shrink-0")}
          >
            Manage classes
          </Link>
        )}
      </div>
    </section>
  );
}
