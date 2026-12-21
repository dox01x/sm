import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../../src/lib/database.types";
import {
  ALPHANUMERIC_ALPHABET,
  generateDocumentCode,
  generateRandomAlphanumericToken,
  hasRandomAlphanumericSuffix,
  isLegacySequentialSerial,
  isNonSequentialRandomCode,
} from "../../src/lib/document-codes";
import { generateReceiptNumber, generateSlipNumber } from "../../src/lib/finance-utils";
import {
  generateAdmitCardHtml,
  generateHonorCertificateHtml,
  generateMarksheetHtml,
  generateOfficialNoticeHtml,
  generateStaffIdCardHtml,
  generateStudentIdCardHtml,
  generateTestimonialHtml,
  generateTransferCertificateHtml,
} from "../../src/lib/print/templates/academic-docs";

const MIXED_TOKEN_RX = new RegExp(`^[${ALPHANUMERIC_ALPHABET}]{8}$`);

function createMockDb(options: {
  rpcResponse?: string | null;
  existingReceipts?: Set<string>;
  existingSlips?: Set<string>;
  onCheck?: (table: string, val: string) => void;
}): SupabaseClient<Database> {
  return {
    rpc: async () => {
      if (options.rpcResponse === undefined || options.rpcResponse === null) {
        return { data: null, error: { message: "RPC unavailable" } };
      }
      return { data: options.rpcResponse, error: null };
    },
    from: (table: string) => {
      let checkedVal = "";
      const builder = {
        select: () => builder,
        eq: (_col: string, val: unknown) => {
          checkedVal = String(val ?? "");
          options.onCheck?.(table, checkedVal);
          return builder;
        },
        maybeSingle: async () => {
          const hit =
            (table === "tuition_payments" && options.existingReceipts?.has(checkedVal)) ||
            ((table === "salary_payments" || table === "staff_salary_payments") &&
              options.existingSlips?.has(checkedVal));
          return { data: hit ? { receipt_number: checkedVal, slip_number: checkedVal } : null, error: null };
        },
      };
      return builder;
    },
  } as unknown as SupabaseClient<Database>;
}

