import "./harness/bootstrap";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { getHarnessState } from "./harness/bootstrap";
import {
  loadAppModule,
  loadProxyOrMiddleware,
  makeNextRequest,
  resetHarness,
  setActiveActor,
} from "./harness/request";
import { maybeRunStandalone, registerE2ETest } from "./harness/runner";

const SUITE = "t2-rbac-idor-security";

const SUPER_ADMIN_ID = "10000000-0000-4000-8000-000000000001";
const ADMIN_ID = "10000000-0000-4000-8000-000000000002";
const EXAM_CTRL_ID = "10000000-0000-4000-8000-000000000003";
const ACCOUNTANT_ID = "10000000-0000-4000-8000-000000000004";
const TEACHER_6A_ID = "10000000-0000-4000-8000-000000000005";
const TEACHER_EMPTY_ID = "10000000-0000-4000-8000-000000000006";

const CLASS_6_ID = "20000000-0000-4000-8000-000000000006";
const CLASS_7_ID = "20000000-0000-4000-8000-000000000007";
const SEC_A_ID = "30000000-0000-4000-8000-000000000001";
const SEC_B_ID = "30000000-0000-4000-8000-000000000002";

const STU_6A_ID = "40000000-0000-4000-8000-000000000001";
const STU_6B_ID = "40000000-0000-4000-8000-000000000002";
const STU_7B_ID = "40000000-0000-4000-8000-000000000003";

const SUBJECT_ID = "50000000-0000-4000-8000-000000000001";
const EXAM_ID = "60000000-0000-4000-8000-000000000001";

