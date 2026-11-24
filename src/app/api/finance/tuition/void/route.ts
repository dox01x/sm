import { NextResponse } from 'next/server';
import { requireRole, sanitizeApiError } from '@/lib/api-auth';
import { isMissingRpcError, withFinanceLock } from '@/lib/finance-utils';
import { formatZodError, tuitionVoidSchema } from '@/lib/schemas/api';
import { ApiResponse } from '@/types/finance';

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

    const parsed = tuitionVoidSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: formatZodError(parsed.error) },
        { status: 400 }
      );
    }

    const { payment_id, reason } = parsed.data;
    const cleanReason = reason.trim();
    const actorId =
      user?.id && user.id !== '00000000-0000-0000-0000-000000000000' ? user.id : null;

    return await withFinanceLock(`tuition_void:${payment_id}`, async () => {
      // Preferred path: atomic Postgres RPC with row-level FOR UPDATE lock
      const { data: rpcData, error: rpcError } = await supabase.rpc(
        'void_tuition_payment_atomic',
        {
          p_payment_id: payment_id,
          p_reason: cleanReason,
          p_actor_id: actorId,
          p_actor_name: user?.email || 'Staff',
        }
      );

      if (!rpcError && rpcData) {
        return NextResponse.json({
          success: true,
          data: rpcData,
          message: 'Payment successfully voided and removed from financial income records.',
        } as unknown as ApiResponse<typeof rpcData>);
      }

      if (rpcError && !isMissingRpcError(rpcError)) {
        const status =
          rpcError.code === 'P0002' ? 404 : rpcError.code === '22023' ? 400 : 500;
        return NextResponse.json(
          { success: false, error: sanitizeApiError(rpcError, 'Failed to void tuition payment') },
          { status }
        );
      }

      // 1. Fetch payment to verify it exists
      const { data: payment, error: fetchError } = await supabase
        .from('tuition_payments')
        .select('*')
        .eq('id', payment_id)
        .maybeSingle();

      if (fetchError || !payment) {
        return NextResponse.json(
          { success: false, error: 'Payment record not found' },
          { status: 404 }
        );
      }

      const rawPayment = payment as Record<string, unknown>;
      if (rawPayment.status === 'void' || rawPayment.status === 'refunded') {
        return NextResponse.json(
          { success: false, error: 'This payment has already been voided or refunded' },
          { status: 400 }
        );
      }

      // 2. Mark payment as void
      const updatePayload: Record<string, unknown> = {
        status: 'void',
        void_reason: cleanReason,
        voided_at: new Date().toISOString(),
      };

      if (actorId) {
        updatePayload.voided_by = actorId;
      }

      const res = await supabase
        .from('tuition_payments')
        .update(updatePayload as never)
        .eq('id', payment_id)
        .select()
        .single();

      const updatedPayment =
        res.data || { ...rawPayment, status: 'void', void_reason: cleanReason };

      // 3. Synchronize with payment_orders if exists
      try {
        await supabase
          .from('payment_orders')
          .update({
            status: 'REFUNDED',
            failure_reason: `Voided by accountant: ${cleanReason}`,
            updated_at: new Date().toISOString(),
          })
          .eq('tuition_payment_id', payment_id);
      } catch (err: unknown) {
        console.warn('[tuition/void] payment_orders sync warning:', err);
      }

      // 4. Remove associated income entries strictly by reference_id (never unescaped ILIKE)
      try {
        await supabase.from('income_entries').delete().eq('reference_id', payment_id);
      } catch (err: unknown) {
        console.warn('[tuition/void] income_entries delete warning:', err);
      }

      // 5. Record Audit Log
      try {
        await supabase.from('finance_audit_logs').insert({
          actor_id: actorId,
          actor_name: user?.email || 'Staff',
          action: 'VOID_TUITION_PAYMENT',
          target_table: 'tuition_payments',
          target_id: payment_id,
          details: {
            receipt_number: rawPayment.receipt_number,
            student_id: rawPayment.student_id,
            amount_paid: rawPayment.amount_paid,
            void_reason: cleanReason,
          } as never,
        });
      } catch (err: unknown) {
        console.warn('[tuition/void] audit log warning:', err);
      }

      return NextResponse.json({
        success: true,
        data: updatedPayment,
        message: 'Payment successfully voided and removed from financial income records.',
      } as unknown as ApiResponse<typeof updatedPayment>);
    });
  } catch (error: unknown) {
    return NextResponse.json(
      { success: false, error: sanitizeApiError(error, 'Internal server error') },
      { status: 500 }
    );
  }
}
