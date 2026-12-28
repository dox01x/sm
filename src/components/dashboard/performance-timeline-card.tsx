"use client";

import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useReducedMotion } from "@/lib/hooks/use-reduced-motion";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
import { CHART_AXIS_TICK, DashboardChartTooltip } from "./chart-tooltip";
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
  canViewAttendance?: boolean;
  collectionTrend: CollectionTrendItem[];
  attendanceTrend: AttendanceTrendItem[];
  cashCollection: number;
  onlineCollection: number;
  periodAverageRate?: number;
  onDateClick?: (date: string) => void;
  className?: string;
}

const emptySubscribe = () => () => {};

interface FinanceTooltipPayloadEntry {
  payload?: CollectionTrendItem;
}

interface AttendanceTooltipPayloadEntry {
  payload?: AttendanceTrendItem;
}

function FinanceTimelineTooltip({
  active,
  payload,
  showCash,
  showOnline,
}: {
  active?: boolean;
  payload?: FinanceTooltipPayloadEntry[];
  showCash: boolean;
  showOnline: boolean;
}) {
  if (!active || !payload || payload.length === 0) return null;
  const item = payload[0]?.payload;
  if (!item) return null;

  const rows = [];
  if (showCash) {
    rows.push({
      label: "Cash desk",
      value: `BDT ${item.cash.toLocaleString()}`,
      color: "var(--chart-1)",
    });
  }
  if (showOnline) {
    rows.push({
      label: "Digital",
      value: `BDT ${item.online.toLocaleString()}`,
      color: "var(--chart-2)",
    });
  }

  return (
    <DashboardChartTooltip
      title={item.formattedDate}
      rows={rows}
      footer={
        showCash && showOnline
          ? `Total BDT ${item.total.toLocaleString()}`
          : undefined
      }
    />
  );
}

function AttendanceTimelineTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: AttendanceTooltipPayloadEntry[];
}) {
  if (!active || !payload || payload.length === 0) return null;
  const item = payload[0]?.payload;
  if (!item) return null;

  return (
    <DashboardChartTooltip
      title={item.formattedDate}
      rows={[
        {
          label: "Attendance",
          value: `${item.rate}%`,
          color: "var(--chart-1)",
        },
      ]}
      footer={`${item.present} present · ${item.absent} absent`}
    />
  );
}