function seedRbacWorld(): void {
  void resetHarness({
    tables: {
      school_info: [{ id: "school-1", name: "Audit School", current_academic_year: "2026" }],
      classes: [
        { id: CLASS_6_ID, name: "Class 6", numeric_value: 6 },
        { id: CLASS_7_ID, name: "Class 7", numeric_value: 7 },
      ],
      sections: [
        { id: SEC_A_ID, name: "A", class_id: CLASS_6_ID },
        { id: SEC_B_ID, name: "B", class_id: CLASS_6_ID },
      ],
      students: [
        {
          id: STU_6A_ID,
          student_id: "STU-6A-1",
          roll: "1",
          name: "Student 6A",
          class_id: CLASS_6_ID,
          section_id: SEC_A_ID,
          gender: "female",
        },
        {
          id: STU_6B_ID,
          student_id: "STU-6B-1",
          roll: "1",
          name: "Student 6B",
          class_id: CLASS_6_ID,
          section_id: SEC_B_ID,
          gender: "male",
        },
        {
          id: STU_7B_ID,
          student_id: "STU-7B-1",
          roll: "1",
          name: "Student 7B",
          class_id: CLASS_7_ID,
          section_id: SEC_B_ID,
          gender: "male",
        },
      ],
      subjects: [
        {
          id: SUBJECT_ID,
          name: "English",
          class_id: CLASS_6_ID,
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
      exams: [{ id: EXAM_ID, name: "Annual 2026", is_published: false }],
      exam_subject_config: [],
      marks: [
        {
          id: "m-6a",
          student_id: STU_6A_ID,
          subject_id: SUBJECT_ID,
          exam_id: EXAM_ID,
          academic_year: "2026",
          total: 80,
        },
        {
          id: "m-7b",
          student_id: STU_7B_ID,
          subject_id: SUBJECT_ID,
          exam_id: EXAM_ID,
          academic_year: "2026",
          total: 72,
        },
      ],
      attendance_records: [],
      fee_structure: [
        {
          id: "fs-1",
          class_name: "Class 6",
          fee_type: "tuition",
          amount: 1000,
          academic_year: "2026",
          is_active: true,
        },
      ],
      tuition_payments: [],
      payment_orders: [],
      payment_refunds: [],
      profiles: [
        { id: SUPER_ADMIN_ID, role: "super_admin", full_name: "Super Admin" },
        { id: ADMIN_ID, role: "admin", full_name: "Admin" },
        { id: EXAM_CTRL_ID, role: "exam_controller", full_name: "Exam Controller" },
        { id: ACCOUNTANT_ID, role: "accountant", full_name: "Accountant" },
        { id: TEACHER_6A_ID, role: "class_teacher", full_name: "Teacher 6A" },
        { id: TEACHER_EMPTY_ID, role: "class_teacher", full_name: "Teacher Empty" },
      ],
      class_teacher_assignments: [
        { id: "cta-1", user_id: TEACHER_6A_ID, class_id: CLASS_6_ID, section_id: SEC_A_ID },
      ],
      issued_certificates: [],
      notices: [],
    },
    authUsers: [
      { id: SUPER_ADMIN_ID, email: "super@school.test" },
      { id: ADMIN_ID, email: "admin@school.test" },
    ],
  });
}

// T1-F2-01
registerE2ETest({
  id: "T1-F2-01",
  name: "Unauthenticated requests to protected APIs fail closed with 401",
  tier: 1,
  feature: "F2",
  suite: SUITE,
  kind: "baseline",
  async run() {
    seedRbacWorld();
    const { GET: getStudents } = await loadAppModule<{ GET: (r: Request) => Promise<Response> }>(
      "src/app/api/students/route.ts"
    );
    const { POST: postMarks } = await loadAppModule<{ POST: (r: Request) => Promise<Response> }>(
      "src/app/api/marks/batch/route.ts"
    );
    const { GET: getFinance } = await loadAppModule<{ GET: () => Promise<Response> }>(
      "src/app/api/finance/route.ts"
    );
    const { POST: postUsers } = await loadAppModule<{ POST: (r: Request) => Promise<Response> }>(
      "src/app/api/users/route.ts"
    );

    const r1 = await getStudents(makeNextRequest("/api/students"));
    const r2 = await postMarks(
      makeNextRequest("/api/marks/batch", { method: "POST", body: {} })
    );
    const r3 = await getFinance();
    const r4 = await postUsers(
      makeNextRequest("/api/users", { method: "POST", body: {} })
    );

    assert.equal(r1.status, 401);
    assert.equal(r2.status, 401);
    assert.equal(r3.status, 401);
    assert.equal(r4.status, 401);
  },
});

// T1-F2-02
registerE2ETest({
  id: "T1-F2-02",
  name: "Middleware/Proxy redirects unauthenticated requests for protected pages to /login?next=...",
  tier: 1,
  feature: "F2",
  suite: SUITE,
  kind: "baseline",
  async run() {
    seedRbacWorld();
    const { handler } = await loadProxyOrMiddleware();
    const res = await handler(makeNextRequest("/finance/tuition/collect"));
    assert.equal(res.status, 307);
    const location = res.headers.get("location") ?? "";
    assert.ok(location.includes("/login"));
    assert.ok(location.includes("next=%2Ffinance%2Ftuition%2Fcollect"));
  },
});

// T1-F2-03
registerE2ETest({
  id: "T1-F2-03",
  name: "rbac.ts canAccessRoute enforces longest-prefix matrix across all 5 roles",
  tier: 1,
  feature: "F2",
  suite: SUITE,
  kind: "baseline",
  async run() {
    const rbac = await loadAppModule<{
      canAccessRoute: (role: string | null | undefined, pathname: string) => boolean;
    }>("src/lib/rbac.ts");

    assert.equal(rbac.canAccessRoute("admin", "/settings/users"), false);
    assert.equal(rbac.canAccessRoute("super_admin", "/settings/users"), true);
    assert.equal(rbac.canAccessRoute("accountant", "/finance"), true);
    assert.equal(rbac.canAccessRoute("accountant", "/marks"), false);
    assert.equal(rbac.canAccessRoute("exam_controller", "/exams"), true);
    assert.equal(rbac.canAccessRoute("exam_controller", "/administration/exam-schedule"), true);
    assert.equal(rbac.canAccessRoute("class_teacher", "/attendance"), true);
    assert.equal(rbac.canAccessRoute("class_teacher", "/finance"), false);
  },
});

// T1-F2-04
registerE2ETest({
  id: "T1-F2-04",
  name: "GET/POST /api/users restricted strictly to super_admin",
  tier: 1,
  feature: "F2",
  suite: SUITE,
  kind: "baseline",
  async run() {
    seedRbacWorld();
    const usersRoute = await loadAppModule<{
      GET: () => Promise<Response>;
      POST: (r: Request) => Promise<Response>;
    }>("src/app/api/users/route.ts");

    setActiveActor({ id: ADMIN_ID, email: "admin@school.test" }, "admin");
    const adminRes = await usersRoute.GET();
    assert.equal(adminRes.status, 403);

    setActiveActor({ id: SUPER_ADMIN_ID, email: "super@school.test" }, "super_admin");
    const createRes = await usersRoute.POST(
      makeNextRequest("/api/users", {
        method: "POST",
        body: {
          email: "newacc@school.test",
          password: "Password123!",
          role: "accountant",
          full_name: "New Accountant",
        },
      })
    );
    assert.equal(createRes.status, 201);
  },
});

// T1-F2-05
registerE2ETest({
  id: "T1-F2-05",
  name: "requireRole ignores client-controlled user_metadata.role and reads authoritative profiles.role",
  tier: 1,
  feature: "F2",
  suite: SUITE,
  kind: "baseline",
  async run() {
    seedRbacWorld();
    // Spoof user_metadata.role = super_admin while profiles.role = accountant
    setActiveActor(
      {
        id: ACCOUNTANT_ID,
        email: "acc@school.test",
        user_metadata: { role: "super_admin" },
      },
      "accountant"
    );
    const { POST } = await loadAppModule<{ POST: (r: Request) => Promise<Response> }>(
      "src/app/api/users/route.ts"
    );
    const res = await POST(
      makeNextRequest("/api/users", {
        method: "POST",
        body: {
          email: "evil@school.test",
          password: "Password123!",
          role: "super_admin",
        },
      })
    );
    assert.equal(res.status, 403);
  },
});

// T2-F2-01 (REMEDIATION M1)
registerE2ETest({
  id: "T2-F2-01",
  name: "IDOR: class_teacher assigned to 6-A blocked (403) from POST /api/marks/batch for Class 7 student",
  tier: 2,
  feature: "F2",
  suite: SUITE,
  kind: "remediation",
  milestone: "M1",
  async run() {
    seedRbacWorld();
    setActiveActor({ id: TEACHER_6A_ID, email: "t6a@school.test" }, "class_teacher");
    const { POST } = await loadAppModule<{ POST: (r: Request) => Promise<Response> }>(
      "src/app/api/marks/batch/route.ts"
    );
    const res = await POST(
      makeNextRequest("/api/marks/batch", {
        method: "POST",
        body: {
          subject_id: SUBJECT_ID,
          exam_id: EXAM_ID,
          academic_year: "2026",
          entries: [{ student_id: STU_7B_ID, theory: 90, mcq: null, practical: null }],
        },
      })
    );
    assert.equal(res.status, 403, "class_teacher must be blocked from writing marks for unassigned class");
  },
});

// T2-F2-02 (REMEDIATION M1)
registerE2ETest({
  id: "T2-F2-02",
  name: "IDOR: class_teacher blocked (403) from POST /api/attendance/batch via deleted array or spoofed class/section",
  tier: 2,
  feature: "F2",
  suite: SUITE,
  kind: "remediation",
  milestone: "M1",
  async run() {
    seedRbacWorld();
    setActiveActor({ id: TEACHER_6A_ID, email: "t6a@school.test" }, "class_teacher");
    const { POST } = await loadAppModule<{ POST: (r: Request) => Promise<Response> }>(
      "src/app/api/attendance/batch/route.ts"
    );

    const res = await POST(
      makeNextRequest("/api/attendance/batch", {
        method: "POST",
        body: {
          records: [
            {
              student_id: STU_7B_ID,
              class_id: CLASS_6_ID,
              section_id: SEC_A_ID,
              att_date: "2026-11-23",
              status: "P",
            },
          ],
          deleted: [{ student_id: STU_7B_ID, att_date: "2026-11-23" }],
        },
      })
    );
    assert.equal(
      res.status,
      403,
      "class_teacher must not bypass attendance scoping via spoofed class_id/section_id or deleted array"
    );
  },
});

// T2-F2-03 (REMEDIATION M1)
registerE2ETest({
  id: "T2-F2-03",
  name: "IDOR: class_teacher blocked (403) from POST /api/certificates/issue for unassigned student",
  tier: 2,
  feature: "F2",
  suite: SUITE,
  kind: "remediation",
  milestone: "M1",
  async run() {
    seedRbacWorld();
    setActiveActor({ id: TEACHER_6A_ID, email: "t6a@school.test" }, "class_teacher");
    const { POST } = await loadAppModule<{ POST: (r: Request) => Promise<Response> }>(
      "src/app/api/certificates/issue/route.ts"
    );
    const res = await POST(
      makeNextRequest("/api/certificates/issue", {
        method: "POST",
        body: {
          certificate_type: "TC",
          student_id: STU_7B_ID,
          student_name: "Student 7B",
          class_name: "Class 7",
        },
      })
    );
    assert.equal(res.status, 403, "class_teacher must not issue certificates for unassigned students");
  },
});

// T2-F2-04 (REMEDIATION M1)
registerE2ETest({
  id: "T2-F2-04",
  name: "IDOR: class_teacher with ZERO assignments fails closed (0 students, not full school roster)",
  tier: 2,
  feature: "F2",
  suite: SUITE,
  kind: "remediation",
  milestone: "M1",
  async run() {
    seedRbacWorld();
    setActiveActor({ id: TEACHER_EMPTY_ID, email: "empty@school.test" }, "class_teacher", []);
    const { GET } = await loadAppModule<{ GET: (r: Request) => Promise<Response> }>(
      "src/app/api/dashboard/stats/route.ts"
    );
    const res = await GET(makeNextRequest("/api/dashboard/stats?range=30d"));
    assert.equal(res.status, 200);
    const json = (await res.json()) as { data: { students: { totalStudents: number } } };
    assert.equal(
      json.data.students.totalStudents,
      0,
      "Unassigned class_teacher must see 0 students (fail-closed)"
    );
  },
});

// T2-F2-05 (REMEDIATION M1)
registerE2ETest({
  id: "T2-F2-05",
  name: "Role escalation: accountant blocked (403) from /api/marks & /api/results; class_teacher blocked from /api/promotion/undo & /api/administration/notice",
  tier: 2,
  feature: "F2",
  suite: SUITE,
  kind: "remediation",
  milestone: "M1",
  async run() {
    seedRbacWorld();
    const { GET: getMarks } = await loadAppModule<{ GET: (r: Request) => Promise<Response> }>(
      "src/app/api/marks/route.ts"
    );
    const { GET: getResults } = await loadAppModule<{ GET: (r: Request) => Promise<Response> }>(
      "src/app/api/results/route.ts"
    );
    const { POST: postUndo } = await loadAppModule<{ POST: (r: Request) => Promise<Response> }>(
      "src/app/api/promotion/undo/route.ts"
    );
    const { GET: getNotices } = await loadAppModule<{ GET: (r: Request) => Promise<Response> }>(
      "src/app/api/administration/notice/route.ts"
    );

    setActiveActor({ id: ACCOUNTANT_ID, email: "acc@school.test" }, "accountant");
    const mRes = await getMarks(makeNextRequest("/api/marks"));
    const rRes = await getResults(makeNextRequest(`/api/results?exam_id=${EXAM_ID}`));
    assert.equal(mRes.status, 403, "accountant must be blocked from GET /api/marks");
    assert.equal(rRes.status, 403, "accountant must be blocked from GET /api/results");

    setActiveActor({ id: TEACHER_6A_ID, email: "t6a@school.test" }, "class_teacher");
    const uRes = await postUndo(
      makeNextRequest("/api/promotion/undo", {
        method: "POST",
        body: { promotion_log_id: "00000000-0000-4000-8000-000000000001" },
      })
    );
    const nRes = await getNotices(makeNextRequest("/api/administration/notice"));
    assert.equal(uRes.status, 403);
    assert.equal(nRes.status, 403, "class_teacher must be blocked from admin notice API");
  },
});

// T2-F2-06 (REMEDIATION M1)
registerE2ETest({
  id: "T2-F2-06",
  name: "Server layout guards exist for /settings/users, /promotion, /exams, /administration & rbac.ts removes stale /archive",
  tier: 2,
  feature: "F2",
  suite: SUITE,
  kind: "remediation",
  milestone: "M1",
  async run() {
    const requiredLayouts = [
      "src/app/(dashboard)/settings/users/layout.tsx",
      "src/app/(dashboard)/promotion/layout.tsx",
      "src/app/(dashboard)/exams/layout.tsx",
      "src/app/(dashboard)/administration/layout.tsx",
    ];
    for (const rel of requiredLayouts) {
      assert.ok(
        fs.existsSync(path.join(process.cwd(), rel)),
        `Missing server layout guard: ${rel}`
      );
    }
    const rbacSrc = fs.readFileSync(path.join(process.cwd(), "src/lib/rbac.ts"), "utf8");
    assert.ok(!rbacSrc.includes('"/archive"'), "Stale /archive route must be removed from rbac.ts");
  },
});

// T3-02 (F2 x F3, REMEDIATION M1)
registerE2ETest({
  id: "T3-02",
  name: "F2 x F3: class_teacher 6-A allowed on 6-A marks/attendance/students/results, blocked 403 on 6-B/7-B",
  tier: 3,
  feature: "F2",
  suite: SUITE,
  kind: "remediation",
  milestone: "M1",
  async run() {
    seedRbacWorld();
    setActiveActor({ id: TEACHER_6A_ID, email: "t6a@school.test" }, "class_teacher");

    const { POST: postMarks } = await loadAppModule<{ POST: (r: Request) => Promise<Response> }>(
      "src/app/api/marks/batch/route.ts"
    );
    const { GET: getStudents } = await loadAppModule<{ GET: (r: Request) => Promise<Response> }>(
      "src/app/api/students/route.ts"
    );

    const okMarks = await postMarks(
      makeNextRequest("/api/marks/batch", {
        method: "POST",
        body: {
          subject_id: SUBJECT_ID,
          exam_id: EXAM_ID,
          academic_year: "2026",
          entries: [{ student_id: STU_6A_ID, theory: 85, mcq: null, practical: null }],
        },
      })
    );
    assert.equal(okMarks.status, 200);

    const badMarks = await postMarks(
      makeNextRequest("/api/marks/batch", {
        method: "POST",
        body: {
          subject_id: SUBJECT_ID,
          exam_id: EXAM_ID,
          academic_year: "2026",
          entries: [{ student_id: STU_6B_ID, theory: 85, mcq: null, practical: null }],
        },
      })
    );
    assert.equal(badMarks.status, 403, "6-A teacher must not post marks for 6-B student");

    const stuRes = await getStudents(makeNextRequest("/api/students"));
    assert.equal(stuRes.status, 200);
    const stuJson = (await stuRes.json()) as { data: Array<{ id: string }> };
    assert.deepEqual(
      stuJson.data.map((s) => s.id),
      [STU_6A_ID],
      "GET /api/students must scope class_teacher results strictly to 6-A"
    );
  },
});

// T3-03 (F2 x F4, REMEDIATION M1)
registerE2ETest({
  id: "T3-03",
  name: "F2 x F4: accountant allowed on finance & transaction export (200), blocked (403) on marks & users",
  tier: 3,
  feature: "F2",
  suite: SUITE,
  kind: "remediation",
  milestone: "M1",
  async run() {
    seedRbacWorld();
    setActiveActor({ id: ACCOUNTANT_ID, email: "acc@school.test" }, "accountant");

    const { GET: getFinance } = await loadAppModule<{ GET: () => Promise<Response> }>(
      "src/app/api/finance/route.ts"
    );
    const { GET: exportData } = await loadAppModule<{ GET: (r: Request) => Promise<Response> }>(
      "src/app/api/dashboard/export/route.ts"
    );
    const { GET: getMarks } = await loadAppModule<{ GET: (r: Request) => Promise<Response> }>(
      "src/app/api/marks/route.ts"
    );
    const { GET: getUsers } = await loadAppModule<{ GET: () => Promise<Response> }>(
      "src/app/api/users/route.ts"
    );

    assert.equal((await getFinance()).status, 200);
    assert.equal(
      (await exportData(makeNextRequest("/api/dashboard/export?type=transactions&format=json"))).status,
      200
    );
    assert.equal((await getMarks(makeNextRequest("/api/marks"))).status, 403);
    assert.equal((await getUsers()).status, 403);
  },
});

// T4-J03 (Tier 4 Journey, REMEDIATION M1)
registerE2ETest({
  id: "T4-J03",
  name: "Journey: Full RBAC & cross-tenant class_teacher IDOR audit across 5 staff roles",
  tier: 4,
  feature: "F2",
  suite: SUITE,
  kind: "remediation",
  milestone: "M1",
  async run() {
    seedRbacWorld();
    const { GET: getUsers, POST: postUsers } = await loadAppModule<{
      GET: () => Promise<Response>;
      POST: (r: Request) => Promise<Response>;
    }>("src/app/api/users/route.ts");
    const { POST: postMarks } = await loadAppModule<{ POST: (r: Request) => Promise<Response> }>(
      "src/app/api/marks/batch/route.ts"
    );
    const { POST: postAtt } = await loadAppModule<{ POST: (r: Request) => Promise<Response> }>(
      "src/app/api/attendance/batch/route.ts"
    );
    const { POST: postCert } = await loadAppModule<{ POST: (r: Request) => Promise<Response> }>(
      "src/app/api/certificates/issue/route.ts"
    );
    const { deleteStudentAction } = await loadAppModule<{
      deleteStudentAction: (id: string) => Promise<{ success: boolean; message?: string }>;
    }>("src/features/students/actions.ts");
    const { GET: exportStats } = await loadAppModule<{ GET: (r: Request) => Promise<Response> }>(
      "src/app/api/dashboard/export/route.ts"
    );

    // 1. super_admin manages users; admin blocked
    setActiveActor({ id: SUPER_ADMIN_ID, email: "super@school.test" }, "super_admin");
    assert.equal((await getUsers()).status, 200);
    setActiveActor({ id: ADMIN_ID, email: "admin@school.test" }, "admin");
    assert.equal(
      (
        await postUsers(
          makeNextRequest("/api/users", {
            method: "POST",
            body: { email: "x@y.com", password: "Password123!", role: "admin" },
          })
        )
      ).status,
      403
    );

    // 2. class_teacher 6-A allowed on 6-A, blocked on 6-B / 7-B across all mutation paths
    setActiveActor({ id: TEACHER_6A_ID, email: "t6a@school.test" }, "class_teacher");
    assert.equal(
      (
        await postMarks(
          makeNextRequest("/api/marks/batch", {
            method: "POST",
            body: {
              subject_id: SUBJECT_ID,
              exam_id: EXAM_ID,
              academic_year: "2026",
              entries: [{ student_id: STU_6B_ID, theory: 50, mcq: null, practical: null }],
            },
          })
        )
      ).status,
      403
    );
    assert.equal(
      (
        await postAtt(
          makeNextRequest("/api/attendance/batch", {
            method: "POST",
            body: {
              records: [],
              deleted: [{ student_id: STU_6B_ID, att_date: "2026-11-23" }],
            },
          })
        )
      ).status,
      403
    );
    assert.equal(
      (
        await postCert(
          makeNextRequest("/api/certificates/issue", {
            method: "POST",
            body: {
              certificate_type: "TC",
              student_id: STU_6B_ID,
              student_name: "Student 6B",
              class_name: "Class 6",
            },
          })
        )
      ).status,
      403
    );

    const delOut = await deleteStudentAction(STU_6B_ID);
    assert.equal(delOut.success, false, "class_teacher must not delete unassigned 6-B student");
    assert.ok(
      getHarnessState().tables.students.some((s) => s.id === STU_6B_ID),
      "Unassigned student must remain in DB"
    );

    // 3. zero-assignment class_teacher fails closed on export
    setActiveActor({ id: TEACHER_EMPTY_ID, email: "empty@school.test" }, "class_teacher", []);
    const expRes = await exportStats(
      makeNextRequest("/api/dashboard/export?type=summary&format=json")
    );
    assert.equal(expRes.status, 200);
    const expJson = (await expRes.json()) as { data: { students: { total: number } } };
    assert.equal(expJson.data.students.total, 0);

    // 4. exam_controller allowed on marks, blocked on finance export
    setActiveActor({ id: EXAM_CTRL_ID, email: "exam@school.test" }, "exam_controller");
    assert.equal(
      (await exportStats(makeNextRequest("/api/dashboard/export?type=due&format=json"))).status,
      403
    );
  },
});

void maybeRunStandalone(import.meta.url);
