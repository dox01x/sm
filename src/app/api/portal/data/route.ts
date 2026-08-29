import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { PORTAL_SESSION_COOKIE, verifyPortalSessionToken } from "@/lib/portal-session";

export async function GET(request: NextRequest) {
  try {
    // Identity is derived ONLY from the signed HttpOnly session cookie.
    // Client-supplied student ids (query params) are ignored to prevent IDOR.
    const studentId = verifyPortalSessionToken(
      request.cookies.get(PORTAL_SESSION_COOKIE)?.value
    );

    if (!studentId) {
      return NextResponse.json({ error: "Student session not found or expired." }, { status: 401 });
    }

    let supabase: any;
    try {
      supabase = createAdminClient();
    } catch {
      supabase = await createServerSupabaseClient();
    }

    // 1. Fetch Student Details
    const { data: student, error: sErr } = await supabase
      .from("students")
      .select("*, classes(id, name), sections(id, name)")
      .eq("id", studentId)
      .single();

    if (sErr || !student) {
      return NextResponse.json({ error: "Student record not found." }, { status: 404 });
    }

    // 2. Fetch School Info
    const { data: schoolInfo } = await supabase.from("school_info").select("*").maybeSingle();

    // 3. Fetch ONLY Published Exams
    const { data: publishedExams } = await supabase
      .from("exams")
      .select("*")
      .eq("is_published", true)
      .order("created_at", { ascending: false });

    const publishedExamIds = (publishedExams || []).map((e: any) => e.id);

    // 4. Fetch Marks for Published Exams
    let marks: any[] = [];
    if (publishedExamIds.length > 0) {
      const { data: marksData } = await supabase
        .from("marks")
        .select("*, subjects(id, name, full_marks, pass_marks, has_theory, has_mcq, has_practical), exams(id, name, exam_type, term)")
        .eq("student_id", studentId)
        .in("exam_id", publishedExamIds);
      marks = marksData || [];
    }

    // 5. Fetch Summary Results for Published Exams
    let results: any[] = [];
    if (publishedExamIds.length > 0) {
      const { data: resultsData } = await supabase
        .from("results")
        .select("*, exams(id, name, exam_type, term)")
        .eq("student_id", studentId)
        .in("exam_id", publishedExamIds)
        .order("created_at", { ascending: false });
      results = resultsData || [];
    }

    // 6. Fetch Attendance Records for this Student
    const { data: attendanceRecords } = await supabase
      .from("attendance_records")
      .select("*")
      .eq("student_id", studentId)
      .order("att_date", { ascending: false })
      .limit(60);

    const totalDays = (attendanceRecords || []).length;
    const isRecordPresent = (s?: string) => {
      const v = (s || "").toLowerCase().trim();
      return v === "p" || v === "present" || v === "late" || v === "l";
    };
    const isRecordAbsent = (s?: string) => {
      const v = (s || "").toLowerCase().trim();
      return v === "a" || v === "absent";
    };
    const presentDays = (attendanceRecords || []).filter((a: any) => isRecordPresent(a.status)).length;
    const absentDays = (attendanceRecords || []).filter((a: any) => isRecordAbsent(a.status)).length;
    const attendanceRate = totalDays > 0 ? Math.round((presentDays / totalDays) * 1000) / 10 : 0;

    // 7. Fetch Tuition Payments & Fee Structure
    const { data: tuitionPayments } = await supabase
      .from("tuition_payments")
      .select("*")
      .eq("student_id", studentId)
      .order("payment_date", { ascending: false });

    // Filter out voided payments
    const validPayments = (tuitionPayments || []).filter((p: any) => {
      if (p.status === "void") return false;
      if (typeof p.note === "string" && p.note.startsWith("[VOIDED")) return false;
      return true;
    });

    const { data: feeStructures } = await supabase
      .from("fee_structure")
      .select("*")
      .eq("class_name", (student.classes as any)?.name || "")
      .eq("is_active", true);

    // 8. Fetch Notices for Students / Parents
    const { data: notices } = await supabase
      .from("notices")
      .select("*")
      .eq("is_published", true)
      .in("audience", ["all", "students", "parents"])
      .order("created_at", { ascending: false })
      .limit(10);

    return NextResponse.json({
      success: true,
      student,
      schoolInfo,
      publishedExams: publishedExams || [],
      marks,
      results,
      attendance: {
        summary: {
          totalDays,
          presentDays,
          absentDays,
          attendanceRate,
        },
        records: attendanceRecords || [],
      },
      finance: {
        payments: validPayments,
        feeStructures: feeStructures || [],
      },
      notices: notices || [],
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to load portal data";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
