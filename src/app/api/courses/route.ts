import { NextResponse } from "next/server";
import { z } from "zod";
import {
  getAssignedClasses,
  getAssignedSubjects,
  requireRole,
  sanitizeApiError,
} from "@/lib/api-auth";
import { getBangladeshLocalDateString } from "@/lib/finance-utils";
import { isUuid } from "@/lib/validation";

export const dynamic = "force-dynamic";

const courseSchema = z.object({
  name: z.string().trim().min(2).max(120),
  code: z.string().trim().max(32).optional().nullable(),
  description: z.string().trim().max(500).optional().nullable(),
  admission_fee: z.number().min(0).default(0),
  monthly_fee: z.number().min(0).default(0),
  status: z.enum(["active", "inactive"]).default("active"),
  teacher_ids: z.array(z.string().uuid()).optional().default([]),
});

const enrollSchema = z.object({
  course_id: z.string().uuid(),
  student_id: z.string().uuid(),
  start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  fees_start_month: z.number().int().min(1).max(12).default(1),
});

const generateFeesSchema = z.object({
  course_id: z.string().uuid(),
  fee_kind: z.enum(["admission", "monthly"]).default("monthly"),
  year: z.coerce.number().int().min(2000).max(2100).optional(),
  month: z.coerce.number().int().min(1).max(12).optional().nullable(),
});

const saveAttendanceSchema = z.object({
  course_id: z.string().uuid(),
  att_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  records: z
    .array(
      z.object({
        student_id: z.string().uuid(),
        status: z.enum(["P", "A", "L", "LV"]),
      })
    )
    .min(1)
    .max(500),
});

const createExamSchema = z
  .object({
    course_id: z.string().uuid(),
    name: z.string().trim().min(2).max(120),
    exam_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
    full_marks: z.coerce.number().positive().max(1000).default(100),
    pass_marks: z.coerce.number().min(0).max(1000).default(33),
  })
  .refine((d) => d.pass_marks <= d.full_marks, {
    message: "Pass marks cannot exceed full marks",
  });

