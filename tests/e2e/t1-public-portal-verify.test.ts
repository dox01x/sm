import "./harness/bootstrap";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { getHarnessState } from "./harness/bootstrap";
import {
  loadAppModule,
  loadProxyOrMiddleware,
  makeNextRequest,
  nextUniqueTestIp,
  resetHarness,
  setActiveActor,
  withEnv,
} from "./harness/request";
import { maybeRunStandalone, registerE2ETest } from "./harness/runner";

const SUITE = "t1-public-portal-verify";

const CLASS_6_ID = "11111111-1111-4111-8111-111111111106";
const CLASS_6_DUP_ID = "11111111-1111-4111-8111-111111111196";
const SEC_A_ID = "22222222-2222-4222-8222-222222222201";
const STUDENT_1_ID = "33333333-3333-4333-8333-333333333301";
const STUDENT_2_ID = "33333333-3333-4333-8333-333333333302";
const SUBJECT_MATH_ID = "44444444-4444-4444-8444-444444444401";
const EXAM_PUB_ID = "55555555-5555-4555-8555-555555555501";
const EXAM_UNPUB_ID = "55555555-5555-4555-8555-555555555502";
const TEACHER_1_ID = "66666666-6666-4666-8666-666666666601";
const ROOM_1_ID = "77777777-7777-4777-8777-777777777701";
const ADMIN_ID = "88888888-8888-4888-8888-888888888801";

interface SchoolInfoRoute {
  GET: () => Promise<Response>;
}

interface PortalClassesRoute {
  GET: () => Promise<Response>;
}

interface PortalAuthRoute {
  POST: (req: Request) => Promise<Response>;
  DELETE: () => Promise<Response>;
}

interface PortalDataRoute {
  GET: (req: Request) => Promise<Response>;
}

interface NoticeRoute {
  POST: (req: Request) => Promise<Response>;
}

interface CertificatesIssueRoute {
  POST: (req: Request) => Promise<Response>;
}

interface PortalSessionModule {
  PORTAL_SESSION_COOKIE: string;
  createPortalSessionToken: (studentId: string) => string;
  verifyPortalSessionToken: (token: string | undefined | null) => string | null;
}

interface PrintCoreModule {
  renderWatermark: (school: { name?: string | null; logo_url?: string | null } | null) => string;
}

interface AcademicDocsModule {
  generateTransferCertificateHtml: (
    data: Record<string, unknown>,
    school: Record<string, unknown> | null,
    options?: { serialNumber?: string }
  ) => string;
  generateTestimonialHtml: (
    data: Record<string, unknown>,
    school: Record<string, unknown> | null,
    options?: { serialNumber?: string }
  ) => string;
}

