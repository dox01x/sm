'use client';

import { LedgerTransactionWorkspace } from '@/components/finance/ledger-transaction-workspace';

export default function IncomePage() {
  return <LedgerTransactionWorkspace transactionType="income" />;
}
