import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  computeAdjustedPromotionPreview,
  type PromotionPreviewPayload,
} from "../../src/lib/promotion/preview-calculator";
import { suggestNextGradeLevel } from "../../src/lib/class-normalization";
import { cleanSearchQuery, buildLikePattern } from "../../src/lib/search-utils";
import { canAccessRoute } from "../../src/lib/rbac";
import { CANONICAL_PERMISSION_MATRIX } from "../../src/lib/rbac/permissions-map";
import { sanitizeInstitutionalPhone } from "../../src/lib/utils";

console.log("\n==============================================================================");
console.log("🧪 LIVE AUDIT (2026-12) REGRESSION TEST SUITE");
console.log("==============================================================================\n");

const rootDir = process.cwd();
function readSrc(relPath: string): string {
  return fs.readFileSync(path.join(rootDir, relPath), "utf8");
}

// 1. Promotion preview hold-back math & balance invariant
{
  const preview: PromotionPreviewPayload = {
    current_academic_year: "2026",
    next_academic_year: "2027",
    already_promoted: false,
    transitions: [
      {
        from_class: "Class 5",
        from_section: "All",
        to_class: "Class 6",
        to_section_boys: "Boys",
        to_section_girls: "Girls",
        gender_split: true,
        total_students: 20,
        boys_count: 11,
        girls_count: 9,
        unset_count: 0,
      },
      {
        from_class: "Class 6",
        from_section: "Girls",
        to_class: "Class 7",
        to_section: "Girls",
        gender_split: false,
        total_students: 30,
      },
      {
        from_class: "Class 10",
        from_section: "Boys",
        to_class: "Examinee",
        to_section: "Boys",
        gender_split: false,
        total_students: 15,
      },
    ],
    examinee_to_archive: [
      { id: "ex-1", name: "Examinee One", roll: "1", student_id: "S-101", section_name: "Boys" },
      { id: "ex-2", name: "Examinee Two", roll: "2", student_id: "S-102", section_name: "Girls" },
    ],
    total_promote: 50,
    total_new_examinee: 15,
    total_archive: 2,
    student_locations: {
      "stu-5-boy": { from_class: "Class 5", from_section: "All", gender: "Male" },
      "stu-5-girl": { from_class: "Class 5", from_section: "All", gender: "Female" },
      "stu-6-girl-1": { from_class: "Class 6", from_section: "Girls", gender: "Female" },
      "stu-10-boy-1": { from_class: "Class 10", from_section: "Boys", gender: "Male" },
    },
  };

  // Baseline without holdbacks
  const base = computeAdjustedPromotionPreview(preview, new Set());
  assert.equal(base.promoted, 50);
  assert.equal(base.newExaminee, 15);
  assert.equal(base.toArchive, 2);
  assert.equal(base.heldBack, 0);
  assert.equal(base.totalStudents, 67);
  assert.equal(base.promoted + base.newExaminee + base.toArchive + base.heldBack, base.totalStudents);

  // Hold back across normal transition, gender split, Class 10 -> Examinee, and Examinee archive
  const held = computeAdjustedPromotionPreview(
    preview,
    new Set(["stu-5-boy", "stu-5-girl", "stu-6-girl-1", "stu-10-boy-1", "ex-1"]),
  );
  assert.equal(held.heldBack, 5);
  assert.equal(held.promoted, 47, "Class 5 (-2) and Class 6 Girls (-1) must reduce promoted count");
  assert.equal(held.newExaminee, 14, "Class 10 -> Examinee holdback must reduce newExaminee count");
  assert.equal(held.toArchive, 1, "Examinee holdback must reduce toArchive count");
  assert.equal(held.totalStudents, 67, "Total students invariant must hold");
  assert.equal(held.promoted + held.newExaminee + held.toArchive + held.heldBack, held.totalStudents);

  const class5Row = held.transitions.find((t) => t.from_class === "Class 5");
  assert.equal(class5Row?.total_students, 18);
  assert.equal(class5Row?.boys_count, 10);
  assert.equal(class5Row?.girls_count, 8);
  assert.equal(class5Row?.held_back_count, 2);

  const class6Row = held.transitions.find((t) => t.from_class === "Class 6" && t.from_section === "Girls");
  assert.equal(class6Row?.total_students, 29);
  assert.equal(class6Row?.held_back_count, 1);

  assert.equal(held.examineeToArchive.length, 1);
  assert.equal(held.examineeToArchive[0]?.id, "ex-2");

  console.log("  ✔ [PASS] Promotion preview hold-back math preserves exact bucket counts & total invariant");
}

