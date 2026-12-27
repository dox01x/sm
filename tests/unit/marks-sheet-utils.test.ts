/**
 * Unit tests for Combined MCT + Semester Excel Marks Sheet calculations,
 * live Grade/GPA computation, class summary stats, and Excel CSV export.
 */
import {
  buildEditableColumns,
  buildMarksSheetCsv,
  computeRowResult,
  computeSheetSummary,
  formatSheetMark,
  matchImportedMarkColumn,
  sanitizeImportedMarkValue,
  type MarkEntryData,
  type MarksSheetCalcConfig,
} from "../../src/app/(dashboard)/marks/_components/marks-sheet-utils";
import type { Student } from "../../src/lib/database.types";

function assert(condition: boolean, message: string) {
  if (!condition) {
    throw new Error(`[ASSERTION FAILED]: ${message}`);
  }
}

const makeStudent = (id: string, roll: string, name: string): Student => ({
  id,
  roll,
  name,
  student_id: `ST-${roll}`,
  class_id: "cls-1",
  section_id: "sec-1",
  gender: "male",
  father_name: "Guardian",
  mother_name: "Mother",
  date_of_birth: "2012-01-01",
  phone: "",
  address: "Basurhat",
  blood_group: "O+",
  group_name: null,
  created_at: "2026-01-01T00:00:00Z",
});

const combinedSimpleConfig: MarksSheetCalcConfig = {
  isCombinedMode: true,
  useDetailed: false,
  showTheory: false,
  showMcq: false,
  showPractical: false,
  mctMaxMarks: 20,
  mctWeightPercent: 100,
  primaryMaxMarks: 80,
  primaryWeightPercent: 100,
  maxTheory: 80,
  maxMcq: 0,
  maxPractical: 0,
  evaluatedFullMarks: 100,
  evaluatedPassMarks: 33,
  gradingRules: [],
};

// 1. Blank entry returns empty computed state
{
  const blank: MarkEntryData = {
    student_id: "s1",
    mct: "",
    marks: "",
    theory: "",
    mcq: "",
    practical: "",
  };
  const res = computeRowResult(blank, combinedSimpleConfig);
  assert(!res.hasAnyInput, "Blank row should have hasAnyInput=false");
  assert(res.totalObtained === null, "Blank row total should be null");
  assert(res.grade === "—", "Blank row grade should be em-dash");
  assert(res.gradePoint === null, "Blank row GPA should be null");
}

// 2. Combined MCT (20) + Semester (80) = 100 live Total, Grade, GPA
{
  const entry: MarkEntryData = {
    student_id: "s1",
    mct: "18",
    marks: "66",
    theory: "",
    mcq: "",
    practical: "",
  };
  const res = computeRowResult(entry, combinedSimpleConfig);
  assert(res.hasAnyInput, "Row should be marked entered");
  assert(res.totalObtained === 84, `Expected total 84, got ${res.totalObtained}`);
  assert(res.grade === "A+", `Expected A+, got ${res.grade}`);
  assert(res.gradePoint === 5.0, `Expected GPA 5.00, got ${res.gradePoint}`);
  assert(res.isPass, "Expected passing result");
}

// 3. Weighted MCT (20 @ 100%) + Semester (100 @ 80%) = 100
{
  const weightedConfig: MarksSheetCalcConfig = {
    ...combinedSimpleConfig,
    primaryMaxMarks: 100,
    primaryWeightPercent: 80,
    evaluatedFullMarks: 100,
    evaluatedPassMarks: 33,
  };
  const entry: MarkEntryData = {
    student_id: "s2",
    mct: "15",
    marks: "75", // 75 * 0.8 = 60 -> 15 + 60 = 75 -> A (4.00)
    theory: "",
    mcq: "",
    practical: "",
  };
  const res = computeRowResult(entry, weightedConfig);
  assert(res.totalObtained === 75, `Expected weighted total 75, got ${res.totalObtained}`);
  assert(res.grade === "A", `Expected A, got ${res.grade}`);
  assert(res.gradePoint === 4.0, `Expected GPA 4.00, got ${res.gradePoint}`);
}

// 4. Below custom pass threshold forces F and 0.00 GPA
{
  const strictConfig: MarksSheetCalcConfig = {
    ...combinedSimpleConfig,
    evaluatedPassMarks: 40,
  };
  const entry: MarkEntryData = {
    student_id: "s3",
    mct: "10",
    marks: "25", // 35 < 40 pass threshold
    theory: "",
    mcq: "",
    practical: "",
  };
  const res = computeRowResult(entry, strictConfig);
  assert(res.totalObtained === 35, `Expected total 35, got ${res.totalObtained}`);
  assert(res.grade === "F", `Expected F below custom pass mark, got ${res.grade}`);
  assert(res.gradePoint === 0, `Expected GPA 0, got ${res.gradePoint}`);
  assert(!res.isPass, "Expected fail");
}

