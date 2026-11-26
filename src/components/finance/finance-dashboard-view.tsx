"use client";

import { useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useReducedMotion } from "framer-motion";
import {
  Receipt,
  Wallet,
  Banknote,
  Smartphone,
  TrendingUp,
  TrendingDown,
  AlertTriangle,
  ArrowUpRight,
  ArrowRight,
  Printer,
  CalendarDays,
  Users,
  Settings,
  BarChart3,
  Layers,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { CountUp } from "@/components/motion";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/empty-state";
import { PartitionBar } from "@/components/ui/stat-card-group";
import { CHART_AXIS_TICK, CHART_TOOLTIP_STYLE } from "@/components/dashboard/chart-tooltip";
import { WidgetErrorBoundary } from "@/components/feedback/widget-error-boundary";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PageHeader } from "@/components/layout/page-header";
import { formatCurrency, formatTaka } from "@/lib/finance-utils";
import type { FinanceDashboardData } from "@/features/finance/queries";

interface TrendChartProps {
  data: FinanceDashboardData["trendData"];
  isAnimationActive: boolean;
}

const FinanceTrendAreaChart = dynamic<TrendChartProps>(
  () =>
    import("recharts").then((recharts) => {
      const {
        ResponsiveContainer,
        AreaChart,
        Area,
        XAxis,
        YAxis,
        CartesianGrid,
        Tooltip: RechartsTooltip,
      } = recharts;

      function TrendAreaChart({ data, isAnimationActive }: TrendChartProps) {
        return (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart
              data={data}
              margin={{ top: 10, right: 10, left: -16, bottom: 0 }}
            >
              <defs>
                <linearGradient id="financeCashGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="var(--chart-1)" stopOpacity={0.22} />
                  <stop offset="95%" stopColor="var(--chart-1)" stopOpacity={0.01} />
                </linearGradient>
                <linearGradient id="financeDigitalGrad" x1="0" y1="0" x2="0" y2="1">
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
                dataKey="label"
                tick={CHART_AXIS_TICK}
                tickLine={false}
                axisLine={false}
              />
              <YAxis
                tick={CHART_AXIS_TICK}
                tickLine={false}
                axisLine={false}
                tickFormatter={(v: number) => `${v >= 1000 ? `${Math.round(v / 1000)}k` : v}`}
              />
              <RechartsTooltip
                contentStyle={CHART_TOOLTIP_STYLE}
                formatter={(value, name) => [
                  `BDT ${Number(value ?? 0).toLocaleString()}`,
                  name === "cash" ? "Cash Desk" : "Digital Channels",
                ]}
              />
              <Area
                type="monotone"
                dataKey="cash"
                stroke="var(--chart-1)"
                strokeWidth={2}
                fill="url(#financeCashGrad)"
                isAnimationActive={isAnimationActive}
              />
              <Area
                type="monotone"
                dataKey="online"
                stroke="var(--chart-2)"
                strokeWidth={2}
                fill="url(#financeDigitalGrad)"
                isAnimationActive={isAnimationActive}
              />
            </AreaChart>
          </ResponsiveContainer>
        );
      }

      return TrendAreaChart;
    }),
  {
    ssr: false,
    loading: () => <Skeleton className="h-full w-full rounded-md" />,
  }
);

interface Props {
  data: FinanceDashboardData;
}

