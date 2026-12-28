import { NextRequest, NextResponse } from "next/server";
import type { PostgrestError } from "@supabase/supabase-js";
import { getAssignedClasses, requireRole, sanitizeApiError } from "@/lib/api-auth";
import { fetchAllPages } from "@/lib/supabase/fetch-all";
import { isUuid } from "@/lib/validation";
import {
  extractRelName,
  loadAdmitEligibilityBatch,
  type AdmitStudentRow,
} from "@/lib/exams/admit-card-server";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const auth = await requireRole([
      "super_admin",
      "admin",
      "exam_controller",
      "accountant",
      "class_teacher",
    ]);
    if (auth instanceof NextResponse) return auth;

    const { searchParams } = new URL(request.url);
    const examId = searchParams.get("exam_id")?.trim() || "";
    const classId = searchParams.get("class_id")?.trim() || "";
    const sectionId = searchParams.get("section_id")?.trim() || "";
    const studentId = searchParams.get("student_id")?.trim() || "";
    const academicYearParam = searchParams.get("academic_year")?.trim() || null;

    if (!examId || !isUuid(examId)) {
      return NextResponse.json(
        { success: false, error: "A valid exam_id is required" },
        { status: 400 }
      );
    }
    if (classId && classId !== "all" && !isUuid(classId)) {
      return NextResponse.json(
        { success: false, error: "Invalid class_id" },
        { status: 400 }
      );
    }
    if (sectionId && sectionId !== "all" && !isUuid(sectionId)) {
      return NextResponse.json(
        { success: false, error: "Invalid section_id" },
        { status: 400 }
      );
    }
    if (studentId && !isUuid(studentId)) {
      return NextResponse.json(
        { success: false, error: "Invalid student_id" },
        { status: 400 }
      );
    }

    const db = auth.supabase;

    let assignedPairs: Set<string> | null = null;
    if (auth.role === "class_teacher") {
      const { data: assigned, error: assignErr } = await getAssignedClasses(
        db,
        auth.user.id
      );
      if (assignErr) {
        return NextResponse.json(
          {
            success: false,
            error: sanitizeApiError(assignErr, "Failed to verify assigned classes"),
          },
          { status: 500 }
        );
      }
      assignedPairs = new Set(
        assigned.map((a) => `${a.class_id}:${a.section_id}`)
      );
      if (assignedPairs.size === 0) {
        return NextResponse.json({
          success: true,
          data: {
            exam: null,
            academic_year: academicYearParam || String(new Date().getFullYear()),
            students: [],
            summary: { total: 0, paid: 0, override_approved: 0, pending_override: 0, blocked: 0 },
          },
        });
      }
    }

    const studentsRes = await fetchAllPages<AdmitStudentRow>((from, to) => {
      let q = db
        .from("students")
        .select(
          "id, student_id, name, roll, class_id, section_id, father_name, mother_name, date_of_birth, group_name, photo_url, status, classes(id, name), sections(id, name)"
        )
        .order("roll", { ascending: true })
        .order("id", { ascending: true });

      if (studentId) q = q.eq("id", studentId);
      if (classId && classId !== "all") q = q.eq("class_id", classId);
      if (sectionId && sectionId !== "all") q = q.eq("section_id", sectionId);

      return q.range(from, to) as unknown as PromiseLike<{
        data: AdmitStudentRow[] | null;
        error: PostgrestError | null;
      }>;
    });

    if (studentsRes.error) {
      return NextResponse.json(
        {
          success: false,
          error: sanitizeApiError(studentsRes.error, "Failed to load students"),
        },
        { status: 500 }
      );
    }

    const activeStudents = (studentsRes.data || []).filter((s) => {
      const st = (s.status || "active").toLowerCase();
      if (st === "transferred" || st === "graduated" || st === "archived" || st === "inactive") {
        return false;
      }
      if (assignedPairs) {
        return assignedPairs.has(`${s.class_id}:${s.section_id ?? ""}`);
      }
      return true;
    });

    // Natural numeric roll sort
    activeStudents.sort((a, b) => {
      const cnA = extractRelName(a.classes) || "";
      const cnB = extractRelName(b.classes) || "";
      if (cnA !== cnB) return cnA.localeCompare(cnB);
      const rA = Number.parseInt(String(a.roll || "0"), 10);
      const rB = Number.parseInt(String(b.roll || "0"), 10);
      if (Number.isFinite(rA) && Number.isFinite(rB) && rA !== rB) return rA - rB;
      return String(a.roll || "").localeCompare(String(b.roll || ""));
    });

    const [{ exam, academicYear, eligibilityByStudentId, overrideTableMissing }, schedRes] =
      await Promise.all([
        loadAdmitEligibilityBatch({
          supabase: db,
          examId,
          students: activeStudents,
          academicYearOverride: academicYearParam,
        }),
        db
          .from("exam_schedules")
          .select("class_id")
          .eq("exam_id", examId),
      ]);

    if (!exam) {
      return NextResponse.json(
        { success: false, error: "Examination not found" },
        { status: 404 }
      );
    }

    const scheduleCountByClass: Record<string, number> = {};
    for (const row of schedRes.data || []) {
      if (row.class_id) {
        scheduleCountByClass[row.class_id] =
          (scheduleCountByClass[row.class_id] || 0) + 1;
      }
    }

    let paid = 0;
    let overrideApproved = 0;
    let pendingOverride = 0;
    let blocked = 0;

    const rows = activeStudents.map((st) => {
      const elig = eligibilityByStudentId.get(st.id);
      if (elig?.isFeePaid) paid += 1;
      else if (elig?.overrideStatus === "approved") overrideApproved += 1;
      else {
        blocked += 1;
        if (elig?.overrideStatus === "pending") pendingOverride += 1;
      }

      return {
        id: st.id,
        student_id: st.student_id,
        name: st.name,
        roll: st.roll,
        class_id: st.class_id,
        class_name: extractRelName(st.classes) || "—",
        section_id: st.section_id,
        section_name: extractRelName(st.sections) || null,
        father_name: st.father_name,
        mother_name: st.mother_name,
        date_of_birth: st.date_of_birth,
        group_name: st.group_name,
        photo_url: st.photo_url,
        schedule_count: scheduleCountByClass[st.class_id] || 0,
        eligibility: elig ?? null,
      };
    });

    return NextResponse.json({
      success: true,
      data: {
        exam,
        academic_year: academicYear,
        override_table_missing: overrideTableMissing,
        students: rows,
        summary: {
          total: rows.length,
          paid,
          override_approved: overrideApproved,
          pending_override: pendingOverride,
          blocked,
        },
      },
    });
  } catch (err: unknown) {
    return NextResponse.json(
      {
        success: false,
        error: sanitizeApiError(err, "Failed to evaluate admit card eligibility"),
      },
      { status: 500 }
    );
  }
}
