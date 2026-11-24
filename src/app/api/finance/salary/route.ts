import { NextResponse } from 'next/server';
import type { PostgrestError } from '@supabase/supabase-js';
import { requireRole, sanitizeApiError } from '@/lib/api-auth';
import { fetchAllPages } from '@/lib/supabase/fetch-all';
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

    const { data, error } = await fetchAllPages<SalaryPayment>((from, to) => {
      let query = supabase.from('salary_payments').select(`
        *,
        teachers!salary_payments_staff_id_fkey(name, designation)
      `);

      if (staffId) query = query.eq('staff_id', staffId);
      if (month) query = query.eq('month', parseInt(month, 10));
      if (year) query = query.eq('year', parseInt(year, 10));

      return query.order('payment_date', { ascending: false }).range(from, to) as unknown as PromiseLike<{
        data: SalaryPayment[] | null;
        error: PostgrestError | null;
      }>;
    });
    if (error) throw error;

    return NextResponse.json({ success: true, data: data || [] } as ApiResponse<SalaryPayment[]>);
  } catch (error: unknown) {
    return NextResponse.json(
      { success: false, error: sanitizeApiError(error, 'Internal server error') },
      { status: 500 }
    );
  }
}
