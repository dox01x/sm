"use client";

import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { DASH_CARD, DASH_LINK, DASH_SECTION_TITLE } from "./dashboard-chrome";
import type { TransactionItem } from "./types";

interface RecentReceiptsCardProps {
  transactions: TransactionItem[];
  onSelectTransaction: (tx: TransactionItem) => void;
  className?: string;
}

export function RecentReceiptsCard({
  transactions,
  onSelectTransaction,
  className,
}: RecentReceiptsCardProps) {
  const recentTxs = transactions.slice(0, 6);

  return (
    <section
      aria-label="Recent fee receipts"
      className={cn(
        DASH_CARD,
        "overflow-hidden flex flex-col justify-between",
        className
      )}
    >
      <div>
        <div className="px-4 sm:px-6 py-4 border-b border-border flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <div className="min-w-0 flex-1">
            <h2 className={DASH_SECTION_TITLE}>Recent fee receipts</h2>
            <p className="text-[13px] text-text-muted mt-0.5">
              Select a student to inspect receipt details
            </p>
          </div>
          <Link href="/finance/payments" className={cn(DASH_LINK, "whitespace-nowrap shrink-0")}>
            All receipts
          </Link>
        </div>

        {recentTxs.length === 0 ? (
          <div className="py-12 px-4 sm:px-5 text-center text-[14px] text-text-muted">
            No collection receipts recorded yet.
          </div>
        ) : (
          <>
            <div className="sm:hidden divide-y divide-border">
              {recentTxs.map((tx) => (
                <button
                  key={tx.id}
                  type="button"
                  onClick={() => onSelectTransaction(tx)}
                  className="w-full text-left px-4 sm:px-5 py-3.5 min-h-[60px] flex items-center justify-between gap-3 hover:bg-[var(--primary-pale)] dark:hover:bg-[var(--accent)] transition-colors cursor-pointer"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-[14px] font-medium text-foreground truncate">
                      {tx.studentName}
                    </p>
                    <p className="text-[13px] text-text-muted truncate mt-0.5 tabular-nums">
                      {tx.className}
                      {tx.roll ? ` (${tx.roll})` : ""} · #{tx.receiptNumber}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-[14px] font-semibold text-foreground tabular-nums">
                      BDT {tx.amount.toLocaleString()}
                    </p>
                    <Badge variant="outline" className="text-[12px] mt-1 h-5.5 px-1.5">
                      {tx.method}
                    </Badge>
                  </div>
                </button>
              ))}
            </div>

            <div className="hidden sm:block overflow-x-auto thin-scrollbar">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-border-strong h-10">
                    <th className="px-6 text-[13px] font-semibold text-text-muted">
                      Student
                    </th>
                    <th className="px-4 text-[13px] font-semibold text-text-muted">
                      Class
                    </th>
                    <th className="px-4 text-[13px] font-semibold text-text-muted">
                      Receipt
                    </th>
                    <th className="px-4 text-[13px] font-semibold text-text-muted">
                      Mode
                    </th>
                    <th className="px-6 text-[13px] font-semibold text-text-muted text-right">
                      Amount
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {recentTxs.map((tx) => (
                    <tr
                      key={tx.id}
                      className="h-12 hover:bg-surface-hover transition-colors"
                    >
                      <td className="px-6 text-[14px] font-medium text-foreground whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onSelectTransaction(tx)}
                          className="text-left font-medium text-foreground hover:text-[var(--link)] transition-colors cursor-pointer focus-visible:outline-none focus-visible:underline"
                        >
                          {tx.studentName}
                        </button>
                      </td>
                      <td className="px-4 text-[13.5px] text-text-secondary whitespace-nowrap">
                        {tx.className}
                        {tx.roll ? ` (${tx.roll})` : ""}
                      </td>
                      <td className="px-4 text-[13px] text-text-muted tabular-nums whitespace-nowrap">
                        {tx.receiptNumber}
                      </td>
                      <td className="px-4 whitespace-nowrap">
                        <Badge variant="outline" className="text-[12.5px]">
                          {tx.method}
                        </Badge>
                      </td>
                      <td className="px-6 text-[14px] font-semibold text-foreground text-right tabular-nums whitespace-nowrap">
                        BDT {tx.amount.toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      <div className="px-4 sm:px-6 py-3.5 border-t border-border flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-[13.5px]">
        <span className="text-text-muted tabular-nums">
          Latest {recentTxs.length} verified receipts
        </span>
        <Link href="/finance/tuition/collect" className={cn(DASH_LINK, "whitespace-nowrap shrink-0")}>
          Collect fee
        </Link>
      </div>
    </section>
  );
}
