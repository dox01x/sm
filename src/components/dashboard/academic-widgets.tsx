"use client";

import { useSyncExternalStore } from "react";
import Link from "next/link";
import { useReducedMotion } from "framer-motion";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RechartsTooltip,
} from "recharts";
import {
  Clock,
  ArrowRight,
  Bell,
  UserPlus,
  Receipt,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { isNavItemVisible, isValidRole } from "@/lib/rbac";
import {
  CHART_AXIS_TICK,
  CHART_BAR_CURSOR,
  CHART_TOOLTIP_STYLE,
  CHART_TOOLTIP_ITEM_STYLE,
  CHART_TOOLTIP_LABEL_STYLE,
} from "./chart-tooltip";
import type {
  ActivityItem,
  UpcomingExamItem,
  GpaDistributionItem,
} from "./types";

interface Props {
  role?: string;
  totalExams: number;
  upcomingExams: UpcomingExamItem[];
  totalResultsPublished: number;
  gpaDistribution: GpaDistributionItem[];
  configuredSubjectsCount: number;
  activity?: ActivityItem[];
}

const emptySubscribe = () => () => {};

const FALLBACK_GRADE_COLORS: Record<string, string> = {
  "A+": "var(--chart-1)",
  A: "var(--chart-3)",
  "A-": "var(--chart-2)",
  B: "var(--chart-6)",
  C: "var(--chart-7)",
  D: "var(--chart-4)",
  F: "var(--chart-5)",
};

export function AcademicWidgets({
  role = "admin",
  totalExams,
  upcomingExams,
  totalResultsPublished,
  gpaDistribution,
  configuredSubjectsCount,
  activity = [],
}: Props) {
  const mounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );

  const prefersReducedMotion = useReducedMotion();
  const validRole = isValidRole(role) ? role : null;
  const canViewRoutines = Boolean(
    validRole && isNavItemVisible(validRole, "/administration/exam-schedule")
  );
  const canViewMarks = Boolean(
    validRole && isNavItemVisible(validRole, "/marks")
  );
  const canViewResults = Boolean(
    validRole && isNavItemVisible(validRole, "/results")
  );

  const getActivityHref = (item: ActivityItem): string | null => {
    const candidate =
      item.href ||
      (item.type === "notice"
        ? "/administration/notice"
        : item.type === "payment"
          ? "/finance/payments"
          : "/students");
    const basePath = candidate.split("?")[0];
    return validRole && isNavItemVisible(validRole, basePath)
      ? candidate
      : null;
  };

  const getActivityTypeLabel = (type: ActivityItem["type"]): string => {
    if (type === "notice") return "Notice";
    if (type === "payment") return "Payment";
    return "Admission";
  };

  return (
    <div className="space-y-5">
      <section
        aria-label="Recent Notices and Upcoming Schedule"
        className="bg-card rounded-xl border border-border p-5 sm:p-6 shadow-[var(--shadow-card)]"
      >
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 divide-y md:divide-y-0 md:divide-x divide-border">
          <div className="min-w-0 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between gap-2 mb-3 pb-3 border-b border-border">
                <h3 className="text-[15px] font-semibold text-foreground">
                  Recent Notices &amp; Activity
                </h3>
                {validRole &&
                  isNavItemVisible(validRole, "/administration/notice") && (
                    <Button
                      variant="ghost"
                      size="xs"
                      asChild
                      className="h-7.5 gap-1 text-xs shrink-0"
                    >
                      <Link href="/administration/notice">
                        Notices{" "}
                        <ArrowRight className="size-3.5" strokeWidth={1.75} />
                      </Link>
                    </Button>
                  )}
              </div>

              {activity.length === 0 ? (
                <div className="py-8 text-center text-sm text-text-muted">
                  No recent notices or activity
                </div>
              ) : (
                <div className="divide-y divide-border">
                  {activity.slice(0, 5).map((item) => {
                    const href = getActivityHref(item);
                    const ItemIcon =
                      item.type === "notice"
                        ? Bell
                        : item.type === "payment"
                          ? Receipt
                          : UserPlus;

                    const inner = (
                      <div className="flex items-start gap-2.5 py-2.5 min-w-0">
                        <ItemIcon
                          className="size-4 shrink-0 text-text-muted mt-0.5"
                          strokeWidth={1.75}
                        />
                        <div className="min-w-0 flex-1 space-y-1">
                          <p className="text-[13px] font-medium text-foreground leading-snug line-clamp-2">
                            {item.description || item.title}
                          </p>
                          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-[11.5px] text-text-muted">
                            <span className="truncate">{item.title}</span>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <span className="tabular-nums font-mono">
                                {item.formattedTime}
                              </span>
                              <Badge
                                variant={item.badgeVariant ?? "default"}
                                dot
                                className="text-[10.5px] px-1.5 py-0 h-5"
                              >
                                {getActivityTypeLabel(item.type)}
                              </Badge>
                            </div>
                          </div>
                        </div>
                      </div>
                    );

                    return href ? (
                      <Link
                        key={item.id}
                        href={href}
                        className="block rounded-lg px-1.5 hover:bg-surface-hover transition-colors"
                      >
                        {inner}
                      </Link>
                    ) : (
                      <div key={item.id} className="px-1.5">
                        {inner}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          <div className="min-w-0 pt-5 md:pt-0 md:pl-6 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between gap-2 mb-3 pb-3 border-b border-border">
                <h3 className="text-[15px] font-semibold text-foreground">
                  Upcoming Schedule
                </h3>
                {canViewRoutines && (
                  <Button
                    variant="ghost"
                    size="xs"
                    asChild
                    className="h-7.5 gap-1 text-xs shrink-0"
                  >
                    <Link href="/administration/exam-schedule">
                      Routines{" "}
                      <ArrowRight className="size-3.5" strokeWidth={1.75} />
                    </Link>
                  </Button>
                )}
              </div>

              {upcomingExams.length === 0 ? (
                <div className="py-8 text-center text-sm text-text-muted">
                  No upcoming exams scheduled
                </div>
              ) : (
                <div className="divide-y divide-border">
                  {upcomingExams.slice(0, 5).map((e, i) => (
                    <div
                      key={`${e.date}-${e.className}-${e.subject}-${i}`}
                      className="flex items-center justify-between gap-3 py-2.5 min-w-0"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-[13px] font-medium text-foreground truncate">
                          {e.subject}
                        </p>
                        <div className="flex items-center gap-1.5 mt-0.5 text-[11.5px] text-text-muted tabular-nums font-mono">
                          <Clock className="size-3 shrink-0" strokeWidth={1.75} />
                          <span>{e.formattedDate}</span>
                          {e.time && <span>· {e.time}</span>}
                        </div>
                      </div>
                      <Badge variant="outline" className="text-[11px] shrink-0">
                        {e.className}
                      </Badge>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="pt-3 mt-3 border-t border-border flex items-center justify-between gap-2 text-[12.5px] text-text-muted tabular-nums">
              <span className="truncate">
                {totalExams} Exams · {configuredSubjectsCount} Subjects
              </span>
              {canViewMarks && (
                <Link
                  href="/marks"
                  className="font-medium text-primary hover:underline inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                >
                  Marks Entry{" "}
                  <ArrowRight className="size-3.5 shrink-0" strokeWidth={1.75} />
                </Link>
              )}
            </div>
          </div>
        </div>
      </section>

      <section
        aria-label="Academic Grade Distribution"
        className="bg-card rounded-xl border border-border p-5 sm:p-6 shadow-[var(--shadow-card)] flex flex-col justify-between"
      >
        <div className="flex items-center justify-between gap-2 mb-4 pb-3 border-b border-border">
          <h3 className="text-[15px] font-semibold text-foreground">
            Grade Distribution
          </h3>
          <div className="flex items-center gap-2">
            <Badge variant="neutral" className="text-[11px] tabular-nums">
              {totalResultsPublished} Records
            </Badge>
            {canViewResults && (
              <Button variant="ghost" size="xs" asChild className="h-7.5 gap-1 text-xs">
                <Link href="/results">
                  Results <ArrowRight className="size-3.5" strokeWidth={1.75} />
                </Link>
              </Button>
            )}
          </div>
        </div>

        {totalResultsPublished === 0 ? (
          <div className="py-10 text-center text-sm text-text-muted">
            No published result records yet
          </div>
        ) : !mounted ? (
          <Skeleton className="h-48 w-full rounded-lg" />
        ) : (
          <div className="h-48 w-full min-w-0">
            <ResponsiveContainer width="100%" height={192} minWidth={0}>
              <BarChart
                data={gpaDistribution}
                margin={{ top: 8, right: 8, left: -20, bottom: 0 }}
              >
                <CartesianGrid
                  stroke="var(--border)"
                  strokeDasharray="3 3"
                  vertical={false}
                />
                <XAxis
                  dataKey="grade"
                  tick={CHART_AXIS_TICK}
                  tickLine={false}
                  axisLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={CHART_AXIS_TICK}
                  tickLine={false}
                  axisLine={false}
                />
                <RechartsTooltip
                  cursor={CHART_BAR_CURSOR}
                  contentStyle={CHART_TOOLTIP_STYLE}
                  itemStyle={CHART_TOOLTIP_ITEM_STYLE}
                  labelStyle={CHART_TOOLTIP_LABEL_STYLE}
                  formatter={(value) => [value ?? 0, "Students"]}
                />
                <Bar
                  dataKey="count"
                  radius={[6, 6, 0, 0]}
                  isAnimationActive={!prefersReducedMotion}
                >
                  {gpaDistribution.map((entry) => (
                    <Cell
                      key={entry.grade}
                      fill={
                        entry.color && !entry.color.startsWith("#1E293B")
                          ? entry.color
                          : FALLBACK_GRADE_COLORS[entry.grade] || "var(--chart-1)"
                      }
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </section>
    </div>
  );
}
