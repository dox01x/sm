"use client";

import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useReducedMotion } from "@/lib/hooks/use-reduced-motion";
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
  DashboardChartTooltip,
} from "./chart-tooltip";
import { DASH_CARD, DASH_LINK, DASH_SECTION_TITLE } from "./dashboard-chrome";
import type {
  ActivityItem,
  GpaDistributionItem,
  PendingLeaveItem,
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
  pendingLeaves?: PendingLeaveItem[];
  activity: ActivityItem[];
}

const emptySubscribe = () => () => {};

/**
 * Restrained single-accent grade palette:
 * Primary Indigo leads for distinction grades (A+, A), neutral slate steps hold
 * mid-tier passing grades, and semantic red highlights failing results (F).
 */
function resolveGradeBarFill(grade: string): string {
  switch (grade) {
    case "A+":
      return "var(--chart-1)";
    case "A":
      return "var(--primary-soft)";
    case "F":
      return "var(--chart-5)";
    default:
      return "var(--chart-8)";
  }
}

interface GradeTooltipPayload {
  payload?: GpaDistributionItem;
}

function GradeDistributionTooltip({
  active,
  payload,
  total,
}: {
  active?: boolean;
  payload?: GradeTooltipPayload[];
  total: number;
}) {
  if (!active || !payload || payload.length === 0) return null;
  const entry = payload[0]?.payload;
  if (!entry) return null;
  const pct = total > 0 ? Math.round((entry.count / total) * 100) : 0;

  return (
    <DashboardChartTooltip
      title={`Grade ${entry.grade}`}
      rows={[
        {
          label: "Students",
          value: entry.count.toLocaleString(),
          color: resolveGradeBarFill(entry.grade),
        },
        {
          label: "Share",
          value: `${pct}%`,
        },
      ]}
    />
  );
}

