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
import { ArrowRight, Banknote, Globe, AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { PartitionBar } from "@/components/ui/stat-card-group";
import { AnimatedCounter } from "@/components/motion";
import {
  CHART_AXIS_TICK,
  CHART_LINE_CURSOR,
  CHART_TOOLTIP_STYLE,
  CHART_TOOLTIP_ITEM_STYLE,
  CHART_TOOLTIP_LABEL_STYLE,
} from "./chart-tooltip";

interface CollectionTrendItem {
  date: string;
  formattedDate: string;
  cash: number;
  online: number;
  total: number;
}

interface MethodDistributionItem {
  name: string;
  value: number;
  percentage: number;
  count: number;
  color: string;
}

interface DueByClassItem {
  className: string;
  due: number;
  expected: number;
  collected: number;
}

interface Props {
  totalCollection: number;
  cashCollection: number;
  onlineCollection: number;
  todayCollection: number | { total: number; cash: number; online: number };
  todayCollectionBreakdown?: { total: number; cash: number; online: number };
  totalOutstandingDue: number;
  dueByClass: DueByClassItem[];
  onlineGateways: {
    successCount: number;
    pendingCount: number;
    failedCount: number;
  };
  collectionTrend: CollectionTrendItem[];
  methodDistribution: MethodDistributionItem[];
  onDateClick?: (date: string) => void;
}

function extractClickedDate(
  state: unknown,
  trend: CollectionTrendItem[]
): string | undefined {
  if (!state || typeof state !== "object") return undefined;
  if ("activePayload" in state && Array.isArray(state.activePayload)) {
    const first = state.activePayload[0] as
      | { payload?: { date?: unknown } }
      | undefined;
    if (typeof first?.payload?.date === "string") return first.payload.date;
  }
  if ("activeTooltipIndex" in state) {
    const idx = Number(state.activeTooltipIndex);
    if (Number.isInteger(idx) && idx >= 0 && idx < trend.length) {
      return trend[idx]?.date;
    }
  }
  return undefined;
}

export function FinanceWidgets({
  totalCollection,
  cashCollection,
  onlineCollection,
  todayCollection,
  todayCollectionBreakdown,
  totalOutstandingDue,
  dueByClass,
  onlineGateways,
  collectionTrend,
  methodDistribution,
  onDateClick,
}: Props) {
  const prefersReducedMotion = useReducedMotion();
  const todayCashValue =
    todayCollectionBreakdown?.cash ??
    (typeof todayCollection === "object" && todayCollection !== null
      ? todayCollection.cash
      : todayCollection);
  const maxDue = Math.max(...dueByClass.map((d) => d.due), 1);
  const cashPct =
    totalCollection > 0
      ? Math.round((cashCollection / totalCollection) * 100)
      : 0;
  const onlinePct = totalCollection > 0 ? 100 - cashPct : 0;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <section
          aria-label="Collection Timeline"
          className="lg:col-span-8 bg-card rounded-xl border border-border p-5 sm:p-6 shadow-[var(--shadow-card)] flex flex-col justify-between"
        >
          <div>
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4 pb-3 border-b border-border">
              <h3 className="text-[15px] font-semibold text-foreground">
                Collection Timeline
              </h3>

              <div className="flex items-center gap-3">
                <div className="hidden sm:flex items-center gap-3 text-xs font-medium text-text-secondary">
                  <span className="flex items-center gap-1.5">
                    <span
                      className="size-2 rounded-full inline-block"
                      style={{ backgroundColor: "var(--chart-1)" }}
                    />
                    Cash
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span
                      className="size-2 rounded-full inline-block"
                      style={{ backgroundColor: "var(--chart-2)" }}
                    />
                    Online
                  </span>
                </div>
                <Button variant="outline" size="xs" asChild className="h-8 gap-1.5">
                  <Link href="/finance">
                    Finance Hub{" "}
                    <ArrowRight className="size-3.5" strokeWidth={1.75} />
                  </Link>
                </Button>
              </div>
            </div>

            <div className="h-56 sm:h-64 w-full min-w-0 mt-2">
              {collectionTrend.length === 0 ? (
                <div className="h-full flex items-center justify-center text-center p-6 text-text-muted text-sm">
                  No collection records for this period
                </div>
              ) : (
                <ResponsiveContainer width="100%" height={240} minWidth={0}>
                  <AreaChart
                    data={collectionTrend}
                    margin={{ top: 8, right: 8, left: -16, bottom: 0 }}
                    onClick={(state) => {
                      const d = extractClickedDate(state, collectionTrend);
                      if (d && onDateClick) onDateClick(d);
                    }}
                  >
                    <defs>
                      <linearGradient id="cashIndigoGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="var(--chart-1)" stopOpacity={0.22} />
                        <stop offset="95%" stopColor="var(--chart-1)" stopOpacity={0.01} />
                      </linearGradient>
                      <linearGradient id="onlineTealGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="var(--chart-2)" stopOpacity={0.2} />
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
                    />
                    <YAxis
                      tick={CHART_AXIS_TICK}
                      tickLine={false}
                      axisLine={false}
                      tickFormatter={(v) =>
                        `${v >= 1000 ? `${v / 1000}k` : v}`
                      }
                    />
                    <RechartsTooltip
                      cursor={CHART_LINE_CURSOR}
                      contentStyle={CHART_TOOLTIP_STYLE}
                      itemStyle={CHART_TOOLTIP_ITEM_STYLE}
                      labelStyle={CHART_TOOLTIP_LABEL_STYLE}
                      formatter={(value, name) => [
                        `BDT ${Number(value ?? 0).toLocaleString()}`,
                        name === "cash" ? "Cash Desk" : "Online Gateway",
                      ]}
                    />
                    <Area
                      type="monotone"
                      dataKey="cash"
                      stroke="var(--chart-1)"
                      strokeWidth={2}
                      fill="url(#cashIndigoGrad)"
                      isAnimationActive={!prefersReducedMotion}
                    />
                    <Area
                      type="monotone"
                      dataKey="online"
                      stroke="var(--chart-2)"
                      strokeWidth={2}
                      fill="url(#onlineTealGrad)"
                      isAnimationActive={!prefersReducedMotion}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>
        </section>

        <section
          aria-label="Payment Channels Breakdown"
          className="lg:col-span-4 bg-card rounded-xl border border-border p-5 sm:p-6 shadow-[var(--shadow-card)] flex flex-col justify-between"
        >
          <div>
            <div className="flex items-center justify-between gap-3 mb-4 pb-3 border-b border-border">
              <h3 className="text-[15px] font-semibold text-foreground">
                Payment Channels
              </h3>
              <span className="text-sm font-semibold text-foreground font-mono tabular-nums flex items-baseline gap-1">
                <span className="text-text-muted font-sans text-xs">BDT</span>
                <AnimatedCounter
                  to={totalCollection}
                  separator=","
                  duration={0.7}
                />
              </span>
            </div>

            <div className="py-3 px-3.5 rounded-lg bg-surface-sunken/70 border border-border/70 mb-3">
              <div className="flex justify-between items-baseline mb-2 text-xs">
                <span className="text-text-muted font-medium">
                  Channel Split
                </span>
                <span className="text-foreground font-medium tabular-nums">
                  {cashPct}% Cash · {onlinePct}% Digital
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
                    label: "Online",
                    value: onlineCollection,
                    colorVar: "var(--chart-2)",
                  },
                ]}
              />
            </div>

            <div className="divide-y divide-border">
              {methodDistribution.length === 0 ? (
                <p className="text-xs text-text-muted text-center py-6">
                  No receipts recorded
                </p>
              ) : (
                methodDistribution.map((item, idx) => (
                  <div
                    key={item.name}
                    className="flex items-center justify-between py-2.5 text-[13px]"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="size-2.5 rounded-full shrink-0"
                        style={{
                          backgroundColor:
                            item.color && item.color !== "#1E293B"
                              ? item.color
                              : idx === 0
                                ? "var(--chart-1)"
                                : "var(--chart-2)",
                        }}
                        aria-hidden="true"
                      />
                      <span className="font-medium text-foreground truncate">
                        {item.name}
                      </span>
                      <span className="text-xs text-text-muted tabular-nums">
                        ({item.count})
                      </span>
                    </div>
                    <div className="text-right shrink-0 tabular-nums font-mono">
                      <span className="font-semibold text-foreground">
                        BDT {item.value.toLocaleString()}
                      </span>
                      <span className="text-xs text-text-muted ml-1">
                        ({item.percentage}%)
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="pt-3 mt-3 border-t border-border flex justify-end">
            <Link
              href="/finance/payments"
              className="text-[13px] text-primary font-medium hover:underline inline-flex items-center gap-1.5"
            >
              All Transactions{" "}
              <ArrowRight className="size-3.5" strokeWidth={1.75} />
            </Link>
          </div>
        </section>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        <section className="bg-card rounded-xl border border-border p-5 sm:p-6 shadow-[var(--shadow-card)] flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-3 pb-2.5 border-b border-border">
              <div className="flex items-center gap-2">
                <Banknote
                  className="size-4 text-text-muted"
                  strokeWidth={1.75}
                />
                <h4 className="text-sm font-semibold text-foreground">
                  Cash Desk Status
                </h4>
              </div>
              <Badge variant="success" dot className="text-[11px]">
                In-Hand
              </Badge>
            </div>

            <div className="space-y-3">
              <div className="p-3.5 rounded-lg bg-surface-sunken/70 border border-border/70">
                <p className="text-xs text-text-muted font-medium">
                  Today&apos;s Cash Intake
                </p>
                <div className="kpi-value text-2xl text-foreground mt-1 flex items-baseline gap-1.5">
                  <span className="text-xs font-sans font-medium text-text-muted">
                    BDT
                  </span>
                  <AnimatedCounter
                    to={todayCashValue}
                    separator=","
                    duration={0.7}
                  />
                </div>
              </div>

              <div className="flex justify-between items-center pt-1">
                <div>
                  <p className="text-[11px] text-text-muted uppercase tracking-wider font-medium">
                    Period Cash Total
                  </p>
                  <div className="font-semibold text-[15px] text-foreground tabular-nums font-mono flex items-baseline gap-1 mt-0.5">
                    <span className="text-xs text-text-muted font-sans">BDT</span>
                    <AnimatedCounter
                      to={cashCollection}
                      separator=","
                      duration={0.7}
                    />
                  </div>
                </div>
                <Button size="xs" variant="outline" asChild className="h-8 gap-1.5">
                  <Link href="/finance/daily-closing">
                    Daily Closing{" "}
                    <ArrowRight className="size-3.5" strokeWidth={1.75} />
                  </Link>
                </Button>
              </div>
            </div>
          </div>
        </section>

        <section className="bg-card rounded-xl border border-border p-5 sm:p-6 shadow-[var(--shadow-card)] flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-3 pb-2.5 border-b border-border">
              <div className="flex items-center gap-2">
                <Globe className="size-4 text-text-muted" strokeWidth={1.75} />
                <h4 className="text-sm font-semibold text-foreground">
                  Digital Gateways
                </h4>
              </div>
              <span className="text-[11px] font-medium text-text-muted">
                SSL / Direct
              </span>
            </div>

            <div className="grid grid-cols-3 divide-x divide-border rounded-lg bg-surface-sunken/70 border border-border/70 py-3 my-1">
              <div className="px-2 text-center">
                <span className="text-base font-semibold text-[var(--success-text)] tabular-nums font-mono block">
                  {onlineGateways.successCount}
                </span>
                <p className="text-[11px] text-text-muted">Success</p>
              </div>
              <div className="px-2 text-center">
                <span className="text-base font-semibold text-[var(--warning-text)] tabular-nums font-mono block">
                  {onlineGateways.pendingCount}
                </span>
                <p className="text-[11px] text-text-muted">Pending</p>
              </div>
              <div className="px-2 text-center">
                <span className="text-base font-semibold text-[var(--danger-text)] tabular-nums font-mono block">
                  {onlineGateways.failedCount}
                </span>
                <p className="text-[11px] text-text-muted">Failed</p>
              </div>
            </div>
          </div>

          <div className="pt-3 mt-3 border-t border-border flex justify-between items-center text-[13px]">
            <span className="text-text-secondary text-xs tabular-nums font-mono">
              Digital: BDT {onlineCollection.toLocaleString()}
            </span>
            <Link
              href="/finance/tuition/collect"
              className="text-primary font-medium hover:underline inline-flex items-center gap-1"
            >
              Collect <ArrowRight className="size-3.5" strokeWidth={1.75} />
            </Link>
          </div>
        </section>

        <section className="bg-card rounded-xl border border-border p-5 sm:p-6 shadow-[var(--shadow-card)] flex flex-col justify-between md:col-span-2 lg:col-span-1">
          <div>
            <div className="flex items-center justify-between mb-3 pb-2.5 border-b border-border">
              <div className="flex items-center gap-2">
                <AlertCircle
                  className="size-4 text-[var(--warning)]"
                  strokeWidth={1.75}
                />
                <h4 className="text-sm font-semibold text-foreground">
                  Outstanding Dues
                </h4>
              </div>
              <span className="text-xs font-semibold text-[var(--warning-text)] font-mono tabular-nums flex items-baseline gap-1">
                <span className="font-sans">BDT</span>
                <AnimatedCounter
                  to={totalOutstandingDue}
                  separator=","
                  duration={0.7}
                />
              </span>
            </div>

            <div className="space-y-2.5 mt-1">
              {dueByClass.length === 0 ? (
                <div className="py-6 text-center text-xs text-text-muted">
                  No outstanding dues
                </div>
              ) : (
                dueByClass.slice(0, 4).map((d) => {
                  const pct = (d.due / maxDue) * 100;
                  return (
                    <div key={d.className} className="space-y-1">
                      <div className="flex justify-between text-[13px]">
                        <span className="font-medium text-foreground">
                          {d.className}
                        </span>
                        <span className="font-medium text-[var(--warning-text)] font-mono tabular-nums">
                          BDT {d.due.toLocaleString()}
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-surface-sunken overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{
                            width: `${Math.max(pct, d.due > 0 ? 5 : 0)}%`,
                            backgroundColor: "var(--chart-4)",
                          }}
                        />
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <div className="pt-3 mt-3 border-t border-border flex justify-end">
            <Link
              href="/finance/tuition/overdue?month=all"
              className="text-[13px] font-medium text-primary hover:underline inline-flex items-center gap-1"
            >
              Defaulter Register{" "}
              <ArrowRight className="size-3.5" strokeWidth={1.75} />
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}
