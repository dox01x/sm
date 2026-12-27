import { NextResponse } from 'next/server';
import type { PostgrestError } from '@supabase/supabase-js';
import { requireRole, sanitizeApiError } from '@/lib/api-auth';
import { fetchAllPages } from '@/lib/supabase/fetch-all';
import { isPaymentVoid } from '@/lib/finance-utils';
import { isUuid } from '@/lib/validation';
import { ApiResponse, SalaryPayment } from '@/types/finance';

export async function GET(request: Request) {
  try {
    const auth = await requireRole(['super_admin', 'admin', 'accountant']);
    if (auth instanceof NextResponse) return auth;
    const { supabase } = auth;

    const { searchParams } = new URL(request.url);
    const staffId = searchParams.get('staff_id');
    const month = searchParams.get('month');
    const year = searchParams.get('year');
    const includeCancelled = searchParams.get('include_cancelled') === 'true';

    if (staffId && !isUuid(staffId)) {
      return NextResponse.json({ success: false, error: 'Invalid staff_id filter' }, { status: 400 });
    }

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

    const { data, error } = await fetchAllPages<SalaryPayment>((from, to) => {
      let query = supabase.from('salary_payments').select(`
        *,
        teachers!salary_payments_staff_id_fkey(name, designation)
      `);

      if (staffId) query = query.eq('staff_id', staffId);
      if (parsedMonth !== null) query = query.eq('month', parsedMonth);
      if (parsedYear !== null) query = query.eq('year', parsedYear);

      return query.order('payment_date', { ascending: false }).range(from, to) as unknown as PromiseLike<{
        data: SalaryPayment[] | null;
        error: PostgrestError | null;
      }>;
    });
    if (error) throw error;

    const rows = includeCancelled
      ? data || []
      : (data || []).filter((row) => !isPaymentVoid(row));

    return NextResponse.json({ success: true, data: rows } as ApiResponse<SalaryPayment[]>);
  } catch (error: unknown) {
    return NextResponse.json(
      { success: false, error: sanitizeApiError(error, 'Internal server error') },
      { status: 500 }
    );
  }
}
