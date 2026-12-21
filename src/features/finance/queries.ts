import type { SupabaseClient } from "@supabase/supabase-js";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { fetchAllPages } from "@/lib/supabase/fetch-all";
import {
  roundCurrency,
  isPaymentVoid,
  getBangladeshLocalDateString,
  getBangladeshDayBoundsUtc,
  getMonthName,
} from "@/lib/finance-utils";
import { matchesClassName } from "@/lib/class-normalization";
import { getReceiptAmountForMonth } from "@/lib/finance/due-calculator";
import type { Database } from "@/lib/database.types";
import type { FinanceSummary } from "@/types/finance";

const FINANCE_TREND_LABEL_FMT = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  timeZone: "Asia/Dhaka",
});

// ── Dashboard / summary queries (shared by the RSC page and the API route) ──

type DbClient = SupabaseClient<Database>;

interface TuitionMonthRow {
  amount_paid: number | null;
  status: string;
  note: string | null;
  void_reason: string | null;
  month: number | null;
  fee_type?: string | null;
  fee_details: unknown;
}

interface TrendTuitionRow {
  id: string;
  amount_paid: number | null;
  payment_method: string | null;
  payment_date: string | null;
  status: string;
  note: string | null;
  void_reason: string | null;
}

interface YearTuitionRow {
  class_name: string | null;
  amount_paid: number | null;
  payment_method: string | null;
  status: string;
  note: string | null;
  void_reason: string | null;
  month: number | null;
  year: number;
  fee_type?: string | null;
  fee_details: unknown;
}

interface FeeRow {
  class_name: string;
  amount: number;
}

interface StudentClassRow {
  id: string;
  class_id?: string | null;
  classes: { name: string } | null;
}

interface AmountRow {
  amount: number | null;
  payment_method?: string | null;
}

interface SalaryRow {
  net_salary: number | null;
}

function sumBy<T>(rows: T[] | null | undefined, pick: (row: T) => number): number {
  if (!rows) return 0;
  return roundCurrency(rows.reduce((sum, row) => sum + pick(row), 0));
}

/**
 * Computes the monthly FinanceSummary (income, expense, net, tuition due).
 * Uses paginated fetches (`fetchAllPages`) to prevent silent 1,000-row PostgREST truncation.
 */
