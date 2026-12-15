"use client";

import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useReducedMotion } from "framer-motion";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  ReferenceLine,
  Tooltip as RechartsTooltip,
} from "recharts";
import { BarChart3, Table2 } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { PartitionBar } from "@/components/ui/stat-card-group";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { CHART_AXIS_TICK, CHART_TOOLTIP_STYLE } from "./chart-tooltip";
import { DASH_CARD, DASH_LINK, DASH_SECTION_TITLE } from "./dashboard-chrome";

interface CollectionTrendItem {
  date: string;
  formattedDate: string;
  cash: number;
  online: number;
  total: number;
}

interface AttendanceTrendItem {
  date: string;
  formattedDate: string;
  present: number;
  absent: number;
  rate: number;
}

interface PerformanceTimelineCardProps {
  canViewFinance: boolean;
  collectionTrend: CollectionTrendItem[];
  attendanceTrend: AttendanceTrendItem[];
  cashCollection: number;
  onlineCollection: number;
  periodAverageRate?: number;
  onDateClick?: (date: string) => void;
  className?: string;
}

const emptySubscribe = () => () => {};

export function PerformanceTimelineCard({
  canViewFinance,
  collectionTrend,
  attendanceTrend,
  cashCollection,
  onlineCollection,
  periodAverageRate = 0,
  onDateClick,
  className,
}: PerformanceTimelineCardProps) {
  const mounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
  const prefersReducedMotion = useReducedMotion();

  const [metricMode, setMetricMode] = useState<"finance" | "attendance">(
    canViewFinance ? "finance" : "attendance"
  );
  const [viewMode, setViewMode] = useState<"chart" | "table">("chart");
  const [showCash, setShowCash] = useState(true);
  const [showOnline, setShowOnline] = useState(true);

  const effectiveMode = canViewFinance ? metricMode : "attendance";
  const activeCollectionDays = collectionTrend.filter((d) => d.total > 0);
  const avgDailyCollection =
    activeCollectionDays.length > 0
      ? Math.round(
          activeCollectionDays.reduce((sum, d) => sum + d.total, 0) /
            activeCollectionDays.length
        )
      : 0;

  const totalMethod = cashCollection + onlineCollection;
  const cashPct =
    totalMethod > 0 ? Math.round((cashCollection / totalMethod) * 100) : 0;
  const onlinePct = totalMethod > 0 ? 100 - cashPct : 0;

  return (
    <section
      aria-label="Institutional performance timeline"
      className={cn(
        DASH_CARD,
        "p-4 sm:p-6 flex flex-col justify-between",
        className
      )}
    >
      <div>
        <div
          className={cn(
            "pb-4 mb-4 border-b border-border",
            canViewFinance
              ? "flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between"
              : "flex flex-wrap items-center justify-between gap-2.5"
          )}
        >
          {canViewFinance ? (
            <div
              role="tablist"
              aria-label="Timeline dataset"
              className="grid grid-cols-2 w-full sm:inline-flex sm:w-auto rounded-lg border border-border-strong bg-background p-0.5"
            >
              <button
                type="button"
                role="tab"
                aria-selected={effectiveMode === "finance"}
                onClick={() => setMetricMode("finance")}
                className={cn(
                  "px-3 min-h-10 sm:min-h-8 rounded-md text-[13.5px] whitespace-nowrap transition-colors cursor-pointer",
                  effectiveMode === "finance"
                    ? "bg-primary text-primary-foreground font-semibold shadow-xs"
                    : "text-text-secondary hover:text-[var(--link)] hover:bg-[var(--primary-pale)] dark:hover:bg-[var(--accent)] font-medium"
                )}
              >
                Fee collection
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={effectiveMode === "attendance"}
                onClick={() => setMetricMode("attendance")}
                className={cn(
                  "px-3 min-h-10 sm:min-h-8 rounded-md text-[13.5px] whitespace-nowrap transition-colors cursor-pointer",
                  effectiveMode === "attendance"
                    ? "bg-primary text-primary-foreground font-semibold shadow-xs"
                    : "text-text-secondary hover:text-[var(--link)] hover:bg-[var(--primary-pale)] dark:hover:bg-[var(--accent)] font-medium"
                )}
              >
                Attendance rate
              </button>
            </div>
          ) : (
            <h2 className={DASH_SECTION_TITLE}>Attendance rate timeline</h2>
          )}

          <div
            className={cn(
              "flex items-center justify-between gap-2",
              canViewFinance ? "sm:flex-1 sm:justify-end" : "shrink-0"
            )}
          >
            {effectiveMode === "finance" && viewMode === "chart" && (
              <div className="flex items-center gap-1.5 sm:mr-auto">
                <button
                  type="button"
                  onClick={() => setShowCash((v) => !v)}
                  aria-pressed={showCash}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-md border px-2.5 min-h-9 sm:min-h-8 text-[13px] font-medium transition-opacity cursor-pointer whitespace-nowrap",
                    showCash
                      ? "border-border-strong bg-card text-foreground"
                      : "border-border bg-background text-text-muted opacity-60"
                  )}
                >
                  <span
                    className="size-2 rounded-full"
                    style={{ backgroundColor: "var(--chart-1)" }}
                  />
                  Cash
                </button>
                <button
                  type="button"
                  onClick={() => setShowOnline((v) => !v)}
                  aria-pressed={showOnline}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-md border px-2.5 min-h-9 sm:min-h-8 text-[13px] font-medium transition-opacity cursor-pointer whitespace-nowrap",
                    showOnline
                      ? "border-border-strong bg-card text-foreground"
                      : "border-border bg-background text-text-muted opacity-60"
                  )}
                >
                  <span
                    className="size-2 rounded-full"
                    style={{ backgroundColor: "var(--chart-2)" }}
                  />
                  Digital
                </button>
              </div>
            )}

            <div
              role="group"
              aria-label="Chart or table view"
              className={cn(
                "inline-flex rounded-lg border border-border-strong bg-background p-0.5 shrink-0",
                canViewFinance &&
                  !(effectiveMode === "finance" && viewMode === "chart") &&
                  "ml-auto sm:ml-0"
              )}
            >
              <button
                type="button"
                onClick={() => setViewMode("chart")}
                aria-pressed={viewMode === "chart"}
                className={cn(
                  "inline-flex items-center gap-1.5 px-2.5 min-h-9 sm:min-h-8 rounded-md text-[13px] transition-colors cursor-pointer whitespace-nowrap",
                  viewMode === "chart"
                    ? "bg-primary text-primary-foreground font-semibold shadow-xs"
                    : "text-text-secondary hover:text-[var(--link)] hover:bg-[var(--primary-pale)] dark:hover:bg-[var(--accent)] font-medium"
                )}
              >
                <BarChart3 className="size-3.5" strokeWidth={1.75} />
                <span>Chart</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode("table")}
                aria-pressed={viewMode === "table"}
                className={cn(
                  "inline-flex items-center gap-1.5 px-2.5 min-h-9 sm:min-h-8 rounded-md text-[13px] transition-colors cursor-pointer whitespace-nowrap",
                  viewMode === "table"
                    ? "bg-primary text-primary-foreground font-semibold shadow-xs"
                    : "text-text-secondary hover:text-[var(--link)] hover:bg-[var(--primary-pale)] dark:hover:bg-[var(--accent)] font-medium"
                )}
              >
                <Table2 className="size-3.5" strokeWidth={1.75} />
                <span>Table</span>
              </button>
            </div>
          </div>
        </div>

        {!mounted ? (
          <Skeleton className="h-[268px] w-full rounded-xl" />
        ) : viewMode === "chart" ? (
          effectiveMode === "finance" ? (
            collectionTrend.length === 0 ? (
              <div className="h-[268px] flex items-center justify-center text-[14px] text-text-muted">
                No fee collections recorded in this period.
              </div>
            ) : (
              <div className="h-[268px] w-full min-w-0">
                <ResponsiveContainer width="100%" height={268} minWidth={0}>
                  <AreaChart
                    data={collectionTrend}
                    margin={{ top: 10, right: 8, left: 0, bottom: 0 }}
                    onClick={(state) => {
                      if (
                        state &&
                        typeof state === "object" &&
                        "activeLabel" in state &&
                        typeof state.activeLabel === "string"
                      ) {
                        const match = collectionTrend.find(
                          (t) => t.formattedDate === state.activeLabel
                        );
                        if (match && onDateClick) onDateClick(match.date);
                      }
                    }}
                  >
                    <defs>
                      <linearGradient id="dashCashGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="var(--chart-1)" stopOpacity={0.2} />
                        <stop offset="95%" stopColor="var(--chart-1)" stopOpacity={0.01} />
                      </linearGradient>
                      <linearGradient id="dashOnlineGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="var(--chart-2)" stopOpacity={0.18} />
                        <stop offset="95%" stopColor="var(--chart-2)" stopOpacity={0.01} />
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
                      minTickGap={32}
                      interval="preserveStartEnd"
                    />
                    <YAxis
                      width={44}
                      domain={[0, (dataMax: number) => Math.max(dataMax || 0, 100)]}
                      tick={CHART_AXIS_TICK}
                      tickLine={false}
                      axisLine={false}
                      tickFormatter={(v) =>
                        `${v >= 1000 ? `${Math.round(v / 1000)}k` : v}`
                      }
                    />
                    <RechartsTooltip
                      contentStyle={CHART_TOOLTIP_STYLE}
                      formatter={(value, name) => [
                        `BDT ${Number(value ?? 0).toLocaleString()}`,
                        name === "cash" ? "Cash desk" : "Digital",
                      ]}
                    />
                    {avgDailyCollection > 0 && (
                      <ReferenceLine
                        y={avgDailyCollection}
                        stroke="var(--text-muted)"
                        strokeDasharray="4 4"
                        label={{
                          value: `Avg BDT ${avgDailyCollection.toLocaleString()}`,
                          position: "insideTopRight",
                          fill: "var(--text-muted)",
                          fontSize: 11,
                        }}
                      />
                    )}
                    {showCash && (
                      <Area
                        type="monotone"
                        dataKey="cash"
                        stroke="var(--chart-1)"
                        strokeWidth={2}
                        fill="url(#dashCashGrad)"
                        isAnimationActive={!prefersReducedMotion}
                      />
                    )}
                    {showOnline && (
                      <Area
                        type="monotone"
                        dataKey="online"
                        stroke="var(--chart-2)"
                        strokeWidth={2}
                        fill="url(#dashOnlineGrad)"
                        isAnimationActive={!prefersReducedMotion}
                      />
                    )}
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )
          ) : attendanceTrend.length === 0 ? (
            <div className="h-[268px] flex items-center justify-center text-[14px] text-text-muted">
              No attendance records recorded in this period.
            </div>
          ) : (
            <div className="h-[268px] w-full min-w-0">
              <ResponsiveContainer width="100%" height={268} minWidth={0}>
                <AreaChart
                  data={attendanceTrend}
                  margin={{ top: 10, right: 8, left: 0, bottom: 0 }}
                >
                  <defs>
                    <linearGradient id="dashAttGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="var(--chart-1)" stopOpacity={0.22} />
                      <stop offset="95%" stopColor="var(--chart-1)" stopOpacity={0.01} />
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
                    minTickGap={32}
                    interval="preserveStartEnd"
                  />
                  <YAxis
                    width={40}
                    domain={[0, 100]}
                    ticks={[0, 50, 100]}
                    tick={CHART_AXIS_TICK}
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={(v) => `${v}%`}
                  />
                  <RechartsTooltip
                    contentStyle={CHART_TOOLTIP_STYLE}
                    formatter={(val) => [`${val ?? 0}%`, "Attendance rate"]}
                  />
                  <ReferenceLine
                    y={85}
                    stroke="var(--success)"
                    strokeDasharray="4 4"
                    label={{
                      value: "85% target",
                      position: "insideTopRight",
                      fill: "var(--success-text)",
                      fontSize: 11,
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="rate"
                    stroke="var(--chart-1)"
                    strokeWidth={2}
                    fill="url(#dashAttGrad)"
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
          )
        ) : effectiveMode === "finance" ? (
          <>
            <div className="sm:hidden max-h-[268px] overflow-y-auto divide-y divide-border">
              {collectionTrend.length === 0 ? (
                <p className="text-center text-text-muted py-10 text-[14px]">
                  No collection records available.
                </p>
              ) : (
                collectionTrend.map((row) => (
                  <div
                    key={row.date}
                    className="py-3 flex items-center justify-between gap-3"
                  >
                    <div>
                      <p className="text-[14px] font-medium text-foreground">
                        {row.formattedDate}
                      </p>
                      <p className="text-[13px] text-text-muted tabular-nums">
                        Cash {row.cash.toLocaleString()} · Digital {row.online.toLocaleString()}
                      </p>
                    </div>
                    <span className="text-[14px] font-semibold text-foreground tabular-nums">
                      BDT {row.total.toLocaleString()}
                    </span>
                  </div>
                ))
              )}
            </div>
            <div className="hidden sm:block">
              <Table variant="plain" stickyHeader maxHeight="268px" density="compact">
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead className="text-right">Cash (BDT)</TableHead>
                    <TableHead className="text-right">Digital (BDT)</TableHead>
                    <TableHead className="text-right">Total (BDT)</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {collectionTrend.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={4} className="text-center text-text-muted py-10">
                        No collection records available.
                      </TableCell>
                    </TableRow>
                  ) : (
                    collectionTrend.map((row) => (
                      <TableRow key={row.date}>
                        <TableCell className="font-medium">{row.formattedDate}</TableCell>
                        <TableCell className="text-right tabular-nums">
                          {row.cash.toLocaleString()}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {row.online.toLocaleString()}
                        </TableCell>
                        <TableCell className="text-right font-semibold text-foreground tabular-nums">
                          {row.total.toLocaleString()}
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>
          </>
        ) : (
          <>
            <div className="sm:hidden max-h-[268px] overflow-y-auto divide-y divide-border">
              {attendanceTrend.length === 0 ? (
                <p className="text-center text-text-muted py-10 text-[14px]">
                  No attendance records available.
                </p>
              ) : (
                attendanceTrend.map((row) => (
                  <div
                    key={row.date}
                    className="py-3 flex items-center justify-between gap-3"
                  >
                    <div>
                      <p className="text-[14px] font-medium text-foreground">
                        {row.formattedDate}
                      </p>
                      <p className="text-[13px] text-text-muted tabular-nums">
                        {row.present} present · {row.absent} absent
                      </p>
                    </div>
                    <span className="text-[14px] font-semibold text-foreground tabular-nums">
                      {row.rate}%
                    </span>
                  </div>
                ))
              )}
            </div>
            <div className="hidden sm:block">
              <Table variant="plain" stickyHeader maxHeight="268px" density="compact">
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead className="text-right">Present</TableHead>
                    <TableHead className="text-right">Absent</TableHead>
                    <TableHead className="text-right">Rate</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {attendanceTrend.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={4} className="text-center text-text-muted py-10">
                        No attendance records available.
                      </TableCell>
                    </TableRow>
                  ) : (
                    attendanceTrend.map((row) => (
                      <TableRow key={row.date}>
                        <TableCell className="font-medium">{row.formattedDate}</TableCell>
                        <TableCell className="text-right tabular-nums">
                          {row.present}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {row.absent}
                        </TableCell>
                        <TableCell className="text-right font-semibold text-foreground tabular-nums">
                          {row.rate}%
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>
          </>
        )}
      </div>

      <div className="pt-4 mt-4 border-t border-border space-y-3">
        {effectiveMode === "finance" && totalMethod > 0 && (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
              <span className="font-medium text-text-secondary">
                Payment channel split
              </span>
              <span className="font-medium text-foreground tabular-nums">
                {cashPct}% cash · {onlinePct}% digital
              </span>
            </div>
            <PartitionBar
              showLegend={false}
              segments={[
                {
                  id: "cash",
                  label: "Cash",
                  value: cashCollection,
                  colorVar: "var(--chart-1)",
                },
                {
                  id: "online",
                  label: "Digital",
                  value: onlineCollection,
                  colorVar: "var(--chart-2)",
                },
              ]}
            />
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 text-[13.5px]">
          <span className="text-text-muted tabular-nums">
            {effectiveMode === "finance"
              ? `${activeCollectionDays.length} active collection day${activeCollectionDays.length === 1 ? "" : "s"}`
              : `${attendanceTrend.length} recorded day${attendanceTrend.length === 1 ? "" : "s"}${
                  periodAverageRate > 0 ? ` · ${periodAverageRate}% period average` : ""
                }`}
          </span>
          <Link
            href={
              effectiveMode === "finance"
                ? "/finance/payments"
                : "/attendance?tab=report"
            }
            className={cn(DASH_LINK, "whitespace-nowrap shrink-0")}
          >
            {effectiveMode === "finance" ? "Open payment ledger" : "Open attendance report"}
          </Link>
        </div>
      </div>
    </section>
  );
}
