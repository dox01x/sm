import { NextResponse } from "next/server";
import type { PostgrestError } from "@supabase/supabase-js";
import { z } from "zod";
import { getAssignedClasses, requireRole, sanitizeApiError } from "@/lib/api-auth";
import { fetchAllPages } from "@/lib/supabase/fetch-all";
import { compareStudentRoll } from "@/lib/class-normalization";
import { isUuid } from "@/lib/validation";

export const dynamic = "force-dynamic";

const upsertSchema = z.object({
  student_id: z.string().uuid(),
  subject_id: z.string().uuid(),
  academic_year: z.string().trim().min(4).max(12),
  is_fourth_subject: z.boolean().default(true),
  assigned: z.boolean(),
});

export async function GET(req: Request) {
  const auth = await requireRole(["super_admin", "admin", "exam_controller", "class_teacher"]);
  if (auth instanceof NextResponse) return auth;

  const url = new URL(req.url);
  const classId = (url.searchParams.get("class_id") || "").trim();
  const year = (url.searchParams.get("academic_year") || String(new Date().getFullYear())).trim();
  if (!classId || !isUuid(classId)) {
    return NextResponse.json({ error: "Valid class_id UUID is required" }, { status: 400 });
  }

  let allowedSectionIds: Set<string> | null = null;
  if (auth.role === "class_teacher") {
    const { data: assigned, error: assignErr } = await getAssignedClasses(auth.supabase, auth.user.id);
    if (assignErr) {
      return NextResponse.json(
        { error: sanitizeApiError(assignErr, "Failed to verify class teacher permissions") },
        { status: 500 }
      );
    }
    const matching = assigned.filter((a) => a.class_id === classId);
    if (matching.length === 0) {
      return NextResponse.json({ error: "Forbidden: You are not assigned to this class" }, { status: 403 });
    }
    allowedSectionIds = new Set(matching.map((a) => a.section_id));
  }

  const db = auth.supabase as unknown as { from: (t: string) => any }; // eslint-disable-line @typescript-eslint/no-explicit-any
  const [studentsRes, subjectsRes] = await Promise.all([
    fetchAllPages<{ id: string; name: string; roll: string; student_id: string | null; section_id: string | null }>(
      (from, to) =>
        db
          .from("students")
          .select("id, name, roll, student_id, section_id")
          .eq("class_id", classId)
          .order("roll", { ascending: true })
          .order("id", { ascending: true })
          .range(from, to) as PromiseLike<{
          data: Array<{ id: string; name: string; roll: string; student_id: string | null; section_id: string | null }> | null;
          error: PostgrestError | null;
        }>
    ),
    db.from("subjects").select("id, name, is_optional").eq("class_id", classId).order("name"),
  ]);

  if (studentsRes.error || subjectsRes.error) {
    return NextResponse.json(
      { error: sanitizeApiError(studentsRes.error || subjectsRes.error, "Failed to load optional subjects") },
      { status: 500 }
    );
  }

  const scopedStudents = (studentsRes.data ?? [])
    .filter(
      (s) => !allowedSectionIds || (s.section_id && allowedSectionIds.has(s.section_id))
    )
    .sort((a, b) => compareStudentRoll(a.roll, b.roll));
  const optionalSubjects = ((subjectsRes.data ?? []) as Array<{ id: string; name: string; is_optional?: boolean }>).filter(
    (s) => s.is_optional !== false
  );
  const studentIds = scopedStudents.map((s) => s.id);
  const optionalSubjectIds = optionalSubjects.map((s) => s.id);

  if (studentIds.length === 0 || optionalSubjectIds.length === 0) {
    return NextResponse.json({
      success: true,
      students: scopedStudents,
      subjects: optionalSubjects,
      assignments: [],
      lockedPairs: [],
    });
  }

  const [assignedRes, marksRes, examAttRes] = await Promise.all([
    fetchAllPages<{ id: string; student_id: string; subject_id: string; is_fourth_subject: boolean }>((from, to) =>
      db
        .from("student_optional_subjects")
        .select("id, student_id, subject_id, is_fourth_subject")
        .eq("academic_year", year)
        .in("subject_id", optionalSubjectIds)
        .order("id", { ascending: true })
        .range(from, to) as PromiseLike<{
        data: Array<{ id: string; student_id: string; subject_id: string; is_fourth_subject: boolean }> | null;
        error: PostgrestError | null;
      }>
    ),
    fetchAllPages<{ student_id: string; subject_id: string }>((from, to) =>
      db
        .from("marks")
        .select("student_id, subject_id")
        .eq("academic_year", year)
        .in("subject_id", optionalSubjectIds)
        .order("id", { ascending: true })
        .range(from, to) as PromiseLike<{
        data: Array<{ student_id: string; subject_id: string }> | null;
        error: PostgrestError | null;
      }>
    ),
    fetchAllPages<{ student_id: string; subject_id: string }>((from, to) =>
      db
        .from("exam_attendance")
        .select("student_id, subject_id")
        .eq("class_id", classId)
        .in("subject_id", optionalSubjectIds)
        .order("id", { ascending: true })
        .range(from, to) as PromiseLike<{
        data: Array<{ student_id: string; subject_id: string }> | null;
        error: PostgrestError | null;
      }>
    ),
  ]);

  if (assignedRes.error || marksRes.error || examAttRes.error) {
    return NextResponse.json(
      {
        error: sanitizeApiError(
          assignedRes.error || marksRes.error || examAttRes.error,
          "Failed to load optional subject assignments"
        ),
      },
      { status: 500 }
    );
  }

  const studentIdSet = new Set(studentIds);
  const scopedAssignments = (assignedRes.data ?? []).filter((a) => studentIdSet.has(a.student_id));
  const lockedPairs = new Set<string>();
  for (const m of marksRes.data ?? []) {
    if (studentIdSet.has(m.student_id)) lockedPairs.add(`${m.student_id}:${m.subject_id}`);
  }
  for (const ea of examAttRes.data ?? []) {
    if (studentIdSet.has(ea.student_id)) lockedPairs.add(`${ea.student_id}:${ea.subject_id}`);
  }

  return NextResponse.json({
    success: true,
    students: scopedStudents,
    subjects: optionalSubjects,
    assignments: scopedAssignments,
    lockedPairs: Array.from(lockedPairs),
  });
}

