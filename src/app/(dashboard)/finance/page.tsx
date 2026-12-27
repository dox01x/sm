import { Suspense } from "react";
import { getFinanceDashboardData } from "@/features/finance/queries";
import { FinanceDashboardView } from "@/components/finance/finance-dashboard-view";
import { RoutePageSkeleton } from "@/components/feedback/route-page-skeleton";

export const revalidate = 0;

async function FinanceDashboardContent() {
  const data = await getFinanceDashboardData();
  return <FinanceDashboardView data={data} />;
}

/**
 * Cashier & Accountant Dashboard — High-performance server-first finance overview.
 * Streams the shell immediately via Suspense while ledger, wallet, and trend queries resolve in parallel.
 */
export default function FinanceDashboard() {
  return (
    <Suspense fallback={<RoutePageSkeleton variant="dashboard" />}>
      <FinanceDashboardContent />
    </Suspense>
  );
}
