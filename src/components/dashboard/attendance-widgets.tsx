"use client";

import Link from "next/link";
import { useReducedMotion } from "framer-motion";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RechartsTooltip,
} from "recharts";
import { ArrowRight, AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { PartitionBar } from "@/components/ui/stat-card-group";
import { isNavItemVisible, isValidRole } from "@/lib/rbac";
import {
  CHART_AXIS_TICK,
  CHART_LINE_CURSOR,
  CHART_TOOLTIP_STYLE,
  CHART_TOOLTIP_ITEM_STYLE,
  CHART_TOOLTIP_LABEL_STYLE,
} from "./chart-tooltip";

interface AttendanceToday {
  dateLabel: string;
  present: number;
  absent: number;
  total: number;
  rate: number;
}

interface ClassAttendanceItem {
  className: string;
  rate: number;
  present: number;
  total: number;
}

interface AttendanceTrendItem {
  date: string;
  formattedDate: string;
  present: number;
  absent: number;
  rate: number;
}

interface Props {
  role?: string;
  today: AttendanceToday;
  classAttendance: ClassAttendanceItem[];
  lowAttendanceClasses: ClassAttendanceItem[];
  attendanceTrend: AttendanceTrendItem[];
  onClassClick?: (className: string) => void;
}

export function AttendanceWidgets({
  role = "admin",
  today,
  classAttendance,
  lowAttendanceClasses,
  attendanceTrend,
  onClassClick,
}: Props) {
  const prefersReducedMotion = useReducedMotion();
  const validRole = isValidRole(role) ? role : null;
  const canTakeAttendance =
    !validRole || isNavItemVisible(validRole, "/attendance");
  const canViewAttendanceReport =
    !validRole || isNavItemVisible(validRole, "/attendance");
  const presentPct =
    today.total > 0 ? Math.round((today.present / today.total) * 100) : 0;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      <section
        aria-label="Attendance Overview"
        className="lg:col-span-6 bg-card rounded-xl border border-border p-5 sm:p-6 shadow-[var(--shadow-card)] flex flex-col justify-between"
      >
        <div>
          <div className="flex items-center justify-between gap-3 mb-4 pb-3 border-b border-border">
            <div className="flex items-center gap-2">
              <h3 className="text-[15px] font-semibold text-foreground">
                Attendance Overview
              </h3>
              <span className="text-xs font-medium text-text-muted">
                ({today.dateLabel})
              </span>
            </div>
            <Badge
              dot
              variant={
                today.total === 0
                  ? "neutral"
                  : today.rate >= 80
                    ? "success"
                    : today.rate >= 60
                      ? "warning"
                      : "destructive"
              }
              className="text-[11px] tabular-nums"
            >
              {today.rate}% Rate
            </Badge>
          </div>

          <div className="p-4 rounded-xl bg-surface-sunken/70 border border-border/70 mb-4">
            <div className="flex items-baseline justify-between mb-3">
              <div>
                <span className="kpi-value text-2xl sm:text-3xl text-foreground">
                  {today.present}
                </span>
                <span className="text-xs text-text-muted ml-1.5 tabular-nums">
                  / {today.total} present
                </span>
              </div>
              <span className="text-xs font-medium text-[var(--success-text)] tabular-nums">
                {presentPct}% Present
              </span>
            </div>

            <PartitionBar
              showLegend={false}
              segments={[
                {
                  id: "present",
                  label: "Present",
                  value: today.present,
                  colorVar: "var(--chart-3)",
                },
                {
                  id: "absent",
                  label: "Absent",
                  value: today.absent,
                  colorVar: "var(--chart-5)",
                },
              ]}
            />

            <div className="grid grid-cols-3 gap-2 mt-3.5 pt-3 border-t border-border text-center">
              <div>
                <span className="text-[10.5px] text-text-muted block uppercase tracking-wider font-medium">
                  Present
                </span>
                <span className="text-sm font-semibold text-[var(--success-text)] font-mono tabular-nums">
                  {today.present}
                </span>
              </div>
              <div>
                <span className="text-[10.5px] text-text-muted block uppercase tracking-wider font-medium">
                  Absent
                </span>
                <span className="text-sm font-semibold text-[var(--danger-text)] font-mono tabular-nums">
                  {today.absent}
                </span>
              </div>
              <div>
                <span className="text-[10.5px] text-text-muted block uppercase tracking-wider font-medium">
                  Recorded
                </span>
                <span className="text-sm font-semibold text-foreground font-mono tabular-nums">
                  {today.total}
                </span>
              </div>
            </div>
          </div>

          <div className="pt-2">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-medium text-text-secondary">
                Attendance Trend (%)
              </span>
              {attendanceTrend.length > 0 && (
                <span className="text-[11px] font-mono text-text-muted tabular-nums">
                  {attendanceTrend.length} days
                </span>
              )}
            </div>
            {attendanceTrend.length === 0 ? (
              <div className="h-32 flex items-center justify-center rounded-lg border border-dashed border-border text-xs text-text-muted">
                No attendance trend records in this period
              </div>
            ) : (
              <div className="h-36 w-full min-w-0">
                <ResponsiveContainer width="100%" height={144} minWidth={0}>
                  <AreaChart
                    data={attendanceTrend}
                    margin={{ top: 6, right: 6, left: -24, bottom: 0 }}
                  >
                    <defs>
                      <linearGradient id="attIndigoFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="var(--chart-1)" stopOpacity={0.24} />
                        <stop offset="95%" stopColor="var(--chart-1)" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid
                      stroke="var(--border)"
                      strokeDasharray="3 3"
                      vertical={false}
                    />
                    <XAxis
                      dataKey="formattedDate"
                      tick={CHART_AXIS_TICK}
                      tickLine={false}
                      axisLine={false}
                    />
                    <YAxis
                      domain={[0, 100]}
                      tick={CHART_AXIS_TICK}
                      tickLine={false}
                      axisLine={false}
                      ticks={[0, 50, 100]}
                    />
                    <RechartsTooltip
                      cursor={CHART_LINE_CURSOR}
                      contentStyle={CHART_TOOLTIP_STYLE}
                      itemStyle={CHART_TOOLTIP_ITEM_STYLE}
                      labelStyle={CHART_TOOLTIP_LABEL_STYLE}
                      formatter={(val) => [`${val ?? 0}%`, "Attendance"]}
                    />
                    <Area
                      type="monotone"
                      dataKey="rate"
                      stroke="var(--chart-1)"
                      strokeWidth={2}
                      fill="url(#attIndigoFill)"
                      isAnimationActive={!prefersReducedMotion}
                      activeDot={{
                        r: 4,
                        fill: "var(--chart-1)",
                        stroke: "var(--card)",
                        strokeWidth: 2,
                      }}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        </div>

        {(canTakeAttendance || canViewAttendanceReport) && (
          <div className="pt-3.5 mt-4 border-t border-border flex items-center justify-between gap-2">
            {canTakeAttendance && (
              <Button variant="outline" size="xs" asChild className="h-8 gap-1.5">
                <Link href="/attendance?tab=manual">
                  Take Attendance{" "}
                  <ArrowRight className="size-3.5" strokeWidth={1.75} />
                </Link>
              </Button>
            )}
            {canViewAttendanceReport && (
              <Button
                variant="ghost"
                size="xs"
                asChild
                className="h-8 text-text-secondary hover:text-foreground ml-auto"
              >
                <Link href="/attendance?tab=report">Attendance Report</Link>
              </Button>
            )}
          </div>
        )}
      </section>

      <section
        aria-label="Class-wise Attendance Breakdown"
        className="lg:col-span-6 bg-card rounded-xl border border-border p-5 sm:p-6 shadow-[var(--shadow-card)] flex flex-col justify-between"
      >
        <div>
          <div className="flex items-center justify-between gap-3 mb-4 pb-3 border-b border-border">
            <h3 className="text-[15px] font-semibold text-foreground">
              Class-wise Attendance
            </h3>
            {lowAttendanceClasses.length > 0 && (
              <Badge variant="warning" className="text-[11px] gap-1">
                <AlertTriangle className="size-3" strokeWidth={1.75} />
                {lowAttendanceClasses.length} Below 75%
              </Badge>
            )}
          </div>

          <div className="divide-y divide-border">
            {classAttendance.length === 0 ? (
              <div className="py-12 text-center text-sm text-text-muted">
                No class attendance recorded for this period
              </div>
            ) : (
              classAttendance.map((c) => {
                const isLow = c.rate < 75;
                return (
                  <button
                    key={c.className}
                    type="button"
                    onClick={() => onClassClick && onClassClick(c.className)}
                    className={`w-full text-left flex items-center gap-3 px-2.5 py-2.5 min-h-[46px] rounded-lg transition-colors cursor-pointer hover:bg-surface-hover ${
                      isLow ? "bg-[var(--warning-bg)]/45" : ""
                    }`}
                  >
                    <div className="w-28 sm:w-32 shrink-0">
                      <p className="text-[13.5px] font-medium text-foreground truncate">
                        {c.className}
                      </p>
                      <p className="text-[11.5px] text-text-muted tabular-nums">
                        {c.present}/{c.total} present
                      </p>
                    </div>

                    <div className="flex-1 h-2 rounded-full bg-surface-sunken overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${Math.max(c.rate, 3)}%`,
                          backgroundColor: isLow
                            ? "var(--chart-4)"
                            : c.rate >= 85
                              ? "var(--chart-3)"
                              : "var(--chart-1)",
                        }}
                      />
                    </div>

                    <span
                      className={`text-[13.5px] font-semibold font-mono w-12 text-right tabular-nums ${
                        isLow ? "text-[var(--warning-text)]" : "text-foreground"
                      }`}
                    >
                      {c.rate}%
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>

        <div className="pt-3.5 mt-4 border-t border-border flex items-center justify-between text-[13px] text-text-muted">
          <span className="tabular-nums font-medium">
            {classAttendance.length} Active Classes
          </span>
          {canTakeAttendance && (
            <Link
              href="/attendance"
              className="font-medium text-primary hover:underline inline-flex items-center gap-1"
            >
              Full Register{" "}
              <ArrowRight className="size-3.5" strokeWidth={1.75} />
            </Link>
          )}
        </div>
      </section>
    </div>
  );
}
