import { NextResponse } from 'next/server';
import type { PostgrestError, SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/database.types';
import { ApiResponse } from '@/types/finance';
import { requireRole, sanitizeApiError } from '@/lib/api-auth';
import { fetchAllPages } from '@/lib/supabase/fetch-all';
import {
  roundCurrency,
  isPaymentVoid,
  getBangladeshDayBoundsUtc,
  getBangladeshLocalDateString,
} from '@/lib/finance-utils';
import { MAX_CURRENCY_AMOUNT } from '@/lib/schemas/api';
import { writeFinanceAuditLog } from '@/lib/finance-audit';

interface TuitionPaymentRow {
  receipt_number: string;
  amount_paid: number;
  payment_method: string;
  payment_date: string;
  class_name: string;
  fee_type: string;
  collected_by?: string;
  student_name?: string;
  students?: { name: string } | null;
  status?: string;
  note?: string;
  void_reason?: string;
}

interface IncomeEntryRow {
  category: string;
  amount: number;
  description: string;
  payment_method: string;
  income_date: string;
  reference_type?: string;
  reference_id?: string | null;
}

interface ExpenseEntryRow {
  category: string;
  amount: number;
  description: string;
  payment_method: string;
  expense_date: string;
  reference_type?: string;
}

interface TeacherSalaryRow {
  id?: string;
  slip_number: string;
  net_salary: number;
  payment_method: string;
  payment_date: string;
  status?: string | null;
  teachers?: { name: string } | null;
}

interface StaffSalaryRow {
  id?: string;
  slip_number: string;
  net_salary: number;
  payment_method: string;
  payment_date: string;
  status?: string | null;
  staffs?: { name: string } | null;
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isValidIsoCalendarDate(dateStr: string): boolean {
  if (!ISO_DATE_RE.test(dateStr)) return false;
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() + 1 === m && dt.getUTCDate() === d;
}

function normalizeClosingMethod(raw?: string | null): 'cash' | 'bank' | 'mobile_banking' {
  const m = (raw || 'cash').toLowerCase().trim();
  if (m === 'bank' || m === 'card' || m === 'cheque' || m === 'check') return 'bank';
  if (
    m === 'mobile_banking' ||
    m === 'online' ||
    m === 'bkash' ||
    m === 'nagad' ||
    m === 'rocket' ||
    m === 'sslcommerz'
  ) {
    return 'mobile_banking';
  }
  return 'cash';
}

async function computeDailyClosingSummary(
  supabase: SupabaseClient<Database>,
  dateStr: string
) {
  const { startUtc: dateStart, endUtc: dateEnd } = getBangladeshDayBoundsUtc(dateStr);

  const [tuitionRes, incomeRes, expenseRes, salaryRes, staffSalaryRes] = await Promise.all([
    fetchAllPages<TuitionPaymentRow>((from, to) =>
      supabase
        .from('tuition_payments')
        .select('receipt_number, student_name, class_name, amount_paid, payment_method, payment_date, status, note, void_reason')
        .gte('payment_date', dateStart)
        .lt('payment_date', dateEnd)
        .order('payment_date', { ascending: true })
        .range(from, to) as unknown as PromiseLike<{
        data: TuitionPaymentRow[] | null;
        error: PostgrestError | null;
      }>
    ),
    fetchAllPages<IncomeEntryRow>((from, to) =>
      supabase
        .from('income_entries')
        .select('category, amount, description, payment_method, income_date, reference_type, reference_id')
        .eq('income_date', dateStr)
        .order('id', { ascending: true })
        .range(from, to) as unknown as PromiseLike<{
        data: IncomeEntryRow[] | null;
        error: PostgrestError | null;
      }>
    ),
    fetchAllPages<ExpenseEntryRow>((from, to) =>
      supabase
        .from('expense_entries')
        .select('category, amount, description, payment_method, expense_date, reference_type')
        .eq('expense_date', dateStr)
        .order('id', { ascending: true })
        .range(from, to) as unknown as PromiseLike<{
        data: ExpenseEntryRow[] | null;
        error: PostgrestError | null;
      }>
    ),
    fetchAllPages<TeacherSalaryRow>((from, to) =>
      supabase
        .from('salary_payments')
        .select('id, slip_number, net_salary, payment_method, payment_date, status, teachers(name)')
        .gte('payment_date', dateStart)
        .lt('payment_date', dateEnd)
        .order('id', { ascending: true })
        .range(from, to) as unknown as PromiseLike<{
        data: TeacherSalaryRow[] | null;
        error: PostgrestError | null;
      }>
    ),
    (async (): Promise<{ data: StaffSalaryRow[]; error: PostgrestError | null }> => {
      try {
        const res = await fetchAllPages<StaffSalaryRow>((from, to) =>
          supabase
            .from('staff_salary_payments')
            .select('id, slip_number, net_salary, payment_method, payment_date, status, staffs(name)')
            .gte('payment_date', dateStart)
            .lt('payment_date', dateEnd)
            .order('id', { ascending: true })
            .range(from, to) as unknown as PromiseLike<{
            data: StaffSalaryRow[] | null;
            error: PostgrestError | null;
          }>
        );
        return { data: res.data || [], error: null };
      } catch {
        return { data: [], error: null };
      }
    })(),
  ]);

  const firstErr = [tuitionRes, incomeRes, expenseRes, salaryRes].find((r) => r.error)?.error;
  if (firstErr) {
    return { error: firstErr, summary: null };
  }

  const tuitionPayments = (tuitionRes.data || []).filter((p) => !isPaymentVoid(p));
  const incomeEntries = incomeRes.data || [];
  const expenseEntries = expenseRes.data || [];
  const rawSalaryPayments = salaryRes.data || [];
  const rawStaffSalaryPayments = staffSalaryRes.data || [];

  // Track same-day cancelled salary IDs so neither the cancelled voucher nor its
  // same-day reversing income entry inflates daily totals (cross-day reversals still show).
  const sameDayCancelledSalaryIds = new Set<string>();
  for (const s of [...rawSalaryPayments, ...rawStaffSalaryPayments]) {
    if (isPaymentVoid(s) && s.id) {
      sameDayCancelledSalaryIds.add(s.id);
    }
  }
  const salaryPayments = rawSalaryPayments.filter((s) => !isPaymentVoid(s));
  const staffSalaryPayments = rawStaffSalaryPayments.filter((s) => !isPaymentVoid(s));

  const methodBreakdown: Record<string, { income: number; expense: number }> = {
    cash: { income: 0, expense: 0 },
    bank: { income: 0, expense: 0 },
    mobile_banking: { income: 0, expense: 0 },
  };

  let totalTuitionCollected = 0;
  let totalOtherIncome = 0;
  let totalGeneralExpense = 0;
  let totalSalaryPaid = 0;

  tuitionPayments.forEach((p) => {
    const amt = roundCurrency(p.amount_paid);
    totalTuitionCollected = roundCurrency(totalTuitionCollected + amt);
    const method = normalizeClosingMethod(p.payment_method);
    methodBreakdown[method].income = roundCurrency(methodBreakdown[method].income + amt);
  });

  const otherIncomeList: { category: string; amount: number; description: string; method: string }[] = [];
  incomeEntries.forEach((inc) => {
    const isSameDaySalaryReversal =
      (inc.reference_type === 'salary_reversal' || inc.reference_type === 'staff_salary_reversal') &&
      Boolean(inc.reference_id && sameDayCancelledSalaryIds.has(inc.reference_id));
    if (inc.reference_type !== 'tuition_payment' && !isSameDaySalaryReversal) {
      const amt = roundCurrency(inc.amount);
      totalOtherIncome = roundCurrency(totalOtherIncome + amt);
      const method = normalizeClosingMethod(inc.payment_method);
      methodBreakdown[method].income = roundCurrency(methodBreakdown[method].income + amt);
      otherIncomeList.push({
        category: inc.category,
        amount: amt,
        description: inc.description,
        method: inc.payment_method,
      });
    }
  });

  salaryPayments.forEach((s) => {
    const amt = roundCurrency(s.net_salary);
    totalSalaryPaid = roundCurrency(totalSalaryPaid + amt);
    const method = normalizeClosingMethod(s.payment_method);
    methodBreakdown[method].expense = roundCurrency(methodBreakdown[method].expense + amt);
  });

  staffSalaryPayments.forEach((s) => {
    const amt = roundCurrency(s.net_salary);
    totalSalaryPaid = roundCurrency(totalSalaryPaid + amt);
    const method = normalizeClosingMethod(s.payment_method);
    methodBreakdown[method].expense = roundCurrency(methodBreakdown[method].expense + amt);
  });

  const generalExpensesList: { category: string; amount: number; description: string; method: string }[] = [];
  expenseEntries.forEach((e) => {
    // Exclude auto-synced salary expenses AND tuition refund expenses (already reflected on tuition_payments)
    const isExcludedAutoEntry =
      e.reference_type === 'salary_payment' ||
      e.reference_type === 'staff_salary_payment' ||
      e.reference_type === 'tuition_payment';
    if (!isExcludedAutoEntry) {
      const amt = roundCurrency(e.amount);
      totalGeneralExpense = roundCurrency(totalGeneralExpense + amt);
      const method = normalizeClosingMethod(e.payment_method);
      methodBreakdown[method].expense = roundCurrency(methodBreakdown[method].expense + amt);
      generalExpensesList.push({
        category: e.category,
        amount: amt,
        description: e.description,
        method: e.payment_method,
      });
    }
  });

  const totalIncome = roundCurrency(totalTuitionCollected + totalOtherIncome);
  const totalExpense = roundCurrency(totalGeneralExpense + totalSalaryPaid);
  const netCashInHand = roundCurrency((methodBreakdown.cash?.income || 0) - (methodBreakdown.cash?.expense || 0));

  return {
    error: null,
    summary: {
      date: dateStr,
      tuition_collected: totalTuitionCollected,
      tuition_count: tuitionPayments.length,
      other_income: totalOtherIncome,
      total_income: totalIncome,
      total_expense: totalExpense,
      general_expense: totalGeneralExpense,
      salary_paid: totalSalaryPaid,
      net_cash_in_hand: netCashInHand,
      method_breakdown: methodBreakdown,
      tuition_payments: tuitionPayments.map((p) => ({
        receipt: p.receipt_number,
        student: p.student_name || p.students?.name || 'Student',
        class: p.class_name,
        amount: p.amount_paid,
        method: p.payment_method,
        time: p.payment_date,
      })),
      other_income_entries: otherIncomeList,
      expenses: generalExpensesList,
      salary_payments: [
        ...salaryPayments.map((s) => ({
          slip: s.slip_number,
          staff: s.teachers?.name || 'Teacher',
          amount: s.net_salary,
          method: s.payment_method,
          status: s.status || 'paid',
        })),
        ...staffSalaryPayments.map((s) => ({
          slip: s.slip_number,
          staff: s.staffs?.name || 'Staff',
          amount: s.net_salary,
          method: s.payment_method,
          status: s.status || 'paid',
        })),
      ],
    },
  };
}

export async function GET(request: Request) {
  try {
    const auth = await requireRole(['super_admin', 'admin', 'accountant']);
    if (auth instanceof NextResponse) return auth;
    const { supabase } = auth;

    const { searchParams } = new URL(request.url);
    const dateStr = searchParams.get('date');

    if (!dateStr || !isValidIsoCalendarDate(dateStr)) {
      return NextResponse.json(
        { success: false, error: 'Valid date is required (YYYY-MM-DD)' },
        { status: 400 }
      );
    }

    const { error: calcErr, summary: baseSummary } = await computeDailyClosingSummary(supabase, dateStr);
    if (calcErr || !baseSummary) {
      return NextResponse.json(
        { success: false, error: sanitizeApiError(calcErr, 'Failed to load daily closing data') },
        { status: 500 }
      );
    }

    let closingSignoff: {
      status: string;
      signed_at: string;
      signed_by_name: string | null;
      physical_cash: number;
      system_net_cash: number;
      variance: number;
      denominations: Record<string, number>;
    } | null = null;
    try {
      const { data: closingRow } = await supabase
        .from('daily_cash_closings')
        .select('status, signed_at, signed_by_name, physical_cash, system_net_cash, variance, denominations')
        .eq('closing_date', dateStr)
        .maybeSingle();
      if (closingRow) {
        closingSignoff = {
          status: closingRow.status,
          signed_at: closingRow.signed_at,
          signed_by_name: closingRow.signed_by_name,
          physical_cash: Number(closingRow.physical_cash || 0),
          system_net_cash: Number(closingRow.system_net_cash || 0),
          variance: Number(closingRow.variance || 0),
          denominations: (closingRow.denominations || {}) as Record<string, number>,
        };
      }
    } catch {
      // Table may not be migrated yet in older test fixtures
    }

    const summary = {
      ...baseSummary,
      signoff: closingSignoff,
    };

    return NextResponse.json({ success: true, data: summary } as ApiResponse<typeof summary>);
  } catch (error: unknown) {
    return NextResponse.json(
      { success: false, error: sanitizeApiError(error, 'Internal server error') },
      { status: 500 }
    );
  }
}

/**
 * POST /api/finance/daily-closing
 * Persists a daily cash closing sign-off lock to `daily_cash_closings` using the
 * authoritative server-computed `net_cash_in_hand` (never trusting client system totals).
 */
export async function POST(request: Request) {
  try {
    const auth = await requireRole(['super_admin', 'admin', 'accountant']);
    if (auth instanceof NextResponse) return auth;
    const { supabase, user } = auth;

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ success: false, error: 'Invalid JSON request body' }, { status: 400 });
    }

    const input = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
    const date = typeof input.date === 'string' ? input.date.trim() : '';
    const physicalCash = Number(input.physical_cash);

    if (!isValidIsoCalendarDate(date)) {
      return NextResponse.json({ success: false, error: 'Valid YYYY-MM-DD calendar date is required' }, { status: 400 });
    }
    if (date > getBangladeshLocalDateString()) {
      return NextResponse.json(
        { success: false, error: 'Cannot sign off or lock a future business date' },
        { status: 400 }
      );
    }
    if (!Number.isFinite(physicalCash) || physicalCash < 0 || physicalCash > MAX_CURRENCY_AMOUNT) {
      return NextResponse.json(
        { success: false, error: 'Valid physical cash amount within allowed bounds is required' },
        { status: 400 }
      );
    }

    // Sanitize denominations strictly to finite non-negative integer note counts
    const denominations: Record<string, number> = {};
    if (input.denominations && typeof input.denominations === 'object' && !Array.isArray(input.denominations)) {
      for (const [k, v] of Object.entries(input.denominations as Record<string, unknown>)) {
        if (!/^\d{1,5}$/.test(k)) continue;
        const count = Number(v);
        if (Number.isInteger(count) && count >= 0 && count <= 1_000_000) {
          denominations[k] = count;
        }
      }
    }

    // Prevent overwriting an already-locked day without an explicit admin unlock
    const { data: existingClosing, error: existingErr } = await supabase
      .from('daily_cash_closings')
      .select('closing_date, status')
      .eq('closing_date', date)
      .maybeSingle();

    if (existingErr) {
      if (existingErr.code === '42P01' || existingErr.code === 'PGRST205') {
        return NextResponse.json(
          { success: false, error: 'Daily cash closing table is not yet migrated in this environment.' },
          { status: 503 }
        );
      }
      return NextResponse.json(
        { success: false, error: sanitizeApiError(existingErr, 'Failed to verify closing lock status') },
        { status: 500 }
      );
    }

    if (existingClosing?.status === 'locked') {
      return NextResponse.json(
        { success: false, error: 'This day is already signed off and locked. An administrator must unlock it first.' },
        { status: 409 }
      );
    }

    // Compute authoritative server-side system net cash for this date
    const { error: calcErr, summary: ledgerSummary } = await computeDailyClosingSummary(supabase, date);
    if (calcErr || !ledgerSummary) {
      return NextResponse.json(
        { success: false, error: sanitizeApiError(calcErr, 'Failed to compute authoritative daily cash ledger') },
        { status: 500 }
      );
    }

    const authoritativeSystemNetCash = roundCurrency(ledgerSummary.net_cash_in_hand);
    const variance = roundCurrency(physicalCash - authoritativeSystemNetCash);
    const signedAt = new Date().toISOString();
    const { data: profile } = await supabase
      .from('profiles')
      .select('full_name')
      .eq('id', user.id)
      .maybeSingle();
    const actorName = profile?.full_name || user.email || 'Accounts Officer';

    const saveRes = existingClosing
      ? await supabase
          .from('daily_cash_closings')
          .update({
            system_net_cash: authoritativeSystemNetCash,
            physical_cash: roundCurrency(physicalCash),
            variance,
            denominations,
            status: 'locked',
            signed_by: user.id,
            signed_by_name: actorName,
            signed_at: signedAt,
            updated_at: signedAt,
          })
          .eq('closing_date', date)
          .select('closing_date, status, signed_at, signed_by_name, physical_cash, system_net_cash, variance, denominations')
          .single()
      : await supabase
          .from('daily_cash_closings')
          .insert({
            closing_date: date,
            system_net_cash: authoritativeSystemNetCash,
            physical_cash: roundCurrency(physicalCash),
            variance,
            denominations,
            status: 'locked',
            signed_by: user.id,
            signed_by_name: actorName,
            signed_at: signedAt,
            unlocked_by: null,
            unlocked_reason: null,
            unlocked_at: null,
            updated_at: signedAt,
          })
          .select('closing_date, status, signed_at, signed_by_name, physical_cash, system_net_cash, variance, denominations')
          .single();

    const { data: saved, error } = saveRes;

    if (error) {
      const status = error.code === '42P01' || error.code === 'PGRST205' ? 503 : 500;
      return NextResponse.json(
        { success: false, error: sanitizeApiError(error, 'Failed to save daily closing sign-off') },
        { status }
      );
    }

    await writeFinanceAuditLog(
      supabase,
      {
        actor_id: user.id,
        actor_name: actorName,
        action: 'LOCK_DAILY_CLOSING',
        target_table: 'daily_cash_closings',
        target_id: date,
        details: {
          closing_date: date,
          system_net_cash: authoritativeSystemNetCash,
          physical_cash: roundCurrency(physicalCash),
          variance,
        },
      },
      'daily-closing'
    );

    return NextResponse.json({ success: true, data: saved });
  } catch (error: unknown) {
    return NextResponse.json(
      { success: false, error: sanitizeApiError(error, 'Internal server error') },
      { status: 500 }
    );
  }
}

