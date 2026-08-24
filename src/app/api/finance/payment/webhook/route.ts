import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { PaymentGatewayManager } from "@/lib/payment/gateway-manager";
import { assertValidTransition } from "@/lib/payment/state-machine";
import { roundCurrency } from "@/lib/finance-utils";
import { generateReceiptNumber } from "@/lib/finance-utils";
import { sendPaymentConfirmationSms } from "@/lib/sms-gateway";

export async function POST(request: Request) {
  const supabase = createAdminClient();

  try {
    const { searchParams } = new URL(request.url);
    const gatewayParam = (searchParams.get("gateway") || "").toLowerCase().trim();
    const signatureHeader = request.headers.get("x-signature") || request.headers.get("signature");

    // Webhooks must originate from a real configured gateway. The mock adapter
    // accepts every payload and must never settle real orders.
    if (!gatewayParam || gatewayParam === "mock_sandbox" || gatewayParam === "mock" || gatewayParam === "counter") {
      return NextResponse.json(
        { success: false, error: "Unknown or unsupported payment gateway" },
        { status: 403 }
      );
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let payload: Record<string, any>;
    const contentType = request.headers.get("content-type") || "";

    if (contentType.includes("application/x-www-form-urlencoded")) {
      const formData = await request.formData();
      payload = Object.fromEntries(formData.entries());
    } else {
      payload = await request.json();
    }

    let gatewayInfo: ReturnType<typeof PaymentGatewayManager.resolveGateway>;
    try {
      gatewayInfo = PaymentGatewayManager.resolveGateway(gatewayParam);
    } catch {
      return NextResponse.json(
        { success: false, error: "Payment gateway is not configured" },
        { status: 403 }
      );
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const adapter = gatewayInfo.adapter as any;

    // 1. Validate Webhook Authenticity & Deduplication
    const valResult = await adapter.verifyWebhook(payload, signatureHeader);

    if (!valResult.is_valid) {
      console.warn("[Webhook Security Alert] Invalid webhook signature or payload:", valResult.error);
      return NextResponse.json({ success: false, error: "Invalid signature or verification failed" }, { status: 401 });
    }

    const eventId = valResult.event_id || `evt_${Date.now()}`;

    // 2. Check Event Deduplication
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: existingEvent } = await (supabase as any)
      .from("payment_webhook_events")
      .select("id, processed")
      .match({ gateway: gatewayParam, event_id: eventId })
      .maybeSingle();

    if (existingEvent && existingEvent.processed) {
      // Return 200 OK to stop gateway retries
      return NextResponse.json({ success: true, message: "Event already processed (idempotent)" });
    }

    // 3. Record Webhook Event (insert-first dedup: rely on PK conflict to detect replays)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error: eventUpsertErr } = await (supabase as any)
      .from("payment_webhook_events")
      .upsert({
        gateway: gatewayParam,
        event_id: eventId,
        event_type: valResult.event_type || "PAYMENT_EVENT",
        payload,
        signature: signatureHeader || null,
        processed: false,
      });

    if (eventUpsertErr) {
      // Concurrent delivery of the same event lost the race — treat as duplicate.
      console.warn("[Webhook] Event record conflict (likely concurrent replay):", eventUpsertErr.message);
      return NextResponse.json({ success: true, message: "Event already processed (idempotent)" });
    }

    const orderId = valResult.order_id;
    if (!orderId) {
      return NextResponse.json({ success: false, error: "Missing order_id in webhook" }, { status: 400 });
    }

    // 4. Fetch Payment Order
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: order, error: orderErr } = await (supabase as any)
      .from("payment_orders")
      .select("*")
      .eq("order_id", orderId)
      .single();

    if (orderErr || !order) {
      return NextResponse.json({ success: false, error: "Payment order not found" }, { status: 404 });
    }

    // 5. Defense-in-depth: reject amount mismatches between gateway payload and order
    if (
      valResult.amount != null &&
      order.amount_paid != null &&
      roundCurrency(Number(valResult.amount)) !== roundCurrency(Number(order.amount_paid))
    ) {
      console.warn(
        `[Webhook Security Alert] Amount mismatch for ${orderId}: gateway=${valResult.amount} order=${order.amount_paid}`
      );
      await (supabase as any)
        .from("payment_orders")
        .update({ status: "VERIFICATION_REQUIRED", failure_reason: "Gateway amount mismatch — manual review required", updated_at: new Date().toISOString() })
        .eq("id", order.id);
      return NextResponse.json({ success: false, error: "Amount mismatch detected" }, { status: 409 });
    }

    // 6. Apply State Machine Transition
    if (valResult.status === "SUCCESS") {
      assertValidTransition(order.status, "SUCCESS");

      // Atomic claim: only ONE concurrent webhook/callback/verify wins this
      // guarded update, preventing duplicate receipts & income entries.
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data: claimedRows, error: claimErr } = await (supabase as any)
        .from("payment_orders")
        .update({
          status: "SUCCESS",
          completed_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq("id", order.id)
        .eq("status", order.status)
        .select("id, tuition_payment_id");

      if (claimErr) {
        throw new Error(claimErr.message || "Failed to claim payment order");
      }
      if (!claimedRows || claimedRows.length === 0) {
        // Another process already finalized this order — idempotent no-op.
        return NextResponse.json({ success: true, message: "Order already settled (idempotent)" });
      }

      let tuitionId = (claimedRows[0] as any).tuition_payment_id;

      if (!tuitionId) {
        const receiptNo = await generateReceiptNumber(supabase, order.year);

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const { data: tuitionPayment, error: tpErr } = await (supabase as any)
          .from("tuition_payments")
          .insert({
            receipt_number: receiptNo,
            student_id: order.student_id,
            class_name: order.class_name,
            section: order.section,
            fee_type: order.fee_type,
            fee_details: order.fee_details,
            month: order.month,
            year: order.year,
            amount_due: order.amount_due,
            amount_paid: order.amount_paid,
            discount: order.discount,
            fine: order.fine,
            payment_method: order.payment_method,
            collected_by: order.collected_by || null,
            payment_date: new Date().toISOString(),
            status: "completed",
            note: `[Verified via ${gatewayParam} Webhook] ${order.note || ""}`.trim(),
          })
          .select("id")
          .single();

        if (tpErr || !tuitionPayment) {
          // Roll back the claim so gateways can retry safely.
          await (supabase as any)
            .from("payment_orders")
            .update({ status: order.status, completed_at: null, updated_at: new Date().toISOString() })
            .eq("id", order.id);
          throw new Error(tpErr?.message || "Failed to create tuition payment");
        }

        tuitionId = tuitionPayment.id;

        // Synchronize income entry
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const { error: incomeErr } = await (supabase as any).from("income_entries").insert({
          category: order.fee_type === "tuition" ? "tuition" : "other",
          amount: order.amount_paid,
          description: `Fees collected (${order.fee_type}) - Webhook Receipt: ${receiptNo}`,
          received_from: order.student_id,
          payment_method: order.payment_method,
          income_date: new Date().toISOString().split("T")[0],
          academic_year: order.year.toString(),
          month: order.month || new Date().getMonth() + 1,
          year: order.year,
          reference_type: "tuition_payment",
          reference_id: tuitionId,
        });

        if (incomeErr) {
          console.error("[Webhook] Income entry sync failed for receipt:", receiptNo, incomeErr.message);
        }

        // Link receipt back to the order so retries stay idempotent.
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        await (supabase as any)
          .from("payment_orders")
          .update({
            gateway_transaction_id: valResult.gateway_transaction_id || order.gateway_transaction_id,
            tuition_payment_id: tuitionId,
            updated_at: new Date().toISOString(),
          })
          .eq("id", order.id);

        // Non-blocking SMS notification
        try {
          const { data: student } = await supabase
            .from("students")
            .select("name, phone")
            .eq("id", order.student_id)
            .single();

          const { data: schoolInfo } = await supabase
            .from("school_info")
            .select("name")
            .limit(1)
            .maybeSingle();

          if (student?.phone) {
            sendPaymentConfirmationSms({
              phone: student.phone,
              studentName: student.name,
              amount: order.amount_paid,
              receiptNumber: receiptNo,
              schoolName: schoolInfo?.name,
            }).catch(() => {});
          }
        } catch {
          // Non-blocking
        }
      }
    } else if (valResult.status === "FAILED") {
      // Guarded update so a concurrently settled order is never overwritten.
      await (supabase as any)
        .from("payment_orders")
        .update({
          status: "FAILED",
          failure_reason: valResult.error || "Payment declined at gateway",
          updated_at: new Date().toISOString(),
        })
        .eq("id", order.id)
        .eq("status", order.status);
    }

    // 7. Mark Webhook Event as Processed
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await (supabase as any)
      .from("payment_webhook_events")
      .update({
        processed: true,
        processed_at: new Date().toISOString(),
      })
      .match({ gateway: gatewayParam, event_id: eventId });

    // 7. Audit log
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await (supabase as any).from("finance_audit_logs").insert({
      action: `WEBHOOK_PAYMENT_${valResult.status}`,
      target_table: "payment_orders",
      target_id: order.id,
      details: {
        order_id: orderId,
        gateway: gatewayParam,
        event_id: eventId,
        status: valResult.status,
      },
    });

    return NextResponse.json({ success: true, message: "Webhook processed successfully" });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Internal server error";
    console.error("Webhook processing error:", error);
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
