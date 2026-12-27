import { NextResponse } from "next/server";
import { z } from "zod";
import { requireRole, sanitizeApiError } from "@/lib/api-auth";

export const dynamic = "force-dynamic";

const individualSchema = z.object({
  student_id: z.string().uuid(),
  target_year: z.string().trim().min(4).max(16),
  target_class_id: z.string().uuid(),
  target_section_id: z.string().uuid().optional().nullable(),
  new_roll: z.string().trim().min(1).max(20),
  copy_optional_subjects: z.boolean().default(true),
});

export async function POST(req: Request) {
  const auth = await requireRole(["super_admin", "admin"]);
  if (auth instanceof NextResponse) return auth;

  const parsed = individualSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid promotion payload" }, { status: 400 });
  }

  const d = parsed.data;
  const { data, error } = await auth.supabase.rpc("promote_individual_student_atomic" as never, {
    p_student_id: d.student_id,
    p_target_year: d.target_year,
    p_target_class_id: d.target_class_id,
    p_target_section_id: d.target_section_id || null,
    p_new_roll: d.new_roll,
    p_copy_optional_subjects: d.copy_optional_subjects,
  } as never);

  if (error) {
    if (error.code === "23505") {
      return NextResponse.json(
        { error: "That roll number is already assigned in the target class and section." },
        { status: 409 }
      );
    }
    if (error.code === "22023") {
      return NextResponse.json(
        { error: "Target class has no configured section. Please select or create a section first." },
        { status: 400 }
      );
    }
    return NextResponse.json({ error: sanitizeApiError(error, "Individual promotion failed") }, { status: 500 });
  }

  return NextResponse.json({ success: true, result: data });
}
