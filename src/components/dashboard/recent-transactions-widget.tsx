"use client";

import Link from "next/link";
import { Receipt, ArrowRight, Banknote, Globe } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { formatTaka } from "@/lib/finance-utils";

export interface TransactionItem {
  id: string;
  receiptNumber: string;
  studentName: string;
  roll?: string | null;
  className: string;
  feeType: string;
  amount: number;
  method: "CASH" | "ONLINE";
  rawMethod?: string;
  status: string;
  date: string;
  formattedDate: string;
}

interface Props {
  transactions: TransactionItem[];
  onSelectTransaction?: (tx: TransactionItem) => void;
}

export function RecentTransactionsWidget({
  transactions,
  onSelectTransaction,
}: Props) {
  return (
    <div className="bg-card rounded-lg border border-border p-4 sm:p-5 shadow-xs flex flex-col justify-between">
      <div>
        <div className="flex items-center justify-between gap-3 mb-3">
          <div className="flex items-center gap-2">
            <span className="text-muted-foreground">
              <Receipt size={16} strokeWidth={1.8} />
            </span>
            <div>
              <h3 className="text-sm font-semibold text-foreground tracking-tight">Recent Receipts</h3>
              <p className="text-[11px] text-muted-foreground">Real-time payment ledger</p>
            </div>
          </div>
          <Button variant="ghost" size="xs" asChild className="gap-1 text-xs text-muted-foreground hover:text-foreground">
            <Link href="/finance/tuition/collect">
              Collect Fees <ArrowRight size={11} />
            </Link>
          </Button>
        </div>

        <div className="space-y-1.5 mt-2">
          {transactions.length === 0 ? (
            <div className="py-10 text-center text-xs text-muted-foreground">
              No recent collection receipts recorded
            </div>
          ) : (
            transactions.slice(0, 5).map((tx) => (
              <div
                key={tx.id}
                onClick={() => onSelectTransaction && onSelectTransaction(tx)}
                className="flex items-center justify-between gap-3 p-2.5 rounded-md bg-muted/20 hover:bg-muted/50 transition-colors border border-border/40 cursor-pointer"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 mb-0.5">
                    <p className="text-xs font-medium text-foreground truncate">{tx.studentName}</p>
                    <Badge
                      variant="outline"
                      className="text-[10px] font-mono px-1.5 py-0"
                    >
                      {tx.method === "ONLINE" ? (
                        <Globe size={9} className="inline mr-1" />
                      ) : (
                        <Banknote size={9} className="inline mr-1" />
                      )}
                      {tx.method}
                    </Badge>
                  </div>
                  <p className="text-[10.5px] text-muted-foreground truncate font-mono">
                    {tx.className}{tx.roll ? ` · Roll ${tx.roll}` : ""} · Rec: {tx.receiptNumber} · {tx.formattedDate}
                  </p>
                </div>

                <div className="text-right shrink-0">
                  <span className="font-mono text-xs font-semibold text-success tabular-nums">
                    +{formatTaka(tx.amount)}
                  </span>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      <div className="pt-3 mt-3 border-t border-border/60 flex items-center justify-between text-xs text-muted-foreground">
        <Link href="/finance/daily-closing" className="hover:text-foreground font-medium">
          Daily Closing
        </Link>
        <Link href="/finance" className="font-medium text-foreground hover:text-primary transition-colors flex items-center gap-0.5">
          All Receipts <ArrowRight size={11} />
        </Link>
      </div>
    </div>
  );
}
