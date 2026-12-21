import { randomUUID } from "crypto";
import { NextResponse } from "next/server";
import { requireRole, sanitizeApiError, type AuthContext } from "@/lib/api-auth";
import { tryCreateAdminClient } from "@/lib/supabase/admin";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { PaymentGatewayManager } from "@/lib/payment/gateway-manager";
import { SSLCommerzGateway } from "@/lib/payment/gateways/sslcommerz";
import { assertValidTransition } from "@/lib/payment/state-machine";
import {
  acquireIdempotencyLock,
  completeIdempotencyLock,
  releaseIdempotencyLock,
} from "@/lib/payment/idempotency";
import {
  roundCurrency,
  isMissingRpcError,
  isPaymentVoid,
  getBangladeshLocalDateString,
  withFinanceLock,
} from "@/lib/finance-utils";
import type { PaymentOrder, PaymentRefundResult, PaymentStatus } from "@/lib/payment/types";
import { writeFinanceAuditLog } from "@/lib/finance-audit";
import { formatZodError, paymentRefundSchema } from "@/lib/schemas/api";

interface TuitionPaymentRow {
  id: string;
  receipt_number: string;
  amount_paid: number | null;
  payment_method: string | null;
  status?: string | null;
  note?: string | null;
  void_reason?: string | null;
}

interface PreviousRefundRow {
  amount: number | string | null;
}

