import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  getAssignedClasses,
  getAssignedSubjects,
  requireRole,
  sanitizeApiError,
} from "@/lib/api-auth";
import { getDhakaDateString } from "@/lib/date-utils";
import { compareStudentRoll } from "@/lib/class-normalization";
import { sortByEnglishName } from "@/lib/utils";
import { isUuid } from "@/lib/validation";

export const dynamic = "force-dynamic";

const createHifzLogSchema = z.object({
  student_id: z.string().uuid(),
  teacher_id: z.string().uuid().optional().nullable(),
  log_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  track_type: z.enum(["hifz", "nazera", "qaida"]).default("hifz"),
  para_number: z.number().int().min(1).max(30).optional().nullable(),
  surah_name: z.string().trim().max(120).optional().default(""),
  sabaq: z.string().trim().max(300).optional().default(""),
  sabqi: z.string().trim().max(300).optional().default(""),
  amukhta: z.string().trim().max(300).optional().default(""),
  lines_memorized: z.number().int().min(0).max(500).default(0),
  quality_rating: z.enum(["excellent", "good", "needs_practice"]).default("good"),
  completed_paras: z.number().int().min(0).max(30).default(0),
  remarks: z.string().trim().max(500).optional().default(""),
});

interface DynamicDb {
  from: (table: string) => any; // eslint-disable-line @typescript-eslint/no-explicit-any
}

