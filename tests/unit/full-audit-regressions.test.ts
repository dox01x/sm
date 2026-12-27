import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  normalizedPaymentMethodSchema,
  incomeCreateSchema,
  expenseCreateSchema,
  salaryPaySchema,
} from "../../src/lib/schemas/api";
import {
  calculateAttendanceRate,
  computeStudentAttendanceSummary,
  computeClassAttendanceBreakdown,
} from "../../src/lib/attendance/attendance-calculator";
import { computeStudentPaymentSummary } from "../../src/lib/finance/due-calculator";
import {
  createPortalSessionToken,
  isPortalSessionVersionValid,
  verifyPortalSessionPayload,
} from "../../src/lib/portal-session";
import { canAccessRoute } from "../../src/lib/rbac";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../../src/lib/database.types";
import { dateInWords } from "../../src/lib/print/currency-to-words";
import { wrapInPrintHtml } from "../../src/lib/print/core";
import { formatTime12 } from "../../src/lib/date-utils";

console.log("\n==============================================================================");
console.log("🧪 FULL PRODUCTION AUDIT REGRESSION TEST SUITE");
console.log("==============================================================================\n");

const rootDir = process.cwd();
function readSrc(relPath: string): string {
  return fs.readFileSync(path.join(rootDir, relPath), "utf8");
}

// 1. Payment method canonicalization (prevents Postgres CHECK 23514 failures)
{
  assert.equal(normalizedPaymentMethodSchema.parse(undefined), "cash");
  assert.equal(normalizedPaymentMethodSchema.parse("cash"), "cash");
  assert.equal(normalizedPaymentMethodSchema.parse("bank"), "bank");
  assert.equal(normalizedPaymentMethodSchema.parse("cheque"), "bank");
  assert.equal(normalizedPaymentMethodSchema.parse("Bank Transfer"), "bank");
  assert.equal(normalizedPaymentMethodSchema.parse("bkash"), "mobile_banking");
  assert.equal(normalizedPaymentMethodSchema.parse("Nagad"), "mobile_banking");
  assert.equal(normalizedPaymentMethodSchema.parse("mobile_banking"), "mobile_banking");

  const badRes = normalizedPaymentMethodSchema.safeParse("crypto_coin");
  assert.equal(badRes.success, false, "Unknown payment_method must be rejected with Zod validation error");

  const incParsed = incomeCreateSchema.parse({
    category: "donation",
    amount: 500,
    description: "Test donation",
    payment_method: "bkash",
    income_date: "2026-05-01",
  });
  assert.equal(incParsed.payment_method, "mobile_banking");

  const expParsed = expenseCreateSchema.parse({
    category: "maintenance",
    amount: 1200,
    description: "Desk repair",
    payment_method: "cheque",
    expense_date: "2026-05-01",
  });
  assert.equal(expParsed.payment_method, "bank");

  const salParsed = salaryPaySchema.parse({
    staff_id: "11111111-1111-4111-8111-111111111111",
    month: 5,
    year: 2026,
    payment_method: "cheque",
  });
  assert.equal(salParsed.payment_method, "bank");
  console.log("  ✔ [PASS] Payment method Zod normalization enforces DB CHECK values (cash/bank/mobile_banking)");
}

// 2. Attendance calculator unit tests
{
  assert.equal(calculateAttendanceRate(0, 0), 0);
  assert.equal(calculateAttendanceRate(3, 4, 0), 75);
  assert.equal(calculateAttendanceRate(2, 3, 1), 66.7);

  const summary = computeStudentAttendanceSummary([
    { att_date: "2026-05-01", status: "P" },
    { att_date: "2026-05-02", status: "p" },
    { att_date: "2026-05-03", status: "A" },
    { att_date: "2026-05-04", status: "L" },
  ]);
  assert.equal(summary.present, 2);
  assert.equal(summary.absent, 1);
  assert.equal(summary.late, 1);
  assert.equal(summary.total, 4);
  assert.equal(summary.rate, 50);

  const breakdown = computeClassAttendanceBreakdown(
    [
      { att_date: "2026-05-01", status: "P", classes: { name: "Class 6" } },
      { att_date: "2026-05-02", status: "A", classes: { name: "Class 6" } },
      { att_date: "2026-05-03", status: "A", classes: { name: "Class 6" } },
      // Only 2 records for Class 7 — should NOT trigger lowAttendanceClasses (min 3 rule)
      { att_date: "2026-05-01", status: "A", classes: { name: "Class 7" } },
      { att_date: "2026-05-02", status: "A", classes: { name: "Class 7" } },
    ],
    75
  );
  assert.equal(breakdown.lowAttendanceClasses.length, 1);
  assert.equal(breakdown.lowAttendanceClasses[0].className, "Class 6");
  console.log("  ✔ [PASS] Attendance calculator rate, tally, and low-attendance threshold tests passed");
}