export async function GET(req: Request) {
  const auth = await requireRole(["super_admin", "admin", "class_teacher", "subject_teacher"]);
  if (auth instanceof NextResponse) return auth;

  const url = new URL(req.url);
  const view = url.searchParams.get("view") || "courses";
  const courseId = (url.searchParams.get("course_id") || "").trim();
  if (courseId && !isUuid(courseId)) {
    return NextResponse.json({ error: "Invalid course_id" }, { status: 400 });
  }
  const db = auth.supabase as unknown as { from: (t: string) => any }; // eslint-disable-line @typescript-eslint/no-explicit-any

  if (view === "enrollments") {
    if (auth.role === "class_teacher" || auth.role === "subject_teacher") {
      let allowedIds: string[] = [];
      if (auth.role === "class_teacher") {
        const { data: assigned, error: assignErr } = await getAssignedClasses(auth.supabase, auth.user.id);
        if (assignErr) {
          return NextResponse.json(
            { error: sanitizeApiError(assignErr, "Failed to verify class teacher permissions") },
            { status: 500 }
          );
        }
        if (assigned.length === 0) {
          return NextResponse.json({ success: true, enrollments: [] });
        }
        const pairSet = new Set(assigned.map((a) => `${a.class_id}:${a.section_id}`));
        const classIds = Array.from(new Set(assigned.map((a) => a.class_id)));
        const { data: stuRows, error: stuErr } = await auth.supabase
          .from("students")
          .select("id, class_id, section_id")
          .in("class_id", classIds);
        if (stuErr) {
          return NextResponse.json({ error: sanitizeApiError(stuErr, "Failed to verify students") }, { status: 500 });
        }
        allowedIds = (stuRows ?? [])
          .filter((s) => pairSet.has(`${s.class_id}:${s.section_id}`))
          .map((s) => s.id);
      } else {
        const { data: assigned, error: assignErr } = await getAssignedSubjects(auth.supabase, auth.user.id);
        if (assignErr) {
          return NextResponse.json(
            { error: sanitizeApiError(assignErr, "Failed to verify subject teacher permissions") },
            { status: 500 }
          );
        }
        if (assigned.length === 0) {
          return NextResponse.json({ success: true, enrollments: [] });
        }
        const classIds = Array.from(new Set(assigned.map((a) => a.class_id)));
        const { data: stuRows, error: stuErr } = await auth.supabase
          .from("students")
          .select("id, class_id, section_id")
          .in("class_id", classIds);
        if (stuErr) {
          return NextResponse.json({ error: sanitizeApiError(stuErr, "Failed to verify students") }, { status: 500 });
        }
        allowedIds = (stuRows ?? [])
          .filter((s) =>
            assigned.some(
              (a) => a.class_id === s.class_id && (a.section_id === null || a.section_id === s.section_id)
            )
          )
          .map((s) => s.id);
      }
      if (allowedIds.length === 0) {
        return NextResponse.json({ success: true, enrollments: [] });
      }

      let q = db
        .from("course_enrollments")
        .select("*, courses(name), students(name, student_id, roll)")
        .in("student_id", allowedIds)
        .order("created_at", { ascending: false });
      if (courseId) q = q.eq("course_id", courseId);
      const { data, error } = await q;
      if (error) return NextResponse.json({ error: sanitizeApiError(error, "Failed to load enrollments") }, { status: 500 });
      return NextResponse.json({ success: true, enrollments: data ?? [] });
    }

    let q = db
      .from("course_enrollments")
      .select("*, courses(name), students(name, student_id, roll, phone)")
      .order("created_at", { ascending: false });
    if (courseId) q = q.eq("course_id", courseId);
    const { data, error } = await q;
    if (error) return NextResponse.json({ error: sanitizeApiError(error, "Failed to load enrollments") }, { status: 500 });
    return NextResponse.json({ success: true, enrollments: data ?? [] });
  }

  if (view === "exams") {
    let q = db.from("course_exams").select("*, courses(name)").order("created_at", { ascending: false });
    if (courseId) q = q.eq("course_id", courseId);
    const { data, error } = await q;
    if (error) return NextResponse.json({ error: sanitizeApiError(error, "Failed to load course exams") }, { status: 500 });
    return NextResponse.json({ success: true, exams: data ?? [] });
  }

  const [coursesRes, enrollRes] = await Promise.all([
    db.from("courses").select("*, course_teachers(teacher_id, teachers(name))").order("name"),
    db.from("course_enrollments").select("course_id").eq("status", "active"),
  ]);
  if (coursesRes.error) {
    return NextResponse.json({ error: sanitizeApiError(coursesRes.error, "Failed to load courses") }, { status: 500 });
  }
  const counts: Record<string, number> = {};
  for (const e of (enrollRes.data ?? []) as Array<{ course_id: string }>) {
    counts[e.course_id] = (counts[e.course_id] || 0) + 1;
  }

  return NextResponse.json({
    success: true,
    courses: (coursesRes.data ?? []).map((c: { id: string }) => ({ ...c, active_students: counts[c.id] || 0 })),
  });
}

