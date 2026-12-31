import { NextResponse } from "next/server";
import { z } from "zod";
import { getAssignedClasses, requireRole, sanitizeApiError } from "@/lib/api-auth";

export const dynamic = "force-dynamic";

const leaveCreateSchema = z
  .object({
    person_type: z.enum(["student", "teacher", "staff"]),
    student_id: z.string().uuid().optional().nullable(),
    teacher_id: z.string().uuid().optional().nullable(),
    staff_id: z.string().uuid().optional().nullable(),
    start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    reason: z.string().trim().min(2).max(500),
  })
  .superRefine((d, ctx) => {
    if (d.person_type === "student" && !d.student_id) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "student_id is required for student leave", path: ["student_id"] });
    }
    if (d.person_type === "teacher" && !d.teacher_id) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "teacher_id is required for teacher leave", path: ["teacher_id"] });
    }
    if (d.person_type === "staff" && !d.staff_id) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "staff_id is required for staff leave", path: ["staff_id"] });
    }
  });

const leaveActionSchema = z.object({
  id: z.string().uuid(),
  action: z.enum(["approve", "reject", "cancel"]),
  cancel_reason: z.string().trim().max(500).optional(),
});

export async function GET() {
  const auth = await requireRole(["super_admin", "admin", "class_teacher", "subject_teacher"]);
  if (auth instanceof NextResponse) return auth;

  const db = auth.supabase as unknown as { from: (t: string) => any }; // eslint-disable-line @typescript-eslint/no-explicit-any

  if (auth.role === "subject_teacher") {
    return NextResponse.json({ success: true, leaves: [] });
  }

  if (auth.role === "class_teacher") {
    const { data: assigned, error: assignErr } = await getAssignedClasses(auth.supabase, auth.user.id);
    if (assignErr) {
      return NextResponse.json(
        { error: sanitizeApiError(assignErr, "Failed to verify class teacher permissions") },
        { status: 500 }
      );
    }
    if (assigned.length === 0) {
      return NextResponse.json({ success: true, leaves: [] });
    }

    const pairSet = new Set(assigned.map((a) => `${a.class_id}:${a.section_id}`));
    const classIds = Array.from(new Set(assigned.map((a) => a.class_id)));
    const { data: scopedStudents, error: stuErr } = await auth.supabase
      .from("students")
      .select("id, class_id, section_id")
      .in("class_id", classIds);
    if (stuErr) {
      return NextResponse.json(
        { error: sanitizeApiError(stuErr, "Failed to verify assigned students") },
        { status: 500 }
      );
    }

    const allowedIds = (scopedStudents ?? [])
      .filter((s) => pairSet.has(`${s.class_id}:${s.section_id}`))
      .map((s) => s.id);
    if (allowedIds.length === 0) {
      return NextResponse.json({ success: true, leaves: [] });
    }

    const { data, error } = await db
      .from("leave_requests")
      .select("*, students(name, roll, student_id)")
      .eq("person_type", "student")
      .in("student_id", allowedIds)
      .order("created_at", { ascending: false })
      .limit(200);

    if (error) {
      return NextResponse.json({ error: sanitizeApiError(error, "Failed to load leaves") }, { status: 500 });
    }
    return NextResponse.json({ success: true, leaves: data ?? [] });
  }

  const { data, error } = await db
    .from("leave_requests")
    .select("*, students(name, roll, student_id), teachers(name), staffs(name)")
    .order("created_at", { ascending: false })
    .limit(200);

  if (error) {
    return NextResponse.json({ error: sanitizeApiError(error, "Failed to load leaves") }, { status: 500 });
  }
  return NextResponse.json({ success: true, leaves: data ?? [] });
}

