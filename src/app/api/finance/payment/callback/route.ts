import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { reconcileSinglePayment } from "@/lib/payment/reconciliation";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const _paymentId = url.searchParams.get("paymentID");
  const orderId = url.searchParams.get("orderID") || url.searchParams.get("tran_id");
  const statusParam = url.searchParams.get("status") || "unknown";

  const supabase = await createServerSupabaseClient();

  if (orderId) {
    try {
      // Execute server-to-server reconciliation
      await reconcileSinglePayment(supabase, orderId);
    } catch (e) {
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

export async function POST(request: Request) {
  return GET(request);
}