// 3. Finance due calculator unit tests (full, partial, discount/fine, void exclusion)
{
  const dueSummary = computeStudentPaymentSummary(
    [
      // Month 1: fully paid via cash + discount (800 paid + 200 discount = 1000 rate)
      {
        year: 2026,
        month: 1,
        amount_paid: 800,
        discount: 200,
        fine: 0,
        status: "completed",
        fee_details: [{ type: "tuition", month: 1, year: 2026, amount: 1000 }],
      },
      // Month 2: partial payment (400 paid out of 1000)
      {
        year: 2026,
        month: 2,
        amount_paid: 400,
        discount: 0,
        fine: 0,
        status: "completed",
        fee_details: [{ type: "tuition", month: 2, year: 2026, amount: 1000 }],
      },
      // Month 3: VOIDED — must be ignored
      {
        year: 2026,
        month: 3,
        amount_paid: 1000,
        status: "void",
        fee_details: [{ type: "tuition", month: 3, year: 2026, amount: 1000 }],
      },
    ],
    1000,
    2026
  );

  assert.deepEqual(dueSummary.paidMonths, [1]);
  assert.equal(dueSummary.partiallyPaidMonths[2]?.paid, 400);
  assert.equal(dueSummary.partiallyPaidMonths[2]?.remaining, 600);
  assert.equal(dueSummary.paidMonths.includes(3), false, "Voided payment must not mark month as paid");

  // Descending payment_date order (newest arrears settlement BEFORE older partial receipt)
  // must clear arrears to 0 instead of clamping to 0 and re-adding the old shortfall.
  const descArrearsSummary = computeStudentPaymentSummary(
    [
      {
        year: 2026,
        payment_date: "2026-01-20T10:00:00Z",
        amount_due: 1000,
        amount_paid: 1000,
        status: "completed",
        fee_details: [{ type: "arrears", year: 2026, amount: 1000 }],
      },
      {
        year: 2026,
        payment_date: "2026-01-10T10:00:00Z",
        amount_due: 3000,
        amount_paid: 2000,
        status: "completed",
        fee_details: [{ type: "session", year: 2026, amount: 3000 }],
      },
    ],
    1500,
    2026
  );
  assert.equal(descArrearsSummary.totalArrears, 0, "Arrears paid in newer receipt (DESC order) must settle older partial balance");

  // Previous-year partial tuition that was later paid off in the same previous year
  // must NOT create phantom arrears in the next academic year.
  const settledPriorYearSummary = computeStudentPaymentSummary(
    [
      {
        year: 2025,
        payment_date: "2025-01-20T10:00:00Z",
        amount_due: 1000,
        amount_paid: 1000,
        status: "completed",
        fee_details: [{ type: "tuition", month: 1, year: 2025, amount: 1000 }],
      },
      {
        year: 2025,
        payment_date: "2025-01-10T10:00:00Z",
        amount_due: 1500,
        amount_paid: 500,
        status: "completed",
        fee_details: [{ type: "tuition", month: 1, year: 2025, amount: 1500 }],
      },
    ],
    1500,
    2026
  );
  assert.equal(settledPriorYearSummary.totalArrears, 0, "Settled prior-year partial tuition must not create phantom next-year arrears");

  // Non-tuition monthly fee (hostel) partial payment must surface in totalArrears & paidMonthlyByType
  // and clear cleanly once the balance is paid.
  const hostelPartialSummary = computeStudentPaymentSummary(
    [
      {
        year: 2026,
        payment_date: "2026-01-10T10:00:00Z",
        amount_due: 3000,
        amount_paid: 2000,
        status: "completed",
        fee_details: [{ type: "hostel", month: 1, year: 2026, amount: 3000 }],
      },
    ],
    1500,
    2026
  );
  assert.equal(hostelPartialSummary.totalArrears, 1000, "Partial hostel fee shortfall must not vanish from arrears");
  assert.equal(hostelPartialSummary.paidMonthlyByType.hostel?.[1], 2000);
  assert.equal(hostelPartialSummary.otherMonthlyShortfalls.hostel?.[1], 1000);

  const hostelSettledSummary = computeStudentPaymentSummary(
    [
      {
        year: 2026,
        payment_date: "2026-01-20T10:00:00Z",
        amount_due: 1000,
        amount_paid: 1000,
        status: "completed",
        fee_details: [{ type: "hostel", month: 1, year: 2026, amount: 1000 }],
      },
      {
        year: 2026,
        payment_date: "2026-01-10T10:00:00Z",
        amount_due: 3000,
        amount_paid: 2000,
        status: "completed",
        fee_details: [{ type: "hostel", month: 1, year: 2026, amount: 3000 }],
      },
    ],
    1500,
    2026
  );
  assert.equal(hostelSettledSummary.totalArrears, 0, "Paying remaining hostel balance must clear hostel arrears to 0");
  assert.equal(hostelSettledSummary.paidMonthlyByType.hostel?.[1], 3000);

  console.log("  ✔ [PASS] Due calculator handles discounts, partial payments, void exclusion, DESC arrears, prior-year settlements, and hostel balances accurately");
}

