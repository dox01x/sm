import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/api-auth";
import { isAcademicYear, isUuid } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const auth = await requireAuth();
    if (auth instanceof NextResponse) return auth;
    const { supabase } = auth;

    const { searchParams } = new URL(request.url);
    const examId = searchParams.get("exam_id");
    const subjectId = searchParams.get("subject_id");
    const academicYear = searchParams.get("academic_year");
    const studentId = searchParams.get("student_id");

    if (examId && !isUuid(examId)) {
      return NextResponse.json({ error: "Invalid exam_id" }, { status: 400 });
    }
    if (subjectId && !isUuid(subjectId)) {
      return NextResponse.json({ error: "Invalid subject_id" }, { status: 400 });
    }
    if (studentId && !isUuid(studentId)) {
      return NextResponse.json({ error: "Invalid student_id" }, { status: 400 });
    }
    if (academicYear && !isAcademicYear(academicYear)) {
      return NextResponse.json({ error: "Invalid academic_year" }, { status: 400 });
    }

    let query = supabase.from("marks").select("*, students(id, name, roll)");

    if (examId) query = query.eq("exam_id", examId);
    if (subjectId) query = query.eq("subject_id", subjectId);
    if (academicYear) query = query.eq("academic_year", academicYear);
    if (studentId) query = query.eq("student_id", studentId);

    const { data, error } = await query;
    if (error) {
      console.error("GET /api/marks failed:", error);
      return NextResponse.json({ error: "Failed to load marks" }, { status: 500 });
    }
    return NextResponse.json({ data });
  } catch (err: unknown) {
    console.error("GET /api/marks error:", err);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
