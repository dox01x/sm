"use client";

import Link from "next/link";
import { DASH_CARD, DASH_LINK, DASH_SECTION_TITLE } from "./dashboard-chrome";
import type { DashboardData } from "./types";

interface FinancePulseCardProps {
  finance: NonNullable<DashboardData["finance"]>;
  isClassFiltered?: boolean;
}

export function FinancePulseCard({
  finance,
  isClassFiltered = false,
}: FinancePulseCardProps) {
  const todayBreakdown = finance.todayCollectionBreakdown ?? {
    total:
      typeof finance.todayCollection === "number"
        ? finance.todayCollection
        : finance.todayCollection?.total ?? 0,
    cash:
      typeof finance.todayCollection === "object" && finance.todayCollection !== null
        ? finance.todayCollection.cash
        : 0,
    online:
      typeof finance.todayCollection === "object" && finance.todayCollection !== null
        ? finance.todayCollection.online
        : 0,
  };

  const otherIncome = finance.otherIncome ?? 0;
  const totalExpenses = finance.totalExpenses ?? 0;
  const totalPayroll = finance.totalPayroll ?? 0;
  const netCashflow =
    finance.netCashflow ??
    finance.totalCollection + otherIncome - totalExpenses - totalPayroll;

  return (
    <section
      aria-label="Finance & cashflow summary"
      className={`${DASH_CARD} w-full p-5 sm:p-6 flex flex-col justify-between divide-y divide-border`}
    >
      {/* 1. Today's Cash Desk */}
      <div className="pb-4 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h2 className={DASH_SECTION_TITLE}>Today&apos;s cash desk</h2>
          <Link href="/finance/daily-closing" className={DASH_LINK}>
            Daily closing
          </Link>
        </div>
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <p className="kpi-value text-[24px] leading-tight text-foreground tabular-nums whitespace-nowrap">
            BDT {todayBreakdown.total.toLocaleString()}
          </p>
          <span className="text-[13px] text-text-muted tabular-nums whitespace-nowrap">
            Cash {todayBreakdown.cash.toLocaleString()} · Digital{" "}
            {todayBreakdown.online.toLocaleString()}
          </span>
        </div>
      </div>

      {/* 2. Period Campus Cashflow */}
      <div className="py-4 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-[14.5px] font-semibold text-foreground">
            Period cashflow
          </h3>
          {isClassFiltered && (
            <span className="text-[12.5px] text-text-muted">
              Campus ledger
            </span>
          )}
        </div>

        <dl className="space-y-1.5 text-[13.5px] tabular-nums">
          <div className="flex items-center justify-between gap-2">
            <dt className="text-text-secondary">Tuition collected</dt>
            <dd className="font-medium text-foreground">
              BDT {finance.totalCollection.toLocaleString()}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-2">
            <dt className="text-text-secondary">Other income</dt>
            <dd className="font-medium text-foreground">
              BDT {otherIncome.toLocaleString()}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-2">
            <dt className="text-text-secondary">Expenses &amp; payroll</dt>
            <dd className="font-medium text-foreground">
              BDT {(totalExpenses + totalPayroll).toLocaleString()}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-border">
            <dt className="font-semibold text-foreground">Net cashflow</dt>
            <dd
              className={`font-semibold ${
                netCashflow >= 0
                  ? "text-[var(--success-text)]"
                  : "text-[var(--danger-text)]"
              }`}
            >
              {netCashflow < 0 ? "-" : ""}BDT{" "}
              {Math.abs(netCashflow).toLocaleString()}
            </dd>
          </div>
        </dl>
      </div>

      {/* 3. Digital Gateways */}
      <div className="py-4 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-[14.5px] font-semibold text-foreground">
            Digital gateways
          </h3>
          <span className="text-[13px] text-text-muted tabular-nums">
            BDT {finance.onlineCollection.toLocaleString()}
          </span>
        </div>

        <div className="grid grid-cols-3 divide-x divide-border text-center pt-1">
          <div className="px-2">
            <p className="text-[17px] font-semibold text-[var(--success-text)] tabular-nums">
              {finance.onlineGateways.successCount}
            </p>
            <p className="text-[13px] text-text-muted">Success</p>
          </div>
          <div className="px-2">
            <p className="text-[17px] font-semibold text-[var(--warning-text)] tabular-nums">
              {finance.onlineGateways.pendingCount}
            </p>
            <p className="text-[13px] text-text-muted">Pending</p>
          </div>
          <div className="px-2">
            <p className="text-[17px] font-semibold text-[var(--danger-text)] tabular-nums">
              {finance.onlineGateways.failedCount}
            </p>
            <p className="text-[13px] text-text-muted">Failed</p>
          </div>
        </div>
      </div>

      {/* 4. Quick Finance Ledger Links */}
      <div className="pt-4 flex items-center justify-between gap-3">
        <Link href="/finance/ledger" className={DASH_LINK}>
          Income &amp; expense
        </Link>
        <Link href="/finance/tuition/overdue?month=all" className={DASH_LINK}>
          Overdue register
        </Link>
      </div>
    </section>
  );
}