function seedPortalWorld(): void {
  const year = new Date().getFullYear();
  void resetHarness({
    tables: {
      school_info: [
        {
          id: "school-1",
          name: "Model Academy",
          address: "12 Green Road, Dhaka",
          phone: "01700000000",
          email: "info@modelacademy.edu",
          logo_url: "/logo.png",
          website: "https://modelacademy.edu",
          eiin: "100200",
          school_code: "MA-01",
          principal_name: "Dr. Rahman",
          established_year: "1995",
          current_academic_year: String(year),
          paper_checking_rate: 45,
          exam_duty_rate: 500,
          guest_invigilators: [{ name: "External Invigilator", fee: 1200 }],
        },
      ],
      classes: [
        { id: CLASS_6_ID, name: "Class 6", numeric_value: 6 },
        { id: CLASS_6_DUP_ID, name: "6", numeric_value: 6 },
      ],
      sections: [{ id: SEC_A_ID, name: "A", class_id: CLASS_6_ID }],
      students: [
        {
          id: STUDENT_1_ID,
          student_id: "STU-2026-01",
          roll: "1",
          name: "Amina Khatun",
          phone: "01711000001",
          guardian_email: "amina.guardian@modelacademy.edu",
          class_id: CLASS_6_ID,
          section_id: SEC_A_ID,
        },
        {
          id: STUDENT_2_ID,
          student_id: "STU-2026-02",
          roll: "2",
          name: "Bilal Hossain",
          phone: "01722000002",
          guardian_email: "bilal.guardian@modelacademy.edu",
          class_id: CLASS_6_ID,
          section_id: SEC_A_ID,
        },
      ],
      portal_otp_challenges: [],
      teachers: [
        {
          id: TEACHER_1_ID,
          name: "Prof. Karim",
          phone: "01899887766",
          designation: "Senior Lecturer",
        },
      ],
      rooms: [{ id: ROOM_1_ID, name: "Room 101", room_type: "classroom" }],
      subjects: [
        {
          id: SUBJECT_MATH_ID,
          name: "Mathematics",
          full_marks: 100,
          pass_marks: 33,
          has_theory: true,
          has_mcq: false,
          has_practical: false,
        },
      ],
      exams: [
        {
          id: EXAM_PUB_ID,
          name: "Half Yearly 2026",
          exam_type: "semester",
          term: "1",
          is_published: true,
          created_at: "2026-06-01T00:00:00Z",
        },
        {
          id: EXAM_UNPUB_ID,
          name: "Final Secret Draft 2026",
          exam_type: "semester",
          term: "3",
          is_published: false,
          created_at: "2026-11-01T00:00:00Z",
        },
      ],
      marks: [
        {
          id: "mark-1",
          student_id: STUDENT_1_ID,
          subject_id: SUBJECT_MATH_ID,
          exam_id: EXAM_PUB_ID,
          total: 88,
        },
        {
          id: "mark-secret",
          student_id: STUDENT_1_ID,
          subject_id: SUBJECT_MATH_ID,
          exam_id: EXAM_UNPUB_ID,
          total: 99,
        },
      ],
      results: [
        {
          id: "res-1",
          student_id: STUDENT_1_ID,
          exam_id: EXAM_PUB_ID,
          gpa: 5.0,
          grade: "A+",
          total_marks: 88,
          total_full_marks: 100,
          percentage: 88,
          created_at: "2026-06-15T00:00:00Z",
        },
      ],
      grading_rules: [],
      attendance_records: [
        { id: "att-1", student_id: STUDENT_1_ID, att_date: `${year}-11-01`, status: "P" },
        { id: "att-2", student_id: STUDENT_1_ID, att_date: `${year}-11-02`, status: "A" },
      ],
      fee_structure: [
        {
          id: "fee-1",
          class_name: "Class 6",
          fee_type: "tuition",
          amount: 1500,
          academic_year: String(year),
          is_active: true,
        },
      ],
      tuition_payments: [],
      class_routines: [
        {
          id: "rt-1",
          class_id: CLASS_6_ID,
          section_id: SEC_A_ID,
          subject_id: SUBJECT_MATH_ID,
          teacher_id: TEACHER_1_ID,
          room_id: ROOM_1_ID,
          day_of_week: 0,
          start_time: "09:00",
          end_time: "09:45",
        },
      ],
      routine_settings: [{ id: "rs-1", periods_per_day: 6 }],
      exam_schedules: [],
      notices: [
        {
          id: "n-1",
          title: "Winter Vacation",
          content: "School closed on Dec 20",
          audience: "students",
          priority: "normal",
          is_published: true,
          created_at: "2026-11-10T00:00:00Z",
        },
        {
          id: "n-2",
          title: "Staff Grading Meeting",
          content: "Teachers only at 3pm",
          audience: "teachers",
          priority: "high",
          is_published: true,
          created_at: "2026-11-11T00:00:00Z",
        },
      ],
      issued_certificates: [
        {
          id: "cert-1",
          serial_number: "RCP-2026-000001",
          certificate_type: "TC",
          student_name: "Amina Khatun",
          class_name: "Class 6",
          academic_year: String(year),
          created_at: "2026-11-01T00:00:00Z",
          revoked_at: null,
        },
      ],
    },
  });
}

// T1-F1-01
registerE2ETest({
  id: "T1-F1-01",
  name: "Unauthenticated GET /api/school-info returns branding fields",
  tier: 1,
  feature: "F1",
  suite: SUITE,
  kind: "baseline",
  async run() {
    seedPortalWorld();
    const { GET } = await loadAppModule<SchoolInfoRoute>("src/app/api/school-info/route.ts");
    const res = await GET();
    assert.equal(res.status, 200);
    const json = (await res.json()) as { success: boolean; data: Record<string, unknown> };
    assert.equal(json.success, true);
    assert.equal(json.data.name, "Model Academy");
    assert.equal(json.data.eiin, "100200");
  },
});

