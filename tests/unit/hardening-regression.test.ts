import { formatCurrency, formatTaka, isPaymentVoid } from "../../src/lib/finance-utils";
import { escapeHtml, escapeLikePattern } from "../../src/lib/utils";
import {
  calculateStudentSemesterSummary,
  calculateSubjectGrade,
  type StudentSubjectCalculation,
} from "../../src/lib/academic-calculator";
import type { Student, Subject } from "../../src/lib/database.types";

function assert(condition: boolean, message: string) {
  if (condition) {
    console.log(`  ✔ [PASS] ${message}`);
  } else {
    console.error(`  ❌ [FAIL] ${message}`);
    throw new Error(`Assertion failed: ${message}`);
  }
}

function makeSubject(id: string, name: string, isOptional = false): Subject {
  return {
    id,
    class_id: "cls-1",
    name,
    full_marks: 100,
    pass_marks: 33,
    has_theory: true,
    has_mcq: false,
    has_practical: false,
    theory_marks: 100,
    mcq_marks: 0,
    practical_marks: 0,
    is_optional: isOptional,
    group_name: null,
    created_at: "2026-01-01T00:00:00.000Z",
  };
}

function makeStudent(): Student {
  return {
    id: "stu-1",
    student_id: "STU-2026-0001",
    class_id: "cls-1",
    section_id: "sec-1",
    roll: "1",
    name: "Tariq Rahman",
    gender: "Male",
    father_name: "Kamal Rahman",
    mother_name: "Nadia Rahman",
    date_of_birth: "2012-05-10",
    phone: "01711111111",
    address: "Dhaka",
    blood_group: "O+",
    group_name: null,
    created_at: "2026-01-01T00:00:00.000Z",
  };
}

function runHardeningRegressionTests() {
  console.log("==============================================================================");
  console.log("🔒 SECURITY, LOCALIZATION & GRADING REGRESSION TESTS");
  console.log("==============================================================================\n");

  console.log("▶ 1. isPaymentVoid() Status State Integrity");
  assert(isPaymentVoid({ status: "paid" }) === false, "Paid payment is active");
  assert(isPaymentVoid({ status: "partial" }) === false, "Partial payment is active");
  assert(
    isPaymentVoid({ status: "partially_refunded", void_reason: "legacy" }) === false,
    "Partially refunded payment remains active even when legacy void_reason is populated"
  );
  assert(
    isPaymentVoid({ status: "completed", void_reason: "Entered by error" }) === true,
    "Completed payment with populated void_reason is flagged void"
  );
  assert(isPaymentVoid({ status: "void" }) === true, "void status is flagged void");
  assert(isPaymentVoid({ status: "voided" }) === true, "voided status is flagged void");
  assert(isPaymentVoid({ status: "refunded" }) === true, "Full refunded status is flagged void");
  assert(
    isPaymentVoid({ status: "paid", note: "[VOIDED] Reversed by admin" }) === true,
    "Legacy [VOIDED] note prefix is flagged void"
  );

  console.log("\n▶ 2. Strictly English BDT Currency Formatting");
  assert(formatTaka(1250) === "BDT 1,250", "formatTaka formats 1250 as 'BDT 1,250'");
  assert(formatCurrency(2500.5) === "BDT 2,500.5", "formatCurrency includes BDT prefix");
  assert(!formatTaka(99999).includes("৳"), "formatTaka never emits Bengali Taka sign ৳");
  assert(!formatCurrency(99999).includes("৳"), "formatCurrency never emits Bengali Taka sign ৳");

  console.log("\n▶ 3. escapeHtml() XSS Neutralization");
  const xssPayload = `<script>alert("xss")</script> & 'O'Brien'`;
  const escaped = escapeHtml(xssPayload);
  assert(
    escaped === "&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt; &amp; &#039;O&#039;Brien&#039;",
    "escapeHtml neutralizes <, >, &, double quotes, and single quotes"
  );
  assert(escapeHtml(null) === "", "escapeHtml handles null cleanly");

  console.log("\n▶ 4. Fail-Fast Mandatory GPA Calculation (0.00 on any mandatory fail)");
  const mathSub = makeSubject("sub-1", "Mathematics");
  const engSub = makeSubject("sub-2", "English");
  const stu = makeStudent();

  const mathPass = calculateSubjectGrade(90, 100);
  const engFail = calculateSubjectGrade(25, 100);
  assert(engFail.grade === "F" && engFail.gradePoint === 0, "25/100 receives F (0.00)");

  const subjectCalcs: StudentSubjectCalculation[] = [
    {
      subject: mathSub,
      mark: null,
      grade: mathPass.grade,
      gradePoint: mathPass.gradePoint,
      effectiveFullMarks: 100,
      weightedObtained: 90,
      weightedFull: 100,
    },
    {
      subject: engSub,
      mark: null,
      grade: engFail.grade,
      gradePoint: engFail.gradePoint,
      effectiveFullMarks: 100,
      weightedObtained: 25,
      weightedFull: 100,
    },
  ];

  const summary = calculateStudentSemesterSummary(stu, subjectCalcs, [mathSub, engSub]);
  assert(summary.grade === "F", "Student failing one mandatory subject receives overall grade F");
  assert(summary.displayGpa === 0, "Student failing one mandatory subject receives displayGpa 0.00");

  console.log("\n▶ 5. Portal ILIKE Wildcard Escaping");
  assert(
    escapeLikePattern("100%_\\admin") === "100\\%\\_\\\\admin",
    "escapeLikePattern escapes %, _, and \\ for Postgres ILIKE safety"
  );
  assert(
    escapeLikePattern("STU-2026-0001") === "STU-2026-0001",
    "escapeLikePattern preserves benign IDs unchanged"
  );

  console.log("\n✔ All Hardening Regression tests passed successfully!\n");
}

runHardeningRegressionTests();
