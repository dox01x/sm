import { NextResponse } from "next/server";
import { z } from "zod";
import { requireRole, sanitizeApiError } from "@/lib/api-auth";

export const dynamic = "force-dynamic";

const cancelSchema = z.object({
  id: z.string().uuid(),
  reason: z.string().trim().min(3, "A cancellation reason is required").max(500),
});

export async function POST(req: Request) {
  const auth = await requireRole(["super_admin", "admin"]);
  if (auth instanceof NextResponse) return auth;

  const parsed = cancelSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Certificate ID and cancellation reason are required." }, { status: 400 });
  }

  const db = auth.supabase as unknown as { from: (t: string) => any }; // eslint-disable-line @typescript-eslint/no-explicit-any
  const { data, error } = await db
    .from("issued_certificates")
    .update({
      revoked_at: new Date().toISOString(),
      revoke_reason: parsed.data.reason,
    })
    .eq("id", parsed.data.id)
    .is("revoked_at", null)
    .select("id, serial_number, certificate_type")
    .single();

  if (error || !data) {
    return NextResponse.json({ error: sanitizeApiError(error, "Certificate not found or already cancelled") }, { status: 400 });
  }

  await auth.supabase.rpc("write_activity_log" as never, {
    p_action: "CANCEL",
    p_module: "certificates",
    p_target_table: "issued_certificates",
    p_target_id: data.id,
    p_summary: `Cancelled ${data.certificate_type} certificate ${data.serial_number}. Reason: ${parsed.data.reason}`,
  } as never);

  return NextResponse.json({ success: true, certificate: data });
}
