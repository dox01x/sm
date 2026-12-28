import "./harness/bootstrap";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { getHarnessState } from "./harness/bootstrap";
import {
  loadAppModule,
  makeNextRequest,
  nextUniqueTestIp,
  resetHarness,
  setActiveActor,
} from "./harness/request";
import type { MockHarnessState } from "./harness/mock-supabase";
import { maybeRunStandalone, registerE2ETest } from "./harness/runner";
import type { Student, Subject } from "@/lib/database.types";

const SUITE = "t2-academic-workflows";

const ADMIN_ID = "11111111-0000-4000-8000-000000000001";
const EXAM_CTRL_ID = "11111111-0000-4000-8000-000000000002";
const TEACHER_6A_ID = "11111111-0000-4000-8000-000000000003";

const CLASS_8_ID = "22222222-0000-4000-8000-000000000008";
const CLASS_9_ID = "22222222-0000-4000-8000-000000000009";
const CLASS_10_ID = "22222222-0000-4000-8000-000000000010";
const CLASS_EXAMINEE_ID = "22222222-0000-4000-8000-000000000011";

const SEC_8A_ID = "33333333-0000-4000-8000-000000000001";
const SEC_9_BOYS_ID = "33333333-0000-4000-8000-000000000002";
const SEC_9_GIRLS_ID = "33333333-0000-4000-8000-000000000003";
const SEC_EX_ID = "33333333-0000-4000-8000-000000000004";

const STU_1_ID = "44444444-0000-4000-8000-000000000001";
const STU_2_ID = "44444444-0000-4000-8000-000000000002";
const STU_10_ID = "44444444-0000-4000-8000-000000000003";
const STU_EX_ID = "44444444-0000-4000-8000-000000000004";

const SUB_MATH_ID = "55555555-0000-4000-8000-000000000001";
const SUB_PHY_ID = "55555555-0000-4000-8000-000000000002";
const SUB_NO_MCQ_ID = "55555555-0000-4000-8000-000000000003";

const EXAM_1_ID = "66666666-0000-4000-8000-000000000001";
const EXAM_SCALED_ID = "66666666-0000-4000-8000-000000000002";

const TEACHER_1_ID = "77777777-0000-4000-8000-000000000001";
const TEACHER_2_ID = "77777777-0000-4000-8000-000000000002";
const ROOM_1_ID = "88888888-0000-4000-8000-000000000001";
const ROOM_2_ID = "88888888-0000-4000-8000-000000000002";
const ROUTINE_1_ID = "99999999-0000-4000-8000-000000000001";

function installPromotionRpcs(state: MockHarnessState): void {
  state.rpcHandlers.preview_yearly_promotion = (_args, st) => {
    const students = st.tables.students ?? [];
    const currentYear = String(st.tables.school_info?.[0]?.current_academic_year || "2026");
    return {
      data: {
        current_academic_year: currentYear,
        total_students: students.length,
        to_promote: students.filter((s) => s.class_id === CLASS_8_ID).length,
        to_examinee: students.filter((s) => s.class_id === CLASS_10_ID).length,
        to_archive: students.filter((s) => s.class_id === CLASS_EXAMINEE_ID).length,
      },
      error: null,
    };
  };

  state.rpcHandlers.perform_yearly_promotion = (args, st) => {
    const school = st.tables.school_info?.[0];
    const fromYear = String(school?.current_academic_year || "2026");
    const targetYear = String(args?.p_target_year || Number(fromYear) + 1);
    const logs = (st.tables.promotion_logs ??= []);
    if (logs.some((l) => l.academic_year_from === fromYear && !l.undone_at)) {
      return {
        data: null,
        error: { message: `Yearly promotion for ${fromYear} has already completed.` },
      };
    }

    const students = st.tables.students ?? [];
    const snapshot = JSON.parse(JSON.stringify(students)) as Array<Record<string, unknown>>;
    let promoted = 0;
    let newExaminee = 0;
    let archived = 0;
    const remaining: Array<Record<string, unknown>> = [];

    for (const s of students) {
      if (s.class_id === CLASS_EXAMINEE_ID) {
        (st.tables.archived_students ??= []).push({
          id: crypto.randomUUID(),
          original_student_id: s.id,
          name: s.name,
          roll: s.roll,
          residence_type: s.residence_type ?? "non_residential",
          marks_snapshot: (st.tables.marks ?? []).filter((m) => m.student_id === s.id),
          academic_year: fromYear,
        });
        archived++;
        continue;
      }
      if (s.class_id === CLASS_10_ID) {
        s.class_id = CLASS_EXAMINEE_ID;
        s.section_id = SEC_EX_ID;
        newExaminee++;
      } else if (s.class_id === CLASS_8_ID) {
        s.class_id = CLASS_9_ID;
        s.section_id = s.gender === "female" ? SEC_9_GIRLS_ID : SEC_9_BOYS_ID;
        promoted++;
      }
      remaining.push(s);
    }
    st.tables.students = remaining;
    if (school) school.current_academic_year = targetYear;

    const logId = crypto.randomUUID();
    logs.push({
      id: logId,
      academic_year_from: fromYear,
      academic_year_to: targetYear,
      snapshot,
      performed_at: new Date().toISOString(),
      undone_at: null,
    });

    return {
      data: {
        promoted,
        archived,
        new_examinee: newExaminee,
        academic_year_from: fromYear,
        academic_year_to: targetYear,
        promotion_log_id: logId,
      },
      error: null,
    };
  };

  state.rpcHandlers.undo_yearly_promotion = (args, st) => {
    const logId = String(args?.p_log_id || "");
    const logs = st.tables.promotion_logs ?? [];
    const log = logs.find((l) => l.id === logId);
    if (!log) {
      return { data: null, error: { message: "Promotion log not found" } };
    }
    if (log.undone_at) {
      return { data: null, error: { message: "This promotion has already been undone" } };
    }
    const performedAtMs = new Date(String(log.performed_at)).getTime();
    if (Date.now() - performedAtMs > 24 * 60 * 60 * 1000) {
      return { data: null, error: { message: "24-hour undo window expired" } };
    }
    const snap = JSON.parse(JSON.stringify(log.snapshot ?? [])) as Array<Record<string, unknown>>;
    st.tables.students = snap;
    log.undone_at = new Date().toISOString();
    if (st.tables.school_info?.[0]) {
      st.tables.school_info[0].current_academic_year = log.academic_year_from;
    }
    return {
      data: {
        restored: snap.length,
        academic_year_restored: log.academic_year_from,
      },
      error: null,
    };
  };
}

