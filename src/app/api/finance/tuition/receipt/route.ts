import { NextResponse } from 'next/server';
import { INSTITUTION_DEFAULTS } from '@/config/terminology';
import { requireRole, sanitizeApiError } from '@/lib/api-auth';
import { tryCreateAdminClient } from '@/lib/supabase/admin';
import { isMissingRpcError } from '@/lib/finance-utils';
import { getMonthName } from '@/lib/finance-utils';
import { formatZodError, tuitionReceiptSchema } from '@/lib/schemas/api';
import { sanitizeInstitutionalPhone } from '@/lib/utils';
import { ApiResponse, TuitionReceiptData } from '@/types/finance';

interface StudentRelation {
  id?: string;
  name?: string;
  roll?: string | null;
  student_id?: string | null;
  classes?: { name?: string } | null;
  sections?: { name?: string } | null;
}

export async function POST(request: Request) {
  try {
    const auth = await requireRole(['super_admin', 'admin', 'accountant']);
    if (auth instanceof NextResponse) return auth;
    const { supabase } = auth;

    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      return NextResponse.json({ success: false, error: 'Invalid JSON request body' }, { status: 400 });
    }

    const parsed = tuitionReceiptSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json({ success: false, error: formatZodError(parsed.error) }, { status: 400 });
    }

    const paymentId = parsed.data.payment_id;

    // 1. Fetch tuition payment
    const { data: payment, error } = await supabase
      .from('tuition_payments')
      .select(`
        *,
        students(id, name, roll, student_id, classes(name), sections(name))
      `)
      .eq('id', paymentId)
      .maybeSingle();

    if (error) {
      return NextResponse.json(
        { success: false, error: sanitizeApiError(error, 'Failed to load tuition payment receipt') },
        { status: 500 }
      );
    }
    if (!payment) {
      return NextResponse.json({ success: false, error: 'Payment not found' }, { status: 404 });
    }

    // 3. Fetch school info from DB (with safe fallback)
    const { data: schoolData } = await supabase
      .from('school_info')
      .select('name, address, phone, email, established_year, logo_url, website, principal_name')
      .limit(1)
      .maybeSingle();

    const schoolInfo = {
      ...(schoolData ?? {}),
      name: schoolData?.name || INSTITUTION_DEFAULTS.name,
      address: schoolData?.address || INSTITUTION_DEFAULTS.address,
      phone: sanitizeInstitutionalPhone(schoolData?.phone) || INSTITUTION_DEFAULTS.phone,
    };

    // 4. Format Receipt Data
    const rawPayment = payment as unknown as Record<string, unknown>;
    const studentRel = (payment.students as unknown as StudentRelation | null) ?? null;

    const rawStatus = typeof rawPayment.status === 'string' ? rawPayment.status : 'completed';
    const receiptStatus: TuitionReceiptData['status'] =
      rawStatus === 'void' || rawStatus === 'refunded' || rawStatus === 'completed'
        ? rawStatus
        : 'completed';

    const receiptData: TuitionReceiptData = {
      school: schoolInfo,
      receipt_number: payment.receipt_number,
      student: {
        name: (rawPayment.student_name as string) || studentRel?.name || 'Unknown',
        class_name: payment.class_name || studentRel?.classes?.name || 'N/A',
        section: payment.section || studentRel?.sections?.name || '',
        roll: (rawPayment.roll as string) || studentRel?.roll || studentRel?.student_id || 'N/A',
        student_id: studentRel?.student_id || undefined,
      },
      fee_type: payment.fee_type,
      fee_details:
        (payment.fee_details as { type: string; amount: number; month?: number; year?: number }[]) ||
        undefined,
      month_name: payment.month ? getMonthName(payment.month) : undefined,
      year: payment.year,
      amount_due: payment.amount_due ?? 0,
      discount: payment.discount ?? 0,
      fine: payment.fine ?? 0,
      amount_paid: payment.amount_paid ?? 0,
      payment_method: payment.payment_method || 'cash',
      payment_date: payment.payment_date || '',
      collected_by: 'Authorized Accounts Officer',
      note: payment.note ?? undefined,
      status: receiptStatus,
      is_computer_generated: true,
    };

    // 5. Mark as printed if not already (via SECURITY DEFINER RPC or service_role fallback under SELECT-only RLS)
    if (!payment.is_printed) {
      const { error: rpcPrintErr } = await (supabase as unknown as {
        rpc: (fn: string, args: Record<string, unknown>) => Promise<{ error: { code?: string; message?: string } | null }>;
      }).rpc('mark_finance_document_printed', {
        p_table: 'tuition_payments',
        p_id: paymentId,
      });

      if (rpcPrintErr && isMissingRpcError(rpcPrintErr)) {
        const writeDb = tryCreateAdminClient(supabase);
        const { error: printErr } = await writeDb
          .from('tuition_payments')
          .update({ is_printed: true })
          .eq('id', paymentId);
        if (printErr) {
          console.error('Failed to mark tuition receipt as printed:', printErr.message);
        }
      } else if (rpcPrintErr) {
        console.error('Failed to mark tuition receipt as printed:', rpcPrintErr.message);
      }
    }

    return NextResponse.json({ success: true, data: receiptData } as ApiResponse<TuitionReceiptData>);
  } catch (error: unknown) {
    return NextResponse.json(
      { success: false, error: sanitizeApiError(error, 'Internal server error') },
      { status: 500 }
    );
  }
}
