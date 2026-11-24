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

export async function getSchoolSummaryMetrics() {
  const supabase = await createServerSupabaseClient();
  const [
    { count: totalStudents },
    { count: totalClasses },
    { count: totalExams },
    paymentsRes,
  ] = await Promise.all([
    supabase.from("students").select("*", { count: "exact", head: true }),
    supabase.from("classes").select("*", { count: "exact", head: true }),
    supabase.from("exams").select("*", { count: "exact", head: true }),
    fetchAllPages<PaymentRevenueRow>((from, to) =>
      supabase
        .from("tuition_payments")
        .select("amount_paid, status, note, void_reason")
        .range(from, to) as unknown as PromiseLike<{
          data: PaymentRevenueRow[] | null;
          error: PostgrestError | null;
        }>
    ),
  ]);

  const activePayments = (paymentsRes.data || []).filter((p) => !isPaymentVoid(p));
  const totalRevenue = roundCurrency(
    activePayments.reduce((acc, p) => acc + (Number(p.amount_paid) || 0), 0)
  );

  return {
    totalStudents: totalStudents || 0,
    totalClasses: totalClasses || 0,
    totalExams: totalExams || 0,
    totalRevenue,
  };
}
