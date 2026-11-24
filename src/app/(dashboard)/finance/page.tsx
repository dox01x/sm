import { getFinanceDashboardData } from "@/features/finance/queries";
import { FinanceDashboardView } from "@/components/finance/finance-dashboard-view";

export const revalidate = 0;

/**
 * Cashier & Accountant Dashboard — High-performance server-first finance overview.
 * All ledger data, daily collection metrics, 14-day timeline trends, and class dues
 * are fetched on the server in a single parallel query pass.
 */
export default async function FinanceDashboard() {
  const data = await getFinanceDashboardData();

  return <FinanceDashboardView data={data} />;
}