async function seedAcademicWorld(): Promise<MockHarnessState> {
  const state = await resetHarness({
    tables: {
      school_info: [
        {
          id: "school-1",
          name: "Academic Model School",
          address: "Dhaka",
          phone: "01700000000",
          current_academic_year: "2026",
          gender_split_class_id: CLASS_9_ID,
        },
      ],
      classes: [
        { id: CLASS_8_ID, name: "Class 8", numeric_value: 8 },
        { id: CLASS_9_ID, name: "Class 9", numeric_value: 9 },
        { id: CLASS_10_ID, name: "Class 10", numeric_value: 10 },
        { id: CLASS_EXAMINEE_ID, name: "Examinee", numeric_value: 11 },
      ],
      sections: [
        { id: SEC_8A_ID, name: "A", class_id: CLASS_8_ID },
        { id: SEC_9_BOYS_ID, name: "Boys", class_id: CLASS_9_ID },
        { id: SEC_9_GIRLS_ID, name: "Girls", class_id: CLASS_9_ID },
        { id: SEC_EX_ID, name: "Batch", class_id: CLASS_EXAMINEE_ID },
      ],
      students: [
        {
          id: STU_1_ID,
          student_id: "STU-10",
          roll: "10",
          name: "Tariqul Islam",
          phone: "01711111111",
          class_id: CLASS_8_ID,
          section_id: SEC_8A_ID,
          gender: "male",
          residence_type: "non_residential",
        },
        {
          id: STU_2_ID,
          student_id: "STU-02",
          roll: "2",
          name: "Nusrat Jahan",
          phone: "01722222222",
          class_id: CLASS_8_ID,
          section_id: SEC_8A_ID,
          gender: "female",
          residence_type: "non_residential",
        },
        {
          id: STU_10_ID,
          student_id: "STU-100",
          roll: "1",
          name: "Hasan Mahmud",
          phone: "01733333333",
          class_id: CLASS_10_ID,
          section_id: SEC_8A_ID,
          gender: "male",
          residence_type: "residential",
        },
        {
          id: STU_EX_ID,
          student_id: "STU-EX1",
          roll: "1",
          name: "Ex Candidate",
          phone: "01744444444",
          class_id: CLASS_EXAMINEE_ID,
          section_id: SEC_EX_ID,
          gender: "male",
          residence_type: "residential",
        },
      ],
      subjects: [
        {
          id: SUB_MATH_ID,
          name: "Mathematics",
          class_id: CLASS_8_ID,
          full_marks: 100,
          pass_marks: 33,
          theory_marks: 70,
          mcq_marks: 30,
          practical_marks: 0,
          has_theory: true,
          has_mcq: true,
          has_practical: false,
        },
        {
          id: SUB_PHY_ID,
          name: "Physics",
          class_id: CLASS_8_ID,
          full_marks: 100,
          pass_marks: 33,
          theory_marks: 80,
          mcq_marks: 20,
          practical_marks: 0,
          has_theory: true,
          has_mcq: true,
          has_practical: false,
        },
        {
          id: SUB_NO_MCQ_ID,
          name: "Bangla Essay",
          class_id: CLASS_8_ID,
          full_marks: 100,
          pass_marks: 33,
          theory_marks: 100,
          mcq_marks: 0,
          practical_marks: 0,
          has_theory: true,
          has_mcq: false,
          has_practical: false,
        },
      ],
      exams: [
        { id: EXAM_1_ID, name: "Midterm 2026", exam_type: "semester", term: "1", is_published: false },
        { id: EXAM_SCALED_ID, name: "Class Test 2026", exam_type: "mct", term: "1", is_published: false },
      ],
      exam_subject_config: [
        { id: "esc-1", exam_id: EXAM_SCALED_ID, subject_id: SUB_PHY_ID, full_marks: 50 },
      ],
      marks: [
        {
          id: "mark-ex",
          student_id: STU_EX_ID,
          subject_id: SUB_MATH_ID,
          exam_id: EXAM_1_ID,
          academic_year: "2026",
          total: 92,
        },
      ],
      results: [],
      grading_rules: [],
      attendance_records: [],
      teachers: [
        { id: TEACHER_1_ID, name: "Teacher One", designation: "Lecturer", proxy_count: 0 },
        { id: TEACHER_2_ID, name: "Teacher Two", designation: "Assistant Teacher", proxy_count: 1 },
      ],
      rooms: [
        { id: ROOM_1_ID, name: "Room 201", room_type: "classroom" },
        { id: ROOM_2_ID, name: "Room 202", room_type: "classroom" },
      ],
      class_routines: [],
      exam_schedules: [
        {
          id: "es-1",
          exam_id: EXAM_1_ID,
          class_id: CLASS_8_ID,
          subject_id: SUB_MATH_ID,
          exam_date: "2026-11-25",
          start_time: "09:00",
          end_time: "11:00",
        },
      ],
      exam_routine_configs: [],
      notices: [],
      leave_requests: [],
      proxy_assignments: [],
      teacher_shifts: [],
      issued_certificates: [],
      promotion_logs: [],
      archived_students: [],
      fee_structure: [],
      tuition_payments: [],
      profiles: [
        { id: ADMIN_ID, role: "admin", full_name: "Admin" },
        { id: EXAM_CTRL_ID, role: "exam_controller", full_name: "Exam Controller" },
        { id: TEACHER_6A_ID, role: "class_teacher", full_name: "Class Teacher 8A" },
      ],
      class_teacher_assignments: [
        { id: "cta-8a", user_id: TEACHER_6A_ID, class_id: CLASS_8_ID, section_id: SEC_8A_ID },
      ],
    },
  });
  installPromotionRpcs(state);
  return state;
}

// T1-F3-01
registerE2ETest({
  id: "T1-F3-01",
  name: "POST /api/marks/batch validates components and upserts marks for exam_controller",
  tier: 1,
  feature: "F3",
  suite: SUITE,
  kind: "baseline",
  async run() {
    await seedAcademicWorld();
    setActiveActor({ id: EXAM_CTRL_ID, email: "exam@school.test" }, "exam_controller");
    const { POST } = await loadAppModule<{ POST: (r: Request) => Promise<Response> }>(
      "src/app/api/marks/batch/route.ts"
    );
    const res = await POST(
      makeNextRequest("/api/marks/batch", {
        method: "POST",
        body: {
          subject_id: SUB_MATH_ID,
          exam_id: EXAM_1_ID,
          academic_year: "2026",
          entries: [{ student_id: STU_1_ID, theory: 60, mcq: 25, practical: null }],
        },
      })
    );
    assert.equal(res.status, 200);
    const json = (await res.json()) as { success: boolean; count: number };
    assert.equal(json.success, true);
    assert.equal(json.count, 1);
    const saved = getHarnessState().tables.marks.find((m) => m.student_id === STU_1_ID);
    assert.equal(saved?.total, 85);
  },
});

// T1-F3-02
registerE2ETest({
  id: "T1-F3-02",
  name: "POST /api/attendance/batch upserts P/A records and deletes cleanly",
  tier: 1,
  feature: "F3",
  suite: SUITE,
  kind: "baseline",
  async run() {
    await seedAcademicWorld();
    setActiveActor({ id: ADMIN_ID, email: "admin@school.test" }, "admin");
    const { POST } = await loadAppModule<{ POST: (r: Request) => Promise<Response> }>(
      "src/app/api/attendance/batch/route.ts"
    );
    const res = await POST(
      makeNextRequest("/api/attendance/batch", {
        method: "POST",
        body: {
          records: [
            {
              student_id: STU_1_ID,
              class_id: CLASS_8_ID,
              section_id: SEC_8A_ID,
              att_date: "2026-11-23",
              status: "P",
            },
          ],
          deleted: [],
        },
      })
    );
    assert.equal(res.status, 200);
    const json = (await res.json()) as { success: boolean; data: { upserted: number; deleted: number } };
    assert.equal(json.data.upserted, 1);
    assert.equal(json.data.deleted, 0);

    const delRes = await POST(
      makeNextRequest("/api/attendance/batch", {
        method: "POST",
        body: {
          records: [],
          deleted: [{ student_id: STU_1_ID, att_date: "2026-11-23" }],
        },
      })
    );
    assert.equal(delRes.status, 200);
    assert.equal(getHarnessState().tables.attendance_records.length, 0);
  },
});