export async function POST(req: Request) {
  const auth = await requireRole(["super_admin", "admin"]);
  if (auth instanceof NextResponse) return auth;

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  const db = auth.supabase as unknown as { from: (t: string) => any }; // eslint-disable-line @typescript-eslint/no-explicit-any

  const action = String(body.action || "create_course");

  if (action === "enroll") {
    const parsed = enrollSchema.safeParse(body);
    if (!parsed.success) return NextResponse.json({ error: "Invalid enrollment payload" }, { status: 400 });
    const { data, error } = await db
      .from("course_enrollments")
      .upsert(parsed.data, { onConflict: "course_id,student_id" })
      .select("*")
      .single();
    if (error) return NextResponse.json({ error: sanitizeApiError(error, "Failed to enroll student") }, { status: 500 });
    return NextResponse.json({ success: true, enrollment: data }, { status: 201 });
  }

  if (action === "generate_fees") {
    const parsed = generateFeesSchema.safeParse(body);
    if (!parsed.success) return NextResponse.json({ error: "Invalid fee generation payload" }, { status: 400 });
    const todayBD = getBangladeshLocalDateString();
    const bdYear = Number.parseInt(todayBD.slice(0, 4), 10);
    const bdMonth = Number.parseInt(todayBD.slice(5, 7), 10);

    const courseId = parsed.data.course_id;
    const feeKind = parsed.data.fee_kind;
    const year = parsed.data.year ?? bdYear;
    const month = feeKind === "monthly" ? (parsed.data.month ?? bdMonth) : null;

    const { data: course, error: courseErr } = await db.from("courses").select("*").eq("id", courseId).maybeSingle();
    if (courseErr) return NextResponse.json({ error: sanitizeApiError(courseErr, "Failed to load course") }, { status: 500 });
    if (!course) return NextResponse.json({ error: "Course not found" }, { status: 404 });
    const amount = feeKind === "admission" ? Number(course.admission_fee || 0) : Number(course.monthly_fee || 0);
    if (amount <= 0) return NextResponse.json({ error: "Configured fee amount is 0" }, { status: 400 });

    const { data: enrollments, error: enrollErr } = await db
      .from("course_enrollments")
      .select("*")
      .eq("course_id", courseId)
      .eq("status", "active");
    if (enrollErr) return NextResponse.json({ error: sanitizeApiError(enrollErr, "Failed to load enrollments") }, { status: 500 });

    let created = 0;
    let skipped = 0;
    for (const en of (enrollments ?? []) as Array<{ id: string; student_id: string; fees_start_month: number }>) {
      if (month !== null && month < (en.fees_start_month || 1)) {
        skipped++;
        continue;
      }
      const { error } = await db.from("course_fee_dues").insert({
        enrollment_id: en.id,
        course_id: courseId,
        student_id: en.student_id,
        fee_kind: feeKind,
        month,
        year,
        amount,
        status: "due",
      });
      if (!error) created++;
      else if (error.code === "23505") skipped++;
      else return NextResponse.json({ error: sanitizeApiError(error, "Failed to generate course fees") }, { status: 500 });
    }
    return NextResponse.json({ success: true, created, skipped });
  }

  if (action === "save_attendance") {
    const parsed = saveAttendanceSchema.safeParse(body);
    if (!parsed.success) return NextResponse.json({ error: "Invalid course attendance payload" }, { status: 400 });
    const { course_id: courseId, att_date: attDate, records } = parsed.data;
    const todayBD = getBangladeshLocalDateString();
    if (attDate > todayBD) {
      return NextResponse.json({ error: "Cannot record course attendance for a future date" }, { status: 400 });
    }
    const rows = records.map((r) => ({
      course_id: courseId,
      student_id: r.student_id,
      att_date: attDate,
      status: r.status,
      marked_by: auth.synthetic ? null : auth.user.id,
    }));
    const { error } = await db
      .from("course_attendance")
      .upsert(rows, { onConflict: "course_id,student_id,att_date" });
    if (error) {
      return NextResponse.json({ error: sanitizeApiError(error, "Failed to save course attendance") }, { status: 500 });
    }
    return NextResponse.json({ success: true, saved: rows.length });
  }

  if (action === "create_exam") {
    const parsed = createExamSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid course exam payload" },
        { status: 400 }
      );
    }
    const { data, error } = await db
      .from("course_exams")
      .insert({
        course_id: parsed.data.course_id,
        name: parsed.data.name,
        exam_date: parsed.data.exam_date || null,
        full_marks: parsed.data.full_marks,
        pass_marks: parsed.data.pass_marks,
      })
      .select("*")
      .single();
    if (error) return NextResponse.json({ error: sanitizeApiError(error, "Failed to create course exam") }, { status: 500 });
    return NextResponse.json({ success: true, exam: data }, { status: 201 });
  }

  const parsed = courseSchema.safeParse({
    ...body,
    admission_fee: Number(body.admission_fee || 0),
    monthly_fee: Number(body.monthly_fee || 0),
  });
  if (!parsed.success) return NextResponse.json({ error: "Invalid course payload" }, { status: 400 });

  const { teacher_ids, ...courseFields } = parsed.data;
  const { data: created, error } = await db.from("courses").insert(courseFields).select("*").single();
  if (error) return NextResponse.json({ error: sanitizeApiError(error, "Failed to create course") }, { status: 500 });

  if (teacher_ids.length > 0 && created?.id) {
    const { error: teacherErr } = await db
      .from("course_teachers")
      .insert(teacher_ids.map((tid) => ({ course_id: created.id, teacher_id: tid })));
    if (teacherErr) {
      return NextResponse.json({ error: sanitizeApiError(teacherErr, "Course created but failed to assign teachers") }, { status: 500 });
    }
  }

  return NextResponse.json({ success: true, course: created }, { status: 201 });
}
