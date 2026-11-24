import { NextResponse } from "next/server";
import { requireRole, sanitizeApiError } from "@/lib/api-auth";
import { runUnsettledPaymentsScan, reconcileSinglePayment } from "@/lib/payment/reconciliation";
import { formatZodError, paymentReconcileSchema } from "@/lib/schemas/api";

export async function POST(request: Request) {
  try {
    const auth = await requireRole(["super_admin", "admin", "accountant"]);
    if (auth instanceof NextResponse) return auth;
    const { supabase } = auth;

    const rawBody: unknown = await request.json().catch(() => ({}));
    const parsed = paymentReconcileSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: formatZodError(parsed.error) },
        { status: 400 }
      );
    }

    const { order_id, older_than_minutes } = parsed.data;

    if (order_id) {
      const singleRes = await reconcileSinglePayment(supabase, order_id);
      return NextResponse.json(singleRes);
    }

    const report = await runUnsettledPaymentsScan(supabase, older_than_minutes);

    return NextResponse.json({
      success: true,
      data: report,
      message: `Reconciliation scan completed. Scanned: ${report.scannedCount}, Reconciled: ${report.reconciledCount}`,
    });
  } catch (error: unknown) {
    return NextResponse.json(
      { success: false, error: sanitizeApiError(error, "Internal server error") },
      { status: 500 }
    );
  }
}
