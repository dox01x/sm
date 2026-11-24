import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { reconcileSinglePayment } from "@/lib/payment/reconciliation";

async function extractCallbackParams(request: Request): Promise<{
  orderId: string | null;
  valId: string | null;
  statusParam: string;
}> {
  const url = new URL(request.url);
  let orderId = url.searchParams.get("orderID") || url.searchParams.get("tran_id");
  let valId = url.searchParams.get("val_id") || url.searchParams.get("paymentID");
  let statusParam = url.searchParams.get("status") || "unknown";

  if (request.method === "POST") {
    try {
      const contentType = request.headers.get("content-type") || "";
      if (contentType.includes("application/x-www-form-urlencoded") || contentType.includes("multipart/form-data")) {
        const formData = await request.formData();
        const formOrderId = formData.get("tran_id") || formData.get("orderID");
        const formValId = formData.get("val_id") || formData.get("paymentID");
        const formStatus = formData.get("status");
        if (typeof formOrderId === "string" && formOrderId.trim()) orderId = formOrderId.trim();
        if (typeof formValId === "string" && formValId.trim()) valId = formValId.trim();
        if (typeof formStatus === "string" && formStatus.trim()) statusParam = formStatus.trim();
      } else if (contentType.includes("application/json")) {
        const json = (await request.json()) as Record<string, unknown>;
        if (typeof json.tran_id === "string" && json.tran_id.trim()) orderId = json.tran_id.trim();
        else if (typeof json.orderID === "string" && json.orderID.trim()) orderId = json.orderID.trim();
        if (typeof json.val_id === "string" && json.val_id.trim()) valId = json.val_id.trim();
        else if (typeof json.paymentID === "string" && json.paymentID.trim()) valId = json.paymentID.trim();
        if (typeof json.status === "string" && json.status.trim()) statusParam = json.status.trim();
      }
    } catch {
      // Ignore malformed body; fall back to query params
    }
  }

  return { orderId, valId, statusParam };
}

async function handleCallback(request: Request) {
  const url = new URL(request.url);
  const { orderId, valId, statusParam } = await extractCallbackParams(request);

  if (orderId) {
    // Use admin client after gateway callback so RLS does not block server-to-server
    // reconciliation when the payer returns without a staff Supabase session.
    const supabase = createAdminClient();

    try {
      // Execute authoritative server-to-server reconciliation against the payment gateway
      await reconcileSinglePayment(supabase, orderId, null, valId);
    } catch (e: unknown) {
      console.warn("Callback reconciliation attempt warning:", e);
    }

    let redirectPath = `/finance/payments?order_id=${encodeURIComponent(orderId)}&status=${encodeURIComponent(statusParam)}`;
    try {
      const { data: order } = await supabase
        .from("payment_orders")
        .select("note")
        .eq("order_id", orderId)
        .maybeSingle();

      if ((order?.note || "").toLowerCase().includes("portal")) {
        redirectPath = `/portal?payment=complete&order_id=${encodeURIComponent(orderId)}&status=${encodeURIComponent(statusParam)}`;
      }
    } catch {
      // fallback to default redirectPath
    }

    return NextResponse.redirect(new URL(redirectPath, url.origin));
  }

  return NextResponse.redirect(new URL("/finance/payments", url.origin));
}

export async function GET(request: Request) {
  return handleCallback(request);
}

export async function POST(request: Request) {
  return handleCallback(request);
}
