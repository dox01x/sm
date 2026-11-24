import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../../src/lib/database.types";
import {
  attendanceImportSchema,
  createUserSchema,
  examScheduleUpsertSchema,
  noticeUpsertSchema,
  promotionUndoSchema,
  routineUpsertSchema,
  sheetsFetchSchema,
  teacherShiftPostSchema,
} from "../../src/lib/schemas/api";
import { canAccessRoute, type UserRole } from "../../src/lib/rbac";
import { CANONICAL_PERMISSION_MATRIX } from "../../src/lib/rbac/permissions-map";
import {
  getAssignedClasses,
  isDevAuthDisabled,
  sanitizeApiError,
} from "../../src/lib/api-auth";
import {
  checkMemoryRateLimit,
  extractClientIp,
} from "../../src/lib/rate-limit";
import {
  calculateDateRangeBounds,
  fetchStudentRoster,
  getActivityFeed,
  getAttendanceMetrics,
  getStudentMetrics,
  type DashboardFilters,
  type UserRoleContext,
} from "../../src/lib/dashboard/dashboard-service";
import {
  generateReceiptNumber,
  generateSlipNumber,
} from "../../src/lib/finance-utils";
import nextConfig from "../../next.config";

const UUID_1 = "11111111-1111-4111-8111-111111111111";
const UUID_2 = "22222222-2222-4222-8222-222222222222";
const UUID_3 = "33333333-3333-4333-8333-333333333333";
const UUID_4 = "44444444-4444-4444-8444-444444444444";

interface MockRow {
  [key: string]: unknown;
}

function createTypedMockSupabase(
  dataMap: Record<string, MockRow[]>,
  options?: { errorTables?: Set<string>; rpcNull?: boolean }
): SupabaseClient<Database> {
  const errorTables = options?.errorTables ?? new Set<string>();

  return {
    rpc: async () => {
      if (options?.rpcNull) {
        return { data: null, error: { message: "RPC unavailable" } };
      }
      return { data: "RCP-2026-000001-ABCDEF12", error: null };
    },
    from: (table: string) => {
      let rows = dataMap[table] ? [...dataMap[table]] : [];
      const tableHasError = errorTables.has(table);

      const builder = {
        select: () => builder,
        eq: (col: string, val: unknown) => {
          rows = rows.filter((r) => r[col] === val);
          return builder;
        },
        neq: (col: string, val: unknown) => {
          rows = rows.filter((r) => r[col] !== val);
          return builder;
        },
        in: (col: string, vals: unknown[]) => {
          rows = rows.filter((r) => vals.includes(r[col]));
          return builder;
        },
        gte: (col: string, val: unknown) => {
          rows = rows.filter((r) => String(r[col] ?? "") >= String(val ?? ""));
          return builder;
        },
        lte: (col: string, val: unknown) => {
          rows = rows.filter((r) => String(r[col] ?? "") <= String(val ?? ""));
          return builder;
        },
        like: (col: string, pattern: string) => {
          const prefix = pattern.replace(/%$/, "");
          rows = rows.filter((r) => String(r[col] ?? "").startsWith(prefix));
          return builder;
        },
        order: () => builder,
        range: (from: number, to: number) => {
          rows = rows.slice(from, to + 1);
          return builder;
        },
        limit: (n: number) => {
          rows = rows.slice(0, n);
          return builder;
        },
        maybeSingle: async () => {
          if (tableHasError) {
            return { data: null, error: { message: "Simulated DB error" } };
          }
          return { data: rows[0] ?? null, error: null };
        },
        then: (
          resolve: (value: { data: MockRow[] | null; error: { message: string } | null }) => void
        ) => {
          if (tableHasError) {
            resolve({ data: null, error: { message: "Simulated DB error" } });
          } else {
            resolve({ data: rows, error: null });
          }
        },
      };
      return builder;
    },
  } as unknown as SupabaseClient<Database>;
}