// 4. Portal session tokenVersion round-trip & tamper rejection
{
  const tokenV3 = createPortalSessionToken("student-abc-123", 3);
  const decoded = verifyPortalSessionPayload(tokenV3);
  assert.ok(decoded, "Valid token must decode");
  assert.equal(decoded.studentId, "student-abc-123");
  assert.equal(decoded.tokenVersion, 3);

  const tampered = tokenV3.slice(0, -4) + "AAAA";
  assert.equal(verifyPortalSessionPayload(tampered), null, "Tampered portal token must be rejected");
  console.log("  ✔ [PASS] Portal session tokenVersion signing, verification, and tamper detection verified");
}

// 5. Print & Date utility regressions
{
  assert.equal(dateInWords("2012-03-05"), "Fifth of March, Two Thousand Twelve");
  // Must NOT pre-escape HTML (callers apply escapeHtml)
  assert.equal(dateInWords("A & B"), "A & B");
  assert.equal(formatTime12("09:05"), "9:05 AM");
  assert.equal(formatTime12("13:30"), "1:30 PM");

  const certHtml = wrapInPrintHtml({
    title: "Testimonial",
    body: "<div>Cert</div>",
    theme: "ornate",
    ornateVariant: "certificate",
  });
  assert.ok(
    certHtml.includes("@bottom-right { content: none; }"),
    "Single-page ornate certificates must suppress @bottom-right page counters"
  );
  console.log("  ✔ [PASS] Print & date utility regressions passed");
}

// 6. Security & Architecture source invariants from full audit
{
  const proxyTs = readSrc("src/proxy.ts");
  assert.ok(
    proxyTs.includes('reason === "no_role"') && proxyTs.includes("canAccessRoute(loginRole"),
    "proxy.ts must guard /login against ERR_TOO_MANY_REDIRECTS for roleless users"
  );

  const cronTs = readSrc("src/app/api/cron/daily-automations/route.ts");
  assert.ok(
    cronTs.includes('.gte("att_date"') && !cronTs.includes('.gte("date"'),
    "daily-automations cron must query att_date column on attendance_records"
  );
  assert.ok(
    cronTs.includes('normStatus === "P"'),
    "daily-automations cron must recognize canonical 'P' attendance status"
  );

  const utilsTs = readSrc("src/lib/utils.ts");
  assert.ok(
    utilsTs.includes('iframe.setAttribute("sandbox", "allow-modals allow-same-origin")'),
    "printHtml iframe must be sandboxed without allow-scripts"
  );

  const importDialogTsx = readSrc("src/app/(dashboard)/marks/_components/import-dialog.tsx");
  assert.ok(
    importDialogTsx.includes('import { csvEscape } from "@/lib/csv"'),
    "marks import-dialog must use formula-safe csvEscape from @/lib/csv"
  );

  const roomStorageTs = readSrc("src/lib/room-layout-storage.ts");
  assert.ok(
    !roomStorageTs.includes('"id, name, capacity, tables_count, seats_per_table, columns_count'),
    "room-layout-storage must not issue doomed columns_count select on pre-migration DBs"
  );

  console.log("  ✔ [PASS] Security & functional source invariants verified");
}