// T1-F1-02
registerE2ETest({
  id: "T1-F1-02",
  name: "GET /api/portal/classes returns deduplicated active classes",
  tier: 1,
  feature: "F1",
  suite: SUITE,
  kind: "baseline",
  async run() {
    seedPortalWorld();
    const { GET } = await loadAppModule<PortalClassesRoute>("src/app/api/portal/classes/route.ts");
    const res = await GET();
    assert.equal(res.status, 200);
    const json = (await res.json()) as { classes: Array<{ id: string; name: string }> };
    assert.ok(Array.isArray(json.classes));
    assert.ok(json.classes.some((c) => c.id === CLASS_6_ID));
    assert.ok(!json.classes.some((c) => c.id === CLASS_6_DUP_ID), "Empty duplicate seed must be excluded");
  },
});

// T1-F1-03
registerE2ETest({
  id: "T1-F1-03",
  name: "Portal Email OTP flow (request-otp -> verify /api/portal/auth) sets HttpOnly cookie",
  tier: 1,
  feature: "F1",
  suite: SUITE,
  kind: "baseline",
  async run() {
    seedPortalWorld();
    const { POST: requestOtp } = await loadAppModule<{ POST: (req: Request) => Promise<Response> }>(
      "src/app/api/portal/auth/request-otp/route.ts"
    );
    const { POST: verifyOtp } = await loadAppModule<PortalAuthRoute>(
      "src/app/api/portal/auth/route.ts"
    );

    const ip = nextUniqueTestIp();
    const otpReq = makeNextRequest("/api/portal/auth/request-otp", {
      method: "POST",
      headers: { "x-forwarded-for": ip },
      body: { identifier: "1", phone: "+8801711-000001" },
    });
    const otpRes = await requestOtp(otpReq);
    assert.equal(otpRes.status, 200);
    const otpJson = (await otpRes.json()) as {
      success: boolean;
      challenge_id: string;
      masked_email: string;
      dev_mock_otp?: string;
    };
    assert.equal(otpJson.success, true);
    assert.ok(otpJson.challenge_id);
    assert.ok(otpJson.masked_email.includes("@modelacademy.edu"));
    assert.ok(otpJson.dev_mock_otp && /^\d{6}$/.test(otpJson.dev_mock_otp));

    const verifyReq = makeNextRequest("/api/portal/auth", {
      method: "POST",
      headers: { "x-forwarded-for": ip },
      body: { challenge_id: otpJson.challenge_id, otp: otpJson.dev_mock_otp },
    });
    const res = await verifyOtp(verifyReq);
    assert.equal(res.status, 200);
    const json = (await res.json()) as { success: boolean; student: { id: string } };
    assert.equal(json.success, true);
    assert.equal(json.student.id, STUDENT_1_ID);

    const setCookie = res.headers.get("set-cookie") ?? "";
    assert.ok(setCookie.includes("portal_session="), "Must set portal_session cookie");
    assert.ok(setCookie.toLowerCase().includes("httponly"), "Cookie must be HttpOnly");
    assert.ok(setCookie.toLowerCase().includes("samesite=lax"), "Cookie must be SameSite=lax");
  },
});

// T1-F1-04
registerE2ETest({
  id: "T1-F1-04",
  name: "GET /api/portal/data returns marks for published exams only, attendance, dues, routine, notices",
  tier: 1,
  feature: "F1",
  suite: SUITE,
  kind: "baseline",
  async run() {
    seedPortalWorld();
    const { createPortalSessionToken, PORTAL_SESSION_COOKIE } =
      await loadAppModule<PortalSessionModule>("src/lib/portal-session.ts");
    const { GET } = await loadAppModule<PortalDataRoute>("src/app/api/portal/data/route.ts");

    const token = createPortalSessionToken(STUDENT_1_ID);
    const req = makeNextRequest("/api/portal/data", {
      cookies: { [PORTAL_SESSION_COOKIE]: token },
    });
    const res = await GET(req);
    assert.equal(res.status, 200);
    const json = (await res.json()) as {
      success: boolean;
      publishedExams: Array<{ id: string }>;
      marks: Array<{ total: number }>;
      attendance: { summary: { totalDays: number } };
      finance: { dues: { monthlyTuitionRate: number; totalOutstanding: number } };
    };
    assert.equal(json.success, true);
    assert.deepEqual(
      json.publishedExams.map((e) => e.id),
      [EXAM_PUB_ID]
    );
    assert.equal(json.marks.length, 1);
    assert.equal(json.marks[0].total, 88);
    assert.equal(json.attendance.summary.totalDays, 2);
    assert.equal(json.finance.dues.monthlyTuitionRate, 1500);
    assert.ok(json.finance.dues.totalOutstanding >= 1500);
  },
});

