import { NextResponse } from "next/server";
import type { PostgrestError } from "@supabase/supabase-js";
import { requireRole, sanitizeApiError } from "@/lib/api-auth";
import { fetchAllPages } from "@/lib/supabase/fetch-all";
import { isPaymentVoid, roundCurrency } from "@/lib/finance-utils";

export const dynamic = "force-dynamic";

interface TuitionAmountRow {
  amount_paid: number | string | null;
  status?: string | null;
  note?: string | null;
  void_reason?: string | null;
}

interface LedgerAmountRow {
  amount: number | string | null;
}

export async function GET() {
  try {
    const auth = await requireRole(["super_admin", "admin", "accountant"]);
    if (auth instanceof NextResponse) return auth;
    const { supabase } = auth;

    // Fast path: single DB aggregate RPC (avoids scanning full ledgers on Cloudflare Workers)
    try {
      const { data: rpcRows, error: rpcErr } = await supabase.rpc("get_finance_overview_summary");
      const row = Array.isArray(rpcRows) ? rpcRows[0] : rpcRows;
      if (!rpcErr && row) {
        return NextResponse.json({
          success: true,
          data: {
            totalRevenue: roundCurrency(Number(row.total_revenue) || 0),
            totalTuition: roundCurrency(Number(row.total_tuition) || 0),
            totalOtherIncome: roundCurrency(Number(row.total_other_income) || 0),
            totalExpense: roundCurrency(Number(row.total_expense) || 0),
            netBalance: roundCurrency(Number(row.net_balance) || 0),
          },
        });
      }
    } catch {
      // Fall back to paginated aggregation on pre-migration DB or mock clients
    }

    // Fetch all rows via pagination to prevent silent PostgREST 1,000-row truncation.
    const [tuitionRes, incomeRes, expenseRes] = await Promise.all([
      fetchAllPages<TuitionAmountRow>((from, to) =>
        supabase
          .from("tuition_payments")
          .select("amount_paid, status, note, void_reason")
          .range(from, to) as unknown as PromiseLike<{
            data: TuitionAmountRow[] | null;
            error: PostgrestError | null;
          }>
      ),
      fetchAllPages<LedgerAmountRow>((from, to) =>
        supabase
          .from("income_entries")
          .select("amount, reference_type")
          .range(from, to) as unknown as PromiseLike<{
            data: LedgerAmountRow[] | null;
            error: PostgrestError | null;
          }>
      ),
      fetchAllPages<LedgerAmountRow>((from, to) =>
        supabase
          .from("expense_entries")
          .select("amount, reference_type")
          .range(from, to) as unknown as PromiseLike<{
            data: LedgerAmountRow[] | null;
            error: PostgrestError | null;
          }>
      ),
    ]);

    if (tuitionRes.error) {
      return NextResponse.json(
        { success: false, error: sanitizeApiError(tuitionRes.error, "Failed to load tuition summary") },
        { status: 500 }
      );
    }
    if (incomeRes.error) {
      return NextResponse.json(
        { success: false, error: sanitizeApiError(incomeRes.error, "Failed to load income summary") },
        { status: 500 }
      );
    }
    if (expenseRes.error) {
      return NextResponse.json(
        { success: false, error: sanitizeApiError(expenseRes.error, "Failed to load expense summary") },
        { status: 500 }
      );
    }

    const activeTuitions = (tuitionRes.data || []).filter((t) => !isPaymentVoid(t));
    const totalTuition = roundCurrency(
      activeTuitions.reduce((acc, t) => acc + (Number(t.amount_paid) || 0), 0)
    );
    const nonTuitionIncomes = (incomeRes.data || []).filter(
      (i) =>
        !["tuition_payment", "tuition", "salary_reversal", "staff_salary_reversal"].includes(
          String((i as { reference_type?: string | null }).reference_type || "")
        )
    );
    const totalOtherIncome = roundCurrency(
      nonTuitionIncomes.reduce((acc, i) => acc + (Number(i.amount) || 0), 0)
    );
    const totalExpense = roundCurrency(
      (expenseRes.data || [])
        .filter(
          (e) =>
            String((e as { reference_type?: string | null }).reference_type || "") !== "tuition_payment"
        )
        .reduce((acc, e) => acc + (Number(e.amount) || 0), 0)
    );

    const totalRevenue = roundCurrency(totalTuition + totalOtherIncome);
    const netBalance = roundCurrency(totalRevenue - totalExpense);

    return NextResponse.json({
      success: true,
      data: {
        totalRevenue,
        totalTuition,
        totalOtherIncome,
        totalExpense,
        netBalance,
      },
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: sanitizeApiError(err, "Internal Server Error") },
      { status: 500 }
    );
  }
}