// T1-F3-02B
registerE2ETest({
  id: "T1-F3-02B",
  name: "POST /api/attendance/qr-scan marks P/L/A with RBAC scoping and /mark-remaining marks unscanned students absent",
  tier: 1,
  feature: "F3",
  suite: SUITE,
  kind: "baseline",
  async run() {
    await seedAcademicWorld();
    setActiveActor({ id: TEACHER_6A_ID, email: "teacher8a@school.test" }, "class_teacher");

    const { POST: qrPost } = await loadAppModule<{ POST: (r: Request) => Promise<Response> }>(
      "src/app/api/attendance/qr-scan/route.ts"
    );
    const { POST: remPost } = await loadAppModule<{ POST: (r: Request) => Promise<Response> }>(
      "src/app/api/attendance/mark-remaining/route.ts"
    );

    // 1. Scan STU_1 via full ID card verification URL -> Present
    const scan1 = await qrPost(
      makeNextRequest("/api/attendance/qr-scan", {
        method: "POST",
        body: {
          code: `https://basurhatmadrasah.edu.bd/verify/SID-${STU_1_ID}`,
          att_date: "2026-11-23",
          mode: "P",
          class_id: CLASS_8_ID,
          section_id: SEC_8A_ID,
          restrict_to_scope: true,
        },
      })
    );
    assert.equal(scan1.status, 200);
    const json1 = (await scan1.json()) as { success: boolean; status: string; alreadyMarked: boolean };
    assert.equal(json1.success, true);
    assert.equal(json1.status, "P");
    assert.equal(json1.alreadyMarked, false);

    // 2. Re-scanning same student with same status returns alreadyMarked: true
    const dup = await qrPost(
      makeNextRequest("/api/attendance/qr-scan", {
        method: "POST",
        body: {
          code: `SID-${STU_1_ID}`,
          att_date: "2026-11-23",
          mode: "P",
        },
      })
    );
    assert.equal(dup.status, 200);
    const dupJson = (await dup.json()) as { alreadyMarked: boolean };
    assert.equal(dupJson.alreadyMarked, true);

    // 3. Updating scanned student to Late (L) succeeds
    const lateRes = await qrPost(
      makeNextRequest("/api/attendance/qr-scan", {
        method: "POST",
        body: {
          code: "STU-10",
          att_date: "2026-11-23",
          mode: "L",
        },
      })
    );
    assert.equal(lateRes.status, 200);
    const lateJson = (await lateRes.json()) as { status: string; updated: boolean };
    assert.equal(lateJson.status, "L");
    assert.equal(lateJson.updated, true);

    // 4. class_teacher is blocked (403) when scanning student in unassigned class
    const forbidden = await qrPost(
      makeNextRequest("/api/attendance/qr-scan", {
        method: "POST",
        body: {
          code: `SID-${STU_10_ID}`,
          att_date: "2026-11-23",
          mode: "P",
        },
      })
    );
    assert.equal(forbidden.status, 403);

    // 5. Future date rejected with 400
    const futureRes = await qrPost(
      makeNextRequest("/api/attendance/qr-scan", {
        method: "POST",
        body: {
          code: `SID-${STU_1_ID}`,
          att_date: "2099-01-01",
          mode: "P",
        },
      })
    );
    assert.equal(futureRes.status, 400);

    // 6. Mark remaining unscanned students in 8-A as Absent -> marks STU_2 as A, keeps STU_1 as L
    const remRes = await remPost(
      makeNextRequest("/api/attendance/mark-remaining", {
        method: "POST",
        body: {
          class_id: CLASS_8_ID,
          section_id: SEC_8A_ID,
          att_date: "2026-11-23",
          status: "A",
          source: "qr",
        },
      })
    );
    assert.equal(remRes.status, 200);
    const remJson = (await remRes.json()) as {
      success: boolean;
      data: { markedCount: number; alreadyMarkedCount: number };
    };
    assert.equal(remJson.success, true);
    assert.equal(remJson.data.markedCount, 1);
    assert.equal(remJson.data.alreadyMarkedCount, 1);

    const rows = getHarnessState().tables.attendance_records as Array<{
      student_id: string;
      status: string;
    }>;
    assert.equal(rows.find((r) => r.student_id === STU_1_ID)?.status, "L");
    assert.equal(rows.find((r) => r.student_id === STU_2_ID)?.status, "A");
  },
});

// T1-F3-03
registerE2ETest({
  id: "T1-F3-03",
  name: "GET /api/results returns marks & academic-calculator caps GPA at 5.00 with 4th optional bonus",
  tier: 1,
  feature: "F3",
  suite: SUITE,
  kind: "baseline",
  async run() {
    await seedAcademicWorld();
    setActiveActor({ id: EXAM_CTRL_ID, email: "exam@school.test" }, "exam_controller");
    const { GET } = await loadAppModule<{ GET: (r: Request) => Promise<Response> }>(
      "src/app/api/results/route.ts"
    );
    const res = await GET(
      makeNextRequest(`/api/results?exam_id=${EXAM_1_ID}&class_id=${CLASS_EXAMINEE_ID}`)
    );
    assert.equal(res.status, 200);
    const json = (await res.json()) as { data: Array<{ total: number }> };
    assert.equal(json.data.length, 1);
    assert.equal(json.data[0].total, 92);

    const calc = await loadAppModule<{
      calculateStudentSemesterSummary: (
        student: Student,
        rows: Array<Record<string, unknown>>,
        subjects: Subject[]
      ) => { gpa: number; grade: string };
    }>("src/lib/academic-calculator.ts");

    const student = { id: STU_1_ID, roll: "1", name: "Test" } as Student;
    const mandatorySub = { id: "s1", name: "Math", full_marks: 100, is_optional: false } as Subject;
    const optSub = { id: "s2", name: "Higher Math", full_marks: 100, is_optional: true } as Subject;

    const summary = calc.calculateStudentSemesterSummary(
      student,
      [
        { subject: mandatorySub, grade: "A", gradePoint: 4.0, weightedObtained: 75, weightedFull: 100 },
        { subject: optSub, grade: "A+", gradePoint: 5.0, weightedObtained: 90, weightedFull: 100 },
      ],
      [mandatorySub, optSub]
    );
    // Mandatory GP 4.0 + optional (5.0 - 2.0) = 7.0 / 1 -> capped at 5.00
    assert.equal(summary.gpa, 5.0);
    assert.equal(summary.grade, "A+");
  },
});

// T1-F3-04
registerE2ETest({
  id: "T1-F3-04",
  name: "POST /api/certificates/issue generates sequential serial & /verify/<serial> URL",
  tier: 1,
  feature: "F3",
  suite: SUITE,
  kind: "baseline",
  async run() {
    await seedAcademicWorld();
    setActiveActor({ id: ADMIN_ID, email: "admin@school.test" }, "admin");
    const { POST } = await loadAppModule<{ POST: (r: Request) => Promise<Response> }>(
      "src/app/api/certificates/issue/route.ts"
    );
    const res = await POST(
      makeNextRequest("/api/certificates/issue", {
        method: "POST",
        body: {
          certificate_type: "TC",
          student_id: STU_1_ID,
          student_name: "Tariqul Islam",
          class_name: "Class 8",
        },
      })
    );
    assert.equal(res.status, 200);
    const json = (await res.json()) as {
      data: { serial_number: string; verify_url: string };
    };
    assert.ok(json.data.serial_number.startsWith("TC-"));
    assert.ok(json.data.verify_url.startsWith(`/verify/${json.data.serial_number}`));
  },
});