async function runM1SecurityHardeningTests() {
  console.log("==============================================================================");
  console.log("🛡️  M1 SECURITY, RBAC, IDOR & VALIDATION HARDENING UNIT TESTS");
  console.log("==============================================================================\n");

  // 1. Zod Schemas
  console.log("▶ 1. Zod Schema Validation Hardening");
  assert.strictEqual(
    createUserSchema.safeParse({
      email: "user@school.edu",
      password: "123456",
      role: "class_teacher",
    }).success,
    false,
    "createUserSchema rejects 6-char passwords"
  );
  assert.strictEqual(
    createUserSchema.safeParse({
      email: "user@school.edu",
      password: "1234567",
      role: "class_teacher",
    }).success,
    false,
    "createUserSchema rejects 7-char passwords"
  );
  assert.strictEqual(
    createUserSchema.safeParse({
      email: "user@school.edu",
      password: "Password123",
      role: "class_teacher",
    }).success,
    true,
    "createUserSchema accepts 8+ char passwords"
  );

  const noticeCreate = noticeUpsertSchema.safeParse({
    id: "",
    title: "Exam Notice",
    content: "Starts Monday",
  });
  assert.strictEqual(noticeCreate.success, true, "noticeUpsertSchema accepts id: '' on create");
  if (noticeCreate.success) {
    assert.strictEqual(noticeCreate.data.id, null, "noticeUpsertSchema transforms id: '' to null");
  }

  assert.strictEqual(
    routineUpsertSchema.safeParse({
      id: "",
      class_id: UUID_1,
      section_id: UUID_2,
      subject_id: UUID_3,
      teacher_id: UUID_4,
      room_id: "",
      day_of_week: 0,
      start_time: "08:00",
      end_time: "08:45",
    }).success,
    true,
    "routineUpsertSchema accepts id: '' and room_id: '' on create"
  );

  assert.strictEqual(
    routineUpsertSchema.safeParse({
      id: "not-a-uuid",
      class_id: UUID_1,
      section_id: UUID_2,
      subject_id: UUID_3,
      teacher_id: UUID_4,
      day_of_week: 0,
      start_time: "08:00",
      end_time: "08:45",
    }).success,
    false,
    "routineUpsertSchema rejects malformed id"
  );

  assert.strictEqual(
    routineUpsertSchema.safeParse({
      class_id: UUID_1,
      section_id: UUID_2,
      subject_id: UUID_3,
      teacher_id: UUID_4,
      day_of_week: 6,
      start_time: "09:00",
      end_time: "08:00",
    }).success,
    false,
    "routineUpsertSchema rejects invalid day_of_week and inverted times"
  );

  assert.strictEqual(
    examScheduleUpsertSchema.safeParse({
      id: "",
      exam_id: UUID_1,
      class_id: UUID_2,
      subject_id: UUID_3,
      exam_date: "2026-11-30",
      start_time: "10:00",
      end_time: "12:00",
      room_id: null,
      invigilator_id: null,
    }).success,
    true,
    "examScheduleUpsertSchema accepts null room_id/invigilator_id and empty id"
  );

  assert.strictEqual(
    teacherShiftPostSchema.safeParse({
      type: "leave",
      teacher_id: UUID_1,
      start_date: "2026-12-01",
      end_date: "2026-12-03",
      reason: "Medical",
      proxies: [{ routine_id: UUID_2, date: "2026-12-01", proxy_teacher_id: "unassigned" }],
    }).success,
    false,
    "teacherShiftPostSchema rejects 'unassigned' proxy_teacher_id"
  );

  assert.strictEqual(
    teacherShiftPostSchema.safeParse({
      id: "",
      teacher_id: UUID_1,
      shift_date: "2026-12-01",
      start_time: "08:00",
      end_time: "13:00",
      duty_type: "regular",
    }).success,
    true,
    "teacherShiftPostSchema accepts id: '' on shift create"
  );

  assert.strictEqual(
    sheetsFetchSchema.safeParse({
      sheetId: "https://docs.google.com/spreadsheets/d/abc/edit",
      range: "Sheet1!A1:D10",
    }).success,
    false,
    "sheetsFetchSchema rejects full URLs / path traversal"
  );
  assert.strictEqual(
    attendanceImportSchema.safeParse({
      class_id: UUID_1,
      section_id: UUID_2,
      sheet_id: "../etc/passwd",
      range: "Sheet1!A1:D10",
    }).success,
    false,
    "attendanceImportSchema rejects path traversal sheet_id"
  );
  assert.strictEqual(
    promotionUndoSchema.safeParse({ promotion_log_id: "invalid" }).success,
    false,
    "promotionUndoSchema rejects non-UUID promotion_log_id"
  );
  console.log("  ✔ [PASS] All Zod schemas verified");

  // 2. RBAC & Route Parity
  console.log("\n▶ 2. RBAC & Layout Route Parity");
  assert.strictEqual(canAccessRoute("admin", "/settings/users"), false, "admin blocked from /settings/users");
  assert.strictEqual(canAccessRoute("super_admin", "/settings/users"), true, "super_admin allowed on /settings/users");
  assert.strictEqual(
    canAccessRoute("exam_controller", "/administration/exam-schedule"),
    true,
    "exam_controller allowed on /administration/exam-schedule"
  );
  assert.strictEqual(
    canAccessRoute("exam_controller", "/administration"),
    false,
    "exam_controller blocked from /administration"
  );
  assert.strictEqual(
    canAccessRoute("exam_controller", "/administration/routine"),
    false,
    "exam_controller blocked from /administration/routine"
  );
  assert.strictEqual(
    canAccessRoute("class_teacher", "/archive"),
    false,
    "class_teacher blocked from stale /archive"
  );

  const rbacSrc = fs.readFileSync(path.join(process.cwd(), "src/lib/rbac.ts"), "utf8");
  assert.ok(!rbacSrc.includes('"/archive"'), "rbac.ts must not contain stale /archive route");

  const roles: UserRole[] = ["super_admin", "admin", "exam_controller", "class_teacher", "accountant"];
  for (const row of CANONICAL_PERMISSION_MATRIX) {
    if (!row.pathPrefix) continue;
    for (const r of roles) {
      assert.strictEqual(
        canAccessRoute(r, row.pathPrefix),
        row[r],
        `CANONICAL_PERMISSION_MATRIX mismatch for role=${r}, path=${row.pathPrefix}`
      );
    }
  }
  console.log("  ✔ [PASS] RBAC parity and /archive removal verified");

  // 3. Fail-Closed Dashboard Scoping
  console.log("\n▶ 3. Fail-Closed Dashboard Service Scoping");
  const mockDb = createTypedMockSupabase({
    students: [
      { id: "s1", class_id: "c1", section_id: "sec1", gender: "Male", created_at: "2026-11-01T00:00:00Z", classes: { name: "Class 8" }, sections: { name: "A" } },
      { id: "s2", class_id: "c1", section_id: "sec2", gender: "Female", created_at: "2026-11-01T00:00:00Z", classes: { name: "Class 8" }, sections: { name: "B" } },
      { id: "s3", class_id: "c2", section_id: "sec3", gender: "Female", created_at: "2026-11-01T00:00:00Z", classes: { name: "Class 9" }, sections: { name: "A" } },
    ],
    classes: [
      { id: "c1", name: "Class 8", numeric_value: 8 },
      { id: "c2", name: "Class 9", numeric_value: 9 },
    ],
    attendance_records: [
      { id: "a1", student_id: "s1", class_id: "c1", section_id: "sec1", att_date: "2026-11-23", status: "P", classes: { name: "Class 8" }, sections: { name: "A" } },
      { id: "a2", student_id: "s2", class_id: "c1", section_id: "sec2", att_date: "2026-11-23", status: "A", classes: { name: "Class 8" }, sections: { name: "B" } },
      { id: "a3", student_id: "s3", class_id: "c2", section_id: "sec3", att_date: "2026-11-23", status: "P", classes: { name: "Class 9" }, sections: { name: "A" } },
    ],
    notices: [
      { id: "n1", title: "Holiday Notice", priority: "normal", is_published: true, created_at: "2026-11-23T08:00:00Z" },
    ],
  });

  const filters: DashboardFilters = { range: "custom", startDate: "2026-11-23", endDate: "2026-11-23" };
  const bounds = calculateDateRangeBounds("custom", "2026-11-23", "2026-11-23");

  for (const emptyAssignments of [[], undefined]) {
    const emptyCtx: UserRoleContext = {
      role: "class_teacher",
      userId: UUID_1,
      assignedClasses: emptyAssignments,
    };

    const roster = await fetchStudentRoster(mockDb, filters, emptyCtx);
    assert.strictEqual(roster.length, 0, "fetchStudentRoster fails closed when assignedClasses is empty/undefined");

    const stuMetrics = await getStudentMetrics(mockDb, filters, emptyCtx);
    assert.strictEqual(stuMetrics.totalStudents, 0, "getStudentMetrics fails closed when assignedClasses is empty/undefined");

    const attMetrics = await getAttendanceMetrics(mockDb, bounds, filters, emptyCtx);
    assert.strictEqual(attMetrics.today.total, 0, "getAttendanceMetrics fails closed when assignedClasses is empty/undefined");

    const feed = await getActivityFeed(mockDb, emptyCtx, 8);
    assert.strictEqual(
      feed.some((f) => f.type === "admission"),
      false,
      "getActivityFeed leaks no student admissions when assignedClasses is empty/undefined"
    );
    assert.strictEqual(
      feed.some((f) => f.type === "notice"),
      true,
      "getActivityFeed preserves published notices for class_teacher"
    );
  }

  const scopedCtx: UserRoleContext = {
    role: "class_teacher",
    userId: UUID_1,
    assignedClasses: [{ class_id: "c1", section_id: "sec1" }],
  };
  const scopedRoster = await fetchStudentRoster(mockDb, filters, scopedCtx);
  assert.strictEqual(scopedRoster.length, 1, "class_teacher sees only assigned (c1, sec1) student, not (c1, sec2)");
  assert.strictEqual(scopedRoster[0].id, "s1");

  const scopedAttendance = await getAttendanceMetrics(mockDb, bounds, filters, scopedCtx);
  assert.strictEqual(scopedAttendance.today.total, 1, "class_teacher attendance excludes sibling section (c1, sec2)");
  assert.strictEqual(scopedAttendance.today.present, 1);
  console.log("  ✔ [PASS] Dashboard fail-closed & section-pair scoping verified");

  // 4. Auth & Error Sanitization Helpers
  console.log("\n▶ 4. Auth Helpers & Error Sanitization");
  const errDb = createTypedMockSupabase({}, { errorTables: new Set(["class_teacher_assignments"]) });
  const assignedErrRes = await getAssignedClasses(errDb, UUID_1);
  assert.strictEqual(assignedErrRes.data.length, 0, "getAssignedClasses fails closed on DB error");
  assert.ok(assignedErrRes.error, "getAssignedClasses preserves DB error for server logging");

  const okDb = createTypedMockSupabase({
    class_teacher_assignments: [{ user_id: UUID_1, class_id: "c1", section_id: "sec1" }],
  });
  const assignedOkRes = await getAssignedClasses(okDb, UUID_1);
  assert.strictEqual(assignedOkRes.data.length, 1);
  assert.strictEqual(assignedOkRes.data[0].section_id, "sec1");

  const prevNodeEnv = process.env.NODE_ENV;
  const prevAuthDisabled = process.env.AUTH_DISABLED;
  try {
    (process.env as Record<string, string | undefined>).NODE_ENV = "production";
    process.env.AUTH_DISABLED = "true";
    assert.strictEqual(isDevAuthDisabled(), false, "isDevAuthDisabled() is strictly false in production");
  } finally {
    (process.env as Record<string, string | undefined>).NODE_ENV = prevNodeEnv;
    if (prevAuthDisabled === undefined) delete process.env.AUTH_DISABLED;
    else process.env.AUTH_DISABLED = prevAuthDisabled;
  }

  const origConsoleError = console.error;
  console.error = () => {};
  try {
    const sanitized = sanitizeApiError(new Error('relation "pg_shadow" violates constraint'), "Request failed");
    assert.strictEqual(sanitized, "Request failed", "sanitizeApiError hides internal error messages");
  } finally {
    console.error = origConsoleError;
  }
  console.log("  ✔ [PASS] Auth helpers & error sanitization verified");

  // 5. Rate Limiter & IP Extraction
  console.log("\n▶ 5. Distributed Rate Limiter & IP Extraction");
  const cfHeaders = new Headers({
    "cf-connecting-ip": "198.51.100.77",
    "x-forwarded-for": "203.0.113.1, 203.0.113.2",
  });
  assert.strictEqual(extractClientIp(cfHeaders), "198.51.100.77", "extractClientIp prefers cf-connecting-ip");

  const xffHeaders = new Headers({ "x-forwarded-for": "203.0.113.1, 203.0.113.2" });
  assert.strictEqual(extractClientIp(xffHeaders), "203.0.113.1", "extractClientIp falls back to first x-forwarded-for");

  const rlKey = `test-rl-${Date.now()}`;
  assert.strictEqual(checkMemoryRateLimit(rlKey, 2, 60).allowed, true);
  assert.strictEqual(checkMemoryRateLimit(rlKey, 2, 60).allowed, true);
  const third = checkMemoryRateLimit(rlKey, 2, 60);
  assert.strictEqual(third.allowed, false, "Rate limiter blocks requests over maxAttempts");
  assert.ok(third.retryAfter >= 1, "Rate limiter sets retryAfter >= 1");
  console.log("  ✔ [PASS] Rate limiter & CF IP extraction verified");

  // 6. Legacy Sequential Serial Detection & Non-Enumerable Fallbacks
  console.log("\n▶ 6. Document Verification Serial Hardening");
  const legacySeqRegex = /^[A-Z0-9_]+-\d{4}-\d{1,6}$/i;
  assert.strictEqual(legacySeqRegex.test("RCP-2026-000001"), true, "Detects legacy plain receipt serial");
  assert.strictEqual(legacySeqRegex.test("TC-2026-0001"), true, "Detects legacy plain certificate serial");
  assert.strictEqual(legacySeqRegex.test("RCP-2026-000001-A1B2C3D4"), false, "Excludes suffixed receipt serial");
  assert.strictEqual(legacySeqRegex.test("TC-2026-0001-9F8E7D6C"), false, "Excludes suffixed certificate serial");

  const fallbackDb = createTypedMockSupabase(
    {
      tuition_payments: [{ receipt_number: "RCP-2026-000005" }],
      salary_payments: [{ slip_number: "SAL-2026-000002" }],
    },
    { rpcNull: true }
  );
  const rcpFallback = await generateReceiptNumber(fallbackDb, 2026);
  const salFallback = await generateSlipNumber(fallbackDb, 2026, false);
  assert.strictEqual(legacySeqRegex.test(rcpFallback), false, "generateReceiptNumber fallback includes random suffix");
  assert.strictEqual(legacySeqRegex.test(salFallback), false, "generateSlipNumber fallback includes random suffix");
  console.log("  ✔ [PASS] Serial enumeration hardening verified");

  // 7. Config & Source-Invariant Security Checks
  console.log("\n▶ 7. Config & Source-Invariant Hardening Checks");
  try {
    (process.env as Record<string, string | undefined>).NODE_ENV = "production";
    const prodHeaders = await nextConfig.headers?.();
    const prodCsp = prodHeaders?.[0]?.headers.find((h) => h.key === "Content-Security-Policy")?.value || "";
    assert.ok(!prodCsp.includes("'unsafe-eval'"), "Production CSP must omit 'unsafe-eval'");

    (process.env as Record<string, string | undefined>).NODE_ENV = "development";
    const devHeaders = await nextConfig.headers?.();
    const devCsp = devHeaders?.[0]?.headers.find((h) => h.key === "Content-Security-Policy")?.value || "";
    assert.ok(devCsp.includes("'unsafe-eval'"), "Development CSP retains 'unsafe-eval' for HMR");
  } finally {
    (process.env as Record<string, string | undefined>).NODE_ENV = prevNodeEnv;
  }

  const portalDataSrc = fs.readFileSync(path.join(process.cwd(), "src/app/api/portal/data/route.ts"), "utf8");
  assert.ok(!portalDataSrc.includes("teachers(id, name, phone"), "portal/data must strip teacher phone");
  assert.ok(!portalDataSrc.includes("invigilator_id"), "portal/data must strip invigilator_id");
  assert.ok(!portalDataSrc.includes('from("school_info").select("*")'), "portal/data must not use select('*') on school_info");

  const certIssueSrc = fs.readFileSync(path.join(process.cwd(), "src/app/api/certificates/issue/route.ts"), "utf8");
  assert.ok(!certIssueSrc.includes("createAdminClient"), "certificates/issue must not use createAdminClient");

  const examCfgSrc = fs.readFileSync(
    path.join(process.cwd(), "src/app/api/administration/exam-schedule/config/route.ts"),
    "utf8"
  );
  const getSection = examCfgSrc.slice(0, examCfgSrc.indexOf("export async function POST"));
  assert.ok(!getSection.includes(".upsert("), "exam-schedule/config GET must not perform DB upsert writes");

  const usersSrc = fs.readFileSync(path.join(process.cwd(), "src/app/api/users/route.ts"), "utf8");
  assert.ok(usersSrc.includes("admin.auth.admin.deleteUser(newUser.user.id)"), "users POST cleans up orphan auth user");

  const serverSrc = fs.readFileSync(path.join(process.cwd(), "src/lib/supabase/server.ts"), "utf8");
  assert.ok(serverSrc.includes('process.env.NODE_ENV === "production"'), "server.ts fails fast in production");

  const expectedLayouts = [
    "src/app/(dashboard)/settings/users/layout.tsx",
    "src/app/(dashboard)/promotion/layout.tsx",
    "src/app/(dashboard)/exams/layout.tsx",
    "src/app/(dashboard)/administration/layout.tsx",
    "src/app/(dashboard)/administration/teachers-rooms/layout.tsx",
    "src/app/(dashboard)/administration/staff/layout.tsx",
    "src/app/(dashboard)/administration/routine/layout.tsx",
    "src/app/(dashboard)/administration/notice/layout.tsx",
    "src/app/(dashboard)/administration/teacher-shift/layout.tsx",
    "src/app/(dashboard)/administration/exam-schedule/layout.tsx",
  ];
  for (const relPath of expectedLayouts) {
    assert.ok(fs.existsSync(path.join(process.cwd(), relPath)), `Missing server layout guard: ${relPath}`);
  }
  console.log("  ✔ [PASS] Config & source invariants verified\n");
  console.log("✔ ALL M1 SECURITY, RBAC & VALIDATION HARDENING TESTS PASSED!\n");
}

export const ready = runM1SecurityHardeningTests();
ready.catch((err) => {
  console.error("❌ M1 Security Hardening Test Failed:", err);
  process.exit(1);
});
