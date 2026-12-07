import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { wrapInPrintHtml, renderDocTitle, renderWatermark, PRINT_DOCS_CSS, PRINT_ORNATE_CSS } from "../../src/lib/print/core";
import {
  generateTuitionReceiptHtml,
  generateSalarySlipHtml,
  generateDailyClosingHtml,
  generateMonthlyReportHtml,
  generateYearlyReportHtml,
  generateOverdueReportHtml,
  generateFeeStructureHtml,
} from "../../src/lib/print/templates/finance-docs";
import {
  generateTestimonialHtml,
  generateTransferCertificateHtml,
  generateHonorCertificateHtml,
  generateOfficialNoticeHtml,
  generateAdmitCardHtml,
  generateAdmissionFormHtml,
  generateStudentRosterHtml,
  generateMarksheetHtml,
  generateTabulationSheetHtml,
  generateBulkIdCardsHtml,
  generateBulkStaffIdCardsHtml,
  renderSingleMarksheetBodyHtml,
} from "../../src/lib/print/templates/academic-docs";
import { generateStudentFailureReportHtml } from "../../src/lib/results-report-template";

console.log("\n==============================================================================");
console.log("🔤 TYPOGRAPHY & PRINT FONT REGRESSION TESTS (GOOGLE SANS)");
console.log("==============================================================================\n");

const rootDir = process.cwd();

function readSrc(relPath: string): string {
  return fs.readFileSync(path.join(rootDir, relPath), "utf8");
}

// 1. Site font configuration (layout.tsx + global-error.tsx + globals.css)
{
  const layout = readSrc("src/app/layout.tsx");
  assert.ok(layout.includes('import { Google_Sans } from "next/font/google"'), "layout.tsx must import Google_Sans");
  assert.ok(layout.includes('weight: "variable"'), "layout.tsx must load Google_Sans as a variable font");
  assert.ok(layout.includes('axes: ["GRAD"]'), "layout.tsx must include the GRAD axis for extra-bold headings/titles");
  assert.ok(layout.includes("adjustFontFallback: false"), "layout.tsx must disable capsize fallback lookup for Google_Sans");
  assert.ok(!layout.includes("Figtree"), "layout.tsx must not reference Figtree");
  assert.ok(
    layout.includes("className={googleSans.variable}") && !layout.includes("googleSans.className"),
    "layout.tsx must apply googleSans.variable without stripping the body sans-serif fallback stack"
  );

  const globalError = readSrc("src/app/global-error.tsx");
  assert.ok(globalError.includes('"Google Sans"'), "global-error.tsx must reference Google Sans");
  assert.ok(globalError.includes('fontVariationSettings: \'"GRAD" 200\''), "global-error.tsx must apply GRAD 200 to its h1 heading");
  assert.ok(!globalError.includes("Figtree"), "global-error.tsx must not reference Figtree");

  const globalsCss = readSrc("src/styles/globals.css");
  assert.ok(globalsCss.includes('"Google Sans"'), "globals.css must use Google Sans in font stack");
  assert.ok(!globalsCss.includes("Figtree"), "globals.css must not reference Figtree");
  assert.ok(globalsCss.includes('--font-heading-variation: "GRAD" 200;'), "globals.css must define GRAD 200 heading variation");
  assert.ok(globalsCss.includes('--font-kpi-variation: "GRAD" 50;'), "globals.css must define GRAD 50 KPI variation");
  assert.ok(globalsCss.includes('--font-body-variation: "GRAD" 0;'), "globals.css must define GRAD 0 body variation");
  assert.ok(globalsCss.includes("--font-weight-normal: 400;"), "globals.css must map normal weight to 400");
  assert.ok(globalsCss.includes("--font-weight-medium: 500;"), "globals.css must map medium weight to 500");
  assert.ok(globalsCss.includes("--font-weight-semibold: 600;"), "globals.css must map semibold weight to 600");
  assert.ok(globalsCss.includes("--font-weight-bold: 700;"), "globals.css must map bold weight to 700");
  assert.ok(
    globalsCss.includes('[data-slot="card-title"]') &&
      globalsCss.includes("font-weight: 700;") &&
      globalsCss.includes("font-variation-settings: var(--font-heading-variation);"),
    "globals.css must keep main headings and title slots bold (700 + GRAD 200)"
  );
  assert.ok(
    globalsCss.includes(".kpi-value") &&
      globalsCss.includes("font-weight: 650;") &&
      globalsCss.includes("font-variation-settings: var(--font-kpi-variation);"),
    "globals.css must style KPI card numbers at 650 + GRAD 50"
  );
  assert.ok(
    globalsCss.includes(".pd-doc-subtitle") &&
      globalsCss.includes(".pd-section-title") &&
      globalsCss.includes("font-weight: 660;") &&
      globalsCss.includes("font-variation-settings: var(--font-body-variation);"),
    "globals.css must style subheadings at 660 + GRAD 0 (lighter than main headings, bolder than table headers)"
  );
  assert.ok(
    globalsCss.includes("th,\n[data-slot=\"table-head\"]") ||
      (globalsCss.includes('[data-slot="table-head"]') && globalsCss.includes("font-weight: 600;")),
    "globals.css must style table headers at 600 + GRAD 0 (lighter than subheadings)"
  );
  assert.ok(
    globalsCss.includes('[data-sonner-toast][data-styled="true"] [data-title]') &&
      globalsCss.includes('[data-sonner-toast][data-styled="true"] [data-button]'),
    "globals.css must override Sonner's runtime 500 font-weight rules on toast titles and buttons"
  );
  assert.ok(
    globalsCss.includes('[data-regular="true"]') &&
      globalsCss.includes('[data-slot="badge"]'),
    "globals.css must reset badges and [data-regular=\"true\"] to regular (450 + GRAD 0)"
  );
  const unlayeredMainHeadingStart = globalsCss.indexOf(".kpi-value,\n.stat-value {\n  font-weight: 650;");
  const unlayeredMainHeadingEnd = globalsCss.indexOf('[data-sonner-toast][data-styled="true"] [data-title],\n[data-sonner-toast] [data-title] {');
  const unlayeredHeadingBlock = globalsCss.slice(unlayeredMainHeadingStart, unlayeredMainHeadingEnd);
  assert.ok(!/\bth\b/.test(unlayeredHeadingBlock), "globals.css 700 heading selector must not include th");
  assert.ok(!unlayeredHeadingBlock.includes('[data-bold="true"]'), "globals.css 700 heading selector must not include [data-bold=\"true\"]");
  assert.ok(!unlayeredHeadingBlock.includes('[data-slot="table-head"]'), "globals.css 700 heading selector must not include [data-slot=\"table-head\"]");
  assert.ok(!unlayeredHeadingBlock.includes(".pd-section-title"), "globals.css 700 heading selector must not include .pd-section-title (660 subheading)");

  const printReceiptTsx = readSrc("src/components/finance/PrintReceipt.tsx");
  assert.ok(
    printReceiptTsx.includes('<div data-heading="true" className="mt-1.5 text-[11px] uppercase tracking-wider text-[var(--p-ink)]">') &&
      printReceiptTsx.includes('<span data-heading="true" className={`${isCompactDual ? \'text-[10pt]\' : \'text-[11.5pt]\'} uppercase tracking-wide text-[var(--p-ink)]`}>') &&
      !printReceiptTsx.includes("pd-section-title"),
    "PrintReceipt preview must mark POS and standard/dual receipt titles with data-heading=\"true\" without contradictory pd-section-title"
  );
  console.log("  ✔ [PASS] Site font configuration uses tiered Google Sans hierarchy (700/GRAD 200 headings > 660 subheadings > 650/GRAD 50 KPI > 600 th > 450 body)");
}