export async function POST(request: Request) {
  let idempotencyKey: string | null = null;
  let idempLockToken: string | undefined;
  let idempLockAcquired = false;
  let gatewayRefundSucceeded = false;
  let authContext: (AuthContext & { role: string }) | null = null;
  let serviceDb: SupabaseClient<Database> | null = null;

  try {
    const auth = await requireRole(["super_admin", "admin", "accountant"]);
    if (auth instanceof NextResponse) return auth;
    authContext = auth;
    const { user, supabase } = auth;
    const adminDb = tryCreateAdminClient(supabase);
    serviceDb = adminDb;

    idempotencyKey = request.headers.get("Idempotency-Key")?.trim() || null;

    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      return NextResponse.json(
        { success: false, error: "Invalid JSON request body" },
        { status: 400 }
      );
    }

    const parsed = paymentRefundSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: formatZodError(parsed.error) },
        { status: 400 }
      );
    }

    const { payment_order_id, tuition_payment_id, amount, reason } = parsed.data;
    const parsedAmount = roundCurrency(amount);

    // Resolve canonical lock key across both tuition_payment_id and payment_order_id
    // so concurrent requests targeting the same payment via different IDs share one lock.
    let canonicalLockTarget = tuition_payment_id || payment_order_id || "global";
    if (!tuition_payment_id && payment_order_id) {
      const { data: preOrder } = await supabase
        .from("payment_orders")
        .select("id, tuition_payment_id")
        .eq("id", payment_order_id)
        .maybeSingle();
      if (preOrder?.tuition_payment_id) {
        canonicalLockTarget = preOrder.tuition_payment_id;
      }
    }
    const lockKey = `payment_refund:${canonicalLockTarget}`;

    return await withFinanceLock(lockKey, async () => {
      // 1. Idempotency Check & Lock (service_role client required under RLS lockdown)
      if (idempotencyKey) {
        const lock = await acquireIdempotencyLock(
          adminDb,
          idempotencyKey,
          "payment_refund",
          parsed.data,
          user.id
        );
        idempLockToken = lock.lockToken;
        if (lock.isDuplicate) {
          if (lock.inProgress) {
            return NextResponse.json(
              { success: false, error: lock.error || "Refund request already processing" },
              { status: 409 }
            );
          }
          if (lock.cachedResponse) {
            return NextResponse.json(lock.cachedResponse.body, {
              status: lock.cachedResponse.status,
            });
          }
          return NextResponse.json(
            { success: false, error: lock.error || "Idempotency conflict" },
            { status: lock.error?.toLowerCase().includes("unable to verify") ? 503 : 409 }
          );
        }
        idempLockAcquired = true;
      }

      // 2. Fetch Payment Record
      let tuitionPayment: TuitionPaymentRow | null = null;
      let paymentOrder: PaymentOrder | null = null;

      if (tuition_payment_id) {
        const { data: tp, error: tpErr } = await supabase
          .from("tuition_payments")
          .select("*")
          .eq("id", tuition_payment_id)
          .maybeSingle();
        if (tpErr) throw tpErr;
        tuitionPayment = (tp as unknown as TuitionPaymentRow) ?? null;
      }

      if (payment_order_id) {
        const { data: po, error: poErr } = await supabase
          .from("payment_orders")
          .select("*")
          .eq("id", payment_order_id)
          .maybeSingle();
        if (poErr) throw poErr;
        paymentOrder = (po as unknown as PaymentOrder) ?? null;
      } else if (tuitionPayment?.id) {
        const { data: po } = await supabase
          .from("payment_orders")
          .select("*")
          .eq("tuition_payment_id", tuitionPayment.id)
          .maybeSingle();
        paymentOrder = (po as unknown as PaymentOrder) ?? null;
      }

      // If order links to a tuition_payment_id and caller only sent payment_order_id, load tuitionPayment too
      if (!tuitionPayment && paymentOrder?.tuition_payment_id) {
        const { data: tp } = await supabase
          .from("tuition_payments")
          .select("*")
          .eq("id", paymentOrder.tuition_payment_id)
          .maybeSingle();
        tuitionPayment = (tp as unknown as TuitionPaymentRow) ?? null;
      }

      if (!tuitionPayment && !paymentOrder) {
        if (idempotencyKey) await releaseIdempotencyLock(adminDb, idempotencyKey, idempLockToken);
        return NextResponse.json(
          { success: false, error: "Target payment record not found" },
          { status: 404 }
        );
      }

      if (tuitionPayment && isPaymentVoid(tuitionPayment)) {
        if (idempotencyKey) await releaseIdempotencyLock(adminDb, idempotencyKey, idempLockToken);
        return NextResponse.json(
          { success: false, error: "This payment has already been refunded or voided" },
          { status: 409 }
        );
      }

      // 3. Fetch Previous Refunds (COMPLETED and in-flight PENDING tracked separately)
      const { data: rawPreviousRefunds } = await supabase
        .from("payment_refunds")
        .select("amount, status")
        .or(
          `tuition_payment_id.eq.${tuitionPayment?.id || "00000000-0000-0000-0000-000000000000"},payment_order_id.eq.${paymentOrder?.id || "00000000-0000-0000-0000-000000000000"}`
        )
        .in("status", ["COMPLETED", "PENDING"]);

      const previousRefunds = (rawPreviousRefunds || []) as unknown as Array<PreviousRefundRow & { status?: string }>;
      const completedPreviouslyRefunded = previousRefunds
        .filter((r) => r.status === "COMPLETED")
        .reduce((sum, r) => roundCurrency(sum + Number(r.amount || 0)), 0);
      const pendingPreviouslyRefunded = previousRefunds
        .filter((r) => r.status === "PENDING")
        .reduce((sum, r) => roundCurrency(sum + Number(r.amount || 0)), 0);
      const totalPreviouslyRefunded = roundCurrency(
        completedPreviouslyRefunded + pendingPreviouslyRefunded
      );

      // Compute original paid amount (only COMPLETED partial refunds previously decremented tuitionPayment.amount_paid)
      const currentPaidField = roundCurrency(
        tuitionPayment?.amount_paid ?? paymentOrder?.amount_paid ?? 0
      );
      const hasPriorPartialDecrement =
        Boolean(tuitionPayment?.note && tuitionPayment.note.includes("[Partial Refund")) &&
        completedPreviouslyRefunded > 0;
      const originalPaidAmount = hasPriorPartialDecrement
        ? roundCurrency(currentPaidField + completedPreviouslyRefunded)
        : currentPaidField;

      if (originalPaidAmount <= 0) {
        if (idempotencyKey) await releaseIdempotencyLock(adminDb, idempotencyKey, idempLockToken);
        return NextResponse.json(
          { success: false, error: "Target payment record not found or has 0 paid amount" },
          { status: 404 }
        );
      }

      const remainingRefundable = roundCurrency(originalPaidAmount - totalPreviouslyRefunded);

      if (parsedAmount > remainingRefundable) {
        if (idempotencyKey) await releaseIdempotencyLock(adminDb, idempotencyKey, idempLockToken);
        return NextResponse.json(
          {
            success: false,
            error: `Requested refund (BDT ${parsedAmount}) exceeds remaining refundable balance (BDT ${remainingRefundable}). Previously refunded: BDT ${totalPreviouslyRefunded}.`,
          },
          { status: 400 }
        );
      }

      // 4. Validate state transitions BEFORE any side effects (gateway or DB writes).
      const newTotalRefunded = roundCurrency(totalPreviouslyRefunded + parsedAmount);
      const isFullRefund = newTotalRefunded >= originalPaidAmount;
      const targetStatus: PaymentStatus = isFullRefund ? "REFUNDED" : "PARTIALLY_REFUNDED";

      if (paymentOrder?.id) {
        try {
          assertValidTransition(paymentOrder.status as PaymentStatus, targetStatus);
        } catch (transitionErr) {
          if (idempotencyKey) await releaseIdempotencyLock(adminDb, idempotencyKey, idempLockToken);
          return NextResponse.json(
            {
              success: false,
              error:
                transitionErr instanceof Error
                  ? transitionErr.message
                  : "Invalid payment state transition for refund",
            },
            { status: 409 }
          );
        }
      }

      // 5. Cross-isolate DB Pre-Claim before any external money-moving gateway call
      const refundId = `REF-${randomUUID().replace(/-/g, "").slice(0, 12).toUpperCase()}`;
      const gateway = paymentOrder?.gateway || "counter";
      let preClaimedPendingId: string | null = null;

      if (gateway !== "counter" && paymentOrder?.gateway_payment_id) {
        // Atomically insert a PENDING refund lock via service_role client (authenticated
        // clients have SELECT-only RLS on payment_refunds) so concurrent requests across
        // separate Cloudflare Workers isolates cannot double-refund.
        const { data: pendingRow, error: pendingErr } = await adminDb
          .from("payment_refunds")
          .insert({
            refund_id: refundId,
            payment_order_id: paymentOrder.id,
            tuition_payment_id: tuitionPayment?.id || null,
            amount: parsedAmount,
            reason,
            gateway,
            status: "PENDING",
            refunded_by: user.id,
            idempotency_key: idempotencyKey,
          })
          .select("id")
          .single();

        if (pendingErr || !pendingRow) {
          if (idempotencyKey) await releaseIdempotencyLock(adminDb, idempotencyKey, idempLockToken);
          return NextResponse.json(
            { success: false, error: "Could not acquire distributed refund lock" },
            { status: 409 }
          );
        }
        preClaimedPendingId = (pendingRow as { id: string }).id;
      }

      // 6. Process Gateway Refund if Online
      let gatewayRefundResult: PaymentRefundResult | null = null;

      if (gateway !== "counter" && paymentOrder?.gateway_payment_id) {
        try {
          const gatewayInfo = PaymentGatewayManager.resolveGateway(gateway);
          const refundPayload = {
            amount: parsedAmount,
            reason,
            payment_order_id: paymentOrder.id,
            tuition_payment_id: tuitionPayment?.id,
          };

          if (gatewayInfo.adapter instanceof SSLCommerzGateway) {
            gatewayRefundResult = await gatewayInfo.adapter.refundPayment(
              paymentOrder.gateway_transaction_id || paymentOrder.gateway_payment_id,
              refundPayload
            );
          } else {
            gatewayRefundResult = await gatewayInfo.adapter.refundPayment(
              paymentOrder.gateway_payment_id,
              paymentOrder.gateway_transaction_id || "",
              refundPayload
            );
          }

          if (!gatewayRefundResult.success) {
            if (preClaimedPendingId) {
              await adminDb.from("payment_refunds").delete().eq("id", preClaimedPendingId);
            }
            if (idempotencyKey && !gatewayRefundResult?.success) {
              await releaseIdempotencyLock(adminDb, idempotencyKey, idempLockToken);
            }
            console.error("[PaymentRefund] Gateway rejected refund:", gatewayRefundResult.message);
            return NextResponse.json(
              { success: false, error: "Gateway refund rejected" },
              { status: 502 }
            );
          }
          gatewayRefundSucceeded = true;
        } catch (gwErr) {
          if (preClaimedPendingId && !gatewayRefundSucceeded) {
            await adminDb.from("payment_refunds").delete().eq("id", preClaimedPendingId);
          }
          throw gwErr;
        }
      }

      // 7. Finalize Refund Record atomically (keep preClaimedPendingId intact until DB finalization succeeds)
      const bdDate = getBangladeshLocalDateString();

      let insertedRefund: Record<string, unknown> | null = null;
      const { data: rpcData, error: rpcError } = await supabase.rpc(
        "process_payment_refund_atomic",
        {
          p_refund_id: refundId,
          p_payment_order_id: paymentOrder?.id || null,
          p_tuition_payment_id: tuitionPayment?.id || null,
          p_amount: parsedAmount,
          p_reason: reason,
          p_gateway: gateway,
          p_gateway_refund_id: gatewayRefundResult?.gateway_refund_id || null,
          p_gateway_response: gatewayRefundResult?.raw_response ?? null,
          p_refunded_by: user.id,
          p_actor_name: user.email || "Staff",
          p_idempotency_key: idempotencyKey,
          p_expense_date: bdDate,
        }
      );

      if (!rpcError && rpcData) {
        insertedRefund = rpcData as Record<string, unknown>;
      } else if (rpcError && !isMissingRpcError(rpcError)) {
        if (preClaimedPendingId && gatewayRefundResult?.success) {
          await adminDb
            .from("payment_refunds")
            .update({
              gateway_refund_id: gatewayRefundResult.gateway_refund_id || null,
              gateway_response: (gatewayRefundResult.raw_response ?? null) as never,
            })
            .eq("id", preClaimedPendingId);
        }
        // Never release the idempotency lock after a live gateway refund already succeeded,
        // otherwise a retry could trigger a second external refund.
        if (idempotencyKey && !gatewayRefundSucceeded) {
          await releaseIdempotencyLock(adminDb, idempotencyKey, idempLockToken);
        }
        const status =
          rpcError.code === "23505"
            ? 409
            : rpcError.code === "22003"
              ? 400
              : rpcError.code === "P0002"
                ? 404
                : 500;
        return NextResponse.json(
          { success: false, error: sanitizeApiError(rpcError, "Failed to record refund") },
          { status }
        );
      } else {
        let refundRow: Record<string, unknown> | null = null;
        let refundErr: unknown = null;

        if (preClaimedPendingId) {
          const updateRes = await adminDb
            .from("payment_refunds")
            .update({
              gateway_refund_id: gatewayRefundResult?.gateway_refund_id || null,
              gateway_response: (gatewayRefundResult?.raw_response ?? null) as never,
              status: "COMPLETED",
            })
            .eq("id", preClaimedPendingId)
            .select()
            .single();
          refundRow = (updateRes.data as unknown as Record<string, unknown>) ?? null;
          refundErr = updateRes.error;
        } else {
          const insertRes = await adminDb
            .from("payment_refunds")
            .insert({
              refund_id: refundId,
              payment_order_id: paymentOrder?.id || null,
              tuition_payment_id: tuitionPayment?.id || null,
              amount: parsedAmount,
              reason,
              gateway,
              gateway_refund_id: gatewayRefundResult?.gateway_refund_id || null,
              gateway_response: (gatewayRefundResult?.raw_response ?? null) as never,
              status: "COMPLETED",
              refunded_by: user.id,
              idempotency_key: idempotencyKey,
            })
            .select()
            .single();
          refundRow = (insertRes.data as unknown as Record<string, unknown>) ?? null;
          refundErr = insertRes.error;
        }

        if (refundErr || !refundRow) {
          if (idempotencyKey && !gatewayRefundSucceeded) {
            await releaseIdempotencyLock(adminDb, idempotencyKey, idempLockToken);
          }
          return NextResponse.json(
            {
              success: false,
              error: sanitizeApiError(refundErr, "Failed to record refund"),
            },
            { status: 500 }
          );
        }

        insertedRefund = refundRow;

        // 7. Update Statuses in Database
        if (paymentOrder?.id) {
          await adminDb
            .from("payment_orders")
            .update({
              status: targetStatus,
              updated_at: new Date().toISOString(),
            })
            .eq("id", paymentOrder.id)
            .eq("status", paymentOrder.status);
        }

        if (tuitionPayment?.id) {
          const existingNote = (tuitionPayment.note || "").trim();
          const refundTag = isFullRefund
            ? `[Full Refund BDT ${parsedAmount} (${refundId}) - Reason: ${reason}]`
            : `[Partial Refund BDT ${parsedAmount} (${refundId}) - Reason: ${reason}]`;
          const updatedNote = existingNote ? `${existingNote} | ${refundTag}` : refundTag;

          const tuitionUpdate: {
            status: string;
            note: string;
            amount_paid?: number;
            void_reason?: string | null;
          } = {
            status: isFullRefund ? "refunded" : "completed",
            note: updatedNote,
          };
          if (isFullRefund) {
            tuitionUpdate.void_reason = `Full refund (${refundId}): ${reason}`;
          } else {
            tuitionUpdate.amount_paid = roundCurrency(
              Math.max(0, originalPaidAmount - newTotalRefunded)
            );
          }

          await adminDb
            .from("tuition_payments")
            .update(tuitionUpdate)
            .eq("id", tuitionPayment.id);

          // Record refund expense reversal using Bangladesh local date
          const [bdYearStr, bdMonthStr] = bdDate.split("-");

          await adminDb.from("expense_entries").insert({
            category: "other",
            amount: parsedAmount,
            description: `Fee Refund (${reason}) - Receipt: ${tuitionPayment.receipt_number} [${refundId}]`,
            payment_method: tuitionPayment.payment_method || "cash",
            paid_by: user.id,
            expense_date: bdDate,
            month: parseInt(bdMonthStr, 10),
            year: parseInt(bdYearStr, 10),
            reference_type: "tuition_payment",
            reference_id: tuitionPayment.id,
          });
        }

        // 8. Audit Log
        await writeFinanceAuditLog(
          adminDb,
          {
            actor_id: user.id,
            actor_name: user.email || "Staff",
            action: "PROCESS_PAYMENT_REFUND",
            target_table: "payment_refunds",
            target_id: String(insertedRefund.id),
            details: {
              refund_id: refundId,
              amount: parsedAmount,
              reason,
              is_full_refund: isFullRefund,
              gateway,
            },
          },
          "payment/refund"
        );
      }

      const responsePayload = {
        success: true,
        data: insertedRefund,
        message: `Refund of BDT ${parsedAmount} processed successfully (${isFullRefund ? "Full Refund" : "Partial Refund"}).`,
      };

      if (idempotencyKey) {
        await completeIdempotencyLock(adminDb, idempotencyKey, 200, responsePayload, idempLockToken);
      }

      return NextResponse.json(responsePayload);
    });
  } catch (error: unknown) {
    const releaseDb = serviceDb ?? authContext?.supabase ?? null;
    if (idempLockAcquired && idempotencyKey && releaseDb && !gatewayRefundSucceeded) {
      await releaseIdempotencyLock(releaseDb, idempotencyKey, idempLockToken);
    }
    return NextResponse.json(
      { success: false, error: sanitizeApiError(error, "Internal server error") },
      { status: 500 }
    );
  }
}
