import { NextResponse } from 'next/server';
import type { PostgrestError } from '@supabase/supabase-js';
import { ApiResponse, TuitionPayment } from '@/types/finance';
import { requireRole, sanitizeApiError } from '@/lib/api-auth';
import { fetchAllPages } from '@/lib/supabase/fetch-all';
import { isPaymentVoid } from '@/lib/finance-utils';
import { isUuid } from '@/lib/validation';

interface TuitionPaymentQueryRow {
  status?: string | null;
  note?: string | null;
  void_reason?: string | null;
  [key: string]: unknown;
}

export async function GET(request: Request) {
  try {
    const auth = await requireRole(["super_admin", "admin", "accountant"]);
    if (auth instanceof NextResponse) return auth;
    const { supabase } = auth;

    const { searchParams } = new URL(request.url);
    const studentId = searchParams.get('student_id');
    const className = searchParams.get('class_name');
    const month = searchParams.get('month');
    const year = searchParams.get('year');
    const status = searchParams.get('status');

    if (studentId && !isUuid(studentId)) {
      return NextResponse.json({ success: false, error: 'Invalid student_id filter' }, { status: 400 });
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

    const { data: rawData, error } = await fetchAllPages<TuitionPaymentQueryRow>((from, to) => {
      let query = supabase
        .from('tuition_payments')
        .select(`
          *,
          students(
            id, name, roll, phone
          )
        `)
        .order('payment_date', { ascending: false })
        .order('id', { ascending: true })
        .range(from, to);

      if (studentId) query = query.eq('student_id', studentId);
      if (className) query = query.eq('class_name', className);
      if (parsedMonth !== null) query = query.eq('month', parsedMonth);
      if (parsedYear !== null) query = query.eq('year', parsedYear);

      return query as unknown as PromiseLike<{
        data: TuitionPaymentQueryRow[] | null;
        error: PostgrestError | null;
      }>;
    });
    if (error) throw error;

    let data = rawData || [];
    if (status === 'void') {
      data = data.filter(p => isPaymentVoid(p));
    } else if (status === 'completed') {
      data = data.filter(p => !isPaymentVoid(p));
    } else if (!status) {
      // By default, exclude voided records
      data = data.filter(p => !isPaymentVoid(p));
    }

    return NextResponse.json({ success: true, data } as unknown as ApiResponse<TuitionPayment[]>);
  } catch (error: unknown) {
    return NextResponse.json(
      { success: false, error: sanitizeApiError(error, "Internal server error") },
      { status: 500 }
    );
  }
}
