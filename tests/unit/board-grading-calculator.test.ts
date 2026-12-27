/**
 * Unit Test Suite for Board Standard (SSC / Dakhil) Grading & Joint Paper Evaluation
 */
import {
  calculateBoardStandardSemesterSummary,
  calculateComponentPassThreshold,
  calculateStudentSemesterSummary,
  calculateSubjectGrade,
  DEFAULT_BOARD_SUBJECT_PAIRS,
  evaluateBoardComponentPass,
  matchesSubjectPattern,
  type StudentSubjectCalculation,
} from "../../src/lib/academic-calculator";
import { computeRowResult } from "../../src/app/(dashboard)/marks/_components/marks-sheet-utils";
import type { GradingRule, Student, Subject } from "../../src/lib/database.types";

function assert(condition: boolean, message: string) {
  if (!condition) {
    throw new Error(`[ASSERTION FAILED]: ${message}`);
  }
}

const mockStudent = (id: string, name: string, roll: string): Student => ({
  id,
  name,
  roll,
  student_id: `ID-${roll}`,
  class_id: "class-9",
  section_id: "sec-a",
  gender: "Male",
  father_name: "Father",
  mother_name: "Mother",
  date_of_birth: "2010-01-01",
  phone: "01700000000",
  address: "Dhaka",
  blood_group: "A+",
  group_name: null,
  created_at: new Date().toISOString(),
});

const mockSubject = (id: string, name: string, fullMarks = 100, isOptional = false): Subject => ({
  id,
  name,
  class_id: "class-9",
  full_marks: fullMarks,
  pass_marks: 33,
  has_theory: true,
  has_mcq: false,
  has_practical: false,
  theory_marks: fullMarks,
  mcq_marks: 0,
  practical_marks: 0,
  is_optional: isOptional,
  group_name: null,
  created_at: new Date().toISOString(),
});

const createSubjectResult = (
  subject: Subject,
  obtainedMarks: number,
  grade: string,
  gradePoint: number
): StudentSubjectCalculation => ({
  subject,
  mark: {
    id: `mark-${subject.id}`,
    student_id: "s1",
    subject_id: subject.id,
    exam_id: "e1",
    academic_year: "2026",
    theory: obtainedMarks,
    mcq: 0,
    practical: 0,
    total: obtainedMarks,
    created_at: new Date().toISOString(),
  },
  grade,
  gradePoint,
  effectiveFullMarks: subject.full_marks,
  weightedObtained: obtainedMarks,
  weightedFull: subject.full_marks,
});