async function runTests() {
  console.log("==============================================================================");
  console.log("🔀 RANDOM MIXED-ALPHANUMERIC DOCUMENT CODES & QR VERIFICATION TESTS");
  console.log("==============================================================================\n");

  // 1. Token entropy, alphabet, mixed character guarantee, uniqueness
  const seenTokens = new Set<string>();
  for (let i = 0; i < 500; i++) {
    const token = generateRandomAlphanumericToken(8);
    assert.equal(token.length, 8, `Expected 8 chars, got ${token}`);
    assert.ok(MIXED_TOKEN_RX.test(token), `Token uses unexpected characters: ${token}`);
    assert.ok(/[A-Z]/.test(token), `Token must contain an uppercase English letter: ${token}`);
    assert.ok(/[2-9]/.test(token), `Token must contain a digit: ${token}`);
    assert.ok(!/[01IO]/.test(token), `Token must exclude ambiguous chars 0/1/I/O: ${token}`);
    assert.ok(!seenTokens.has(token), `Duplicate token generated within 500 draws: ${token}`);
    seenTokens.add(token);
  }
  console.log("  ✔ [PASS] 500 CSPRNG tokens are unique, unambiguous, and mix English letters + digits");

  // 2. Document code formatting & validators across prefixes
  const prefixes = ["RCP", "TC", "SAL", "STF", "ADM", "ORD", "MR", "NOT", "TEST", "MERIT"];
  for (const prefix of prefixes) {
    const code = generateDocumentCode(prefix, { year: 2026 });
    const rx = new RegExp(`^${prefix}-2026-[${ALPHANUMERIC_ALPHABET}]{8}$`);
    assert.ok(rx.test(code), `Code ${code} must match ${rx}`);
    assert.equal(isLegacySequentialSerial(code), false, `${code} must not match legacy sequential format`);
    assert.equal(isNonSequentialRandomCode(code), true, `${code} must pass non-sequential check`);
    assert.equal(hasRandomAlphanumericSuffix(code), true, `${code} must pass random suffix check`);
    assert.ok(!/-000001|-0001/.test(code), `${code} must not contain sequential counters`);
  }

  // Validator edge cases (backward compat + rejection of sequential counters)
  assert.equal(isLegacySequentialSerial("RCP-2026-000001"), true);
  assert.equal(isLegacySequentialSerial("TC-2026-0001"), true);
  assert.equal(isNonSequentialRandomCode("RCP-2026-000001"), false);
  assert.equal(isNonSequentialRandomCode("RCP-2026-000001-ABCDEF12"), false);
  assert.equal(isNonSequentialRandomCode("TC-2026-0001-9F8E7D6C"), false);
  assert.equal(hasRandomAlphanumericSuffix("RCP-2026-000001"), false);
  assert.equal(hasRandomAlphanumericSuffix("RCP-2026-000001-A1B2C3D4"), true);
  assert.equal(hasRandomAlphanumericSuffix("RCP-2026-K7M4X9P2"), true);
  assert.equal(isNonSequentialRandomCode("RCP-2026-K7M4X9P2"), true);
  assert.equal(isNonSequentialRandomCode("RCP-2026-ABCDEFGH"), false, "All-letter token must be rejected");
  assert.equal(isNonSequentialRandomCode("RCP-2026-23456789"), false, "All-digit token must be rejected");
  console.log("  ✔ [PASS] Document code format & validators verified across all prefixes");

  // 3. Receipt & slip generators reject legacy sequential RPC responses
  const legacySeqDb = createMockDb({ rpcResponse: "RCP-2026-000001" });
  const rcpFromLegacySeq = await generateReceiptNumber(legacySeqDb, 2026);
  assert.ok(isNonSequentialRandomCode(rcpFromLegacySeq), `Must ignore sequential RPC result, got ${rcpFromLegacySeq}`);
  assert.ok(rcpFromLegacySeq.startsWith("RCP-2026-"));

  const legacyMiddleCounterDb = createMockDb({ rpcResponse: "RCP-2026-000001-ABCDEF12" });
  const rcpFromMiddleCounter = await generateReceiptNumber(legacyMiddleCounterDb, 2026);
  assert.ok(
    isNonSequentialRandomCode(rcpFromMiddleCounter),
    `Must ignore sequential+suffix RPC result, got ${rcpFromMiddleCounter}`
  );

  const validRpcCode = "RCP-2026-K7M4X9P2";
  const validRpcDb = createMockDb({ rpcResponse: validRpcCode });
  const rcpFromValidRpc = await generateReceiptNumber(validRpcDb, 2026);
  assert.equal(rcpFromValidRpc, validRpcCode, "Must accept valid random mixed-alphanumeric RPC result");

  const validSalRpcCode = "SAL-2026-H3P9W2N6";
  const salFromValidRpc = await generateSlipNumber(createMockDb({ rpcResponse: validSalRpcCode }), 2026, false);
  assert.equal(salFromValidRpc, validSalRpcCode);

  const stfFallback = await generateSlipNumber(createMockDb({ rpcResponse: "STF-2026-000042" }), 2026, true);
  assert.ok(isNonSequentialRandomCode(stfFallback) && stfFallback.startsWith("STF-2026-"));

  // Collision check loop triggers when DB reports existing code
  let checks = 0;
  const firstCandidates = new Set<string>();
  const collisionDb = {
    rpc: async () => ({ data: null, error: { message: "offline" } }),
    from: () => {
      const builder = {
        select: () => builder,
        eq: (_col: string, val: unknown) => {
          checks++;
          firstCandidates.add(String(val));
          return builder;
        },
        maybeSingle: async () => ({
          data: checks === 1 ? { receipt_number: "COLLIDE" } : null,
          error: null,
        }),
      };
      return builder;
    },
  } as unknown as SupabaseClient<Database>;
  const rcpAfterCollision = await generateReceiptNumber(collisionDb, 2026);
  assert.equal(checks, 2, "Must retry uniqueness check when first random candidate collides");
  assert.ok(isNonSequentialRandomCode(rcpAfterCollision));
  console.log("  ✔ [PASS] generateReceiptNumber & generateSlipNumber reject sequential RPCs and handle collisions");

  // 4. Print templates generate non-sequential random serials & QR URLs
  const school = { name: "Basurhat Model Madrasah", address: "Basurhat, Noakhali" };

  const test1 = generateTestimonialHtml({ studentName: "Ali", roll: "01", className: "Six", academicYear: "2026" }, school);
  const test2 = generateTestimonialHtml({ studentName: "Ali", roll: "01", className: "Six", academicYear: "2026" }, school);
  const testSerial1 = test1.match(/TEST-2026-[A-Z0-9]{8}/)?.[0];
  const testSerial2 = test2.match(/TEST-2026-[A-Z0-9]{8}/)?.[0];
  assert.ok(testSerial1 && testSerial2 && testSerial1 !== testSerial2, "Testimonials must generate distinct random serials");
  assert.ok(!test1.includes("TEST-2026-0001"), "Testimonial must not fall back to roll-based TEST-2026-0001");

  const tc1 = generateTransferCertificateHtml({ studentName: "Ali", roll: "01", lastClass: "Six", academicYear: "2026" }, school);
  const tc2 = generateTransferCertificateHtml({ studentName: "Ali", roll: "01", lastClass: "Six", academicYear: "2026" }, school);
  const tcSerial1 = tc1.match(/TC-2026-[A-Z0-9]{8}/)?.[0];
  const tcSerial2 = tc2.match(/TC-2026-[A-Z0-9]{8}/)?.[0];
  assert.ok(tcSerial1 && tcSerial2 && tcSerial1 !== tcSerial2, "TCs must generate distinct random serials");
  assert.ok(!tc1.includes("TC-2026-0001"), "TC must not fall back to roll-based TC-2026-0001");

  const merit1 = generateHonorCertificateHtml(
    { studentName: "Ali", roll: "01", className: "Six", academicYear: "2026", achievement: "Top Rank" },
    school
  );
  const merit2 = generateHonorCertificateHtml(
    { studentName: "Ali", roll: "01", className: "Six", academicYear: "2026", achievement: "Top Rank" },
    school
  );
  const meritSerial1 = merit1.match(/MERIT-2026-[A-Z0-9]{8}/)?.[0];
  const meritSerial2 = merit2.match(/MERIT-2026-[A-Z0-9]{8}/)?.[0];
  assert.ok(meritSerial1 && meritSerial2 && meritSerial1 !== meritSerial2, "Merit certs must generate distinct random serials");
  assert.ok(!merit1.includes("MERIT-2026-0001"), "Merit cert must not fall back to roll-based MERIT-2026-0001");

  const adm1 = generateAdmitCardHtml(
    { studentName: "Ali", roll: "01", className: "Six", examName: "Annual", academicYear: "2026", schedule: [] },
    school
  );
  const adm2 = generateAdmitCardHtml(
    { studentName: "Ali", roll: "01", className: "Six", examName: "Annual", academicYear: "2026", schedule: [] },
    school
  );
  const admSerial1 = adm1.match(/ADM-2026-[A-Z0-9]{8}/)?.[0];
  const admSerial2 = adm2.match(/ADM-2026-[A-Z0-9]{8}/)?.[0];
  assert.ok(admSerial1 && admSerial2 && admSerial1 !== admSerial2, "Admit cards must generate distinct random serials");
  assert.ok(!adm1.includes("ADM-0001"), "Admit card must not fall back to roll-based ADM-0001");

  const ms1 = generateMarksheetHtml(school, {
    studentName: "Ali",
    rollNumber: "01",
    className: "Six",
    examName: "Annual",
    sessionYear: "2026",
    totalObtained: 85,
    totalFullMarks: 100,
    percentage: 85,
    gpa: 5,
    overallGrade: "A+",
    isPassed: true,
    subjects: [],
  });
  const ms2 = generateMarksheetHtml(school, {
    studentName: "Ali",
    rollNumber: "01",
    className: "Six",
    examName: "Annual",
    sessionYear: "2026",
    totalObtained: 85,
    totalFullMarks: 100,
    percentage: 85,
    gpa: 5,
    overallGrade: "A+",
    isPassed: true,
    subjects: [],
  });
  const msSerial1 = ms1.match(/MR-2026-[A-Z0-9]{8}/)?.[0];
  const msSerial2 = ms2.match(/MR-2026-[A-Z0-9]{8}/)?.[0];
  assert.ok(msSerial1 && msSerial2 && msSerial1 !== msSerial2, "Marksheets must generate distinct random verification codes");
  assert.ok(!ms1.includes("TR-01-2026"), "Marksheet must not fall back to roll-based TR-01-2026");

  const not1 = generateOfficialNoticeHtml(school, { title: "Holiday", content: "Closed." });
  const not2 = generateOfficialNoticeHtml(school, { title: "Holiday", content: "Closed." });
  const notSerial1 = not1.match(/NOT-\d{4}-[A-Z0-9]{8}/)?.[0];
  const notSerial2 = not2.match(/NOT-\d{4}-[A-Z0-9]{8}/)?.[0];
  assert.ok(notSerial1 && notSerial2 && notSerial1 !== notSerial2, "Notices must generate distinct random memo numbers");

  const stuIdHtml = generateStudentIdCardHtml(
    { id: "stu-uuid-1", studentId: "STU-001", name: "Ali", roll: "01", className: "Six", academicYear: "2026" },
    school
  );
  assert.ok(stuIdHtml.includes("pd-qr-svg"), "Student ID card must render QR SVG");

  const stfIdHtml = generateStaffIdCardHtml(
    { id: "emp-uuid-1", employeeId: "EMP-001", name: "Teacher", designation: "Assistant Teacher", academicYear: "2026" },
    school
  );
  assert.ok(stfIdHtml.includes("pd-qr-svg"), "Staff ID card must render QR SVG");
  console.log("  ✔ [PASS] Academic & ID print templates generate non-sequential random serials and QR SVGs");

  // 5. SQL migration static invariants
  const migrationPath = path.join(
    process.cwd(),
    "supabase/migrations/20261221000000_random_alphanumeric_document_codes.sql"
  );
  const mig = fs.readFileSync(migrationPath, "utf8");
  const migCodeOnly = mig
    .split(/\r?\n/)
    .filter((line) => !line.trimStart().startsWith("--"))
    .join("\n");
  assert.ok(!migCodeOnly.includes("LPAD(v_next_val"), "Migration must not use sequential LPAD(v_next_val)");
  assert.ok(!migCodeOnly.includes("document_sequences"), "Migration must not increment document_sequences");
  assert.ok(mig.includes("ABCDEFGHJKLMNPQRSTUVWXYZ23456789"), "Migration must use unambiguous mixed alphabet");
  assert.ok(
    mig.includes("REVOKE ALL ON FUNCTION public.verify_document_by_serial(TEXT) FROM PUBLIC, anon, authenticated"),
    "Migration must keep verify_document_by_serial restricted to service_role"
  );
  assert.ok(
    mig.includes("GRANT EXECUTE ON FUNCTION public.verify_document_by_serial(TEXT) TO service_role"),
    "Migration must grant verify_document_by_serial to service_role"
  );
  assert.ok(
    mig.includes("v_upper_serial ~ '-(R)?[0-9A-F]{8}$'"),
    "Migration must retain backward compatibility for legacy 8-hex tokens"
  );
  console.log("  ✔ [PASS] SQL migration removes sequential counters and preserves security controls");

  console.log("\n✔ ALL RANDOM DOCUMENT CODE TESTS PASSED!\n");
}

export const ready = runTests();
