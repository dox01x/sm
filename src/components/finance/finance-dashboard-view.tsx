"use client";

import { useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useReducedMotion } from "@/lib/hooks/use-reduced-motion";
import {
  Receipt,
  Wallet,
  Banknote,
  TrendingUp,
  TrendingDown,
  Printer,
  Layers,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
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
import { WalletBalancesWidget } from "@/components/finance/wallet-balances-widget";
import { ROUTE_TERMINOLOGY } from "@/config/terminology";
import { formatCurrency, formatTaka } from "@/lib/finance-utils";
import { formatDhakaDate } from "@/lib/date-utils";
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
          <ResponsiveContainer width="100%" height={260} minWidth={0}>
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
                tickFormatter={(v: number) =>
                  v >= 1000 ? `${Number((v / 1000).toFixed(1))}k` : String(v)
                }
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
    todayDateStr,
    todayFormatted,
    isRegisterClosed,
    summary,
    todayStats,
    trendData,
    methodDistribution,
    classDues,
    recentPayments,
    recentExpenses,
  } = data;

  const [activeTab, setActiveTab] = useState<"collections" | "expenses">("collections");

  const monthTotalMethodAmount = methodDistribution.reduce((sum, item) => sum + item.value, 0);
  const monthCashTotal = methodDistribution
    .filter((item) => item.name === "Cash Desk")
    .reduce((sum, item) => sum + item.value, 0);
  const monthDigitalTotal = Math.max(0, monthTotalMethodAmount - monthCashTotal);
  const monthCashPct =
    monthTotalMethodAmount > 0 ? Math.round((monthCashTotal / monthTotalMethodAmount) * 100) : 0;
  const monthDigitalPct = monthTotalMethodAmount > 0 ? 100 - monthCashPct : 0;

  const totalMonthIncome = summary?.total_income || 0;
  const totalMonthExpense = summary?.total_expense || 0;
  const netBalance = summary?.net_balance || 0;
  const totalDue = summary?.tuition_due || 0;
  const collectionRate = summary?.collection_rate || 0;

  return (
    <div className="space-y-6">
      {/* 1. Header with Cashier Actions */}
      <PageHeader
        icon={Wallet}
        title={ROUTE_TERMINOLOGY["/finance"].title}
        meta={<span>{monthName} {year}</span>}
        actions={
          <div className="grid grid-cols-2 sm:flex sm:flex-wrap sm:items-center gap-2 w-full sm:w-auto">
            <Button
              asChild
              variant="outline"
              size="sm"
              className="w-full sm:w-auto min-w-0"
            >
              <Link href="/finance/ledger?type=expense">
                <TrendingDown className="mr-1.5 h-4 w-4" />
                Add Expense
              </Link>
            </Button>

            <Button
              asChild
              size="sm"
              className="w-full sm:w-auto min-w-0"
            >
              <Link href="/finance/tuition/collect">
                <Receipt className="mr-1.5 h-4 w-4" />
                Collect Fees
              </Link>
            </Button>
          </div>
        }
      />

      {/* Live 5-Wallet Balances & Move Money */}
      <WidgetErrorBoundary title="Wallet Balances">
        <WalletBalancesWidget
          initialWallets={data.initialWallets}
          initialBreakdown={data.initialWalletBreakdown}
        />
      </WidgetErrorBoundary>

      {/* 2. Today's Counter & Monthly Summary */}
      <div className="rounded-2xl border border-border bg-card overflow-hidden shadow-[var(--shadow-card)]">
        <div className="px-5 py-3.5 border-b border-border flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13.5px] tabular-nums">
            <span className="font-semibold text-foreground">
              Today ({todayFormatted})
            </span>
            <span aria-hidden="true" className="text-text-muted">·</span>
            <span className="text-text-secondary">
              Collected <strong className="font-semibold text-foreground">{formatCurrency(todayStats.total)}</strong>
              {" "}({todayStats.receiptsCount} {todayStats.receiptsCount === 1 ? "receipt" : "receipts"})
            </span>
            <span aria-hidden="true" className="text-text-muted">·</span>
            <span className="text-text-secondary">
              Cash <strong className="font-medium text-foreground">{formatCurrency(todayStats.cash)}</strong>
            </span>
            <span aria-hidden="true" className="text-text-muted">·</span>
            <span className="text-text-secondary">
              Digital <strong className="font-medium text-foreground">{formatCurrency(todayStats.online)}</strong>
            </span>
            {todayStats.expense > 0 && (
              <>
                <span aria-hidden="true" className="text-text-muted">·</span>
                <span className="text-[var(--danger-text)]">
                  Paid out {formatCurrency(todayStats.expense)}
                </span>
              </>
            )}
            <span aria-hidden="true" className="text-text-muted">·</span>
            <span className="text-text-secondary">
              Drawer <strong className="font-semibold text-primary">{formatCurrency(todayStats.netCash)}</strong>
            </span>
            {isRegisterClosed && (
              <Badge variant="neutral" className="text-[12px]">
                Closed
              </Badge>
            )}
          </div>

          <Button
            asChild
            size="sm"
            variant="outline"
            className="h-8 font-medium shrink-0"
          >
            <Link href="/finance/daily-closing">
              <Printer className="mr-1.5 h-3.5 w-3.5 text-text-muted" />
              Daily Closing
            </Link>
          </Button>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 sm:divide-x divide-border">
          <div className="p-4 sm:p-5">
            <span className="text-[13px] font-medium text-text-muted">
              {monthName} Income
            </span>
            <div className="kpi-value text-xl sm:text-2xl text-foreground mt-1 tabular-nums">
              {formatCurrency(totalMonthIncome)}
            </div>
          </div>

          <div className="p-4 sm:p-5">
            <span className="text-[13px] font-medium text-text-muted">
              {monthName} Expenses
            </span>
            <div className="kpi-value text-xl sm:text-2xl text-foreground mt-1 tabular-nums">
              {formatCurrency(totalMonthExpense)}
            </div>
          </div>

          <div className="p-4 sm:p-5">
            <span className="text-[13px] font-medium text-text-muted">
              Net Balance
            </span>
            <div
              className={`kpi-value text-xl sm:text-2xl mt-1 tabular-nums ${netBalance >= 0 ? "text-foreground" : "text-[var(--danger-text)]"
                }`}
            >
              {netBalance < 0 ? `-${formatCurrency(Math.abs(netBalance))}` : formatCurrency(netBalance)}
            </div>
          </div>

          <div className="p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[13px] font-medium text-text-muted">
                Tuition Due ({collectionRate}% paid)
              </span>
              {totalDue > 0 && (
                <Link
                  href="/finance/tuition/overdue"
                  className="text-[12.5px] font-medium text-[var(--link)] hover:underline shrink-0"
                >
                  Unpaid list
                </Link>
              )}
            </div>
            <div className="kpi-value text-xl sm:text-2xl text-[var(--warning-text)] mt-1 tabular-nums">
              {formatCurrency(totalDue)}
            </div>
          </div>
        </div>
      </div>

      {/* 3. Visual Analytics: 14-Day Timeline & Payment Channels */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6">
        {/* Left Column: 14-Day Collection Timeline Chart */}
        <div className="lg:col-span-8 bg-card rounded-2xl border border-border p-5 shadow-[var(--shadow-card)] flex flex-col justify-between">
          <div>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4 pb-3 border-b border-border">
              <h2 className="text-[16px] font-semibold tracking-[-0.015em] text-foreground">
                14-Day Collection Timeline
              </h2>

              <div className="flex items-center gap-3 text-xs font-medium text-text-secondary">
                <span className="flex items-center gap-1.5">
                  <span className="size-2.5 rounded-full inline-block" style={{ backgroundColor: "var(--chart-1)" }} /> Cash Desk
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="size-2.5 rounded-full inline-block" style={{ backgroundColor: "var(--chart-2)" }} /> Digital
                </span>
              </div>
            </div>

            <div className="h-64 sm:h-72 w-full mt-2">
              {trendData.length === 0 ? (
                <div className="h-full flex items-center justify-center">
                  <EmptyState
                    compact
                    icons={[TrendingUp, Receipt]}
                    title="No payments"
                    description="No payments in the last 14 days."
                  />
                </div>
              ) : (
                <WidgetErrorBoundary
                  title="Could not load chart"
                  description="Try reloading the page."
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

          <div className="pt-3 mt-3 border-t border-border flex flex-wrap items-center justify-end gap-4 text-xs">
            <Link
              href={`/finance/daily-closing?date=${todayDateStr}`}
              className="text-primary hover:underline font-medium"
            >
              Daily Closing
            </Link>
            <Link
              href="/finance/report/monthly"
              className="text-primary hover:underline font-medium"
            >
              Monthly Report
            </Link>
          </div>
        </div>

        {/* Right Column: Payment Channels Breakdown */}
        <div className="lg:col-span-4 bg-card rounded-2xl border border-border p-5 shadow-[var(--shadow-card)] flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-3 mb-3 pb-3 border-b border-border">
              <h2 className="text-[16px] font-semibold tracking-[-0.015em] text-foreground">
                Payment Channels
              </h2>
              <span className="text-xs font-mono font-semibold text-foreground tabular-nums">
                {formatTaka(monthTotalMethodAmount)}
              </span>
            </div>

            <div className="my-3 space-y-2">
              <div className="flex justify-between items-baseline text-xs">
                <span className="text-text-muted font-medium">Channel ratio</span>
                <span className="font-mono text-foreground font-medium tabular-nums">
                  {monthCashPct}% Cash · {monthDigitalPct}% Digital
                </span>
              </div>
              <PartitionBar
                showLegend={false}
                segments={[
                  {
                    id: "cash",
                    label: "Cash Desk",
                    value: monthCashTotal,
                    colorVar: "var(--chart-1)",
                  },
                  {
                    id: "online",
                    label: "Digital",
                    value: monthDigitalTotal,
                    colorVar: "var(--chart-2)",
                  },
                ]}
              />
            </div>

            {/* Methods Breakdown List */}
            <div className="divide-y divide-border mt-3">
              {methodDistribution.length === 0 ? (
                <p className="text-xs text-text-muted text-center py-6">
                  No payment receipts recorded this month.
                </p>
              ) : (
                methodDistribution.map((item, idx) => (
                  <div
                    key={item.name}
                    className="flex items-center justify-between py-2.5 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <div
                        className="size-2 rounded-full shrink-0"
                        style={{
                          backgroundColor:
                            item.color || (idx === 0 ? "var(--chart-1)" : "var(--chart-2)"),
                        }}
                      />
                      <div className="truncate">
                        <span className="font-medium text-foreground">{item.name}</span>
                        <span className="text-text-muted font-mono ml-1.5">
                          ({item.count})
                        </span>
                      </div>
                    </div>
                    <div className="text-right font-mono shrink-0 tabular-nums">
                      <span className="font-medium text-foreground">
                        {formatCurrency(item.value)}
                      </span>
                      <span className="text-text-muted ml-1">
                        ({item.percentage}%)
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>

      {/* 4. Class-wise Tuition Due & Progress Table */}
      <div className="rounded-2xl border border-border bg-card p-5 shadow-[var(--shadow-card)]">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <h2 className="text-[16px] font-semibold tracking-[-0.015em] text-foreground">
            Fees by Class
          </h2>

          <Button
            asChild
            variant="outline"
            size="sm"
            className="h-8 font-medium"
          >
            <Link href="/finance/tuition/overdue">
              Unpaid Fees
            </Link>
          </Button>
        </div>

        {classDues.length === 0 ? (
          <EmptyState
            compact
            icons={[Layers, Receipt]}
            title={`No fee rates for ${year}`}
            description="Set monthly fees for each class to track dues."
            action={{ label: "Set Fee Rates", href: "/finance/fee-structure" }}
          />
        ) : (
          <Table containerClassName="shadow-none">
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
                          className={`h-full w-full origin-left transition-transform duration-200 ease-out ${item.progressPct >= 80
                            ? "bg-[var(--success)]"
                            : item.progressPct >= 50
                              ? "bg-primary"
                              : "bg-[var(--warning)]"
                            }`}
                          style={{ transform: `scaleX(${Math.min(100, Math.max(0, item.progressPct)) / 100})` }}
                        />
                      </div>
                      <span className="text-[13px] font-mono text-text-muted w-7 text-right">
                        {item.progressPct}%
                      </span>
                    </div>
                  </TableCell>
                  <TableCell className="text-center">
                    <Link
                      href={`/finance/tuition/overdue?class_name=${encodeURIComponent(
                        item.className
                      )}`}
                      className="text-xs text-primary hover:underline font-medium"
                    >
                      Unpaid
                    </Link>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </div>

      {/* 6. Recent Activity Register (Dual Tabs) */}
      <div className="rounded-2xl border border-border bg-card p-5 shadow-[var(--shadow-card)]">
        <Tabs
          defaultValue="collections"
          value={activeTab}
          onValueChange={(v) => setActiveTab(v as "collections" | "expenses")}
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4 pb-1 border-b border-border">
            <h2 className="text-[17px] font-semibold tracking-[-0.015em] text-foreground">
              Recent Entries
            </h2>

            <TabsList className="w-auto border-b-0">
              <TabsTrigger value="collections">
                Fee Receipts
              </TabsTrigger>
              <TabsTrigger value="expenses">
                Expense Vouchers
              </TabsTrigger>
            </TabsList>
          </div>

          {/* Collections Tab */}
          <TabsContent value="collections" className="space-y-4">
            {recentPayments.length === 0 ? (
              <EmptyState
                compact
                icons={[Receipt, Banknote]}
                title="No payments yet"
                description="Fee receipts will show up here."
                action={{ label: "Collect Fees", href: "/finance/tuition/collect" }}
              />
            ) : (
              <Table containerClassName="shadow-none">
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
                      ? formatDhakaDate(p.payment_date, {
                        day: "2-digit",
                        month: "short",
                        year: "numeric",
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
                          <Badge variant="neutral" className="capitalize text-[13px]">
                            {p.fee_type || "tuition"}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-xs">
                          <Badge
                            variant={isCash ? "default" : "success"}
                            className="text-[13px] font-semibold"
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
            {recentPayments.length > 0 && (
              <div className="pt-2 flex items-center justify-between text-xs">
                <span className="text-text-muted">Showing latest {recentPayments.length} fee {recentPayments.length === 1 ? "receipt" : "receipts"}</span>
                <Link
                  href="/finance/payments"
                  className="text-primary hover:underline font-medium"
                >
                  View All Receipts
                </Link>
              </div>
            )}
          </TabsContent>

          {/* Expenses Tab */}
          <TabsContent value="expenses" className="space-y-4">
            {recentExpenses.length === 0 ? (
              <EmptyState
                compact
                icons={[TrendingDown, Receipt]}
                title="No expense records yet"
                description="Add expenses to track spending."
                action={{ label: "Open Expense Tracker", href: "/finance/ledger?type=expense" }}
              />
            ) : (
              <Table containerClassName="shadow-none">
                <TableHeader>
                  <TableRow>
                    <TableHead>Category</TableHead>
                    <TableHead>Description</TableHead>
                    <TableHead>Method</TableHead>
                    <TableHead className="text-right">Amount</TableHead>
                    <TableHead className="text-right">Date</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {recentExpenses.map((e, idx) => (
                    <TableRow key={`${e.id}-${idx}`}>
                      <TableCell className="font-semibold text-foreground text-xs">
                        <Badge variant="neutral" className="text-[13px]">
                          {e.category}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-xs text-foreground font-medium">
                        {e.description || "School Expense"}
                      </TableCell>
                      <TableCell className="text-xs font-mono text-text-muted">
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
            {recentExpenses.length > 0 && (
              <div className="pt-2 flex items-center justify-between text-xs">
                <span className="text-text-muted">Showing latest {recentExpenses.length} expense {recentExpenses.length === 1 ? "voucher" : "vouchers"}</span>
                <Link
                  href="/finance/ledger?type=expense"
                  className="text-primary hover:underline font-medium"
                >
                  Open Expense Tracker
                </Link>
              </div>
            )}
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}
