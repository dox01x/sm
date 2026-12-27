import { NextResponse } from "next/server";
import { sanitizeApiError } from "@/lib/api-auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { checkDistributedRateLimit, extractClientIp } from "@/lib/rate-limit";
import { PaymentGatewayManager } from "@/lib/payment/gateway-manager";
import { assertValidTransition } from "@/lib/payment/state-machine";
import {
  roundCurrency,
  generateReceiptNumber,
  getBangladeshLocalDateString,
} from "@/lib/finance-utils";
import { sendPaymentConfirmationSms } from "@/lib/sms-gateway";
import { runInBackground } from "@/lib/cloudflare-runtime";
import type { PaymentOrder, PaymentStatus, WebhookValidationResult } from "@/lib/payment/types";

interface WebhookCapableGateway {
  verifyWebhook(
    payload: Record<string, unknown>,
    signatureHeader?: string | null
  ): Promise<WebhookValidationResult>;
}

interface ClaimedOrderRow {
  id: string;
  tuition_payment_id: string | null;
}

export async function POST(request: Request) {
  try {
    const ip = extractClientIp(request.headers);
    const rateLimit = await checkDistributedRateLimit({
      key: `payment_webhook:ip:${ip}`,
      maxAttempts: 60,
      windowSeconds: 60,
      failClosed: true,
    });
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { success: false, error: "Too many webhook requests" },
        { status: 429, headers: { "Retry-After": String(rateLimit.retryAfter || 60) } }
      );
    }

    let supabase;
    try {
      supabase = createAdminClient();
    } catch {
      return NextResponse.json(
        { success: false, error: "Payment service is temporarily unavailable" },
        { status: 503 }
      );
    }

    const { searchParams } = new URL(request.url);
    const gatewayParam = (searchParams.get("gateway") || "").toLowerCase().trim();
    const signatureHeader =
      request.headers.get("x-signature") ||
      request.headers.get("signature") ||
      request.headers.get("x-webhook-secret");

    // Webhooks must originate from a real configured gateway. The mock adapter
    // accepts every payload and must never settle real orders.
    if (
      !gatewayParam ||
      gatewayParam === "mock_sandbox" ||
      gatewayParam === "mock" ||
      gatewayParam === "counter"
    ) {
      return NextResponse.json(
        { success: false, error: "Unknown or unsupported payment gateway" },
        { status: 403 }
      );
    }

    let payload: Record<string, unknown>;
    const contentType = request.headers.get("content-type") || "";

    if (contentType.includes("application/x-www-form-urlencoded")) {
      const formData = await request.formData();
      payload = Object.fromEntries(formData.entries());
    } else {
      const rawJson: unknown = await request.json();
      if (!rawJson || typeof rawJson !== "object" || Array.isArray(rawJson)) {
        return NextResponse.json(
          { success: false, error: "Invalid webhook payload format" },
          { status: 400 }
        );
      }
      payload = rawJson as Record<string, unknown>;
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

    // Never allow mock or counter adapters to settle webhook events even in non-production
    if (gatewayInfo.type === "mock_sandbox" || gatewayInfo.type === "counter") {
      return NextResponse.json(
        { success: false, error: "Payment gateway is not configured for live webhooks" },
        { status: 403 }
      );
    }

    const adapter: WebhookCapableGateway = gatewayInfo.adapter;

    // 1. Validate Webhook Authenticity via server-to-server verification
    // `valResult.order_id` is bound EXCLUSIVELY from the authoritative gateway response.
    const valResult = await adapter.verifyWebhook(payload, signatureHeader);

    if (!valResult.is_valid) {
      console.warn(
        "[Webhook Security Alert] Invalid webhook signature or payload:",
        valResult.error
      );
      return NextResponse.json(
        { success: false, error: "Invalid signature or verification failed" },
        { status: 401 }
      );
    }

    const authoritativeOrderId = valResult.order_id?.trim();
    if (!authoritativeOrderId) {
      return NextResponse.json(
        { success: false, error: "Gateway verification did not return an authoritative order_id" },
        { status: 400 }
      );
    }

    // Defense-in-depth: if the untrusted inbound webhook included an order reference,
    // verify it matches the authoritative gateway response.
    const inboundOrderCandidate =
      (typeof payload.order_id === "string" && payload.order_id.trim()) ||
      (typeof payload.tran_id === "string" && payload.tran_id.trim()) ||
      (typeof payload.merchantInvoiceNumber === "string" &&
        payload.merchantInvoiceNumber.trim()) ||
      null;

    if (inboundOrderCandidate && inboundOrderCandidate !== authoritativeOrderId) {
      console.warn(
        `[Webhook Security Alert] Inbound order reference (${inboundOrderCandidate}) does not match authoritative gateway order (${authoritativeOrderId})`
      );
      return NextResponse.json(
        { success: false, error: "Order ID mismatch with gateway verification" },
        { status: 401 }
      );
    }

    const eventId =
      valResult.event_id ||
      `${gatewayParam}_${authoritativeOrderId}_${valResult.status || "UNKNOWN"}_${valResult.gateway_transaction_id || "notx"}`;

    // 2. Check Event Deduplication (recover stale unprocessed events rather than dropping retries)
    const { data: existingEvent } = await supabase
      .from("payment_webhook_events")
      .select("id, processed, received_at")
      .match({ gateway: gatewayParam, event_id: eventId })
      .maybeSingle();

    if (existingEvent?.processed) {
      // Return 200 OK to stop gateway retries
      return NextResponse.json({
        success: true,
        message: "Event already processed (idempotent)",
      });
    }

    if (existingEvent && !existingEvent.processed) {
      const staleCutoffIso = new Date(Date.now() - 30_000).toISOString();
      const { data: reclaimed } = await supabase
        .from("payment_webhook_events")
        .update({ received_at: new Date().toISOString() })
        .match({ gateway: gatewayParam, event_id: eventId })
        .eq("processed", false)
        .lte("received_at", staleCutoffIso)
        .select("id")
        .maybeSingle();

      if (!reclaimed) {
        return NextResponse.json(
          { success: false, error: "Webhook event is currently being processed" },
          { status: 503 }
        );
      }
    } else {
      // 3. Record Webhook Event (insert-first dedup: rely on unique conflict to detect concurrent replays)
      const { error: eventInsertErr } = await supabase
        .from("payment_webhook_events")
        .insert({
          gateway: gatewayParam,
          event_id: eventId,
          event_type: valResult.event_type || "PAYMENT_EVENT",
          payload: payload as Record<string, never>,
          signature: signatureHeader || null,
          processed: false,
        });

      if (eventInsertErr) {
        if (eventInsertErr.code === "23505" || eventInsertErr.message?.toLowerCase().includes("duplicate")) {
          const { data: racedEvent } = await supabase
            .from("payment_webhook_events")
            .select("processed")
            .match({ gateway: gatewayParam, event_id: eventId })
            .maybeSingle();

          if (racedEvent?.processed) {
            return NextResponse.json({
              success: true,
              message: "Event already processed (idempotent)",
            });
          }
          return NextResponse.json(
            { success: false, error: "Webhook event is currently being processed" },
            { status: 503 }
          );
        }
        return NextResponse.json(
          { success: false, error: "Failed to persist webhook event" },
          { status: 500 }
        );
      }
    }

    // 4. Fetch Payment Order using exclusively the authoritative gateway order_id
    const { data: rawOrder, error: orderErr } = await supabase
      .from("payment_orders")
      .select("*")
      .eq("order_id", authoritativeOrderId)
      .maybeSingle();

    if (orderErr) {
      return NextResponse.json(
        { success: false, error: "Failed to load payment order" },
        { status: 500 }
      );
    }
    if (!rawOrder) {
      return NextResponse.json(
        { success: false, error: "Payment order not found" },
        { status: 404 }
      );
    }

    const order = rawOrder as unknown as PaymentOrder;

    // Ensure webhook gateway matches the order's assigned gateway
    if (order.gateway.toLowerCase().trim() !== gatewayParam) {
      console.warn(
        `[Webhook Security Alert] Gateway mismatch for ${authoritativeOrderId}: webhook=${gatewayParam} order=${order.gateway}`
      );
      return NextResponse.json(
        { success: false, error: "Gateway mismatch for payment order" },
        { status: 403 }
      );
    }

    // 5. Defense-in-depth: fail closed on already-settled orders
    if (
      order.status === "SUCCESS" ||
      order.status === "REFUNDED" ||
      order.status === "PARTIALLY_REFUNDED" ||
      order.status === "REFUND_PENDING"
    ) {
      await supabase
        .from("payment_webhook_events")
        .update({ processed: true, processed_at: new Date().toISOString() })
        .match({ gateway: gatewayParam, event_id: eventId });
      return NextResponse.json({
        success: true,
        message: "Order already settled (idempotent)",
      });
    }

    // Amount & currency match check applies strictly to SUCCESS settlements
    // so FAILED decline IPNs lacking validated amounts still transition cleanly.
    if (valResult.status === "SUCCESS") {
      const expectedCurrency = (order.currency || "BDT").trim().toUpperCase();
      const webhookCurrency = (valResult.currency || "").trim().toUpperCase();
      const numericWebhookAmount = Number(valResult.amount);
      if (
        valResult.amount == null ||
        !Number.isFinite(numericWebhookAmount) ||
        order.amount_paid == null ||
        roundCurrency(numericWebhookAmount) !== roundCurrency(Number(order.amount_paid)) ||
        !webhookCurrency ||
        webhookCurrency !== expectedCurrency
      ) {
        console.warn(
          `[Webhook Security Alert] Amount or currency mismatch for ${authoritativeOrderId}: gateway=${valResult.amount} ${webhookCurrency} order=${order.amount_paid} ${expectedCurrency}`
        );
        await supabase
          .from("payment_orders")
          .update({
            status: "VERIFICATION_REQUIRED",
            failure_reason: "Gateway amount or currency mismatch — manual review required",
            updated_at: new Date().toISOString(),
          })
          .eq("id", order.id)
          .eq("status", order.status);
        return NextResponse.json(
          { success: false, error: "Amount or currency mismatch detected" },
          { status: 409 }
        );
      }
    }

    // 6. Apply State Machine Transition
    if (valResult.status === "SUCCESS") {
      assertValidTransition(order.status as PaymentStatus, "SUCCESS");

      // Atomic claim: only ONE concurrent webhook/callback/verify wins this
      // guarded update, preventing duplicate receipts & income entries.
      const { data: claimedRows, error: claimErr } = await supabase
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
      const typedClaimed = (claimedRows || []) as unknown as ClaimedOrderRow[];
      if (typedClaimed.length === 0) {
        // Another process already finalized this order — idempotent no-op.
        return NextResponse.json({
          success: true,
          message: "Order already settled (idempotent)",
        });
      }

      let tuitionId = typedClaimed[0].tuition_payment_id;

      if (!tuitionId) {
        const receiptNo = await generateReceiptNumber(supabase, order.year);

        const { data: tuitionPayment, error: tpErr } = await supabase
          .from("tuition_payments")
          .insert({
            receipt_number: receiptNo,
            student_id: order.student_id,
            class_name: order.class_name,
            section: order.section || null,
            fee_type: order.fee_type,
            fee_details: order.fee_details as unknown as never,
            month: order.month ?? null,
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
          await supabase
            .from("payment_orders")
            .update({
              status: order.status,
              completed_at: null,
              updated_at: new Date().toISOString(),
            })
            .eq("id", order.id);
          throw new Error(tpErr?.message || "Failed to create tuition payment");
        }

        tuitionId = tuitionPayment.id;

        // Synchronize income entry using Bangladesh local date
        const bdDate = getBangladeshLocalDateString();
        const bdMonth = parseInt(bdDate.split("-")[1], 10);

        const { error: incomeErr } = await supabase.from("income_entries").insert({
          category: order.fee_type === "tuition" ? "tuition" : "other",
          amount: order.amount_paid,
          description: `Fees collected (${order.fee_type}) - Webhook Receipt: ${receiptNo}`,
          received_from: order.student_id,
          payment_method: order.payment_method,
          income_date: bdDate,
          academic_year: order.year.toString(),
          month: order.month || bdMonth,
          year: order.year,
          reference_type: "tuition_payment",
          reference_id: tuitionId,
        });

        if (incomeErr) {
          console.error(
            "[Webhook] Income entry sync failed for receipt:",
            receiptNo,
            incomeErr.message
          );
        }

        // Link receipt back to the order so retries stay idempotent.
        const { error: linkErr } = await supabase
          .from("payment_orders")
          .update({
            gateway_transaction_id:
              valResult.gateway_transaction_id || order.gateway_transaction_id,
            tuition_payment_id: tuitionId,
            updated_at: new Date().toISOString(),
          })
          .eq("id", order.id);
        if (linkErr) {
          console.error("[Webhook] Failed to link payment_order to receipt:", order.id, linkErr.message);
        }

        // Non-blocking SMS notification
        try {
          const { data: student } = await supabase
            .from("students")
            .select("name, phone")
            .eq("id", order.student_id)
            .maybeSingle();

          const { data: schoolInfo } = await supabase
            .from("school_info")
            .select("name")
            .limit(1)
            .maybeSingle();

          if (student?.phone) {
            runInBackground(
              sendPaymentConfirmationSms({
                phone: student.phone,
                studentName: student.name,
                amount: order.amount_paid,
                receiptNumber: receiptNo,
                schoolName: schoolInfo?.name,
              }).catch(() => { })
            );
          }
        } catch {
          // Non-blocking
        }
      }
    } else if (valResult.status === "FAILED") {
      try {
        assertValidTransition(order.status as PaymentStatus, "FAILED");
        // Guarded update so a concurrently settled or refunded order is never overwritten.
        await supabase
          .from("payment_orders")
          .update({
            status: "FAILED",
            failure_reason: valResult.error || "Payment declined at gateway",
            updated_at: new Date().toISOString(),
          })
          .eq("id", order.id)
          .eq("status", order.status);
      } catch (transitionErr) {
        console.warn("[Webhook] Ignored invalid FAILED transition:", transitionErr);
      }
    }

    // 7. Mark Webhook Event as Processed ONLY for terminal transitions so a non-terminal
    // intermediate status (e.g. PENDING) never blocks a subsequent SUCCESS/FAILED delivery.
    const isTerminalStatus = valResult.status === "SUCCESS" || valResult.status === "FAILED";
    if (isTerminalStatus) {
      await supabase
        .from("payment_webhook_events")
        .update({
          processed: true,
          processed_at: new Date().toISOString(),
        })
        .match({ gateway: gatewayParam, event_id: eventId });
    }

    // 8. Audit log
    await supabase.from("finance_audit_logs").insert({
      action: `WEBHOOK_PAYMENT_${valResult.status}`,
      target_table: "payment_orders",
      target_id: order.id,
      details: {
        order_id: authoritativeOrderId,
        gateway: gatewayParam,
        event_id: eventId,
        status: valResult.status,
      },
    });

    return NextResponse.json({ success: true, message: "Webhook processed successfully" });
  } catch (error: unknown) {
    return NextResponse.json(
      { success: false, error: sanitizeApiError(error, "Internal server error") },
      { status: 500 }
    );
  }
}
