import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAssignedClasses, requireRole, sanitizeApiError } from "@/lib/api-auth";
import { getDhakaDateString } from "@/lib/date-utils";
import { compareStudentRoll } from "@/lib/class-normalization";
import { isUuid } from "@/lib/validation";

export const dynamic = "force-dynamic";

const createLogSchema = z.object({
  student_id: z.string().uuid(),
  record_type: z.enum(["merit", "discipline", "health"]),
  severity: z.enum(["low", "normal", "high", "critical"]).default("normal"),
  title: z.string().trim().min(2).max(200),
  details: z.string().trim().min(2).max(2000),
  action_taken: z.string().trim().max(500).optional().default(""),
  record_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  guardian_notified: z.boolean().default(false),
});

interface DynamicDb {
  from: (table: string) => any; // eslint-disable-line @typescript-eslint/no-explicit-any
}

export async function GET(request: NextRequest) {
  try {
    const auth = await requireRole(["super_admin", "admin", "class_teacher"]);
    if (auth instanceof NextResponse) return auth;

    const { searchParams } = new URL(request.url);
    const studentId = searchParams.get("student_id")?.trim() || "";
    const type = searchParams.get("type")?.trim() || "";
    const db = auth.supabase as unknown as DynamicDb;

    let allowedStudentIds: string[] | null = null;
    if (auth.role === "class_teacher") {
      const { data: assigned, error: assignErr } = await getAssignedClasses(
        auth.supabase,
        auth.user.id
      );
      if (assignErr) {
        return NextResponse.json(
          { success: false, error: sanitizeApiError(assignErr, "Failed to verify class assignments") },
          { status: 500 }
        );
      }
      if (assigned.length === 0) {
        return NextResponse.json({ success: true, logs: [], students: [] });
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
      if (allowedStudentIds.length === 0) {
        return NextResponse.json({ success: true, logs: [], students: [] });
      }
      if (studentId && isUuid(studentId) && !allowedStudentIds.includes(studentId)) {
        return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 });
      }
    }

    let query = db
      .from("student_discipline_health_logs")
      .select("*, students(id, name, roll, phone, classes(name), sections(name))")
      .order("record_date", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(300);

    if (allowedStudentIds) {
      query = query.in("student_id", allowedStudentIds);
    }
    if (studentId && isUuid(studentId)) {
      query = query.eq("student_id", studentId);
    }
    if (type && ["merit", "discipline", "health"].includes(type)) {
      query = query.eq("record_type", type);
    }

    let studentsQuery = db
      .from("students")
      .select("id, name, roll, classes(name), sections(name)")
      .or("status.is.null,status.eq.active")
      .order("name")
      .limit(1000);
    if (allowedStudentIds) {
      studentsQuery = studentsQuery.in("id", allowedStudentIds);
    }

    const [logsRes, studentsRes] = await Promise.all([query, studentsQuery]);

    const firstErr = logsRes.error || studentsRes.error;
    if (firstErr) {
      return NextResponse.json(
        { success: false, error: sanitizeApiError(firstErr, "Failed to load student records") },
        { status: 500 }
      );
    }

    const sortedStudents = [...(studentsRes.data ?? [])].sort((a, b) =>
      compareStudentRoll((a as { roll?: string | null }).roll, (b as { roll?: string | null }).roll)
    );

    return NextResponse.json({
      success: true,
      logs: logsRes.data ?? [],
      students: sortedStudents,
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: sanitizeApiError(err, "Failed to load student records") },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await requireRole(["super_admin", "admin", "class_teacher"]);
    if (auth instanceof NextResponse) return auth;

    const parsed = createLogSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0]?.message || "Invalid record payload" },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const db = auth.supabase as unknown as DynamicDb;

    if (auth.role === "class_teacher") {
      const [{ data: assigned, error: assignErr }, { data: targetStudent, error: stuErr }] =
        await Promise.all([
          getAssignedClasses(auth.supabase, auth.user.id),
          auth.supabase
            .from("students")
            .select("id, class_id, section_id")
            .eq("id", d.student_id)
            .maybeSingle(),
        ]);
      if (assignErr || stuErr) {
        return NextResponse.json(
          { success: false, error: sanitizeApiError(assignErr || stuErr, "Failed to verify student scope") },
          { status: 500 }
        );
      }
      if (
        !targetStudent ||
        !assigned.some(
          (a) => a.class_id === targetStudent.class_id && a.section_id === targetStudent.section_id
        )
      ) {
        return NextResponse.json(
          { success: false, error: "Forbidden — student is outside your assigned class and section" },
          { status: 403 }
        );
      }
    }
    const { data: profile } = await db
      .from("profiles")
      .select("full_name")
      .eq("id", auth.user.id)
      .maybeSingle();

    const { data, error } = await db
      .from("student_discipline_health_logs")
      .insert({
        student_id: d.student_id,
        record_type: d.record_type,
        severity: d.severity,
        title: d.title,
        details: d.details,
        action_taken: d.action_taken,
        record_date: d.record_date || getDhakaDateString(),
        guardian_notified: d.guardian_notified,
        recorded_by: auth.synthetic ? null : auth.user.id,
        recorded_by_name: profile?.full_name || "Administrator",
      })
      .select("*, students(id, name, roll, phone, classes(name), sections(name))")
      .single();

    if (error) {
      return NextResponse.json(
        { success: false, error: sanitizeApiError(error, "Failed to save record") },
        { status: 500 }
      );
    }

    return NextResponse.json({ success: true, log: data }, { status: 201 });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: sanitizeApiError(err, "Failed to save record") },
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
      return NextResponse.json({ success: false, error: "Valid ID required" }, { status: 400 });
    }

    const db = auth.supabase as unknown as DynamicDb;
    const { error } = await db.from("student_discipline_health_logs").delete().eq("id", id);
    if (error) {
      return NextResponse.json(
        { success: false, error: sanitizeApiError(error, "Failed to delete record") },
        { status: 500 }
      );
    }
    return NextResponse.json({ success: true });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: sanitizeApiError(err, "Failed to delete record") },
      { status: 500 }
    );
  }
}
