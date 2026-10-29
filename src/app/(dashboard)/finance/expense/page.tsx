'use client';

import { LedgerTransactionWorkspace } from '@/components/finance/ledger-transaction-workspace';

export default function ExpensePage() {
  return <LedgerTransactionWorkspace transactionType="expense" />;
}
