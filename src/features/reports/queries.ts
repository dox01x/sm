import type { PostgrestError } from "@supabase/supabase-js";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { fetchAllPages } from "@/lib/supabase/fetch-all";
import { isPaymentVoid, roundCurrency } from "@/lib/finance-utils";

interface PaymentRevenueRow {
  amount_paid: number | null;
  status?: string | null;
  note?: string | null;
  void_reason?: string | null;
}

export async function getSchoolSummaryMetrics(options?: { includeFinance?: boolean }) {
  const includeFinance = options?.includeFinance ?? true;
  const supabase = await createServerSupabaseClient();

  if (includeFinance) {
    try {
      const { data: rpcRows, error: rpcErr } = await supabase.rpc("get_finance_overview_summary");
      const row = Array.isArray(rpcRows) ? rpcRows[0] : rpcRows;
      if (!rpcErr && row) {
        return {
          totalStudents: Number(row.total_students) || 0,
          totalClasses: Number(row.total_classes) || 0,
          totalExams: Number(row.total_exams) || 0,
          totalRevenue: roundCurrency(Number(row.total_tuition) || 0),
        };
      }
    } catch {
      // Fall back to paginated queries when RPC is unavailable (e.g., pre-migration DB)
    }
  }

  const [
    { count: totalStudents },
    { count: totalClasses },
    { count: totalExams },
    paymentsRes,
  ] = await Promise.all([
    supabase.from("students").select("*", { count: "exact", head: true }),
    supabase.from("classes").select("*", { count: "exact", head: true }),
    supabase.from("exams").select("*", { count: "exact", head: true }),
    includeFinance
      ? fetchAllPages<PaymentRevenueRow>((from, to) =>
          supabase
            .from("tuition_payments")
            .select("amount_paid, status, note, void_reason")
            .order("id", { ascending: true })
            .range(from, to) as unknown as PromiseLike<{
              data: PaymentRevenueRow[] | null;
              error: PostgrestError | null;
            }>
        )
      : Promise.resolve({ data: [] as PaymentRevenueRow[], error: null }),
  ]);

  const activePayments = includeFinance
    ? (paymentsRes.data || []).filter((p) => !isPaymentVoid(p))
    : [];
  const totalRevenue = includeFinance
    ? roundCurrency(activePayments.reduce((acc, p) => acc + (Number(p.amount_paid) || 0), 0))
    : null;

  return {
    totalStudents: totalStudents || 0,
    totalClasses: totalClasses || 0,
    totalExams: totalExams || 0,
    totalRevenue,
  };
}
