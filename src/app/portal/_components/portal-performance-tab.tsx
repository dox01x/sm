"use client";

import { useState } from "react";
import { BarChart3, Table2, TrendingUp } from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { CHART_AXIS_TICK, CHART_TOOLTIP_STYLE } from "@/components/dashboard/chart-tooltip";
import type {
  PortalPerformanceItem,
  PortalSubjectPerformance,
} from "@/lib/portal/types";

interface PortalPerformanceTabProps {
  overallGpa: number | null;
  attendanceRate: number;
  gpaProgression: PortalPerformanceItem[];
  subjectPerformance: PortalSubjectPerformance[];
}

/**
 * Academic performance analytics with cumulative summary band,
 * switchable GPA progression chart/table, and subject strength breakdown.
 */
export function PortalPerformanceTab({
  overallGpa,
  attendanceRate,
  gpaProgression,
  subjectPerformance,
}: PortalPerformanceTabProps) {
  const [viewMode, setViewMode] = useState<"chart" | "table">("chart");

  return (
    <div className="space-y-5">
      {/* 3-Column Standing Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-12 bg-card border border-border rounded-xl shadow-[var(--shadow-card)] overflow-hidden">
        <div className="sm:col-span-5 p-4 sm:p-5 border-b sm:border-b-0 sm:border-r border-border">
          <span className="text-[11px] font-mono font-medium text-text-muted uppercase tracking-[0.05em]">
            Academic Standing
          </span>
          <p className="text-lg sm:text-xl font-semibold text-foreground mt-1.5">
            {overallGpa && overallGpa >= 4.5
              ? "Distinction / Top Tier"
              : overallGpa && overallGpa >= 3.5
                ? "Good Standing"
                : "Satisfactory Progress"}
          </p>
          <span className="text-xs text-text-secondary mt-0.5 block">
            Official Term Evaluation
          </span>
        </div>

        <div className="sm:col-span-4 p-4 sm:p-5 border-b sm:border-b-0 sm:border-r border-border">
          <span className="text-[11px] font-mono font-medium text-text-muted uppercase tracking-[0.05em]">
            Cumulative GPA
          </span>
          <p className="kpi-value text-2xl font-mono text-primary mt-1.5">
            {overallGpa ? `${overallGpa.toFixed(2)} GPA` : "N/A"}
          </p>
          <span className="text-xs text-text-secondary mt-0.5 block">
            5.00 Maximum Point Scale
          </span>
        </div>

        <div className="sm:col-span-3 p-4 sm:p-5">
          <span className="text-[11px] font-mono font-medium text-text-muted uppercase tracking-[0.05em]">
            Attendance
          </span>
          <p className="kpi-value text-2xl font-mono text-[var(--success-text)] mt-1.5">
            {attendanceRate}%
          </p>
          <span className="text-xs text-text-secondary mt-0.5 block">
            Classroom presence
          </span>
        </div>
      </div>

      {/* GPA Progression Chart / Table Switcher */}
      {gpaProgression.length > 0 && (
        <section className="bg-card border border-border rounded-xl shadow-[var(--shadow-card)] overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-border bg-surface-sunken/35 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-foreground">
                GPA Progression Across Examinations
              </h3>
              <p className="text-xs text-text-secondary mt-0.5">
                Track term-over-term grade point average and score percentage.
              </p>
            </div>

            <div className="inline-flex items-center rounded-lg border border-border bg-background p-0.5 self-start sm:self-auto">
              <button
                type="button"
                onClick={() => setViewMode("chart")}
                className={`inline-flex items-center gap-1.5 h-8 px-3 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                  viewMode === "chart"
                    ? "bg-primary text-primary-foreground"
                    : "text-text-secondary hover:text-foreground"
                }`}
              >
                <BarChart3 className="size-3.5" />
                Chart
              </button>
              <button
                type="button"
                onClick={() => setViewMode("table")}
                className={`inline-flex items-center gap-1.5 h-8 px-3 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                  viewMode === "table"
                    ? "bg-primary text-primary-foreground"
                    : "text-text-secondary hover:text-foreground"
                }`}
              >
                <Table2 className="size-3.5" />
                Table
              </button>
            </div>
          </div>

          <div className="p-4 sm:p-5">
            {viewMode === "chart" ? (
              <div className="h-[240px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart
                    data={gpaProgression}
                    margin={{ top: 8, right: 12, left: -12, bottom: 0 }}
                  >
                    <defs>
                      <linearGradient id="portalGpaFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="var(--chart-1)" stopOpacity={0.28} />
                        <stop offset="95%" stopColor="var(--chart-1)" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid
                      strokeDasharray="3 3"
                      stroke="var(--border)"
                      vertical={false}
                    />
                    <XAxis
                      dataKey="examName"
                      tick={CHART_AXIS_TICK}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      domain={[0, 5]}
                      tick={CHART_AXIS_TICK}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      contentStyle={CHART_TOOLTIP_STYLE}
                      formatter={(value) => [
                        typeof value === "number" ? value.toFixed(2) : String(value ?? ""),
                        "GPA",
                      ]}
                    />
                    <Area
                      type="monotone"
                      dataKey="gpa"
                      stroke="var(--chart-1)"
                      strokeWidth={2.25}
                      fill="url(#portalGpaFill)"
                      activeDot={{ r: 5, fill: "var(--chart-1)" }}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left border-collapse">
                  <thead>
                    <tr className="border-b border-border bg-surface-sunken/60 text-text-secondary font-medium uppercase tracking-[0.04em]">
                      <th className="py-2.5 px-3">Examination</th>
                      <th className="py-2.5 px-3 text-center">Term</th>
                      <th className="py-2.5 px-3 text-center">Total Marks</th>
                      <th className="py-2.5 px-3 text-center">Percentage</th>
                      <th className="py-2.5 px-3 text-center">Grade</th>
                      <th className="py-2.5 px-3 text-right">GPA</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {gpaProgression.map((item) => (
                      <tr key={item.examId} className="hover:bg-surface-hover h-11">
                        <td className="py-2 px-3 font-medium text-foreground">
                          {item.examName}
                        </td>
                        <td className="py-2 px-3 text-center font-mono text-text-secondary">
                          {item.term ? `Term ${item.term}` : "—"}
                        </td>
                        <td className="py-2 px-3 text-center font-mono tabular-nums">
                          {item.totalMarks} / {item.totalFullMarks}
                        </td>
                        <td className="py-2 px-3 text-center font-mono tabular-nums">
                          {item.percentage.toFixed(1)}%
                        </td>
                        <td className="py-2 px-3 text-center">
                          <Badge variant="neutral" className="font-mono text-[10.5px]">
                            {item.grade}
                          </Badge>
                        </td>
                        <td className="py-2 px-3 text-right font-mono font-semibold text-primary tabular-nums">
                          {item.gpa.toFixed(2)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Subject Strengths & Focus Areas */}
      {subjectPerformance.length > 0 ? (
        <section className="bg-card border border-border rounded-xl shadow-[var(--shadow-card)] p-4 sm:p-6 space-y-4">
          <div>
            <h3 className="text-base font-semibold text-foreground">
              Subject Strengths &amp; Focus Areas
            </h3>
            <p className="text-xs text-text-secondary mt-0.5">
              Evaluation based on marks obtained in published term examinations.
            </p>
          </div>

          <div className="space-y-3.5 pt-1">
            {subjectPerformance.map((subj) => (
              <div key={subj.subjectName} className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-[13.5px] text-foreground">
                      {subj.subjectName}
                    </span>
                    <Badge
                      variant={
                        subj.status === "strength"
                          ? "success"
                          : subj.status === "needs_improvement"
                            ? "destructive"
                            : "neutral"
                      }
                      className="text-[10px] font-mono uppercase h-5 px-1.5"
                    >
                      {subj.status === "strength"
                        ? "Strength"
                        : subj.status === "needs_improvement"
                          ? "Needs Focus"
                          : "Solid"}
                    </Badge>
                  </div>
                  <span className="font-mono font-semibold text-foreground tabular-nums">
                    {subj.averagePercentage}%
                  </span>
                </div>
                <div className="w-full bg-surface-sunken rounded-full h-2 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      subj.status === "strength"
                        ? "bg-[var(--success)]"
                        : subj.status === "needs_improvement"
                          ? "bg-[var(--danger)]"
                          : "bg-primary"
                    }`}
                    style={{
                      width: `${Math.min(100, Math.max(5, subj.averagePercentage))}%`,
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : (
        gpaProgression.length === 0 && (
          <EmptyState
            icons={[TrendingUp]}
            title="No Performance Data Yet"
            description="Term GPA trends and subject analytics will appear here once published examinations are available."
          />
        )
      )}
    </div>
  );
}
