import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  buildStudentIdCardQrCode,
  parseStudentIdCardQr,
  parseTimeToMinutes,
  resolveQrAttendanceStatus,
} from "../../src/lib/attendance/qr-attendance";
import {
  attendanceMarkRemainingSchema,
  attendanceQrScanSchema,
} from "../../src/lib/schemas/api";
import { generateStudentIdCardHtml } from "../../src/lib/print/templates/academic-docs";

console.log("\n=== QR Attendance & ID Card Scanner Unit Tests ===");

const SAMPLE_UUID = "11111111-2222-4333-8444-555555555555";

// 1. Deterministic Student ID Card QR code builder
{
  const code = buildStudentIdCardQrCode(SAMPLE_UUID);
  assert.equal(code, `SID-${SAMPLE_UUID}`);
  assert.equal(buildStudentIdCardQrCode(`SID-${SAMPLE_UUID}`), `SID-${SAMPLE_UUID}`);
  assert.equal(buildStudentIdCardQrCode(""), "");
  console.log("  ✔ [PASS] buildStudentIdCardQrCode builds deterministic SID-<uuid> tokens");
}

// 2. QR payload parser across URLs, tokens, UUIDs, student codes, and non-student docs
{
  const fromFullUrl = parseStudentIdCardQr(
    `https://madrasah.example.org/verify/SID-${SAMPLE_UUID}`
  );
  assert.deepEqual(fromFullUrl, {
    kind: "uuid",
    uuid: SAMPLE_UUID,
    raw: `https://madrasah.example.org/verify/SID-${SAMPLE_UUID}`,
  });

  const fromRelativeUrl = parseStudentIdCardQr(`/verify/SID-${SAMPLE_UUID.toUpperCase()}`);
  assert.equal(fromRelativeUrl?.kind, "uuid");
  if (fromRelativeUrl?.kind === "uuid") {
    assert.equal(fromRelativeUrl.uuid, SAMPLE_UUID);
  }

  const fromRelativeTrailingSlash = parseStudentIdCardQr(`/verify/SID-${SAMPLE_UUID}/`);
  assert.equal(fromRelativeTrailingSlash?.kind, "uuid");
  if (fromRelativeTrailingSlash?.kind === "uuid") {
    assert.equal(fromRelativeTrailingSlash.uuid, SAMPLE_UUID);
  }

  const fromPrefixed = parseStudentIdCardQr(`SID-${SAMPLE_UUID}`);
  assert.equal(fromPrefixed?.kind, "uuid");

  const fromRawUuid = parseStudentIdCardQr(SAMPLE_UUID);
  assert.equal(fromRawUuid?.kind, "uuid");

  const fromQueryParam = parseStudentIdCardQr(
    `https://madrasah.example.org/verify?student=${SAMPLE_UUID}`
  );
  assert.equal(fromQueryParam?.kind, "uuid");

  const fromStudentCode = parseStudentIdCardQr("BMM-2026-0042");
  assert.deepEqual(fromStudentCode, {
    kind: "student_code",
    code: "BMM-2026-0042",
    raw: "BMM-2026-0042",
  });

  // Non-student document serials must be rejected cleanly
  assert.equal(parseStudentIdCardQr("https://madrasah.example.org/verify/RCP-2026-ABCD1234"), null);
  assert.equal(parseStudentIdCardQr("ADM-2026-ABCD1234"), null);
  assert.equal(parseStudentIdCardQr("EID-2026-ABCD1234"), null);
  assert.equal(parseStudentIdCardQr(""), null);
  assert.equal(parseStudentIdCardQr("   "), null);
  console.log("  ✔ [PASS] parseStudentIdCardQr parses valid student IDs and rejects non-student serials");
}

// 3. Time parsing & Present / Late / Absent auto-status resolution
{
  assert.equal(parseTimeToMinutes("08:30"), 510);
  assert.equal(parseTimeToMinutes("00:00"), 0);
  assert.equal(parseTimeToMinutes("23:59"), 1439);
  assert.equal(parseTimeToMinutes("25:00"), null);
  assert.equal(parseTimeToMinutes("invalid"), null);

  // Before or exactly at 08:30 cutoff -> Present
  assert.equal(
    resolveQrAttendanceStatus({
      mode: "auto",
      attDate: "2026-12-28",
      todayDhaka: "2026-12-28",
      nowMinutesDhaka: 510,
      lateAfterMinutes: 510,
    }),
    "P"
  );

  // After 08:30 cutoff on today -> Late
  assert.equal(
    resolveQrAttendanceStatus({
      mode: "auto",
      attDate: "2026-12-28",
      todayDhaka: "2026-12-28",
      nowMinutesDhaka: 511,
      lateAfterMinutes: 510,
    }),
    "L"
  );

  // Backdated auto scan defaults to Present
  assert.equal(
    resolveQrAttendanceStatus({
      mode: "auto",
      attDate: "2026-12-27",
      todayDhaka: "2026-12-28",
      nowMinutesDhaka: 600,
      lateAfterMinutes: 510,
    }),
    "P"
  );

  // Explicit mode overrides time
  assert.equal(
    resolveQrAttendanceStatus({
      mode: "L",
      attDate: "2026-12-28",
      todayDhaka: "2026-12-28",
      nowMinutesDhaka: 450,
      lateAfterMinutes: 510,
    }),
    "L"
  );
  assert.equal(
    resolveQrAttendanceStatus({
      mode: "A",
      attDate: "2026-12-28",
      todayDhaka: "2026-12-28",
      nowMinutesDhaka: 450,
      lateAfterMinutes: 510,
    }),
    "A"
  );
  console.log("  ✔ [PASS] resolveQrAttendanceStatus computes Present, Late, and Absent accurately");
}