// T1-F3-05
registerE2ETest({
  id: "T1-F3-05",
  name: "GET /api/students returns numeric roll-sorted list and pagination envelope",
  tier: 1,
  feature: "F3",
  suite: SUITE,
  kind: "baseline",
  async run() {
    await seedAcademicWorld();
    setActiveActor({ id: ADMIN_ID, email: "admin@school.test" }, "admin");
    const { GET } = await loadAppModule<{ GET: (r: Request) => Promise<Response> }>(
      "src/app/api/students/route.ts"
    );
    const res = await GET(
      makeNextRequest(`/api/students?class_id=${CLASS_8_ID}&page=1&limit=10`)
    );
    assert.equal(res.status, 200);
    const json = (await res.json()) as {
      data: Array<{ roll: string }>;
      pagination: { page: number; limit: number; total: number; totalPages: number };
    };
    assert.deepEqual(
      json.data.map((s) => s.roll),
      ["2", "10"]
    );
    assert.equal(json.pagination.page, 1);
    assert.equal(json.pagination.limit, 10);
    assert.equal(json.pagination.total, 2);
  },
});

// T1-F5-01
registerE2ETest({
  id: "T1-F5-01",
  name: "POST /api/administration/routine creates non-conflicting class routine slot (201)",
  tier: 1,
  feature: "F5",
  suite: SUITE,
  kind: "baseline",
  async run() {
    await seedAcademicWorld();
    setActiveActor({ id: ADMIN_ID, email: "admin@school.test" }, "admin");
    const { POST } = await loadAppModule<{ POST: (r: Request) => Promise<Response> }>(
      "src/app/api/administration/routine/route.ts"
    );
    const res = await POST(
      makeNextRequest("/api/administration/routine", {
        method: "POST",
        body: {
          class_id: CLASS_8_ID,
          section_id: SEC_8A_ID,
          subject_id: SUB_MATH_ID,
          teacher_id: TEACHER_1_ID,
          room_id: ROOM_1_ID,
          day_of_week: 0,
          start_time: "08:00",
          end_time: "08:45",
        },
      })
    );
    assert.equal(res.status, 201);
    assert.equal(getHarnessState().tables.class_routines.length, 1);
  },
});

// T1-F5-02
registerE2ETest({
  id: "T1-F5-02",
  name: "Routine conflict-check detects teacher/room/section overlap and POST /routine rejects with 409",
  tier: 1,
  feature: "F5",
  suite: SUITE,
  kind: "baseline",
  async run() {
    await seedAcademicWorld();
    setActiveActor({ id: ADMIN_ID, email: "admin@school.test" }, "admin");
    const { POST: postRoutine } = await loadAppModule<{ POST: (r: Request) => Promise<Response> }>(
      "src/app/api/administration/routine/route.ts"
    );
    const { POST: conflictCheck } = await loadAppModule<{
      POST: (r: Request) => Promise<Response>;
    }>("src/app/api/administration/routine/conflict-check/route.ts");

    await postRoutine(
      makeNextRequest("/api/administration/routine", {
        method: "POST",
        body: {
          class_id: CLASS_8_ID,
          section_id: SEC_8A_ID,
          subject_id: SUB_MATH_ID,
          teacher_id: TEACHER_1_ID,
          room_id: ROOM_1_ID,
          day_of_week: 0,
          start_time: "08:00",
          end_time: "08:45",
        },
      })
    );

    const checkRes = await conflictCheck(
      makeNextRequest("/api/administration/routine/conflict-check", {
        method: "POST",
        body: {
          teacher_id: TEACHER_1_ID,
          room_id: ROOM_2_ID,
          class_id: CLASS_9_ID,
          section_id: SEC_9_BOYS_ID,
          day_of_week: 0,
          start_time: "08:30",
          end_time: "09:15",
        },
      })
    );
    assert.equal(checkRes.status, 200);
    const checkJson = (await checkRes.json()) as {
      data: { has_conflict: boolean; conflicts: Array<{ type: string }> };
    };
    assert.equal(checkJson.data.has_conflict, true);
    assert.ok(checkJson.data.conflicts.some((c) => c.type === "teacher"));

    const dupPost = await postRoutine(
      makeNextRequest("/api/administration/routine", {
        method: "POST",
        body: {
          class_id: CLASS_9_ID,
          section_id: SEC_9_BOYS_ID,
          subject_id: SUB_PHY_ID,
          teacher_id: TEACHER_1_ID,
          room_id: ROOM_2_ID,
          day_of_week: 0,
          start_time: "08:30",
          end_time: "09:15",
        },
      })
    );
    assert.equal(dupPost.status, 409);
  },
});

// T1-F5-03
registerE2ETest({
  id: "T1-F5-03",
  name: "POST & GET /api/administration/notice creates and filters notices by audience",
  tier: 1,
  feature: "F5",
  suite: SUITE,
  kind: "baseline",
  async run() {
    await seedAcademicWorld();
    setActiveActor({ id: ADMIN_ID, email: "admin@school.test" }, "admin");
    const { POST, GET } = await loadAppModule<{
      POST: (r: Request) => Promise<Response>;
      GET: (r: Request) => Promise<Response>;
    }>("src/app/api/administration/notice/route.ts");

    const postRes = await POST(
      makeNextRequest("/api/administration/notice", {
        method: "POST",
        body: { title: "Holiday", content: "School closed", audience: "students" },
      })
    );
    assert.equal(postRes.status, 201);

    const getRes = await GET(
      makeNextRequest("/api/administration/notice?audience=students&is_published=true")
    );
    assert.equal(getRes.status, 200);
    const getJson = (await getRes.json()) as { data: Array<{ title: string }> };
    assert.ok(getJson.data.some((n) => n.title === "Holiday"));
  },
});

// T1-F5-04
registerE2ETest({
  id: "T1-F5-04",
  name: "POST /api/administration/teacher-shift creates leave request, proxy assignments, and increments proxy_count",
  tier: 1,
  feature: "F5",
  suite: SUITE,
  kind: "baseline",
  async run() {
    await seedAcademicWorld();
    setActiveActor({ id: ADMIN_ID, email: "admin@school.test" }, "admin");
    const { POST } = await loadAppModule<{ POST: (r: Request) => Promise<Response> }>(
      "src/app/api/administration/teacher-shift/route.ts"
    );

    const res = await POST(
      makeNextRequest("/api/administration/teacher-shift", {
        method: "POST",
        body: {
          type: "leave",
          teacher_id: TEACHER_1_ID,
          start_date: "2026-11-24",
          end_date: "2026-11-25",
          reason: "Medical leave",
          proxies: [
            {
              routine_id: ROUTINE_1_ID,
              date: "2026-11-24",
              proxy_teacher_id: TEACHER_2_ID,
            },
          ],
        },
      })
    );
    assert.equal(res.status, 201);
    assert.equal(getHarnessState().tables.leave_requests.length, 1);
    assert.equal(getHarnessState().tables.proxy_assignments.length, 1);
    const t2 = getHarnessState().tables.teachers.find((t) => t.id === TEACHER_2_ID);
    assert.equal(t2?.proxy_count, 2);
  },
});