// 2. Print CSS & printHtml iframe injector
{
  const printDocsCss = readSrc("src/styles/print-docs.css");
  assert.ok(printDocsCss.includes('"Google Sans"'), "print-docs.css must use Google Sans");
  assert.ok(!printDocsCss.includes("Figtree"), "print-docs.css must not reference Figtree");
  assert.ok(printDocsCss.includes(".pd-page *"), "print-docs.css must scope print weight normalization to .pd-page");
  assert.ok(printDocsCss.includes(".pd-section-title"), "print-docs.css must define .pd-section-title");
  assert.ok(printDocsCss.includes('font-weight: 520 !important;') && printDocsCss.includes(".pd-page .pd-header-address-line"), "print-docs.css must style letterhead address/contact lines at 520");
  assert.ok(printDocsCss.includes('font-weight: 600 !important;') && printDocsCss.includes(".pd-page th, .pd-page th *"), "print-docs.css must style table headers at 600");
  assert.ok(printDocsCss.includes('font-weight: 660 !important;') && printDocsCss.includes(".pd-page .pd-doc-subtitle"), "print-docs.css must style subheadings at 660");
  assert.ok(printDocsCss.includes('font-variation-settings: "GRAD" 200 !important;'), "print-docs.css must apply GRAD 200 to main headings/titles");
  assert.ok(printDocsCss.includes('font-variation-settings: "GRAD" 0 !important;'), "print-docs.css must apply GRAD 0 to non-main-headings");
  const pdMainHeadingBlock = printDocsCss.slice(printDocsCss.indexOf(".pd-page h1, .pd-page h1 *,"), printDocsCss.indexOf(".pd-page th [data-regular=\"true\"]"));
  assert.ok(!pdMainHeadingBlock.includes(".pd-page th"), "print-docs.css 700 main heading block must not include th");
  assert.ok(!pdMainHeadingBlock.includes(".pd-page .pd-section-title"), "print-docs.css 700 main heading block must not include .pd-section-title");
  assert.ok(!printDocsCss.includes('.pd-page [data-bold="true"]'), "print-docs.css must not include [data-bold=\"true\"]");

  assert.ok(PRINT_DOCS_CSS.includes('"Google Sans"'), "PRINT_DOCS_CSS must use Google Sans");
  assert.ok(!PRINT_DOCS_CSS.includes("Figtree"), "PRINT_DOCS_CSS must not reference Figtree");
  assert.ok(PRINT_DOCS_CSS.includes("font-weight: 450 !important;"), "PRINT_DOCS_CSS must normalize body print text to 450");
  assert.ok(PRINT_DOCS_CSS.includes("font-weight: 520 !important;"), "PRINT_DOCS_CSS must style letterhead address/contact lines at 520");
  assert.ok(PRINT_DOCS_CSS.includes("font-weight: 600 !important;"), "PRINT_DOCS_CSS must style print table headers at 600");
  assert.ok(PRINT_DOCS_CSS.includes("font-weight: 660 !important;"), "PRINT_DOCS_CSS must style print subheadings at 660");
  assert.ok(PRINT_DOCS_CSS.includes("font-weight: 700 !important;"), "PRINT_DOCS_CSS must enforce 700 bold on main print headings/titles");
  assert.ok(PRINT_DOCS_CSS.includes('font-variation-settings: "GRAD" 200 !important;'), "PRINT_DOCS_CSS must apply GRAD 200 to main headings/titles");
  assert.ok(PRINT_DOCS_CSS.includes('font-variation-settings: "GRAD" 0 !important;'), "PRINT_DOCS_CSS must apply GRAD 0 to non-main-headings");
  const coreMainHeadingBlock = PRINT_DOCS_CSS.slice(PRINT_DOCS_CSS.indexOf("h1, h1 *,\nh2, h2 *,"), PRINT_DOCS_CSS.indexOf('th [data-regular="true"]'));
  assert.ok(!coreMainHeadingBlock.includes("th, th *"), "PRINT_DOCS_CSS 700 main heading block must not include th");
  assert.ok(!coreMainHeadingBlock.includes(".pd-section-title"), "PRINT_DOCS_CSS 700 main heading block must not include .pd-section-title");
  assert.ok(!PRINT_DOCS_CSS.includes('[data-bold="true"]'), "PRINT_DOCS_CSS must not include [data-bold=\"true\"]");

  const utilsTs = readSrc("src/lib/utils.ts");
  assert.ok(utilsTs.includes('"Google Sans"'), "printHtml must use Google Sans fallback");
  assert.ok(
    utilsTs.includes("family=Google+Sans:ital,GRAD,wght@0,0..200,400..700;1,0..200,400..700"),
    "printHtml must fall back to variable Google Sans with GRAD 0..200 and wght 400..700"
  );
  assert.ok(utilsTs.includes("hasGenericSans"), "printHtml must preserve a generic sans-serif fallback stack");
  assert.ok(utilsTs.includes('data-regular="true"'), "printHtml must support regular sub-labels inside table headers");
  assert.ok(utilsTs.includes("font-weight: 520 !important;"), "printHtml must style letterhead address/contact lines at 520");
  assert.ok(utilsTs.includes("font-weight: 600 !important;"), "printHtml must style table headers at 600");
  assert.ok(utilsTs.includes("font-weight: 660 !important;"), "printHtml must style subheadings at 660");
  assert.ok(utilsTs.includes('font-variation-settings: "GRAD" 200 !important;'), "printHtml must apply GRAD 200 to main headings/titles");
  assert.ok(utilsTs.includes('font-variation-settings: "GRAD" 0 !important;'), "printHtml must apply GRAD 0 to non-main-headings");
  const utilsMainHeadingBlock = utilsTs.slice(utilsTs.indexOf("h1, h1 *,\nh2, h2 *,\n.pd-header-school-name"), utilsTs.indexOf('th [data-regular="true"]'));
  assert.ok(!utilsMainHeadingBlock.includes("th, th *"), "printHtml 700 main heading block must not include th");
  assert.ok(!utilsTs.includes('[data-bold="true"]'), "printHtml must not include [data-bold=\"true\"]");
  assert.ok(!utilsTs.includes("Figtree"), "utils.ts must not reference Figtree");

  const resultsTpl = readSrc("src/lib/results-report-template.ts");
  assert.ok(resultsTpl.includes("font-weight: 520 !important;"), "results-report-template.ts must style letterhead address/meta lines at 520");
  assert.ok(resultsTpl.includes("font-weight: 600 !important;"), "results-report-template.ts must style table headers at 600");
  assert.ok(resultsTpl.includes("font-weight: 660 !important;"), "results-report-template.ts must style subheadings at 660");
  assert.ok(resultsTpl.includes('font-variation-settings: "GRAD" 200 !important;'), "results-report-template.ts must apply GRAD 200 to main headings/titles");
  assert.ok(resultsTpl.includes('font-variation-settings: "GRAD" 0 !important;'), "results-report-template.ts must apply GRAD 0 to non-main-headings");
  const resultsMainHeadingBlock = resultsTpl.slice(resultsTpl.indexOf("h1, h1 *,\n    h2, h2 *,\n    .school-name"), resultsTpl.indexOf('th [data-regular="true"]'));
  assert.ok(!resultsMainHeadingBlock.includes("th, th *"), "results-report-template.ts 700 main heading block must not include th");
  assert.ok(resultsTpl.includes("font-size: 18pt;") && resultsTpl.includes("font-size: 12.5pt;"), "results-report-template.ts must use unified 18pt school name and 12.5pt document title");
  assert.ok(!resultsTpl.includes("background-color: #0D6E6E"), "results-report-template.ts must not emit teal accent bar under title");
  assert.ok(resultsTpl.includes(".pd-meta-row") && resultsTpl.includes("font-weight: 580 !important;") && resultsTpl.includes("font-weight: 640 !important;"), "results-report-template.ts must style borderless metadata row at 580/640");

  assert.ok(PRINT_DOCS_CSS.includes("font-weight: 580 !important;") && PRINT_DOCS_CSS.includes("font-weight: 640 !important;"), "PRINT_DOCS_CSS must enforce metadata row weight hierarchy (580/640)");
  assert.ok(printDocsCss.includes("font-weight: 580 !important;") && printDocsCss.includes("font-weight: 640 !important;"), "print-docs.css must enforce metadata row weight hierarchy (580/640)");
  assert.ok(utilsTs.includes("font-weight: 580 !important;") && utilsTs.includes("font-weight: 640 !important;"), "printHtml must enforce metadata row weight hierarchy (580/640)");
  assert.ok(!renderDocTitle("Monthly Attendance Register").includes("pd-title-accent"), "renderDocTitle must not emit teal accent bar");
  assert.ok(PRINT_DOCS_CSS.includes("--p-accent: #3B49DF;") && !PRINT_DOCS_CSS.includes("#0D6E6E"), "PRINT_DOCS_CSS must use site indigo primary accent (#3B49DF)");
  assert.ok(printDocsCss.includes("--p-accent: #3B49DF;") && !printDocsCss.includes("#0D6E6E"), "print-docs.css must use site indigo primary accent (#3B49DF)");

  const examDutiesTsx = readSrc("src/app/(dashboard)/exams/_components/ExamDutiesTab.tsx");
  const rosterPrintFn = examDutiesTsx.slice(
    examDutiesTsx.indexOf("const handlePrint = () =>"),
    examDutiesTsx.indexOf("const handlePrintTotalDutyCounts = () =>")
  );
  assert.ok(
    examDutiesTsx.includes('"HALL GUARD DUTY ROSTER"') &&
      examDutiesTsx.includes("cleanedExamName") &&
      examDutiesTsx.includes("rosterYear") &&
      examDutiesTsx.includes("text-transform: none !important;"),
    "ExamDutiesTab must render '<ExamName> HALL GUARD DUTY ROSTER <Year>' preserving case"
  );
  assert.ok(!rosterPrintFn.includes("renderSignatureBlocks"), "Hall Guard Duty Roster handlePrint must not render signature blocks");
  assert.ok(examDutiesTsx.includes("renderSignatureBlocks"), "ExamDutiesTab remuneration bill and teacher slip must keep signature blocks");

  const seatPlanTsx = readSrc("src/app/(dashboard)/exams/_components/SeatPlanTab.tsx");
  assert.ok(
    seatPlanTsx.includes(".pd-desk-slip .pd-desk-slip-school") &&
      seatPlanTsx.includes(".pd-desk-slip .pd-desk-slip-exam") &&
      seatPlanTsx.includes(".pd-desk-slip .pd-desk-slip-label") &&
      seatPlanTsx.includes(".pd-desk-slip .pd-desk-slip-value") &&
      seatPlanTsx.includes('font-variation-settings: "GRAD" 200 !important;') &&
      seatPlanTsx.includes('font-variation-settings: "GRAD" 180 !important;') &&
      seatPlanTsx.includes('font-variation-settings: "GRAD" 120 !important;') &&
      seatPlanTsx.includes('font-variation-settings: "GRAD" 80 !important;'),
    "SeatPlanTab desk slips must enforce bold typography weights and GRAD axes against global print body rules"
  );
  assert.ok(
    seatPlanTsx.includes("examHeading") &&
      seatPlanTsx.includes("slipYear") &&
      seatPlanTsx.includes("text-transform: none !important;"),
    "SeatPlanTab desk slips must format '<ExamName> <Year>' preserving exam name casing (e.g. '2nd MCT 2026')"
  );
  console.log("  ✔ [PASS] Print CSS and printHtml iframe font injector enforce tiered Google Sans hierarchy (700/GRAD 200 > 660 > 600 > 520 > 450)");
}