// T1-F1-05
registerE2ETest({
  id: "T1-F1-05",
  name: "DELETE /api/portal/auth clears portal_session & verify_document_by_serial handles valid/revoked/not-found",
  tier: 1,
  feature: "F1",
  suite: SUITE,
  kind: "baseline",
  async run() {
    seedPortalWorld();
    const { DELETE } = await loadAppModule<PortalAuthRoute>("src/app/api/portal/auth/route.ts");
    const delRes = await DELETE();
    assert.equal(delRes.status, 200);
    const setCookie = delRes.headers.get("set-cookie") ?? "";
    assert.ok(setCookie.includes("portal_session="));
    assert.ok(setCookie.toLowerCase().includes("max-age=0"));

    const { createAdminClient } = await loadAppModule<{
      createAdminClient: () => {
        rpc: (fn: string, args: Record<string, unknown>) => Promise<{ data: Record<string, unknown> }>;
      };
    }>("src/lib/supabase/admin.ts");
    const admin = createAdminClient();

    const validRes = await admin.rpc("verify_document_by_serial", { p_serial: "RCP-2026-000001" });
    assert.equal(validRes.data.valid, true);
    assert.equal(validRes.data.revoked, false);

    getHarnessState().tables.issued_certificates[0].revoked_at = new Date().toISOString();
    const revokedRes = await admin.rpc("verify_document_by_serial", { p_serial: "RCP-2026-000001" });
    assert.equal(revokedRes.data.valid, false);
    assert.equal(revokedRes.data.revoked, true);

    const missingRes = await admin.rpc("verify_document_by_serial", { p_serial: "UNKNOWN-999" });
    assert.equal(missingRes.data.valid, false);
    assert.equal(missingRes.data.revoked, false);

    const verifyPageSrc = fs.readFileSync(
      path.join(process.cwd(), "src/app/verify/[serial]/page.tsx"),
      "utf8"
    );
    assert.ok(verifyPageSrc.includes("Verified Authentic Document"));
    assert.ok(verifyPageSrc.includes("Document Revoked or Voided"));
    assert.ok(verifyPageSrc.includes("Record Not Found"));
  },
});

// T2-F1-01 (REMEDIATION M1)
registerE2ETest({
  id: "T2-F1-01",
  name: "GET /api/school-info must not leak internal operational rates unauthenticated",
  tier: 2,
  feature: "F1",
  suite: SUITE,
  kind: "remediation",
  milestone: "M1",
  async run() {
    seedPortalWorld();
    const { GET } = await loadAppModule<SchoolInfoRoute>("src/app/api/school-info/route.ts");
    const res = await GET();
    assert.equal(res.status, 200);
    const json = (await res.json()) as { data: Record<string, unknown> };
    assert.equal(json.data.paper_checking_rate, undefined, "paper_checking_rate must not be exposed publicly");
    assert.equal(json.data.exam_duty_rate, undefined, "exam_duty_rate must not be exposed publicly");
    assert.equal(json.data.guest_invigilators, undefined, "guest_invigilators must not be exposed publicly");
  },
});

// T2-F1-02 (REMEDIATION M1)
registerE2ETest({
  id: "T2-F1-02",
  name: "GET /api/portal/data must not leak teachers.phone or internal school_info rates",
  tier: 2,
  feature: "F1",
  suite: SUITE,
  kind: "remediation",
  milestone: "M1",
  async run() {
    seedPortalWorld();
    const { createPortalSessionToken, PORTAL_SESSION_COOKIE } =
      await loadAppModule<PortalSessionModule>("src/lib/portal-session.ts");
    const { GET } = await loadAppModule<PortalDataRoute>("src/app/api/portal/data/route.ts");

    const req = makeNextRequest("/api/portal/data", {
      cookies: { [PORTAL_SESSION_COOKIE]: createPortalSessionToken(STUDENT_1_ID) },
    });
    const res = await GET(req);
    assert.equal(res.status, 200);
    const json = (await res.json()) as {
      schoolInfo: Record<string, unknown>;
      classRoutine: { routines: Array<{ teachers?: Record<string, unknown> | null }> };
    };
    assert.equal(json.schoolInfo.paper_checking_rate, undefined, "schoolInfo must not expose internal rates");
    assert.equal(
      json.classRoutine.routines[0]?.teachers?.phone,
      undefined,
      "teachers.phone must not be exposed in student portal"
    );
  },
});

