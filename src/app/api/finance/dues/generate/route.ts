import { NextResponse } from "next/server";
import { z } from "zod";
import { requireRole, sanitizeApiError } from "@/lib/api-auth";

export const dynamic = "force-dynamic";

const generateSchema = z.object({
  class_id: z.string().uuid(),
  academic_year: z.string().trim().min(4).max(12),
  month: z.number().int().min(1).max(12).nullable().optional(),
  year: z.number().int().min(2020).max(2100),
  fee_type_code: z.string().trim().min(1).max(60),
});

export async function POST(req: Request) {
  const auth = await requireRole(["super_admin", "admin", "accountant"]);
  if (auth instanceof NextResponse) return auth;

  const parsed = generateSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid due generation request" }, { status: 400 });
  }

  const d = parsed.data;
  const { data, error } = await auth.supabase.rpc("generate_class_dues_atomic" as never, {
    p_class_id: d.class_id,
    p_academic_year: d.academic_year,
    p_month: d.month ?? null,
    p_year: d.year,
    p_fee_type_code: d.fee_type_code,
  } as never);

  if (error) {
    const status = error.code === "P0002" ? 404 : error.code === "22023" ? 400 : 500;
    const msg =
      error.code === "P0002"
        ? "Selected class was not found."
        : error.code === "22023"
          ? "No active fee structure found for this class, fee type, and academic year."
          : sanitizeApiError(error, "Due generation failed");
    return NextResponse.json({ error: msg }, { status });
  }

  return NextResponse.json({ success: true, result: data });
}
