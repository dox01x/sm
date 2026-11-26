"use client";

import { useCallback, useEffect, useState } from "react";
import { TrendingDown, TrendingUp } from "lucide-react";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { LedgerTransactionWorkspace } from "@/components/finance/ledger-transaction-workspace";

type TransactionType = "expense" | "income";

export default function UnifiedLedgerPage() {
  const [transactionType, setTransactionType] =
    useState<TransactionType>("expense");

  useEffect(() => {
    if (typeof window === "undefined") return;
    const t = new URLSearchParams(window.location.search).get("type");
    if (t === "income" || t === "expense") {
      setTransactionType(t);
    }
  }, []);

  const handleTypeChange = useCallback((next: TransactionType) => {
    setTransactionType(next);
    if (typeof window === "undefined") return;
    try {
      const url = new URL(window.location.href);
      url.searchParams.set("type", next);
      window.history.replaceState(null, "", url.pathname + url.search);
    } catch {
      // Ignore history errors in restricted environments
    }
  }, []);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <SegmentedControl<TransactionType>
          ariaLabel="Ledger transaction type"
          value={transactionType}
          onValueChange={handleTypeChange}
          options={[
            {
              value: "expense",
              label: "Expense Vouchers",
              icon: <TrendingDown className="size-3.5" />,
            },
            {
              value: "income",
              label: "Income Records",
              icon: <TrendingUp className="size-3.5" />,
            },
          ]}
        />
      </div>

      <LedgerTransactionWorkspace transactionType={transactionType} />
    </div>
  );
}