export async function getFinanceSummary(
  supabase: DbClient,
  month: number,
  year: number,
  preloaded?: {
    yearTuitions?: TuitionMonthRow[];
    fees?: FeeRow[];
    students?: StudentClassRow[];
  }
): Promise<FinanceSummary> {
  const [
    tuitionResult,
    incomeResult,
    expenseResult,
    salaryResult,
    staffSalaryRows,
    expectedTuitionResult,
  ] = await Promise.all([
    preloaded?.yearTuitions
      ? Promise.resolve({ data: preloaded.yearTuitions, error: null })
      : fetchAllPages<TuitionMonthRow>((from, to) =>
          supabase
            .from("tuition_payments")
            .select("amount_paid, status, note, void_reason, month, fee_type, fee_details")
            .eq("year", year)
            .order("id", { ascending: true })
            .range(from, to) as unknown as PromiseLike<{ data: TuitionMonthRow[] | null; error: import("@supabase/supabase-js").PostgrestError | null }>
        ),
    fetchAllPages<AmountRow>((from, to) =>
      supabase
        .from("income_entries")
        .select("amount")
        .match({ month, year })
        .order("id", { ascending: true })
        .range(from, to) as unknown as PromiseLike<{ data: AmountRow[] | null; error: import("@supabase/supabase-js").PostgrestError | null }>
    ),
    fetchAllPages<AmountRow>((from, to) =>
      supabase
        .from("expense_entries")
        .select("amount")
        .match({ month, year })
        .order("id", { ascending: true })
        .range(from, to) as unknown as PromiseLike<{ data: AmountRow[] | null; error: import("@supabase/supabase-js").PostgrestError | null }>
    ),
    fetchAllPages<SalaryRow>((from, to) =>
      supabase
        .from("salary_payments")
        .select("net_salary")
        .match({ month, year })
        .order("id", { ascending: true })
        .range(from, to) as unknown as PromiseLike<{ data: SalaryRow[] | null; error: import("@supabase/supabase-js").PostgrestError | null }>
    ),
    fetchAllPages<SalaryRow>((from, to) =>
      supabase
        .from("staff_salary_payments")
        .select("net_salary")
        .match({ month, year })
        .order("id", { ascending: true })
        .range(from, to) as unknown as PromiseLike<{ data: SalaryRow[] | null; error: import("@supabase/supabase-js").PostgrestError | null }>
    ).then(
      (res) => res.data ?? [],
      () => [] as SalaryRow[],
    ),
    (async () => {
      const [rawFees, rawStds] = await Promise.all([
        preloaded?.fees
          ? Promise.resolve(preloaded.fees)
          : supabase
              .from("fee_structure")
              .select("class_name, amount")
              .match({ fee_type: "tuition", academic_year: String(year), is_active: true })
              .then((r) => (r.data ?? []) as unknown as FeeRow[]),
        preloaded?.students
          ? Promise.resolve(preloaded.students)
          : fetchAllPages<StudentClassRow>((from, to) =>
              supabase
                .from("students")
                .select("id, classes(name)")
                .order("id", { ascending: true })
                .range(from, to) as unknown as PromiseLike<{ data: StudentClassRow[] | null; error: import("@supabase/supabase-js").PostgrestError | null }>
            ).then((r) => r.data ?? []),
      ]);

      const fees = rawFees ?? [];
      const stds = rawStds ?? [];
      if (fees.length === 0 || stds.length === 0) return 0;

      let expected = 0;
      for (const s of stds) {
        const className = s.classes?.name;
        if (className) {
          const matchedFee = fees.find((f) => matchesClassName(f.class_name, className));
          if (matchedFee) expected += Number(matchedFee.amount);
        }
      }
      return roundCurrency(expected);
    })(),
  ]);

  const tuition_collected = roundCurrency(
    (tuitionResult.data ?? [])
      .filter((p) => !isPaymentVoid(p))
      .reduce((sum, p) => sum + getReceiptAmountForMonth(p, month, { tuitionOnly: true }), 0),
  );

  const total_income = sumBy(incomeResult.data, (r) => Number(r.amount ?? 0));
  const total_expense = sumBy(expenseResult.data, (r) => Number(r.amount ?? 0));
  const salary_paid = roundCurrency(
    sumBy(salaryResult.data, (r) => Number(r.net_salary ?? 0)) +
      sumBy(staffSalaryRows, (r) => Number(r.net_salary ?? 0)),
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
  id: string;
  receipt_number: string;
  amount_paid: number;
  payment_date: string | null;
  class_name: string;
  section?: string | null;
  roll?: string | null;
  fee_type: string;
  payment_method: string | null;
  student_id: string | null;
  student_name?: string | null;
  students: { name: string } | { name: string }[] | null;
}

export interface RecentExpense {
  id: string;
  category: string;
  amount: number;
  description: string;
  payment_method: string | null;
  expense_date: string;
}

export interface TodayStats {
  total: number;
  cash: number;
  online: number;
  receiptsCount: number;
  expense: number;
  netCash: number;
}

export interface TrendItem {
  date: string;
  label: string;
  cash: number;
  online: number;
  total: number;
}

export interface MethodDistributionItem {
  name: string;
  value: number;
  percentage: number;
  count: number;
  color: string;
}

export interface ClassDueItem {
  className: string;
  studentCount: number;
  monthlyFee: number;
  expected: number;
  collected: number;
  due: number;
  progressPct: number;
}

export interface FinanceDashboardData {
  month: number;
  year: number;
  monthName: string;
  todayDateStr: string;
  todayFormatted: string;
  isRegisterClosed: boolean;
  summary: (FinanceSummary & { expected_tuition?: number; collection_rate?: number }) | null;
  todayStats: TodayStats;
  todayCollection: number; // for backward compatibility
  trendData: TrendItem[];
  methodDistribution: MethodDistributionItem[];
  classDues: ClassDueItem[];
  recentPayments: RecentPayment[];
  recentExpenses: RecentExpense[];
}

/**
 * Everything the /finance overview renders, fetched in parallel on the server.
 * All dates/months use Asia/Dhaka (Bangladesh Standard Time) and paginated queries.
 */
export async function getFinanceDashboardData(): Promise<FinanceDashboardData> {
  const supabase = await createServerSupabaseClient();

  const now = new Date();
  const todayDateStr = getBangladeshLocalDateString(now);
  const [bdYearStr, bdMonthStr] = todayDateStr.split("-");
  const year = parseInt(bdYearStr, 10);
  const month = parseInt(bdMonthStr, 10);
  const monthName = getMonthName(month);
  const todayBounds = getBangladeshDayBoundsUtc(todayDateStr);

  // 14 days trend bounds in Asia/Dhaka timezone
  const daysBack = 14;
  const startDate = new Date(now.getTime() - (daysBack - 1) * 24 * 60 * 60 * 1000);
  const startStr = getBangladeshLocalDateString(startDate);
  const trendBounds = getBangladeshDayBoundsUtc(startStr);

  const [
    trendTuitionRes,
    todayExpensesRes,
    todayOtherIncomeRes,
    todayClosingLocked,
    yearTuitionRes,
    feeStructureRes,
    studentsRes,
    classesRes,
    recentRes,
    recentExpensesRes,
  ] = await Promise.all([
    fetchAllPages<TrendTuitionRow>((from, to) =>
      supabase
        .from("tuition_payments")
        .select("id, amount_paid, payment_method, payment_date, status, note, void_reason")
        .gte("payment_date", trendBounds.startUtc)
        .lt("payment_date", todayBounds.endUtc)
        .order("id", { ascending: true })
        .range(from, to) as unknown as PromiseLike<{ data: TrendTuitionRow[] | null; error: import("@supabase/supabase-js").PostgrestError | null }>
    ),
    fetchAllPages<AmountRow>((from, to) =>
      supabase
        .from("expense_entries")
        .select("amount, payment_method")
        .eq("expense_date", todayDateStr)
        .order("id", { ascending: true })
        .range(from, to) as unknown as PromiseLike<{ data: AmountRow[] | null; error: import("@supabase/supabase-js").PostgrestError | null }>
    ),
    fetchAllPages<AmountRow & { reference_type?: string | null }>((from, to) =>
      supabase
        .from("income_entries")
        .select("amount, payment_method, reference_type")
        .eq("income_date", todayDateStr)
        .order("id", { ascending: true })
        .range(from, to) as unknown as PromiseLike<{ data: Array<AmountRow & { reference_type?: string | null }> | null; error: import("@supabase/supabase-js").PostgrestError | null }>
    ),
    (async () => {
      try {
        const res = await supabase
          .from("daily_cash_closings")
          .select("status")
          .eq("closing_date", todayDateStr)
          .maybeSingle();
        return res.data?.status === "locked";
      } catch {
        return false;
      }
    })(),
    fetchAllPages<YearTuitionRow>((from, to) =>
      supabase
        .from("tuition_payments")
        .select("class_name, amount_paid, payment_method, status, note, void_reason, month, year, fee_type, fee_details")
        .eq("year", year)
        .order("id", { ascending: true })
        .range(from, to) as unknown as PromiseLike<{ data: YearTuitionRow[] | null; error: import("@supabase/supabase-js").PostgrestError | null }>
    ),
    supabase
      .from("fee_structure")
      .select("class_name, amount")
      .match({ fee_type: "tuition", academic_year: String(year), is_active: true }),
    fetchAllPages<StudentClassRow>((from, to) =>
      supabase
        .from("students")
        .select("id, class_id, classes(name)")
        .order("id", { ascending: true })
        .range(from, to) as unknown as PromiseLike<{ data: StudentClassRow[] | null; error: import("@supabase/supabase-js").PostgrestError | null }>
    ),
    supabase
      .from("classes")
      .select("id, name, numeric_value")
      .order("numeric_value", { ascending: true }),
    supabase
      .from("tuition_payments")
      .select("id, receipt_number, amount_paid, payment_date, class_name, section, roll, fee_type, payment_method, student_id, student_name, status, note, void_reason, students(name)")
      .or("status.is.null,status.not.in.(void,voided,refunded)")
      .order("payment_date", { ascending: false })
      .limit(8),
    supabase
      .from("expense_entries")
      .select("id, category, amount, description, payment_method, expense_date")
      .order("expense_date", { ascending: false })
      .limit(6),
  ]);

  const summary = await getFinanceSummary(supabase, month, year, {
    yearTuitions: yearTuitionRes.data ?? undefined,
    fees: (feeStructureRes.data as unknown as FeeRow[]) ?? undefined,
    students: studentsRes.data ?? undefined,
  }).catch(() => null);

  // 1. Process 14-day trend & today stats using Asia/Dhaka calendar labels
  const trendMap = new Map<string, TrendItem>();
  for (let i = daysBack - 1; i >= 0; i--) {
    const d = new Date(now.getTime() - i * 24 * 60 * 60 * 1000);
    const dStr = getBangladeshLocalDateString(d);
    const label = FINANCE_TREND_LABEL_FMT.format(d);
    trendMap.set(dStr, {
      date: dStr,
      label,
      cash: 0,
      online: 0,
      total: 0,
    });
  }

  let todayTotal = 0;
  let todayCash = 0;
  let todayOnline = 0;
  let todayReceiptsCount = 0;

  const activeTrendTuitions = (trendTuitionRes.data || []).filter((p) => !isPaymentVoid(p));
  for (const p of activeTrendTuitions) {
    if (!p.payment_date) continue;
    const pDateStr = getBangladeshLocalDateString(p.payment_date);
    const amt = Number(p.amount_paid ?? 0);
    const method = (p.payment_method || "cash").toLowerCase();
    const isOnline =
      method === "online" ||
      method === "mobile_banking" ||
      method === "bkash" ||
      method === "nagad" ||
      method === "bank" ||
      method === "card";

    const entry = trendMap.get(pDateStr);
    if (entry) {
      if (isOnline) entry.online += amt;
      else entry.cash += amt;
      entry.total += amt;
    }

    if (pDateStr === todayDateStr) {
      todayTotal += amt;
      if (isOnline) todayOnline += amt;
      else todayCash += amt;
      todayReceiptsCount++;
    }
  }

  const trendData = Array.from(trendMap.values());
  const todayExpense = sumBy(todayExpensesRes.data, (r) => Number(r.amount ?? 0));
  const todayCashExpense = sumBy(todayExpensesRes.data, (r) => {
    const m = (r.payment_method || "cash").toLowerCase();
    return m === "cash" || m === "counter" || m === "cash_counter" ? Number(r.amount ?? 0) : 0;
  });
  const todayOtherCashIncome = sumBy(todayOtherIncomeRes.data, (r) => {
    if (r.reference_type === "tuition_payment") return 0;
    const m = (r.payment_method || "cash").toLowerCase();
    return m === "cash" || m === "counter" || m === "cash_counter" ? Number(r.amount ?? 0) : 0;
  });
  const todayNetCash = roundCurrency(todayCash + todayOtherCashIncome - todayCashExpense);

  const todayStats: TodayStats = {
    total: roundCurrency(todayTotal),
    cash: roundCurrency(todayCash),
    online: roundCurrency(todayOnline),
    receiptsCount: todayReceiptsCount,
    expense: roundCurrency(todayExpense),
    netCash: todayNetCash,
  };

  // 2. Process Month's Payment Methods (allocated per target month to avoid multi-month double counting)
  const activeMonthAllocations = (yearTuitionRes.data || [])
    .filter((p) => !isPaymentVoid(p))
    .map((p) => ({
      row: p,
      allocatedAll: getReceiptAmountForMonth(p, month),
      allocatedTuition: getReceiptAmountForMonth(p, month, { tuitionOnly: true }),
    }))
    .filter((entry) => entry.allocatedAll > 0);

  const methodMap = new Map<string, { value: number; count: number }>();
  methodMap.set("Cash Desk", { value: 0, count: 0 });
  methodMap.set("bKash", { value: 0, count: 0 });
  methodMap.set("Nagad", { value: 0, count: 0 });
  methodMap.set("Bank Transfer", { value: 0, count: 0 });
  methodMap.set("Online Gateway", { value: 0, count: 0 });
  methodMap.set("Other", { value: 0, count: 0 });

  let totalMonthMethodAmount = 0;
  for (const { row: p, allocatedAll } of activeMonthAllocations) {
    totalMonthMethodAmount += allocatedAll;
    const rawMethod = (p.payment_method || "cash").toLowerCase();
    let cat = "Other";
    if (rawMethod === "cash" || rawMethod === "counter" || rawMethod === "cash_counter") cat = "Cash Desk";
    else if (rawMethod.includes("bkash")) cat = "bKash";
    else if (rawMethod.includes("nagad")) cat = "Nagad";
    else if (rawMethod.includes("bank")) cat = "Bank Transfer";
    else if (rawMethod === "online" || rawMethod === "mobile_banking" || rawMethod.includes("ssl")) cat = "Online Gateway";

    const item = methodMap.get(cat)!;
    item.value += allocatedAll;
    item.count++;
  }

  const colorMap: Record<string, string> = {
    "Cash Desk": "var(--chart-1)",
    bKash: "#e2136e",
    Nagad: "#f7941d",
    "Bank Transfer": "var(--chart-3)",
    "Online Gateway": "var(--chart-2)",
    Other: "var(--chart-7)",
  };

  const methodDistribution: MethodDistributionItem[] = Array.from(methodMap.entries())
    .filter(([, data]) => data.count > 0 || totalMonthMethodAmount === 0)
    .map(([name, data]) => ({
      name,
      value: roundCurrency(data.value),
      count: data.count,
      percentage:
        totalMonthMethodAmount > 0
          ? Math.round((data.value / totalMonthMethodAmount) * 100)
          : 0,
      color: colorMap[name] || "var(--chart-7)",
    }));

  // 3. Process Class-wise dues & expected revenue
  const feeMap = new Map<string, number>();
  for (const f of feeStructureRes.data || []) {
    if (f.class_name && f.amount) {
      feeMap.set(f.class_name, Number(f.amount));
    }
  }

  const studentCountByClass = new Map<string, number>();
  for (const s of studentsRes.data || []) {
    const cName = s.classes?.name;
    if (cName) {
      studentCountByClass.set(cName, (studentCountByClass.get(cName) || 0) + 1);
    }
  }

  const collectionByClass = new Map<string, number>();
  for (const { row: p, allocatedTuition } of activeMonthAllocations) {
    if (p.class_name && allocatedTuition > 0) {
      const key = p.class_name.trim().toLowerCase();
      collectionByClass.set(
        key,
        roundCurrency((collectionByClass.get(key) || 0) + allocatedTuition)
      );
    }
  }

  const classList = classesRes.data || [];
  const classDues: ClassDueItem[] = [];
  let totalExpectedTuition = 0;

  for (const cls of classList) {
    const cName = cls.name;
    const count = studentCountByClass.get(cName) || 0;
    const fee =
      feeMap.get(cName) ??
      Array.from(feeMap.entries()).find(([k]) => matchesClassName(k, cName))?.[1] ??
      0;
    const expected = count * fee;
    totalExpectedTuition += expected;
    let collected = collectionByClass.get(cName.trim().toLowerCase()) || 0;
    if (collected === 0) {
      for (const [k, v] of collectionByClass.entries()) {
        if (matchesClassName(k, cName)) collected = roundCurrency(collected + v);
      }
    }
    const due = Math.max(0, expected - collected);
    const progressPct = expected > 0 ? Math.min(100, Math.round((collected / expected) * 100)) : 0;

    if (count > 0 || fee > 0) {
      classDues.push({
        className: cName,
        studentCount: count,
        monthlyFee: fee,
        expected: roundCurrency(expected),
        collected: roundCurrency(collected),
        due: roundCurrency(due),
        progressPct,
      });
    }
  }

  const collectionRate =
    totalExpectedTuition > 0
      ? Math.min(100, Math.round(((summary?.tuition_collected || 0) / totalExpectedTuition) * 100))
      : 0;

  const enrichedSummary = summary
    ? {
        ...summary,
        expected_tuition: roundCurrency(totalExpectedTuition),
        collection_rate: collectionRate,
      }
    : null;

  return {
    month,
    year,
    monthName,
    todayDateStr,
    todayFormatted: now.toLocaleDateString("en-GB", {
      weekday: "long",
      day: "2-digit",
      month: "short",
      year: "numeric",
      timeZone: "Asia/Dhaka",
    }),
    isRegisterClosed: Boolean(todayClosingLocked),
    summary: enrichedSummary,
    todayStats,
    todayCollection: todayStats.total,
    trendData,
    methodDistribution,
    classDues,
    recentPayments: (recentRes.data ?? []).filter((p) => !isPaymentVoid(p)) as unknown as RecentPayment[],
    recentExpenses: (recentExpensesRes.data ?? []) as unknown as RecentExpense[],
  };
}
