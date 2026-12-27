import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  calculateSubjectGrade,
  calculateBoardStandardSemesterSummary,
  type StudentSubjectCalculation,
} from "../../src/lib/academic-calculator";
import { marksBatchSchema } from "../../src/lib/schemas/api";
import type { Student, Subject } from "../../src/lib/database.types";

const rootDir = path.resolve(__dirname, "../..");
const readRel = (rel: string) => fs.readFileSync(path.join(rootDir, rel), "utf8");

console.log("\n==============================================================================");
console.log("EXAMINATIONS PHASE 1 AUDIT & DATA-INTEGRITY REGRESSION TESTS");
console.log("==============================================================================\n");

// 1. 50/75/25 grading boundary vs 33% pass mark contradiction fix
{
  const g50Exact = calculateSubjectGrade(16.5, 50, undefined, 16.5);
  assert.equal(g50Exact.isPass, true, "16.5 / 50 (33%) must pass");
  assert.equal(g50Exact.grade, "D", "16.5 / 50 (33%) must grade as D, not F");
  assert.equal(g50Exact.gradePoint, 1.0);

  const g75Exact = calculateSubjectGrade(24.75, 75, undefined, 24.75);
  assert.equal(g75Exact.isPass, true, "24.75 / 75 (33%) must pass");
  assert.equal(g75Exact.grade, "D", "24.75 / 75 (33%) must grade as D, not F");
  assert.equal(g75Exact.gradePoint, 1.0);

  const g50Fail = calculateSubjectGrade(16.4, 50, undefined, 16.5);
  assert.equal(g50Fail.isPass, false, "16.4 / 50 (< 16.5 pass mark) must fail");
  assert.equal(g50Fail.grade, "F");

  const g25Fail = calculateSubjectGrade(8, 25, undefined, 8.25);
  assert.equal(g25Fail.isPass, false, "8 / 25 (< 8.25 pass mark) must fail");
  assert.equal(g25Fail.grade, "F");

  console.log("  [PASS] 50/75/25 grading scale 33% decimal pass boundary verified");
}

// 2. Board paired subjects respect custom per-exam effectivePassMarks
{
  const student = { id: "stu-1", name: "Test Student", roll: "1" } as Student;
  const sub1 = { id: "s1", name: "Bangla 1st Paper", full_marks: 100, pass_marks: 40, is_optional: false } as Subject;
  const sub2 = { id: "s2", name: "Bangla 2nd Paper", full_marks: 100, pass_marks: 40, is_optional: false } as Subject;
  const rows: StudentSubjectCalculation[] = [
    {
      subject: sub1,
      mark: null,
      grade: "D",
      gradePoint: 1.0,
      effectiveFullMarks: 100,
      effectivePassMarks: 40,
      weightedObtained: 35,
      weightedFull: 100,
    },
    {
      subject: sub2,
      mark: null,
      grade: "D",
      gradePoint: 1.0,
      effectiveFullMarks: 100,
      effectivePassMarks: 40,
      weightedObtained: 35,
      weightedFull: 100,
    },
  ];
  // Combined = 70 / 200; default 33% would be 66 (PASS), but custom effectivePassMarks sum is 80 (FAIL)
  const summary = calculateBoardStandardSemesterSummary(student, rows, [sub1, sub2]);
  assert.equal(summary.pairedSubjects?.[0]?.passMarks, 80, "Board pair must use sum of custom paper pass marks (80)");
  assert.equal(summary.pairedSubjects?.[0]?.isPass, false, "70/200 must fail when custom pass marks sum to 80");
  assert.equal(summary.grade, "F");

  console.log("  [PASS] Board paired subjects honor custom per-exam pass marks");
}

// 3. marksBatchSchema supports delete-only payloads and published override flag
{
  const validDeleteOnly = marksBatchSchema.safeParse({
    subject_id: "11111111-1111-4111-8111-111111111111",
    exam_id: "22222222-2222-4222-8222-222222222222",
    academic_year: "2026",
    entries: [],
    deleted_student_ids: ["33333333-3333-4333-8333-333333333333"],
    allow_published_override: true,
  });
  assert.equal(validDeleteOnly.success, true, "Delete-only marksBatchSchema payload must be accepted");

  const invalidEmpty = marksBatchSchema.safeParse({
    subject_id: "11111111-1111-4111-8111-111111111111",
    exam_id: "22222222-2222-4222-8222-222222222222",
    academic_year: "2026",
    entries: [],
    deleted_student_ids: [],
  });
  assert.equal(invalidEmpty.success, false, "Empty entries AND empty deleted_student_ids must be rejected");

  console.log("  [PASS] marksBatchSchema clear-to-blank delete & published-override schema verified");
}

// 4. Static invariants for P0/P1 exam fixes
{
  const subjectCfg = readRel("src/app/(dashboard)/exams/_components/SubjectConfigTab.tsx");
  assert.ok(
    subjectCfg.includes("hasOwnClassConfig"),
    "SubjectConfigTab must scope saved-config check to selected class"
  );

  const resultsPage = readRel("src/app/(dashboard)/results/page.tsx");
  assert.ok(
    resultsPage.includes("void handleGenerateRef.current(true, false);"),
    "Results page auto-preview must NOT persist incomplete rows to DB"
  );

  const publishRoute = readRel("src/app/api/results/publish/route.ts");
  assert.ok(
    publishRoute.includes("No finalized results exist for this exam") &&
      /fetchAllPages<\{\s*student_id:\s*string;\s*message\?:\s*string\s*\|\s*null;?\s*\}>/.test(
        publishRoute
      ),
    "Publish route must verify finalized results exist and paginate sms_logs"
  );

  const seatPlanTab = readRel("src/app/(dashboard)/exams/_components/SeatPlanTab.tsx");
  assert.equal(
    seatPlanTab.includes('.from("sections")\n          .insert('),
    false,
    "SeatPlanTab must not mutate sections table during read-only mount"
  );

  const dutyNotifyRoute = readRel("src/app/api/exams/duties/notify/route.ts");
  assert.ok(
    dutyNotifyRoute.includes("exam_duty:${examId}:${examDate}:${shiftKey}"),
    "Exam duty SMS dedupeTag must include shiftKey so afternoon shifts are not skipped"
  );

  const schedulePage = readRel("src/app/(dashboard)/administration/exam-schedule/_components/ExamScheduleWorkspace.tsx");
  assert.ok(
    schedulePage.includes('fontWeight: inst.bold ? 600 : 450') &&
      schedulePage.includes('if (inst.bold) style += "font-weight:700;";'),
    "ExamScheduleWorkspace must render Bold instruction formatting on screen and print"
  );

  console.log("  [PASS] All Phase 1 Examinations static regression invariants verified");
}

console.log("\nALL EXAMINATIONS PHASE 1 AUDIT REGRESSION TESTS PASSED!\n");