export function FinanceDashboardView({ data }: Props) {
  const prefersReducedMotion = useReducedMotion();
  const {
    monthName,
    year,
    todayFormatted,
    summary,
    todayStats,
    trendData,
    methodDistribution,
    classDues,
    recentPayments,
    recentExpenses,
  } = data;

  const [activeTab, setActiveTab] = useState<"collections" | "expenses">("collections");

  const cashPct = todayStats.total > 0
    ? Math.round((todayStats.cash / todayStats.total) * 100)
    : 100;
  const onlinePct = 100 - cashPct;

  const totalMonthIncome = summary?.total_income || 0;
  const totalMonthExpense = summary?.total_expense || 0;
  const netBalance = summary?.net_balance || 0;
  const totalDue = summary?.tuition_due || 0;
  const collectionRate = summary?.collection_rate || 0;
  const expectedTuition = summary?.expected_tuition || 0;

  const quickLinks = [
    {
      href: "/finance/tuition/collect",
      icon: Receipt,
      label: "Collect Fees",
      primary: true,
    },
    {
      href: "/finance/daily-closing",
      icon: Banknote,
      label: "Daily Closing",
      primary: false,
    },
    {
      href: "/finance/tuition/overdue",
      icon: AlertTriangle,
      label: "Overdue Fees",
      primary: false,
    },
    {
      href: "/finance/fee-structure",
      icon: Settings,
      label: "Fee Structure",
      primary: false,
    },
    {
      href: "/finance/payroll",
      icon: Users,
      label: "Payroll",
      primary: false,
    },
    {
      href: "/finance/ledger?type=expense",
      icon: TrendingDown,
      label: "Expense Tracker",
      primary: false,
    },
    {
      href: "/finance/ledger?type=income",
      icon: TrendingUp,
      label: "Other Income",
      primary: false,
    },
    {
      href: "/finance/report/monthly",
      icon: BarChart3,
      label: "Audit Reports",
      primary: false,
    },
  ];

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* 1. Header with Cashier Actions */}
      <PageHeader
        icon={Wallet}
        title="Finance & Accounts"
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            <Badge
              variant="outline"
              className="px-3 py-1.5 h-8 text-xs font-semibold bg-card border-border text-foreground shadow-xs"
            >
              <CalendarDays size={13} className="mr-1 text-text-muted" />
              {monthName} {year}
            </Badge>

            <Button
              asChild
              variant="outline"
              size="sm"
            >
              <Link href="/finance/daily-closing">
                <Banknote className="mr-1.5 h-4 w-4 text-[var(--success)]" />
                Daily Closing
              </Link>
            </Button>

            <Button
              asChild
              variant="outline"
              size="sm"
            >
              <Link href="/finance/ledger?type=expense">
                <TrendingDown className="mr-1.5 h-4 w-4 text-[var(--danger)]" />
                Add Expense
              </Link>
            </Button>

            <Button
              asChild
              size="sm"
            >
              <Link href="/finance/tuition/collect">
                <Receipt className="mr-1.5 h-4 w-4" />
                Collect Fees
              </Link>
            </Button>
          </div>
        }
      />

      {/* 2. Cashier Counter Strip (Today's Live Drawer Status) */}
      <div className="rounded-xl border border-border bg-card p-5 shadow-[var(--shadow-card)]">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 mb-4 border-b border-border">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex rounded-full h-2.5 w-2.5 bg-[var(--success)] shrink-0" aria-hidden="true" />
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-semibold text-foreground tracking-tight">
                  Cashier Counter Status
                </h3>
                <Badge variant="success" dot className="text-[11px]">
                  Register Open
                </Badge>
              </div>
              <p className="text-xs text-text-muted mt-0.5">
                {todayFormatted}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Button
              asChild
              size="sm"
              variant="outline"
              className="h-8 text-xs font-medium"
            >
              <Link href="/finance/daily-closing">
                <Printer className="mr-1.5 h-3.5 w-3.5 text-text-muted" />
                Reconcile Cash Box
                <ArrowRight className="ml-1 h-3 w-3" />
              </Link>
            </Button>
          </div>
        </div>

        {/* 5-Column Live Cashier Metrics */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 sm:gap-4">
          {/* Today Collection */}
          <div className="p-3.5 rounded-xl bg-surface-sunken/70 border border-border flex flex-col justify-between">
            <div className="flex items-center justify-between text-text-muted mb-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider">Today Collection</span>
              <Receipt size={15} />
            </div>
            <div className="kpi-value text-xl sm:text-2xl text-foreground my-1 flex items-baseline gap-1">
              <CountUp
                to={todayStats.total}
                separator=","
                digitEffect="slide"
                duration={1.2}
              />
              <span className="text-xs sm:text-sm font-sans font-medium text-text-muted self-baseline">BDT</span>
            </div>
            <div className="flex items-center gap-1.5 text-[11px] text-text-muted">
              <Badge variant="outline" className="px-1.5 py-0 h-5 text-[10px] font-mono font-medium">
                {todayStats.receiptsCount} {todayStats.receiptsCount === 1 ? "Receipt" : "Receipts"}
              </Badge>
              <span>collected today</span>
            </div>
          </div>

          {/* Cash at Desk */}
          <div className="p-3.5 rounded-xl bg-surface-sunken/70 border border-border flex flex-col justify-between">
            <div className="flex items-center justify-between text-text-muted mb-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider">Cash Desk</span>
              <Banknote size={15} className="text-[var(--success)]" />
            </div>
            <div className="kpi-value text-xl sm:text-2xl text-foreground my-1 flex items-baseline gap-1">
              <CountUp
                to={todayStats.cash}
                separator=","
                digitEffect="slide"
                duration={1.2}
              />
              <span className="text-xs sm:text-sm font-sans font-medium text-text-muted self-baseline">BDT</span>
            </div>
            <p className="text-[11px] text-text-muted">
              Physical cash received ({cashPct}%)
            </p>
          </div>

          {/* Digital / Online */}
          <div className="p-3.5 rounded-xl bg-surface-sunken/70 border border-border flex flex-col justify-between">
            <div className="flex items-center justify-between text-text-muted mb-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider">Digital / Online</span>
              <Smartphone size={15} className="text-primary" />
            </div>
            <div className="kpi-value text-xl sm:text-2xl text-foreground my-1 flex items-baseline gap-1">
              <CountUp
                to={todayStats.online}
                separator=","
                digitEffect="slide"
                duration={1.2}
              />
              <span className="text-xs sm:text-sm font-sans font-medium text-text-muted self-baseline">BDT</span>
            </div>
            <p className="text-[11px] text-text-muted">
              bKash / Nagad / Bank ({onlinePct}%)
            </p>
          </div>

          {/* Expenses Today */}
          <div className="p-3.5 rounded-xl bg-surface-sunken/70 border border-border flex flex-col justify-between">
            <div className="flex items-center justify-between text-text-muted mb-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider">Paid Out Today</span>
              <TrendingDown size={15} className="text-[var(--danger)]" />
            </div>
            <div className="kpi-value text-xl sm:text-2xl text-[var(--danger-text)] my-1 flex items-baseline gap-1">
              <CountUp
                to={todayStats.expense}
                separator=","
                digitEffect="slide"
                duration={1.2}
              />
              <span className="text-xs sm:text-sm font-sans font-medium text-text-muted self-baseline">BDT</span>
            </div>
            <p className="text-[11px] text-text-muted">
              Cash vouchers paid today
            </p>
          </div>

          {/* Net Cash in Hand */}
          <div className="p-3.5 rounded-xl bg-[var(--primary-pale)] border border-primary/25 flex flex-col justify-between col-span-2 sm:col-span-1">
            <div className="flex items-center justify-between text-text-muted mb-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-primary font-sans">
                Net Drawer Cash
              </span>
              <Wallet size={15} className="text-primary" />
            </div>
            <div className="kpi-value text-xl sm:text-2xl text-primary my-1 flex items-baseline gap-1">
              <CountUp
                to={todayStats.netCash}
                separator=","
                digitEffect="slide"
                duration={1.2}
              />
              <span className="text-xs sm:text-sm font-sans font-medium text-text-muted self-baseline">BDT</span>
            </div>
            <p className="text-[11px] text-text-muted font-medium">
              Physical drawer verification
            </p>
          </div>
        </div>
      </div>

      {/* 3. Monthly Financial Overview (Executive Cards) */}
      <div className="rounded-xl border border-border bg-card overflow-hidden shadow-[var(--shadow-card)]">
        <div className="p-4 border-b border-border bg-surface-sunken/60 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-foreground tracking-tight">
            {monthName} {year} Financial Ledger
          </h3>
          <div className="flex items-center gap-2">
            <Badge variant="outline" className="text-xs font-mono flex items-center gap-1">
              <span>Tuition Collected:</span>
              <CountUp
                to={summary?.tuition_collected || 0}
                separator=","
                digitEffect="slide"
                duration={1.2}
              />
              <span>BDT</span>
            </Badge>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x divide-border">
          {/* Monthly Income */}
          <div className="p-4 sm:p-5 flex flex-col justify-between">
            <span className="text-[11.5px] font-medium uppercase tracking-[0.045em] text-text-muted">
              Total Income
            </span>
            <div className="kpi-value text-2xl sm:text-3xl text-foreground my-2 flex items-baseline gap-1">
              <CountUp
                to={totalMonthIncome}
                separator=","
                digitEffect="slide"
                duration={1.2}
              />
              <span className="text-sm sm:text-base font-sans font-medium text-text-muted self-baseline">BDT</span>
            </div>
            <p className="text-xs text-text-muted">
              Tuition + Other Income
            </p>
          </div>

          {/* Monthly Expenses */}
          <div className="p-4 sm:p-5 flex flex-col justify-between">
            <span className="text-[11.5px] font-medium uppercase tracking-[0.045em] text-text-muted">
              Total Expenses
            </span>
            <div className="kpi-value text-2xl sm:text-3xl text-foreground my-2 flex items-baseline gap-1">
              <CountUp
                to={totalMonthExpense}
                separator=","
                digitEffect="slide"
                duration={1.2}
              />
              <span className="text-sm sm:text-base font-sans font-medium text-text-muted self-baseline">BDT</span>
            </div>
            <p className="text-xs text-text-muted">
              Bills ({formatCurrency(totalMonthExpense - (summary?.salary_paid || 0))}) + Payroll
            </p>
          </div>

          {/* Net Balance */}
          <div className="p-4 sm:p-5 flex flex-col justify-between">
            <span className="text-[11.5px] font-medium uppercase tracking-[0.045em] text-text-muted">
              Net Balance
            </span>
            <div
              className={`kpi-value text-2xl sm:text-3xl my-2 flex items-baseline gap-1 ${
                netBalance >= 0 ? "text-foreground" : "text-[var(--danger-text)]"
              }`}
            >
              {netBalance < 0 && <span className="self-baseline mr-0.5">-</span>}
              <CountUp
                to={Math.abs(netBalance)}
                separator=","
                digitEffect="slide"
                duration={1.2}
              />
              <span className="text-sm sm:text-base font-sans font-medium text-text-muted self-baseline">BDT</span>
            </div>
            <p className="text-xs text-text-muted">
              {netBalance >= 0 ? "Surplus operational cash" : "Cash flow deficit"}
            </p>
          </div>

          {/* Outstanding Due */}
          <div className="p-4 sm:p-5 flex flex-col justify-between">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11.5px] font-medium uppercase tracking-[0.045em] text-text-muted">
                Tuition Due
              </span>
              {totalDue > 0 && (
                <Link
                  href="/finance/tuition/overdue"
                  className="text-[11px] font-semibold text-[var(--warning-text)] hover:underline shrink-0"
                >
                  Defaulters
                </Link>
              )}
            </div>
            <div className="kpi-value text-2xl sm:text-3xl text-[var(--warning-text)] my-2 flex items-baseline gap-1">
              <CountUp
                to={totalDue}
                separator=","
                digitEffect="slide"
                duration={1.2}
              />
              <span className="text-sm sm:text-base font-sans font-medium text-text-muted self-baseline">BDT</span>
            </div>
            <p className="text-xs text-text-muted">
              Unpaid tuition across all classes
            </p>
          </div>

          {/* Collection Rate */}
          <div className="p-4 sm:p-5 flex flex-col justify-between col-span-2 sm:col-span-1">
            <span className="text-[11.5px] font-medium uppercase tracking-[0.045em] text-text-muted">
              Collection Rate
            </span>
            <div className="kpi-value text-2xl sm:text-3xl text-primary my-2 flex items-baseline gap-1">
              <CountUp
                to={collectionRate}
                digitEffect="slide"
                duration={1.2}
              />
              <span className="text-sm sm:text-base font-sans font-medium text-text-muted self-baseline">%</span>
            </div>
            <div>
              <div className="w-full h-1.5 rounded-full bg-surface-sunken overflow-hidden">
                <div
                  className="h-full w-full bg-primary origin-left transition-transform duration-200 ease-out will-change-transform"
                  style={{ transform: `scaleX(${Math.min(100, Math.max(0, collectionRate)) / 100})` }}
                />
              </div>
              <p className="text-[11px] text-text-muted mt-1.5">
                Target: {formatCurrency(expectedTuition)}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* 4. Visual Analytics: 14-Day Timeline & Payment Channels */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6">
        {/* Left Column: 14-Day Collection Timeline Chart */}
        <div className="lg:col-span-8 bg-card rounded-xl border border-border p-5 shadow-[var(--shadow-card)] flex flex-col justify-between">
          <div>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4 pb-3 border-b border-border">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-lg bg-[var(--primary-tint)] text-primary">
                  <TrendingUp size={16} />
                </div>
                <h3 className="text-sm font-semibold text-foreground tracking-tight">
                  14-Day Collection Timeline
                </h3>
              </div>

              <div className="flex items-center gap-3 text-xs font-medium text-text-secondary">
                <span className="flex items-center gap-1.5">
                  <span className="size-2.5 rounded-full inline-block" style={{ backgroundColor: "var(--chart-1)" }} /> Cash Desk
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="size-2.5 rounded-full inline-block" style={{ backgroundColor: "var(--chart-2)" }} /> Digital / Bank
                </span>
              </div>
            </div>

            <div className="h-64 sm:h-72 w-full mt-2">
              {trendData.length === 0 ? (
                <div className="h-full flex items-center justify-center">
                  <EmptyState
                    compact
                    icons={[TrendingUp, Receipt]}
                    title="No collection activity"
                    description="No fee collection activity recorded in the last 14 days."
                  />
                </div>
              ) : (
                <WidgetErrorBoundary
                  title="Unable to render collection chart"
                  description="An error occurred while displaying the 14-day collection timeline."
                  compact
                >
                  <FinanceTrendAreaChart
                    data={trendData}
                    isAnimationActive={!prefersReducedMotion}
                  />
                </WidgetErrorBoundary>
              )}
            </div>
          </div>

          <div className="pt-3 mt-3 border-t border-border flex items-center justify-between text-xs text-text-muted">
            <span>Aggregated from verified tuition payments</span>
            <Link
              href="/finance/report/monthly"
              className="text-primary hover:text-primary-hover font-medium inline-flex items-center gap-1"
            >
              Full Monthly Audit Report <ArrowRight size={12} />
            </Link>
          </div>
        </div>

        {/* Right Column: Payment Channels Breakdown */}
        <div className="lg:col-span-4 bg-card rounded-xl border border-border p-5 shadow-[var(--shadow-card)] flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-3 mb-3 pb-3 border-b border-border">
              <h3 className="text-sm font-semibold text-foreground tracking-tight">
                Payment Channels
              </h3>
              <span className="text-xs font-mono font-semibold text-foreground tabular-nums">
                {formatTaka(summary?.tuition_collected || 0)}
              </span>
            </div>

            {/* Visual Ratio Bar */}
            <div className="my-3 p-3.5 rounded-xl bg-surface-sunken/70 border border-border">
              <div className="flex justify-between items-baseline mb-2 text-xs">
                <span className="text-text-muted font-medium">Channel Ratio</span>
                <span className="font-mono text-foreground font-semibold tabular-nums">
                  {cashPct}% Cash · {onlinePct}% Digital
                </span>
              </div>
              <PartitionBar
                showLegend={false}
                segments={[
                  {
                    id: "cash",
                    label: "Cash Desk",
                    value: todayStats.cash,
                    colorVar: "var(--chart-1)",
                  },
                  {
                    id: "online",
                    label: "Digital",
                    value: todayStats.online,
                    colorVar: "var(--chart-2)",
                  },
                ]}
              />
            </div>

            {/* Methods Breakdown List */}
            <div className="space-y-2 mt-3">
              {methodDistribution.length === 0 ? (
                <p className="text-xs text-text-muted text-center py-6">
                  No payment receipts recorded this month.
                </p>
              ) : (
                methodDistribution.map((item, idx) => (
                  <div
                    key={item.name}
                    className="flex items-center justify-between p-2.5 rounded-lg bg-surface-sunken/50 border border-border text-xs hover:border-border-strong transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className="size-2.5 rounded-full shrink-0"
                        style={{
                          backgroundColor:
                            item.color || (idx === 0 ? "var(--chart-1)" : "var(--chart-2)"),
                        }}
                      />
                      <div className="truncate">
                        <span className="font-semibold text-foreground">{item.name}</span>
                        <span className="text-[11px] text-text-muted font-mono ml-1.5">
                          ({item.count} receipts)
                        </span>
                      </div>
                    </div>
                    <div className="text-right font-mono shrink-0 tabular-nums">
                      <span className="font-semibold text-foreground">
                        {formatCurrency(item.value)}
                      </span>
                      <span className="text-[11px] text-text-muted ml-1">
                        ({item.percentage}%)
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="pt-3 mt-4 border-t border-border">
            <Button
              asChild
              variant="outline"
              size="sm"
              className="w-full text-xs font-medium"
            >
              <Link href="/finance/tuition/collect">
                <Receipt className="mr-1.5 h-3.5 w-3.5 text-primary" />
                Issue New Payment Receipt
              </Link>
            </Button>
          </div>
        </div>
      </div>

      {/* 5. Class-wise Tuition Due & Progress Table */}
      <div className="rounded-xl border border-border bg-card p-5 shadow-[var(--shadow-card)]">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-[var(--primary-tint)] text-primary">
              <Layers size={16} />
            </div>
            <h3 className="text-sm font-semibold text-foreground tracking-tight">
              Class-wise Fee Collection &amp; Outstanding Dues
            </h3>
          </div>

          <Button
            asChild
            variant="outline"
            size="sm"
            className="h-8 text-xs font-medium"
          >
            <Link href="/finance/tuition/overdue">
              <AlertTriangle className="mr-1.5 h-3.5 w-3.5 text-[var(--warning)]" />
              Overdue Defaulters List
            </Link>
          </Button>
        </div>

        {classDues.length === 0 ? (
          <EmptyState
            compact
            icons={[Layers, Receipt]}
            title={`No class fee structures for ${year}`}
            description="Configure class-wise fee structures to track expected revenue and collection progress."
            action={{ label: "Configure Fee Structure", href: "/finance/fee-structure" }}
          />
        ) : (
          <Table stickyHeader maxHeight="420px" containerClassName="shadow-none">
            <TableHeader>
              <TableRow>
                <TableHead>Class</TableHead>
                <TableHead className="text-center">Students</TableHead>
                <TableHead className="text-right">Monthly Rate</TableHead>
                <TableHead className="text-right">Expected</TableHead>
                <TableHead className="text-right">Collected</TableHead>
                <TableHead className="text-right">Outstanding Due</TableHead>
                <TableHead className="text-center w-36">Progress</TableHead>
                <TableHead className="text-center">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {classDues.map((item) => (
                <TableRow key={item.className}>
                  <TableCell className="font-semibold text-foreground text-sm">
                    {item.className}
                  </TableCell>
                  <TableCell className="text-center text-xs font-mono">
                    {item.studentCount}
                  </TableCell>
                  <TableCell className="text-right text-xs font-mono">
                    {item.monthlyFee > 0 ? formatCurrency(item.monthlyFee) : "—"}
                  </TableCell>
                  <TableCell className="text-right text-xs font-mono font-medium">
                    {formatCurrency(item.expected)}
                  </TableCell>
                  <TableCell className="text-right text-xs font-mono font-semibold text-[var(--success-text)]">
                    {formatCurrency(item.collected)}
                  </TableCell>
                  <TableCell className="text-right text-xs font-mono font-semibold">
                    {item.due > 0 ? (
                      <span className="text-[var(--warning-text)]">{formatCurrency(item.due)}</span>
                    ) : (
                      <span className="text-text-muted font-normal">BDT 0</span>
                    )}
                  </TableCell>
                  <TableCell className="text-center">
                    <div className="flex items-center gap-2 justify-center">
                      <div className="w-16 h-1.5 rounded-full bg-surface-sunken overflow-hidden">
                        <div
                          className={`h-full w-full origin-left transition-transform duration-200 ease-out will-change-transform ${
                            item.progressPct >= 80
                              ? "bg-[var(--success)]"
                              : item.progressPct >= 50
                              ? "bg-primary"
                              : "bg-[var(--warning)]"
                          }`}
                          style={{ transform: `scaleX(${Math.min(100, Math.max(0, item.progressPct)) / 100})` }}
                        />
                      </div>
                      <span className="text-[11px] font-mono text-text-muted w-7 text-right">
                        {item.progressPct}%
                      </span>
                    </div>
                  </TableCell>
                  <TableCell className="text-center">
                    <Link
                      href={`/finance/tuition/overdue?class_name=${encodeURIComponent(
                        item.className
                      )}`}
                      className="text-xs text-primary hover:text-primary-hover font-medium inline-flex items-center gap-0.5"
                    >
                      Defaulters
                      <ArrowUpRight size={12} />
                    </Link>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </div>

      {/* 6. Recent Activity Register (Dual Tabs) */}
      <div className="rounded-xl border border-border bg-card p-5 shadow-[var(--shadow-card)]">
        <Tabs
          defaultValue="collections"
          value={activeTab}
          onValueChange={(v) => setActiveTab(v as "collections" | "expenses")}
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4 pb-1 border-b border-border">
            <h3 className="text-sm font-semibold text-foreground tracking-tight">
              Live Transaction Register
            </h3>

            <TabsList className="w-auto border-b-0">
              <TabsTrigger
                value="collections"
                className="gap-2"
              >
                <Receipt className="h-4 w-4" strokeWidth={1.6} />
                Fee Receipts ({recentPayments.length})
              </TabsTrigger>
              <TabsTrigger
                value="expenses"
                className="gap-2"
              >
                <TrendingDown className="h-4 w-4" strokeWidth={1.6} />
                Expense Vouchers ({recentExpenses.length})
              </TabsTrigger>
            </TabsList>
          </div>

          {/* Collections Tab */}
          <TabsContent value="collections" className="space-y-4">
            {recentPayments.length === 0 ? (
              <EmptyState
                compact
                icons={[Receipt, Banknote]}
                title="No tuition payments recorded yet"
                description="Collect student tuition fees to see live receipts appear here."
                action={{ label: "Collect Fees", href: "/finance/tuition/collect" }}
              />
            ) : (
              <Table stickyHeader maxHeight="420px" containerClassName="shadow-none">
                <TableHeader>
                  <TableRow>
                    <TableHead>Receipt No</TableHead>
                    <TableHead>Student</TableHead>
                    <TableHead>Class &amp; Roll</TableHead>
                    <TableHead>Fee Type</TableHead>
                    <TableHead>Channel</TableHead>
                    <TableHead className="text-right">Amount Paid</TableHead>
                    <TableHead className="text-right">Date &amp; Time</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {recentPayments.map((p, idx) => {
                    const studentName =
                      p.student_name ||
                      (Array.isArray(p.students) ? p.students[0]?.name : p.students?.name) ||
                      "Student";
                    const method = (p.payment_method || "cash").toUpperCase();
                    const isCash = method === "CASH";
                    const formattedDate = p.payment_date
                      ? new Date(p.payment_date).toLocaleDateString("en-GB", {
                          day: "2-digit",
                          month: "short",
                          hour: "2-digit",
                          minute: "2-digit",
                        })
                      : "—";

                    return (
                      <TableRow key={`${p.receipt_number}-${idx}`} className="group">
                        <TableCell className="font-mono text-xs font-semibold text-primary">
                          {p.receipt_number}
                        </TableCell>
                        <TableCell className="font-medium text-foreground group-hover:text-primary transition-colors text-sm">
                          {studentName}
                        </TableCell>
                        <TableCell className="text-xs text-text-muted">
                          {p.class_name} {p.section ? `(${p.section})` : ""} {p.roll ? `• Roll ${p.roll}` : ""}
                        </TableCell>
                        <TableCell className="text-xs">
                          <Badge variant="neutral" className="capitalize text-[11px]">
                            {p.fee_type || "tuition"}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-xs">
                          <Badge
                            variant={isCash ? "default" : "success"}
                            className="text-[11px] font-semibold"
                          >
                            {method}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right font-mono text-sm font-semibold text-[var(--success-text)]">
                          +{formatTaka(p.amount_paid)}
                        </TableCell>
                        <TableCell className="text-right text-xs text-text-muted font-mono">
                          {formattedDate}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            )}
            <div className="pt-2 flex items-center justify-between text-xs">
              <span className="text-text-muted">Showing latest 8 fee receipts</span>
              <Link
                href="/finance/tuition/collect"
                className="text-primary hover:text-primary-hover font-semibold inline-flex items-center gap-1"
              >
                Go to Fee Collection Desk <ArrowRight size={12} />
              </Link>
            </div>
          </TabsContent>

          {/* Expenses Tab */}
          <TabsContent value="expenses" className="space-y-4">
            {recentExpenses.length === 0 ? (
              <EmptyState
                compact
                icons={[TrendingDown, Receipt]}
                title="No expense records yet"
                description="Add institutional expense vouchers to track outflows."
                action={{ label: "Open Expense Tracker", href: "/finance/ledger?type=expense" }}
              />
            ) : (
              <Table stickyHeader maxHeight="420px" containerClassName="shadow-none">
                <TableHeader>
                  <TableRow>
                    <TableHead>Category</TableHead>
                    <TableHead>Description / Vendor</TableHead>
                    <TableHead>Method</TableHead>
                    <TableHead className="text-right">Amount</TableHead>
                    <TableHead className="text-right">Date</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {recentExpenses.map((e, idx) => (
                    <TableRow key={`${e.id}-${idx}`}>
                      <TableCell className="font-semibold text-foreground text-xs uppercase tracking-wider">
                        <Badge variant="neutral" className="text-[11px]">
                          {e.category}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-xs text-foreground font-medium">
                        {e.description || "School Expense"}
                      </TableCell>
                      <TableCell className="text-xs font-mono uppercase text-text-muted">
                        {e.payment_method || "CASH"}
                      </TableCell>
                      <TableCell className="text-right font-mono text-sm font-semibold text-[var(--danger-text)]">
                        -{formatTaka(e.amount)}
                      </TableCell>
                      <TableCell className="text-right text-xs text-text-muted font-mono">
                        {e.expense_date}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
            <div className="pt-2 flex items-center justify-between text-xs">
              <span className="text-text-muted">Showing latest expense vouchers</span>
              <Link
                href="/finance/ledger?type=expense"
                className="text-primary hover:text-primary-hover font-semibold inline-flex items-center gap-1"
              >
                Open Expense Tracker <ArrowRight size={12} />
              </Link>
            </div>
          </TabsContent>
        </Tabs>
      </div>

      {/* 7. Financial Modules Navigation Hub */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-semibold text-foreground tracking-tight">
            Financial Modules &amp; Operations
          </h3>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
          {quickLinks.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="group block focus-visible:outline-none"
            >
              <div
                className={`rounded-xl p-4 sm:p-5 border transition-all duration-200 h-full flex flex-col justify-between shadow-[var(--shadow-card)] ${
                  link.primary
                    ? "bg-[var(--primary-pale)] border-primary/30 hover:border-primary"
                    : "bg-card border-border hover:border-border-strong hover:bg-surface-hover"
                }`}
              >
                <div>
                  <div
                    className={`h-9 w-9 rounded-lg flex items-center justify-center mb-3 transition-colors ${
                      link.primary
                        ? "bg-primary text-primary-foreground"
                        : "bg-surface-sunken text-text-muted group-hover:text-primary border border-border"
                    }`}
                  >
                    <link.icon size={18} strokeWidth={1.8} />
                  </div>
                  <h4 className="text-sm font-semibold text-foreground group-hover:text-primary transition-colors">
                    {link.label}
                  </h4>
                </div>
                <div className="pt-3 mt-3 border-t border-border flex items-center justify-between text-[11px] font-medium text-text-muted group-hover:text-primary">
                  <span>Open Module</span>
                  <ArrowRight size={12} className="group-hover:translate-x-0.5 transition-transform" />
                </div>
              </div>
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}
