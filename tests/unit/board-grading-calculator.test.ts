/**
 * Unit Test Suite for Board Standard (SSC / Dakhil) Grading & Joint Paper Evaluation
 */
import {
  calculateBoardStandardSemesterSummary,
  calculateStudentSemesterSummary,
  matchesSubjectPattern,
  type StudentSubjectCalculation,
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

  console.log("All Board Standard Evaluation Unit Tests passed successfully!");
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});