// 2. Class next grade level suggestion ignores Examinee/sentinel values (>= 99)
{
  const existing = [
    { name: "Play", numeric_value: -1 },
    { name: "Nursery", numeric_value: 0 },
    { name: "Class 1", numeric_value: 1 },
    { name: "Class 2", numeric_value: 2 },
    { name: "Class 3", numeric_value: 3 },
    { name: "Class 4", numeric_value: 4 },
    { name: "Class 5", numeric_value: 5 },
    { name: "Class 6", numeric_value: 6 },
    { name: "Class 7", numeric_value: 7 },
    { name: "Class 8", numeric_value: 8 },
    { name: "Class 9", numeric_value: 9 },
    { name: "Class 10", numeric_value: 10 },
    { name: "Examinee", numeric_value: 999 },
  ];
  assert.equal(suggestNextGradeLevel(existing), 11);
  assert.equal(suggestNextGradeLevel([]), 1);
  console.log("  ✔ [PASS] suggestNextGradeLevel ignores Examinee sentinel (999) and returns 11");
}

// 3. Global search sanitization preserves dots and allows single-character rolls while stripping PostgREST delimiters
{
  assert.equal(cleanSearchQuery("Md. Rahim"), "Md. Rahim");
  assert.equal(cleanSearchQuery("1"), "1");
  assert.equal(cleanSearchQuery("foo,bar(baz)"), "foo bar baz");
  assert.equal(buildLikePattern("Md. 100%_test"), "%Md. 100\\%\\_test%");
  console.log("  ✔ [PASS] Command palette search sanitization preserves dotted names and single-digit rolls");
}

// 4. Canonical /teachers route RBAC and permission matrix parity
{
  assert.equal(canAccessRoute("super_admin", "/teachers"), true);
  assert.equal(canAccessRoute("admin", "/teachers"), true);
  assert.equal(canAccessRoute("accountant", "/teachers"), false);
  const teachersMatrixRow = CANONICAL_PERMISSION_MATRIX.find((r) => r.pathPrefix === "/teachers");
  assert.ok(teachersMatrixRow, "CANONICAL_PERMISSION_MATRIX must include /teachers");
  assert.equal(teachersMatrixRow?.super_admin, true);
  assert.equal(teachersMatrixRow?.admin, true);
  assert.equal(teachersMatrixRow?.accountant, false);
  console.log("  ✔ [PASS] Canonical /teachers route matches RBAC & permissions matrix");
}

// 5. Institutional dummy phone sanitization
{
  assert.equal(sanitizeInstitutionalPhone("0123456789"), "");
  assert.equal(sanitizeInstitutionalPhone("+8801700000000"), "");
  assert.equal(sanitizeInstitutionalPhone("01812345678"), "01812345678");
  console.log("  ✔ [PASS] Institutional dummy phone detection catches placeholder numbers");
}