// 7. Follow-up deep audit regressions (sheet sync safety, RBAC, finance audit logs, SQL migrations, session fail-closed)
export const ready = (async () => {
  // RBAC: accountant must not access /reports/results (marks RLS restricted), while exam_controller can
  assert.equal(canAccessRoute("accountant", "/reports/results"), false);
  assert.equal(canAccessRoute("exam_controller", "/reports/results"), true);
  assert.equal(canAccessRoute("accountant", "/reports"), true);

  // Portal session version check: fail-closed on generic DB errors, fail-open ONLY on missing column (42703)
  const makeMockDb = (resp: { data: unknown; error: { code?: string; message?: string } | null }) =>
    ({
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => resp,
          }),
        }),
      }),
    }) as unknown as SupabaseClient<Database>;

  const session = { studentId: "stu-1", tokenVersion: 2 };
  assert.equal(
    await isPortalSessionVersionValid(
      makeMockDb({ data: null, error: { code: "08006", message: "connection failure" } }),
      session
    ),
    false,
    "isPortalSessionVersionValid must fail closed on generic DB errors"
  );
  assert.equal(
    await isPortalSessionVersionValid(
      makeMockDb({ data: null, error: { code: "42703", message: "column portal_token_version does not exist" } }),
      session
    ),
    true,
    "isPortalSessionVersionValid must fail open when portal_token_version column is unmigrated"
  );
  assert.equal(
    await isPortalSessionVersionValid(
      makeMockDb({ data: { portal_token_version: 3 }, error: null }),
      session
    ),
    false,
    "isPortalSessionVersionValid must reject mismatched tokenVersion"
  );
  assert.equal(
    await isPortalSessionVersionValid(
      makeMockDb({ data: { portal_token_version: 2 }, error: null }),
      session
    ),
    true,
    "isPortalSessionVersionValid must accept matching tokenVersion"
  );

  // Sheet import must not overwrite existing student guardian fields with empty strings
  const mutationsSrc = readSrc("src/features/students/mutations.ts");
  const importFnSlice = mutationsSrc.slice(mutationsSrc.indexOf("export async function importSheetStudents"));
  assert.ok(
    !importFnSlice.includes('phone: ""') && !importFnSlice.includes('father_name: ""'),
    "importSheetStudents must not wipe existing phone/father_name on conflict upsert"
  );

  // All 5 finance fallback routes must use writeFinanceAuditLog (admin client)
  for (const rel of [
    "src/app/api/finance/tuition/collect/route.ts",
    "src/app/api/finance/tuition/void/route.ts",
    "src/app/api/finance/payment/refund/route.ts",
    "src/app/api/finance/salary/pay/route.ts",
    "src/app/api/finance/staff-salary/pay/route.ts",
  ]) {
    const content = readSrc(rel);
    assert.ok(
      content.includes("writeFinanceAuditLog(") && !content.includes("from('finance_audit_logs')") && !content.includes('from("finance_audit_logs")'),
      `${rel} must route audit logs through writeFinanceAuditLog`
    );
  }

  // GradingTab reset must insert defaults before deleting old IDs and lock ConfirmDialog
  const gradingTabSrc = readSrc("src/app/(dashboard)/exams/_components/GradingTab.tsx");
  assert.ok(
    gradingTabSrc.indexOf(".insert(ALL_DEFAULT_GRADING)") < gradingTabSrc.lastIndexOf(".delete()"),
    "GradingTab handleReset must insert ALL_DEFAULT_GRADING before deleting previousIds"
  );
  assert.ok(
    gradingTabSrc.includes("loading={confirmLoading}"),
    "GradingTab ConfirmDialog must bind loading={confirmLoading}"
  );

  // Local SQL migration fixes verified
  const mig2 = readSrc("supabase/migrations/20261127000002_performance_composite_indexes_and_rpcs.sql");
  assert.ok(
    !mig2.includes("(exam_id, class_id") && mig2.includes("public.profile_role()"),
    "20261127000002 migration must not reference non-existent results.class_id and must check profile_role()"
  );

  console.log("  ✔ [PASS] Follow-up deep audit regressions (sheet sync, RBAC, audit logs, SQL migrations, session fail-closed) verified");
})();

console.log("\n✔ ALL FULL PRODUCTION AUDIT REGRESSION TESTS PASSED!\n");