// 3. Generated print documents
{
  const mockSchool = {
    name: "Greenfield Academy",
    address: "12 Academic Road, Dhaka",
    phone: "01700000000",
    email: "office@greenfield.edu",
    established_year: "1998",
  };

  const wrapped = wrapInPrintHtml({
    title: "Test Print",
    body: "<h1>Heading</h1><p>Regular copy</p>",
  });
  assert.ok(wrapped.includes('"Google Sans"'), "wrapInPrintHtml output must include Google Sans");
  assert.ok(!wrapped.includes("Figtree"), "wrapInPrintHtml output must not include Figtree");

  const receiptHtml = generateTuitionReceiptHtml({
    school: { name: mockSchool.name, address: mockSchool.address, phone: mockSchool.phone },
    receipt_number: "RCP-2026-001",
    fee_type: "tuition",
    student: { name: "Test Student", class_name: "Class 8", roll: "01", section: "A" },
    month_name: "January",
    year: 2026,
    fee_details: [{ type: "tuition", amount: 1500, description: "Tuition Fee" }],
    amount_due: 1500,
    fine: 0,
    discount: 0,
    amount_paid: 1500,
    payment_method: "cash",
    payment_date: "2026-01-15",
    collected_by: "Admin",
    status: "completed",
    is_computer_generated: true,
  });
  assert.ok(receiptHtml.includes('"Google Sans"'), "Tuition receipt must use Google Sans");
  assert.ok(receiptHtml.includes("pd-section-title"), "Tuition receipt title must carry pd-section-title");
  assert.ok(!receiptHtml.includes("Figtree"), "Tuition receipt must not include Figtree");

  const salaryHtml = generateSalarySlipHtml({
    school: { name: mockSchool.name, address: mockSchool.address, phone: mockSchool.phone },
    slip_number: "SLIP-2026-001",
    staff: { name: "Test Teacher", designation: "Senior Teacher", phone: "01800000000" },
    month_name: "January",
    year: 2026,
    basic_salary: 20000,
    allowances: [{ label: "House Rent", amount: 5000 }],
    deductions: [],
    gross_salary: 25000,
    net_salary: 25000,
    payment_method: "bank",
    payment_date: "2026-01-31",
    is_computer_generated: true,
  });
  assert.ok(salaryHtml.includes('"Google Sans"'), "Salary slip must use Google Sans");
  assert.ok(!salaryHtml.includes("Figtree"), "Salary slip must not include Figtree");

  const testimonialHtml = generateTestimonialHtml(
    {
      studentName: "Test Student",
      roll: "01",
      className: "Class 10",
      academicYear: "2026",
    },
    mockSchool
  );
  assert.ok(testimonialHtml.includes('"Google Sans"'), "Testimonial must use Google Sans");
  assert.ok(!testimonialHtml.includes("Figtree"), "Testimonial must not include Figtree");

  const noticeHtml = generateOfficialNoticeHtml(mockSchool, {
    title: "Midterm Examination Schedule",
    content: "Examinations begin next week.",
    category: "Academic",
  });
  assert.ok(noticeHtml.includes("pd-section-title"), "Official notice subject line must carry pd-section-title");
  assert.ok(!noticeHtml.includes("Figtree"), "Official notice must not include Figtree");

  const admitHtml = generateAdmitCardHtml(
    {
      studentName: "Test Student",
      roll: "01",
      className: "Class 10",
      examName: "Annual Examination",
      academicYear: "2026",
      schedule: [],
    },
    mockSchool
  );
  assert.ok(admitHtml.includes("pd-section-title"), "Admit card title must carry pd-section-title");
  assert.ok(!admitHtml.includes("Figtree"), "Admit card must not include Figtree");

  const bulkStudentIdsHtml = generateBulkIdCardsHtml(
    [
      {
        id: "stu-1",
        name: "Test Student",
        roll: "01",
        className: "Class 10",
        academicYear: "2026",
      },
    ],
    mockSchool
  );
  assert.ok(
    bulkStudentIdsHtml.includes('class="pd-section-title"') &&
      bulkStudentIdsHtml.includes("CR80 Printable Identity Sheet — Front Side") &&
      bulkStudentIdsHtml.includes("CR80 Printable Identity Sheet — Back Side"),
    "Bulk student ID sheets must mark front/back sheet titles with pd-section-title"
  );

  const bulkStaffIdsHtml = generateBulkStaffIdCardsHtml(
    [
      {
        id: "stf-1",
        name: "Test Teacher",
        designation: "Teacher",
        roleType: "teacher",
        academicYear: "2026",
      },
    ],
    mockSchool
  );
  assert.ok(
    bulkStaffIdsHtml.includes('class="pd-section-title"') &&
      bulkStaffIdsHtml.includes("Faculty &amp; Staff CR80 Identity Sheet — Front Side") &&
      bulkStaffIdsHtml.includes("Faculty &amp; Staff CR80 Identity Sheet — Back Side"),
    "Bulk staff ID sheets must mark front/back sheet titles with pd-section-title"
  );

  const failedReportHtml = generateStudentFailureReportHtml(
    [
      {
        studentId: "s1",
        name: "Test Student",
        roll: "01",
        sectionName: "A",
        totalSubjectsAssessed: 5,
        passedCount: 4,
        failedCount: 1,
        failedSubjects: [{ name: "Mathematics", isOptional: false }],
        totalMarks: 310,
        totalFullMarks: 500,
        percentage: 62,
        status: "FAILED",
      },
    ],
    {
      totalStudents: 1,
      totalAssessed: 1,
      totalSubjects: 5,
      passedAllCount: 0,
      passedAllPercentage: 0,
      failedAnyCount: 1,
      failedAnyPercentage: 100,
      mostFailedSubject: {
        subjectName: "Mathematics",
        failedCount: 1,
        totalAppeared: 1,
        failureRate: 100,
      },
      isCombinedEvaluation: false,
    },
    {
      className: "Class 10",
      sectionName: "A",
      examName: "Annual Examination",
      academicYear: "2026",
      schoolInfo: null,
    }
  );
  assert.ok(failedReportHtml.includes("'Google Sans'"), "Results report must use Google Sans");
  assert.ok(!failedReportHtml.includes("Figtree"), "Results report must not include Figtree");
  assert.ok(failedReportHtml.includes("font-weight: 700 !important;"), "Results report must enforce bold headings/titles");
  assert.ok(failedReportHtml.includes("font-weight: 450 !important;"), "Results report must enforce regular 450 non-headings");

  console.log("  ✔ [PASS] All generated print templates emit Google Sans and two-weight typography rules");
}