export async function GET(request: NextRequest) {
  try {
    const auth = await requireRole([
      "super_admin",
      "admin",
      "class_teacher",
      "subject_teacher",
    ]);
    if (auth instanceof NextResponse) return auth;

    const { searchParams } = new URL(request.url);
    const studentId = searchParams.get("student_id")?.trim() || "";
    const track = searchParams.get("track")?.trim() || "";
    const db = auth.supabase as unknown as DynamicDb;

    let allowedStudentIds: string[] | null = null;
    if (auth.role === "class_teacher" || auth.role === "subject_teacher") {
      if (auth.role === "class_teacher") {
        const { data: assigned, error: assignErr } = await getAssignedClasses(
          auth.supabase,
          auth.user.id
        );
        if (assignErr) {
          return NextResponse.json(
            { success: false, error: sanitizeApiError(assignErr, "Failed to verify teacher scope") },
            { status: 500 }
          );
        }
        if (assigned.length === 0) {
          return NextResponse.json({ success: true, logs: [], students: [], teachers: [] });
        }
        const pairSet = new Set(assigned.map((a) => `${a.class_id}:${a.section_id}`));
        const classIds = Array.from(new Set(assigned.map((a) => a.class_id)));
        const { data: scopedStudents, error: scopedErr } = await auth.supabase
          .from("students")
          .select("id, class_id, section_id")
          .in("class_id", classIds);
        if (scopedErr) {
          return NextResponse.json(
            { success: false, error: sanitizeApiError(scopedErr, "Failed to load assigned students") },
            { status: 500 }
          );
        }
        allowedStudentIds = (scopedStudents ?? [])
          .filter((s) => pairSet.has(`${s.class_id}:${s.section_id}`))
          .map((s) => s.id);
      } else {
        const { data: assigned, error: assignErr } = await getAssignedSubjects(
          auth.supabase,
          auth.user.id
        );
        if (assignErr) {
          return NextResponse.json(
            { success: false, error: sanitizeApiError(assignErr, "Failed to verify teacher scope") },
            { status: 500 }
          );
        }
        if (assigned.length === 0) {
          return NextResponse.json({ success: true, logs: [], students: [], teachers: [] });
        }
        const classIds = Array.from(new Set(assigned.map((a) => a.class_id)));
        const { data: scopedStudents, error: scopedErr } = await auth.supabase
          .from("students")
          .select("id, class_id, section_id")
          .in("class_id", classIds);
        if (scopedErr) {
          return NextResponse.json(
            { success: false, error: sanitizeApiError(scopedErr, "Failed to load assigned students") },
            { status: 500 }
          );
        }
        allowedStudentIds = (scopedStudents ?? [])
          .filter((s) =>
            assigned.some(
              (a) => a.class_id === s.class_id && (a.section_id === null || a.section_id === s.section_id)
            )
          )
          .map((s) => s.id);
      }

      if (!allowedStudentIds || allowedStudentIds.length === 0) {
        return NextResponse.json({ success: true, logs: [], students: [], teachers: [] });
      }
      if (studentId && isUuid(studentId) && !allowedStudentIds.includes(studentId)) {
        return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 });
      }
    }

    let logsQuery = db
      .from("hifz_progress_logs")
      .select(
        "*, students(id, name, roll, programme, classes(name), sections(name)), teachers(id, name)"
      )
      .order("log_date", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(300);

    if (allowedStudentIds) {
      logsQuery = logsQuery.in("student_id", allowedStudentIds);
    }
    if (studentId && isUuid(studentId)) {
      logsQuery = logsQuery.eq("student_id", studentId);
    }
    if (track && ["hifz", "nazera", "qaida"].includes(track)) {
      logsQuery = logsQuery.eq("track_type", track);
    }

    let studentsQuery = db
      .from("students")
      .select("id, name, roll, programme, classes(name), sections(name)")
      .or("status.is.null,status.eq.active")
      .order("name")
      .limit(1000);
    if (allowedStudentIds) {
      studentsQuery = studentsQuery.in("id", allowedStudentIds);
    }

    const [logsRes, studentsRes, teachersRes] = await Promise.all([
      logsQuery,
      studentsQuery,
      db.from("teachers").select("id, name, designation").order("name"),
    ]);

    const firstErr = logsRes.error || studentsRes.error || teachersRes.error;
    if (firstErr) {
      return NextResponse.json(
        { success: false, error: sanitizeApiError(firstErr, "Failed to load Hifz progress logs") },
        { status: 500 }
      );
    }

    const sortedStudents = [...(studentsRes.data ?? [])].sort((a, b) =>
      compareStudentRoll((a as { roll?: string | null }).roll, (b as { roll?: string | null }).roll)
    );
    const sortedTeachers = sortByEnglishName(
      (teachersRes.data ?? []) as Array<{ id: string; name: string; designation?: string | null }>
    );

    return NextResponse.json({
      success: true,
      logs: logsRes.data ?? [],
      students: sortedStudents,
      teachers: sortedTeachers,
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: sanitizeApiError(err, "Failed to load Hifz progress logs") },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await requireRole([
      "super_admin",
      "admin",
      "class_teacher",
      "subject_teacher",
    ]);
    if (auth instanceof NextResponse) return auth;

    const parsed = createHifzLogSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0]?.message || "Invalid Hifz log payload" },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const db = auth.supabase as unknown as DynamicDb;

    if (auth.role === "class_teacher" || auth.role === "subject_teacher") {
      const { data: targetStudent, error: stuErr } = await auth.supabase
        .from("students")
        .select("id, class_id, section_id")
        .eq("id", d.student_id)
        .maybeSingle();
      if (stuErr) {
        return NextResponse.json(
          { success: false, error: sanitizeApiError(stuErr, "Failed to verify student scope") },
          { status: 500 }
        );
      }
      if (!targetStudent) {
        return NextResponse.json({ success: false, error: "Student not found" }, { status: 404 });
      }

      if (auth.role === "class_teacher") {
        const { data: assigned, error: assignErr } = await getAssignedClasses(
          auth.supabase,
          auth.user.id
        );
        if (assignErr) {
          return NextResponse.json(
            { success: false, error: sanitizeApiError(assignErr, "Failed to verify teacher scope") },
            { status: 500 }
          );
        }
        const ok = assigned.some(
          (a) => a.class_id === targetStudent.class_id && a.section_id === targetStudent.section_id
        );
        if (!ok) {
          return NextResponse.json(
            { success: false, error: "Forbidden — student is outside your assigned class and section" },
            { status: 403 }
          );
        }
      } else {
        const { data: assigned, error: assignErr } = await getAssignedSubjects(
          auth.supabase,
          auth.user.id
        );
        if (assignErr) {
          return NextResponse.json(
            { success: false, error: sanitizeApiError(assignErr, "Failed to verify teacher scope") },
            { status: 500 }
          );
        }
        const ok = assigned.some(
          (a) =>
            a.class_id === targetStudent.class_id &&
            (a.section_id === null || a.section_id === targetStudent.section_id)
        );
        if (!ok) {
          return NextResponse.json(
            { success: false, error: "Forbidden — student is outside your assigned classes" },
            { status: 403 }
          );
        }
      }
    }
    const { data, error } = await db
      .from("hifz_progress_logs")
      .insert({
        student_id: d.student_id,
        teacher_id: d.teacher_id || null,
        log_date: d.log_date || getDhakaDateString(),
        track_type: d.track_type,
        para_number: d.para_number ?? null,
        surah_name: d.surah_name,
        sabaq: d.sabaq,
        sabqi: d.sabqi,
        amukhta: d.amukhta,
        lines_memorized: d.lines_memorized,
        quality_rating: d.quality_rating,
        completed_paras: d.completed_paras,
        remarks: d.remarks,
        recorded_by: auth.synthetic ? null : auth.user.id,
      })
      .select(
        "*, students(id, name, roll, programme, classes(name), sections(name)), teachers(id, name)"
      )
      .single();

    if (error) {
      return NextResponse.json(
        { success: false, error: sanitizeApiError(error, "Failed to save Hifz progress entry") },
        { status: 500 }
      );
    }

    return NextResponse.json({ success: true, log: data }, { status: 201 });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: sanitizeApiError(err, "Failed to save Hifz progress entry") },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const auth = await requireRole(["super_admin", "admin"]);
    if (auth instanceof NextResponse) return auth;

    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id")?.trim() || "";
    if (!isUuid(id)) {
      return NextResponse.json({ success: false, error: "Valid log ID required" }, { status: 400 });
    }

    const db = auth.supabase as unknown as DynamicDb;
    const { error } = await db.from("hifz_progress_logs").delete().eq("id", id);
    if (error) {
      return NextResponse.json(
        { success: false, error: sanitizeApiError(error, "Failed to delete entry") },
        { status: 500 }
      );
    }
    return NextResponse.json({ success: true });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: sanitizeApiError(err, "Failed to delete entry") },
      { status: 500 }
    );
  }
}
