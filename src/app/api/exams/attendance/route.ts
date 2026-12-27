import { NextResponse } from "next/server";
import type { PostgrestError } from "@supabase/supabase-js";
import { z } from "zod";
import { getAssignedClasses, requireRole, sanitizeApiError } from "@/lib/api-auth";
import { fetchAllPages } from "@/lib/supabase/fetch-all";
import { isUuid } from "@/lib/validation";

export const dynamic = "force-dynamic";

const attSchema = z.object({
  exam_id: z.string().uuid(),
  class_id: z.string().uuid(),
  subject_id: z.string().uuid(),
  exam_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
  allow_published_override: z.boolean().optional(),
  records: z
    .array(
      z.object({
        student_id: z.string().uuid(),
        status: z.enum(["present", "absent", "expelled"]),
      })
    )
    .min(1, "At least one attendance record is required")
    .max(2000, "Too many attendance records in one request"),
});

export async function GET(req: Request) {
  const auth = await requireRole(["super_admin", "admin", "exam_controller", "class_teacher"]);
  if (auth instanceof NextResponse) return auth;

  const url = new URL(req.url);
  const examId = (url.searchParams.get("exam_id") || "").trim();
  const subjectId = (url.searchParams.get("subject_id") || "").trim();
  const classId = (url.searchParams.get("class_id") || "").trim();
  if (!examId) return NextResponse.json({ success: true, records: [] });

  if (!isUuid(examId) || (subjectId && !isUuid(subjectId)) || (classId && !isUuid(classId))) {
    return NextResponse.json({ error: "Invalid exam_id, subject_id, or class_id" }, { status: 400 });
  }

  let allowedStudentIds: Set<string> | null = null;
  let assignedClassIds: string[] | null = null;
  if (auth.role === "class_teacher") {
    const { data: assigned, error: assignErr } = await getAssignedClasses(auth.supabase, auth.user.id);
    if (assignErr) {
      return NextResponse.json(
        { error: sanitizeApiError(assignErr, "Failed to verify class teacher permissions") },
        { status: 500 }
      );
    }
    if (assigned.length === 0) {
      return NextResponse.json({ success: true, records: [] });
    }
    if (classId && !assigned.some((a) => a.class_id === classId)) {
      return NextResponse.json({ error: "Forbidden: Not assigned to this class" }, { status: 403 });
    }
    const scopedPairs = classId ? assigned.filter((a) => a.class_id === classId) : assigned;
    assignedClassIds = Array.from(new Set(scopedPairs.map((a) => a.class_id)));
    const pairSet = new Set(scopedPairs.map((a) => `${a.class_id}::${a.section_id}`));
    const stuRes = await fetchAllPages<{ id: string; class_id: string; section_id: string | null }>(
      (from, to) =>
        auth.supabase
          .from("students")
          .select("id, class_id, section_id")
          .in("class_id", assignedClassIds!)
          .order("id", { ascending: true })
          .range(from, to) as unknown as PromiseLike<{
          data: Array<{ id: string; class_id: string; section_id: string | null }> | null;
          error: PostgrestError | null;
        }>
    );
    if (stuRes.error) {
      return NextResponse.json(
        { error: sanitizeApiError(stuRes.error, "Failed to scope students") },
        { status: 500 }
      );
    }
    allowedStudentIds = new Set(
      (stuRes.data ?? [])
        .filter((s) => s.section_id && pairSet.has(`${s.class_id}::${s.section_id}`))
        .map((s) => s.id)
    );
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = auth.supabase as unknown as { from: (t: string) => any };
  const { data, error } = await fetchAllPages<Record<string, unknown>>((from, to) => {
    let query = db
      .from("exam_attendance")
      .select("id, exam_id, class_id, subject_id, student_id, exam_date, status")
      .eq("exam_id", examId)
      .order("id", { ascending: true })
      .range(from, to);
    if (subjectId) query = query.eq("subject_id", subjectId);
    if (classId) query = query.eq("class_id", classId);
    else if (assignedClassIds && assignedClassIds.length > 0) {
      query = query.in("class_id", assignedClassIds);
    }
    return query as PromiseLike<{
      data: Record<string, unknown>[] | null;
      error: PostgrestError | null;
    }>;
  });

  if (error) {
    return NextResponse.json(
      { error: sanitizeApiError(error, "Failed to load exam attendance") },
      { status: 500 }
    );
  }
  const records = allowedStudentIds
    ? (data ?? []).filter((r) => allowedStudentIds!.has(String(r.student_id || "")))
    : (data ?? []);
  return NextResponse.json({ success: true, records });
}

export async function POST(req: Request) {
  const auth = await requireRole(["super_admin", "admin", "exam_controller", "class_teacher"]);
  if (auth instanceof NextResponse) return auth;

  const parsed = attSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid exam attendance payload" }, { status: 400 });
  }

  const d = parsed.data;

  // 1. Verify exam existence & published lock + subject class ownership
  const [examRes, subjectRes] = await Promise.all([
    auth.supabase
      .from("exams")
      .select("id, is_published")
      .eq("id", d.exam_id)
      .maybeSingle(),
    auth.supabase
      .from("subjects")
      .select("id, class_id")
      .eq("id", d.subject_id)
      .maybeSingle(),
  ]);

  if (examRes.error) {
    return NextResponse.json(
      { error: sanitizeApiError(examRes.error, "Failed to verify examination status") },
      { status: 500 }
    );
  }
  if (!examRes.data) {
    return NextResponse.json({ error: "Examination not found" }, { status: 404 });
  }
  if (examRes.data.is_published) {
    if (auth.role === "class_teacher") {
      return NextResponse.json(
        {
          error: "This examination is published and locked. Ask an administrator to unlock it for recheck.",
          code: "EXAM_PUBLISHED_LOCKED",
        },
        { status: 403 }
      );
    }
    if (!d.allow_published_override) {
      return NextResponse.json(
        {
          error: "This examination is published and locked. Unlock for recheck before changing attendance.",
          code: "EXAM_PUBLISHED_LOCKED",
        },
        { status: 409 }
      );
    }
  }

  if (subjectRes.error) {
    return NextResponse.json(
      { error: sanitizeApiError(subjectRes.error, "Failed to verify subject") },
      { status: 500 }
    );
  }
  if (!subjectRes.data || subjectRes.data.class_id !== d.class_id) {
    return NextResponse.json(
      { error: "Selected subject does not belong to the chosen class" },
      { status: 400 }
    );
  }

  // 2. Deduplicate records by student_id (last entry wins; prevents Postgres 21000 conflict error)
  const dedupedMap = new Map<string, "present" | "absent" | "expelled">();
  for (const rec of d.records) {
    dedupedMap.set(rec.student_id, rec.status);
  }
  const uniqueStudentIds = Array.from(dedupedMap.keys());

  // 3. Verify all student_ids belong to d.class_id (and class_teacher's assigned (class_id, section_id))
  let assignedPairSet: Set<string> | null = null;
  if (auth.role === "class_teacher") {
    const { data: assigned, error: assignErr } = await getAssignedClasses(auth.supabase, auth.user.id);
    if (assignErr) {
      return NextResponse.json(
        { error: sanitizeApiError(assignErr, "Failed to verify class teacher permissions") },
        { status: 500 }
      );
    }
    if (!assigned.some((a) => a.class_id === d.class_id)) {
      return NextResponse.json({ error: "Forbidden: Not assigned to this class" }, { status: 403 });
    }
    assignedPairSet = new Set(assigned.map((a) => `${a.class_id}::${a.section_id}`));
  }

  const verifiedStudents = new Map<string, { class_id: string; section_id: string | null }>();
  for (let i = 0; i < uniqueStudentIds.length; i += 200) {
    const chunk = uniqueStudentIds.slice(i, i + 200);
    const { data: stuRows, error: stuErr } = await auth.supabase
      .from("students")
      .select("id, class_id, section_id")
      .in("id", chunk);
    if (stuErr) {
      return NextResponse.json(
        { error: sanitizeApiError(stuErr, "Failed to verify students") },
        { status: 500 }
      );
    }
    for (const s of stuRows ?? []) {
      verifiedStudents.set(s.id, { class_id: s.class_id, section_id: s.section_id });
    }
  }

  for (const sid of uniqueStudentIds) {
    const stu = verifiedStudents.get(sid);
    if (!stu || stu.class_id !== d.class_id) {
      return NextResponse.json(
        { error: "One or more students do not belong to the selected class" },
        { status: 400 }
      );
    }
    if (assignedPairSet && (!stu.section_id || !assignedPairSet.has(`${stu.class_id}::${stu.section_id}`))) {
      return NextResponse.json(
        { error: "Forbidden: Not assigned to one or more students' sections" },
        { status: 403 }
      );
    }
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = auth.supabase as unknown as { from: (t: string) => any };
  const rows = uniqueStudentIds.map((student_id) => ({
    exam_id: d.exam_id,
    class_id: d.class_id,
    subject_id: d.subject_id,
    student_id,
    exam_date: d.exam_date || null,
    status: dedupedMap.get(student_id)!,
    marked_by: auth.synthetic ? null : auth.user.id,
  }));

  const { error } = await db
    .from("exam_attendance")
    .upsert(rows, { onConflict: "exam_id,subject_id,student_id" });
  if (error) {
    return NextResponse.json(
      { error: sanitizeApiError(error, "Failed to save exam attendance") },
      { status: 500 }
    );
  }
  return NextResponse.json({ success: true, saved: rows.length });
}
