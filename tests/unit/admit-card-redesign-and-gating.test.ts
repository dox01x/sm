import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  evaluateAdmitCardEligibility,
  resolveSettledAdmitCardExams,
  type AdmitExamDescriptor,
  type AdmitFeeStructureRow,
  type AdmitOverrideRequestRow,
} from "../../src/lib/exams/admit-card-eligibility";
import {
  generateAdmitCardHtml,
  generateBulkAdmitCardsHtml,
} from "../../src/lib/print/templates/academic-docs";
import { canAccessRoute } from "../../src/lib/rbac";

console.log("\n==============================================================================");
console.log("ADMIT CARD REDESIGN, FEE GATING & SUPER ADMIN OVERRIDE TESTS");
console.log("==============================================================================\n");

const rootDir = process.cwd();
const readRel = (rel: string) => fs.readFileSync(path.join(rootDir, rel), "utf8");

// 1. Redesigned Admit Card Visual, Structural & Print Requirements
{
  const html = generateAdmitCardHtml(
    {
      serialNo: "ADM-2026-K7M4X9P2",
      examName: "Half Yearly Examination 2026",
      academicYear: "2026",
      studentName: "Amina Rahman",
      fatherName: "Md. Tariqul Islam",
      motherName: "Nasrin Akter",
      dateOfBirth: "2014-05-18",
      groupName: "Science",
      className: "Class 8",
      sectionName: "Girls",
      roll: "07",
      studentId: "BMM-2026-007",
      hallOrCenter: "Room 204",
      clearanceStatus: "Fee Cleared",
      schedule: [
        {
          date: "15 Jun 2026",
          day: "Mon",
          subject: "English 1st Paper",
          time: "10:00 – 13:00",
          room: "Room 204",
        },
        {
          date: "17 Jun 2026",
          day: "Wed",
          subject: "General Mathematics",
          time: "10:00 – 13:00",
          room: "Room 204",
        },
      ],
    },
    {
      name: "Basurhat Model Madrasah",
      address: "Happy Cottage, KG Residential Area, Basurhat, Companiganj, Noakhali",
      phone: "01800000000",
      email: "office@bmm.edu.bd",
      established_year: "2012",
      principal_name: "Maulana Abdul Karim",
    }
  );

  // Ornamental border on all 4 sides
  assert.ok(html.includes("pd-ac-corner--tl"), "Missing top-left corner ornament");
  assert.ok(html.includes("pd-ac-corner--tr"), "Missing top-right corner ornament");
  assert.ok(html.includes("pd-ac-corner--bl"), "Missing bottom-left corner ornament");
  assert.ok(html.includes("pd-ac-corner--br"), "Missing bottom-right corner ornament");
  assert.ok(html.includes("pd-ac-frame-mid") && html.includes("pd-ac-frame-inner"), "Missing multi-layer ornamental frame");

  // Colorful solid theme (no gradients) + print-color-adjust: exact
  assert.ok(html.includes("print-color-adjust: exact"), "Must enforce print-color-adjust: exact");
  assert.ok(html.includes("-webkit-print-color-adjust: exact"), "Must enforce -webkit-print-color-adjust: exact");
  assert.ok(!html.includes("linear-gradient("), "Admit card must use crisp solid colors without gradients");

  // Combined title includes Exam Name + EXAMINATION ADMIT CARD + Session Year
  assert.ok(
    html.includes("HALF YEARLY EXAMINATION ADMIT CARD 2026"),
    "Title must integrate exam name and academic year into EXAMINATION ADMIT CARD"
  );
  // Blue-marked removals must stay absent
  assert.ok(!html.includes("<strong>CLASS:</strong>"), "Meta row must not duplicate CLASS");
  assert.ok(!html.includes("pd-ac-instructions"), "Instructions box must be omitted");
  assert.ok(!html.includes("Scan to Verify"), "QR side caption text must be omitted");

  // Result Card aligned Student Info table
  assert.ok(html.includes("pd-ac-bio-table"), "Must use structured Student Info table");
  assert.ok(html.includes("Name of Student"), "Must include Name of Student row matching Result Card");
  assert.ok(html.includes("Father's Name"), "Must include Father's Name row");
  assert.ok(html.includes("Mother's Name"), "Must include Mother's Name row");
  assert.ok(html.includes(": Amina Rahman"), "Must preserve Result Card ': ' alignment prefix");

  // Photo box with signature box directly underneath
  const photoIdx = html.indexOf("pd-ac-photo-box");
  const sigIdx = html.indexOf("pd-ac-sig-box");
  assert.ok(photoIdx > 0 && sigIdx > photoIdx, "Signature box must appear directly underneath photo box");
  assert.ok(html.includes("Candidate's Signature"), "Signature box must label Candidate's Signature");

  // Exam Routine at bottom section in 2 side-by-side columns without Room column
  const bioIdx = html.indexOf("pd-ac-bio-card");
  const schedIdx = html.indexOf("pd-ac-schedule-wrap");
  assert.ok(schedIdx > bioIdx, "Exam routine must appear below student info");
  assert.ok(html.includes("pd-ac-schedule-grid") && html.includes("grid-template-columns: 1fr 1fr"), "Exam routine must split into 2 columns");
  assert.ok(html.includes("English 1st Paper") && html.includes("General Mathematics"), "Exam routine must render exam subjects");
  assert.ok(!html.includes("Exam Hall / Room"), "Student info label must be 'Exam Hall' without '/ Room'");
  assert.ok(!html.includes(">Room</th>"), "Exam routine must omit the Room column");

  // Scannable QR Code with verification serial
  assert.ok(html.includes("pd-qr-svg") && html.includes("ADM-2026-K7M4X9P2"), "Must render scannable QR SVG with serial");

  // Bulk 2-up A4 layout
  const bulkHtml = generateBulkAdmitCardsHtml(
    [
      {
        serialNo: "ADM-2026-AAA11111",
        examName: "Half Yearly Examination 2026",
        academicYear: "2026",
        studentName: "Student One",
        className: "Class 8",
        roll: "01",
        schedule: [],
      },
      {
        serialNo: "ADM-2026-BBB22222",
        examName: "Half Yearly Examination 2026",
        academicYear: "2026",
        studentName: "Student Two",
        className: "Class 8",
        roll: "02",
        schedule: [],
      },
    ],
    { name: "Basurhat Model Madrasah" }
  );
  assert.ok(bulkHtml.includes("Cut Along Line"), "Bulk 2-up A4 must include cut divider");
  assert.ok(bulkHtml.includes("pd-ac-card--compact"), "Bulk 2-up A4 must use compact card sizing");

  console.log("  [PASS] Redesigned Admit Card HTML/CSS meets all layout, ornament, color, QR, and print specs");
}