// T1-F5-05
registerE2ETest({
  id: "T1-F5-05",
  name: "GET /api/promotion/preview -> POST /api/promotion/yearly -> POST /api/promotion/undo lifecycle",
  tier: 1,
  feature: "F5",
  suite: SUITE,
  kind: "baseline",
  async run() {
    await seedAcademicWorld();
    setActiveActor({ id: ADMIN_ID, email: "admin@school.test" }, "admin");
    const { GET: preview } = await loadAppModule<{ GET: () => Promise<Response> }>(
      "src/app/api/promotion/preview/route.ts"
    );
    const { POST: promote } = await loadAppModule<{ POST: (r: Request) => Promise<Response> }>(
      "src/app/api/promotion/yearly/route.ts"
    );
    const { POST: undo } = await loadAppModule<{ POST: (r: Request) => Promise<Response> }>(
      "src/app/api/promotion/undo/route.ts"
    );

    const pRes = await preview();
    assert.equal(pRes.status, 200);
    const pJson = (await pRes.json()) as { data: { to_promote: number; to_archive: number } };
    assert.equal(pJson.data.to_promote, 2);
    assert.equal(pJson.data.to_archive, 1);

    const yRes = await promote(
      makeNextRequest("/api/promotion/yearly", {
        method: "POST",
        body: { target_academic_year: "2027" },
      })
    );
    assert.equal(yRes.status, 200);
    const yJson = (await yRes.json()) as {
      data: { promoted: number; archived: number; promotion_log_id: string };
    };
    assert.equal(yJson.data.promoted, 2);
    assert.equal(yJson.data.archived, 1);

    const uRes = await undo(
      makeNextRequest("/api/promotion/undo", {
        method: "POST",
        body: { promotion_log_id: yJson.data.promotion_log_id },
      })
    );
    assert.equal(uRes.status, 200);
    assert.equal(getHarnessState().tables.students.length, 4);
  },
});

// T2-F3-01
registerE2ETest({
  id: "T2-F3-01",
  name: "POST /api/marks/batch rejects negative, over-max, and disabled component marks (400)",
  tier: 2,
  feature: "F3",
  suite: SUITE,
  kind: "baseline",
  async run() {
    await seedAcademicWorld();
    setActiveActor({ id: EXAM_CTRL_ID, email: "exam@school.test" }, "exam_controller");
    const { POST } = await loadAppModule<{ POST: (r: Request) => Promise<Response> }>(
      "src/app/api/marks/batch/route.ts"
    );

    const rNeg = await POST(
      makeNextRequest("/api/marks/batch", {
        method: "POST",
        body: {
          subject_id: SUB_MATH_ID,
          exam_id: EXAM_1_ID,
          academic_year: "2026",
          entries: [{ student_id: STU_1_ID, theory: -5, mcq: 10, practical: null }],
        },
      })
    );
    assert.equal(rNeg.status, 400);

    const rOver = await POST(
      makeNextRequest("/api/marks/batch", {
        method: "POST",
        body: {
          subject_id: SUB_MATH_ID,
          exam_id: EXAM_1_ID,
          academic_year: "2026",
          entries: [{ student_id: STU_1_ID, theory: 85, mcq: 20, practical: null }],
        },
      })
    );
    assert.equal(rOver.status, 400);

    const rDisabled = await POST(
      makeNextRequest("/api/marks/batch", {
        method: "POST",
        body: {
          subject_id: SUB_NO_MCQ_ID,
          exam_id: EXAM_1_ID,
          academic_year: "2026",
          entries: [{ student_id: STU_1_ID, theory: 50, mcq: 10, practical: null }],
        },
      })
    );
    assert.equal(rDisabled.status, 400);
  },
});

// T2-F3-02
registerE2ETest({
  id: "T2-F3-02",
  name: "POST /api/marks/batch scales component caps using exam_subject_config.full_marks & deduplicates",
  tier: 2,
  feature: "F3",
  suite: SUITE,
  kind: "baseline",
  async run() {
    await seedAcademicWorld();
    setActiveActor({ id: EXAM_CTRL_ID, email: "exam@school.test" }, "exam_controller");
    const { POST } = await loadAppModule<{ POST: (r: Request) => Promise<Response> }>(
      "src/app/api/marks/batch/route.ts"
    );

    // Physics is 80+20=100, scaled to 50 -> maxTheory=40, maxMcq=10
    const badRes = await POST(
      makeNextRequest("/api/marks/batch", {
        method: "POST",
        body: {
          subject_id: SUB_PHY_ID,
          exam_id: EXAM_SCALED_ID,
          academic_year: "2026",
          entries: [{ student_id: STU_1_ID, theory: 41, mcq: 5, practical: null }],
        },
      })
    );
    assert.equal(badRes.status, 400);

    const okRes = await POST(
      makeNextRequest("/api/marks/batch", {
        method: "POST",
        body: {
          subject_id: SUB_PHY_ID,
          exam_id: EXAM_SCALED_ID,
          academic_year: "2026",
          entries: [
            { student_id: STU_1_ID, theory: 30, mcq: 5, practical: null },
            { student_id: STU_1_ID, theory: 40, mcq: 10, practical: null },
          ],
        },
      })
    );
    assert.equal(okRes.status, 200);
    const json = (await okRes.json()) as { count: number };
    assert.equal(json.count, 1);
    const saved = getHarnessState().tables.marks.find(
      (m) => m.student_id === STU_1_ID && m.exam_id === EXAM_SCALED_ID
    );
    assert.equal(saved?.total, 50);
  },
});

// T2-F3-03
registerE2ETest({
  id: "T2-F3-03",
  name: "academic-calculator fails student overall (GPA=0, grade=F) if any mandatory subject is F",
  tier: 2,
  feature: "F3",
  suite: SUITE,
  kind: "baseline",
  async run() {
    const calc = await loadAppModule<{
      calculateStudentSemesterSummary: (
        student: Student,
        rows: Array<Record<string, unknown>>,
        subjects: Subject[]
      ) => { gpa: number; displayGpa: number; grade: string };
    }>("src/lib/academic-calculator.ts");

    const student = { id: STU_1_ID, roll: "1", name: "Test" } as Student;
    const mandatoryMath = { id: "s1", name: "Math", full_marks: 100, is_optional: false } as Subject;
    const optBio = { id: "s2", name: "Biology", full_marks: 100, is_optional: true } as Subject;

    const summary = calc.calculateStudentSemesterSummary(
      student,
      [
        { subject: mandatoryMath, grade: "F", gradePoint: 0, weightedObtained: 25, weightedFull: 100 },
        { subject: optBio, grade: "A+", gradePoint: 5.0, weightedObtained: 95, weightedFull: 100 },
      ],
      [mandatoryMath, optBio]
    );
    assert.equal(summary.grade, "F");
    assert.equal(summary.displayGpa, 0);
  },
});

