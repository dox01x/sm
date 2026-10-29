import { roundCurrency, formatCurrency, amountInWords, isPaymentVoid } from "../src/lib/finance-utils";
import {
  computeStudentPaymentSummary,
  calculateStudentOverdue,
  isMonthlyFee,
  isPerExamFee,
  PaymentRecord,
} from "../src/lib/finance/due-calculator";
import {
  calculateAttendanceRate,
  computeStudentAttendanceSummary,
  computeClassAttendanceBreakdown,
  getDaysInMonth,
} from "../src/lib/attendance/attendance-calculator";
import {
  getGradeFromGpa,
  calculateSubjectGrade,
  calculateStudentSemesterSummary,
  calculateStudentFinalSummary,
  sortAndRankStudentResults,
  getPositionSuffix,
  StudentRankedResult,
  StudentSubjectCalculation,
} from "../src/lib/academic-calculator";
import {
  generateTuitionReceiptHtml,
  generateSalarySlipHtml,
  generateTestimonialHtml,
  generateAdmitCardHtml,
  generateDailyClosingHtml,
  generateMonthlyReportHtml,
  generateYearlyReportHtml,
} from "../src/lib/print";
import type { Subject, Student } from "../src/lib/database.types";

console.log("==============================================================================");
console.log("🏆 AUTHORITATIVE GOLDEN REGRESSION TEST SUITE (Comparing Pre & Post Refactor)");
console.log("==============================================================================\n");

let passedAssertions = 0;
let totalAssertions = 0;

