import { NextResponse } from "next/server";
import { requireRole, sanitizeApiError } from "@/lib/api-auth";
import { tryCreateAdminClient } from "@/lib/supabase/admin";
import { reconcileSinglePayment } from "@/lib/payment/reconciliation";
import { formatZodError, paymentVerifySchema } from "@/lib/schemas/api";

// Financial settlement must be restricted to finance roles — any authenticated
// user could otherwise mint paid receipts via the reconciliation flow.
export async function POST(request: Request) {
  try {
    const auth = await requireRole(["super_admin", "admin", "accountant"]);
    if (auth instanceof NextResponse) return auth;
    const { supabase } = auth;

    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      return NextResponse.json(
        { success: false, error: "Invalid JSON request body" },
        { status: 400 }
      );
    }

    const parsed = paymentVerifySchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: formatZodError(parsed.error) },
        { status: 400 }
      );
    }

    const { order_id } = parsed.data;
    const settlementDb = tryCreateAdminClient(supabase);

    const result = await reconcileSinglePayment(settlementDb, order_id);

    return NextResponse.json({
      success: result.success,
      status: result.status,
      message: result.message,
    });
  } catch (error: unknown) {
    return NextResponse.json(
      { success: false, error: sanitizeApiError(error, "Internal server error") },
      { status: 500 }
    );
  }
}
