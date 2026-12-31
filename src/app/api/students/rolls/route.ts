import { NextResponse } from "next/server";
import { z } from "zod";
import { requireRole, sanitizeApiError } from "@/lib/api-auth";

export const dynamic = "force-dynamic";

const reorderSchema = z.object({
  class_id: z.string().uuid(),
  section_id: z.string().uuid().optional().nullable(),
  rolls: z.array(
    z.object({
      student_id: z.string().uuid(),
      roll: z.string().trim().min(1).max(20),
    })
  ).min(1).max(500),
});

export async function POST(req: Request) {
  const auth = await requireRole(["super_admin", "admin"]);
  if (auth instanceof NextResponse) return auth;

  const parsed = reorderSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid roll reorder payload" }, { status: 400 });
  }

  const { class_id, section_id, rolls } = parsed.data;
  const uniqueRolls = new Set(rolls.map((r) => r.roll));
  if (uniqueRolls.size !== rolls.length) {
    return NextResponse.json({ error: "Duplicate roll numbers detected in the list." }, { status: 400 });
  }

  const { data, error } = await auth.supabase.rpc("reorder_class_rolls_atomic" as never, {
    p_class_id: class_id,
    p_section_id: section_id || null,
    p_rolls: rolls,
  } as never);

  if (error) {
    return NextResponse.json({ error: sanitizeApiError(error, "Failed to reorder rolls") }, { status: 500 });
  }

  return NextResponse.json({ success: true, updated: data });
}