// T2-F3-04
registerE2ETest({
  id: "T2-F3-04",
  name: "Board Standard paired evaluation combines Paper 1 + Paper 2 (>=66/200 pass)",
  tier: 2,
  feature: "F3",
  suite: SUITE,
  kind: "baseline",
  async run() {
    const calc = await loadAppModule<{
      calculateBoardStandardSemesterSummary: (
        student: Student,
        rows: Array<Record<string, unknown>>,
        subjects: Subject[]
      ) => {
        grade: string;
        pairedSubjects?: Array<{ name: string; totalObtained: number; isPass: boolean }>;
      };
    }>("src/lib/academic-calculator.ts");

    const student = { id: STU_1_ID, roll: "1", name: "Board Student" } as Student;
    const b1 = { id: "b1", name: "Bangla 1st Paper", full_marks: 100, is_optional: false } as Subject;
    const b2 = { id: "b2", name: "Bangla 2nd Paper", full_marks: 100, is_optional: false } as Subject;

    const summary = calc.calculateBoardStandardSemesterSummary(
      student,
      [
        { subject: b1, grade: "D", gradePoint: 1.0, weightedObtained: 35, weightedFull: 100 },
        { subject: b2, grade: "D", gradePoint: 1.0, weightedObtained: 35, weightedFull: 100 },
      ],
      [b1, b2]
    );
    assert.equal(summary.pairedSubjects?.length, 1);
    assert.equal(summary.pairedSubjects?.[0].totalObtained, 70);
    assert.equal(summary.pairedSubjects?.[0].isPass, true);
    assert.notEqual(summary.grade, "F");
  },
});

// T2-F3-05 (REMEDIATION M1)
registerE2ETest({
  id: "T2-F3-05",
  name: "Student server actions block class_teacher from deleting/updating/transferring unassigned students",
  tier: 2,
  feature: "F3",
  suite: SUITE,
  kind: "remediation",
  milestone: "M1",
  async run() {
    await seedAcademicWorld();
    setActiveActor({ id: TEACHER_6A_ID, email: "t8a@school.test" }, "class_teacher");
    const { deleteStudentAction } = await loadAppModule<{
      deleteStudentAction: (id: string) => Promise<{ success: boolean; message?: string }>;
    }>("src/features/students/actions.ts");

    // STU_10_ID is in Class 10, not Class 8-A
    const res = await deleteStudentAction(STU_10_ID);
    assert.equal(
      res.success,
      false,
      "class_teacher must not delete student outside their assigned class/section"
    );
  },
});

// T2-F5-01 (REMEDIATION M1)
registerE2ETest({
  id: "T2-F5-01",
  name: "GET /api/administration/exam-schedule/config must be strictly read-only (zero DB writes)",
  tier: 2,
  feature: "F5",
  suite: SUITE,
  kind: "remediation",
  milestone: "M1",
  async run() {
    await seedAcademicWorld();
    setActiveActor({ id: ADMIN_ID, email: "admin@school.test" }, "admin");
    const { GET } = await loadAppModule<{ GET: (r: Request) => Promise<Response> }>(
      "src/app/api/administration/exam-schedule/config/route.ts"
    );

    const res = await GET(
      makeNextRequest(`/api/administration/exam-schedule/config?exam_id=${EXAM_1_ID}`)
    );
    assert.equal(res.status, 200);
    const writeOps = getHarnessState().queryLog.filter(
      (q) =>
        q.table === "exam_routine_configs" &&
        (q.op === "upsert" || q.op === "insert" || q.op === "update")
    );
    assert.equal(
      writeOps.length,
      0,
      "GET /api/administration/exam-schedule/config must perform zero DB writes"
    );
  },
});

// T2-F5-02
registerE2ETest({
  id: "T2-F5-02",
  name: "POST /api/administration/routine rejects day_of_week outside 0..5 and end_time <= start_time",
  tier: 2,
  feature: "F5",
  suite: SUITE,
  kind: "baseline",
  async run() {
    await seedAcademicWorld();
    setActiveActor({ id: ADMIN_ID, email: "admin@school.test" }, "admin");
    const { POST } = await loadAppModule<{ POST: (r: Request) => Promise<Response> }>(
      "src/app/api/administration/routine/route.ts"
    );

    const badDay = await POST(
      makeNextRequest("/api/administration/routine", {
        method: "POST",
        body: {
          class_id: CLASS_8_ID,
          section_id: SEC_8A_ID,
          subject_id: SUB_MATH_ID,
          teacher_id: TEACHER_1_ID,
          day_of_week: 6,
          start_time: "08:00",
          end_time: "08:45",
        },
      })
    );
    assert.equal(badDay.status, 400);

    const badTime = await POST(
      makeNextRequest("/api/administration/routine", {
        method: "POST",
        body: {
          class_id: CLASS_8_ID,
          section_id: SEC_8A_ID,
          subject_id: SUB_MATH_ID,
          teacher_id: TEACHER_1_ID,
          day_of_week: 0,
          start_time: "10:00",
          end_time: "09:00",
        },
      })
    );
    assert.equal(badTime.status, 400);
  },
});

// T2-F5-03
registerE2ETest({
  id: "T2-F5-03",
  name: "Promotion yearly blocks duplicate run (409) and undo blocks repeat (409) or expired >24h (410)",
  tier: 2,
  feature: "F5",
  suite: SUITE,
  kind: "baseline",
  async run() {
    await seedAcademicWorld();
    setActiveActor({ id: ADMIN_ID, email: "admin@school.test" }, "admin");
    const { POST: promote } = await loadAppModule<{ POST: (r: Request) => Promise<Response> }>(
      "src/app/api/promotion/yearly/route.ts"
    );
    const { POST: undo } = await loadAppModule<{ POST: (r: Request) => Promise<Response> }>(
      "src/app/api/promotion/undo/route.ts"
    );

    const r1 = await promote(makeNextRequest("/api/promotion/yearly", { method: "POST", body: {} }));
    assert.equal(r1.status, 200);
    const j1 = (await r1.json()) as { data: { promotion_log_id: string } };

    // Repeat promotion in new/same year
    getHarnessState().tables.school_info[0].current_academic_year = "2026";
    const rDup = await promote(makeNextRequest("/api/promotion/yearly", { method: "POST", body: {} }));
    assert.equal(rDup.status, 409);

    // Undo once -> 200; undo twice -> 409
    const u1 = await undo(
      makeNextRequest("/api/promotion/undo", {
        method: "POST",
        body: { promotion_log_id: j1.data.promotion_log_id },
      })
    );
    assert.equal(u1.status, 200);
    const u2 = await undo(
      makeNextRequest("/api/promotion/undo", {
        method: "POST",
        body: { promotion_log_id: j1.data.promotion_log_id },
      })
    );
    assert.equal(u2.status, 409);

    // Expired (>24h) log -> 410
    const oldLogId = crypto.randomUUID();
    getHarnessState().tables.promotion_logs.push({
      id: oldLogId,
      academic_year_from: "2025",
      academic_year_to: "2026",
      snapshot: [],
      performed_at: new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString(),
      undone_at: null,
    });
    const uExp = await undo(
      makeNextRequest("/api/promotion/undo", {
        method: "POST",
        body: { promotion_log_id: oldLogId },
      })
    );
    assert.equal(uExp.status, 410);
  },
});