async function runTests() {
  console.log("--- Starting Board Standard Evaluation Tests ---");

  // Test 1: Pattern Matching
  console.log("Test 1: Flexible subject pattern matching");
  assert(matchesSubjectPattern("Bangla 1st Paper", "Bangla 1st Paper"), "Exact match failed");
  assert(matchesSubjectPattern("bangla 1st", "Bangla 1st Paper"), "Bangla 1st partial match failed");
  assert(matchesSubjectPattern("Bangla 2nd Paper", "Bangla 2nd Paper"), "Bangla 2nd match failed");
  assert(matchesSubjectPattern("English 1st Paper", "English 1st Paper"), "English 1st match failed");
  assert(matchesSubjectPattern("Arabic 1st Paper", "Arabic 1st Paper"), "Arabic 1st match failed");
  assert(matchesSubjectPattern("Quran Majid & Tajweed", "Quran Majid & Tajweed"), "Quran match failed");
  assert(matchesSubjectPattern("Hadith Sharif", "Hadith Sharif"), "Hadith match failed");
  console.log("  Passed!");

  // Test 2: Combined Pass on 66 marks (Paper 1 = 20, Paper 2 = 46)
  console.log("Test 2: Combined Pass on 66 marks (Paper 1 < 33, Paper 2 > 33)");
  const student = mockStudent("s1", "Rahim", "01");
  const subB1 = mockSubject("sub-b1", "Bangla 1st Paper", 100);
  const subB2 = mockSubject("sub-b2", "Bangla 2nd Paper", 100);
  const subMath = mockSubject("sub-m", "General Mathematics", 100);

  const subjectsT2 = [subB1, subB2, subMath];
  const resultsT2 = [
    createSubjectResult(subB1, 20, "F", 0.0), // Below 33 in Paper 1
    createSubjectResult(subB2, 46, "C", 2.0),
    createSubjectResult(subMath, 75, "A", 4.0),
  ];

  // In Normal mode, student fails because Bangla 1st Paper is F
  const normalSummary = calculateStudentSemesterSummary(student, resultsT2, subjectsT2);
  assert(normalSummary.grade === "F", `Normal mode expected F but got ${normalSummary.grade}`);
  assert(normalSummary.displayGpa === 0.0, `Normal mode expected displayGpa 0.0 but got ${normalSummary.displayGpa}`);

  // In Board Standard mode, Bangla 1st (20) + 2nd (46) = 66 -> PASSES (D, GP 1.0)
  const boardSummary = calculateBoardStandardSemesterSummary(student, resultsT2, subjectsT2);
  assert(boardSummary.grade !== "F", `Board mode should PASS but got grade ${boardSummary.grade}`);
  assert(boardSummary.pairedSubjects?.length === 1, "Should have 1 paired subject");
  assert(boardSummary.pairedSubjects![0].totalObtained === 66, "Paired total should be 66");
  assert(boardSummary.pairedSubjects![0].isPass === true, "Paired subject should pass");
  assert(boardSummary.pairedSubjects![0].grade === "D", `Paired grade should be D but got ${boardSummary.pairedSubjects![0].grade}`);
  assert(boardSummary.pairedSubjects![0].gradePoint === 1.0, `Paired GP should be 1.0 but got ${boardSummary.pairedSubjects![0].gradePoint}`);
  // Divisor: Bangla Pair (1) + Math (1) = 2 subjects. Total GP = 1.0 + 4.0 = 5.0. GPA = 5.0 / 2 = 2.50 (Grade C)
  assert(boardSummary.gpa === 2.5, `Board GPA expected 2.5 but got ${boardSummary.gpa}`);
  assert(boardSummary.displayGpa === 2.5, `Board displayGpa expected 2.5 but got ${boardSummary.displayGpa}`);
  assert(boardSummary.grade === "C", `Board Grade expected C but got ${boardSummary.grade}`);
  console.log("  Passed!");

  // Test 3: Combined Fail below 66 marks (Paper 1 = 30, Paper 2 = 32 -> Total 62)
  console.log("Test 3: Combined Fail when total obtained < 66");
  const resultsT3 = [
    createSubjectResult(subB1, 30, "F", 0.0),
    createSubjectResult(subB2, 32, "F", 0.0),
    createSubjectResult(subMath, 80, "A+", 5.0),
  ];
  const boardSummaryT3 = calculateBoardStandardSemesterSummary(student, resultsT3, subjectsT2);
  assert(boardSummaryT3.grade === "F", `Expected F but got ${boardSummaryT3.grade}`);
  assert(boardSummaryT3.displayGpa === 0.0, `Expected displayGpa 0.0 but got ${boardSummaryT3.displayGpa}`);
  assert(boardSummaryT3.pairedSubjects![0].isPass === false, "Paired subject should be failed");
  console.log("  Passed!");

  // Test 4: High score combined (Bangla 1st = 85, Bangla 2nd = 80 -> Total 165 -> A+)
  console.log("Test 4: High score A+ (85 + 80 = 165/200 -> 82.5% -> A+, GP 5.0)");
  const resultsT4 = [
    createSubjectResult(subB1, 85, "A+", 5.0),
    createSubjectResult(subB2, 80, "A+", 5.0),
    createSubjectResult(subMath, 90, "A+", 5.0),
  ];
  const boardSummaryT4 = calculateBoardStandardSemesterSummary(student, resultsT4, subjectsT2);
  assert(boardSummaryT4.grade === "A+", `Expected A+ but got ${boardSummaryT4.grade}`);
  assert(boardSummaryT4.gpa === 5.0, `Expected GPA 5.0 but got ${boardSummaryT4.gpa}`);
  assert(boardSummaryT4.pairedSubjects![0].grade === "A+", `Paired grade should be A+`);
  assert(boardSummaryT4.pairedSubjects![0].gradePoint === 5.0, `Paired GP should be 5.0`);
  console.log("  Passed!");

  // Test 5: Quran & Hadith Pairing (Quran = 40, Hadith = 50 -> Total 90/200 -> 45% -> C, GP 2.0)
  console.log("Test 5: Quran Majid & Tajweed + Hadith Sharif pairing");
  const subQ = mockSubject("sub-q", "Quran Majid & Tajweed", 100);
  const subH = mockSubject("sub-h", "Hadith Sharif", 100);
  const subjectsT5 = [subQ, subH, subMath];
  const resultsT5 = [
    createSubjectResult(subQ, 40, "C", 2.0),
    createSubjectResult(subH, 50, "B", 3.0),
    createSubjectResult(subMath, 70, "A", 4.0),
  ];
  const boardSummaryT5 = calculateBoardStandardSemesterSummary(student, resultsT5, subjectsT5);
  assert(boardSummaryT5.pairedSubjects?.length === 1, "Should pair Quran & Hadith");
  assert(boardSummaryT5.pairedSubjects![0].name === "Quran & Hadith", "Group name should be Quran & Hadith");
  assert(boardSummaryT5.pairedSubjects![0].totalObtained === 90, "Total should be 90");
  assert(boardSummaryT5.pairedSubjects![0].grade === "C", `Expected Grade C but got ${boardSummaryT5.pairedSubjects![0].grade}`);
  assert(boardSummaryT5.pairedSubjects![0].gradePoint === 2.0, `Expected GP 2.0 but got ${boardSummaryT5.pairedSubjects![0].gradePoint}`);
  // Divisor: Quran&Hadith (1) + Math (1) = 2. GP sum = 2.0 + 4.0 = 6.0. GPA = 6.0 / 2 = 3.0 (B)
  assert(boardSummaryT5.gpa === 3.0, `Expected GPA 3.0 but got ${boardSummaryT5.gpa}`);
  console.log("  Passed!");

  // Test 6: 4th Subject Bonus Points
  console.log("Test 6: 4th optional subject extra point addition (GP > 2.0)");
  const subOpt = mockSubject("sub-opt", "Higher Mathematics", 100, true); // Optional 4th subject
  const subjectsT6 = [subB1, subB2, subMath, subOpt];
  const resultsT6 = [
    createSubjectResult(subB1, 80, "A+", 5.0),
    createSubjectResult(subB2, 80, "A+", 5.0), // Bangla Pair: GP 5.0
    createSubjectResult(subMath, 70, "A", 4.0), // Math: GP 4.0
    createSubjectResult(subOpt, 75, "A", 4.0),  // 4th Subject: GP 4.0 -> extra points = 4.0 - 2.0 = 2.0
  ];
  const boardSummaryT6 = calculateBoardStandardSemesterSummary(student, resultsT6, subjectsT6);
  // Mandatory count = 2 (Bangla Pair + Math). Mandatory GP sum = 5.0 + 4.0 = 9.0.
  // Base GPA = 9.0 / 2 = 4.50.
  // With 4th subject: (9.0 + 2.0) / 2 = 11.0 / 2 = 5.50 -> Capped at 5.00!
  assert(boardSummaryT6.baseGpa === 4.5, `Base GPA expected 4.50 but got ${boardSummaryT6.baseGpa}`);
  assert(boardSummaryT6.gpa === 5.0, `Final GPA capped expected 5.00 but got ${boardSummaryT6.gpa}`);
  assert(boardSummaryT6.grade === "A+", `Final Grade expected A+ but got ${boardSummaryT6.grade}`);
  console.log("  Passed!");

  // Test 7: Official Bangladesh Board component pass thresholds (33% rounded)
  console.log("Test 7: Official Bangladesh Board CQ / MCQ / Practical pass thresholds");
  assert(calculateComponentPassThreshold(70) === 23, "70 CQ pass should be 23");
  assert(calculateComponentPassThreshold(30) === 10, "30 MCQ pass should be 10");
  assert(calculateComponentPassThreshold(50) === 17, "50 CQ pass should be 17");
  assert(calculateComponentPassThreshold(25) === 8, "25 MCQ/Practical pass should be 8");
  assert(calculateComponentPassThreshold(140) === 46, "140 paired CQ pass should be 46");
  assert(calculateComponentPassThreshold(60) === 20, "60 paired MCQ pass should be 20");
  console.log("  Passed!");

  // Test 8: Board Standard unpaired subject — separate CQ, MCQ, and Practical pass
  console.log("Test 8: Unpaired Board subject fails when CQ, MCQ, or Practical is below 33%");
  const cqMcqComp = {
    hasTheory: true,
    hasMcq: true,
    hasPractical: false,
    theoryMarks: 70,
    mcqMarks: 30,
    practicalMarks: 0,
  };
  const scienceComp = {
    hasTheory: true,
    hasMcq: true,
    hasPractical: true,
    theoryMarks: 50,
    mcqMarks: 25,
    practicalMarks: 25,
  };
  const subPhysics = mockSubject("sub-phy", "Physics", 100);

  // Math: CQ=55, MCQ=8 (Total 63 >= 33, but MCQ 8 < 10 -> FAIL!)
  const mathFailMcqRow: StudentSubjectCalculation = {
    ...createSubjectResult(subMath, 63, "A-", 3.5),
    mark: { ...createSubjectResult(subMath, 63, "A-", 3.5).mark!, theory: 55, mcq: 8, practical: null },
    componentConfig: cqMcqComp,
  };
  const sumFailMcq = calculateBoardStandardSemesterSummary(
    student,
    [mathFailMcqRow],
    [subMath],
    DEFAULT_BOARD_SUBJECT_PAIRS,
    undefined,
    { enforceComponentPass: true }
  );
  assert(sumFailMcq.grade === "F" && sumFailMcq.displayGpa === 0, "MCQ=8/30 must fail under Board Standard");
  assert(
    sumFailMcq.subjects[0].failedComponents?.includes("MCQ") === true,
    "Should report MCQ as failed component"
  );

  // Physics: CQ=35, MCQ=15, Practical=7 (Total 57 >= 33, but Practical 7 < 8 -> FAIL!)
  const phyFailPracRow: StudentSubjectCalculation = {
    ...createSubjectResult(subPhysics, 57, "B", 3.0),
    mark: { ...createSubjectResult(subPhysics, 57, "B", 3.0).mark!, theory: 35, mcq: 15, practical: 7 },
    componentConfig: scienceComp,
  };
  const sumFailPrac = calculateBoardStandardSemesterSummary(
    student,
    [phyFailPracRow],
    [subPhysics],
    DEFAULT_BOARD_SUBJECT_PAIRS,
    undefined,
    { enforceComponentPass: true }
  );
  assert(sumFailPrac.grade === "F" && sumFailPrac.displayGpa === 0, "Practical=7/25 must fail under Board Standard");
  assert(
    sumFailPrac.subjects[0].failedComponents?.includes("Practical") === true,
    "Should report Practical as failed component"
  );

  // Physics exact boundary: CQ=17, MCQ=8, Practical=8 (Total 33 -> PASS D / 1.00)
  const phyPassRow: StudentSubjectCalculation = {
    ...createSubjectResult(subPhysics, 33, "D", 1.0),
    mark: { ...createSubjectResult(subPhysics, 33, "D", 1.0).mark!, theory: 17, mcq: 8, practical: 8 },
    componentConfig: scienceComp,
  };
  const sumPassPhy = calculateBoardStandardSemesterSummary(
    student,
    [phyPassRow],
    [subPhysics],
    DEFAULT_BOARD_SUBJECT_PAIRS,
    undefined,
    { enforceComponentPass: true }
  );
  assert(sumPassPhy.grade === "D" && sumPassPhy.displayGpa === 1.0, "17/50 + 8/25 + 8/25 must pass with D (1.00)");

  // Simple Total mode (enforceComponentPass: false) must NOT fail when MCQ is null
  const simpleModeRow: StudentSubjectCalculation = {
    ...createSubjectResult(subMath, 63, "A-", 3.5),
    mark: { ...createSubjectResult(subMath, 63, "A-", 3.5).mark!, theory: null, mcq: null, practical: null },
    componentConfig: cqMcqComp,
  };
  const sumSimple = calculateBoardStandardSemesterSummary(
    student,
    [simpleModeRow],
    [subMath],
    DEFAULT_BOARD_SUBJECT_PAIRS,
    undefined,
    { enforceComponentPass: false }
  );
  assert(sumSimple.grade === "A-" && sumSimple.displayGpa === 3.5, "Simple mode must not falsely fail null MCQ");
  console.log("  Passed!");

  // Test 9: Board Standard paired subjects — combined CQ & combined MCQ separate pass
  console.log("Test 9: Paired Board subjects pass combined CQ/MCQ and fail if combined MCQ < 20");
  // Bangla 1st (CQ 20, MCQ 15) + Bangla 2nd (CQ 30, MCQ 10) -> Combined CQ=50>=46, MCQ=25>=20, Total=75>=66 -> PASS!
  const pairPassRows: StudentSubjectCalculation[] = [
    {
      ...createSubjectResult(subB1, 35, "D", 1.0),
      mark: { ...createSubjectResult(subB1, 35, "D", 1.0).mark!, theory: 20, mcq: 15, practical: null },
      componentConfig: cqMcqComp,
    },
    {
      ...createSubjectResult(subB2, 40, "C", 2.0),
      mark: { ...createSubjectResult(subB2, 40, "C", 2.0).mark!, theory: 30, mcq: 10, practical: null },
      componentConfig: cqMcqComp,
    },
  ];
  const pairPassSum = calculateBoardStandardSemesterSummary(
    student,
    pairPassRows,
    [subB1, subB2],
    DEFAULT_BOARD_SUBJECT_PAIRS,
    undefined,
    { enforceComponentPass: true }
  );
  assert(pairPassSum.pairedSubjects![0].isPass === true, "Combined CQ 50/140 & MCQ 25/60 must pass");
  assert(pairPassSum.grade === "D", `Expected D but got ${pairPassSum.grade}`);

  // Bangla 1st (CQ 60, MCQ 8) + Bangla 2nd (CQ 60, MCQ 10) -> Total=138/200 (69%) BUT Combined MCQ=18 < 20 -> FAIL!
  const pairFailMcqRows: StudentSubjectCalculation[] = [
    {
      ...createSubjectResult(subB1, 68, "A-", 3.5),
      mark: { ...createSubjectResult(subB1, 68, "A-", 3.5).mark!, theory: 60, mcq: 8, practical: null },
      componentConfig: cqMcqComp,
    },
    {
      ...createSubjectResult(subB2, 70, "A", 4.0),
      mark: { ...createSubjectResult(subB2, 70, "A", 4.0).mark!, theory: 60, mcq: 10, practical: null },
      componentConfig: cqMcqComp,
    },
  ];
  const pairFailMcqSum = calculateBoardStandardSemesterSummary(
    student,
    pairFailMcqRows,
    [subB1, subB2],
    DEFAULT_BOARD_SUBJECT_PAIRS,
    undefined,
    { enforceComponentPass: true }
  );
  assert(pairFailMcqSum.grade === "F" && pairFailMcqSum.displayGpa === 0, "Combined MCQ 18/60 must fail pair");
  assert(
    pairFailMcqSum.pairedSubjects![0].failedComponents?.includes("MCQ") === true,
    "Paired group should record MCQ as failed component"
  );
  console.log("  Passed!");

  // Test 10: Marks below 33% must NEVER pass under standard NCTB scale + custom GradingTab category (80)
  console.log("Test 10: Below-33% fail guard & custom GradingTab category (80)");
  const below33PairedRows: StudentSubjectCalculation[] = [
    { ...createSubjectResult(subB1, 30, "F", 0.0), effectivePassMarks: 26 },
    { ...createSubjectResult(subB2, 30, "F", 0.0), effectivePassMarks: 26 },
  ];
  const below33PairedSum = calculateBoardStandardSemesterSummary(
    student,
    below33PairedRows,
    [subB1, subB2]
  );
  assert(
    below33PairedSum.pairedSubjects![0].isPass === false && below33PairedSum.grade === "F",
    "60/200 (30% < 33%) must FAIL under standard grading scale even with stale passMarks=26"
  );

  const custom80Rules: GradingRule[] = [
    { id: "r1", marks_category: 80, min_marks: 64, max_marks: 80, grade: "A+", grade_point: 5.0, created_at: "" },
    { id: "r2", marks_category: 80, min_marks: 26, max_marks: 63.99, grade: "D", grade_point: 1.0, created_at: "" },
    { id: "r3", marks_category: 80, min_marks: 0, max_marks: 25.99, grade: "F", grade_point: 0.0, created_at: "" },
  ];
  const grade80 = calculateSubjectGrade(64, 80, custom80Rules);
  assert(grade80.grade === "A+" && grade80.gradePoint === 5.0, "Custom 80-mark grading category must match raw score 64/80 as A+");
  console.log("  Passed!");

  // Test 11: Marks Entry live preview enforces Board Standard component pass
  console.log("Test 11: Marks Entry live preview flags separate CQ/MCQ/Practical failure");
  const liveRowFail = computeRowResult(
    { student_id: "s1", mct: "", marks: "", theory: "55", mcq: "8", practical: "" },
    {
      isCombinedMode: false,
      useDetailed: true,
      showTheory: true,
      showMcq: true,
      showPractical: false,
      mctMaxMarks: 0,
      mctWeightPercent: 100,
      primaryMaxMarks: 100,
      primaryWeightPercent: 100,
      maxTheory: 70,
      maxMcq: 30,
      maxPractical: 0,
      evaluatedFullMarks: 100,
      evaluatedPassMarks: 33,
      gradingRules: [],
      boardComponentPass: true,
    }
  );
  assert(liveRowFail.totalObtained === 63, "Total obtained should be 63");
  assert(liveRowFail.grade === "F" && liveRowFail.gradePoint === 0, "Live preview must show F when MCQ=8/30");
  assert(liveRowFail.failedComponents?.includes("MCQ") === true, "Live preview should tag MCQ failure");
  assert(evaluateBoardComponentPass({ components: cqMcqComp, theoryObtained: 23, mcqObtained: 10, practicalObtained: null }).passed === true, "23 CQ + 10 MCQ passes");
  console.log("  Passed!");

  // Test 12: Absent/Expelled in Paper 1 of a paired Board subject MUST fail even if Paper 2 >= 66
  console.log("Test 12: Absent/Expelled in Paper 1 of Board pair fails pair");
  const absentPairRows: StudentSubjectCalculation[] = [
    {
      ...createSubjectResult(subB1, 0, "F", 0.0),
      mark: { ...createSubjectResult(subB1, 0, "F", 0.0).mark!, theory: null, mcq: null, practical: null },
      componentConfig: cqMcqComp,
      isAbsentOrExpelled: true,
    },
    {
      ...createSubjectResult(subB2, 72, "A", 4.0),
      mark: { ...createSubjectResult(subB2, 72, "A", 4.0).mark!, theory: 50, mcq: 22, practical: null },
      componentConfig: cqMcqComp,
      isAbsentOrExpelled: false,
    },
  ];
  const absentPairSum = calculateBoardStandardSemesterSummary(
    student,
    absentPairRows,
    [subB1, subB2],
    DEFAULT_BOARD_SUBJECT_PAIRS,
    undefined,
    { enforceComponentPass: true }
  );
  assert(
    absentPairSum.pairedSubjects![0].isPass === false && absentPairSum.grade === "F",
    "Being absent/expelled in Paper 1 must FAIL the paired Board subject"
  );
  console.log("  Passed!");

  // Test 13: Exact pass mark on fractional ratio pair (41/120 = 34.1666%) must PASS (no upward rounding drift)
  console.log("Test 13: Exact fractional combined pass mark (41/120) passes without rounding drift");
  const subFrac1 = mockSubject("sub-f1", "Bangla 1st Paper", 60);
  const subFrac2 = mockSubject("sub-f2", "Bangla 2nd Paper", 60);
  const fracRows: StudentSubjectCalculation[] = [
    { ...createSubjectResult(subFrac1, 20, "D", 1.0), effectiveFullMarks: 60, weightedFull: 60, effectivePassMarks: 20.5 },
    { ...createSubjectResult(subFrac2, 21, "D", 1.0), effectiveFullMarks: 60, weightedFull: 60, effectivePassMarks: 20.5 },
  ];
  const fracSum = calculateBoardStandardSemesterSummary(
    student,
    fracRows,
    [subFrac1, subFrac2]
  );
  assert(
    fracSum.pairedSubjects![0].isPass === true && fracSum.grade === "D",
    `Exact 41/120 pass must pass as D, got ${fracSum.grade}`
  );
  console.log("  Passed!");

  // Test 14: Legacy simple-mode row (all component fields null, total=85) does not falsely fail Board component pass
  console.log("Test 14: Legacy simple-mode mark vs partial CQ-only mark under Board component pass");
  const legacySimpleCheck = evaluateBoardComponentPass({
    components: cqMcqComp,
    theoryObtained: null,
    mcqObtained: null,
    practicalObtained: null,
    totalObtained: 85,
    enforce: true,
  });
  assert(legacySimpleCheck.passed === true && legacySimpleCheck.enforced === false, "Legacy simple-mode row with total=85 must not falsely fail");
  const partialBlankMcqCheck = evaluateBoardComponentPass({
    components: cqMcqComp,
    theoryObtained: 55,
    mcqObtained: null,
    practicalObtained: null,
    totalObtained: 55,
    enforce: true,
  });
  assert(
    partialBlankMcqCheck.passed === false && partialBlankMcqCheck.failedComponents.includes("MCQ"),
    "Detailed entry with CQ=55 and blank MCQ must still fail MCQ"
  );
  console.log("  Passed!");

  console.log("All Board Standard Evaluation Unit Tests passed successfully!");
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});