// T2-F1-03
registerE2ETest({
  id: "T2-F1-03",
  name: "POST /api/portal/auth/request-otp enforces rate limit, blocks LIKE wildcards, and /portal/data ignores query student_id",
  tier: 2,
  feature: "F1",
  suite: SUITE,
  kind: "baseline",
  async run() {
    seedPortalWorld();
    const { POST } = await loadAppModule<{ POST: (req: Request) => Promise<Response> }>(
      "src/app/api/portal/auth/request-otp/route.ts"
    );
    const { createPortalSessionToken, PORTAL_SESSION_COOKIE } =
      await loadAppModule<PortalSessionModule>("src/lib/portal-session.ts");
    const { GET } = await loadAppModule<PortalDataRoute>("src/app/api/portal/data/route.ts");

    const ip = nextUniqueTestIp();
    for (let i = 0; i < 5; i++) {
      const r = await POST(
        makeNextRequest("/api/portal/auth/request-otp", {
          method: "POST",
          headers: { "x-forwarded-for": ip },
          body: { identifier: "1", phone: "01999999999" },
        })
      );
      assert.equal(r.status, 401);
    }
    const sixth = await POST(
      makeNextRequest("/api/portal/auth/request-otp", {
        method: "POST",
        headers: { "x-forwarded-for": ip },
        body: { identifier: "1", phone: "01999999999" },
      })
    );
    assert.equal(sixth.status, 429);

    // Wildcard % attempt from clean IP
    const wildcardRes = await POST(
      makeNextRequest("/api/portal/auth/request-otp", {
        method: "POST",
        headers: { "x-forwarded-for": nextUniqueTestIp() },
        body: { identifier: "%", phone: "01711000001" },
      })
    );
    assert.ok(wildcardRes.status === 400 || wildcardRes.status === 401);

    // /api/portal/data ignores student_id query param
    const dataRes = await GET(
      makeNextRequest(`/api/portal/data?student_id=${STUDENT_2_ID}`, {
        cookies: { [PORTAL_SESSION_COOKIE]: createPortalSessionToken(STUDENT_1_ID) },
      })
    );
    assert.equal(dataRes.status, 200);
    const dataJson = (await dataRes.json()) as { student: { id: string } };
    assert.equal(dataJson.student.id, STUDENT_1_ID, "Query param student_id must be ignored");
  },
});

// T2-F1-04
registerE2ETest({
  id: "T2-F1-04",
  name: "verifyPortalSessionToken rejects tampered/expired tokens and fails closed in prod without secret",
  tier: 2,
  feature: "F1",
  suite: SUITE,
  kind: "baseline",
  async run() {
    const portalSession = await loadAppModule<PortalSessionModule>("src/lib/portal-session.ts");
    const valid = portalSession.createPortalSessionToken(STUDENT_1_ID);
    assert.equal(portalSession.verifyPortalSessionToken(valid), STUDENT_1_ID);

    const lastChar = valid.slice(-1);
    const tampered = valid.slice(0, -1) + (lastChar === "a" ? "b" : "a");
    assert.equal(portalSession.verifyPortalSessionToken(tampered), null);
    assert.equal(portalSession.verifyPortalSessionToken("unsigned.token"), null);
    assert.equal(portalSession.verifyPortalSessionToken(null), null);

    await withEnv(
      { NODE_ENV: "production", PORTAL_SESSION_SECRET: undefined },
      () => {
        assert.throws(
          () => portalSession.createPortalSessionToken(STUDENT_1_ID),
          /Critical Security Configuration Error/
        );
      }
    );
  },
});

