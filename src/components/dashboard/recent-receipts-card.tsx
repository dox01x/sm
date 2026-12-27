"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
  const [modeFilter, setModeFilter] = useState<"ALL" | "CASH" | "ONLINE">("ALL");

  const hasCash = useMemo(
    () => transactions.some((tx) => tx.method === "CASH"),
    [transactions]
  );
  const hasOnline = useMemo(
    () => transactions.some((tx) => tx.method === "ONLINE"),
    [transactions]
  );
  const showModeFilter = hasCash && hasOnline;

  const visibleTxs = useMemo(() => {
    const filtered =
      modeFilter === "ALL"
        ? transactions
        : transactions.filter((tx) => tx.method === modeFilter);
    return filtered.slice(0, 6);
  }, [transactions, modeFilter]);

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
        <div className="px-4 sm:px-6 py-4 border-b border-border flex flex-wrap items-center justify-between gap-2.5">
          <h2 className={DASH_SECTION_TITLE}>Recent receipts</h2>

          <div className="flex items-center gap-3 shrink-0">
            {showModeFilter && (
              <Select
                value={modeFilter}
                onValueChange={(v) =>
                  setModeFilter(v as "ALL" | "CASH" | "ONLINE")
                }
              >
                <SelectTrigger
                  aria-label="Filter receipts by payment mode"
                  size="sm"
                  className="w-[126px]"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent align="end">
                  <SelectItem value="ALL">All modes</SelectItem>
                  <SelectItem value="CASH">Cash</SelectItem>
                  <SelectItem value="ONLINE">Digital</SelectItem>
                </SelectContent>
              </Select>
            )}

            <Link
              href="/finance/payments"
              className={cn(DASH_LINK, "whitespace-nowrap shrink-0")}
            >
              All receipts
            </Link>
          </div>
        </div>

        {visibleTxs.length === 0 ? (
          <div className="py-12 px-4 sm:px-6 text-center text-[14px] text-text-muted">
            No receipts recorded yet.
          </div>
        ) : (
          <>
            {/* Mobile compact tap rows */}
            <div className="sm:hidden divide-y divide-border">
              {visibleTxs.map((tx) => (
                <button
                  key={tx.id}
                  type="button"
                  onClick={() => onSelectTransaction(tx)}
                  className="w-full text-left px-4 py-3.5 min-h-[60px] flex items-center justify-between gap-3 hover:bg-[var(--primary-pale)] dark:hover:bg-[var(--accent)] transition-colors cursor-pointer"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-[14px] font-medium text-foreground truncate">
                      {tx.studentName}
                    </p>
                    <p className="text-[13px] text-text-muted truncate mt-0.5 tabular-nums">
                      {tx.className}
                      {tx.roll ? ` (${tx.roll})` : ""} Â· #{tx.receiptNumber}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-[14px] font-semibold text-foreground tabular-nums">
                      BDT {tx.amount.toLocaleString()}
                    </p>
                    <p className="text-[13px] text-text-muted mt-0.5">
                      {tx.method === "ONLINE" ? "Digital" : "Cash"}
                    </p>
                  </div>
                </button>
              ))}
            </div>

            {/* Desktop table */}
            <div className="hidden sm:block overflow-x-auto thin-scrollbar">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-border bg-surface-sunken/50 h-10">
                    <th className="px-6 text-[12.5px] font-semibold text-text-muted">
                      Student
                    </th>
                    <th className="px-4 text-[12.5px] font-semibold text-text-muted">
                      Receipt
                    </th>
                    <th className="px-4 text-[12.5px] font-semibold text-text-muted">
                      Mode
                    </th>
                    <th className="px-6 text-[12.5px] font-semibold text-text-muted text-right">
                      Amount
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {visibleTxs.map((tx) => (
                    <tr
                      key={tx.id}
                      className="h-12 hover:bg-[var(--primary-pale)]/55 dark:hover:bg-[var(--accent)]/40 transition-colors"
                    >
                      <td className="px-6 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onSelectTransaction(tx)}
                          className="text-left group cursor-pointer focus-visible:outline-none focus-visible:underline"
                        >
                          <span className="block text-[14px] font-medium text-foreground group-hover:text-[var(--link)] transition-colors">
                            {tx.studentName}
                          </span>
                          <span className="block text-[12.5px] text-text-muted tabular-nums">
                            {tx.className}
                            {tx.roll ? ` Â· Roll ${tx.roll}` : ""}
                          </span>
                        </button>
                      </td>
                      <td className="px-4 text-[13px] text-text-muted tabular-nums whitespace-nowrap">
                        #{tx.receiptNumber}
                      </td>
                      <td className="px-4 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5 text-[13px] text-text-secondary">
                          <span
                            aria-hidden="true"
                            className="size-1.5 rounded-full"
                            style={{
                              backgroundColor:
                                tx.method === "ONLINE"
                                  ? "var(--chart-2)"
                                  : "var(--chart-1)",
                            }}
                          />
                          {tx.method === "ONLINE" ? "Digital" : "Cash"}
                        </span>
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

      <div className="px-4 sm:px-6 py-3.5 border-t border-border flex flex-wrap items-center justify-between gap-2 text-[13px]">
        <span className="text-text-muted tabular-nums">
          Click a receipt to inspect details
        </span>
        <Link
          href="/finance/tuition/collect"
          className={cn(DASH_LINK, "whitespace-nowrap shrink-0")}
        >
          Collect fee
        </Link>
      </div>
    </section>
  );
}
