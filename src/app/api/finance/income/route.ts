import { NextResponse } from 'next/server';
import type { PostgrestError } from '@supabase/supabase-js';
import { ApiResponse, IncomeEntry } from '@/types/finance';
import { requireRole, sanitizeApiError } from '@/lib/api-auth';
import { writeFinanceAuditLog } from '@/lib/finance-audit';
import { roundCurrency } from '@/lib/finance-utils';
import { fetchAllPages } from '@/lib/supabase/fetch-all';
import { formatZodError, incomeCreateSchema } from '@/lib/schemas/api';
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

    const { data: rawData, error } = await fetchAllPages<IncomeEntry>((rangeFrom, rangeTo) => {
      let query = supabase
        .from('income_entries')
        .select('id, category, amount, description, received_from, payment_method, received_by, income_date, academic_year, month, year, reference_type, reference_id, created_at');

      if (category) query = query.eq('category', category);
      if (parsedMonth !== null) query = query.eq('month', parsedMonth);
      if (parsedYear !== null) query = query.eq('year', parsedYear);
      if (from) query = query.gte('income_date', from);
      if (to) query = query.lte('income_date', to);
      if (type === 'manual') {
        query = query.or('reference_type.is.null,reference_type.eq.,reference_type.eq.manual');
      }

      return query
        .order('income_date', { ascending: false })
        .order('created_at', { ascending: false })
        .range(rangeFrom, rangeTo) as unknown as PromiseLike<{
        data: IncomeEntry[] | null;
        error: PostgrestError | null;
      }>;
    });
    if (error) throw error;

    const data = rawData || [];

    return NextResponse.json({ success: true, data } as ApiResponse<IncomeEntry[]>);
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

    const parsed = incomeCreateSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: formatZodError(parsed.error) },
        { status: 400 }
      );
    }

    const { category, amount, description, received_from, payment_method, income_date } =
      parsed.data;

    const parsedAmount = roundCurrency(amount);
    const [yearStr, monthStr] = income_date.split('-');
    const year = parseInt(yearStr, 10);
    const month = parseInt(monthStr, 10);

    const insertPayload = {
      category,
      amount: parsedAmount,
      description: description.trim(),
      received_from: received_from || null,
      payment_method,
      received_by: user.id || null,
      income_date,
      academic_year: year.toString(),
      month,
      year,
    };

    let data: IncomeEntry | null = null;
    const res1 = await supabase
      .from('income_entries')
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
        .from('income_entries')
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
      if (res2.error || !res2.data) throw res2.error || new Error('Failed to create income entry');
      data = res2.data as unknown as IncomeEntry;
    } else {
      data = res1.data as unknown as IncomeEntry;
    }

    // Audit log (written via admin client so RLS never drops server-verified audit events)
    await writeFinanceAuditLog(
      supabase,
      {
        actor_id: user?.id ?? null,
        actor_name: user?.email || 'Staff',
        action: 'CREATE_MANUAL_INCOME',
        target_table: 'income_entries',
        target_id: data.id,
        details: { category, amount: parsedAmount, description, received_from },
      },
      'finance/income'
    );

    return NextResponse.json({ success: true, data } as ApiResponse<IncomeEntry>);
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
      .from('income_entries')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (fetchErr) throw fetchErr;
    if (!existing) {
      return NextResponse.json({ success: false, error: 'Income entry not found' }, { status: 404 });
    }

    const raw = existing as Record<string, unknown>;
    if (raw.reference_type === 'tuition_payment') {
      return NextResponse.json(
        {
          success: false,
          error:
            'This income entry is linked to a tuition payment receipt. Please void the tuition payment instead.',
        },
        { status: 400 }
      );
    }
    if (raw.reference_type === 'salary_reversal' || raw.reference_type === 'staff_salary_reversal') {
      return NextResponse.json(
        {
          success: false,
          error:
            'This income entry is an automated salary reversal linked to a voided payroll voucher and cannot be deleted.',
        },
        { status: 400 }
      );
    }

    const { data: deletedRow, error: delErr } = await supabase
      .from('income_entries')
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
        { success: false, error: 'Income entry could not be deleted or was not found' },
        { status: 404 }
      );
    }

    // Audit Log
    await writeFinanceAuditLog(
      supabase,
      {
        actor_id: user?.id ?? null,
        actor_name: user?.email || 'Staff',
        action: 'DELETE_MANUAL_INCOME',
        target_table: 'income_entries',
        target_id: id,
        details: { category: raw.category, amount: raw.amount, description: raw.description },
      },
      'finance/income'
    );

    return NextResponse.json({ success: true, message: 'Income entry deleted successfully' });
  } catch (error: unknown) {
    return NextResponse.json(
      { success: false, error: sanitizeApiError(error, 'Internal server error') },
      { status: 500 }
    );
  }
}