// 4. Deterministic Student ID Card print HTML stays identical across reprints
{
  const cardInput = {
    id: SAMPLE_UUID,
    studentId: "BMM-2026-0042",
    name: "Abdullah Al Mamun",
    roll: "01",
    className: "Class 8",
    sectionName: "A",
    academicYear: "2026",
  };
  const html1 = generateStudentIdCardHtml(cardInput, null);
  const html2 = generateStudentIdCardHtml(cardInput, null);
  assert.ok(html1.includes("pd-qr-svg"), "Student ID card must render QR SVG");
  assert.equal(html1, html2, "Student ID card QR must be deterministic across reprints");
  assert.ok(!html1.includes("Class Class 8"), "Class prefix must not duplicate");
  assert.ok(html1.includes("Class 8 · Section A"), "Class and section must render cleanly");
  console.log("  ✔ [PASS] Student ID card QR SVG is deterministic across reprints");
}

// 4b. Student ID Card never duplicates Roll into ID No and strips dummy/empty placeholders
{
  const sameIdAndRollHtml = generateStudentIdCardHtml(
    {
      id: SAMPLE_UUID,
      studentId: "04",
      name: "Fatima Tuz Zahra",
      roll: "04",
      className: "Class 7",
      sectionName: "—",
      bloodGroup: "—",
      guardianName: "",
      emergencyPhone: "0123456789",
      academicYear: "2026",
    },
    {
      name: "Basurhat Model Madrasah",
      address: "Happy Cottage, KG Residential Area, Basurhat, Companiganj, Noakhali",
      phone: "0123456789",
      website: "https://www.yourwebsite.com",
    }
  );
  assert.ok(!sameIdAndRollHtml.includes(">ID No<"), "ID No must be omitted when equal to Roll No");
  assert.ok(sameIdAndRollHtml.includes(">Roll No<"), "Roll No must remain visible");
  assert.ok(!sameIdAndRollHtml.includes("Section —"), "Placeholder dash section must not render");
  assert.ok(!sameIdAndRollHtml.includes(">Blood<"), "Empty/dash Blood row must be omitted");
  assert.ok(!sameIdAndRollHtml.includes(">Guardian<"), "Empty Guardian row must be omitted");
  assert.ok(!sameIdAndRollHtml.includes("0123456789"), "Dummy phone number must be stripped");
  assert.ok(!sameIdAndRollHtml.includes("yourwebsite.com"), "Dummy website must be stripped");

  const missingStudentIdHtml = generateStudentIdCardHtml(
    {
      id: SAMPLE_UUID,
      name: "Sadia Akter",
      roll: "09",
      className: "Six",
      academicYear: "2026",
    },
    null
  );
  assert.ok(!missingStudentIdHtml.includes(">ID No<"), "ID No must not fall back to Roll No when studentId is absent");
  assert.ok(missingStudentIdHtml.includes("Class Six"), "Class prefix should be added when absent");
  console.log("  ✔ [PASS] Student ID card prevents ID/Roll duplication and strips dummy placeholders");
}

// 5. Zod schema validation
{
  const okScan = attendanceQrScanSchema.safeParse({
    code: `SID-${SAMPLE_UUID}`,
    att_date: "2026-12-28",
    mode: "auto",
    late_after: "08:30",
  });
  assert.equal(okScan.success, true);

  const badScan = attendanceQrScanSchema.safeParse({
    code: "",
    mode: "invalid",
  });
  assert.equal(badScan.success, false);

  const okRemaining = attendanceMarkRemainingSchema.safeParse({
    class_id: SAMPLE_UUID,
    section_id: SAMPLE_UUID,
    att_date: "2026-12-28",
    status: "A",
    source: "qr",
  });
  assert.equal(okRemaining.success, true);
  console.log("  ✔ [PASS] attendanceQrScanSchema and attendanceMarkRemainingSchema validate correctly");
}

// 6. Permissions-Policy header must allow same-origin camera for QR attendance scanner
{
  const nextConfigSrc = fs.readFileSync(
    path.resolve(__dirname, "../../next.config.ts"),
    "utf8"
  );
  assert.ok(
    nextConfigSrc.includes("camera=(self)"),
    "next.config.ts Permissions-Policy must allow camera=(self) so QR attendance scanning works in production"
  );
  assert.ok(
    !nextConfigSrc.includes("camera=()"),
    "next.config.ts must not block same-origin camera with camera=()"
  );
  console.log("  ✔ [PASS] next.config.ts Permissions-Policy allows same-origin camera for QR attendance");
}