// 4. M4 Print tokens, Dark Mode contrast, Watermark security & global-error palette
{
  // 4.1 Print CSS & Core tokens
  const printDocsCss = readSrc("src/styles/print-docs.css");
  assert.ok(printDocsCss.includes("--p-paper: #ffffff;"), "print-docs.css must define --p-paper");
  assert.ok(printDocsCss.includes("--p-danger: #B91C1C;"), "print-docs.css must define --p-danger");
  assert.ok(printDocsCss.includes("background: var(--p-paper);"), "print-docs.css must use var(--p-paper)");
  assert.ok(printDocsCss.includes("color: var(--p-danger);"), "print-docs.css must use var(--p-danger)");

  assert.ok(PRINT_DOCS_CSS.includes("--p-paper: #ffffff;"), "PRINT_DOCS_CSS must define --p-paper");
  assert.ok(PRINT_DOCS_CSS.includes("--p-danger: #B91C1C;"), "PRINT_DOCS_CSS must define --p-danger");
  assert.ok(PRINT_DOCS_CSS.includes("background: var(--p-paper);"), "PRINT_DOCS_CSS must use var(--p-paper)");
  assert.ok(PRINT_DOCS_CSS.includes("color: var(--p-danger);"), "PRINT_DOCS_CSS must use var(--p-danger)");

  // 4.2 /results preview dark mode lock
  const resultsPage = readSrc("src/app/(dashboard)/results/page.tsx");
  assert.ok(
    resultsPage.includes("[--p-paper:#ffffff]") &&
      resultsPage.includes("[--p-ink:#111827]") &&
      !resultsPage.includes("[--p-ink:var(--foreground)]"),
    "results/page.tsx marksheet preview must lock light paper and dark ink tokens in dark mode"
  );

  // 4.3 academic-docs.ts token usage & photoUrl sanitization
  const marksheetBody = renderSingleMarksheetBodyHtml(
    { name: "Greenfield Academy" },
    {
      studentName: "Test Student",
      rollNumber: "01",
      className: "Class 10",
      examName: "Annual Examination",
      photoUrl: "javascript:alert(1)",
      totalObtained: 85,
      totalFullMarks: 100,
      percentage: 85,
      gpa: 5.0,
      overallGrade: "A+",
      isPassed: true,
      subjects: [
        {
          subjectName: "Mathematics",
          fullMarks: 100,
          passMarks: 33,
          obtainedMarks: 85,
          grade: "A+",
          gradePoint: 5.0,
          isPassed: true,
        },
      ],
    }
  );
  assert.ok(marksheetBody.includes("background: var(--p-paper);"), "marksheet body must use var(--p-paper)");
  assert.ok(marksheetBody.includes("background: var(--p-fill);"), "marksheet body must use var(--p-fill)");
  assert.ok(!marksheetBody.includes("background: #ffffff"), "marksheet body must not hardcode background: #ffffff");
  assert.ok(!marksheetBody.includes("background: #fafafa"), "marksheet body must not hardcode background: #fafafa");
  assert.ok(!marksheetBody.includes("javascript:alert"), "marksheet body must sanitize malicious photoUrl");

  // 4.4 Watermark URL sanitization (runtime)
  const badUrls = [
    "javascript:alert(1)",
    "data:image/svg+xml,<svg onload=alert(1)/>",
    "vbscript:msgbox(1)",
    "//evil.example.com/logo.png",
    "/\\evil.example.com/logo.png",
  ];
  for (const badUrl of badUrls) {
    const wm = renderWatermark({ name: "Test School", logo_url: badUrl });
    assert.ok(!wm.includes("<img"), `renderWatermark must reject unsafe URL: ${badUrl}`);
    assert.ok(wm.includes("<svg"), `renderWatermark must fall back to SVG crest for unsafe URL: ${badUrl}`);
  }
  const safeHttpsWm = renderWatermark({ name: "Test School", logo_url: "https://cdn.example.com/logo.png" });
  assert.ok(safeHttpsWm.includes('<img src="https://cdn.example.com/logo.png"'), "renderWatermark must render safe https URL");
  const safeLocalWm = renderWatermark({ name: "Test School", logo_url: "/images/logo.png" });
  assert.ok(safeLocalWm.includes('<img src="/images/logo.png"'), "renderWatermark must render safe root-relative URL");

  // 4.5 Financial reports & receipt preview wrapper dark mode contrast
  const yearlyPage = readSrc("src/app/(dashboard)/finance/report/yearly/page.tsx");
  assert.ok(!yearlyPage.includes("text-black"), "yearly/page.tsx must not use text-black");
  assert.ok(!yearlyPage.includes("text-red-600"), "yearly/page.tsx must not use text-red-600");
  assert.ok(yearlyPage.includes("text-[var(--danger-text)]"), "yearly/page.tsx must use text-[var(--danger-text)]");

  const monthlyPage = readSrc("src/app/(dashboard)/finance/report/monthly/page.tsx");
  assert.ok(!monthlyPage.includes("text-red-600"), "monthly/page.tsx must not use text-red-600");
  assert.ok(!monthlyPage.includes("text-muted-foreground/60"), "monthly/page.tsx must not use low-contrast text-muted-foreground/60");

  const paymentsPage = readSrc("src/app/(dashboard)/finance/payments/page.tsx");
  assert.ok(!paymentsPage.includes("bg-white text-slate-800"), "payments/page.tsx must not wrap PrintReceipt in bg-white text-slate-800");
  assert.ok(paymentsPage.includes("bg-muted/40"), "payments/page.tsx must use themed bg-muted/40 wrapper");

  // 4.6 PrintReceipt & PrintSlip --p-* token unification
  const printReceipt = readSrc("src/components/finance/PrintReceipt.tsx");
  assert.ok(!/\b(?:text|bg|border)-slate-/.test(printReceipt), "PrintReceipt.tsx must not use raw slate-* classes");
  assert.ok(!printReceipt.includes("text-red-700") && !printReceipt.includes("text-[#3B49DF]"), "PrintReceipt.tsx must use --p-danger and --p-accent");
  assert.ok(!/\bbg-white\b/.test(printReceipt), "PrintReceipt.tsx must use bg-[var(--p-paper)] instead of bg-white");
  assert.ok(printReceipt.includes("[--p-paper:#ffffff]") && printReceipt.includes("[--p-ink:#111827]"), "PrintReceipt.tsx must lock light --p-* tokens on root");

  const printSlip = readSrc("src/components/finance/PrintSlip.tsx");
  assert.ok(!/\b(?:text|bg|border)-(?:slate|zinc)-/.test(printSlip), "PrintSlip.tsx must not use raw slate-* or zinc-* classes");
  assert.ok(!printSlip.includes("text-red-700") && !/\bbg-white\b/.test(printSlip), "PrintSlip.tsx must use --p-danger and --p-paper");
  assert.ok(printSlip.includes("[--p-paper:#ffffff]") && printSlip.includes("[--p-ink:#111827]"), "PrintSlip.tsx must lock light --p-* tokens on root");

  // 4.7 results-report-template.ts --p-* tokens, pt/mm units & dead weight cleanup
  const resultsTpl = readSrc("src/lib/results-report-template.ts");
  assert.ok(resultsTpl.includes("--p-paper: #ffffff;") && resultsTpl.includes("--p-rule: #1E293B;"), "results-report-template.ts must define --p-* tokens");
  assert.ok(!resultsTpl.includes("#000000") && !resultsTpl.includes("#333333"), "results-report-template.ts must not contain raw #000000 or #333333");
  const failedReportSample = generateStudentFailureReportHtml(
    [
      {
        studentId: "s1",
        name: "Test Student",
        roll: "01",
        sectionName: "A",
        totalSubjectsAssessed: 1,
        passedCount: 0,
        failedCount: 1,
        failedSubjects: [{ name: "Math", isOptional: false }],
        totalMarks: 20,
        totalFullMarks: 100,
        percentage: 20,
        status: "FAILED",
      },
    ],
    {
      totalStudents: 1,
      totalAssessed: 1,
      totalSubjects: 1,
      passedAllCount: 0,
      passedAllPercentage: 0,
      failedAnyCount: 1,
      failedAnyPercentage: 100,
      mostFailedSubject: { subjectName: "Math", failedCount: 1, totalAppeared: 1, failureRate: 100 },
      isCombinedEvaluation: false,
    },
    { className: "Class 10", sectionName: "A", examName: "Annual", academicYear: "2026", schoolInfo: null }
  );
  const styleBlock = failedReportSample.slice(failedReportSample.indexOf("<style>"), failedReportSample.indexOf("</style>"));
  const bodyBlock = failedReportSample.slice(failedReportSample.indexOf("<body>"));
  assert.ok(!/\b\d+(?:\.\d+)?px\b/.test(styleBlock), "results-report-template.ts shared CSS must use pt/mm instead of px");
  assert.ok(
    !bodyBlock.includes("font-weight: 700;") &&
      !bodyBlock.includes("font-weight: 600;") &&
      !bodyBlock.includes("font-weight: bold;"),
    "results-report-template.ts body markup must not emit dead inline font-weight overrides"
  );

  // 4.8 portal/print-templates.ts & SeatPlanTab.tsx dead td font-weight cleanup
  const portalPrint = readSrc("src/lib/portal/print-templates.ts");
  assert.ok(!/<td[^>]*font-weight:\s*(?:500|600|700|bold|normal)/.test(portalPrint), "portal/print-templates.ts must not have dead inline font-weight on <td>");
  assert.ok(!portalPrint.includes("background: #ffffff"), "portal/print-templates.ts must use var(--p-paper)");

  const seatPlan = readSrc("src/app/(dashboard)/exams/_components/SeatPlanTab.tsx");
  assert.ok(!/<td[^>]*font-weight:\s*(?:500|600|700|bold|normal)/.test(seatPlan), "SeatPlanTab.tsx must not have dead inline font-weight on <td>");
  assert.ok(!seatPlan.includes(".pd-door-card-page .pd-sig-title {\n                    font-size: 11pt;\n                    font-weight: 700;"), "SeatPlanTab.tsx must not keep dead .pd-sig-title font-weight");

  // 4.9 global-error.tsx brand palette & dark mode
  const globalError = readSrc("src/app/global-error.tsx");
  for (const token of ["#F9F9F8", "#141416", "#3B49DF", "#C83232", "#111214", "#EDEDEF", "#7C8BFF", "prefers-color-scheme: dark", "html.dark"]) {
    assert.ok(globalError.includes(token), `global-error.tsx must include brand/dark-mode token: ${token}`);
  }
  assert.ok(!globalError.includes("#f8fafc") && !globalError.includes("#0f172a") && !globalError.includes("#dc2626"), "global-error.tsx must not keep off-palette slate/red hexes");

  console.log("  ✔ [PASS] All M4 print token, dark mode contrast, watermark security & global-error assertions passed");
}

