"use client";

import Link from "next/link";
import { cn } from "@/lib/utils";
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
      typeof finance.todayCollection === "object" &&
      finance.todayCollection !== null
        ? finance.todayCollection.cash
        : 0,
    online:
      typeof finance.todayCollection === "object" &&
      finance.todayCollection !== null
        ? finance.todayCollection.online
        : 0,
  };

  const otherIncome = finance.otherIncome ?? 0;
  const totalExpenses = finance.totalExpenses ?? 0;
  const totalPayroll = finance.totalPayroll ?? 0;
  const totalOutflow = totalExpenses + totalPayroll;
  const netCashflow =
    finance.netCashflow ??
    finance.totalCollection + otherIncome - totalOutflow;
  const totalRefunded = finance.totalRefunded ?? 0;

  return (
    <section
      aria-label="Finance and cashflow summary"
      className={cn(
        DASH_CARD,
        "w-full p-4 sm:p-6 flex flex-col justify-between gap-5"
      )}
    >
      {/* 1. Today's Cash Desk */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <h2 className={DASH_SECTION_TITLE}>Cash desk</h2>
          <Link
            href="/finance/daily-closing"
            className={cn(DASH_LINK, "whitespace-nowrap shrink-0")}
          >
            Daily closing
          </Link>
        </div>

        <div className="pt-1 flex items-baseline gap-1.5 min-w-0">
          <span className="text-[13px] font-semibold text-text-muted">BDT</span>
          <p className="kpi-value text-[28px] leading-[1.1] text-foreground tabular-nums truncate">
            {todayBreakdown.total.toLocaleString()}
          </p>
        </div>

        <p className="text-[13px] text-text-muted tabular-nums">
          Today Â· Cash {todayBreakdown.cash.toLocaleString()} Â· Digital{" "}
          {todayBreakdown.online.toLocaleString()}
        </p>
      </div>

      {/* 2. Period Campus Cashflow */}
      <div className="pt-4 border-t border-border space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-[13.5px] font-semibold text-foreground">
            Period cashflow
          </h3>
          {isClassFiltered && (
            <span className="text-[13px] text-text-muted">Campus ledger</span>
          )}
        </div>

        <dl className="space-y-2 text-[13.5px] tabular-nums">
          <div className="flex items-center justify-between gap-3">
            <dt className="text-text-secondary">Tuition collected</dt>
            <dd className="font-medium text-foreground whitespace-nowrap">
              BDT {finance.totalCollection.toLocaleString()}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-3">
            <dt className="text-text-secondary">Other income</dt>
            <dd className="font-medium text-foreground whitespace-nowrap">
              BDT {otherIncome.toLocaleString()}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-3">
            <dt className="text-text-secondary">Expenses &amp; payroll</dt>
            <dd className="font-medium text-text-secondary whitespace-nowrap">
              {totalOutflow > 0
                ? `-BDT ${totalOutflow.toLocaleString()}`
                : "BDT 0"}
            </dd>
          </div>
          {totalRefunded > 0 && (
            <div className="flex items-center justify-between gap-3">
              <dt className="text-text-secondary">Refunds</dt>
              <dd className="font-medium text-text-secondary whitespace-nowrap">
                -BDT {totalRefunded.toLocaleString()}
              </dd>
            </div>
          )}
          <div className="flex items-center justify-between gap-3 pt-2.5 border-t border-border">
            <dt className="font-semibold text-foreground">Net balance</dt>
            <dd
              className={cn(
                "font-semibold whitespace-nowrap",
                netCashflow >= 0
                  ? "text-[var(--success-text)]"
                  : "text-[var(--danger-text)]"
              )}
            >
              {netCashflow < 0 ? "-" : ""}BDT{" "}
              {Math.abs(netCashflow).toLocaleString()}
            </dd>
          </div>
        </dl>
      </div>

      {/* 3. Digital Gateways */}
      <div className="pt-4 border-t border-border space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-[13.5px] font-semibold text-foreground">
            Online gateway
          </h3>
          <span className="text-[13px] text-text-muted tabular-nums">
            BDT {finance.onlineCollection.toLocaleString()}
          </span>
        </div>

        <div className="grid grid-cols-3 divide-x divide-border pt-1">
          <div className="pr-2">
            <div className="flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="size-1.5 rounded-full bg-[var(--success)]"
              />
              <span className="text-[12.5px] text-text-muted">Success</span>
            </div>
            <p className="text-[18px] font-semibold text-foreground tabular-nums mt-0.5">
              {finance.onlineGateways.successCount}
            </p>
          </div>
          <div className="px-3">
            <div className="flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="size-1.5 rounded-full bg-[var(--warning)]"
              />
              <span className="text-[12.5px] text-text-muted">Pending</span>
            </div>
            <p className="text-[18px] font-semibold text-foreground tabular-nums mt-0.5">
              {finance.onlineGateways.pendingCount}
            </p>
          </div>
          <div className="pl-3">
            <div className="flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="size-1.5 rounded-full bg-[var(--danger)]"
              />
              <span className="text-[12.5px] text-text-muted">Failed</span>
            </div>
            <p className="text-[18px] font-semibold text-foreground tabular-nums mt-0.5">
              {finance.onlineGateways.failedCount}
            </p>
          </div>
        </div>
      </div>

      {/* 4. Ledger Links */}
      <div className="pt-4 border-t border-border flex items-center justify-between gap-3">
        <Link
          href="/finance/ledger"
          className={cn(DASH_LINK, "whitespace-nowrap shrink-0")}
        >
          Income &amp; expense
        </Link>
        <Link
          href="/finance/tuition/overdue?month=all"
          className={cn(DASH_LINK, "whitespace-nowrap shrink-0")}
        >
          Unpaid fees
        </Link>
      </div>
    </section>
  );
}
