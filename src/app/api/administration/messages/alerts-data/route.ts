import { NextRequest, NextResponse } from "next/server";
import type { PostgrestError } from "@supabase/supabase-js";
import { getAssignedClasses, requireRole, sanitizeApiError } from "@/lib/api-auth";
import { getBangladeshLocalDateString } from "@/lib/finance-utils";
import { fetchAllPages } from "@/lib/supabase/fetch-all";
import { isStudentActive } from "@/lib/students/status";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await requireRole([
    "super_admin",
    "admin",
    "exam_controller",
    "class_teacher",
  ]);
  if (auth instanceof NextResponse) return auth;

  const classIdFilter = req.nextUrl.searchParams.get("class_id") || "all";
  const examIdFilter = req.nextUrl.searchParams.get("exam_id") || "all";
  const todayBD = getBangladeshLocalDateString();
  const thirtyDaysAgoBD = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Dhaka",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(Date.now() - 30 * 24 * 60 * 60 * 1000));

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = auth.supabase as unknown as { from: (t: string) => any };

  const canSeeAttendance = ["super_admin", "admin", "class_teacher"].includes(auth.role);
  const canSeeExams = ["super_admin", "admin", "exam_controller"].includes(auth.role);

  let assignedPairs: Set<string> | null = null;
  if (auth.role === "class_teacher") {
    const { data: assigned, error: assignErr } = await getAssignedClasses(auth.supabase, auth.user.id);
    if (assignErr) {
      return NextResponse.json(
        { success: false, error: sanitizeApiError(assignErr, "Failed to verify assigned classes") },
        { status: 500 }
      );
    }
    assignedPairs = new Set(assigned.map((a) => `${a.class_id}:${a.section_id}`));
  }

  const todayAbsences: Array<{
    student_id: string;
    student_name: string;
    roll: string | null;
    class_id: string;
    class_name: string;
    phone: string | null;
    already_sent_today: boolean;
  }> = [];

  const lowAttendance: Array<{
    student_id: string;
    student_name: string;
    roll: string | null;
    class_id: string;
    class_name: string;
    phone: string | null;
    attended: number;
    total: number;
    rate: number;
    already_sent_today: boolean;
  }> = [];

  if (canSeeAttendance) {
    const canonicalMonthKey = todayBD.slice(0, 7);
    const lowAttTag = `low_attendance:${canonicalMonthKey}`;

    type StudentJoin = {
      id: string;
      name: string;
      roll: string | null;
      phone: string | null;
      status?: string | null;
      class_id: string;
      section_id: string | null;
      classes?: { name?: string | null } | Array<{ name?: string | null }> | null;
    };

    type AttJoinRow = {
      student_id: string;
      status: string;
      students: StudentJoin | StudentJoin[] | null;
    };

    const [todayAttRes, recentAttRes, absLogsRes, lowLogsRes] = await Promise.all([
      auth.supabase
        .from("attendance_records")
        .select("student_id, status, students(id, name, roll, phone, status, class_id, section_id, classes(name))")
        .eq("att_date", todayBD)
        .in("status", ["A", "Absent", "absent", "ABSENT"])
        .limit(500),
      fetchAllPages<AttJoinRow>((from, to) =>
        auth.supabase
          .from("attendance_records")
          .select("student_id, status, students(id, name, roll, phone, status, class_id, section_id, classes(name))")
          .gte("att_date", thirtyDaysAgoBD)
          .lte("att_date", todayBD)
          .order("id", { ascending: true })
          .range(from, to) as unknown as PromiseLike<{
          data: AttJoinRow[] | null;
          error: PostgrestError | null;
        }>
      ),
      db
        .from("sms_logs")
        .select("student_id")
        .in("sms_type", ["absence", "absence_alert"])
        .eq("sent_date", todayBD),
      db
        .from("sms_logs")
        .select("student_id")
        .eq("sms_type", lowAttTag)
        .eq("sent_date", todayBD),
    ]);

    const sentAbsenceIds = new Set<string>(
      ((absLogsRes?.data || []) as Array<{ student_id?: string }>)
        .map((r) => r.student_id || "")
        .filter(Boolean)
    );
    const sentLowAttIds = new Set<string>(
      ((lowLogsRes?.data || []) as Array<{ student_id?: string }>)
        .map((r) => r.student_id || "")
        .filter(Boolean)
    );

    const seenAbsent = new Set<string>();
    for (const row of todayAttRes.data || []) {
      const s = (Array.isArray(row.students) ? row.students[0] : row.students) as StudentJoin | null;
      if (!s || seenAbsent.has(s.id) || !isStudentActive(s.status)) continue;
      if (assignedPairs && (!s.section_id || !assignedPairs.has(`${s.class_id}:${s.section_id}`))) {
        continue;
      }
      if (classIdFilter !== "all" && s.class_id !== classIdFilter) continue;
      seenAbsent.add(s.id);
      const cls = Array.isArray(s.classes) ? s.classes[0] : s.classes;
      todayAbsences.push({
        student_id: s.id,
        student_name: s.name,
        roll: s.roll,
        class_id: s.class_id,
        class_name: cls?.name || "Class",
        phone: s.phone,
        already_sent_today: sentAbsenceIds.has(s.id),
      });
    }

    const statsMap = new Map<
      string,
      { student: StudentJoin; attended: number; total: number }
    >();
    for (const row of recentAttRes.data || []) {
      const s = (Array.isArray(row.students) ? row.students[0] : row.students) as StudentJoin | null;
      if (!s || !isStudentActive(s.status)) continue;
      if (assignedPairs && (!s.section_id || !assignedPairs.has(`${s.class_id}:${s.section_id}`))) {
        continue;
      }
      if (classIdFilter !== "all" && s.class_id !== classIdFilter) continue;
      const st = String(row.status || "").trim().toUpperCase();
      if (st === "LV" || st === "LEAVE") continue;
      const cur = statsMap.get(s.id) || { student: s, attended: 0, total: 0 };
      cur.total += 1;
      if (st === "P" || st === "PRESENT" || st === "L" || st === "LATE") {
        cur.attended += 1;
      }
      statsMap.set(s.id, cur);
    }

    for (const { student, attended, total } of statsMap.values()) {
      if (total < 3) continue;
      const rate = Math.round((attended / total) * 100);
      if (rate < 75) {
        const cls = Array.isArray(student.classes) ? student.classes[0] : student.classes;
        lowAttendance.push({
          student_id: student.id,
          student_name: student.name,
          roll: student.roll,
          class_id: student.class_id,
          class_name: cls?.name || "Class",
          phone: student.phone,
          attended,
          total,
          rate,
          already_sent_today: sentLowAttIds.has(student.id),
        });
      }
    }
    lowAttendance.sort((a, b) => a.rate - b.rate);
  }

  let examDuties: Array<{
    id: string;
    exam_id: string | null;
    exam_name: string;
    exam_date: string;
    start_time: string;
    end_time: string;
    room_name: string;
    teacher_id: string;
    teacher_name: string;
    teacher_phone: string;
  }> = [];

  let publishedExams: Array<{
    id: string;
    name: string;
    term: number | null;
    is_published: boolean;
    result_count: number;
  }> = [];

  if (canSeeExams) {
    let dutyQuery = auth.supabase
      .from("exam_duties")
      .select("id, exam_id, exam_date, start_time, end_time, teacher_id, rooms(name), teachers(id, name, phone), exams(id, name)")
      .gte("exam_date", todayBD)
      .order("exam_date", { ascending: true })
      .order("start_time", { ascending: true })
      .limit(200);

    if (examIdFilter !== "all") {
      dutyQuery = dutyQuery.eq("exam_id", examIdFilter);
    }

    const [dutiesRes, examsRes] = await Promise.all([
      dutyQuery,
      auth.supabase
        .from("exams")
        .select("id, name, term, is_published")
        .eq("is_published", true)
        .order("created_at", { ascending: false })
        .limit(12),
    ]);

    examDuties = (dutiesRes.data || []).map((d) => {
      const room = Array.isArray(d.rooms) ? d.rooms[0] : d.rooms;
      const teacher = Array.isArray(d.teachers) ? d.teachers[0] : d.teachers;
      const exam = Array.isArray(d.exams) ? d.exams[0] : d.exams;
      return {
        id: d.id,
        exam_id: d.exam_id,
        exam_name: exam?.name || "Examination",
        exam_date: d.exam_date,
        start_time: d.start_time,
        end_time: d.end_time,
        room_name: room?.name || "Assigned Hall",
        teacher_id: d.teacher_id,
        teacher_name: teacher?.name || "Teacher",
        teacher_phone: teacher?.phone || "",
      };
    });

    const examsList = examsRes.data || [];
    if (examsList.length > 0) {
      const counts = await Promise.all(
        examsList.map((ex) =>
          auth.supabase
            .from("results")
            .select("id", { count: "exact", head: true })
            .eq("exam_id", ex.id)
        )
      );
      publishedExams = examsList.map((ex, i) => ({
        id: ex.id,
        name: ex.name,
        term: ex.term ?? null,
        is_published: Boolean(ex.is_published),
        result_count: Number(counts[i]?.count || 0),
      }));
    }
  }

  return NextResponse.json({
    success: true,
    todayDate: todayBD,
    todayAbsences,
    lowAttendance,
    examDuties,
    publishedExams,
  });
}