// T2-F5-04 (REMEDIATION M1)
registerE2ETest({
  id: "T2-F5-04",
  name: "POST /api/promotion/undo rejects non-UUID promotion_log_id with 400 via Zod",
  tier: 2,
  feature: "F5",
  suite: SUITE,
  kind: "remediation",
  milestone: "M1",
  async run() {
    await seedAcademicWorld();
    setActiveActor({ id: ADMIN_ID, email: "admin@school.test" }, "admin");
    const { POST } = await loadAppModule<{ POST: (r: Request) => Promise<Response> }>(
      "src/app/api/promotion/undo/route.ts"
    );
    const res = await POST(
      makeNextRequest("/api/promotion/undo", {
        method: "POST",
        body: { promotion_log_id: "not-a-uuid" },
      })
    );
    assert.equal(res.status, 400, "Invalid UUID promotion_log_id must return 400 before hitting RPC");
  },
});

// T2-F5-05 (REMEDIATION M1)
registerE2ETest({
  id: "T2-F5-05",
  name: "POST /api/administration/teacher-shift (type=leave) rolls back atomically on proxy_assignments failure",
  tier: 2,
  feature: "F5",
  suite: SUITE,
  kind: "remediation",
  milestone: "M1",
  async run() {
    const state = await seedAcademicWorld();
    setActiveActor({ id: ADMIN_ID, email: "admin@school.test" }, "admin");
    state.faults.push({
      table: "proxy_assignments",
      op: "insert",
      message: "Simulated constraint failure on proxy_assignments",
    });

    const { POST } = await loadAppModule<{ POST: (r: Request) => Promise<Response> }>(
      "src/app/api/administration/teacher-shift/route.ts"
    );
    const res = await POST(
      makeNextRequest("/api/administration/teacher-shift", {
        method: "POST",
        body: {
          type: "leave",
          teacher_id: TEACHER_1_ID,
          start_date: "2026-11-24",
          end_date: "2026-11-25",
          reason: "Emergency",
          proxies: [
            {
              routine_id: ROUTINE_1_ID,
              date: "2026-11-24",
              proxy_teacher_id: TEACHER_2_ID,
            },
          ],
        },
      })
    );
    assert.equal(res.status, 500, "Leave creation must fail with 500 when proxy insert fails");
    assert.equal(
      getHarnessState().tables.leave_requests.length,
      0,
      "No orphan leave_requests row may remain after proxy failure"
    );
  },
});

// T3-04 (F3 x F1, BASELINE)
registerE2ETest({
  id: "T3-04",
  name: "F3 x F1: Unpublished marks stay hidden on /api/portal/data until exam.is_published=true",
  tier: 3,
  feature: "F3",
  suite: SUITE,
  kind: "baseline",
  async run() {
    await seedAcademicWorld();
    setActiveActor({ id: EXAM_CTRL_ID, email: "exam@school.test" }, "exam_controller");

    const { POST: postMarks } = await loadAppModule<{ POST: (r: Request) => Promise<Response> }>(
      "src/app/api/marks/batch/route.ts"
    );
    const { POST: requestOtp } = await loadAppModule<{ POST: (r: Request) => Promise<Response> }>(
      "src/app/api/portal/auth/request-otp/route.ts"
    );
    const { POST: portalAuth } = await loadAppModule<{ POST: (r: Request) => Promise<Response> }>(
      "src/app/api/portal/auth/route.ts"
    );
    const { GET: portalData } = await loadAppModule<{ GET: (r: Request) => Promise<Response> }>(
      "src/app/api/portal/data/route.ts"
    );

    // Ensure seeded student has guardian_email & OTP table exists
    getHarnessState().tables.students[0].guardian_email = "guardian1@school.test";
    getHarnessState().tables.portal_otp_challenges = [];

    await postMarks(
      makeNextRequest("/api/marks/batch", {
        method: "POST",
        body: {
          subject_id: SUB_MATH_ID,
          exam_id: EXAM_1_ID,
          academic_year: "2026",
          entries: [{ student_id: STU_1_ID, theory: 60, mcq: 28, practical: null }],
        },
      })
    );

    const ip = nextUniqueTestIp();
    const otpRes = await requestOtp(
      makeNextRequest("/api/portal/auth/request-otp", {
        method: "POST",
        headers: { "x-forwarded-for": ip },
        body: { identifier: "10", phone: "01711111111" },
      })
    );
    assert.equal(otpRes.status, 200);
    const otpJson = (await otpRes.json()) as { challenge_id: string; dev_mock_otp: string };

    const authRes = await portalAuth(
      makeNextRequest("/api/portal/auth", {
        method: "POST",
        headers: { "x-forwarded-for": ip },
        body: { challenge_id: otpJson.challenge_id, otp: otpJson.dev_mock_otp },
      })
    );
    assert.equal(authRes.status, 200);
    const setCookie = authRes.headers.get("set-cookie") ?? "";
    const tokenMatch = setCookie.match(/portal_session=([^;]+)/);
    assert.ok(tokenMatch);
    const cookieHeader = { portal_session: tokenMatch[1] };

    const d1 = await (
      await portalData(makeNextRequest("/api/portal/data", { cookies: cookieHeader }))
    ).json() as { publishedExams: unknown[]; marks: unknown[] };
    assert.equal(d1.publishedExams.length, 0);
    assert.equal(d1.marks.length, 0);

    // Publish exam
    getHarnessState().tables.exams[0].is_published = true;
    getHarnessState().tables.results.push({
      id: "res-stu1",
      student_id: STU_1_ID,
      exam_id: EXAM_1_ID,
      gpa: 5.0,
      grade: "A+",
      total_marks: 88,
      total_full_marks: 100,
      percentage: 88,
    });

    const d2 = await (
      await portalData(makeNextRequest("/api/portal/data", { cookies: cookieHeader }))
    ).json() as { publishedExams: unknown[]; marks: Array<{ total: number }>; results: Array<{ gpa: number }> };
    assert.equal(d2.publishedExams.length, 1);
    assert.equal(d2.marks.length, 1);
    assert.equal(d2.marks[0].total, 88);
    assert.equal(d2.results[0].gpa, 5.0);
  },
});

// T3-08 (F5 x F3, REMEDIATION M1)
registerE2ETest({
  id: "T3-08",
  name: "F5 x F3: Yearly promotion gender-splits & archives marks_snapshot, undo restores, /promotion layout guarded",
  tier: 3,
  feature: "F5",
  suite: SUITE,
  kind: "remediation",
  milestone: "M1",
  async run() {
    await seedAcademicWorld();
    assert.ok(
      fs.existsSync(path.join(process.cwd(), "src/app/(dashboard)/promotion/layout.tsx")),
      "/promotion must have a server layout.tsx guard"
    );

    setActiveActor({ id: TEACHER_6A_ID, email: "t8a@school.test" }, "class_teacher");
    const { POST: promote } = await loadAppModule<{ POST: (r: Request) => Promise<Response> }>(
      "src/app/api/promotion/yearly/route.ts"
    );
    const { POST: undo } = await loadAppModule<{ POST: (r: Request) => Promise<Response> }>(
      "src/app/api/promotion/undo/route.ts"
    );

    assert.equal(
      (await promote(makeNextRequest("/api/promotion/yearly", { method: "POST", body: {} }))).status,
      403
    );

    setActiveActor({ id: ADMIN_ID, email: "admin@school.test" }, "admin");
    const pRes = await promote(
      makeNextRequest("/api/promotion/yearly", {
        method: "POST",
        body: { target_academic_year: "2027" },
      })
    );
    assert.equal(pRes.status, 200);
    const pJson = (await pRes.json()) as { data: { promotion_log_id: string } };

    const archived = getHarnessState().tables.archived_students;
    assert.equal(archived.length, 1);
    assert.equal(archived[0].residence_type, "residential");
    assert.ok(Array.isArray(archived[0].marks_snapshot) && archived[0].marks_snapshot.length === 1);

    const uRes = await undo(
      makeNextRequest("/api/promotion/undo", {
        method: "POST",
        body: { promotion_log_id: pJson.data.promotion_log_id },
      })
    );
    assert.equal(uRes.status, 200);
    assert.equal(getHarnessState().tables.students.length, 4);
  },
});