// T2-F1-05 (REMEDIATION M1)
registerE2ETest({
  id: "T2-F1-05",
  name: "POST /api/portal/auth/request-otp keys rate limit on cf-connecting-ip so rotating x-forwarded-for cannot bypass",
  tier: 2,
  feature: "F1",
  suite: SUITE,
  kind: "remediation",
  milestone: "M1",
  async run() {
    seedPortalWorld();
    const { POST } = await loadAppModule<{ POST: (req: Request) => Promise<Response> }>(
      "src/app/api/portal/auth/request-otp/route.ts"
    );
    const cfIp = nextUniqueTestIp();

    for (let i = 0; i < 5; i++) {
      const r = await POST(
        makeNextRequest("/api/portal/auth/request-otp", {
          method: "POST",
          headers: {
            "cf-connecting-ip": cfIp,
            "x-forwarded-for": nextUniqueTestIp(),
          },
          body: { identifier: "1", phone: "01999999999" },
        })
      );
      assert.equal(r.status, 401);
    }

    const sixth = await POST(
      makeNextRequest("/api/portal/auth/request-otp", {
        method: "POST",
        headers: {
          "cf-connecting-ip": cfIp,
          "x-forwarded-for": nextUniqueTestIp(),
        },
        body: { identifier: "1", phone: "01999999999" },
      })
    );
    assert.equal(
      sixth.status,
      429,
      "6th attempt with same cf-connecting-ip and rotated x-forwarded-for must be rate-limited"
    );
  },
});

// T2-F1-06 (REMEDIATION M1)
registerE2ETest({
  id: "T2-F1-06",
  name: "Certificate issuance and /verify/[serial] protect against sequential serial enumeration",
  tier: 2,
  feature: "F1",
  suite: SUITE,
  kind: "remediation",
  milestone: "M1",
  async run() {
    seedPortalWorld();
    setActiveActor({ id: ADMIN_ID, email: "admin@school.test" }, "admin");
    const { POST } = await loadAppModule<CertificatesIssueRoute>(
      "src/app/api/certificates/issue/route.ts"
    );
    const res = await POST(
      makeNextRequest("/api/certificates/issue", {
        method: "POST",
        body: {
          certificate_type: "TC",
          student_id: STUDENT_1_ID,
          student_name: "Amina Khatun",
          class_name: "Class 6",
        },
      })
    );
    assert.equal(res.status, 200);
    const json = (await res.json()) as {
      data: { serial_number: string; verify_url: string; verification_code?: string };
    };
    const verifyPageSrc = fs.readFileSync(
      path.join(process.cwd(), "src/app/verify/[serial]/page.tsx"),
      "utf8"
    );
    const hasVerificationCode =
      Boolean(json.data.verification_code) ||
      json.data.verify_url.includes("code=") ||
      verifyPageSrc.includes("rateLimit") ||
      verifyPageSrc.includes("verification_code");
    assert.ok(
      hasVerificationCode,
      "Public /verify/[serial] and issued verify_url must include verification code or rate limiting to block sequential enumeration"
    );
  },
});

// T3-10 (F5 x F1, BASELINE)
registerE2ETest({
  id: "T3-10",
  name: "F5 x F1: Admin publishes student & teacher notices -> Student Portal sees only student/all notices",
  tier: 3,
  feature: "F1",
  suite: SUITE,
  kind: "baseline",
  async run() {
    seedPortalWorld();
    setActiveActor({ id: ADMIN_ID, email: "admin@school.test" }, "admin");
    const { POST: postNotice } = await loadAppModule<NoticeRoute>(
      "src/app/api/administration/notice/route.ts"
    );
    const { createPortalSessionToken, PORTAL_SESSION_COOKIE } =
      await loadAppModule<PortalSessionModule>("src/lib/portal-session.ts");
    const { GET: getPortalData } = await loadAppModule<PortalDataRoute>(
      "src/app/api/portal/data/route.ts"
    );

    const nStu = await postNotice(
      makeNextRequest("/api/administration/notice", {
        method: "POST",
        body: {
          title: "Science Fair",
          content: "Submit projects Friday",
          audience: "students",
          is_published: true,
        },
      })
    );
    assert.equal(nStu.status, 201);

    const nTch = await postNotice(
      makeNextRequest("/api/administration/notice", {
        method: "POST",
        body: {
          title: "Confidential Payroll Audit",
          content: "Teachers only",
          audience: "teachers",
          is_published: true,
        },
      })
    );
    assert.equal(nTch.status, 201);

    const portalRes = await getPortalData(
      makeNextRequest("/api/portal/data", {
        cookies: { [PORTAL_SESSION_COOKIE]: createPortalSessionToken(STUDENT_1_ID) },
      })
    );
    assert.equal(portalRes.status, 200);
    const portalJson = (await portalRes.json()) as {
      notices: Array<{ title: string; audience: string }>;
    };
    assert.ok(portalJson.notices.some((n) => n.title === "Science Fair"));
    assert.ok(!portalJson.notices.some((n) => n.audience === "teachers"));
  },
});