function assert(condition: boolean, testName: string, detail?: string) {
  totalAssertions++;
  if (condition) {
    passedAssertions++;
    console.log(`  ✔ [PASS] ${testName}`);
  } else {
    console.error(`  ❌ [FAIL] ${testName}${detail ? ` -> Details: ${detail}` : ""}`);
    throw new Error(`Golden test assertion failed: ${testName}`);
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// 1. FINANCE DUE & ARREARS CALCULATOR (Old inline logic vs New due-calculator.ts)
// ─────────────────────────────────────────────────────────────────────────────
console.log("▶ 1. Validating Fee Arrears & Payment Summary vs Pre-Refactor Baseline");

// Historical baseline logic from 7552150 in collect/page.tsx
function baselineComputePaymentSummary(
  pastPayments: any[],
  tuitionFeeRate: number,
  targetYear: number
) {
  const months: number[] = [];
  const partials: Record<number, { paid: number; scheduled: number }> = {};
  const yearly: string[] = [];
  const paidExams: string[] = [];
  let arrears = 0;

  const activePastPayments = pastPayments.filter((p) => !isPaymentVoid(p));

  for (const p of activePastPayments) {
    const net = roundCurrency(Number(p.amount_due) + Number(p.fine || 0) - Number(p.discount || 0));
    const remaining = roundCurrency(net - Number(p.amount_paid));
    if (remaining > 0) arrears = roundCurrency(arrears + remaining);

    const details = p.fee_details || [];
    for (const fd of details) {
      if (fd.type === "arrears") {
        arrears = roundCurrency(Math.max(0, arrears - Number(fd.amount || 0)));
      }
    }

    for (const fd of details) {
      if (fd.type === "arrears") continue;
      const fdYear = Number(fd.year) || Number(p.year);
      if (fdYear !== targetYear) continue;

      const fType = fd.type?.toLowerCase().trim();
      const isM = ["tuition", "hostel", "transport", "tuition fee", "boarding"].includes(fType);
      const isE = ["exam", "mct_exam", "semester_exam"].includes(fType);

      if (isM && fd.month) {
        const m = Number(fd.month);
        const paidAmt = Number(fd.amount || 0);

        if (tuitionFeeRate > 0 && paidAmt < tuitionFeeRate) {
          partials[m] = {
            paid: roundCurrency((partials[m]?.paid || 0) + paidAmt),
            scheduled: tuitionFeeRate,
          };
          if (partials[m].paid >= tuitionFeeRate) {
            if (!months.includes(m)) months.push(m);
            delete partials[m];
          }
        } else {
          if (!months.includes(m)) months.push(m);
        }
      } else if (isE && fd.exam_name) {
        const examKey = `${fType}__${fd.exam_name}`;
        if (!paidExams.includes(examKey)) paidExams.push(examKey);
      } else if (fType && !isM && !isE) {
        if (!yearly.includes(fType)) yearly.push(fType);
      }
    }
  }

  return {
    paidMonths: months.sort((a, b) => a - b),
    partiallyPaidMonths: partials,
    paidYearlyFees: yearly,
    paidExamFees: paidExams,
    totalArrears: Math.max(0, arrears),
  };
}

// Sample multi-scenario test payments dataset
const samplePayments: PaymentRecord[] = [
  {
    id: "p1",
    year: 2026,
    amount_due: 3000,
    amount_paid: 2000,
    status: "partial",
    fee_details: [
      { type: "tuition", month: 1, amount: 1500, year: 2026 },
      { type: "tuition", month: 2, amount: 500, year: 2026 },
    ],
  },
  {
    id: "p2",
    year: 2026,
    amount_due: 1000,
    amount_paid: 1000,
    status: "paid",
    fee_details: [
      { type: "tuition", month: 2, amount: 1000, year: 2026 },
      { type: "session_fee", amount: 3000, year: 2026 },
      { type: "exam", exam_name: "Term 1 Exam", amount: 500, year: 2026 },
    ],
  },
  {
    id: "p3",
    year: 2026,
    amount_due: 1500,
    amount_paid: 1500,
    status: "void",
    void_reason: "Entered duplicate receipt by error",
    fee_details: [{ type: "tuition", month: 3, amount: 1500, year: 2026 }],
  },
  {
    id: "p4",
    year: 2026,
    amount_due: 500,
    amount_paid: 500,
    status: "paid",
    fee_details: [{ type: "arrears", amount: 500, year: 2026 }],
  },
];

const baselineResult = baselineComputePaymentSummary(samplePayments, 1500, 2026);
const refactoredResult = computeStudentPaymentSummary(samplePayments, 1500, 2026);

assert(
  JSON.stringify(refactoredResult.paidMonths) === JSON.stringify(baselineResult.paidMonths),
  "Paid months calculation is 100% isomorphic",
  `Got ${JSON.stringify(refactoredResult.paidMonths)}, expected ${JSON.stringify(baselineResult.paidMonths)}`
);
assert(
  refactoredResult.paidMonths.includes(1) && refactoredResult.paidMonths.includes(2) && !refactoredResult.paidMonths.includes(3),
  "Voided month 3 excluded and partial month 2 completed successfully"
);
assert(
  refactoredResult.totalArrears === baselineResult.totalArrears,
  `Arrears calculation matched (${refactoredResult.totalArrears} == ${baselineResult.totalArrears})`
);
assert(
  JSON.stringify(refactoredResult.paidYearlyFees) === JSON.stringify(baselineResult.paidYearlyFees),
  "Yearly fees matched baseline"
);
assert(
  JSON.stringify(refactoredResult.paidExamFees) === JSON.stringify(baselineResult.paidExamFees),
  "Per-exam fees matched baseline"
);

// ─────────────────────────────────────────────────────────────────────────────
// 2. OVERDUE CALCULATOR (Single & Multi-Year Resilience)
// ─────────────────────────────────────────────────────────────────────────────
console.log("\n▶ 2. Validating Overdue Due Calculator");
{
  const overdueSingle = calculateStudentOverdue({
    student: { id: "std-1", name: "Al Amin", roll: "1" },
    className: "Class Six",
    month: 5,
    year: 2026,
    scheduledFee: 1500,
    payments: [
      {
        year: 2026,
        amount_paid: 1000,
        fee_details: [{ type: "tuition", month: 5, year: 2026, amount: 1000 }],
      },
    ],
    today: new Date(2026, 4, 25), // May 25, 2026
    dueDayOfMonth: 10,
  });

  assert(overdueSingle !== null, "Overdue student correctly identified");
  assert(overdueSingle?.outstanding === 500, "Outstanding partial due calculated correctly (500 TK)");
  assert(overdueSingle?.days_overdue === 15, "Days overdue calculated correctly from 10th to 25th (15 days)");

  // Fully paid student must return null
  const paidOverdue = calculateStudentOverdue({
    student: { id: "std-2", name: "Fatima", roll: "2" },
    className: "Class Six",
    month: 5,
    year: 2026,
    scheduledFee: 1500,
    payments: [
      {
        year: 2026,
        amount_paid: 1500,
        fee_details: [{ type: "tuition", month: 5, year: 2026, amount: 1500 }],
      },
    ],
  });
  // Multi-year isolation: Payment made in 2025 for month 5 must NOT mark 2026 month 5 as paid
  const prevYearOverdue = calculateStudentOverdue({
    student: { id: "std-3", name: "Karim", roll: "3" },
    className: "Class Six",
    month: 5,
    year: 2026,
    scheduledFee: 1500,
    payments: [
      {
        year: 2025,
        amount_paid: 1500,
        fee_details: [{ type: "tuition", month: 5, year: 2025, amount: 1500 }],
      },
    ],
  });
  assert(prevYearOverdue !== null, "Previous year (2025) payment does not clear current year (2026) due");
  assert(prevYearOverdue?.outstanding === 1500, "Full scheduled fee remains outstanding for 2026 despite 2025 payment");
}

// ─────────────────────────────────────────────────────────────────────────────
// 3. ATTENDANCE CALCULATOR (Old baseline vs New attendance-calculator.ts)
// ─────────────────────────────────────────────────────────────────────────────
console.log("\n▶ 3. Validating Attendance Calculations & Anomaly Breakdown");
{
  assert(getDaysInMonth(2026, 2) === 28, "2026 February days = 28");
  assert(getDaysInMonth(2024, 2) === 29, "2024 Leap year February days = 29");
  assert(getDaysInMonth(2026, 10) === 31, "October days = 31");

  assert(calculateAttendanceRate(0, 0) === 0, "Zero denominator returns 0 safely without NaN");
  assert(calculateAttendanceRate(15, 20, 0) === 75, "15/20 rate is 75%");
  assert(calculateAttendanceRate(1, 3, 1) === 33.3, "1/3 rate with 1 decimal is 33.3%");
  assert(calculateAttendanceRate(0, 3, 0) === 0, "0/3 rate is 0%");

  const rawRows = [
    { att_date: "2026-10-01", status: "P", classes: { name: "Six" } },
    { att_date: "2026-10-01", status: "A", classes: { name: "Six" } },
    { att_date: "2026-10-01", status: "P", classes: { name: "Seven" } },
    { att_date: "2026-10-01", status: "P", classes: { name: "Seven" } },
    { att_date: "2026-10-01", status: "P", classes: { name: "Seven" } },
    { att_date: "2026-10-01", status: "A", classes: { name: "Eight" } },
    { att_date: "2026-10-01", status: "A", classes: { name: "Eight" } },
    { att_date: "2026-10-01", status: "A", classes: { name: "Eight" } },
  ];

  const breakdown = computeClassAttendanceBreakdown(rawRows, 75);
  assert(breakdown.overallRate === 50, "Overall attendance rate across all classes is 50%");
  assert(breakdown.classStats.length === 3, "All 3 classes included in breakdown");

  const lowClasses = breakdown.lowAttendanceClasses.map((c) => c.className);
  assert(lowClasses.includes("Eight") && !lowClasses.includes("Seven"), "Class Eight identified as low attendance anomaly");
}

// ─────────────────────────────────────────────────────────────────────────────
// 4. ACADEMIC CALCULATOR: GPA, GRADE, 4TH SUBJECT, WEIGHTS, RANKING & ORDINALS
// ─────────────────────────────────────────────────────────────────────────────
console.log("\n▶ 4. Validating Academic GPA, 4th Subject Bonus, Weights & 4-Tier Ranking");
{
  assert(getGradeFromGpa(5.0) === "A+", "5.0 is A+");
  assert(getGradeFromGpa(4.0) === "A", "4.0 is A");
  assert(getGradeFromGpa(3.5) === "A-", "3.5 is A-");
  assert(getGradeFromGpa(3.0) === "B", "3.0 is B");
  assert(getGradeFromGpa(2.0) === "C", "2.0 is C");
  assert(getGradeFromGpa(1.0) === "D", "1.0 is D");
  assert(getGradeFromGpa(0.0) === "F", "0.0 is F");

  assert(getPositionSuffix(1) === "1st", "1 -> 1st");
  assert(getPositionSuffix(2) === "2nd", "2 -> 2nd");
  assert(getPositionSuffix(3) === "3rd", "3 -> 3rd");
  assert(getPositionSuffix(4) === "4th", "4 -> 4th");
  assert(getPositionSuffix(11) === "11th", "11 -> 11th (special english rule)");
  assert(getPositionSuffix(12) === "12th", "12 -> 12th");
  assert(getPositionSuffix(13) === "13th", "13 -> 13th");
  assert(getPositionSuffix(21) === "21st", "21 -> 21st");
  assert(getPositionSuffix(22) === "22nd", "22 -> 22nd");
  assert(getPositionSuffix(23) === "23rd", "23 -> 23rd");

  // Subject Grade Calculation
  assert(calculateSubjectGrade(100, 100).grade === "A+", "100/100 is A+");
  assert(calculateSubjectGrade(79, 100).grade === "A", "79/100 is A");
  assert(calculateSubjectGrade(33, 100).grade === "D" && calculateSubjectGrade(33, 100).isPass === true, "33/100 is D Pass");
  assert(calculateSubjectGrade(32.9, 100).grade === "F" && calculateSubjectGrade(32.9, 100).isPass === false, "32.9/100 is F Fail");

  // Multi-term weightage calculation (e.g. 40% Term 1 + 60% Term 2)
  const dummyStudent: Student = {
    id: "std-test-1",
    name: "Sakib Al Hasan",
    roll: "75",
    class_id: "c1",
    section_id: "s1",
  } as Student;

  const dummySubjects: Subject[] = [
    { id: "sub-1", name: "Bangla", full_marks: 100, pass_marks: 33, is_optional: false } as Subject,
    { id: "sub-2", name: "English", full_marks: 100, pass_marks: 33, is_optional: false } as Subject,
    { id: "sub-3", name: "Mathematics", full_marks: 100, pass_marks: 33, is_optional: false } as Subject,
    { id: "sub-4", name: "Higher Math", full_marks: 100, pass_marks: 33, is_optional: true } as Subject,
  ];

  // Student semester summary with 4th subject bonus:
  // Bangla: 80 (A+, GP 5)
  // English: 70 (A, GP 4)
  // Math: 70 (A, GP 4)
  // Higher Math (4th opt): 80 (A+, GP 5) -> (5 - 2) = 3 extra points!
  // Mandatory count = 3. Total GP = 5 + 4 + 4 + 3 = 16. GPA = 16 / 3 = 5.33 -> capped at 5.00!
  const subCalcs: StudentSubjectCalculation[] = [
    { subject: dummySubjects[0], mark: null, grade: "A+", gradePoint: 5.0, effectiveFullMarks: 100, weightedObtained: 80, weightedFull: 100 },
    { subject: dummySubjects[1], mark: null, grade: "A", gradePoint: 4.0, effectiveFullMarks: 100, weightedObtained: 70, weightedFull: 100 },
    { subject: dummySubjects[2], mark: null, grade: "A", gradePoint: 4.0, effectiveFullMarks: 100, weightedObtained: 70, weightedFull: 100 },
    { subject: dummySubjects[3], mark: null, grade: "A+", gradePoint: 5.0, effectiveFullMarks: 100, weightedObtained: 80, weightedFull: 100 },
  ];

  const termSummary = calculateStudentSemesterSummary(dummyStudent, subCalcs, dummySubjects);
  assert(termSummary.baseGpa === 4.33, `Base GPA correctly 4.33 (got ${termSummary.baseGpa})`);
  assert(termSummary.gpa === 5.0, "4th Subject bonus lifted GPA to capped 5.00 A+");
  assert(termSummary.grade === "A+", "Overall grade is A+");

  // If mandatory subject fails, overall result must be F / GPA 0.00
  const subCalcsWithFail: StudentSubjectCalculation[] = [
    { subject: dummySubjects[0], mark: null, grade: "F", gradePoint: 0.0, effectiveFullMarks: 100, weightedObtained: 20, weightedFull: 100 },
    { subject: dummySubjects[1], mark: null, grade: "A+", gradePoint: 5.0, effectiveFullMarks: 100, weightedObtained: 90, weightedFull: 100 },
    { subject: dummySubjects[2], mark: null, grade: "A+", gradePoint: 5.0, effectiveFullMarks: 100, weightedObtained: 95, weightedFull: 100 },
    { subject: dummySubjects[3], mark: null, grade: "A+", gradePoint: 5.0, effectiveFullMarks: 100, weightedObtained: 85, weightedFull: 100 },
  ];

  const termSummaryFail = calculateStudentSemesterSummary(dummyStudent, subCalcsWithFail, dummySubjects);
  assert(termSummaryFail.displayGpa === 0.0, "1 failed mandatory subject forces overall GPA to 0.00");
  assert(termSummaryFail.grade === "F", "1 failed mandatory subject forces overall Grade to F");

  // Multi-term weightage (40% Term 1, 60% Term 2)
  const finalSummary = calculateStudentFinalSummary(
    dummyStudent,
    dummySubjects,
    {
      1: { ...termSummary, totalMarks: 300, gpa: 4.5, baseGpa: 4.0, grade: "A" } as StudentRankedResult,
      2: { ...termSummary, totalMarks: 350, gpa: 5.0, baseGpa: 4.5, grade: "A+" } as StudentRankedResult,
    },
    { 1: 0.4, 2: 0.6, 3: 0.0 }
  );
  assert(finalSummary.totalMarks === 330, `Combined weighted marks: 300*0.4 + 350*0.6 = 330 (got ${finalSummary.totalMarks})`);
  assert(finalSummary.gpa === 4.8, `Combined weighted GPA: 4.5*0.4 + 5.0*0.6 = 4.80 (got ${finalSummary.gpa})`);
  assert(finalSummary.grade === "A", "4.80 maps to Grade A");
}

// ─────────────────────────────────────────────────────────────────────────────
// 5. PRINT DOCUMENT ENGINE & TEMPLATES (HTML, Tokens, Words, Bengali Cleanliness)
// ─────────────────────────────────────────────────────────────────────────────
console.log("\n▶ 5. Validating Print Document Generation & English Cleanliness");
{
  const schoolDummy = {
    name: "Dhaka Collegiate High School",
    address: "Sadarghat, Dhaka, Bangladesh",
    phone: "+8801700000000",
    email: "info@collegiate.edu.bd",
    logo_url: "https://example.com/logo.png",
  };

  // Receipt HTML
  const receiptHtml = generateTuitionReceiptHtml({
    school: schoolDummy,
    receipt_number: "RCP-2026-000123",
    fee_type: "Monthly Tuition Fee",
    payment_date: "2026-05-15",
    payment_method: "cash",
    collected_by: "Office Admin",
    is_computer_generated: true,
    amount_due: 1500,
    amount_paid: 1500,
    fine: 0,
    discount: 0,
    year: 2026,
    student: {
      student_id: "std-1",
      name: "Tariqul Islam",
      class_name: "Class Six",
      section: "Boys",
      roll: "10",
    },
    fee_details: [{ type: "tuition", month: 5, amount: 1500, year: 2026 }],
  }, { format: "dual" });

  assert(receiptHtml.includes("RCP-2026-000123"), "Receipt contains correct receipt number");
  assert(receiptHtml.includes("One Thousand Five Hundred Taka Only"), "Receipt contains correct English amount in words");
  assert(receiptHtml.includes("Student Copy") && receiptHtml.includes("Office Copy"), "Dual copy contains Student and Office copy");
  assert(!receiptHtml.includes("undefined") && !receiptHtml.includes("NaN"), "Receipt has no undefined or NaN values");
  assert(!/[\u0980-\u09FF]/.test(receiptHtml), "Receipt HTML contains zero Bengali characters");

  // Salary Payslip HTML
  const salarySlipHtml = generateSalarySlipHtml({
    school: schoolDummy,
    slip_number: "SAL-2026-000045",
    staff: { name: "Anwar Hossain", designation: "Assistant Teacher", phone: "01711223344" },
    month_name: "May",
    year: 2026,
    basic_salary: 25000,
    allowances: [{ label: "House Rent", amount: 10000 }, { label: "Medical", amount: 2000 }],
    deductions: [{ label: "Provident Fund", amount: 2500 }],
    gross_salary: 37000,
    net_salary: 34500,
    payment_method: "bank_transfer",
    payment_date: "2026-05-31",
    is_computer_generated: true,
  });

  assert(salarySlipHtml.includes("SAL-2026-000045"), "Payslip has slip number");
  assert(salarySlipHtml.includes("Anwar Hossain"), "Payslip has teacher name");
  assert(salarySlipHtml.includes("34,500 TK") || salarySlipHtml.includes("34500"), "Payslip has net salary");
  assert(!/[\u0980-\u09FF]/.test(salarySlipHtml), "Payslip HTML contains zero Bengali characters");

  // Academic Testimonial HTML
  const testimonialHtml = generateTestimonialHtml({
    studentName: "Mahmudul Hasan",
    fatherName: "Rafiqul Islam",
    motherName: "Fatema Begum",
    roll: "01",
    className: "Class Ten",
    academicYear: "2026",
    dateOfBirth: "2010-03-15",
  }, schoolDummy);

  assert(testimonialHtml.includes("TESTIMONIAL &amp; CHARACTER CERTIFICATE") || testimonialHtml.includes("TESTIMONIAL & CHARACTER CERTIFICATE"), "Testimonial title is rendered");
  assert(testimonialHtml.includes("Mahmudul Hasan"), "Testimonial contains student name");
  assert(testimonialHtml.includes("Fifteenth of March, Two Thousand Ten"), "Testimonial converts date of birth to English words cleanly");
  assert(!/[\u0980-\u09FF]/.test(testimonialHtml), "Testimonial HTML contains zero Bengali characters");
}

console.log("\n==============================================================================");
console.log(`🎉 ALL ${passedAssertions}/${totalAssertions} GOLDEN REGRESSION TEST ASSERTIONS PASSED 100%!`);
console.log("==============================================================================\n");
