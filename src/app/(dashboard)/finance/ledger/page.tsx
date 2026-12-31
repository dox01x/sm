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
    <LedgerTransactionWorkspace
      transactionType={transactionType}
      toolbarSlot={
        <SegmentedControl<TransactionType>
          ariaLabel="Ledger transaction type"
          size="sm"
          value={transactionType}
          onValueChange={handleTypeChange}
          options={[
            {
              value: "expense",
              label: "Expense vouchers",
              icon: <TrendingDown className="size-3.5" />,
            },
            {
              value: "income",
              label: "Income records",
              icon: <TrendingUp className="size-3.5" />,
            },
          ]}
        />
      }
    />
  );
}
