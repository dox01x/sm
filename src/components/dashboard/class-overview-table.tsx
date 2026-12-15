"use client";

import Link from "next/link";
import { matchesClassName } from "@/lib/class-normalization";
import { cn } from "@/lib/utils";
import { isNavItemVisible, isValidRole } from "@/lib/rbac";
import { DASH_CARD, DASH_LINK, DASH_SECTION_TITLE } from "./dashboard-chrome";
import type { DashboardData } from "./types";

interface ClassOverviewTableProps {
  role: string;
  canViewFinance: boolean;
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
  studentCount: number;
  attendanceRate: number | null;
  attendancePresent: number;
  attendanceTotal: number;
  due: number;
  expected: number;
  collected: number;
}

export function ClassOverviewTable({
  role,
  canViewFinance,
  selectedClassId,
  students,
  attendance,
  finance,
  onSelectClass,
  className,
}: ClassOverviewTableProps) {
  const validRole = isValidRole(role) ? role : null;
  const canViewStudents = !validRole || isNavItemVisible(validRole, "/students");
  const canViewClasses = !validRole || isNavItemVisible(validRole, "/classes");
  const canFilterByClass = role !== "class_teacher" && Boolean(onSelectClass);

  const dueList = finance?.dueByClass ?? [];
  const attList = attendance.classAttendance ?? [];

  const rows: UnifiedClassRow[] = students.classDistribution.map((cls) => {
    const att = attList.find((a) => matchesClassName(a.className, cls.className));
    const dueItem = dueList.find((d) =>
      matchesClassName(d.className, cls.className)
    );
    return {
      classId: cls.classId,
      className: cls.className,
      studentCount: cls.count,
      attendanceRate: att && att.total > 0 ? att.rate : null,
      attendancePresent: att?.present ?? 0,
      attendanceTotal: att?.total ?? 0,
      due: dueItem?.due ?? 0,
      expected: dueItem?.expected ?? 0,
      collected: dueItem?.collected ?? 0,
    };
  });

  const maxStudents = Math.max(...rows.map((r) => r.studentCount), 1);
  const attLabel =
    attendance.classAttendanceScope === "period"
      ? "Attendance (period avg)"
      : attendance.today.dateLabel === "Today"
        ? "Attendance (today)"
        : `Attendance (${attendance.today.dateLabel})`;

  return (
    <section
      aria-label="Class-wise enrollment, attendance, and fee status"
      className={cn(
        DASH_CARD,
        "overflow-hidden flex flex-col justify-between",
        className
      )}
    >
      <div>
        <div className="px-4 sm:px-6 py-4 border-b border-border flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className={DASH_SECTION_TITLE}>Class-wise status</h2>
            <p className="text-[13px] text-text-muted mt-0.5 tabular-nums">
              {students.genderDistribution.male} boys ·{" "}
              {students.genderDistribution.female} girls
              {(students.genderDistribution.other || 0) +
                (students.genderDistribution.unspecified || 0) >
              0
                ? ` · ${
                    (students.genderDistribution.other || 0) +
                    (students.genderDistribution.unspecified || 0)
                  } unspecified`
                : ""}
            </p>
          </div>
          {canViewStudents && (
            <Link href="/students" className={cn(DASH_LINK, "whitespace-nowrap shrink-0")}>
              Student directory
            </Link>
          )}
        </div>

        {rows.length === 0 ? (
          <div className="py-12 px-4 sm:px-5 text-center text-[14px] text-text-muted">
            No classes or enrolled students found.
          </div>
        ) : (
          <>
            {/* Mobile hairline list */}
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
                      "px-4 sm:px-5 py-3.5 space-y-2",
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
                          className="text-left text-[14.5px] font-semibold text-[var(--link)] hover:underline cursor-pointer min-h-10 inline-flex items-center min-w-0 truncate"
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

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[13px] tabular-nums">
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
                            ? `Due: BDT ${row.due.toLocaleString()}`
                            : row.studentCount === 0
                              ? "Due: —"
                              : row.expected > 0
                                ? "Settled"
                                : "No fee set"}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop table */}
            <div className="hidden sm:block overflow-x-auto thin-scrollbar">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-border-strong h-10">
                    <th className="px-6 text-[13px] font-semibold text-text-muted">
                      Class
                    </th>
                    <th className="px-4 text-[13px] font-semibold text-text-muted">
                      Students
                    </th>
                    <th className="px-4 text-[13px] font-semibold text-text-muted text-right">
                      {attLabel}
                    </th>
                    {canViewFinance && (
                      <th className="px-6 text-[13px] font-semibold text-text-muted text-right">
                        Outstanding due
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
                          "h-12 hover:bg-surface-hover transition-colors",
                          isSelected && "bg-[var(--accent)]/40"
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
                                className="h-full rounded-full bg-primary"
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
                                title="No active tuition fee configured for this class"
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

      <div className="px-4 sm:px-6 py-3.5 border-t border-border flex flex-wrap items-center justify-between gap-2 text-[13.5px]">
        <span className="text-text-muted tabular-nums">
          {students.totalStudents.toLocaleString()} total across{" "}
          {rows.length} {rows.length === 1 ? "class" : "classes"}
        </span>
        {canViewClasses && (
          <Link href="/classes" className={cn(DASH_LINK, "whitespace-nowrap shrink-0")}>
            Manage classes
          </Link>
        )}
      </div>
    </section>
  );
}