// 2. Exam Fee Gating & Super Admin Override Scoping
{
  const exam1: AdmitExamDescriptor = {
    id: "11111111-1111-4111-8111-111111111111",
    name: "First Semester Exam",
    exam_type: "semester",
    term: 1,
  };
  const exam2: AdmitExamDescriptor = {
    id: "22222222-2222-4222-8222-222222222222",
    name: "Second Semester Exam",
    exam_type: "semester",
    term: 2,
  };
  const feeStructures: AdmitFeeStructureRow[] = [
    { class_name: "Class 8", fee_type: "semester_exam", amount: 500, academic_year: "2026", is_active: true },
  ];

  // Unpaid student -> BLOCKED
  const unpaid = evaluateAdmitCardEligibility({
    studentId: "stu-a",
    className: "Class 8",
    exam: exam1,
    academicYear: "2026",
    feeStructures,
    payments: [],
    overrideRequest: null,
  });
  assert.equal(unpaid.eligible, false);
  assert.equal(unpaid.eligibilityReason, "unpaid");
  assert.equal(unpaid.remainingAmount, 500);

  // Paid for DIFFERENT exam (exam2) -> STILL BLOCKED for exam1
  const paidOtherExam = evaluateAdmitCardEligibility({
    studentId: "stu-a",
    className: "Class 8",
    exam: exam1,
    academicYear: "2026",
    feeStructures,
    payments: [
      {
        student_id: "stu-a",
        year: 2026,
        amount_due: 500,
        amount_paid: 500,
        status: "completed",
        fee_details: [{ type: "semester_exam", amount: 500, year: 2026, exam_name: "Second Semester Exam" }],
      },
    ],
  });
  assert.equal(paidOtherExam.eligible, false, "Paying a different exam's fee must NOT unlock this exam");

  // Voided payment for THIS exam -> STILL BLOCKED
  const voidedPayment = evaluateAdmitCardEligibility({
    studentId: "stu-a",
    className: "Class 8",
    exam: exam1,
    academicYear: "2026",
    feeStructures,
    payments: [
      {
        student_id: "stu-a",
        year: 2026,
        amount_due: 500,
        amount_paid: 500,
        status: "voided",
        fee_details: [{ type: "semester_exam", amount: 500, year: 2026, exam_name: "First Semester Exam" }],
      },
    ],
  });
  assert.equal(voidedPayment.eligible, false, "Voided exam fee payment must NOT unlock admit card");

  // Partial payment (300 / 500) -> STILL BLOCKED
  const partialPayment = evaluateAdmitCardEligibility({
    studentId: "stu-a",
    className: "Class 8",
    exam: exam1,
    academicYear: "2026",
    feeStructures,
    payments: [
      {
        student_id: "stu-a",
        year: 2026,
        amount_due: 500,
        amount_paid: 300,
        status: "completed",
        fee_details: [{ type: "semester_exam", amount: 500, year: 2026, exam_name: "First Semester Exam" }],
      },
    ],
  });
  assert.equal(partialPayment.eligible, false, "Partial exam fee payment must NOT unlock admit card");
  assert.equal(partialPayment.remainingAmount, 200);

  // Full payment for THIS exam -> UNLOCKED
  const paidFull = evaluateAdmitCardEligibility({
    studentId: "stu-a",
    className: "Class 8",
    exam: exam1,
    academicYear: "2026",
    feeStructures,
    payments: [
      {
        student_id: "stu-a",
        receipt_number: "RCP-2026-AB12CD34",
        year: 2026,
        amount_due: 500,
        amount_paid: 500,
        status: "completed",
        fee_details: [{ type: "semester_exam", amount: 500, year: 2026, exam_name: "First Semester Exam" }],
      },
    ],
  });
  assert.equal(paidFull.eligible, true);
  assert.equal(paidFull.eligibilityReason, "fee_paid");
  assert.equal(paidFull.receiptNumber, "RCP-2026-AB12CD34");

  // Pending override request -> STILL BLOCKED
  const pendingOverride: AdmitOverrideRequestRow = {
    id: "ov-1",
    student_id: "stu-a",
    exam_id: exam1.id,
    academic_year: "2026",
    status: "pending",
    reason: "Guardian promised payment tomorrow",
    requested_by: "cashier-1",
    requested_by_name: "Cashier",
    requested_at: "2026-06-10T10:00:00Z",
    reviewed_by: null,
    reviewed_by_name: null,
    reviewed_at: null,
    review_note: null,
  };
  const pendingRes = evaluateAdmitCardEligibility({
    studentId: "stu-a",
    className: "Class 8",
    exam: exam1,
    academicYear: "2026",
    feeStructures,
    payments: [],
    overrideRequest: pendingOverride,
  });
  assert.equal(pendingRes.eligible, false, "Pending override must NOT unlock admit card");
  assert.equal(pendingRes.overrideStatus, "pending");

  // Super Admin approved override -> UNLOCKED strictly for (stu-a, exam1)
  const approvedOverride: AdmitOverrideRequestRow = {
    ...pendingOverride,
    status: "approved",
    reviewed_by: "super-1",
    reviewed_by_name: "Principal",
    reviewed_at: "2026-06-10T11:00:00Z",
  };
  const approvedRes = evaluateAdmitCardEligibility({
    studentId: "stu-a",
    className: "Class 8",
    exam: exam1,
    academicYear: "2026",
    feeStructures,
    payments: [],
    overrideRequest: approvedOverride,
  });
  assert.equal(approvedRes.eligible, true, "Super Admin approved override must unlock (stu-a, exam1)");
  assert.equal(approvedRes.eligibilityReason, "super_admin_override");

  // Same approved override passed against exam2 -> STILL BLOCKED (strictly scoped to exam1)
  const wrongExamRes = evaluateAdmitCardEligibility({
    studentId: "stu-a",
    className: "Class 8",
    exam: exam2,
    academicYear: "2026",
    feeStructures,
    payments: [],
    overrideRequest: approvedOverride,
  });
  assert.equal(wrongExamRes.eligible, false, "Override for exam1 must NOT unlock exam2");

  // Same approved override passed against stu-b -> STILL BLOCKED (strictly scoped to stu-a)
  const wrongStudentRes = evaluateAdmitCardEligibility({
    studentId: "stu-b",
    className: "Class 8",
    exam: exam1,
    academicYear: "2026",
    feeStructures,
    payments: [],
    overrideRequest: approvedOverride,
  });
  assert.equal(wrongStudentRes.eligible, false, "Override for stu-a must NOT unlock stu-b");

  console.log("  [PASS] Exam fee gating & strict (student, exam) Super Admin override scoping verified");
}