export async function POST(req: Request) {
  const auth = await requireRole(["super_admin", "admin", "class_teacher", "subject_teacher"]);
  if (auth instanceof NextResponse) return auth;

  if (auth.role === "subject_teacher") {
    return NextResponse.json(
      { error: "Subject teachers should submit leave requests through administration office." },
      { status: 403 }
    );
  }

  const parsed = leaveCreateSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid leave request fields" },
      { status: 400 }
    );
  }
  const d = parsed.data;
  if (d.end_date < d.start_date) {
    return NextResponse.json({ error: "End date must be on or after start date" }, { status: 400 });
  }

  if (auth.role === "class_teacher") {
    if (d.person_type !== "student" || !d.student_id) {
      return NextResponse.json(
        { error: "Forbidden: Class teachers can only submit leave requests for their assigned students." },
        { status: 403 }
      );
    }
    const { data: assigned, error: assignErr } = await getAssignedClasses(auth.supabase, auth.user.id);
    if (assignErr) {
      return NextResponse.json(
        { error: sanitizeApiError(assignErr, "Failed to verify class teacher permissions") },
        { status: 500 }
      );
    }
    if (assigned.length === 0) {
      return NextResponse.json(
        { error: "Forbidden: No class assignments found for your account." },
        { status: 403 }
      );
    }
    const pairSet = new Set(assigned.map((a) => `${a.class_id}:${a.section_id}`));
    const { data: stu, error: stuErr } = await auth.supabase
      .from("students")
      .select("id, class_id, section_id")
      .eq("id", d.student_id)
      .maybeSingle();
    if (stuErr) {
      return NextResponse.json(
        { error: sanitizeApiError(stuErr, "Failed to verify student record") },
        { status: 500 }
      );
    }
    if (!stu || !pairSet.has(`${stu.class_id}:${stu.section_id}`)) {
      return NextResponse.json(
        { error: "Forbidden: You are not assigned to this student's class and section." },
        { status: 403 }
      );
    }
  }

  const msDiff = Date.parse(d.end_date) - Date.parse(d.start_date);
  const daysCount = Math.max(1, Math.round(msDiff / 86_400_000) + 1);

  const db = auth.supabase as unknown as { from: (t: string) => any }; // eslint-disable-line @typescript-eslint/no-explicit-any
  const { data, error } = await db
    .from("leave_requests")
    .insert({
      person_type: d.person_type,
      student_id: d.person_type === "student" ? d.student_id : null,
      teacher_id: d.person_type === "teacher" ? d.teacher_id : null,
      staff_id: d.person_type === "staff" ? d.staff_id : null,
      start_date: d.start_date,
      end_date: d.end_date,
      days_count: daysCount,
      reason: d.reason,
      status: "pending",
    })
    .select("*")
    .single();

  if (error) {
    return NextResponse.json({ error: sanitizeApiError(error, "Failed to create leave request") }, { status: 500 });
  }
  return NextResponse.json({ success: true, leave: data }, { status: 201 });
}

export async function PATCH(req: Request) {
  const auth = await requireRole(["super_admin", "admin"]);
  if (auth instanceof NextResponse) return auth;

  const parsed = leaveActionSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid leave action payload" }, { status: 400 });
  }

  const { id, action, cancel_reason } = parsed.data;
  if (action === "approve" || action === "cancel") {
    if (action === "cancel" && !cancel_reason?.trim()) {
      return NextResponse.json({ error: "Cancellation reason is required" }, { status: 400 });
    }
    const { data, error } = await auth.supabase.rpc("sync_leave_to_attendance_atomic" as never, {
      p_leave_id: id,
      p_action: action,
      p_cancel_reason: cancel_reason?.trim() || null,
    } as never);
    if (error) {
      const status = error.code === "P0002" ? 404 : error.code === "22023" ? 400 : 500;
      const msg =
        error.code === "P0002"
          ? "Leave request not found"
          : error.code === "22023"
            ? "Cancellation reason is required"
            : sanitizeApiError(error, "Leave update failed");
      return NextResponse.json({ error: msg }, { status });
    }
    return NextResponse.json({ success: true, data });
  }

  // Only pending leave requests can be rejected; approved leaves must be cancelled to unlock attendance
  const db = auth.supabase as unknown as { from: (t: string) => any }; // eslint-disable-line @typescript-eslint/no-explicit-any
  const { data: updated, error } = await db
    .from("leave_requests")
    .update({ status: "rejected" })
    .eq("id", id)
    .eq("status", "pending")
    .select("id")
    .maybeSingle();
  if (error) {
    return NextResponse.json({ error: sanitizeApiError(error, "Failed to reject leave") }, { status: 500 });
  }
  if (!updated) {
    return NextResponse.json(
      { error: "Only pending leave requests can be rejected. Use Cancel for approved leaves." },
      { status: 409 }
    );
  }
  return NextResponse.json({ success: true });
}
