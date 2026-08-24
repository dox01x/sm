import type { SupabaseClient } from "@supabase/supabase-js";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { roundCurrency } from "@/lib/finance-utils";
import type { Database } from "@/lib/database.types";
import type { FinanceSummary } from "@/types/finance";

export async function getFeeStructures() {
  const supabase = await createServerSupabaseClient();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase as any)
    .from("fee_structure")
    .select("*, classes(name)")
    .order("created_at", { ascending: true });

  if (error) throw error;
  return data || [];
}

export async function getRecentTuitionPayments(limit = 20) {
  const supabase = await createServerSupabaseClient();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase as any)
    .from("tuition_payments")
    .select("*, students(name, roll, classes(name), sections(name))")
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) throw error;
  return data || [];
}

// ── Dashboard / summary queries (shared by the RSC page and the API route) ──

type DbClient = SupabaseClient<Database>;

interface TuitionMonthRow {
  amount_paid: number | null;
  status: string;
  note: string | null;
  void_reason: string | null;
  month: number | null;
  fee_details: unknown;
}

interface FeeRow {
  class_name: string;
  amount: number;
}

interface StudentClassRow {
  id: string;
  classes: { name: string } | null;
}

interface VoidCheckable {
  status?: string;
  note?: string | null;
  void_reason?: string | null;
}

function isPaymentVoid(p: VoidCheckable | null): boolean {
  if (!p) return false;
  if (p.status === "void") return true;
  if (typeof p.note === "string" && p.note.startsWith("[VOIDED")) return true;
  if (typeof p.void_reason === "string" && p.void_reason.length > 0) return true;
  return false;
}

function sumBy<T>(rows: T[] | null | undefined, pick: (row: T) => number): number {
  if (!rows) return 0;
  return roundCurrency(rows.reduce((sum, row) => sum + pick(row), 0));
}

/**
 * Computes the monthly FinanceSummary (income, expense, net, tuition due).
 * Extracted from the /api/finance/summary route so both the route handler
 * and the server component share one implementation.
 */
export async function getFinanceSummary(
  supabase: DbClient,
  month: number,
  year: number,
): Promise<FinanceSummary> {
  interface SalaryRow {
    net_salary: number | null;
  }

  const [
    tuitionResult,
    incomeResult,
    expenseResult,
    salaryResult,
    staffSalaryResult,
    expectedTuitionResult,
  ] = await Promise.all([
    supabase
      .from("tuition_payments")
      .select("amount_paid, status, note, void_reason, month, fee_details")
      .eq("year", year),
    supabase.from("income_entries").select("amount").match({ month, year }),
    supabase.from("expense_entries").select("amount").match({ month, year }),
    supabase.from("salary_payments").select("net_salary").match({ month, year }),
    supabase
      .from("staff_salary_payments")
      .select("net_salary")
      .match({ month, year })
      .then(
        (res) => res.data ?? [],
        () => [] as SalaryRow[],
      ),
    (async () => {
      const [{ data: rawFees }, { data: rawStds }] = await Promise.all([
        supabase
          .from("fee_structure")
          .select("class_name, amount")
          .match({ fee_type: "tuition", academic_year: String(year), is_active: true }),
        supabase.from("students").select("id, classes(name)"),
      ]);

      const fees = (rawFees ?? []) as unknown as FeeRow[];
      const stds = (rawStds ?? []) as unknown as StudentClassRow[];
      if (fees.length === 0 || stds.length === 0) return 0;

      const feeMap = new Map(fees.map((f) => [f.class_name, Number(f.amount)]));
      let expected = 0;
      for (const s of stds) {
        const className = s.classes?.name;
        if (className) expected += feeMap.get(className) ?? 0;
      }
      return roundCurrency(expected);
    })(),
  ]);

  const activeTuitions = ((tuitionResult.data ?? []) as TuitionMonthRow[]).filter((p) => {
    if (isPaymentVoid(p)) return false;
    if (Number(p.month) === month) return true;
    if (Array.isArray(p.fee_details)) {
      return p.fee_details.some(
        (fd) => typeof fd === "object" && fd !== null && "month" in fd && Number((fd as { month?: unknown }).month) === month,
      );
    }
    return false;
  });
  const tuition_collected = roundCurrency(
    activeTuitions.reduce((sum, p) => sum + Number(p.amount_paid ?? 0), 0),
  );

  const total_income = sumBy(incomeResult.data, (r) => Number(r.amount ?? 0));
  const total_expense = sumBy(expenseResult.data, (r) => Number(r.amount ?? 0));
  const salary_paid = roundCurrency(
    sumBy(salaryResult.data, (r) => Number(r.net_salary ?? 0)) +
      sumBy(staffSalaryResult, (r) => Number(r.net_salary ?? 0)),
  );
  const tuition_due = roundCurrency(Math.max(0, expectedTuitionResult - tuition_collected));
  const net_balance = roundCurrency(total_income - total_expense);

  return {
    total_income,
    total_expense,
    net_balance,
    tuition_collected,
    tuition_due,
    salary_paid,
    month,
    year,
  };
}

export interface RecentPayment {
  receipt_number: string;
  amount_paid: number;
  payment_date: string | null;
  class_name: string;
  fee_type: string;
  student_id: string | null;
  students: { name: string } | { name: string }[] | null;
}

export interface FinanceDashboardData {
  month: number;
  year: number;
  summary: FinanceSummary | null;
  todayCollection: number;
  recentPayments: RecentPayment[];
}

/**
 * Everything the /finance overview renders, fetched in parallel on the server.
 */
export async function getFinanceDashboardData(): Promise<FinanceDashboardData> {
  const supabase = await createServerSupabaseClient();

  const now = new Date();
  const month = now.getMonth() + 1;
  const year = now.getFullYear();
  const todayStr = now.toISOString().split("T")[0];

  const [summary, todayRes, recentRes] = await Promise.all([
    getFinanceSummary(supabase, month, year).catch(() => null),
    supabase
      .from("tuition_payments")
      .select("amount_paid")
      .neq("status", "void")
      .gte("payment_date", `${todayStr}T00:00:00`)
      .lte("payment_date", `${todayStr}T23:59:59`),
    supabase
      .from("tuition_payments")
      .select(
        "receipt_number, amount_paid, payment_date, class_name, fee_type, student_id, students(name)",
      )
      .neq("status", "void")
      .order("payment_date", { ascending: false })
      .limit(6),
  ]);

  const todayCollection = sumBy(todayRes.data, (r) => Number(r.amount_paid ?? 0));

  return {
    month,
    year,
    summary,
    todayCollection,
    recentPayments: (recentRes.data ?? []) as RecentPayment[],
  };
}