// 3. RBAC & Backend Security Invariants
{
  assert.equal(canAccessRoute("super_admin", "/admit-cards"), true);
  assert.equal(canAccessRoute("admin", "/admit-cards"), true);
  assert.equal(canAccessRoute("exam_controller", "/admit-cards"), true);
  assert.equal(canAccessRoute("accountant", "/admit-cards"), true);
  assert.equal(canAccessRoute("class_teacher", "/admit-cards"), true);

  const reviewRouteSrc = readRel("src/app/api/exams/admit-cards/overrides/[id]/route.ts");
  assert.ok(
    reviewRouteSrc.includes('requireRole(["super_admin"])'),
    "Override approval endpoint must restrict strictly to super_admin"
  );

  const overridesRouteSrc = readRel("src/app/api/exams/admit-cards/overrides/route.ts");
  assert.ok(
    overridesRouteSrc.includes('isDirectSuperApprove && auth.role !== "super_admin"'),
    "Direct override approval must strictly reject non-super_admin callers with 403"
  );

  const workspaceSrc = readRel("src/app/(dashboard)/admit-cards/_components/admit-cards-workspace.tsx");
  assert.ok(
    !workspaceSrc.includes('canRequestOverride =\n    role === "accountant" ||\n    role === "admin" ||\n    role === "exam_controller" ||\n    role === "super_admin"'),
    "Super Admin must not see Request override option to request from themselves"
  );
  assert.ok(
    workspaceSrc.includes("Approve override"),
    "Super Admin must see direct Approve override action on unpaid students"
  );

  const migrationSrc = readRel(
    "supabase/migrations/20261227000004_admit_card_fee_gating_and_overrides.sql"
  );
  assert.ok(
    migrationSrc.includes("UNIQUE (student_id, exam_id)"),
    "Migration must scope overrides uniquely to (student_id, exam_id)"
  );
  assert.ok(
    migrationSrc.includes("guard_admit_override_integrity"),
    "Migration must enforce DB trigger preventing non-super_admin approvals"
  );

  console.log("  [PASS] RBAC, super_admin-only review API, and DB migration security invariants verified");
}

