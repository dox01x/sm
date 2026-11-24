import { NextResponse } from 'next/server';
import { requireRole, sanitizeApiError } from '@/lib/api-auth';
import { ApiResponse, MonthlyReport } from '@/types/finance';
import { roundCurrency, isPaymentVoid } from '@/lib/finance-utils';
import { fetchAllPages } from '@/lib/supabase/fetch-all';

interface CategoryAmountRow {
  category: string;
  amount: number;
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
  amount_due: number;
  amount_paid: number;
  fee_type: string;
  fee_details?: unknown;
  status?: string | null;
  note?: string | null;
  void_reason?: string | null;
}

interface SalaryPaymentRow {
  net_salary: number | null;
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
        supabase.from('income_entries').select('category, amount').match({ month, year }).order('id').range(from, to)
      ),
      fetchAllPages<CategoryAmountRow>((from, to) =>
        supabase.from('expense_entries').select('category, amount').match({ month, year }).order('id').range(from, to)
      ),
      fetchAllPages<SalaryPaymentRow>((from, to) =>
        supabase.from('salary_payments').select('net_salary').match({ month, year }).order('id').range(from, to)
      ),
      (async () => {
        try {
          const result = await fetchAllPages<SalaryPaymentRow>((from, to) =>
            supabase.from('staff_salary_payments').select('net_salary').match({ month, year }).order('id').range(from, to)
          );
          return result.error ? { data: [], error: null } : result;
        } catch {
          return { data: [], error: null };
        }
      })(),
      fetchAllPages<TuitionPaymentRow>((from, to) =>
        supabase.from('tuition_payments').select('amount_due, amount_paid, fee_type, fee_details, status, note, void_reason').match({ month, year }).order('id').range(from, to)
      ),
      fetchAllPages<FeeStructureRow>((from, to) =>
        supabase.from('fee_structure').select('class_name, amount').match({ fee_type: 'tuition', academic_year: year.toString(), is_active: true }).order('id').range(from, to)
      ),
      fetchAllPages<StudentClassRow>((from, to) =>
        supabase.from('students').select('id, classes(name)').order('id').range(from, to)
      ),
    ]);

    const firstError = [incomeRes, expenseRes, salaryRes, tuitionRes, feesRes, stdsRes]
      .find((result) => result.error)?.error;
    if (firstError) throw new Error(firstError.message);

    const incomeEntries = incomeRes.data || [];
    const expenseEntries = expenseRes.data || [];
    const salaryPayments = salaryRes.data || [];
    const staffSalaryPayments = staffSalaryRes.data || [];
    const tuitionPayments = (tuitionRes.data || []).filter(p => !isPaymentVoid(p));

    const incomeMap = new Map<string, number>();
    const expenseMap = new Map<string, number>();

    let total_income = 0;
    let total_expense = 0;

    incomeEntries.forEach((item) => {
        const amt = roundCurrency(item.amount);
        incomeMap.set(item.category, roundCurrency((incomeMap.get(item.category) || 0) + amt));
        total_income = roundCurrency(total_income + amt);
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
      const feeMap = new Map(fees.map((f) => [f.class_name, Number(f.amount)]));
      stds.forEach((s) => {
          const className = s.classes?.name;
          if (className) {
            expectedTotalTuition = roundCurrency(expectedTotalTuition + (feeMap.get(className) || 0));
          }
      });
    }

    // Calculate tuition collected from completed payments
    let total_collected = 0;
    tuitionPayments.forEach((p) => {
      if (p.fee_type === 'tuition') {
        total_collected = roundCurrency(total_collected + Number(p.amount_paid));
      } else if (p.fee_type === 'multiple' && Array.isArray(p.fee_details)) {
        for (const fd of p.fee_details) {
          if (fd.type === 'tuition') {
            total_collected = roundCurrency(total_collected + Number(fd.amount || 0));
          }
        }
      } else {
        total_collected = roundCurrency(total_collected + Number(p.amount_paid));
      }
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
