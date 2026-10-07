import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { formatTaka, formatCurrency, getMonthName } from "@/lib/finance-utils";
import Link from "next/link";
import { PageHeader } from "@/components/layout/page-header";
import { getFinanceDashboardData } from "@/features/finance/queries";
import {
  Receipt, Wallet, TrendingUp as TrendUp, TrendingDown as TrendDown, AlertCircle as Warning,
  CreditCard, Users, Banknote as Money,
  Settings as Gear, BarChart as ChartBar, Clock, ArrowUpRight
} from 'lucide-react';

export const revalidate = 0;

/**
 * Server-first finance overview. All data is fetched on the server in a
 * single parallel pass — no client-side effects or loading spinners.
 */
export default async function FinanceDashboard() {
  const now = new Date();
  const { month: currentMonth, year: currentYear, summary, todayCollection, recentPayments } =
    await getFinanceDashboardData();

  const quickLinks = [
    { href: '/finance/tuition/collect', icon: Receipt, label: 'Collect Fees', desc: 'Student payments' },
    { href: '/finance/fee-structure', icon: Gear, label: 'Fee Structure', desc: 'Grade fee rates' },
    { href: '/finance/tuition/overdue', icon: Warning, label: 'Overdue Fees', desc: 'Defaulter list' },
    { href: '/finance/daily-closing', icon: CreditCard, label: 'Daily Closing', desc: 'Cash reconciliation' },
    { href: '/finance/income', icon: TrendUp, label: 'Other Income', desc: 'Grants & donations' },
    { href: '/finance/expense', icon: TrendDown, label: 'Expenses', desc: 'Bills & operational' },
    { href: '/finance/salary/pay', icon: Users, label: 'Pay Salary', desc: 'Staff payroll' },
    { href: '/finance/report/monthly', icon: ChartBar, label: 'Monthly Report', desc: 'Financial audit' },
  ];

  const stats = [
    {
      label: "Today",
      value: todayCollection,
      caption: "Daily Collection",
      badgeClass: "bg-muted text-foreground border-border",
      valueClass: "text-foreground",
      Icon: Money,
    },
    {
      label: "Month",
      value: summary?.total_income || 0,
      caption: "Total Income",
      badgeClass: "bg-muted text-foreground border-border",
      valueClass: "text-foreground",
      Icon: TrendUp,
    },
    {
      label: "Month",
      value: summary?.total_expense || 0,
      caption: "Total Expense",
      badgeClass: "bg-muted text-foreground border-border",
      valueClass: "text-foreground",
      Icon: TrendDown,
    },
    {
      label: "Net",
      value: summary?.net_balance || 0,
      caption: "Net Balance",
      badgeClass: "bg-muted text-foreground border-border",
      valueClass: (summary?.net_balance || 0) >= 0 ? "text-foreground" : "text-destructive",
      Icon: Wallet,
    },
    {
      label: "Pending",
      value: summary?.tuition_due || 0,
      caption: "Tuition Due",
      badgeClass: "bg-muted text-foreground border-border",
      valueClass: "text-foreground",
      spanClass: "col-span-2 sm:col-span-1",
      Icon: Warning,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <PageHeader
        icon={Wallet}
        title="Finance & Accounts"
        subtitle={`Financial ledger overview for ${getMonthName(currentMonth)} ${currentYear}`}
        actions={
          <Badge variant="outline" className="px-3 py-1.5 text-xs font-semibold bg-card border-border">
            <Clock size={13} strokeWidth={2} className="mr-1.5 text-muted-foreground" />
            {now.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}
          </Badge>
        }
      />

      {/* Stats Number Strip (Section 4.3 Item 2) */}
      <div className="bg-surface rounded-lg border border-border overflow-hidden">
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x divide-border">
          {stats.map((stat) => (
            <div key={stat.caption} className="p-5 sm:p-6 flex flex-col justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{stat.label}</span>
              <div className={`text-2xl sm:text-3xl font-serif font-bold tracking-tight tabular-nums my-1.5 ${stat.valueClass}`}>
                {formatCurrency(stat.value)}
              </div>
              <p className="text-xs text-muted-foreground font-medium">{stat.caption}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Quick Actions + Recent Payments */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6">
        {/* Quick Actions */}
        <div className="lg:col-span-8 space-y-3">
          <h3 className="text-base font-semibold text-foreground tracking-tight">Financial Modules</h3>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
            {quickLinks.map(link => (
              <Link key={link.href} href={link.href} className="group block focus-visible:outline-none">
                <div className="bg-surface rounded-lg p-4 border border-border hover:border-foreground/30 transition-colors text-center h-full flex flex-col items-center justify-center">
                  <div className="text-muted-foreground group-hover:text-primary mb-2 transition-colors">
                    <link.icon size={20} strokeWidth={1.5} />
                  </div>
                  <h4 className="text-sm font-semibold text-foreground group-hover:text-primary transition-colors">{link.label}</h4>
                  <p className="text-xs text-muted-foreground mt-0.5 truncate max-w-full">{link.desc}</p>
                </div>
              </Link>
            ))}
          </div>
        </div>

        {/* Recent Payments */}
        <div className="lg:col-span-4 space-y-3">
          <h3 className="text-base font-semibold text-foreground tracking-tight">Recent Collections</h3>
          <div className="bg-surface rounded-lg p-5 border border-border h-full flex flex-col justify-between">
            <div className="divide-y divide-border/60">
              {recentPayments.length === 0 ? (
                <p className="text-xs text-muted-foreground py-8 text-center">No payment records yet</p>
              ) : (
                recentPayments.map((p, i) => {
                  const studentName = Array.isArray(p.students) ? p.students[0]?.name : p.students?.name;
                  return (
                    <div key={`${p.receipt_number}-${i}`} className="flex justify-between items-center py-2.5">
                      <div className="min-w-0 flex-1 mr-2">
                        <p className="text-sm font-semibold text-foreground truncate">{studentName || 'Student'}</p>
                        <p className="text-xs text-muted-foreground mt-0.5 truncate">{p.class_name} • {p.receipt_number}</p>
                      </div>
                      <span className="font-mono text-sm text-primary font-semibold tabular-nums shrink-0">
                        +{formatTaka(p.amount_paid)}
                      </span>
                    </div>
                  );
                })
              )}
            </div>
            <div className="pt-3 mt-3 border-t border-border">
              <Link href="/finance/tuition/collect" className="text-xs font-semibold text-primary hover:text-primary-hover transition-colors flex items-center justify-center gap-1">
                Collect New Fee <ArrowUpRight size={13} />
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