export function InstitutionalPulseRow({
  role,
  totalExams,
  upcomingExams,
  totalResultsPublished,
  passRate,
  gpaDistribution,
  configuredSubjectsCount,
  publishedNotices,
  pendingLeaves = [],
  activity,
}: InstitutionalPulseRowProps) {
  const mounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
  const prefersReducedMotion = useReducedMotion();

  const hasLeaves =
    (role === "super_admin" || role === "admin") && pendingLeaves.length > 0;
  const [feedTab, setFeedTab] = useState<"notices" | "activity" | "leaves">(
    publishedNotices.length > 0 ? "notices" : "activity"
  );

  const validRole = isValidRole(role) ? role : null;
  const canViewResults = !validRole || isNavItemVisible(validRole, "/results");
  const canViewRoutines =
    !validRole || isNavItemVisible(validRole, "/administration/exam-schedule");
  const canViewMarks = !validRole || isNavItemVisible(validRole, "/marks");
  const canViewNotices =
    !validRole || isNavItemVisible(validRole, "/administration/notice");
  const canViewLeaves =
    !validRole || isNavItemVisible(validRole, "/administration/teacher-shift");
  const canViewAdministration =
    !validRole || isNavItemVisible(validRole, "/administration");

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
      {/* 1. Grade Distribution (Asymmetrical 5-col lead) */}
      <section
        aria-label="Published grade distribution"
        className={cn(
          DASH_CARD,
          "xl:col-span-5 p-4 sm:p-6 flex flex-col justify-between"
        )}
      >
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3.5 mb-4 border-b border-border">
            <h2 className={DASH_SECTION_TITLE}>Grade distribution</h2>
            <div className="flex items-center gap-2 shrink-0">
              {passRate !== null && passRate !== undefined && (
                <Badge variant="success" className="tabular-nums">
                  {passRate}% pass
                </Badge>
              )}
              <span className="text-[13px] text-text-muted tabular-nums">
                {totalResultsPublished.toLocaleString()} results
              </span>
            </div>
          </div>

          {totalResultsPublished === 0 ? (
            <div className="h-52 flex flex-col items-center justify-center gap-1 text-center">
              <p className="text-[14px] font-medium text-foreground">
                No published results yet
              </p>
              <p className="text-[13px] text-text-muted">
                Grade bars appear once exam results are published.
              </p>
            </div>
          ) : !mounted ? (
            <Skeleton className="h-52 w-full rounded-xl" />
          ) : (
            <div className="h-52 w-full min-w-0">
              <ResponsiveContainer width="100%" height={208} minWidth={0}>
                <BarChart
                  data={gpaDistribution}
                  margin={{ top: 8, right: 6, left: 0, bottom: 0 }}
                  barCategoryGap="24%"
                >
                  <CartesianGrid
                    stroke="var(--border)"
                    strokeOpacity={0.55}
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
                    content={
                      <GradeDistributionTooltip total={totalResultsPublished} />
                    }
                  />
                  <Bar
                    dataKey="count"
                    radius={[5, 5, 0, 0]}
                    isAnimationActive={!prefersReducedMotion}
                  >
                    {gpaDistribution.map((entry) => (
                      <Cell
                        key={entry.grade}
                        fill={resolveGradeBarFill(entry.grade)}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="pt-3.5 mt-4 border-t border-border flex flex-wrap items-center justify-between gap-2 text-[13px]">
          <span className="text-text-muted tabular-nums">
            {totalExams} exam{totalExams === 1 ? "" : "s"} ·{" "}
            {configuredSubjectsCount} subject
            {configuredSubjectsCount === 1 ? "" : "s"}
          </span>
          {canViewResults && (
            <Link
              href="/results"
              className={cn(DASH_LINK, "whitespace-nowrap shrink-0")}
            >
              Results
            </Link>
          )}
        </div>
      </section>

      {/* 2. Upcoming Examination Schedule (3-col agenda) */}
      <section
        aria-label="Upcoming examination schedule"
        className={cn(
          DASH_CARD,
          "xl:col-span-3 p-4 sm:p-6 flex flex-col justify-between"
        )}
      >
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3.5 mb-3 border-b border-border">
            <h2 className={DASH_SECTION_TITLE}>Upcoming exams</h2>
            {canViewRoutines && (
              <Link
                href="/exams?tab=schedule"
                className={cn(DASH_LINK, "whitespace-nowrap shrink-0")}
              >
                Schedule
              </Link>
            )}
          </div>

          {upcomingExams.length === 0 ? (
            <div className="py-14 text-center space-y-1">
              <p className="text-[14px] font-medium text-foreground">
                No exams scheduled
              </p>
              <p className="text-[13px] text-text-muted">
                Upcoming papers appear here automatically.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-border">
              {upcomingExams.slice(0, 5).map((e, i) => (
                <div
                  key={`${e.date}-${e.className}-${e.subject}-${i}`}
                  className="flex items-start justify-between gap-3 py-2.5 min-w-0"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-[14px] font-medium text-foreground truncate">
                      {e.subject}
                    </p>
                    <p className="text-[12.5px] text-text-muted mt-0.5 truncate">
                      {e.className}
                    </p>
                  </div>
                  <div className="text-right shrink-0 tabular-nums">
                    <p className="text-[13px] font-semibold text-foreground whitespace-nowrap">
                      {e.formattedDate}
                    </p>
                    {e.time && (
                      <p className="inline-flex items-center gap-1 text-[13px] text-text-muted mt-0.5 whitespace-nowrap">
                        <Clock className="size-3" strokeWidth={1.75} />
                        <span>{e.time}</span>
                      </p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="pt-3.5 mt-4 border-t border-border flex flex-wrap items-center justify-between gap-2 text-[13px]">
          <span className="text-text-muted tabular-nums">
            {upcomingExams.length} scheduled
          </span>
          {canViewMarks && (
            <Link
              href="/marks"
              className={cn(DASH_LINK, "whitespace-nowrap shrink-0")}
            >
              Enter marks
            </Link>
          )}
        </div>
      </section>

      {/* 3. Published Notices, Activity & Leave Requests (4-col feed) */}
      <section
        aria-label="Notices and recent activity"
        className={cn(
          DASH_CARD,
          "md:col-span-2 xl:col-span-4 p-4 sm:p-6 flex flex-col justify-between"
        )}
      >
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3.5 mb-3 border-b border-border">
            <div
              role="tablist"
              aria-label="Campus updates"
              className="flex items-center gap-4 -mb-3.5"
            >
              <button
                type="button"
                role="tab"
                aria-selected={feedTab === "notices"}
                onClick={() => setFeedTab("notices")}
                className={cn(
                  "relative pb-3.5 pt-0.5 text-[14px] transition-colors cursor-pointer whitespace-nowrap min-h-11 sm:min-h-0 flex items-center",
                  feedTab === "notices"
                    ? "font-semibold text-foreground after:absolute after:inset-x-0 after:bottom-0 after:h-[2px] after:bg-primary after:rounded-full"
                    : "font-medium text-text-muted hover:text-foreground"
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
                  "relative pb-3.5 pt-0.5 text-[14px] transition-colors cursor-pointer whitespace-nowrap min-h-11 sm:min-h-0 flex items-center",
                  feedTab === "activity"
                    ? "font-semibold text-foreground after:absolute after:inset-x-0 after:bottom-0 after:h-[2px] after:bg-primary after:rounded-full"
                    : "font-medium text-text-muted hover:text-foreground"
                )}
              >
                Activity
              </button>
              {hasLeaves && (
                <button
                  type="button"
                  role="tab"
                  aria-selected={feedTab === "leaves"}
                  onClick={() => setFeedTab("leaves")}
                  className={cn(
                    "relative pb-3.5 pt-0.5 text-[14px] transition-colors cursor-pointer whitespace-nowrap min-h-11 sm:min-h-0 flex items-center gap-1.5 tabular-nums",
                    feedTab === "leaves"
                      ? "font-semibold text-foreground after:absolute after:inset-x-0 after:bottom-0 after:h-[2px] after:bg-primary after:rounded-full"
                      : "font-medium text-text-muted hover:text-foreground"
                  )}
                >
                  <span>Leaves</span>
                  <span className="text-[13px] text-[var(--warning-text)] font-semibold">
                    {pendingLeaves.length}
                  </span>
                </button>
              )}
            </div>

            {canViewNotices && feedTab === "notices" && (
              <Link
                href="/administration/notice"
                className={cn(DASH_LINK, "whitespace-nowrap shrink-0")}
              >
                Notice board
              </Link>
            )}
            {canViewLeaves && feedTab === "leaves" && (
              <Link
                href="/administration/teacher-shift"
                className={cn(DASH_LINK, "whitespace-nowrap shrink-0")}
              >
                Review
              </Link>
            )}
          </div>

          {feedTab === "notices" ? (
            publishedNotices.length === 0 ? (
              <div className="py-14 text-center text-[14px] text-text-muted">
                No published notices yet.
              </div>
            ) : (
              <div className="divide-y divide-border">
                {publishedNotices.slice(0, 5).map((n) => {
                  const isUrgent =
                    n.priority === "urgent" || n.priority === "high";
                  const inner = (
                    <div className="py-2.5 flex items-start justify-between gap-3 min-w-0">
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <p
                          lang={hasBengaliScript(n.title) ? "bn" : undefined}
                          className={cn(
                            "text-[14px] font-medium text-foreground leading-snug line-clamp-2",
                            hasBengaliScript(n.title) && "font-bengali"
                          )}
                        >
                          {n.title}
                        </p>
                        <p className="text-[12.5px] text-text-muted tabular-nums">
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
                      className="block rounded-lg px-2 -mx-2 hover:bg-[var(--primary-pale)] dark:hover:bg-[var(--accent)] transition-colors"
                    >
                      {inner}
                    </Link>
                  ) : (
                    <div key={n.id}>{inner}</div>
                  );
                })}
              </div>
            )
          ) : feedTab === "leaves" && hasLeaves ? (
            <div className="divide-y divide-border">
              {pendingLeaves.map((leave) => (
                <div key={leave.id} className="py-2.5 space-y-0.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[14px] font-medium text-foreground truncate">
                      {leave.teacherName}
                    </p>
                    <span className="text-[12.5px] text-text-muted tabular-nums shrink-0">
                      {leave.startDate} – {leave.endDate}
                    </span>
                  </div>
                  <p className="text-[13px] text-text-secondary line-clamp-1">
                    {leave.reason}
                  </p>
                </div>
              ))}
            </div>
          ) : activity.length === 0 ? (
            <div className="py-14 text-center text-[14px] text-text-muted">
              No recent activity.
            </div>
          ) : (
            <div className="divide-y divide-border">
              {activity.slice(0, 5).map((item) => {
                const href = getActivityHref(item);
                const inner = (
                  <div className="py-2.5 min-w-0 space-y-0.5">
                    <p className="text-[13.5px] font-medium text-foreground leading-snug line-clamp-2">
                      {item.description || item.title}
                    </p>
                    <div className="flex items-center justify-between gap-2 text-[12.5px] text-text-muted tabular-nums">
                      <span className="truncate">{item.title}</span>
                      <span className="shrink-0">{item.formattedTime}</span>
                    </div>
                  </div>
                );
                return href ? (
                  <Link
                    key={item.id}
                    href={href}
                    className="block rounded-lg px-2 -mx-2 hover:bg-[var(--primary-pale)] dark:hover:bg-[var(--accent)] transition-colors"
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

        <div className="pt-3.5 mt-4 border-t border-border flex flex-wrap items-center justify-between gap-2 text-[13px]">
          <span className="text-text-muted tabular-nums">
            {feedTab === "notices"
              ? `${publishedNotices.length} notice${publishedNotices.length === 1 ? "" : "s"}`
              : feedTab === "leaves"
                ? `${pendingLeaves.length} pending request${pendingLeaves.length === 1 ? "" : "s"}`
                : `${activity.length} update${activity.length === 1 ? "" : "s"}`}
          </span>
          <Link
            href={canViewAdministration ? "/administration" : "/administration/calendar"}
            className={cn(DASH_LINK, "whitespace-nowrap shrink-0")}
          >
            {canViewAdministration ? "Administration" : "Calendar"}
          </Link>
        </div>
      </section>
    </div>
  );
}
