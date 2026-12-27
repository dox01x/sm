import { NextResponse } from "next/server";
import { requireRole, sanitizeApiError } from "@/lib/api-auth";
import { isUuid } from "@/lib/validation";
import {
  computeClassExamMeritList,
  FINAL_RESULT_ID,
} from "@/lib/certificates-merit-engine";

export const dynamic = "force-dynamic";

interface IssuedMeritRow {
  student_id: string | null;
  serial_number: string;
  metadata?: { exam_id?: string | null } | null;
  revoked_at: string | null;
}

export async function GET(req: Request) {
  const auth = await requireRole(["super_admin", "admin", "exam_controller"]);
  if (auth instanceof NextResponse) return auth;

  const url = new URL(req.url);
  const examId = (url.searchParams.get("exam_id") || "").trim();
  const classId = (url.searchParams.get("class_id") || "").trim();
  const sectionId = (url.searchParams.get("section_id") || "").trim();
  const academicYear = (url.searchParams.get("academic_year") || "").trim();
  const topParam = Number.parseInt(url.searchParams.get("top") || "10", 10);
  const topLimit = Number.isFinite(topParam) ? Math.max(1, Math.min(topParam, 50)) : 10;

  if (!examId || (examId !== FINAL_RESULT_ID && !isUuid(examId))) {
    return NextResponse.json({ error: "Valid exam_id is required" }, { status: 400 });
  }
  if (!classId || !isUuid(classId)) {
    return NextResponse.json({ error: "Valid class_id is required" }, { status: 400 });
  }
  if (sectionId && sectionId !== "ALL" && !isUuid(sectionId)) {
    return NextResponse.json({ error: "Invalid section_id" }, { status: 400 });
  }

  try {
    const db = auth.supabase as unknown as { from: (t: string) => any }; // eslint-disable-line @typescript-eslint/no-explicit-any

    const { examName, academicYear: resolvedYear, entries } =
      await computeClassExamMeritList({
        db,
        examId,
        classId,
        sectionId: sectionId || null,
        academicYear: academicYear || null,
      });

    const passingEntries = entries.filter((e) => e.passed && e.gpa > 0);
    if (passingEntries.length === 0) {
      return NextResponse.json({
        success: true,
        exam_name: examName,
        academic_year: resolvedYear,
        candidates: [],
      });
    }

    const topSlice = passingEntries.slice(0, topLimit);
    const studentIds = topSlice.map((e) => e.student_id);

    const { data: existingMerit } = await db
      .from("issued_certificates")
      .select("student_id, serial_number, metadata, revoked_at")
      .eq("certificate_type", "MERIT")
      .is("revoked_at", null)
      .in("student_id", studentIds);

    const existingByStudent = new Map<string, string>();
    for (const row of (existingMerit ?? []) as IssuedMeritRow[]) {
      if (row.student_id && row.metadata?.exam_id === examId) {
        existingByStudent.set(row.student_id, row.serial_number);
      }
    }

    const candidates = topSlice.map((entry) => ({
      student_id: entry.student_id,
      student_code: entry.student_code,
      student_name: entry.student_name,
      roll: entry.roll,
      gender: entry.gender,
      father_name: entry.father_name,
      mother_name: entry.mother_name,
      class_name: entry.class_name,
      section_name: entry.section_name,
      academic_year: entry.academic_year,
      merit_position: entry.merit_position,
      total_marks: entry.total_marks,
      total_full_marks: entry.total_full_marks,
      percentage: entry.percentage,
      gpa: entry.gpa,
      grade: entry.grade,
      already_issued_serial: existingByStudent.get(entry.student_id) ?? null,
    }));

    return NextResponse.json({
      success: true,
      exam_name: examName,
      academic_year: resolvedYear,
      candidates,
    });
  } catch (err) {
    return NextResponse.json(
      { error: sanitizeApiError(err, "Failed to evaluate merit candidates") },
      { status: 500 }
    );
  }
}
