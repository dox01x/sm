import { NextResponse } from 'next/server';
import { requireRole, sanitizeApiError } from '@/lib/api-auth';
import { ApiResponse, MonthlyReport } from '@/types/finance';
import { roundCurrency, isPaymentVoid } from '@/lib/finance-utils';
import { getReceiptAmountForMonth } from '@/lib/finance/due-calculator';
import { matchesClassName } from '@/lib/class-normalization';
import { fetchAllPages } from '@/lib/supabase/fetch-all';

interface CategoryAmountRow {
  category: string;
  amount: number;
  reference_type?: string | null;
  reference_id?: string | null;
}

interface FeeStructureRow {
  class_name: string;
  amount: number;
}

interface StudentClassRow {
  id: string;
  classes?: { name: string } | null;
}

interface TuitionPaymentRow {
  id: string;
  amount_due: number;
  amount_paid: number;
  month: number | null;
  fee_type: string;
  fee_details?: unknown;
  status?: string | null;
  note?: string | null;
  void_reason?: string | null;
}

interface SalaryPaymentRow {
  net_salary: number | null;
  status?: string | null;
  cancel_reason?: string | null;
}


export async function GET(request: Request) {
  try {
    const auth = await requireRole(["super_admin", "admin", "accountant"]);
    if (auth instanceof NextResponse) return auth;
    const { supabase } = auth;

    const { searchParams } = new URL(request.url);
    const month = parseInt(searchParams.get('month') || '', 10);
    const year = parseInt(searchParams.get('year') || '', 10);

    if (!month || !year || isNaN(month) || month < 1 || month > 12 || isNaN(year) || year < 2000 || year > 2100) {
      return NextResponse.json({ success: false, error: "Valid month (1-12) and year are required" }, { status: 400 });
    }

    const [
      incomeRes,
      expenseRes,
      salaryRes,
      staffSalaryRes,
      tuitionRes,
      feesRes,
      stdsRes
    ] = await Promise.all([
      fetchAllPages<CategoryAmountRow>((from, to) =>
        supabase.from('income_entries').select('category, amount, reference_type, reference_id').match({ month, year }).order('id').range(from, to)
      ),
      fetchAllPages<CategoryAmountRow>((from, to) =>
        supabase.from('expense_entries').select('category, amount').match({ month, year }).order('id').range(from, to)
      ),
      fetchAllPages<SalaryPaymentRow>((from, to) =>
        supabase.from('salary_payments').select('net_salary, status, cancel_reason').match({ month, year }).order('id').range(from, to)
      ),
      (async () => {
        try {
          const result = await fetchAllPages<SalaryPaymentRow>((from, to) =>
            supabase.from('staff_salary_payments').select('net_salary, status, cancel_reason').match({ month, year }).order('id').range(from, to)
          );
          return result.error ? { data: [], error: null } : result;
        } catch {
          return { data: [], error: null };
        }
      })(),
      fetchAllPages<TuitionPaymentRow>((from, to) =>
        supabase.from('tuition_payments').select('id, amount_due, amount_paid, month, fee_type, fee_details, status, note, void_reason').eq('year', year).order('id').range(from, to)
      ),
      fetchAllPages<FeeStructureRow>((from, to) =>
        supabase.from('fee_structure').select('class_name, amount').match({ fee_type: 'tuition', academic_year: year.toString(), is_active: true }).order('id').range(from, to)
      ),
      fetchAllPages<StudentClassRow>((from, to) =>
        supabase.from('students').select('id, status, fees_start_month, classes(name)').order('id').range(from, to)
      ),
    ]);

    const firstError = [incomeRes, expenseRes, salaryRes, tuitionRes, feesRes, stdsRes]
      .find((result) => result.error)?.error;
    if (firstError) throw new Error(firstError.message);

    const incomeEntries = incomeRes.data || [];
    const expenseEntries = expenseRes.data || [];
    const salaryPayments = (salaryRes.data || []).filter((sp) => !isPaymentVoid(sp));
    const staffSalaryPayments = (staffSalaryRes.data || []).filter((sp) => !isPaymentVoid(sp));
    const tuitionPayments = (tuitionRes.data || []).filter(p => !isPaymentVoid(p));

    const incomeMap = new Map<string, number>();
    const expenseMap = new Map<string, number>();

    let total_income = 0;
    let total_expense = 0;

    const tuitionById = new Map<string, TuitionPaymentRow>();
    tuitionPayments.forEach((p) => {
      if (p.id) tuitionById.set(p.id, p);
    });

    const normalizeIncomeHeadCategory = (rawType?: string | null): string => {
      const normalized = (rawType || "").trim().toLowerCase();
      if (!normalized) return "other";
      if (normalized === "tuition" || normalized.includes("tuition")) return "tuition";
      if (normalized === "admission") return "admission";
      if (normalized.includes("exam")) return "exam";
      if (normalized === "session") return "session";
      if (normalized === "hostel") return "hostel";
      if (normalized === "transport") return "transport";
      if (normalized === "sports") return "sports";
      if (normalized === "course") return "course";
      return normalized;
    };

    incomeEntries.forEach((item) => {
      const amt = roundCurrency(item.amount);
      total_income = roundCurrency(total_income + amt);

      // Decompose multi-head tuition receipts into their underlying fee categories
      // so Tuition / Exam / Session fees are never lumped into "Other".
      const linkedPayment =
        item.reference_type === "tuition_payment" && item.reference_id
          ? tuitionById.get(item.reference_id)
          : undefined;
      const details = Array.isArray(linkedPayment?.fee_details)
        ? (linkedPayment.fee_details as Array<{ type?: string; fee_type?: string; amount?: number }>)
        : [];

      if (
        linkedPayment &&
        (linkedPayment.fee_type === "multiple" || item.category === "other") &&
        details.length > 0 &&
        amt > 0
      ) {
        const validLines = details
          .map((d) => ({
            cat: normalizeIncomeHeadCategory(d.type || d.fee_type),
            rawAmt: roundCurrency(Number(d.amount) || 0),
          }))
          .filter((d) => d.rawAmt > 0);
        const rawSum = validLines.reduce((acc, d) => roundCurrency(acc + d.rawAmt), 0);

        if (validLines.length > 0 && rawSum > 0) {
          let allocated = 0;
          validLines.forEach((line, idx) => {
            const share =
              idx === validLines.length - 1
                ? roundCurrency(amt - allocated)
                : roundCurrency((amt * line.rawAmt) / rawSum);
            allocated = roundCurrency(allocated + share);
            if (share > 0) {
              incomeMap.set(line.cat, roundCurrency((incomeMap.get(line.cat) || 0) + share));
            }
          });
          return;
        }
      }

      incomeMap.set(item.category, roundCurrency((incomeMap.get(item.category) || 0) + amt));
    });

    expenseEntries.forEach((item) => {
        const amt = roundCurrency(item.amount);
        expenseMap.set(item.category, roundCurrency((expenseMap.get(item.category) || 0) + amt));
        total_expense = roundCurrency(total_expense + amt);
    });

    const income_breakdown = Array.from(incomeMap.entries()).map(([category, amount]) => ({ category, amount }));
    const expense_breakdown = Array.from(expenseMap.entries()).map(([category, amount]) => ({ category, amount }));

    // Calculate theoretical tuition due
    let expectedTotalTuition = 0;
    const fees = (feesRes.data || []) as unknown as FeeStructureRow[];
    const stds = (stdsRes.data || []) as unknown as StudentClassRow[];

    if (fees.length > 0 && stds.length > 0) {
      stds.forEach((s) => {
          const stStatus = String((s as { status?: string | null }).status || 'active').trim().toLowerCase();
          if (stStatus !== 'active') return;
          const startMonth = Math.max(1, Number((s as { fees_start_month?: number | null }).fees_start_month) || 1);
          if (month < startMonth) return;
          const className = s.classes?.name;
          if (className) {
            const matched = fees.find((f) => matchesClassName(f.class_name, className));
            if (matched) {
              expectedTotalTuition = roundCurrency(expectedTotalTuition + Number(matched.amount));
            }
          }
      });
    }

    // Calculate tuition collected for target month from completed payments (tuition items only, prorated for discounts/partials)
    let total_collected = 0;
    tuitionPayments.forEach((p) => {
      total_collected = roundCurrency(
        total_collected + getReceiptAmountForMonth(p, month, { tuitionOnly: true })
      );
    });

    const total_due = expectedTotalTuition;
    const total_overdue = total_due > total_collected ? roundCurrency(total_due - total_collected) : 0;
    const collection_rate = total_due > 0 ? parseFloat(((total_collected / total_due) * 100).toFixed(2)) : 100;

    const tuition_summary = {
      total_due,
      total_collected,
      total_overdue,
      collection_rate
    };

    const total_teachers = salaryPayments.length;
    const total_staff = staffSalaryPayments.length;
    let total_paid_salary = 0;

    salaryPayments.forEach((sp) => {
      total_paid_salary = roundCurrency(total_paid_salary + Number(sp.net_salary));
    });

    staffSalaryPayments.forEach((sp) => {
      total_paid_salary = roundCurrency(total_paid_salary + Number(sp.net_salary));
    });

    const salary_summary = {
      total_teachers,
      total_staff,
      total_paid: total_paid_salary
    };

    const net_balance = roundCurrency(total_income - total_expense);

    const report: MonthlyReport = {
      month,
      year,
      income_breakdown,
      expense_breakdown,
      tuition_summary,
      salary_summary,
      net_balance
    };

    return NextResponse.json({ success: true, data: report } as ApiResponse<MonthlyReport>);
  } catch (error: unknown) {
    return NextResponse.json(
      { success: false, error: sanitizeApiError(error, "Internal server error") },
      { status: 500 }
    );
  }
}