/**
 * PATCH /api/finance/daily-closing
 * Admin-only unlock of a previously locked daily cash closing.
 */
export async function PATCH(request: Request) {
  try {
    const auth = await requireRole(['super_admin', 'admin']);
    if (auth instanceof NextResponse) return auth;
    const { supabase, user } = auth;

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ success: false, error: 'Invalid JSON request body' }, { status: 400 });
    }

    const input = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
    const date = typeof input.date === 'string' ? input.date.trim() : '';
    const reason = typeof input.reason === 'string' && input.reason.trim()
      ? input.reason.trim().slice(0, 300)
      : 'Unlocked by administrator';

    if (!isValidIsoCalendarDate(date)) {
      return NextResponse.json({ success: false, error: 'Valid YYYY-MM-DD calendar date is required' }, { status: 400 });
    }

    const nowIso = new Date().toISOString();
    const { data: updated, error } = await supabase
      .from('daily_cash_closings')
      .update({
        status: 'unlocked',
        unlocked_by: user.id,
        unlocked_reason: reason,
        unlocked_at: nowIso,
        updated_at: nowIso,
      })
      .eq('closing_date', date)
      .select('closing_date, status, unlocked_at')
      .maybeSingle();

    if (error) {
      const status = error.code === '42P01' || error.code === 'PGRST205' ? 503 : 500;
      return NextResponse.json(
        { success: false, error: sanitizeApiError(error, 'Failed to unlock daily closing') },
        { status }
      );
    }

    if (!updated) {
      return NextResponse.json(
        { success: false, error: 'No signed-off daily closing record found for this date.' },
        { status: 404 }
      );
    }

    await writeFinanceAuditLog(
      supabase,
      {
        actor_id: user.id,
        actor_name: user.email || 'Admin',
        action: 'UNLOCK_DAILY_CLOSING',
        target_table: 'daily_cash_closings',
        target_id: date,
        details: { closing_date: date, reason },
      },
      'daily-closing'
    );

    return NextResponse.json({ success: true, data: updated });
  } catch (error: unknown) {
    return NextResponse.json(
      { success: false, error: sanitizeApiError(error, 'Internal server error') },
      { status: 500 }
    );
  }
}