export function PerformanceTimelineCard({
  canViewFinance,
  canViewAttendance = true,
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
      aria-label={canViewFinance ? "Fees and attendance chart" : "Attendance trend chart"}
      className={cn(
        DASH_CARD,
        "p-4 sm:p-6 flex flex-col justify-between",
        className
      )}
    >
      <div>
        {/* Minimalist header with underlined tabs & quiet controls */}
        <div className="pb-3.5 mb-5 border-b border-border flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          {canViewFinance ? (
            <div
              role="tablist"
              aria-label="Timeline dataset"
              className="flex items-center gap-5 -mb-3.5 sm:-mb-3.5"
            >
              <button
                type="button"
                role="tab"
                aria-selected={effectiveMode === "finance"}
                onClick={() => setMetricMode("finance")}
                className={cn(
                  "relative pb-3.5 pt-0.5 text-[15px] transition-colors cursor-pointer whitespace-nowrap min-h-11 sm:min-h-0 flex items-center",
                  effectiveMode === "finance"
                    ? "font-semibold text-foreground after:absolute after:inset-x-0 after:bottom-0 after:h-[2px] after:bg-primary after:rounded-full"
                    : "font-medium text-text-muted hover:text-foreground"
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
                  "relative pb-3.5 pt-0.5 text-[15px] transition-colors cursor-pointer whitespace-nowrap min-h-11 sm:min-h-0 flex items-center",
                  effectiveMode === "attendance"
                    ? "font-semibold text-foreground after:absolute after:inset-x-0 after:bottom-0 after:h-[2px] after:bg-primary after:rounded-full"
                    : "font-medium text-text-muted hover:text-foreground"
                )}
              >
                Attendance rate
              </button>
            </div>
          ) : (
            <h2 className={DASH_SECTION_TITLE}>Attendance trend</h2>
          )}

          <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2">
            {effectiveMode === "finance" && viewMode === "chart" && (
              <Select
                value={
                  showCash && showOnline
                    ? "all"
                    : showCash
                      ? "cash"
                      : "online"
                }
                onValueChange={(v) => {
                  if (v === "all") {
                    setShowCash(true);
                    setShowOnline(true);
                  } else if (v === "cash") {
                    setShowCash(true);
                    setShowOnline(false);
                  } else {
                    setShowCash(false);
                    setShowOnline(true);
                  }
                }}
              >
                <SelectTrigger
                  aria-label="Filter collection chart by payment mode"
                  size="sm"
                  className="w-[132px]"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent align="end">
                  <SelectItem value="all">All modes</SelectItem>
                  <SelectItem value="cash">Cash only</SelectItem>
                  <SelectItem value="online">Digital only</SelectItem>
                </SelectContent>
              </Select>
            )}

            <div
              role="group"
              aria-label="Chart or table view"
              className="inline-flex rounded-lg border border-border bg-background p-0.5 shrink-0 ml-auto sm:ml-0"
            >
              <button
                type="button"
                onClick={() => setViewMode("chart")}
                aria-pressed={viewMode === "chart"}
                className={cn(
                  "inline-flex items-center gap-1.5 px-2.5 min-h-9 sm:min-h-7.5 rounded-md text-[12.5px] transition-colors cursor-pointer whitespace-nowrap",
                  viewMode === "chart"
                    ? "bg-card text-foreground font-semibold shadow-xs"
                    : "text-text-muted hover:text-foreground font-medium"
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
                  "inline-flex items-center gap-1.5 px-2.5 min-h-9 sm:min-h-7.5 rounded-md text-[12.5px] transition-colors cursor-pointer whitespace-nowrap",
                  viewMode === "table"
                    ? "bg-card text-foreground font-semibold shadow-xs"
                    : "text-text-muted hover:text-foreground font-medium"
                )}
              >
                <Table2 className="size-3.5" strokeWidth={1.75} />
                <span>Table</span>
              </button>
            </div>
          </div>
        </div>

        {/* Chart / Table Body */}
        {!mounted ? (
          <Skeleton className="h-[276px] w-full rounded-xl" />
        ) : viewMode === "chart" ? (
          effectiveMode === "finance" ? (
            collectionTrend.length === 0 ? (
              <div className="h-[276px] flex flex-col items-center justify-center gap-1 text-center">
                <p className="text-[14px] font-medium text-foreground">
                  No fee collections recorded
                </p>
                <p className="text-[13px] text-text-muted">
                  Payments collected in this period will chart here.
                </p>
              </div>
            ) : (
              <div className="h-[276px] w-full min-w-0">
                <ResponsiveContainer width="100%" height={276} minWidth={0}>
                  <AreaChart
                    data={collectionTrend}
                    margin={{ top: 12, right: 8, left: 0, bottom: 0 }}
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
                        <stop offset="5%" stopColor="var(--chart-1)" stopOpacity={0.18} />
                        <stop offset="95%" stopColor="var(--chart-1)" stopOpacity={0} />
                      </linearGradient>
                      <linearGradient id="dashOnlineGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="var(--chart-2)" stopOpacity={0.16} />
                        <stop offset="95%" stopColor="var(--chart-2)" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid
                      stroke="var(--border)"
                      strokeOpacity={0.55}
                      strokeDasharray="3 3"
                      vertical={false}
                    />
                    <XAxis
                      dataKey="formattedDate"
                      tick={CHART_AXIS_TICK}
                      tickLine={false}
                      axisLine={false}
                      minTickGap={34}
                      interval="preserveStartEnd"
                    />
                    <YAxis
                      width={46}
                      domain={[0, (dataMax: number) => Math.max(dataMax || 0, 100)]}
                      tick={CHART_AXIS_TICK}
                      tickLine={false}
                      axisLine={false}
                      tickFormatter={(v) =>
                        `${v >= 1000 ? `${Number((v / 1000).toFixed(1))}k` : v}`
                      }
                    />
                    <RechartsTooltip
                      cursor={{ stroke: "var(--border-strong)", strokeDasharray: "3 3" }}
                      content={
                        <FinanceTimelineTooltip
                          showCash={showCash}
                          showOnline={showOnline}
                        />
                      }
                    />
                    {avgDailyCollection > 0 && (
                      <ReferenceLine
                        y={avgDailyCollection}
                        stroke="var(--text-muted)"
                        strokeOpacity={0.7}
                        strokeDasharray="4 4"
                        label={{
                          value: `Avg BDT ${avgDailyCollection.toLocaleString()}`,
                          position: "insideTopLeft",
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
                        activeDot={{
                          r: 4,
                          fill: "var(--chart-1)",
                          stroke: "var(--card)",
                          strokeWidth: 2,
                        }}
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
                        activeDot={{
                          r: 4,
                          fill: "var(--chart-2)",
                          stroke: "var(--card)",
                          strokeWidth: 2,
                        }}
                      />
                    )}
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )
          ) : attendanceTrend.length === 0 ? (
            <div className="h-[276px] flex flex-col items-center justify-center gap-1 text-center">
              <p className="text-[14px] font-medium text-foreground">
                No attendance marked in this period
              </p>
              <p className="text-[13px] text-text-muted">
                Daily attendance rates appear once registers are submitted.
              </p>
            </div>
          ) : (
            <div className="h-[276px] w-full min-w-0">
              <ResponsiveContainer width="100%" height={276} minWidth={0}>
                <AreaChart
                  data={attendanceTrend}
                  margin={{ top: 12, right: 8, left: 0, bottom: 0 }}
                >
                  <defs>
                    <linearGradient id="dashAttGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="var(--chart-1)" stopOpacity={0.2} />
                      <stop offset="95%" stopColor="var(--chart-1)" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid
                    stroke="var(--border)"
                    strokeOpacity={0.55}
                    strokeDasharray="3 3"
                    vertical={false}
                  />
                  <XAxis
                    dataKey="formattedDate"
                    tick={CHART_AXIS_TICK}
                    tickLine={false}
                    axisLine={false}
                    minTickGap={34}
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
                    cursor={{ stroke: "var(--border-strong)", strokeDasharray: "3 3" }}
                    content={<AttendanceTimelineTooltip />}
                  />
                  <ReferenceLine
                    y={85}
                    stroke="var(--success)"
                    strokeOpacity={0.75}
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
            <div className="sm:hidden max-h-[276px] overflow-y-auto divide-y divide-border">
              {collectionTrend.length === 0 ? (
                <p className="text-center text-text-muted py-12 text-[14px]">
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
                        Cash {row.cash.toLocaleString()} · Digital{" "}
                        {row.online.toLocaleString()}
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
              <Table
                variant="plain"
                stickyHeader
                maxHeight="276px"
                density="compact"
              >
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
                      <TableCell
                        colSpan={4}
                        className="text-center text-text-muted py-12"
                      >
                        No collection records available.
                      </TableCell>
                    </TableRow>
                  ) : (
                    collectionTrend.map((row) => (
                      <TableRow key={row.date}>
                        <TableCell className="font-medium">
                          {row.formattedDate}
                        </TableCell>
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
            <div className="sm:hidden max-h-[276px] overflow-y-auto divide-y divide-border">
              {attendanceTrend.length === 0 ? (
                <p className="text-center text-text-muted py-12 text-[14px]">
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
              <Table
                variant="plain"
                stickyHeader
                maxHeight="276px"
                density="compact"
              >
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
                      <TableCell
                        colSpan={4}
                        className="text-center text-text-muted py-12"
                      >
                        No attendance records available.
                      </TableCell>
                    </TableRow>
                  ) : (
                    attendanceTrend.map((row) => (
                      <TableRow key={row.date}>
                        <TableCell className="font-medium">
                          {row.formattedDate}
                        </TableCell>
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

      {/* Concise footer */}
      <div className="pt-4 mt-5 border-t border-border space-y-3">
        {effectiveMode === "finance" && totalMethod > 0 && (
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[12.5px]">
              <span className="text-text-muted">Payment channel share</span>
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

        <div className="flex flex-wrap items-center justify-between gap-3 text-[13px]">
          <span className="text-text-muted tabular-nums">
            {effectiveMode === "finance"
              ? `${activeCollectionDays.length} active collection day${activeCollectionDays.length === 1 ? "" : "s"}`
              : `${attendanceTrend.length} recorded day${attendanceTrend.length === 1 ? "" : "s"}${
                  periodAverageRate > 0 ? ` · ${periodAverageRate}% avg` : ""
                }`}
          </span>
          {(effectiveMode === "finance" || canViewAttendance) && (
            <Link
              href={
                effectiveMode === "finance"
                  ? "/finance/payments"
                  : "/attendance?tab=report"
              }
              className={cn(DASH_LINK, "whitespace-nowrap shrink-0")}
            >
              {effectiveMode === "finance" ? "All payments" : "Attendance report"}
            </Link>
          )}
        </div>
      </div>
    </section>
  );
}
