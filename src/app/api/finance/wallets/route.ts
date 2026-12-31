import { NextResponse } from "next/server";
import { z } from "zod";
import { requireRole, sanitizeApiError } from "@/lib/api-auth";
import { getBangladeshLocalDateString } from "@/lib/finance-utils";

export const dynamic = "force-dynamic";

const transferSchema = z.object({
  from_wallet: z.enum(["cash", "bkash", "nagad", "bank", "other"]),
  to_wallet: z.enum(["cash", "bkash", "nagad", "bank", "other"]),
  amount: z.number().finite().positive().max(99_999_999.99),
  transfer_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  reference: z.string().trim().max(120).optional().nullable(),
  note: z.string().trim().max(400).optional().nullable(),
});

export async function GET() {
  const auth = await requireRole(["super_admin", "admin", "accountant"]);
  if (auth instanceof NextResponse) return auth;

  const { data, error } = await auth.supabase.rpc("get_wallet_balances" as never);
  if (error) {
    return NextResponse.json({ error: sanitizeApiError(error, "Failed to compute wallet balances") }, { status: 500 });
  }

  const db = auth.supabase as unknown as { from: (t: string) => any }; // eslint-disable-line @typescript-eslint/no-explicit-any
  const { data: transfers } = await db
    .from("wallet_transfers")
    .select("*")
    .order("transfer_date", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(50);

  return NextResponse.json({ success: true, ...(data as object), transfers: transfers ?? [] });
}

export async function POST(req: Request) {
  const auth = await requireRole(["super_admin", "admin", "accountant"]);
  if (auth instanceof NextResponse) return auth;

  const parsed = transferSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid transfer details" }, { status: 400 });
  }

  const d = parsed.data;
  if (d.from_wallet === d.to_wallet) {
    return NextResponse.json({ error: "Source and destination wallets must be different" }, { status: 400 });
  }

  const { data, error } = await auth.supabase.rpc("move_wallet_money_atomic" as never, {
    p_from_wallet: d.from_wallet,
    p_to_wallet: d.to_wallet,
    p_amount: d.amount,
    p_transfer_date: d.transfer_date || getBangladeshLocalDateString(),
    p_reference: d.reference || null,
    p_note: d.note || null,
  } as never);

  if (error) {
    const status = error.code === "22023" ? 409 : 400;
    const msg =
      error.code === "22023"
        ? "Daily cash register is locked for this date. Unlock it before recording a transfer."
        : sanitizeApiError(error, "Transfer failed");
    return NextResponse.json({ error: msg }, { status });
  }

  return NextResponse.json({ success: true, transfer: data }, { status: 201 });
}
