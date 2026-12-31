import { NextResponse } from 'next/server';
import type { PostgrestError } from '@supabase/supabase-js';
import { ApiResponse, ExpenseEntry } from '@/types/finance';
import { requireRole, sanitizeApiError } from '@/lib/api-auth';
import { writeFinanceAuditLog } from '@/lib/finance-audit';
import { roundCurrency } from '@/lib/finance-utils';
import { fetchAllPages } from '@/lib/supabase/fetch-all';
import { expenseCreateSchema, formatZodError } from '@/lib/schemas/api';
import { isUuid } from '@/lib/validation';

export async function GET(request: Request) {
  try {
    const auth = await requireRole(['super_admin', 'admin', 'accountant']);
    if (auth instanceof NextResponse) return auth;
    const { supabase } = auth;

    const { searchParams } = new URL(request.url);
    const category = searchParams.get('category');
    const month = searchParams.get('month');
    const year = searchParams.get('year');
    const from = searchParams.get('from');
    const to = searchParams.get('to');
    const type = searchParams.get('type');

    let parsedMonth: number | null = null;
    if (month !== null && month.trim() !== '') {
      parsedMonth = Number(month);
      if (!Number.isInteger(parsedMonth) || parsedMonth < 1 || parsedMonth > 12) {
        return NextResponse.json({ success: false, error: 'Invalid month filter' }, { status: 400 });
      }
    }
    let parsedYear: number | null = null;
    if (year !== null && year.trim() !== '') {
      parsedYear = Number(year);
      if (!Number.isInteger(parsedYear) || parsedYear < 2000 || parsedYear > 2100) {
        return NextResponse.json({ success: false, error: 'Invalid year filter' }, { status: 400 });
      }
    }

    const isoDateRe = /^\d{4}-\d{2}-\d{2}$/;
    if (from && !isoDateRe.test(from)) {
      return NextResponse.json({ success: false, error: 'Invalid from date filter (expected YYYY-MM-DD)' }, { status: 400 });
    }
    if (to && !isoDateRe.test(to)) {
      return NextResponse.json({ success: false, error: 'Invalid to date filter (expected YYYY-MM-DD)' }, { status: 400 });
    }

    const { data: rawData, error } = await fetchAllPages<ExpenseEntry>((rangeFrom, rangeTo) => {
      let query = supabase
        .from('expense_entries')
        .select('id, category, amount, description, vendor, payment_method, paid_by, expense_date, receipt_url, month, year, reference_type, reference_id, created_at');

      if (category) query = query.eq('category', category);
      if (parsedMonth !== null) query = query.eq('month', parsedMonth);
      if (parsedYear !== null) query = query.eq('year', parsedYear);
      if (from) query = query.gte('expense_date', from);
      if (to) query = query.lte('expense_date', to);
      if (type === 'manual') {
        query = query.or('reference_type.is.null,reference_type.eq.,reference_type.eq.manual');
      }

      return query
        .order('expense_date', { ascending: false })
        .order('created_at', { ascending: false })
        .range(rangeFrom, rangeTo) as unknown as PromiseLike<{
        data: ExpenseEntry[] | null;
        error: PostgrestError | null;
      }>;
    });
    if (error) throw error;

    const data = rawData || [];

    return NextResponse.json({ success: true, data } as ApiResponse<ExpenseEntry[]>);
  } catch (error: unknown) {
    return NextResponse.json(
      { success: false, error: sanitizeApiError(error, 'Internal server error') },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const auth = await requireRole(['super_admin', 'admin', 'accountant']);
    if (auth instanceof NextResponse) return auth;
    const { user, supabase } = auth;

    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      return NextResponse.json(
        { success: false, error: 'Invalid JSON request body' },
        { status: 400 }
      );
    }

    const parsed = expenseCreateSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: formatZodError(parsed.error) },
        { status: 400 }
      );
    }

    const {
      category,
      amount,
      description,
      vendor,
      payment_method,
      expense_date,
      receipt_url,
    } = parsed.data;

    const parsedAmount = roundCurrency(amount);
    const [yearStr, monthStr] = expense_date.split('-');
    const year = parseInt(yearStr, 10);
    const month = parseInt(monthStr, 10);

    const insertPayload = {
      category,
      amount: parsedAmount,
      description: description.trim(),
      vendor: vendor || null,
      payment_method,
      paid_by: user.id || null,
      expense_date,
      receipt_url: receipt_url || null,
      month,
      year,
    };

    let data: ExpenseEntry | null = null;
    const res1 = await supabase
      .from('expense_entries')
      .insert({ ...insertPayload, reference_type: 'manual' })
      .select('*')
      .single();

    if (res1.error || !res1.data) {
      if (res1.error?.code === '22023') {
        return NextResponse.json(
          {
            success: false,
            error: 'Daily cash register for this date is locked. Unlock it before adding entries.',
          },
          { status: 409 }
        );
      }
      const res2 = await supabase
        .from('expense_entries')
        .insert(insertPayload)
        .select('*')
        .single();
      if (res2.error?.code === '22023') {
        return NextResponse.json(
          {
            success: false,
            error: 'Daily cash register for this date is locked. Unlock it before adding entries.',
          },
          { status: 409 }
        );
      }
      if (res2.error || !res2.data) throw res2.error || new Error('Failed to create expense entry');
      data = res2.data as unknown as ExpenseEntry;
    } else {
      data = res1.data as unknown as ExpenseEntry;
    }

    // Audit log
    await writeFinanceAuditLog(
      supabase,
      {
        actor_id: user?.id ?? null,
        actor_name: user?.email || 'Staff',
        action: 'CREATE_MANUAL_EXPENSE',
        target_table: 'expense_entries',
        target_id: data.id,
        details: { category, amount: parsedAmount, description, vendor },
      },
      'finance/expense'
    );

    return NextResponse.json({ success: true, data } as ApiResponse<ExpenseEntry>);
  } catch (error: unknown) {
    return NextResponse.json(
      { success: false, error: sanitizeApiError(error, 'Internal server error') },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  try {
    const auth = await requireRole(['super_admin', 'admin']);
    if (auth instanceof NextResponse) return auth;
    const { user, supabase } = auth;

    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');

    if (!id || !isUuid(id)) {
      return NextResponse.json({ success: false, error: 'Valid id is required' }, { status: 400 });
    }

    const { data: existing, error: fetchErr } = await supabase
      .from('expense_entries')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (fetchErr) throw fetchErr;
    if (!existing) {
      return NextResponse.json({ success: false, error: 'Expense entry not found' }, { status: 404 });
    }

    const raw = existing as Record<string, unknown>;
    if (raw.reference_type === 'salary_payment' || raw.reference_type === 'staff_salary_payment') {
      return NextResponse.json(
        {
          success: false,
          error:
            'This expense entry is linked to a staff/teacher salary payment. Please manage through the salary payroll section.',
        },
        { status: 400 }
      );
    }
    if (raw.reference_type === 'tuition_payment') {
      return NextResponse.json(
        {
          success: false,
          error:
            'This expense entry is linked to a tuition payment refund and cannot be deleted directly.',
        },
        { status: 400 }
      );
    }

    const { data: deletedRow, error: delErr } = await supabase
      .from('expense_entries')
      .delete()
      .eq('id', id)
      .select('id')
      .maybeSingle();
    if (delErr) {
      if (delErr.code === '22023') {
        return NextResponse.json(
          {
            success: false,
            error: 'Daily cash register for this date is locked. Unlock it before deleting entries.',
          },
          { status: 409 }
        );
      }
      throw delErr;
    }
    if (!deletedRow) {
      return NextResponse.json(
        { success: false, error: 'Expense entry could not be deleted or was not found' },
        { status: 404 }
      );
    }

    // Audit Log
    await writeFinanceAuditLog(
      supabase,
      {
        actor_id: user?.id ?? null,
        actor_name: user?.email || 'Staff',
        action: 'DELETE_MANUAL_EXPENSE',
        target_table: 'expense_entries',
        target_id: id,
        details: { category: raw.category, amount: raw.amount, description: raw.description },
      },
      'finance/expense'
    );

    return NextResponse.json({ success: true, message: 'Expense entry deleted successfully' });
  } catch (error: unknown) {
    return NextResponse.json(
      { success: false, error: sanitizeApiError(error, 'Internal server error') },
      { status: 500 }
    );
  }
}