// 4. Fee Collection Post-Payment Settled Exam Resolution & Reuse Invariants
{
  const examSem1: AdmitExamDescriptor = {
    id: "11111111-1111-4111-8111-111111111111",
    name: "First Semester Exam",
    exam_type: "semester",
    term: 1,
  };
  const examMct1: AdmitExamDescriptor = {
    id: "33333333-3333-4333-8333-333333333333",
    name: "MCT 1",
    exam_type: "mct",
    term: 1,
  };
  const exams = [examSem1, examMct1];
  const feeStructures: AdmitFeeStructureRow[] = [
    { class_name: "Class 8", fee_type: "semester_exam", amount: 500, academic_year: "2026", is_active: true },
    { class_name: "Class 8", fee_type: "mct_exam", amount: 200, academic_year: "2026", is_active: true },
  ];

  // Non-exam (tuition-only) payment must NOT trigger Print Admit Card even if an exam was paid earlier
  const priorPaidExamPayment = {
    id: "pay-exam-old",
    student_id: "stu-a",
    year: 2026,
    amount_due: 500,
    amount_paid: 500,
    status: "completed",
    fee_details: [{ type: "semester_exam", amount: 500, year: 2026, exam_id: examSem1.id, exam_name: examSem1.name }],
  };
  const tuitionOnlyPayment = {
    id: "pay-tuition-1",
    student_id: "stu-a",
    year: 2026,
    amount_due: 1000,
    amount_paid: 1000,
    status: "completed",
    fee_details: [{ type: "tuition", amount: 1000, month: 6, year: 2026 }],
  };
  assert.deepEqual(
    resolveSettledAdmitCardExams({
      studentId: "stu-a",
      className: "Class 8",
      academicYear: "2026",
      payment: tuitionOnlyPayment,
      allStudentPayments: [priorPaidExamPayment, tuitionOnlyPayment],
      feeStructures,
      exams,
    }),
    [],
    "Tuition-only payment must never show Print Admit Card"
  );

  // Full exam fee payment unlocks that exact student + exam
  const fullSemPayment = {
    id: "pay-sem-full",
    student_id: "stu-a",
    year: 2026,
    amount_due: 500,
    amount_paid: 500,
    status: "completed",
    fee_details: [{ type: "semester_exam", amount: 500, year: 2026, exam_id: examSem1.id, exam_name: examSem1.name }],
  };
  assert.deepEqual(
    resolveSettledAdmitCardExams({
      studentId: "stu-a",
      className: "Class 8",
      academicYear: "2026",
      payment: fullSemPayment,
      allStudentPayments: [fullSemPayment],
      feeStructures,
      exams,
    }),
    [{ exam_id: examSem1.id, exam_name: examSem1.name, student_id: "stu-a", academic_year: "2026" }],
    "Full exam fee payment must unlock Print Admit Card strictly for that student and exam"
  );

  // Partial 50% payment WITHOUT id must NEVER be double-counted when already inside allStudentPayments
  const partialNoId = {
    student_id: "stu-a",
    year: 2026,
    amount_due: 500,
    amount_paid: 250,
    status: "completed",
    fee_details: [{ type: "semester_exam", amount: 500, year: 2026, exam_id: examSem1.id, exam_name: examSem1.name }],
  };
  assert.deepEqual(
    resolveSettledAdmitCardExams({
      studentId: "stu-a",
      className: "Class 8",
      academicYear: "2026",
      payment: partialNoId,
      allStudentPayments: [partialNoId],
      feeStructures,
      exams,
    }),
    [],
    "50% partial payment without id must NOT be double-counted as 100% settled"
  );

  // Partial exam fee payment (300 / 500) -> blocked (both with and without fee_structure)
  const partialSemPayment = {
    id: "pay-sem-partial",
    student_id: "stu-a",
    year: 2026,
    amount_due: 500,
    amount_paid: 300,
    status: "completed",
    fee_details: [{ type: "semester_exam", amount: 500, year: 2026, exam_id: examSem1.id, exam_name: examSem1.name }],
  };
  assert.deepEqual(
    resolveSettledAdmitCardExams({
      studentId: "stu-a",
      className: "Class 8",
      academicYear: "2026",
      payment: partialSemPayment,
      allStudentPayments: [partialSemPayment],
      feeStructures,
      exams,
    }),
    [],
    "Partial exam payment must NOT show Print Admit Card"
  );
  assert.deepEqual(
    resolveSettledAdmitCardExams({
      studentId: "stu-a",
      className: "Class 8",
      academicYear: "2026",
      payment: partialSemPayment,
      allStudentPayments: [partialSemPayment],
      feeStructures: [],
      exams,
    }),
    [],
    "Partial exam payment without fee_structure must still NOT show Print Admit Card"
  );

  // Second payment settling the remaining 200 balance -> unlocks that exact exam
  const balanceSemPayment = {
    id: "pay-sem-balance",
    student_id: "stu-a",
    year: 2026,
    amount_due: 200,
    amount_paid: 200,
    status: "completed",
    fee_details: [{ type: "semester_exam", amount: 200, year: 2026, exam_id: examSem1.id, exam_name: examSem1.name }],
  };
  assert.deepEqual(
    resolveSettledAdmitCardExams({
      studentId: "stu-a",
      className: "Class 8",
      academicYear: "2026",
      payment: balanceSemPayment,
      allStudentPayments: [partialSemPayment, balanceSemPayment],
      feeStructures,
      exams,
    }),
    [{ exam_id: examSem1.id, exam_name: examSem1.name, student_id: "stu-a", academic_year: "2026" }],
    "Balance payment settling prior partial exam fee must unlock Print Admit Card"
  );

  // Combined receipt (tuition + exam) paid partially -> blocked due to proration
  const partialCombined = {
    id: "pay-comb-partial",
    student_id: "stu-a",
    year: 2026,
    amount_due: 1500,
    amount_paid: 1200,
    status: "completed",
    fee_details: [
      { type: "tuition", amount: 1000, month: 6, year: 2026 },
      { type: "semester_exam", amount: 500, year: 2026, exam_id: examSem1.id, exam_name: examSem1.name },
    ],
  };
  assert.deepEqual(
    resolveSettledAdmitCardExams({
      studentId: "stu-a",
      className: "Class 8",
      academicYear: "2026",
      payment: partialCombined,
      allStudentPayments: [partialCombined],
      feeStructures,
      exams,
    }),
    [],
    "Prorated partial combined payment must NOT unlock Print Admit Card"
  );

  // Multi-exam single payment fully paid -> unlocks both exact paid exams
  const multiExamFull = {
    id: "pay-multi-exam",
    student_id: "stu-a",
    year: 2026,
    amount_due: 700,
    amount_paid: 700,
    status: "completed",
    fee_details: [
      { type: "semester_exam", amount: 500, year: 2026, exam_id: examSem1.id, exam_name: examSem1.name },
      { type: "mct_exam", amount: 200, year: 2026, exam_id: examMct1.id, exam_name: examMct1.name },
    ],
  };
  assert.deepEqual(
    resolveSettledAdmitCardExams({
      studentId: "stu-a",
      className: "Class 8",
      academicYear: "2026",
      payment: multiExamFull,
      allStudentPayments: [multiExamFull],
      feeStructures,
      exams,
    }),
    [
      { exam_id: examSem1.id, exam_name: examSem1.name, student_id: "stu-a", academic_year: "2026" },
      { exam_id: examMct1.id, exam_name: examMct1.name, student_id: "stu-a", academic_year: "2026" },
    ],
    "Multi-exam full payment must expose all settled exams for that student"
  );

  // Voided exam payment & wrong student scope -> blocked
  assert.deepEqual(
    resolveSettledAdmitCardExams({
      studentId: "stu-a",
      className: "Class 8",
      academicYear: "2026",
      payment: { ...fullSemPayment, status: "void" },
      allStudentPayments: [{ ...fullSemPayment, status: "void" }],
      feeStructures,
      exams,
    }),
    [],
    "Voided exam payment must never show Print Admit Card"
  );
  assert.deepEqual(
    resolveSettledAdmitCardExams({
      studentId: "stu-b",
      className: "Class 8",
      academicYear: "2026",
      payment: fullSemPayment,
      allStudentPayments: [fullSemPayment],
      feeStructures,
      exams,
    }),
    [],
    "Exam payment for stu-a must never unlock Print Admit Card for stu-b"
  );

  // Integration & reuse invariants
  const collectApiSrc = readRel("src/app/api/finance/tuition/collect/route.ts");
  assert.ok(
    collectApiSrc.includes("resolveSettledAdmitCardExams") &&
      collectApiSrc.includes("settled_admit_card_exams"),
    "tuition/collect API must return DB-verified settled_admit_card_exams"
  );

  const collectPageSrc = readRel("src/app/(dashboard)/finance/tuition/collect/page.tsx");
  const printReceiptIdx = collectPageSrc.indexOf("<span>Print Receipt</span>");
  const printAdmitIdx = collectPageSrc.indexOf("'Print Admit Card'", printReceiptIdx);
  assert.ok(
    printReceiptIdx > 0 && printAdmitIdx > printReceiptIdx,
    "Print Admit Card button must render directly after Print Receipt in Fee Collection receipt view"
  );
  assert.ok(
    collectPageSrc.includes("/api/exams/admit-cards/generate") &&
      collectPageSrc.includes("<PrintPreviewModal"),
    "Fee Collection UI must reuse /api/exams/admit-cards/generate and PrintPreviewModal without duplicating templates"
  );
  assert.ok(
    !collectPageSrc.includes("generateAdmitCardHtml"),
    "Fee Collection UI must not duplicate or directly invoke admit card HTML templates"
  );

  const generateRouteSrc = readRel("src/app/api/exams/admit-cards/generate/route.ts");
  assert.ok(
    generateRouteSrc.includes("academicYearOverride: isPortalCaller ? null"),
    "admit-cards/generate must support staff-only academic_year scoping while keeping portal pinned"
  );

  assert.ok(
    collectPageSrc.includes("admitGenerateSeqRef"),
    "Fee Collection UI must guard async admit card generation against cross-student race conditions"
  );

  console.log("  [PASS] Fee Collection post-payment Print Admit Card gating & reuse invariants verified");
}

console.log("\nALL ADMIT CARD REDESIGN & GATING TESTS PASSED!\n");
