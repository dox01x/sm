/**
 * Financial Reconciliation & Background Verification Service
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { PaymentGatewayManager } from "./gateway-manager";
import { assertValidTransition } from "./state-machine";
import {
  roundCurrency,
  generateReceiptNumber,
  getBangladeshLocalDateString,
} from "../finance-utils";
import { writeFinanceAuditLog } from "../finance-audit";
import { PaymentError } from "./errors";
import type { PaymentOrder, PaymentStatus, PaymentVerificationResult } from "./types";

export interface ReconciliationReport {
  scannedCount: number;
  reconciledCount: number;
  mismatchCount: number;
  details: {
    order_id: string;
    previous_status: string;
    resolved_status: string;
    action_taken: string;
  }[];
}

interface QueryableGateway {
  queryPayment(paymentId: string): Promise<PaymentVerificationResult>;
}

interface ClaimedOrderRow {
  id: string;
  tuition_payment_id: string | null;
}

const RECONCILIATION_CONCURRENCY = 5;

/**
 * Reconciles a single payment order against the authoritative gateway API.
 * Accepts an optional pre-fetched PaymentOrder to avoid redundant DB reads in batch scans.
 */
export async function reconcileSinglePayment(
  supabase: SupabaseClient,
  orderId: string,
  prefetchedOrder?: PaymentOrder | null,
  gatewayPaymentIdOverride?: string | null,
  options?: { fromUntrustedCallback?: boolean }
): Promise<{ success: boolean; status: string; message: string }> {
  // 1. Use pre-fetched order if provided, otherwise fetch from database
  let order: PaymentOrder | null = prefetchedOrder ?? null;
  if (!order) {
    const { data, error: orderErr } = await supabase
      .from("payment_orders")
      .select("*")
      .eq("order_id", orderId)
      .maybeSingle();

    if (orderErr || !data) {
      return { success: false, status: "UNKNOWN", message: "Payment order not found" };
    }
    order = data as unknown as PaymentOrder;
  }

  if (
    order.status === "SUCCESS" ||
    order.status === "REFUNDED" ||
    order.status === "PARTIALLY_REFUNDED" ||
    order.status === "REFUND_PENDING" ||
    order.status === "FAILED" ||
    order.status === "CANCELLED" ||
    order.status === "EXPIRED"
  ) {
    return { success: order.status === "SUCCESS" || order.status === "REFUNDED", status: order.status, message: "Order is already in a terminal or refunded state" };
  }

  const normalizedGateway = (order.gateway || "").toLowerCase().trim();
  if (!normalizedGateway || normalizedGateway === "counter") {
    return {
      success: false,
      status: order.status,
      message: "Offline counter orders cannot be reconciled through an online gateway",
    };
  }
  if (
    (normalizedGateway === "mock_sandbox" || normalizedGateway === "mock") &&
    !PaymentGatewayManager.isMockAllowed()
  ) {
    return {
      success: false,
      status: order.status,
      message: "Mock sandbox gateway is disabled in production",
    };
  }

  // 2. Query gateway status
  const gatewayInfo = PaymentGatewayManager.resolveGateway(order.gateway);
  if (gatewayInfo.type === "counter") {
    return {
      success: false,
      status: order.status,
      message: "Offline counter orders cannot be reconciled through an online gateway",
    };
  }

  // For SSLCommerz, `order.gateway_payment_id` holds `sessionkey` rather than `val_id`,
  // so prefer `gatewayPaymentIdOverride` (`val_id`) when supplied; validateOrder() still
  // binds `tran_id === order.order_id` authoritatively.
  const effectiveOverride =
    options?.fromUntrustedCallback && order.gateway_payment_id && normalizedGateway !== "sslcommerz"
      ? order.gateway_payment_id
      : gatewayPaymentIdOverride;
  const paymentId =
    normalizedGateway === "sslcommerz"
      ? effectiveOverride || order.gateway_transaction_id || order.gateway_payment_id
      : order.gateway_payment_id || effectiveOverride || order.gateway_transaction_id;

  if (!paymentId) {
    return { success: false, status: order.status, message: "No gateway identifier on record" };
  }

  const adapter: QueryableGateway = gatewayInfo.adapter;
  const queryRes = await adapter.queryPayment(paymentId);

  if (!queryRes || queryRes.status === "VERIFICATION_REQUIRED") {
    return { success: false, status: "VERIFICATION_REQUIRED", message: "Gateway query timed out" };
  }

  if (queryRes.status === "SUCCESS" && queryRes.verified) {
    // Defense-in-depth: authoritative gateway responses must explicitly bind order_id and amount_paid.
    if (!queryRes.order_id || queryRes.order_id.trim() !== order.order_id) {
      if (!options?.fromUntrustedCallback) {
        await supabase
          .from("payment_orders")
          .update({
            status: "VERIFICATION_REQUIRED",
            failure_reason: "Gateway order ID missing or mismatch — manual review required",
            updated_at: new Date().toISOString(),
          })
          .eq("order_id", orderId)
          .eq("status", order.status);
      }
      throw new PaymentError(
        "INVALID_SIGNATURE",
        `Gateway order ID ${queryRes.order_id || "missing"} does not match expected order ${order.order_id}`
      );
    }

    // Defense-in-depth: the gateway-confirmed amount & currency must be present and match the order.
    const expectedCurrency = (order.currency || "BDT").trim().toUpperCase();
    const gatewayCurrency = (queryRes.currency || "").trim().toUpperCase();
    const numericGatewayAmount = Number(queryRes.amount_paid);
    if (
      queryRes.amount_paid == null ||
      !Number.isFinite(numericGatewayAmount) ||
      order.amount_paid == null ||
      roundCurrency(numericGatewayAmount) !== roundCurrency(Number(order.amount_paid)) ||
      !gatewayCurrency ||
      gatewayCurrency !== expectedCurrency
    ) {
      if (!options?.fromUntrustedCallback) {
        await supabase
          .from("payment_orders")
          .update({
            status: "VERIFICATION_REQUIRED",
            failure_reason: "Gateway amount or currency mismatch — manual review required",
            updated_at: new Date().toISOString(),
          })
          .eq("order_id", orderId)
          .eq("status", order.status);
      }
      throw new PaymentError(
        "AMOUNT_MISMATCH",
        `Gateway amount/currency mismatch for order ${order.order_id}`
      );
    }

    assertValidTransition(order.status as PaymentStatus, "SUCCESS");

    // Atomic claim: only ONE concurrent reconcile/verify/webhook wins this
    // guarded update, preventing duplicate receipts & income entries.
    const { data: claimedRows, error: claimErr } = await supabase
      .from("payment_orders")
      .update({
        status: "SUCCESS",
        completed_at: queryRes.payment_time || new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("order_id", orderId)
      .eq("status", order.status)
      .select("id, tuition_payment_id");

    if (claimErr) {
      throw new Error(claimErr.message || "Failed to claim payment order");
    }
    const typedClaimed = (claimedRows || []) as unknown as ClaimedOrderRow[];
    if (typedClaimed.length === 0) {
      return { success: true, status: "SUCCESS", message: "Order already settled (idempotent)" };
    }

    let tuitionId = typedClaimed[0].tuition_payment_id;

    if (!tuitionId) {
      const receiptNo = await generateReceiptNumber(supabase, order.year);
      const studentMeta = order.student_id
        ? await supabase
            .from("students")
            .select("name, roll")
            .eq("id", order.student_id)
            .maybeSingle()
        : { data: null };

      const { data: tuitionPayment, error: tpErr } = await supabase
        .from("tuition_payments")
        .insert({
          receipt_number: receiptNo,
          student_id: order.student_id,
          student_name: studentMeta.data?.name ?? null,
          roll: studentMeta.data?.roll ?? null,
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
          payment_date: queryRes.payment_time || new Date().toISOString(),
          status: "completed",
          note: `[Reconciled via ${order.gateway}] ${order.note || ""}`.trim(),
        })
        .select("id")
        .single();

      if (tpErr || !tuitionPayment) {
        // Roll back the claim so reconciliation can be retried safely.
        await supabase
          .from("payment_orders")
          .update({ status: order.status, completed_at: null, updated_at: new Date().toISOString() })
          .eq("id", typedClaimed[0].id)
          .eq("status", "SUCCESS");
        throw new Error(tpErr?.message || "Failed to create tuition payment");
      }

      tuitionId = (tuitionPayment as { id: string }).id;

      // Insert synchronized income entry using Asia/Dhaka business date
      const bdDate = getBangladeshLocalDateString();
      const bdMonth = parseInt(bdDate.split("-")[1], 10);

      const { error: incomeErr } = await supabase.from("income_entries").insert({
        category: order.fee_type === "tuition" ? "tuition" : "other",
        amount: order.amount_paid,
        description: `Fees collected (${order.fee_type}) - Reconciled Receipt: ${receiptNo}`,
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
          "[Reconciliation] Income entry sync failed for receipt:",
          receiptNo,
          incomeErr.message
        );
      }

      // Link receipt back to the order so retries stay idempotent.
      const { error: linkErr } = await supabase
        .from("payment_orders")
        .update({
          gateway_transaction_id: queryRes.gateway_transaction_id || order.gateway_transaction_id,
          tuition_payment_id: tuitionId,
          updated_at: new Date().toISOString(),
        })
        .eq("id", typedClaimed[0].id);
      if (linkErr) {
        console.error("[Reconciliation] Failed to link payment_order to receipt:", order.order_id, linkErr.message);
      }
    }

    // Audit log (written via admin client so staff-initiated reconciliation never drops logs)
    await writeFinanceAuditLog(
      supabase,
      {
        action: "RECONCILE_PAYMENT_SUCCESS",
        target_table: "payment_orders",
        target_id: order.id,
        details: {
          order_id: orderId,
          gateway: order.gateway,
          trx_id: queryRes.gateway_transaction_id,
          amount: order.amount_paid,
        },
      },
      "payment/reconciliation"
    );

    return {
      success: true,
      status: "SUCCESS",
      message: `Reconciled successfully. Transaction: ${queryRes.gateway_transaction_id}`,
    };
  }

  if (queryRes.status === "FAILED") {
    // Unauthenticated browser callbacks must never mutate live payment_orders state.
    if (options?.fromUntrustedCallback) {
      return {
        success: false,
        status: order.status,
        message: "Pending authoritative verification",
      };
    }

    const nextFailureStatus =
      queryRes.order_id && queryRes.order_id.trim() === order.order_id
        ? "FAILED"
        : "VERIFICATION_REQUIRED";

    // Guarded update so a concurrently settled order is never overwritten.
    await supabase
      .from("payment_orders")
      .update({
        status: nextFailureStatus,
        failure_reason: "Payment declined or requires verification at gateway",
        updated_at: new Date().toISOString(),
      })
      .eq("order_id", orderId)
      .eq("status", order.status);

    return {
      success: nextFailureStatus === "FAILED",
      status: nextFailureStatus,
      message:
        nextFailureStatus === "FAILED"
          ? "Order marked as failed based on verified gateway status"
          : "Callback failure flagged for authoritative verification",
    };
  }

  return { success: true, status: order.status, message: "Order remains pending at gateway" };
}

/**
 * Scans unsettled payments and reconciles with gateway using bounded concurrency.
 */
export async function runUnsettledPaymentsScan(
  supabase: SupabaseClient,
  olderThanMinutes: number = 5
): Promise<ReconciliationReport> {
  const threshold = new Date(Date.now() - olderThanMinutes * 60 * 1000).toISOString();

  const { data: rawOrders, error } = await supabase
    .from("payment_orders")
    .select("*")
    .in("status", ["PENDING", "PROCESSING", "VERIFICATION_REQUIRED", "INITIATED"])
    .lte("created_at", threshold)
    .neq("gateway", "counter")
    .order("created_at", { ascending: true })
    .limit(50);

  const unsettledOrders = (rawOrders || []) as unknown as PaymentOrder[];

  const report: ReconciliationReport = {
    scannedCount: unsettledOrders.length,
    reconciledCount: 0,
    mismatchCount: 0,
    details: [],
  };

  if (error || unsettledOrders.length === 0) {
    return report;
  }

  // Process in bounded concurrent batches of 5 instead of sequential N+1 queries
  for (let i = 0; i < unsettledOrders.length; i += RECONCILIATION_CONCURRENCY) {
    const batch = unsettledOrders.slice(i, i + RECONCILIATION_CONCURRENCY);
    const settled = await Promise.allSettled(
      batch.map((order) => reconcileSinglePayment(supabase, order.order_id, order))
    );

    settled.forEach((outcome, idx) => {
      const order = batch[idx];
      if (outcome.status === "fulfilled") {
        const res = outcome.value;
        if (res.status === "SUCCESS") {
          report.reconciledCount++;
          report.details.push({
            order_id: order.order_id,
            previous_status: order.status,
            resolved_status: res.status,
            action_taken: res.message,
          });
        } else if (res.status === "FAILED") {
          report.details.push({
            order_id: order.order_id,
            previous_status: order.status,
            resolved_status: res.status,
            action_taken: "Marked as FAILED",
          });
        }
      } else {
        report.mismatchCount++;
        console.error("[Reconciliation] Order reconciliation failed:", order.order_id, outcome.reason);
        const safeReason =
          outcome.reason instanceof PaymentError
            ? `Reconciliation failed (${outcome.reason.code})`
            : "Reconciliation failed — manual review required";
        report.details.push({
          order_id: order.order_id,
          previous_status: order.status,
          resolved_status: "ERROR",
          action_taken: safeReason,
        });
      }
    });
  }

  return report;
}
