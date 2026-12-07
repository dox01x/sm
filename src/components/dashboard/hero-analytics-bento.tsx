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
  Tooltip as RechartsTooltip,
} from "recharts";
import {
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Receipt,
  Table2,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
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
import type { DashboardAlert, TransactionItem } from "./types";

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

interface HeroAnalyticsBentoProps {
  canViewFinance: boolean;
  collectionTrend: CollectionTrendItem[];
  attendanceTrend: AttendanceTrendItem[];
  alerts: DashboardAlert[];
  recentTransactions: TransactionItem[];
  onSelectTransaction: (tx: TransactionItem) => void;
  onDateClick?: (date: string) => void;
}

const emptySubscribe = () => () => {};

/**
 * Hero Split Bento (`@isaiahbjork/app-dashboard-shell` + `@aadixc0de/chart` pattern):
 * - Left 8 cols: Switchable Collection / Attendance trend with 1-click Chart <-> Table view toggle
 * - Right 4 cols: Dismissible Priority Attention alerts & Live Recent Receipts rail
 */
export function HeroAnalyticsBento({
  canViewFinance,
  collectionTrend,
  attendanceTrend,
  alerts,
  recentTransactions,
  onSelectTransaction,
  onDateClick,
}: HeroAnalyticsBentoProps) {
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
  const [dismissedIds, setDismissedIds] = useState<Record<string, boolean>>({});
  const [railTab, setRailTab] = useState<"alerts" | "recent">(
    alerts.length > 0 ? "alerts" : "recent"
  );

  const visibleAlerts = alerts.filter((a) => !dismissedIds[a.id]);
  const effectiveMode = canViewFinance ? metricMode : "attendance";

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
      {/* Left 8 cols: Switchable Chart / Table Analytics Card */}
      <section
        aria-label="Institutional Performance Trend"
        className="lg:col-span-8 bg-card text-card-foreground rounded-xl border border-border p-5 sm:p-6 shadow-[var(--shadow-card)] flex flex-col justify-between"
      >
        <div>
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 mb-4 border-b border-border">
            <div className="flex items-center gap-2 flex-wrap">
              {canViewFinance ? (
                <div
                  role="tablist"
                  aria-label="Analytics dataset"
                  className="inline-flex rounded-lg bg-surface-sunken p-0.5 border border-border/70"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={effectiveMode === "finance"}
                    onClick={() => setMetricMode("finance")}
                    className={cn(
                      "px-3 h-7.5 rounded-md text-[12.5px] font-medium transition-colors cursor-pointer",
                      effectiveMode === "finance"
                        ? "bg-card text-foreground shadow-xs font-semibold"
                        : "text-text-secondary hover:text-foreground"
                    )}
                  >
                    Fee Collection
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={effectiveMode === "attendance"}
                    onClick={() => setMetricMode("attendance")}
                    className={cn(
                      "px-3 h-7.5 rounded-md text-[12.5px] font-medium transition-colors cursor-pointer",
                      effectiveMode === "attendance"
                        ? "bg-card text-foreground shadow-xs font-semibold"
                        : "text-text-secondary hover:text-foreground"
                    )}
                  >
                    Attendance Rate
                  </button>
                </div>
              ) : (
                <h2 className="text-[15px] font-semibold text-foreground">
                  Attendance Rate Timeline
                </h2>
              )}

              {effectiveMode === "finance" && viewMode === "chart" && (
                <div className="hidden sm:flex items-center gap-1.5 ml-2">
                  <button
                    type="button"
                    onClick={() => setShowCash((v) => !v)}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11.5px] font-medium transition-opacity cursor-pointer",
                      showCash
                        ? "border-border bg-card text-foreground"
                        : "border-transparent bg-surface-sunken text-text-muted opacity-55"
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
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11.5px] font-medium transition-opacity cursor-pointer",
                      showOnline
                        ? "border-border bg-card text-foreground"
                        : "border-transparent bg-surface-sunken text-text-muted opacity-55"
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
            </div>

            {/* Dual Representation: Chart <-> Table Toggle */}
            <div className="flex items-center gap-2">
              <div
                role="group"
                aria-label="Chart or table view"
                className="inline-flex rounded-lg bg-surface-sunken p-0.5 border border-border/70"
              >
                <button
                  type="button"
                  onClick={() => setViewMode("chart")}
                  aria-pressed={viewMode === "chart"}
                  title="Chart view"
                  className={cn(
                    "inline-flex items-center gap-1.5 px-2.5 h-7 rounded-md text-[12px] font-medium transition-colors cursor-pointer",
                    viewMode === "chart"
                      ? "bg-card text-foreground shadow-xs font-semibold"
                      : "text-text-muted hover:text-foreground"
                  )}
                >
                  <BarChart3 className="size-3.5" />
                  <span className="hidden sm:inline">Chart</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("table")}
                  aria-pressed={viewMode === "table"}
                  title="Table view"
                  className={cn(
                    "inline-flex items-center gap-1.5 px-2.5 h-7 rounded-md text-[12px] font-medium transition-colors cursor-pointer",
                    viewMode === "table"
                      ? "bg-card text-foreground shadow-xs font-semibold"
                      : "text-text-muted hover:text-foreground"
                  )}
                >
                  <Table2 className="size-3.5" />
                  <span className="hidden sm:inline">Table</span>
                </button>
              </div>
            </div>
          </div>

          {!mounted ? (
            <Skeleton className="h-[268px] w-full rounded-xl" />
          ) : viewMode === "chart" ? (
            effectiveMode === "finance" ? (
              collectionTrend.length === 0 ? (
                <div className="h-[268px] flex items-center justify-center text-sm text-text-muted">
                  No fee collections recorded in this period.
                </div>
              ) : (
                <div className="h-[268px] w-full min-w-0">
                  <ResponsiveContainer width="100%" height={268} minWidth={0}>
                    <AreaChart
                      data={collectionTrend}
                      margin={{ top: 10, right: 8, left: -14, bottom: 0 }}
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
                        <linearGradient
                          id="heroCashGrad"
                          x1="0"
                          y1="0"
                          x2="0"
                          y2="1"
                        >
                          <stop
                            offset="5%"
                            stopColor="var(--chart-1)"
                            stopOpacity={0.22}
                          />
                          <stop
                            offset="95%"
                            stopColor="var(--chart-1)"
                            stopOpacity={0.01}
                          />
                        </linearGradient>
                        <linearGradient
                          id="heroOnlineGrad"
                          x1="0"
                          y1="0"
                          x2="0"
                          y2="1"
                        >
                          <stop
                            offset="5%"
                            stopColor="var(--chart-2)"
                            stopOpacity={0.2}
                          />
                          <stop
                            offset="95%"
                            stopColor="var(--chart-2)"
                            stopOpacity={0.01}
                          />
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
                          name === "cash" ? "Cash Desk" : "Digital",
                        ]}
                      />
                      {showCash && (
                        <Area
                          type="monotone"
                          dataKey="cash"
                          stroke="var(--chart-1)"
                          strokeWidth={2}
                          fill="url(#heroCashGrad)"
                          isAnimationActive={!prefersReducedMotion}
                        />
                      )}
                      {showOnline && (
                        <Area
                          type="monotone"
                          dataKey="online"
                          stroke="var(--chart-2)"
                          strokeWidth={2}
                          fill="url(#heroOnlineGrad)"
                          isAnimationActive={!prefersReducedMotion}
                        />
                      )}
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              )
            ) : attendanceTrend.length === 0 ? (
              <div className="h-[268px] flex items-center justify-center text-sm text-text-muted">
                No attendance trend records in this period.
              </div>
            ) : (
              <div className="h-[268px] w-full min-w-0">
                <ResponsiveContainer width="100%" height={268} minWidth={0}>
                  <AreaChart
                    data={attendanceTrend}
                    margin={{ top: 10, right: 8, left: -18, bottom: 0 }}
                  >
                    <defs>
                      <linearGradient
                        id="heroAttGrad"
                        x1="0"
                        y1="0"
                        x2="0"
                        y2="1"
                      >
                        <stop
                          offset="5%"
                          stopColor="var(--chart-1)"
                          stopOpacity={0.22}
                        />
                        <stop
                          offset="95%"
                          stopColor="var(--chart-1)"
                          stopOpacity={0.01}
                        />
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
                      domain={[0, 100]}
                      ticks={[0, 50, 100]}
                      tick={CHART_AXIS_TICK}
                      tickLine={false}
                      axisLine={false}
                      tickFormatter={(v) => `${v}%`}
                    />
                    <RechartsTooltip
                      contentStyle={CHART_TOOLTIP_STYLE}
                      formatter={(val) => [`${val ?? 0}%`, "Attendance Rate"]}
                    />
                    <Area
                      type="monotone"
                      dataKey="rate"
                      stroke="var(--chart-1)"
                      strokeWidth={2}
                      fill="url(#heroAttGrad)"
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
                      No collection records available
                    </TableCell>
                  </TableRow>
                ) : (
                  collectionTrend.map((row) => (
                    <TableRow key={row.date}>
                      <TableCell className="font-medium">
                        {row.formattedDate}
                      </TableCell>
                      <TableCell className="text-right font-mono">
                        {row.cash.toLocaleString()}
                      </TableCell>
                      <TableCell className="text-right font-mono">
                        {row.online.toLocaleString()}
                      </TableCell>
                      <TableCell className="text-right font-mono font-semibold text-foreground">
                        {row.total.toLocaleString()}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          ) : (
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
                      No attendance records available
                    </TableCell>
                  </TableRow>
                ) : (
                  attendanceTrend.map((row) => (
                    <TableRow key={row.date}>
                      <TableCell className="font-medium">
                        {row.formattedDate}
                      </TableCell>
                      <TableCell className="text-right font-mono">
                        {row.present}
                      </TableCell>
                      <TableCell className="text-right font-mono">
                        {row.absent}
                      </TableCell>
                      <TableCell className="text-right font-mono font-semibold text-foreground">
                        {row.rate}%
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          )}
        </div>

        <div className="pt-3.5 mt-4 border-t border-border flex items-center justify-between text-[12.5px] text-text-muted">
          <span>
            {effectiveMode === "finance"
              ? `${collectionTrend.filter((d) => d.total > 0).length} active collection days`
              : `${attendanceTrend.length} recorded attendance days`}
          </span>
          <Link
            href={
              effectiveMode === "finance"
                ? "/finance/payments"
                : "/attendance?tab=report"
            }
            className="font-medium text-primary hover:underline inline-flex items-center gap-1"
          >
            {effectiveMode === "finance" ? "View Ledger" : "Attendance Report"}
            <ArrowRight className="size-3.5" />
          </Link>
        </div>
      </section>

      {/* Right 4 cols: Priority Attention & Live Activity Rail */}
      <section
        aria-label="Priority Alerts and Recent Receipts"
        className="lg:col-span-4 bg-card text-card-foreground rounded-xl border border-border p-5 shadow-[var(--shadow-card)] flex flex-col justify-between"
      >
        <div className="flex flex-col min-h-0 flex-1">
          <div className="flex items-center justify-between gap-2 pb-3 mb-3 border-b border-border">
            <div className="inline-flex rounded-lg bg-surface-sunken p-0.5 border border-border/70">
              <button
                type="button"
                onClick={() => setRailTab("alerts")}
                className={cn(
                  "inline-flex items-center gap-1.5 px-2.5 h-7 rounded-md text-[12px] font-medium transition-colors cursor-pointer",
                  railTab === "alerts"
                    ? "bg-card text-foreground shadow-xs font-semibold"
                    : "text-text-secondary hover:text-foreground"
                )}
              >
                <span>Attention</span>
                {visibleAlerts.length > 0 && (
                  <span className="rounded-full bg-[var(--primary-tint)] text-primary px-1.5 text-[10.5px] font-semibold tabular-nums">
                    {visibleAlerts.length}
                  </span>
                )}
              </button>
              {canViewFinance && (
                <button
                  type="button"
                  onClick={() => setRailTab("recent")}
                  className={cn(
                    "inline-flex items-center gap-1.5 px-2.5 h-7 rounded-md text-[12px] font-medium transition-colors cursor-pointer",
                    railTab === "recent"
                      ? "bg-card text-foreground shadow-xs font-semibold"
                      : "text-text-secondary hover:text-foreground"
                  )}
                >
                  <span>Receipts</span>
                  {recentTransactions.length > 0 && (
                    <span className="rounded-full bg-surface-sunken border border-border px-1.5 text-[10.5px] tabular-nums">
                      {recentTransactions.length}
                    </span>
                  )}
                </button>
              )}
            </div>
          </div>

          {railTab === "alerts" || !canViewFinance ? (
            visibleAlerts.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center py-8 px-3">
                <CheckCircle2 className="size-7 text-[var(--success)] mb-2" />
                <p className="text-[13.5px] font-medium text-foreground">
                  All clear
                </p>
                <p className="text-xs text-text-muted mt-1">
                  No urgent operational alerts require attention right now.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-border overflow-y-auto thin-scrollbar max-h-[300px] pb-2">
                {visibleAlerts.map((alert) => {
                  const badgeVariant =
                    alert.priority === "critical"
                      ? "destructive"
                      : alert.priority === "warning"
                        ? "warning"
                        : "info";
                  return (
                    <div
                      key={alert.id}
                      className="py-3 first:pt-1 last:pb-1 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1 space-y-1">
                          <Badge
                            variant={badgeVariant}
                            dot
                            className="text-[10.5px] h-5 px-2"
                          >
                            {alert.priority === "critical"
                              ? "Urgent"
                              : alert.priority === "warning"
                                ? "Attention"
                                : "Notice"}
                          </Badge>
                          <p className="text-[13px] font-medium text-foreground leading-snug">
                            {alert.title}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setDismissedIds((prev) => ({
                              ...prev,
                              [alert.id]: true,
                            }))
                          }
                          aria-label={`Dismiss ${alert.title}`}
                          className="inline-flex size-6 shrink-0 items-center justify-center rounded-md text-text-muted hover:text-foreground hover:bg-surface-hover transition-colors cursor-pointer"
                        >
                          <X className="size-3.5" />
                        </button>
                      </div>
                      <Button
                        asChild
                        variant="outline"
                        size="xs"
                        className="h-7 text-[11.5px] gap-1"
                      >
                        <Link href={alert.actionHref}>
                          {alert.actionLabel}
                          <ArrowRight className="size-3" />
                        </Link>
                      </Button>
                    </div>
                  );
                })}
              </div>
            )
          ) : recentTransactions.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-8 px-3">
              <Receipt className="size-7 text-text-muted mb-2" />
              <p className="text-[13.5px] font-medium text-foreground">
                No recent receipts
              </p>
              <p className="text-xs text-text-muted mt-1">
                Collected tuition receipts will appear here.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-border overflow-y-auto thin-scrollbar max-h-[268px]">
              {recentTransactions.map((tx) => (
                <button
                  key={tx.id}
                  type="button"
                  onClick={() => onSelectTransaction(tx)}
                  className="w-full text-left py-2.5 px-1.5 rounded-lg hover:bg-surface-hover transition-colors flex items-center justify-between gap-2.5 cursor-pointer"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-[13px] font-medium text-foreground truncate">
                      {tx.studentName}
                    </p>
                    <p className="text-[11.5px] text-text-muted truncate tabular-nums">
                      {tx.className} · #{tx.receiptNumber}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-[13px] font-semibold font-mono text-foreground tabular-nums">
                      BDT {tx.amount.toLocaleString()}
                    </p>
                    <span className="text-[10.5px] text-text-muted uppercase">
                      {tx.method}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="pt-3.5 mt-3 border-t border-border flex items-center justify-between text-[12px] text-text-muted">
          <span>
            {railTab === "alerts" || !canViewFinance
              ? `${visibleAlerts.length} active alert${visibleAlerts.length === 1 ? "" : "s"}`
              : recentTransactions.length > 0
                ? "Click any receipt to inspect"
                : "0 receipts recorded in selected range"}
          </span>
          {canViewFinance && (
            <Link
              href="/finance/payments"
              className="font-medium text-primary hover:underline"
            >
              All Receipts
            </Link>
          )}
        </div>
      </section>
    </div>
  );
}