// 5. Combined Detailed mode (MCT + Theory + MCQ) column order & live total
{
  const detailedConfig: MarksSheetCalcConfig = {
    ...combinedSimpleConfig,
    useDetailed: true,
    showTheory: true,
    showMcq: true,
    showPractical: false,
    maxTheory: 50,
    maxMcq: 30,
    maxPractical: 0,
  };
  const cols = buildEditableColumns(detailedConfig);
  assert(
    cols.map((c) => c.field).join(",") === "mct,theory,mcq",
    `Unexpected detailed columns: ${cols.map((c) => c.field).join(",")}`
  );
  const entry: MarkEntryData = {
    student_id: "s4",
    mct: "16",
    marks: "",
    theory: "38",
    mcq: "20",
    practical: "",
  };
  const res = computeRowResult(entry, detailedConfig);
  assert(res.primaryRaw === 58, `Expected semester raw 58, got ${res.primaryRaw}`);
  assert(res.totalObtained === 74, `Expected combined total 74, got ${res.totalObtained}`);
  assert(res.grade === "A", `Expected A, got ${res.grade}`);
  assert(res.gradePoint === 4.0, `Expected 4.00, got ${res.gradePoint}`);
}

// 6. Class summary stats & Excel CSV export
{
  const students = [
    makeStudent("s1", "1", "Amina Rahman"),
    makeStudent("s2", "2", "Tariq Hasan"),
    makeStudent("s3", "3", "Nabila Islam"),
  ];
  const entries: Record<string, MarkEntryData> = {
    s1: { student_id: "s1", mct: "18", marks: "66", theory: "", mcq: "", practical: "" }, // 84, A+, 5.0
    s2: { student_id: "s2", mct: "8", marks: "20", theory: "", mcq: "", practical: "" }, // 28, F, 0.0
    s3: { student_id: "s3", mct: "", marks: "", theory: "", mcq: "", practical: "" }, // blank
  };
  const summary = computeSheetSummary(students, entries, combinedSimpleConfig);
  assert(summary.enteredCount === 2, `Expected 2 entered, got ${summary.enteredCount}`);
  assert(summary.mctAvg === 13, `Expected mctAvg 13, got ${summary.mctAvg}`);
  assert(summary.primaryAvg === 43, `Expected primaryAvg 43, got ${summary.primaryAvg}`);
  assert(summary.totalAvg === 56, `Expected totalAvg 56, got ${summary.totalAvg}`);
  assert(summary.highestTotal === 84, `Expected high 84, got ${summary.highestTotal}`);
  assert(summary.lowestTotal === 28, `Expected low 28, got ${summary.lowestTotal}`);
  assert(summary.passCount === 1 && summary.failCount === 1, "Expected 1 pass & 1 fail");
  assert(summary.passRate === 50, `Expected 50% pass rate, got ${summary.passRate}`);
  assert(summary.avgGpa === 2.5, `Expected avgGpa 2.5, got ${summary.avgGpa}`);

  const csv = buildMarksSheetCsv({
    students,
    markEntries: entries,
    config: combinedSimpleConfig,
    mctLabel: "1st MCT",
    primaryLabel: "1st Semester",
  });
  assert(csv.startsWith("\uFEFF"), "CSV should include UTF-8 BOM for Excel");
  assert(csv.includes("1st MCT (20)"), "CSV should contain MCT column header");
  assert(csv.includes("1st Semester (80)"), "CSV should contain Semester column header");
  assert(csv.includes("A+,5.00"), "CSV should contain live Grade and GPA");
  assert(formatSheetMark(84.0) === "84" && formatSheetMark(84.5) === "84.5", "formatSheetMark works cleanly");
}

// 7. Export -> Re-Import CSV header round-trip & value sanitization / clamping
{
  assert(matchImportedMarkColumn("\uFEFF1st MCT (20)") === "mct", "Should match exported MCT header with BOM");
  assert(matchImportedMarkColumn("1st Semester (80)") === "marks", "Should match exported Semester header");
  assert(matchImportedMarkColumn("1st Semester Total (80)") === null, "Should ignore calculated Semester Total column");
  assert(matchImportedMarkColumn("Total (100)") === null, "Should ignore calculated Total column");
  assert(matchImportedMarkColumn("Theory (50)") === "theory", "Should match Theory header");
  assert(matchImportedMarkColumn("MCQ (30)") === "mcq", "Should match MCQ header");
  assert(matchImportedMarkColumn("Practical (20)") === "practical", "Should match Practical header");
  assert(matchImportedMarkColumn("Marks (100)") === "marks", "Should match Marks header");

  const bn = sanitizeImportedMarkValue("১৮.৫", 20);
  assert(bn.valid && bn.value === "18.5" && !bn.clampedMax, `Expected Bengali 18.5, got ${bn.value}`);

  const over = sanitizeImportedMarkValue("25", 20);
  assert(over.valid && over.value === "20" && over.clampedMax, "Should clamp over-max to 20");

  const under = sanitizeImportedMarkValue("-4", 20);
  assert(under.valid && under.value === "0" && under.clampedMin, "Should clamp negative to 0");

  const rounded = sanitizeImportedMarkValue("18.567", 20);
  assert(rounded.valid && rounded.value === "18.57", `Expected 2-decimal rounding 18.57, got ${rounded.value}`);

  const invalid = sanitizeImportedMarkValue("Absent", 20);
  assert(!invalid.valid && invalid.value === "", "Should reject non-numeric text");
}

console.log("✅ Marks Sheet Excel Utils Unit Tests Passed");
