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
          .select("amount")
          .range(from, to) as unknown as PromiseLike<{
            data: LedgerAmountRow[] | null;
            error: PostgrestError | null;
          }>
      ),
      fetchAllPages<LedgerAmountRow>((from, to) =>
        supabase
          .from("expense_entries")
          .select("amount")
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
    const totalIncome = roundCurrency(
      (incomeRes.data || []).reduce((acc, i) => acc + (Number(i.amount) || 0), 0)
    );
    const totalExpense = roundCurrency(
      (expenseRes.data || []).reduce((acc, e) => acc + (Number(e.amount) || 0), 0)
    );

    // Income entries is the authoritative single ledger for all income including synchronized tuition.
    // If income ledger is empty but tuition exists, use totalTuition; otherwise totalIncome is the total revenue.
    const totalRevenue = totalIncome > 0 ? totalIncome : totalTuition;
    const netBalance = roundCurrency(totalRevenue - totalExpense);

    return NextResponse.json({
      success: true,
      data: {
        totalRevenue,
        totalTuition,
        totalOtherIncome: roundCurrency(Math.max(0, totalRevenue - totalTuition)),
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
