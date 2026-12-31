/**
 * Comprehensive Unit Test Suite for Academic Calculations, Grading, Ranking & Tie-Breaking
 */
import {
  getGradeFromGpa,
  calculateSubjectGrade,
  computeCombinedWeightedMarks,
  roundToTwoDecimals,
  formatTwoDecimals,
  scaleComponentsToFullMarks,
  resolveEffectiveExamComponents,
  resolveEffectiveExamSubjectMarks,
  calculateStudentSemesterSummary,
  calculateStudentFinalSummary,
  extractSemesterTerms,
  getDefaultSemesterWeightPercents,
  resolveSemesterWeightPercents,
  resolveSemesterWeights,
  formatSemesterWeightsSummary,
  sortAndRankStudentResults,
  type StudentSubjectCalculation,
  type StudentRankedResult,
} from "../../src/lib/academic-calculator";
import type { Student, Subject } from "../../src/lib/database.types";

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
  class_id: "class-1",
  section_id: "sec-1",
  gender: "male",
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
  class_id: "class-1",
  full_marks: fullMarks,
  pass_marks: Math.round(fullMarks * 0.33),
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

export function runComprehensiveTests() {
  console.log("Starting Academic Calculator Test Suite...\n");

  // 1. Test getGradeFromGpa
  console.log("1. Testing GPA to Letter Grade conversions...");
  assert(getGradeFromGpa(5.0) === "A+", "5.0 GPA must be A+");
  assert(getGradeFromGpa(4.5) === "A", "4.5 GPA must be A");
  assert(getGradeFromGpa(3.8) === "A-", "3.8 GPA must be A-");
  assert(getGradeFromGpa(3.2) === "B", "3.2 GPA must be B");
  assert(getGradeFromGpa(2.5) === "C", "2.5 GPA must be C");
  assert(getGradeFromGpa(1.0) === "D", "1.0 GPA must be D");
  assert(getGradeFromGpa(0.0) === "F", "0.0 GPA must be F");
  console.log("✓ GPA to Letter Grade tests passed.");

  // 2. Test calculateSubjectGrade
  console.log("\n2. Testing calculateSubjectGrade...");
  const res100 = calculateSubjectGrade(85, 100);
  assert(res100.gradePoint === 5.0 && res100.grade === "A+" && res100.isPass, "85/100 should be A+ / 5.0 / Passed");

  const res50 = calculateSubjectGrade(42, 50); // 84%
  assert(res50.gradePoint === 5.0 && res50.grade === "A+" && res50.isPass, "42/50 (84%) should be A+ / 5.0 / Passed");

  const resFail = calculateSubjectGrade(25, 100);
  assert(!resFail.isPass && resFail.grade === "F" && resFail.gradePoint === 0, "25/100 should be F / 0.0");

  // MCT custom full marks (10 and 20) must evaluate on percentage scale, never raw 25-mark scale
  const resMct10Pass = calculateSubjectGrade(8, 10); // 80%
  assert(resMct10Pass.isPass && resMct10Pass.grade === "A+" && resMct10Pass.gradePoint === 5.0, `8/10 MCT (80%) must be A+ / 5.0, got ${resMct10Pass.grade}`);

  const resMct20Pass = calculateSubjectGrade(14, 20); // 70%
  assert(resMct20Pass.isPass && resMct20Pass.grade === "A" && resMct20Pass.gradePoint === 4.0, `14/20 MCT (70%) must be A / 4.0, got ${resMct20Pass.grade}`);

  const resMct10Fail = calculateSubjectGrade(2, 10); // 20%
  assert(!resMct10Fail.isPass && resMct10Fail.grade === "F", `2/10 MCT (20%) must be F, got ${resMct10Fail.grade}`);

  // 75-mark subjects must evaluate raw marks against DEFAULT_GRADING_75, never percentage
  const res75AMinus = calculateSubjectGrade(45, 75); // 60% -> A- (3.50), NOT A+
  assert(res75AMinus.grade === "A-" && res75AMinus.gradePoint === 3.5, `45/75 must be A- (3.50), got ${res75AMinus.grade} (${res75AMinus.gradePoint})`);
  const res75Fail = calculateSubjectGrade(20, 75); // 26.67% -> F (0.00), NOT D
  assert(!res75Fail.isPass && res75Fail.grade === "F" && res75Fail.gradePoint === 0, `20/75 must be F (0.00), got ${res75Fail.grade} (${res75Fail.gradePoint})`);
  const res75APlus = calculateSubjectGrade(60, 75); // 80% -> A+ (5.00)
  assert(res75APlus.grade === "A+" && res75APlus.gradePoint === 5.0, `60/75 must be A+ (5.00), got ${res75APlus.grade}`);

  // Custom passMarks override
  const resCustomPass = calculateSubjectGrade(35, 100, undefined, 40);
  assert(!resCustomPass.isPass && resCustomPass.grade === "F", `35/100 with passMarks=40 must be F, got ${resCustomPass.grade}`);

  const mctEffective = resolveEffectiveExamSubjectMarks({
    subject: { full_marks: 100, pass_marks: 33 },
    exam: { exam_type: "mct" },
    examConfig: { full_marks: 20, weight_percent: 100 },
    isCombinedWithMct: false,
  });
  assert(mctEffective.fullMarks === 20 && Math.abs(mctEffective.passMarks - 6.6) < 0.05, `MCT 20 config must resolve full=20, pass=6.6, got ${JSON.stringify(mctEffective)}`);

  // 2b. Test 2-decimal nearest rounding, formatting, and per-exam marks/components overrides
  console.log("\n2b. Testing 2-decimal rounding, formatting, and per-exam marks breakdown...");
  assert(roundToTwoDecimals(16.666666) === 16.67, "16.666666 must round to 16.67");
  assert(roundToTwoDecimals(33.333333) === 33.33, "33.333333 must round to 33.33");
  assert(roundToTwoDecimals(1.005) === 1.01, "1.005 must round to 1.01 (no binary float truncation)");
  assert(roundToTwoDecimals(24.9975) === 25, "24.9975 must round to 25");
  assert(formatTwoDecimals(100) === "100.00", "100 must format as 100.00");
  assert(formatTwoDecimals(16.5) === "16.50", "16.5 must format as 16.50");
  assert(formatTwoDecimals(16.666666) === "16.67", "16.666666 must format as 16.67");
  assert(formatTwoDecimals(-0) === "0.00", "-0 must format as 0.00");

  // Explicit per-exam pass_marks on weighted scale (standalone / unpaired)
  const perExamExplicit = resolveEffectiveExamSubjectMarks({
    subject: { full_marks: 100, pass_marks: 33 },
    exam: { exam_type: "semester" },
    examConfig: { full_marks: 50, pass_marks: 16, weight_percent: 80 },
    isCombinedWithMct: false,
    applyWeight: true,
  });
  assert(
    perExamExplicit.fullMarks === 40 && perExamExplicit.passMarks === 16,
    `50 full at 80% weight with pass=16 must resolve full=40, pass=16, got ${JSON.stringify(perExamExplicit)}`
  );

  // Combined MCT + Semester weighted sum and auto 33% / manual pass marks
  const combined80Plus20 = computeCombinedWeightedMarks({
    ownFullMarks: 80,
    ownWeightPercent: 100,
    pairedFullMarks: 20,
    pairedWeightPercent: 100,
  });
  assert(
    combined80Plus20.ownWeighted === 80 &&
      combined80Plus20.pairedWeighted === 20 &&
      combined80Plus20.combinedWeighted === 100 &&
      combined80Plus20.autoPassMarks === 33,
    `80@100% + 20@100% must yield combined=100.00 and autoPass=33.00, got ${JSON.stringify(combined80Plus20)}`
  );

  const combinedWeightedCase = computeCombinedWeightedMarks({
    ownFullMarks: 100,
    ownWeightPercent: 80,
    pairedFullMarks: 25,
    pairedWeightPercent: 80,
  });
  assert(
    combinedWeightedCase.combinedWeighted === 100 && combinedWeightedCase.autoPassMarks === 33,
    `100@80% (80) + 25@80% (20) must yield combined=100.00 and autoPass=33.00, got ${JSON.stringify(combinedWeightedCase)}`
  );

  const combinedCustomPass = resolveEffectiveExamSubjectMarks({
    subject: { full_marks: 100, pass_marks: 33 },
    exam: { exam_type: "semester" },
    examConfig: { full_marks: 80, pass_marks: 40, weight_percent: 100 },
    pairedMctConfig: { full_marks: 20, weight_percent: 100 },
    isCombinedWithMct: true,
    applyWeight: true,
  });
  assert(
    combinedCustomPass.fullMarks === 100 && combinedCustomPass.passMarks === 40,
    `Combined 80+20 with custom Semester pass_marks=40 must resolve full=100, pass=40 directly, got ${JSON.stringify(combinedCustomPass)}`
  );

  // Stale uncombined Semester pass_marks (26 or 26.40 = 33% of 80) must auto-heal to 33.00 when paired with 20 MCT
  for (const stalePass of [26, 26.4]) {
    const healed = resolveEffectiveExamSubjectMarks({
      subject: { full_marks: 100, pass_marks: 33 },
      exam: { exam_type: "semester" },
      examConfig: { full_marks: 80, pass_marks: stalePass, weight_percent: 100 },
      pairedMctConfig: { full_marks: 20, weight_percent: 100 },
      isCombinedWithMct: true,
      applyWeight: true,
    });
    assert(
      healed.fullMarks === 100 && healed.passMarks === 33,
      `Combined 80+20 with stale pass_marks=${stalePass} must auto-heal to pass=33, got ${JSON.stringify(healed)}`
    );
  }

  // Scores below 33 out of 100 MUST NEVER pass even if a stale passMarks=26 is passed
  for (const failingScore of [0, 20, 26, 28, 32, 32.5, 32.99]) {
    const res = calculateSubjectGrade(failingScore, 100, undefined, 26);
    assert(
      !res.isPass && res.grade === "F" && res.gradePoint === 0,
      `${failingScore}/100 (< 33%) must ALWAYS be F (0.00), got ${JSON.stringify(res)}`
    );
  }
  const pass33 = calculateSubjectGrade(33, 100, undefined, 33);
  assert(
    pass33.isPass && pass33.grade === "D" && pass33.gradePoint === 1.0,
    `33/100 must pass as D (1.00), got ${JSON.stringify(pass33)}`
  );

  // Explicit per-exam Theory/MCQ/Practical breakdown overrides subject defaults
  const explicitComps = resolveEffectiveExamComponents({
    subject: { full_marks: 100, has_theory: true, has_mcq: false, has_practical: false, theory_marks: 100, mcq_marks: 0, practical_marks: 0 },
    examConfig: {
      full_marks: 100,
      weight_percent: 100,
      has_theory: true,
      has_mcq: true,
      has_practical: true,
      theory_marks: 50,
      mcq_marks: 25,
      practical_marks: 25,
    },
  });
  assert(
    explicitComps.hasTheory && explicitComps.hasMcq && explicitComps.hasPractical &&
      explicitComps.theoryMarks === 50 && explicitComps.mcqMarks === 25 && explicitComps.practicalMarks === 25,
    `Per-exam component breakdown must override subject defaults, got ${JSON.stringify(explicitComps)}`
  );

  // Proportional scaling preserves exact 2-decimal sum without drift
  const scaledThreeWay = scaleComponentsToFullMarks(50, {
    hasTheory: true,
    hasMcq: true,
    hasPractical: true,
    theoryMarks: 1,
    mcqMarks: 1,
    practicalMarks: 1,
  });
  const scaledSum = roundToTwoDecimals(scaledThreeWay.theoryMarks + scaledThreeWay.mcqMarks + scaledThreeWay.practicalMarks);
  assert(
    scaledSum === 50,
    `Scaled components must sum to 50.00 exactly, got ${scaledSum} (${JSON.stringify(scaledThreeWay)})`
  );
  console.log("✓ 2-decimal rounding & per-exam marks breakdown tests passed.");
  console.log("✓ calculateSubjectGrade & MCT full_marks override tests passed.");

  // 3. Test calculateStudentSemesterSummary
  console.log("\n3. Testing calculateStudentSemesterSummary...");
  const s1 = mockSubject("sub-1", "Bangla", 100, false);
  const s2 = mockSubject("sub-2", "English", 100, false);
  const s3 = mockSubject("sub-3", "Math", 100, false);
  const s4Opt = mockSubject("sub-4", "Higher Math", 100, true);

  const subjectResults1: StudentSubjectCalculation[] = [
    { subject: s1, mark: null, grade: "A+", gradePoint: 5.0, effectiveFullMarks: 100, weightedObtained: 80, weightedFull: 100 },
    { subject: s2, mark: null, grade: "A", gradePoint: 4.0, effectiveFullMarks: 100, weightedObtained: 70, weightedFull: 100 },
    { subject: s3, mark: null, grade: "A-", gradePoint: 3.5, effectiveFullMarks: 100, weightedObtained: 60, weightedFull: 100 },
  ];
  const summary1 = calculateStudentSemesterSummary(mockStudent("std-1", "Student One", "1"), subjectResults1, [s1, s2, s3]);
  assert(summary1.grade === "A" && summary1.gpa === 4.17 && summary1.displayGpa === 4.17, `GPA expected 4.17, got ${summary1.gpa}`);

  // Test with 4th Optional Subject: GP 4.0 contributes (4.0 - 2.0) = 2.0 extra points
  // Base GPA without optional: (4+4+4)/3 = 4.00. With optional: (12 + 2) / 3 = 4.67
  const subjectResultsWithOpt: StudentSubjectCalculation[] = [
    { subject: s1, mark: null, grade: "A", gradePoint: 4.0, effectiveFullMarks: 100, weightedObtained: 75, weightedFull: 100 },
    { subject: s2, mark: null, grade: "A", gradePoint: 4.0, effectiveFullMarks: 100, weightedObtained: 75, weightedFull: 100 },
    { subject: s3, mark: null, grade: "A", gradePoint: 4.0, effectiveFullMarks: 100, weightedObtained: 75, weightedFull: 100 },
    { subject: s4Opt, mark: null, grade: "A", gradePoint: 4.0, effectiveFullMarks: 100, weightedObtained: 75, weightedFull: 100 },
  ];
  const summaryOptional = calculateStudentSemesterSummary(mockStudent("std-2", "Student Two", "2"), subjectResultsWithOpt, [s1, s2, s3, s4Opt]);
  assert(summaryOptional.gpa === 4.67, `Expected GPA 4.67 with optional, got ${summaryOptional.gpa}`);

  // Test fail in one mandatory subject -> display GPA becomes 0.00 / F
  const subjectResultsWithFail: StudentSubjectCalculation[] = [
    { subject: s1, mark: null, grade: "A+", gradePoint: 5.0, effectiveFullMarks: 100, weightedObtained: 85, weightedFull: 100 },
    { subject: s2, mark: null, grade: "F", gradePoint: 0.0, effectiveFullMarks: 100, weightedObtained: 20, weightedFull: 100 },
    { subject: s3, mark: null, grade: "A+", gradePoint: 5.0, effectiveFullMarks: 100, weightedObtained: 85, weightedFull: 100 },
  ];
  const summaryFail = calculateStudentSemesterSummary(mockStudent("std-3", "Student Three", "3"), subjectResultsWithFail, [s1, s2, s3]);
  assert(summaryFail.displayGpa === 0.0 && summaryFail.grade === "F" && (summaryFail.failedSubjectCount || 0) > 0, "Failing mandatory subject must result in displayGpa 0.00 and F");
  console.log("✓ calculateStudentSemesterSummary tests passed.");

  // 4. Test calculateStudentFinalSummary (Multi-term weighted)
  console.log("\n4. Testing calculateStudentFinalSummary...");
  const finalSummary = calculateStudentFinalSummary(
    mockStudent("std-1", "Student One", "1"),
    [s1, s2, s3],
    {
      1: { ...summary1, gpa: 4.0, displayGpa: 4.0, grade: "A", totalMarks: 400 },
      2: { ...summary1, gpa: 5.0, displayGpa: 5.0, grade: "A+", totalMarks: 450 },
    },
    { 1: 0.5, 2: 0.5 }
  );
  assert(finalSummary.displayGpa === 4.5, `Expected weighted displayGpa 4.50, got ${finalSummary.displayGpa}`);

  // Earned Term GPA contributes at its weight even when a semester had a failed subject:
  // 3.50 (25%) + 3.19 (25%) + 4.00 (50%) = 0.875 + 0.7975 + 2.00 = 3.6725 -> 3.67 (Grade A-)
  const finalWithFailedSemGpa = calculateStudentFinalSummary(
    mockStudent("std-earned-fail", "Student Failed One Subject", "39"),
    [s1, s2, s3],
    {
      1: { ...summaryFail, gpa: 3.5, baseGpa: 3.5, displayGpa: 0.0, grade: "F", totalMarks: 722.4, totalFullMarks: 1400 },
      2: { ...summary1, gpa: 3.19, baseGpa: 3.19, displayGpa: 3.19, grade: "B", totalMarks: 825.8, totalFullMarks: 1400 },
      3: { ...summary1, gpa: 4.0, baseGpa: 4.0, displayGpa: 4.0, grade: "A", totalMarks: 989.2, totalFullMarks: 1400 },
    },
    { 1: 0.25, 2: 0.25, 3: 0.5 }
  );
  assert(
    finalWithFailedSemGpa.displayGpa === 3.67 &&
      finalWithFailedSemGpa.grade === "A-" &&
      finalWithFailedSemGpa.semesterBreakdown?.[0]?.gpa === 3.5 &&
      finalWithFailedSemGpa.totalMarks === 881.65,
    `Expected weighted Final GPA 3.67 / Grade A- / 881.65 marks, got GPA=${finalWithFailedSemGpa.displayGpa} grade=${finalWithFailedSemGpa.grade} marks=${finalWithFailedSemGpa.totalMarks}`
  );

  // 3.33 (25%) + 0.00 (25%) + 5.00 (50%) = 3.3325 -> 3.33 (Grade B)
  const finalPartialTerms = calculateStudentFinalSummary(
    mockStudent("std-partial", "Mujahidul Islam", "40"),
    [s1, s2, s3],
    {
      1: { ...summaryFail, gpa: 3.33, baseGpa: 3.33, displayGpa: 0.0, grade: "F", totalMarks: 0, totalFullMarks: 600 },
      2: { ...summaryFail, gpa: 0.0, baseGpa: 0.0, displayGpa: 0.0, grade: "F", totalMarks: 0, totalFullMarks: 600 },
      3: { ...summary1, gpa: 5.0, baseGpa: 5.0, displayGpa: 5.0, grade: "A+", totalMarks: 590.4, totalFullMarks: 600 },
    },
    { 1: 0.25, 2: 0.25, 3: 0.5 }
  );
  assert(
    finalPartialTerms.displayGpa === 3.33 &&
      finalPartialTerms.grade === "B" &&
      finalPartialTerms.totalMarks === 295.2,
    `Expected weighted Final GPA 3.33 / Grade B / 295.20 marks, got GPA=${finalPartialTerms.displayGpa} grade=${finalPartialTerms.grade} marks=${finalPartialTerms.totalMarks}`
  );

  // Failed previous term with earned GPA 0.80 (Grade F) MUST still contribute 25% (0.20) to Final GPA:
  // 0.80 (25% = 0.20) + 0.80 (25% = 0.20) + 4.00 (50% = 2.00) = 2.40 -> Grade C
  const finalWithFailedEarnedGpa = calculateStudentFinalSummary(
    mockStudent("std-failed-earned", "Student Failed Earned", "42"),
    [s1, s2, s3],
    {
      1: { ...summaryFail, gpa: 0.8, baseGpa: 0.8, displayGpa: 0.0, grade: "F", totalMarks: 180, totalFullMarks: 600 },
      2: { ...summaryFail, gpa: 0.8, baseGpa: 0.8, displayGpa: 0.0, grade: "F", totalMarks: 180, totalFullMarks: 600 },
      3: { ...summary1, gpa: 4.0, baseGpa: 4.0, displayGpa: 4.0, grade: "A", totalMarks: 420, totalFullMarks: 600 },
    },
    { 1: 0.25, 2: 0.25, 3: 0.5 }
  );
  assert(
    finalWithFailedEarnedGpa.gpa === 2.4 &&
      finalWithFailedEarnedGpa.displayGpa === 2.4 &&
      finalWithFailedEarnedGpa.grade === "C",
    `Expected failed terms' 0.80 earned GPAs to add 0.20 + 0.20 + 2.00 = 2.40 / C, got GPA=${finalWithFailedEarnedGpa.gpa} displayGpa=${finalWithFailedEarnedGpa.displayGpa} grade=${finalWithFailedEarnedGpa.grade}`
  );
  assert(
    finalWithFailedEarnedGpa.semesterBreakdown?.[0]?.gpa === 0.8 &&
      finalWithFailedEarnedGpa.semesterBreakdown?.[0]?.grade === "F" &&
      finalWithFailedEarnedGpa.semesterBreakdown?.[0]?.displayGpa === 0.0,
    "Breakdown must retain earned gpa (0.80), grade (F), and displayGpa (0.00) for failed terms"
  );

  // Failed term with higher earned GPA (e.g. failed 1 of 3 subjects -> 3.33 earned GPA):
  // 3.33 (25% = 0.8325) + 0.00 (25%) + 5.00 (50% = 2.50) = 3.3325 -> 3.33 / Grade B
  const finalWithHighFailedTerm = calculateStudentFinalSummary(
    mockStudent("std-high-fail", "Student High Fail", "43"),
    [s1, s2, s3],
    {
      1: { ...summaryFail, gpa: 3.33, baseGpa: 3.33, displayGpa: 0.0, grade: "F", totalMarks: 190, totalFullMarks: 300 },
      2: { ...summaryFail, gpa: 0.0, baseGpa: 0.0, displayGpa: 0.0, grade: "F", totalMarks: 0, totalFullMarks: 300 },
      3: { ...summary1, gpa: 5.0, baseGpa: 5.0, displayGpa: 5.0, grade: "A+", totalMarks: 280, totalFullMarks: 300 },
    },
    { 1: 0.25, 2: 0.25, 3: 0.5 }
  );
  assert(
    finalWithHighFailedTerm.gpa === 3.33 &&
      finalWithHighFailedTerm.displayGpa === 3.33 &&
      finalWithHighFailedTerm.grade === "B",
    `Expected 3.33*0.25 + 0 + 5.00*0.50 = 3.33 / B, got GPA=${finalWithHighFailedTerm.displayGpa} grade=${finalWithHighFailedTerm.grade}`
  );

  // All 3 terms failed with 0.80 -> weighted GPA = 0.80 (< 1.00) -> Grade F / displayGpa 0.00, raw gpa 0.80 preserved
  const finalAllThreeFailedLow = calculateStudentFinalSummary(
    mockStudent("std-all-fail-low", "Student All Fail Low", "44"),
    [s1, s2, s3],
    {
      1: { ...summaryFail, gpa: 0.8, baseGpa: 0.8, displayGpa: 0.0, grade: "F", totalMarks: 150, totalFullMarks: 600 },
      2: { ...summaryFail, gpa: 0.8, baseGpa: 0.8, displayGpa: 0.0, grade: "F", totalMarks: 150, totalFullMarks: 600 },
      3: { ...summaryFail, gpa: 0.8, baseGpa: 0.8, displayGpa: 0.0, grade: "F", totalMarks: 150, totalFullMarks: 600 },
    },
    { 1: 0.25, 2: 0.25, 3: 0.5 }
  );
  assert(
    finalAllThreeFailedLow.gpa === 0.8 &&
      finalAllThreeFailedLow.displayGpa === 0.0 &&
      finalAllThreeFailedLow.grade === "F",
    `Expected all-0.80 failed terms to yield raw gpa=0.80, displayGpa=0.00, grade=F, got gpa=${finalAllThreeFailedLow.gpa} displayGpa=${finalAllThreeFailedLow.displayGpa} grade=${finalAllThreeFailedLow.grade}`
  );

  // Weighted GPA < 1.00 (e.g. 3.00 * 25% = 0.75) -> Grade F / displayGpa 0.00
  const finalBelowPass = calculateStudentFinalSummary(
    mockStudent("std-low", "Student Low", "41"),
    [s1, s2, s3],
    {
      1: { ...summary1, gpa: 3.0, baseGpa: 3.0, displayGpa: 3.0, grade: "B", totalMarks: 300, totalFullMarks: 600 },
      2: { ...summaryFail, gpa: 0.0, baseGpa: 0.0, displayGpa: 0.0, grade: "F", totalMarks: 0, totalFullMarks: 600 },
      3: { ...summaryFail, gpa: 0.0, baseGpa: 0.0, displayGpa: 0.0, grade: "F", totalMarks: 0, totalFullMarks: 600 },
    },
    { 1: 0.25, 2: 0.25, 3: 0.5 }
  );
  assert(
    finalBelowPass.grade === "F" && finalBelowPass.displayGpa === 0.0,
    `Expected weighted GPA 0.75 (< 1.00) to be F / 0.00, got ${finalBelowPass.grade} / ${finalBelowPass.displayGpa}`
  );

  // Configurable semester weights resolution & validation
  const defaultPcts = resolveSemesterWeightPercents(null);
  assert(
    defaultPcts[1] === 25 && defaultPcts[2] === 25 && defaultPcts[3] === 50,
    `Expected default percents 25/25/50 for null, got ${JSON.stringify(defaultPcts)}`
  );
  const invalidSumPcts = resolveSemesterWeightPercents({ 1: 40, 2: 40, 3: 40 });
  assert(
    invalidSumPcts[1] === 25 && invalidSumPcts[2] === 25 && invalidSumPcts[3] === 50,
    `Expected fallback 25/25/50 for sum=120, got ${JSON.stringify(invalidSumPcts)}`
  );
  const negativePcts = resolveSemesterWeightPercents({ 1: -10, 2: 60, 3: 50 });
  assert(
    negativePcts[1] === 25 && negativePcts[2] === 25 && negativePcts[3] === 50,
    `Expected fallback 25/25/50 for negative weight, got ${JSON.stringify(negativePcts)}`
  );
  const customWeights = resolveSemesterWeights({ "1": 20, "2": 30, "3": 50 });
  assert(
    customWeights[1] === 0.2 && customWeights[2] === 0.3 && customWeights[3] === 0.5,
    `Expected decimal weights 0.2/0.3/0.5, got ${JSON.stringify(customWeights)}`
  );
  assert(
    formatSemesterWeightsSummary({ 1: 50, 2: 50, 3: 0 }) === "1st Semester (50%) + 2nd Semester (50%)",
    `Expected 0% term omitted from summary, got ${formatSemesterWeightsSummary({ 1: 50, 2: 50, 3: 0 })}`
  );

  // Custom 20/30/50 calculation: 4.0*0.2 + 3.0*0.3 + 5.0*0.5 = 0.8 + 0.9 + 2.5 = 4.20 (A)
  const finalCustom = calculateStudentFinalSummary(
    mockStudent("std-custom", "Custom Weights Student", "45"),
    [s1, s2, s3],
    {
      1: { ...summary1, gpa: 4.0, baseGpa: 4.0, displayGpa: 4.0, grade: "A", totalMarks: 240, totalFullMarks: 300 },
      2: { ...summary1, gpa: 3.0, baseGpa: 3.0, displayGpa: 3.0, grade: "B", totalMarks: 180, totalFullMarks: 300 },
      3: { ...summary1, gpa: 5.0, baseGpa: 5.0, displayGpa: 5.0, grade: "A+", totalMarks: 300, totalFullMarks: 300 },
    },
    customWeights
  );
  assert(
    finalCustom.displayGpa === 4.2 &&
      finalCustom.grade === "A" &&
      finalCustom.totalMarks === 252 &&
      finalCustom.semesterBreakdown?.map((b) => b.weight).join(",") === "20,30,50",
    `Expected custom 20/30/50 GPA=4.20 marks=252 breakdown=20,30,50, got GPA=${finalCustom.displayGpa} marks=${finalCustom.totalMarks} breakdown=${finalCustom.semesterBreakdown?.map((b) => b.weight).join(",")}`
  );

  // Zero-weight term (2-semester 50/50/0) excludes Term 3 even if marks exist
  const twoSemWeights = resolveSemesterWeights({ 1: 50, 2: 50, 3: 0 });
  const finalTwoSem = calculateStudentFinalSummary(
    mockStudent("std-two-sem", "Two Semester Student", "46"),
    [s1, s2, s3],
    {
      1: { ...summary1, gpa: 4.0, baseGpa: 4.0, displayGpa: 4.0, grade: "A", totalMarks: 200, totalFullMarks: 300 },
      2: { ...summary1, gpa: 5.0, baseGpa: 5.0, displayGpa: 5.0, grade: "A+", totalMarks: 260, totalFullMarks: 300 },
      3: { ...summaryFail, gpa: 0.0, baseGpa: 0.0, displayGpa: 0.0, grade: "F", totalMarks: 0, totalFullMarks: 300 },
    },
    twoSemWeights
  );
  assert(
    finalTwoSem.displayGpa === 4.5 &&
      finalTwoSem.totalMarks === 230 &&
      finalTwoSem.semesterBreakdown?.length === 2 &&
      finalTwoSem.semesterBreakdown?.every((b) => b.term !== 3),
    `Expected 50/50/0 to ignore Term 3 and give GPA=4.50 marks=230 with 2 breakdown rows, got GPA=${finalTwoSem.displayGpa} marks=${finalTwoSem.totalMarks} rows=${finalTwoSem.semesterBreakdown?.length}`
  );

  // All held terms have 0% weight (only Term 1 exists when weights are 0/0/100) -> no NaN
  const finalOnlyWeights = resolveSemesterWeights({ 1: 0, 2: 0, 3: 100 });
  const finalAllHeldZero = calculateStudentFinalSummary(
    mockStudent("std-zero-held", "Zero Held Student", "47"),
    [s1, s2, s3],
    {
      1: { ...summary1, gpa: 5.0, baseGpa: 5.0, displayGpa: 5.0, grade: "A+", totalMarks: 290, totalFullMarks: 300 },
    },
    finalOnlyWeights
  );
  assert(
    !Number.isNaN(finalAllHeldZero.gpa) &&
      !Number.isNaN(finalAllHeldZero.totalMarks) &&
      finalAllHeldZero.displayGpa === 0 &&
      finalAllHeldZero.totalMarks === 0 &&
      (finalAllHeldZero.semesterBreakdown?.length ?? 0) === 0,
    `Expected 0/0/100 with only Term 1 held to return 0 marks/GPA cleanly without NaN, got ${JSON.stringify({ gpa: finalAllHeldZero.gpa, marks: finalAllHeldZero.totalMarks })}`
  );

  // Dynamic semester term extraction and N-term weight resolution (2-semester & 4-semester)
  const twoSemTerms = extractSemesterTerms([
    { name: "Half-Yearly MCT", exam_type: "mct", term: 1 },
    { name: "Annual Exam", exam_type: "semester", term: 2 },
    { name: "Half-Yearly Exam", exam_type: "semester", term: 1 },
    { name: "Model Test", exam_type: "standalone", term: null },
  ]);
  assert(
    twoSemTerms.length === 2 &&
      twoSemTerms[0].term === 1 &&
      twoSemTerms[0].name === "Half-Yearly Exam" &&
      twoSemTerms[1].term === 2 &&
      twoSemTerms[1].name === "Annual Exam",
    `Expected 2 sorted semester terms, got ${JSON.stringify(twoSemTerms)}`
  );

  // Legacy 25/25/50 DB default proportionally normalizes to 50/50 when only 2 semesters exist
  const twoSemFromLegacyDefault = resolveSemesterWeightPercents({ 1: 25, 2: 25, 3: 50 }, twoSemTerms);
  assert(
    twoSemFromLegacyDefault[1] === 50 && twoSemFromLegacyDefault[2] === 50 && twoSemFromLegacyDefault[3] === undefined,
    `Expected legacy 25/25/50 to normalize to 50/50 for 2 semesters, got ${JSON.stringify(twoSemFromLegacyDefault)}`
  );

  // Legacy 20/30/50 proportionally normalizes to 40/60 when Term 3 is removed
  const twoSemFromCustomThree = resolveSemesterWeightPercents({ 1: 20, 2: 30, 3: 50 }, twoSemTerms);
  assert(
    twoSemFromCustomThree[1] === 40 && twoSemFromCustomThree[2] === 60,
    `Expected 20/30/50 to normalize to 40/60 for 2 semesters, got ${JSON.stringify(twoSemFromCustomThree)}`
  );

  // Custom 2-semester weights (40/60) render with actual exam names
  const twoSemSummary = formatSemesterWeightsSummary({ 1: 40, 2: 60 }, twoSemTerms);
  assert(
    twoSemSummary === "Half-Yearly Exam (40%) + Annual Exam (60%)",
    `Expected 'Half-Yearly Exam (40%) + Annual Exam (60%)', got '${twoSemSummary}'`
  );

  // Adding a 3rd semester when DB only had 2-term weights (40/60) falls back to 25/25/50 so Term 3 isn't silently 0%
  const threeAfterTwo = resolveSemesterWeightPercents({ 1: 40, 2: 60 }, [1, 2, 3]);
  assert(
    threeAfterTwo[1] === 25 && threeAfterTwo[2] === 25 && threeAfterTwo[3] === 50,
    `Expected fallback 25/25/50 when a 3rd term is added, got ${JSON.stringify(threeAfterTwo)}`
  );

  // 1-term and 4-term defaults & 4-term calculation
  const oneTermDef = getDefaultSemesterWeightPercents([1]);
  const fourTermDef = getDefaultSemesterWeightPercents([1, 2, 3, 4]);
  assert(oneTermDef[1] === 100, `Expected 1-term default 100, got ${JSON.stringify(oneTermDef)}`);
  assert(
    fourTermDef[1] === 25 && fourTermDef[2] === 25 && fourTermDef[3] === 25 && fourTermDef[4] === 25,
    `Expected 4-term default 25 each, got ${JSON.stringify(fourTermDef)}`
  );
  const fourTermFinal = calculateStudentFinalSummary(
    mockStudent("std-four", "Four Term Student", "48"),
    [s1, s2, s3],
    {
      1: { ...summary1, gpa: 4.0, baseGpa: 4.0, displayGpa: 4.0, grade: "A", totalMarks: 200, totalFullMarks: 300 },
      2: { ...summary1, gpa: 4.0, baseGpa: 4.0, displayGpa: 4.0, grade: "A", totalMarks: 220, totalFullMarks: 300 },
      3: { ...summary1, gpa: 5.0, baseGpa: 5.0, displayGpa: 5.0, grade: "A+", totalMarks: 260, totalFullMarks: 300 },
      4: { ...summary1, gpa: 5.0, baseGpa: 5.0, displayGpa: 5.0, grade: "A+", totalMarks: 280, totalFullMarks: 300 },
    },
    resolveSemesterWeights(null, [1, 2, 3, 4])
  );
  assert(
    fourTermFinal.displayGpa === 4.5 &&
      fourTermFinal.totalMarks === 240 &&
      fourTermFinal.semesterBreakdown?.length === 4,
    `Expected 4-term final GPA=4.50 marks=240 rows=4, got GPA=${fourTermFinal.displayGpa} marks=${fourTermFinal.totalMarks} rows=${fourTermFinal.semesterBreakdown?.length}`
  );
  console.log("✓ calculateStudentFinalSummary tests passed.");

  // 5. Test sortAndRankStudentResults (4-Tier Tie-Breaking)
  console.log("\n5. Testing sortAndRankStudentResults 4-tier ranking...");
  const unranked: StudentRankedResult[] = [
    { ...summary1, student: mockStudent("s1", "Student 1", "03"), gpa: 4.5, displayGpa: 4.5, totalMarks: 450, grade: "A", failedSubjectCount: 0 },
    { ...summary1, student: mockStudent("s2", "Student 2", "01"), gpa: 4.5, displayGpa: 4.5, totalMarks: 450, grade: "A", failedSubjectCount: 0 }, // equal GPA & marks, lower roll (01 vs 03) -> rank 3 vs 4
    { ...summary1, student: mockStudent("s3", "Student 3", "02"), gpa: 4.5, displayGpa: 4.5, totalMarks: 460, grade: "A", failedSubjectCount: 0 }, // equal GPA, higher marks (460) -> rank 2
    { ...summary1, student: mockStudent("s4", "Student 4", "04"), gpa: 0.0, displayGpa: 0.0, totalMarks: 200, grade: "F", failedSubjectCount: 1 }, // failed -> ranked bottom
    { ...summary1, student: mockStudent("s5", "Student 5", "05"), gpa: 5.0, displayGpa: 5.0, totalMarks: 490, grade: "A+", failedSubjectCount: 0 }, // highest GPA -> rank 1
  ];

  const ranked = sortAndRankStudentResults(unranked);
  console.log("Ranked output:", ranked.map(r => ({ id: r.student.id, gpa: r.gpa, displayGpa: r.displayGpa, totalMarks: r.totalMarks, grade: r.grade, pos: r.position })));
  assert(ranked[0].student.id === "s5" && ranked[0].position === 1, "Rank 1 must be s5 (GPA 5.0)");
  assert(ranked[1].student.id === "s3" && ranked[1].position === 2, "Rank 2 must be s3 (GPA 4.5, 460 marks)");
  assert(ranked[2].student.id === "s2" && ranked[2].position === 3, "Rank 3 must be s2 (GPA 4.5, 450 marks, roll 01)");
  assert(ranked[3].student.id === "s1" && ranked[3].position === 3, "Rank 3 (tied) must be s1 (GPA 4.5, 450 marks, roll 03)");
  assert(ranked[4].student.id === "s4", "Failed student must be placed last");

  // Final exam failed students with identical raw GPA, totalMarks & attendance must tie on rank
  // regardless of how many individual terms they failed
  const finalFailedTie = sortAndRankStudentResults(
    [
      { ...finalAllThreeFailedLow, student: mockStudent("f1", "Fail Three Terms", "01"), gpa: 0.8, displayGpa: 0.0, totalMarks: 150, grade: "F", failedSubjectCount: 3 },
      { ...finalAllThreeFailedLow, student: mockStudent("f2", "Fail Two Terms", "02"), gpa: 0.8, displayGpa: 0.0, totalMarks: 150, grade: "F", failedSubjectCount: 2 },
      { ...finalAllThreeFailedLow, student: mockStudent("f3", "Fail Lower Gpa", "03"), gpa: 0.5, displayGpa: 0.0, totalMarks: 150, grade: "F", failedSubjectCount: 1 },
    ],
    true
  );
  assert(
    finalFailedTie[0].position === 1 &&
      finalFailedTie[1].position === 1 &&
      finalFailedTie[2].position === 3 &&
      finalFailedTie[2].student.id === "f3",
    `Final exam failed tie-rank mismatch: ${JSON.stringify(finalFailedTie.map((r) => ({ id: r.student.id, gpa: r.gpa, pos: r.position })))}`
  );
  console.log("✓ sortAndRankStudentResults 4-tier tie-breaking passed.");

  console.log("\n==========================================");
  console.log("ALL ACADEMIC CALCULATOR TESTS PASSED 100%!");
  console.log("==========================================\n");
}

runComprehensiveTests();