export async function POST(req: Request) {
  const auth = await requireRole(["super_admin", "admin", "exam_controller"]);
  if (auth instanceof NextResponse) return auth;

  const parsed = upsertSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid optional subject payload" }, { status: 400 });
  }

  const { student_id, subject_id, academic_year, is_fourth_subject, assigned } = parsed.data;
  const db = auth.supabase as unknown as { from: (t: string) => any }; // eslint-disable-line @typescript-eslint/no-explicit-any

  if (!assigned) {
    const [marksRes, attRes] = await Promise.all([
      db.from("marks").select("id").eq("student_id", student_id).eq("subject_id", subject_id).eq("academic_year", academic_year).limit(1),
      db.from("exam_attendance").select("id").eq("student_id", student_id).eq("subject_id", subject_id).limit(1),
    ]);
    if ((marksRes.data?.length ?? 0) > 0 || (attRes.data?.length ?? 0) > 0) {
      return NextResponse.json(
        { error: "Cannot uncheck optional subject: exam marks or attendance already exist for this student." },
        { status: 409 }
      );
    }

    const { error } = await db
      .from("student_optional_subjects")
      .delete()
      .eq("student_id", student_id)
      .eq("subject_id", subject_id)
      .eq("academic_year", academic_year);
    if (error) return NextResponse.json({ error: sanitizeApiError(error, "Failed to remove optional subject") }, { status: 400 });
    return NextResponse.json({ success: true });
  }

  if (is_fourth_subject) {
    const { data: existingFourth } = await db
      .from("student_optional_subjects")
      .select("id, subject_id")
      .eq("student_id", student_id)
      .eq("academic_year", academic_year)
      .eq("is_fourth_subject", true)
      .maybeSingle();

    if (existingFourth && existingFourth.subject_id !== subject_id) {
      return NextResponse.json(
        { error: "A student cannot have more than one 4th subject in the same academic session. Uncheck the existing 4th subject first." },
        { status: 409 }
      );
    }
  }

  const { error } = await db
    .from("student_optional_subjects")
    .upsert(
      { student_id, subject_id, academic_year, is_fourth_subject },
      { onConflict: "student_id,subject_id,academic_year" }
    );
  if (error) return NextResponse.json({ error: sanitizeApiError(error, "Failed to assign optional subject") }, { status: 400 });
  return NextResponse.json({ success: true });
}
