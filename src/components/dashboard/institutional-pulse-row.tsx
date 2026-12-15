"use client";

import { useState, useSyncExternalStore } from "react";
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
import { Clock } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { isNavItemVisible, isValidRole } from "@/lib/rbac";
import { cn, hasBengaliScript } from "@/lib/utils";
import {
  CHART_AXIS_TICK,
  CHART_BAR_CURSOR,
  CHART_TOOLTIP_STYLE,
  CHART_TOOLTIP_ITEM_STYLE,
  CHART_TOOLTIP_LABEL_STYLE,
} from "./chart-tooltip";
import { DASH_CARD, DASH_LINK, DASH_SECTION_TITLE } from "./dashboard-chrome";
import type {
  ActivityItem,
  GpaDistributionItem,
  PublishedNoticeItem,
  UpcomingExamItem,
} from "./types";

interface InstitutionalPulseRowProps {
  role: string;
  totalExams: number;
  upcomingExams: UpcomingExamItem[];
  totalResultsPublished: number;
  passRate?: number | null;
  gpaDistribution: GpaDistributionItem[];
  configuredSubjectsCount: number;
  publishedNotices: PublishedNoticeItem[];
  activity: ActivityItem[];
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

export function InstitutionalPulseRow({
  role,
  totalExams,
  upcomingExams,
  totalResultsPublished,
  passRate,
  gpaDistribution,
  configuredSubjectsCount,
  publishedNotices,
  activity,
}: InstitutionalPulseRowProps) {
  const mounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
  const prefersReducedMotion = useReducedMotion();
  const [feedTab, setFeedTab] = useState<"notices" | "activity">(
    publishedNotices.length > 0 ? "notices" : "activity"
  );

  const validRole = isValidRole(role) ? role : null;
  const canViewResults = !validRole || isNavItemVisible(validRole, "/results");
  const canViewRoutines =
    !validRole || isNavItemVisible(validRole, "/administration/exam-schedule");
  const canViewMarks = !validRole || isNavItemVisible(validRole, "/marks");
  const canViewNotices =
    !validRole || isNavItemVisible(validRole, "/administration/notice");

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

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-12 gap-5 items-stretch">
      {/* 1. Grade Distribution */}
      <section
        aria-label="Published grade distribution"
        className={`${DASH_CARD} xl:col-span-4 p-4 sm:p-6 flex flex-col justify-between`}
      >
        <div>
          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5 pb-3 mb-4 border-b border-border">
            <h2 className={DASH_SECTION_TITLE}>Grade distribution</h2>
            <div className="flex items-center gap-1.5 shrink-0">
              {passRate !== null && passRate !== undefined && (
                <Badge variant="success" className="tabular-nums">
                  {passRate}% pass
                </Badge>
              )}
              <Badge variant="neutral" className="tabular-nums">
                {totalResultsPublished}
              </Badge>
            </div>
          </div>

          {totalResultsPublished === 0 ? (
            <div className="h-48 flex items-center justify-center text-center text-[14px] text-text-muted">
              No published examination results yet.
            </div>
          ) : !mounted ? (
            <Skeleton className="h-48 w-full rounded-lg" />
          ) : (
            <div className="h-48 w-full min-w-0">
              <ResponsiveContainer width="100%" height={192} minWidth={0}>
                <BarChart
                  data={gpaDistribution}
                  margin={{ top: 8, right: 6, left: 0, bottom: 0 }}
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
                    width={32}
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
        </div>

        <div className="pt-3.5 mt-4 border-t border-border flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-[13.5px]">
          <span className="text-text-muted tabular-nums">
            {totalExams} exams · {configuredSubjectsCount} subject configs
          </span>
          {canViewResults && (
            <Link href="/results" className={cn(DASH_LINK, "whitespace-nowrap shrink-0")}>
              Results
            </Link>
          )}
        </div>
      </section>

      {/* 2. Upcoming Examination Schedule */}
      <section
        aria-label="Upcoming examination schedule"
        className={`${DASH_CARD} xl:col-span-4 p-4 sm:p-6 flex flex-col justify-between`}
      >
        <div>
          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5 pb-3 mb-3 border-b border-border">
            <h2 className={DASH_SECTION_TITLE}>Upcoming exams</h2>
            {canViewRoutines && (
              <Link href="/administration/exam-schedule" className={cn(DASH_LINK, "whitespace-nowrap shrink-0")}>
                Exam schedule
              </Link>
            )}
          </div>

          {upcomingExams.length === 0 ? (
            <div className="py-12 text-center text-[14px] text-text-muted">
              No upcoming examination papers scheduled.
            </div>
          ) : (
            <div className="divide-y divide-border">
              {upcomingExams.slice(0, 5).map((e, i) => (
                <div
                  key={`${e.date}-${e.className}-${e.subject}-${i}`}
                  className="flex items-center justify-between gap-3 py-2.5 min-w-0"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-[14px] font-medium text-foreground truncate">
                      {e.subject}
                    </p>
                    <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 mt-0.5 text-[13px] text-text-muted tabular-nums">
                      <Clock className="size-3.5 shrink-0" strokeWidth={1.75} />
                      <span>{e.formattedDate}</span>
                      {e.time && <span>· {e.time}</span>}
                    </div>
                  </div>
                  <Badge variant="outline" className="shrink-0 max-w-[120px] truncate">
                    {e.className}
                  </Badge>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="pt-3.5 mt-4 border-t border-border flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-[13.5px]">
          <span className="text-text-muted tabular-nums">
            {upcomingExams.length} scheduled ahead
          </span>
          {canViewMarks && (
            <Link href="/marks" className={cn(DASH_LINK, "whitespace-nowrap shrink-0")}>
              Enter marks
            </Link>
          )}
        </div>
      </section>

      {/* 3. Published Notices & Activity */}
      <section
        aria-label="Notices and recent activity"
        className={`${DASH_CARD} md:col-span-2 xl:col-span-4 p-4 sm:p-6 flex flex-col justify-between`}
      >
        <div>
          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5 pb-3 mb-3 border-b border-border">
            <div
              role="tablist"
              aria-label="Campus updates"
              className="inline-flex rounded-lg border border-border-strong bg-background p-0.5"
            >
              <button
                type="button"
                role="tab"
                aria-selected={feedTab === "notices"}
                onClick={() => setFeedTab("notices")}
                className={cn(
                  "px-3 sm:px-2.5 min-h-9 sm:min-h-7.5 rounded-md text-[13px] transition-colors cursor-pointer whitespace-nowrap",
                  feedTab === "notices"
                    ? "bg-primary text-primary-foreground font-semibold shadow-xs"
                    : "text-text-secondary hover:text-[var(--link)] hover:bg-[var(--primary-pale)] dark:hover:bg-[var(--accent)] font-medium"
                )}
              >
                Notices
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={feedTab === "activity"}
                onClick={() => setFeedTab("activity")}
                className={cn(
                  "px-3 sm:px-2.5 min-h-9 sm:min-h-7.5 rounded-md text-[13px] transition-colors cursor-pointer whitespace-nowrap",
                  feedTab === "activity"
                    ? "bg-primary text-primary-foreground font-semibold shadow-xs"
                    : "text-text-secondary hover:text-[var(--link)] hover:bg-[var(--primary-pale)] dark:hover:bg-[var(--accent)] font-medium"
                )}
              >
                Activity
              </button>
            </div>

            {canViewNotices && (
              <Link href="/administration/notice" className={cn(DASH_LINK, "whitespace-nowrap shrink-0")}>
                Notice board
              </Link>
            )}
          </div>

          {feedTab === "notices" ? (
            publishedNotices.length === 0 ? (
              <div className="py-12 text-center text-[14px] text-text-muted">
                No published notices yet.
              </div>
            ) : (
              <div className="divide-y divide-border">
                {publishedNotices.slice(0, 5).map((n) => {
                  const isUrgent = n.priority === "urgent" || n.priority === "high";
                  const inner = (
                    <div className="py-2.5 flex items-start justify-between gap-3 min-w-0">
                      <div className="min-w-0 flex-1 space-y-1">
                        <p
                          lang={hasBengaliScript(n.title) ? "bn" : undefined}
                          className={cn(
                            "text-[14px] font-medium text-foreground leading-snug line-clamp-2",
                            hasBengaliScript(n.title) && "font-bengali"
                          )}
                        >
                          {n.title}
                        </p>
                        <p className="text-[13px] text-text-muted tabular-nums">
                          {n.formattedDate}
                        </p>
                      </div>
                      {isUrgent && (
                        <Badge variant="destructive" className="shrink-0">
                          Urgent
                        </Badge>
                      )}
                    </div>
                  );
                  return canViewNotices ? (
                    <Link
                      key={n.id}
                      href="/administration/notice"
                      className="block rounded-lg px-1.5 -mx-1.5 hover:bg-[var(--primary-pale)] dark:hover:bg-[var(--accent)] transition-colors"
                    >
                      {inner}
                    </Link>
                  ) : (
                    <div key={n.id}>{inner}</div>
                  );
                })}
              </div>
            )
          ) : activity.length === 0 ? (
            <div className="py-12 text-center text-[14px] text-text-muted">
              No recent campus activity recorded.
            </div>
          ) : (
            <div className="divide-y divide-border">
              {activity.slice(0, 5).map((item) => {
                const href = getActivityHref(item);
                const inner = (
                  <div className="py-2.5 min-w-0 space-y-1">
                    <p className="text-[14px] font-medium text-foreground leading-snug line-clamp-2">
                      {item.description || item.title}
                    </p>
                    <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-[13px] text-text-muted tabular-nums">
                      <span>{item.title}</span>
                      <span>{item.formattedTime}</span>
                    </div>
                  </div>
                );
                return href ? (
                  <Link
                    key={item.id}
                    href={href}
                    className="block rounded-lg px-1.5 -mx-1.5 hover:bg-[var(--primary-pale)] dark:hover:bg-[var(--accent)] transition-colors"
                  >
                    {inner}
                  </Link>
                ) : (
                  <div key={item.id}>{inner}</div>
                );
              })}
            </div>
          )}
        </div>

        <div className="pt-3.5 mt-4 border-t border-border flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-[13.5px]">
          <span className="text-text-muted tabular-nums">
            {feedTab === "notices"
              ? `${publishedNotices.length} published notice${publishedNotices.length === 1 ? "" : "s"}`
              : `${activity.length} recent event${activity.length === 1 ? "" : "s"}`}
          </span>
          <Link href="/administration" className={cn(DASH_LINK, "whitespace-nowrap shrink-0")}>
            Administration
          </Link>
        </div>
      </section>
    </div>
  );
}