// T4-J04 (Tier 4 Journey, REMEDIATION M4)
registerE2ETest({
  id: "T4-J04",
  name: "Journey: Exam -> batch marks -> publication -> portal GPA -> marksheet HTML & Dark Mode preview",
  tier: 4,
  feature: "F3",
  suite: SUITE,
  kind: "remediation",
  milestone: "M4",
  async run() {
    await seedAcademicWorld();
    setActiveActor({ id: EXAM_CTRL_ID, email: "exam@school.test" }, "exam_controller");

    const { POST: postMarks } = await loadAppModule<{ POST: (r: Request) => Promise<Response> }>(
      "src/app/api/marks/batch/route.ts"
    );
    const { createPortalSessionToken, PORTAL_SESSION_COOKIE } =
      await loadAppModule<{
        createPortalSessionToken: (id: string) => string;
        PORTAL_SESSION_COOKIE: string;
      }>("src/lib/portal-session.ts");
    const { GET: portalData } = await loadAppModule<{ GET: (r: Request) => Promise<Response> }>(
      "src/app/api/portal/data/route.ts"
    );
    const academicDocs = await loadAppModule<{
      generateMarksheetHtml: (
        school: Record<string, unknown> | null,
        data: Record<string, unknown>
      ) => string;
    }>("src/lib/print/templates/academic-docs.ts");

    const mRes = await postMarks(
      makeNextRequest("/api/marks/batch", {
        method: "POST",
        body: {
          subject_id: SUB_MATH_ID,
          exam_id: EXAM_1_ID,
          academic_year: "2026",
          entries: [{ student_id: STU_1_ID, theory: 65, mcq: 25, practical: null }],
        },
      })
    );
    assert.equal(mRes.status, 200);

    getHarnessState().tables.exams[0].is_published = true;
    getHarnessState().tables.results.push({
      id: "res-j04",
      student_id: STU_1_ID,
      exam_id: EXAM_1_ID,
      gpa: 5.0,
      grade: "A+",
      total_marks: 90,
      total_full_marks: 100,
      percentage: 90,
    });

    const pRes = await portalData(
      makeNextRequest("/api/portal/data", {
        cookies: { [PORTAL_SESSION_COOKIE]: createPortalSessionToken(STU_1_ID) },
      })
    );
    assert.equal(pRes.status, 200);
    const pJson = (await pRes.json()) as { results: Array<{ grade: string }> };
    assert.equal(pJson.results[0].grade, "A+");

    const html = academicDocs.generateMarksheetHtml(
      { name: "Academic Model School", address: "Dhaka" },
      {
        studentName: "Tariqul Islam",
        rollNumber: "10",
        className: "Class 8",
        examName: "Midterm 2026",
        totalObtained: 90,
        totalFullMarks: 100,
        percentage: 90,
        gpa: 5.0,
        overallGrade: "A+",
        isPassed: true,
        subjects: [
          {
            subjectName: "Mathematics",
            fullMarks: 100,
            passMarks: 33,
            obtainedMarks: 90,
            grade: "A+",
            gradePoint: 5.0,
            isPassed: true,
          },
        ],
      }
    );
    assert.ok(html.includes("Tariqul Islam"));
    assert.ok(!html.includes("৳"));

    // Check /results modal preview does not set dark-mode light --p-ink over #ffffff paper (M4)
    const resultsPageSrc = fs.readFileSync(
      path.join(process.cwd(), "src/app/(dashboard)/results/page.tsx"),
      "utf8"
    );
    assert.ok(
      !resultsPageSrc.includes("[--p-ink:var(--foreground)]"),
      "/results dialog preview must not map --p-ink to --foreground over white paper"
    );
  },
});

// T4-J06 (Tier 4 Journey, REMEDIATION M1)
registerE2ETest({
  id: "T4-J06",
  name: "Journey: Yearly promotion preview -> gender split & examinee archive -> duplicate 409 -> 24h undo",
  tier: 4,
  feature: "F5",
  suite: SUITE,
  kind: "remediation",
  milestone: "M1",
  async run() {
    await seedAcademicWorld();
    setActiveActor({ id: ADMIN_ID, email: "admin@school.test" }, "admin");

    const { GET: preview } = await loadAppModule<{ GET: () => Promise<Response> }>(
      "src/app/api/promotion/preview/route.ts"
    );
    const { POST: promote } = await loadAppModule<{ POST: (r: Request) => Promise<Response> }>(
      "src/app/api/promotion/yearly/route.ts"
    );
    const { POST: undo } = await loadAppModule<{ POST: (r: Request) => Promise<Response> }>(
      "src/app/api/promotion/undo/route.ts"
    );

    const prevJson = (await (await preview()).json()) as { data: { total_students: number } };
    assert.equal(prevJson.data.total_students, 4);

    const promRes = await promote(
      makeNextRequest("/api/promotion/yearly", {
        method: "POST",
        body: { target_academic_year: "2027" },
      })
    );
    assert.equal(promRes.status, 200);
    const promJson = (await promRes.json()) as {
      data: { promoted: number; archived: number; new_examinee: number; promotion_log_id: string };
    };
    assert.equal(promJson.data.promoted, 2);
    assert.equal(promJson.data.new_examinee, 1);
    assert.equal(promJson.data.archived, 1);

    // Gender split verification: Boy -> Boys section, Girl -> Girls section
    const boy = getHarnessState().tables.students.find((s) => s.id === STU_1_ID);
    const girl = getHarnessState().tables.students.find((s) => s.id === STU_2_ID);
    assert.equal(boy?.class_id, CLASS_9_ID);
    assert.equal(boy?.section_id, SEC_9_BOYS_ID);
    assert.equal(girl?.class_id, CLASS_9_ID);
    assert.equal(girl?.section_id, SEC_9_GIRLS_ID);

    // Invalid UUID undo rejected with 400 (M1 Zod guard)
    const badUndo = await undo(
      makeNextRequest("/api/promotion/undo", {
        method: "POST",
        body: { promotion_log_id: "bad-id" },
      })
    );
    assert.equal(badUndo.status, 400);

    // Valid undo restores all 4 students & academic year 2026
    const okUndo = await undo(
      makeNextRequest("/api/promotion/undo", {
        method: "POST",
        body: { promotion_log_id: promJson.data.promotion_log_id },
      })
    );
    assert.equal(okUndo.status, 200);
    assert.equal(getHarnessState().tables.school_info[0].current_academic_year, "2026");
    assert.equal(getHarnessState().tables.students.length, 4);
  },
});

void maybeRunStandalone(import.meta.url);