// T3-12 (F1 x F8, REMEDIATION M3)
registerE2ETest({
  id: "T3-12",
  name: "F1 x F8: proxy.ts handles unauthenticated /portal/login without calling supabase.auth.getUser()",
  tier: 3,
  feature: "F1",
  suite: SUITE,
  kind: "remediation",
  milestone: "M3",
  async run() {
    seedPortalWorld();
    const { kind, handler } = await loadProxyOrMiddleware();
    assert.equal(kind, "proxy", "Next.js 16 src/proxy.ts must replace src/middleware.ts");
    const res = await handler(makeNextRequest("/portal/login"));
    assert.equal(res.status, 200);
    assert.equal(
      getHarnessState().authGetUserCalls,
      0,
      "Unauthenticated /portal/login must skip updateSession/auth.getUser()"
    );
  },
});

// T4-J07 (Tier 4 Journey, REMEDIATION M4)
registerE2ETest({
  id: "T4-J07",
  name: "Journey: Certificate issuance -> QR /verify/<serial> + sanitizeLogoUrl watermark -> revocation check",
  tier: 4,
  feature: "F1",
  suite: SUITE,
  kind: "remediation",
  milestone: "M4",
  async run() {
    seedPortalWorld();
    setActiveActor({ id: ADMIN_ID, email: "admin@school.test" }, "admin");

    const { POST: issueCert } = await loadAppModule<CertificatesIssueRoute>(
      "src/app/api/certificates/issue/route.ts"
    );
    const academicDocs = await loadAppModule<AcademicDocsModule>(
      "src/lib/print/templates/academic-docs.ts"
    );
    const printCore = await loadAppModule<PrintCoreModule>("src/lib/print/core.ts");

    const issueRes = await issueCert(
      makeNextRequest("/api/certificates/issue", {
        method: "POST",
        body: {
          certificate_type: "TC",
          student_id: STUDENT_1_ID,
          student_name: "Amina Khatun",
          student_roll: "1",
          class_name: "Class 6",
          academic_year: "2026",
        },
      })
    );
    assert.equal(issueRes.status, 200);
    const issueJson = (await issueRes.json()) as {
      data: { serial_number: string; verify_url: string; persisted: boolean };
    };
    assert.equal(issueJson.data.persisted, true);
    assert.ok(issueJson.data.serial_number.startsWith("TC-"));

    const tcHtml = academicDocs.generateTransferCertificateHtml(
      {
        studentName: "Amina Khatun",
        roll: "1",
        lastClass: "Class 6",
        academicYear: "2026",
      },
      { name: "Model Academy", logo_url: "/logo.png" },
      { serialNumber: issueJson.data.serial_number }
    );
    assert.ok(tcHtml.includes(issueJson.data.serial_number));
    assert.ok(!tcHtml.includes("৳"));

    // XSS logo_url in renderWatermark must be sanitized (M4)
    const unsafeWatermark = printCore.renderWatermark({
      name: "Model Academy",
      logo_url: "javascript:alert(1)",
    });
    assert.ok(
      !unsafeWatermark.includes("javascript:"),
      "renderWatermark must sanitize dangerous logo_url protocols"
    );

    const { createAdminClient } = await loadAppModule<{
      createAdminClient: () => {
        rpc: (fn: string, args: Record<string, unknown>) => Promise<{ data: Record<string, unknown> }>;
      };
    }>("src/lib/supabase/admin.ts");
    const admin = createAdminClient();
    const v1 = await admin.rpc("verify_document_by_serial", {
      p_serial: issueJson.data.serial_number,
    });
    assert.equal(v1.data.valid, true);

    // Revoke and re-verify
    const row = getHarnessState().tables.issued_certificates.find(
      (c) => c.serial_number === issueJson.data.serial_number
    );
    assert.ok(row);
    row.revoked_at = new Date().toISOString();
    const v2 = await admin.rpc("verify_document_by_serial", {
      p_serial: issueJson.data.serial_number,
    });
    assert.equal(v2.data.valid, false);
    assert.equal(v2.data.revoked, true);
  },
});

void maybeRunStandalone(import.meta.url);