// 6. Source invariants from Live Audit 2026-12
{
  const attendanceTab = readSrc("src/app/(dashboard)/attendance/_components/attendance-manual-tab.tsx");
  assert.ok(
    attendanceTab.includes("useState(false)") && !attendanceTab.includes("const [sendAbsenceSms, setSendAbsenceSms] = useState(true)"),
    "sendAbsenceSms must default to false in daily attendance tab",
  );

  const attendanceBatchApi = readSrc("src/app/api/attendance/batch/route.ts");
  assert.ok(
    attendanceBatchApi.includes("sendAbsenceSms === true"),
    "attendance batch API must require explicit opt-in sendAbsenceSms === true",
  );

  const globalsCss = readSrc("src/styles/globals.css");
  assert.ok(globalsCss.includes("--link: #a5b4fc;"), "Dark mode must expose WCAG AAA --link token");

  const authCanvas = readSrc("src/components/auth/academic-vector-canvas.tsx");
  assert.ok(
    !authCanvas.includes("Authorized staff and parents"),
    "Staff login canvas must not claim parent access",
  );

  const yearlyReport = readSrc("src/app/(dashboard)/finance/report/yearly/page.tsx");
  assert.ok(
    !yearlyReport.includes("ANNUAL FINANCE REPORT"),
    "Yearly Financial Report must use consistent title casing",
  );

  const ledgerWorkspace = readSrc("src/components/finance/ledger-transaction-workspace.tsx");
  assert.ok(
    !ledgerWorkspace.includes("Mobile Banking (Mobile Banking)"),
    "Ledger workspace must not duplicate Mobile Banking label",
  );

  const collectPage = readSrc("src/app/(dashboard)/finance/tuition/collect/page.tsx");
  assert.ok(
    !collectPage.includes("Mobile Banking (Mobile Banking)"),
    "Collect Fees page must not duplicate Mobile Banking label",
  );

  const studentsView = readSrc("src/app/(dashboard)/students/_components/students-view.tsx");
  assert.ok(
    !/<div[^>]*onClick=/s.test(studentsView),
    "Students view must not use clickable <div> elements",
  );

  const teachersPage = readSrc("src/app/(dashboard)/teachers/page.tsx");
  assert.ok(
    !/<div[^>]*onClick=/s.test(teachersPage),
    "Teachers page must not use clickable <div> elements",
  );

  const legacyTeachersRedirect = readSrc("src/app/(dashboard)/administration/teachers-rooms/page.tsx");
  assert.ok(
    legacyTeachersRedirect.includes('redirect("/teachers")'),
    "Legacy /administration/teachers-rooms must redirect to /teachers",
  );

  const legacyTeachersLayoutPath = path.join(
    rootDir,
    "src/app/(dashboard)/administration/teachers-rooms/layout.tsx",
  );
  assert.equal(
    fs.existsSync(legacyTeachersLayoutPath),
    true,
    "Legacy teachers-rooms layout.tsx must remain for RBAC test compatibility",
  );

  const publicNoticesPage = path.join(rootDir, "src/app/notices/page.tsx");
  assert.equal(fs.existsSync(publicNoticesPage), true, "Public /notices page must exist");

  // 7. Deep Security, WCAG 2.2 AAA & Hygiene hardening invariants
  assert.ok(
    globalsCss.includes("--primary: #818cf8;") && globalsCss.includes("--primary-foreground: #0f172a;"),
    "Dark mode must use accessible #818cf8 primary with #0f172a foreground",
  );

  const proxyTs = readSrc("src/proxy.ts");
  assert.ok(
    proxyTs.includes('"/teachers"'),
    "src/proxy.ts PROTECTED_PREFIXES must protect canonical /teachers route",
  );

  const portalDataApi = readSrc("src/app/api/portal/data/route.ts");
  assert.ok(
    portalDataApi.includes("resolveEffectiveExamSubjectMarks") && portalDataApi.includes("exam_subject_config"),
    "Guardian portal API must resolve per-exam full/pass marks from exam_subject_config",
  );

  const borderlineTab = readSrc("src/app/(dashboard)/reports/results/_components/BorderlineRadarTab.tsx");
  assert.ok(!/<Card[^>]*onClick=/s.test(borderlineTab), "BorderlineRadarTab must not use clickable <Card>");

  const growthTab = readSrc("src/app/(dashboard)/reports/results/_components/LongitudinalGrowthTab.tsx");
  assert.ok(!/<Card[^>]*onClick=/s.test(growthTab), "LongitudinalGrowthTab must not use clickable <Card>");

  const dutiesTab = readSrc("src/app/(dashboard)/exams/_components/ExamDutiesTab.tsx");
  assert.ok(!/<TableRow[^>]*onClick=/s.test(dutiesTab), "ExamDutiesTab must not use clickable <TableRow>");

  const resultsReport = readSrc("src/app/(dashboard)/reports/results/page.tsx");
  assert.ok(
    resultsReport.includes('"merit", "growth"') && !resultsReport.includes('"merit", "longitudinal"'),
    "Results analytics URL tab list must match <TabsTrigger value='growth'>",
  );

  assert.equal(
    fs.existsSync(path.join(rootDir, "src/components/connection-banner.tsx")),
    false,
    "Developer-chrome ConnectionBanner must be removed",
  );
  assert.equal(
    fs.existsSync(path.join(rootDir, "unslop")),
    false,
    "Stray root unslop/ repo must be removed",
  );

  // 8. Future attendance guardrails & truthful dashboard Settled/Not marked checks
  assert.ok(
    attendanceBatchApi.includes("att_date > todayBD"),
    "attendance batch API must reject future att_date > todayBD",
  );

  const attendanceImportApi = readSrc("src/app/api/attendance/import/route.ts");
  assert.ok(
    attendanceImportApi.includes("dc.date <= todayBD") && attendanceImportApi.includes("dc.date > todayBD"),
    "attendance import API must skip future date columns",
  );

  const classOverviewTable = readSrc("src/components/dashboard/class-overview-table.tsx");
  assert.ok(
    classOverviewTable.includes("row.expected > 0") && classOverviewTable.includes("No fee set"),
    "ClassOverviewTable must distinguish unconfigured fees / empty classes from Settled",
  );

  const kpiGrid = readSrc("src/components/dashboard/kpi-grid.tsx");
  assert.ok(
    kpiGrid.includes("hasConfiguredFees") && kpiGrid.includes("No fees set"),
    "KpiGrid must not show Settled when totalExpected is 0",
  );

  console.log("  ✔ [PASS] All Live Audit 2026-12 & Deep Hardening source invariants verified");
}

console.log("\n🎉 Live Audit (2026-12) Regression Suite passed!\n");