// 5. Unified Institutional Print Header Parity (Attendance Register Reference Style)
{
  const printDocsCss = readSrc("src/styles/print-docs.css");
  const resultsTpl = readSrc("src/lib/results-report-template.ts");

  assert.ok(
    PRINT_DOCS_CSS.includes(".pd-header-school-name {") &&
      PRINT_DOCS_CSS.includes("text-transform: uppercase;") &&
      printDocsCss.includes("text-transform: uppercase;") &&
      resultsTpl.includes("text-transform: uppercase;"),
    "Non-ornate print headers must render institution names in uppercase"
  );
  assert.ok(
    PRINT_ORNATE_CSS.includes(".pd-header-full--ornate .pd-header-school-name") &&
      PRINT_ORNATE_CSS.includes("text-transform: none;") &&
      printDocsCss.includes(".pd-header-full--ornate .pd-header-school-name"),
    "Ornate certificate headers must preserve natural casing without forced uppercase"
  );

  const refSchool = {
    name: "Basurhat Model Madrasah",
    address: "Happy Cottage, KG Residential Area, Basurhat, Companiganj, Noakhali",
    phone: "+880 1812-345678",
    email: "hasanms17@gmail.com",
    established_year: "2012",
  };
  const expectedContactLine = "Mobile: +880 1812-345678 · Email: hasanms17@gmail.com · Established: 2012";
  assert.ok(
    !generateTuitionReceiptHtml({
      school: { ...refSchool, phone: "0123456789" },
      receipt_number: "RCP-DUMMY",
      fee_type: "tuition",
      student: { name: "Student One", class_name: "Six", roll: "01", section: "Girls" },
      month_name: "November",
      year: 2026,
      fee_details: [{ type: "tuition", amount: 1200, description: "Tuition Fee" }],
      amount_due: 1200,
      fine: 0,
      discount: 0,
      amount_paid: 1200,
      payment_method: "cash",
      payment_date: "2026-11-10",
      collected_by: "Admin",
      status: "completed",
      is_computer_generated: true,
    }).includes("0123456789"),
    "Dummy placeholder phone 0123456789 must be sanitized out of print headers"
  );

  const unifiedDocs: Array<{ label: string; html: string; expectedTitle: string; expectedMetaLabel: string }> = [
    {
      label: "Tuition Receipt (Standard)",
      html: generateTuitionReceiptHtml({
        school: refSchool,
        receipt_number: "RCP-101",
        fee_type: "tuition",
        student: { name: "Student One", class_name: "Six", roll: "01", section: "Girls" },
        month_name: "November",
        year: 2026,
        fee_details: [{ type: "tuition", amount: 1200, description: "Tuition Fee" }],
        amount_due: 1200,
        fine: 0,
        discount: 0,
        amount_paid: 1200,
        payment_method: "cash",
        payment_date: "2026-11-10",
        collected_by: "Admin",
        status: "completed",
        is_computer_generated: true,
      }),
      expectedTitle: "MONEY RECEIPT",
      expectedMetaLabel: "<strong>RECEIPT NO:</strong>",
    },
    {
      label: "Salary Payslip",
      html: generateSalarySlipHtml({
        school: refSchool,
        slip_number: "SLP-101",
        staff: { name: "Faculty One", designation: "Lecturer", phone: "01800000000" },
        month_name: "November",
        year: 2026,
        basic_salary: 18000,
        allowances: [],
        deductions: [],
        gross_salary: 18000,
        net_salary: 18000,
        payment_method: "bank",
        payment_date: "2026-11-28",
        is_computer_generated: true,
      }),
      expectedTitle: "SALARY PAYSLIP",
      expectedMetaLabel: "<strong>SLIP NO:</strong>",
    },
    {
      label: "Daily Cash Closing",
      html: generateDailyClosingHtml({
        school: refSchool,
        date: "2026-11-28",
        tuition_collected: 5000,
        tuition_count: 4,
        salary_paid: 0,
        total_expense: 500,
        net_cash_in_hand: 4500,
      }),
      expectedTitle: "DAILY CASH CLOSING STATEMENT",
      expectedMetaLabel: "<strong>CASH IN HAND:</strong>",
    },
    {
      label: "Monthly Financial Statement",
      html: generateMonthlyReportHtml({
        school: refSchool,
        month: 11,
        year: 2026,
        net_balance: 30000,
        income_breakdown: [{ category: "tuition", amount: 50000 }],
        expense_breakdown: [{ category: "utilities", amount: 20000 }],
      }),
      expectedTitle: "MONTHLY FINANCIAL STATEMENT",
      expectedMetaLabel: "<strong>MONTH &amp; YEAR:</strong>",
    },
    {
      label: "Annual Financial Statement",
      html: generateYearlyReportHtml({
        school: refSchool,
        year: 2026,
        start_balance: 10000,
        total_income: 500000,
        total_expense: 300000,
        net_balance: 210000,
        monthly_summary: [],
        top_income_categories: [],
        top_expense_categories: [],
      }),
      expectedTitle: "ANNUAL FINANCIAL STATEMENT",
      expectedMetaLabel: "<strong>FISCAL YEAR:</strong>",
    },
    {
      label: "Overdue Tuition Register",
      html: generateOverdueReportHtml([], { className: "Six", sectionName: "Girls", academicYear: "2026" }, refSchool),
      expectedTitle: "OVERDUE TUITION REGISTER",
      expectedMetaLabel: "<strong>STUDENTS WITH DUES:</strong>",
    },
    {
      label: "Fee Structure",
      html: generateFeeStructureHtml([{ className: "Six", feeType: "tuition", amount: 1200 }], refSchool, { academicYear: "2026" }),
      expectedTitle: "FEE STRUCTURE",
      expectedMetaLabel: "<strong>ACADEMIC SESSION:</strong>",
    },
    {
      label: "Class Roster",
      html: generateStudentRosterHtml({ className: "Six", sectionName: "Girls", academicYear: "2026", students: [], school: refSchool }),
      expectedTitle: "CLASS ROSTER",
      expectedMetaLabel: "<strong>CLASS:</strong>",
    },
    {
      label: "Admit Card",
      html: generateAdmitCardHtml(
        { studentName: "Student One", roll: "01", className: "Six", sectionName: "Girls", examName: "Annual Exam", academicYear: "2026", schedule: [] },
        refSchool
      ),
      expectedTitle: "EXAMINATION ADMIT CARD",
      expectedMetaLabel: "<strong>SERIAL NO:</strong>",
    },
    {
      label: "Admission Form",
      html: generateAdmissionFormHtml({ seekingClass: "Six", studentName: "Applicant One" }, refSchool),
      expectedTitle: "APPLICATION FOR ADMISSION",
      expectedMetaLabel: "<strong>FORM NO:</strong>",
    },
    {
      label: "Academic Marksheet",
      html: generateMarksheetHtml(refSchool, {
        studentName: "Student One",
        rollNumber: "01",
        className: "Six",
        sectionName: "Girls",
        examName: "Annual Exam",
        sessionYear: "2026",
        totalObtained: 85,
        totalFullMarks: 100,
        percentage: 85,
        gpa: 5.0,
        overallGrade: "A+",
        isPassed: true,
        subjects: [{ subjectName: "English", fullMarks: 100, passMarks: 33, obtainedMarks: 85, grade: "A+", gradePoint: 5.0, isPassed: true }],
      }),
      expectedTitle: "ACADEMIC MARKSHEET",
      expectedMetaLabel: "<strong>EXAMINATION:</strong>",
    },
    {
      label: "Tabulation Sheet",
      html: generateTabulationSheetHtml(refSchool, {
        examName: "Annual Exam",
        className: "Six",
        sectionName: "Girls",
        sessionYear: "2026",
        subjects: [],
        rows: [],
      }),
      expectedTitle: "EXAMINATION TABULATION SHEET",
      expectedMetaLabel: "<strong>CANDIDATES:</strong>",
    },
    {
      label: "Official Notice",
      html: generateOfficialNoticeHtml(refSchool, {
        title: "Winter Vacation Notice",
        content: "Classes will remain closed next week.",
        category: "Academic",
      }),
      expectedTitle: "OFFICIAL NOTICE",
      expectedMetaLabel: "<strong>MEMO NO:</strong>",
    },
  ];

  for (const doc of unifiedDocs) {
    const bodyMarkup = doc.html.slice(doc.html.indexOf("<body>"));
    assert.ok(bodyMarkup.includes("Basurhat Model Madrasah"), `${doc.label} must include school name`);
    assert.ok(bodyMarkup.includes(expectedContactLine), `${doc.label} must include standardized Mobile · Email · Established line`);
    assert.ok(bodyMarkup.includes(doc.expectedTitle), `${doc.label} must include centered uppercase title '${doc.expectedTitle}'`);
    assert.ok(!bodyMarkup.includes('class="pd-doc-subtitle"'), `${doc.label} must not emit a subtitle line below the title`);
    assert.ok(bodyMarkup.includes('class="pd-meta-row"'), `${doc.label} must include .pd-meta-row below the title`);
    assert.ok(bodyMarkup.includes(doc.expectedMetaLabel), `${doc.label} must format metadata labels as uppercase <strong>LABEL:</strong>`);
  }

  // Verify ornate certificates and POS thermal receipts keep their dedicated layouts
  const certTestimonial = generateTestimonialHtml({ studentName: "Student One", roll: "01", className: "Ten", academicYear: "2026" }, refSchool);
  const certTc = generateTransferCertificateHtml({ studentName: "Student One", roll: "01", lastClass: "Ten", academicYear: "2026" }, refSchool);
  const certMerit = generateHonorCertificateHtml({ studentName: "Student One", roll: "01", className: "Ten", achievement: "First Place", academicYear: "2026" }, refSchool);
  assert.ok(certTestimonial.includes("pd-header-full--ornate") && certTc.includes("pd-header-full--ornate") && certMerit.includes("pd-header-full--ornate"), "All 3 certificates must preserve ornate luxury header");

  const posReceipt = generateTuitionReceiptHtml(
    {
      school: refSchool,
      receipt_number: "POS-01",
      fee_type: "tuition",
      student: { name: "Student One", class_name: "Six", section: "Girls", roll: "01" },
      month_name: "November",
      year: 2026,
      fee_details: [{ type: "tuition", amount: 500, description: "Tuition Fee" }],
      amount_due: 500,
      fine: 0,
      discount: 0,
      amount_paid: 500,
      payment_method: "cash",
      payment_date: "2026-11-28",
      collected_by: "Admin",
      status: "completed",
      is_computer_generated: true,
    },
    { format: "pos" }
  );
  assert.ok(posReceipt.includes("size: 80mm auto"), "80mm POS receipt must keep narrow thermal page layout");

  console.log("  ✔ [PASS] All 13 core print document generators match unified header format while preserving certificates & POS slips");
}

console.log("\n✔ ALL TYPOGRAPHY & PRINT FONT TESTS PASSED!\n");
