import { NextResponse } from "next/server";
import { z } from "zod";
import { requireRole, sanitizeApiError } from "@/lib/api-auth";

export const dynamic = "force-dynamic";

const discountSchema = z
  .object({
    student_id: z.string().uuid(),
    fee_type_code: z.string().trim().min(1).max(60).default("all"),
    academic_year: z.string().trim().min(4).max(12),
    discount_type: z.enum(["fixed", "percentage"]),
    discount_value: z.number().finite().positive().max(99_999_999.99),
    reason: z.string().trim().min(3).max(400),
  })
  .refine((d) => d.discount_type !== "percentage" || d.discount_value <= 100, {
    message: "Percentage discount cannot exceed 100%",
    path: ["discount_value"],
  });

const cancelSchema = z.object({
  id: z.string().uuid(),
  cancel_reason: z.string().trim().min(3, "Cancellation reason must be at least 3 characters").max(400),
});

export async function GET() {
  const auth = await requireRole(["super_admin", "admin", "accountant"]);
  if (auth instanceof NextResponse) return auth;

  const db = auth.supabase as unknown as { from: (t: string) => any }; // eslint-disable-line @typescript-eslint/no-explicit-any
  const { data, error } = await db
    .from("student_fee_discounts")
    .select("*, students(name, roll, student_id, classes(name), sections(name))")
    .order("created_at", { ascending: false })
    .limit(500);

  if (error) return NextResponse.json({ error: sanitizeApiError(error, "Failed to load discounts") }, { status: 500 });
  return NextResponse.json({ success: true, discounts: data ?? [] });
}

export async function POST(req: Request) {
  const auth = await requireRole(["super_admin", "admin", "accountant"]);
  if (auth instanceof NextResponse) return auth;

  const parsed = discountSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid discount payload (reason is mandatory)" },
      { status: 400 }
    );
  }

  const db = auth.supabase as unknown as { from: (t: string) => any }; // eslint-disable-line @typescript-eslint/no-explicit-any
  const { data: profile } = await db.from("profiles").select("full_name").eq("id", auth.user.id).maybeSingle();

  const { data, error } = await db
    .from("student_fee_discounts")
    .insert({
      ...parsed.data,
      given_by: auth.synthetic ? null : auth.user.id,
      given_by_name: profile?.full_name || "Administrator",
      status: "active",
    })
    .select("*, students(name, roll, student_id, classes(name), sections(name))")
    .single();

  if (error) return NextResponse.json({ error: sanitizeApiError(error, "Failed to save discount") }, { status: 500 });
  return NextResponse.json({ success: true, discount: data }, { status: 201 });
}

export async function PATCH(req: Request) {
  const auth = await requireRole(["super_admin", "admin", "accountant"]);
  if (auth instanceof NextResponse) return auth;

  const parsed = cancelSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Cancellation reason is required" },
      { status: 400 }
    );
  }

  const db = auth.supabase as unknown as { from: (t: string) => any }; // eslint-disable-line @typescript-eslint/no-explicit-any
  const { data, error } = await db
    .from("student_fee_discounts")
    .update({
      status: "cancelled",
      cancel_reason: parsed.data.cancel_reason,
    })
    .eq("id", parsed.data.id)
    .eq("status", "active")
    .select("id")
    .maybeSingle();

  if (error) {
    return NextResponse.json({ error: sanitizeApiError(error, "Failed to cancel discount") }, { status: 500 });
  }
  if (!data) {
    return NextResponse.json({ error: "Active discount record not found" }, { status: 404 });
  }
  return NextResponse.json({ success: true });
}
