import assert from "node:assert/strict";
import {
  addDaysIso,
  resolveExamFinalDate,
  resolveSemesterAttendanceWindow,
  summarizeCohortAttendance,
  summarizeSingleStudentAttendance,
  type AttendanceRecordLike,
  type ExamMetaLike,
  type ExamRoutineConfigLike,
  type ExamScheduleDateLike,
} from "../../src/lib/attendance/semester-attendance";
import { generateMarksheetHtml } from "../../src/lib/print/templates/academic-docs";

const exams: ExamMetaLike[] = [
  { id: "sem-1", exam_type: "semester", term: 1 },
  { id: "sem-2", exam_type: "semester", term: 2 },
  { id: "mct-3", exam_type: "mct", term: 3 },
  { id: "sem-3", exam_type: "semester", term: 3 },
];

const schedules: ExamScheduleDateLike[] = [
  // 2nd semester: class Six ends 2026-08-25; class Five ends 2026-08-24
  { exam_id: "sem-2", class_id: "cls-6", exam_date: "2026-08-11" },
  { exam_id: "sem-2", class_id: "cls-6", exam_date: "2026-08-25" },
  { exam_id: "sem-2", class_id: "cls-5", exam_date: "2026-08-24" },
  // 3rd semester: class Six ends 2026-12-19
  { exam_id: "sem-3", class_id: "cls-6", exam_date: "2026-12-02" },
  { exam_id: "sem-3", class_id: "cls-6", exam_date: "2026-12-19" },
  { exam_id: "mct-3", class_id: "cls-6", exam_date: "2026-10-28" },
];

const routineConfigs: ExamRoutineConfigLike[] = [
  // Intentionally empty for sem-2 to mirror live DB (exam_schedules must take priority)
  { exam_id: "sem-2", dates: [] },
  // Only routine config present for a fallback test
  { exam_id: "sem-1", dates: ["2026-04-10", "2026-04-18"] },
  { exam_id: "sem-3", dates: ["2026-12-02", "2026-12-19"] },
];

// 1. addDaysIso pure UTC arithmetic across month/year boundaries
assert.equal(addDaysIso("2026-08-25", 1), "2026-08-26");
assert.equal(addDaysIso("2026-12-31", 1), "2027-01-01");
assert.equal(addDaysIso("2024-02-28", 1), "2024-02-29");

// 2. Class 6-G 3rd Semester window: day after 2nd Sem (2026-08-25) -> 2026-12-19
assert.equal(
  resolveExamFinalDate("sem-2", "cls-6", schedules, routineConfigs, "2026"),
  "2026-08-25"
);
assert.equal(
  resolveExamFinalDate("sem-2", "cls-5", schedules, routineConfigs, "2026"),
  "2026-08-24"
);
// Fallback to routineConfigs when exam_schedules is empty for sem-1
assert.equal(
  resolveExamFinalDate("sem-1", "cls-6", schedules, routineConfigs, "2026"),
  "2026-04-18"
);

const sem3Window = resolveSemesterAttendanceWindow({
  targetExam: exams[3],
  isFinal: false,
  exams,
  schedules,
  routineConfigs,
  classId: "cls-6",
  academicYear: "2026",
  todayDhaka: "2026-12-20",
});
assert.equal(sem3Window.previousExamEndDate, "2026-08-25");
assert.equal(sem3Window.startDate, "2026-08-26");
assert.equal(sem3Window.currentExamEndDate, "2026-12-19");
assert.equal(sem3Window.endDate, "2026-12-19");

// 3. 2nd Semester with 1st Semester end date from routine config
const sem2WithPrev = resolveSemesterAttendanceWindow({
  targetExam: exams[1],
  isFinal: false,
  exams,
  schedules,
  routineConfigs,
  classId: "cls-6",
  academicYear: "2026",
  todayDhaka: "2026-12-20",
});
assert.equal(sem2WithPrev.startDate, "2026-04-19");
assert.equal(sem2WithPrev.endDate, "2026-08-25");

// 4. 2nd Semester when 1st Semester has NO dates at all -> falls back to year start
const sem2NoPrev = resolveSemesterAttendanceWindow({
  targetExam: exams[1],
  isFinal: false,
  exams,
  schedules,
  routineConfigs: [],
  classId: "cls-6",
  academicYear: "2026",
  todayDhaka: "2026-12-20",
});
assert.equal(sem2NoPrev.startDate, "2026-01-01");
assert.equal(sem2NoPrev.endDate, "2026-08-25");

// 5. 1st Semester starts YYYY-01-01
const sem1Window = resolveSemesterAttendanceWindow({
  targetExam: exams[0],
  isFinal: false,
  exams,
  schedules,
  routineConfigs,
  classId: "cls-6",
  academicYear: "2026",
  todayDhaka: "2026-12-20",
});
assert.equal(sem1Window.startDate, "2026-01-01");
assert.equal(sem1Window.endDate, "2026-04-18");

// 6. Annual Final Transcript spans full year up to latest semester final date
const finalWindow = resolveSemesterAttendanceWindow({
  targetExam: null,
  isFinal: true,
  exams,
  schedules,
  routineConfigs,
  classId: "cls-6",
  academicYear: "2026",
  todayDhaka: "2026-12-20",
});
assert.equal(finalWindow.startDate, "2026-01-01");
assert.equal(finalWindow.endDate, "2026-12-19");

// 7. Cohort summarization: 88 working days, multi-section isolation, H/E excluded
const syntheticDates: string[] = [];
let cursor = "2026-08-29";
while (syntheticDates.length < 88) {
  syntheticDates.push(cursor);
  cursor = addDaysIso(cursor, 1);
}
const records: AttendanceRecordLike[] = [];
for (let i = 0; i < syntheticDates.length; i++) {
  records.push({
    student_id: "stu-1",
    section_id: "sec-girls",
    att_date: syntheticDates[i],
    status: i < 66 ? "P" : "A",
  });
  records.push({
    student_id: "stu-2",
    section_id: "sec-girls",
    att_date: syntheticDates[i],
    status: "P",
  });
}
// Out-of-window date & Holiday/Excused must be excluded
records.push({ student_id: "stu-1", section_id: "sec-girls", att_date: "2026-08-25", status: "P" });
records.push({ student_id: "stu-1", section_id: "sec-girls", att_date: "2026-12-20", status: "P" });
records.push({ student_id: "stu-1", section_id: "sec-girls", att_date: "2026-12-01", status: "H" });
records.push({ student_id: "stu-1", section_id: "sec-girls", att_date: "2026-12-02", status: "E" });
// Wait: 2026-12-01 is outside syntheticDates? Check and handle cleanly using a separate Holiday date beyond synthetic end but inside window
records.push({ student_id: "stu-1", section_id: "sec-girls", att_date: "2026-12-18", status: "H" });
records.push({ student_id: "stu-1", section_id: "sec-girls", att_date: "2026-12-19", status: "LEAVE" });

const studentSectionMap = new Map<string, string | null>([
  ["stu-1", "sec-girls"],
  ["stu-2", "sec-girls"],
  ["stu-b", "sec-boys"], // Section with zero attendance must NOT inherit sec-girls working days
]);

const cohortSummary = summarizeCohortAttendance(records, studentSectionMap, sem3Window);
assert.deepEqual(cohortSummary.get("stu-1"), { workingDays: 88, present: 66, absent: 22 });
assert.deepEqual(cohortSummary.get("stu-2"), { workingDays: 88, present: 88, absent: 0 });
assert.deepEqual(cohortSummary.get("stu-b"), { workingDays: 0, present: 0, absent: 0 });

const singleSummary = summarizeSingleStudentAttendance(
  records.filter((r) => r.student_id === "stu-1"),
  records,
  sem3Window
);
assert.deepEqual(singleSummary, { workingDays: 88, present: 66, absent: 22 });

// 8. Marksheet HTML assertions: no GRAND TOTAL, Working Days / Present / Absent cells
const school = {
  name: "Basurhat Model Madrasah",
  address: "Happy Cottage, KG Residential Area, Basurhat, Companiganj, Noakhali",
  email: "office@bmm.edu.bd",
  established_year: "2012",
  current_academic_year: "2026",
};

const withAttendanceHtml = generateMarksheetHtml(school, {
  studentName: "Saniya Tasfim",
  rollNumber: "1",
  className: "Six",
  sectionName: "Girls",
  examName: "3rd SEMESTER",
  totalObtained: 682,
  totalFullMarks: 800,
  percentage: 85.25,
  gpa: 4.88,
  overallGrade: "A",
  isPassed: true,
  totalWorkingDays: 88,
  daysPresent: 66,
  daysAbsent: 22,
  subjects: [
    { subjectName: "Quran Mazid", fullMarks: 100, passMarks: 33, obtainedMarks: 90, grade: "A+", gradePoint: 5, isPassed: true },
  ],
});
const withBody = withAttendanceHtml.slice(withAttendanceHtml.indexOf("<body"));
assert.equal(/grand total/i.test(withBody), false, "GRAND TOTAL row must be removed");
assert.equal(withBody.includes("pd-ms-attendance-summary"), false, "Separate bottom attendance box must be removed");
const bioStart = withBody.indexOf("pd-ms-bio-table");
const bioEnd = withBody.indexOf("</table>", bioStart);
const withBio = withBody.slice(bioStart, bioEnd);
assert.equal(withBio.includes("Working Days"), true, "Working Days must render inside bio table");
assert.equal(withBio.includes("Present"), true, "Present must render inside bio table");
assert.equal(withBio.includes("Absent"), true, "Absent must render inside bio table");
assert.equal(withBio.includes(": 88"), true, "Working Days value ': 88' must render inside bio table");
assert.equal(withBio.includes(": 66"), true, "Present value ': 66' must render inside bio table");
assert.equal(withBio.includes(": 22"), true, "Absent value ': 22' must render inside bio table");
assert.equal(withBody.includes("background: var(--p-paper);"), true);
assert.equal(withBody.includes("background: var(--p-fill);"), true);

const zeroAbsentHtml = generateMarksheetHtml(school, {
  studentName: "Perfect Attendance",
  rollNumber: "2",
  className: "Six",
  sectionName: "Girls",
  examName: "3rd SEMESTER",
  totalObtained: 95,
  totalFullMarks: 100,
  percentage: 95,
  gpa: 5.0,
  overallGrade: "A+",
  isPassed: true,
  totalWorkingDays: 88,
  daysPresent: 88,
  daysAbsent: 0,
  subjects: [
    { subjectName: "Arabic", fullMarks: 100, passMarks: 33, obtainedMarks: 95, grade: "A+", gradePoint: 5, isPassed: true },
  ],
});
const zeroBody = zeroAbsentHtml.slice(zeroAbsentHtml.indexOf("<body"));
assert.equal(zeroBody.includes(": 0"), true, "0 absent days must render ': 0', not em-dash");

const noAttendanceHtml = generateMarksheetHtml(school, {
  studentName: "Nazifa Nur",
  rollNumber: "1",
  className: "Nine",
  sectionName: "Girls",
  examName: "2nd SEMESTER",
  totalObtained: 90,
  totalFullMarks: 100,
  percentage: 90,
  gpa: 5.0,
  overallGrade: "A+",
  isPassed: true,
  totalWorkingDays: null,
  daysPresent: null,
  daysAbsent: null,
  subjects: [
    { subjectName: "Bangla", fullMarks: 100, passMarks: 33, obtainedMarks: 90, grade: "A+", gradePoint: 5, isPassed: true },
  ],
});
const noAttBody = noAttendanceHtml.slice(noAttendanceHtml.indexOf("<body"));
assert.equal(/grand total/i.test(noAttBody), false, "GRAND TOTAL must be absent even when attendance is null");
assert.equal(noAttBody.includes("pd-ms-attendance-summary"), false);
assert.equal(noAttBody.includes("Working Days"), true);

// Case B: with dateOfBirth only -> 3-item horizontal row inside bio table
const withDobHtml = generateMarksheetHtml(school, {
  studentName: "DOB Student",
  rollNumber: "3",
  className: "Nine",
  sectionName: "Boys",
  dateOfBirth: "2010-05-12",
  examName: "3rd SEMESTER",
  totalObtained: 85,
  totalFullMarks: 100,
  percentage: 85,
  gpa: 5.0,
  overallGrade: "A+",
  isPassed: true,
  totalWorkingDays: 88,
  daysPresent: 71,
  daysAbsent: 17,
  subjects: [
    { subjectName: "Math", fullMarks: 100, passMarks: 33, obtainedMarks: 85, grade: "A+", gradePoint: 5, isPassed: true },
  ],
});
const dobBody = withDobHtml.slice(withDobHtml.indexOf("<body"));
const dobBio = dobBody.slice(dobBody.indexOf("pd-ms-bio-table"), dobBody.indexOf("</table>", dobBody.indexOf("pd-ms-bio-table")));
assert.equal(dobBio.includes("pd-ms-bio-att-grid"), true, "Case B (with DOB) must render inline attendance grid");
assert.equal(dobBio.includes("Date of Birth"), true);
assert.equal(dobBio.includes(": 88"), true);
assert.equal(dobBio.includes(": 71"), true);
assert.equal(dobBio.includes(": 17"), true);

// Annual breakdown-only transcript must also omit GRAND TOTAL
const finalOnlyHtml = generateMarksheetHtml(school, {
  studentName: "Final Transcript",
  rollNumber: "5",
  className: "Six",
  examName: "Final Result",
  isFinal: true,
  totalObtained: 650,
  totalFullMarks: 800,
  percentage: 81.25,
  gpa: 4.5,
  overallGrade: "A",
  isPassed: true,
  subjects: [],
  semesterBreakdown: [
    { examName: "1st Semester", weightPercentage: 25, obtainedMarks: 600, fullMarks: 800, gpa: 4.2, weightedScore: 150 },
    { examName: "2nd Semester", weightPercentage: 25, obtainedMarks: 640, fullMarks: 800, gpa: 4.4, weightedScore: 160 },
    { examName: "3rd Semester", weightPercentage: 50, obtainedMarks: 680, fullMarks: 800, gpa: 4.7, weightedScore: 340 },
  ],
});
const finalBody = finalOnlyHtml.slice(finalOnlyHtml.indexOf("<body"));
assert.equal(/grand total/i.test(finalBody), false, "Final breakdown-only table must not render GRAND TOTAL");

// Regression 1: Failed students must also display their computed Merit Position
const failedMeritHtml = generateMarksheetHtml(school, {
  studentName: "Saniya Tasfim",
  rollNumber: "1",
  className: "Six",
  sectionName: "Girls",
  examName: "3rd SEMESTER",
  totalObtained: 665.3,
  totalFullMarks: 1000,
  percentage: 66.53,
  gpa: 0.0,
  overallGrade: "F",
  isPassed: false,
  meritPosition: 1,
  totalStudentsInClass: 22,
  totalWorkingDays: 88,
  daysPresent: 66,
  daysAbsent: 22,
  subjects: [
    { subjectName: "Science", fullMarks: 100, passMarks: 33, obtainedMarks: 20, grade: "F", gradePoint: 0, isPassed: false },
  ],
});
const failedBody = failedMeritHtml.slice(failedMeritHtml.indexOf("<body"));
assert.equal(failedBody.includes("1st of 22"), true, "Failed marksheet must display computed Merit Position");
assert.equal(failedBody.includes("Merit Position"), true);

// Regression 2: Paired subject where Paper 1 < 33 but combined PASSED must NOT mark Paper 1 Obtained as fail-cell
const pairedPassHtml = generateMarksheetHtml(school, {
  studentName: "Paired Pass",
  rollNumber: "4",
  className: "Ten",
  examName: "Dakhil Test",
  totalObtained: 78,
  totalFullMarks: 200,
  percentage: 39,
  gpa: 2.0,
  overallGrade: "C",
  isPassed: true,
  subjects: [
    { subjectName: "Arabic 1st Paper", fullMarks: 100, passMarks: 33, obtainedMarks: 28, grade: "F", gradePoint: 0, isPassed: false, isPaired: true, pairedRowSpan: 2, pairedCombinedObtained: 78, pairedCombinedFullMarks: 200, pairedCombinedGrade: "C", pairedCombinedGradePoint: 2.0, pairedCombinedPassed: true },
    { subjectName: "Arabic 2nd Paper", fullMarks: 100, passMarks: 33, obtainedMarks: 50, grade: "B", gradePoint: 3.0, isPassed: true, isPaired: true, pairedCombinedPassed: true },
  ],
});
const pairedPassBody = pairedPassHtml.slice(pairedPassHtml.indexOf("<body"));
assert.equal(pairedPassBody.includes("pd-ms-fail-cell"), false, "Combined-pass paired papers must not render pd-ms-fail-cell on Obtained");

// Regression 3: Paired subject where combined FAILED MUST mark Obtained as fail-cell
const pairedFailHtml = generateMarksheetHtml(school, {
  studentName: "Paired Fail",
  rollNumber: "5",
  className: "Ten",
  examName: "Dakhil Test",
  totalObtained: 55,
  totalFullMarks: 200,
  percentage: 27.5,
  gpa: 0.0,
  overallGrade: "F",
  isPassed: false,
  subjects: [
    { subjectName: "Arabic 1st Paper", fullMarks: 100, passMarks: 33, obtainedMarks: 25, grade: "F", gradePoint: 0, isPassed: false, isPaired: true, pairedRowSpan: 2, pairedCombinedObtained: 55, pairedCombinedFullMarks: 200, pairedCombinedGrade: "F", pairedCombinedGradePoint: 0.0, pairedCombinedPassed: false },
    { subjectName: "Arabic 2nd Paper", fullMarks: 100, passMarks: 33, obtainedMarks: 30, grade: "F", gradePoint: 0, isPassed: false, isPaired: true, pairedCombinedPassed: false },
  ],
});
const pairedFailBody = pairedFailHtml.slice(pairedFailHtml.indexOf("<body"));
assert.equal(pairedFailBody.includes("pd-ms-fail-cell"), true, "Combined-fail paired papers must render pd-ms-fail-cell");

// Regression 4: Final transcript breakdown must display failed term's earned GPA with (F) indicator
const finalWithFailedTermHtml = generateMarksheetHtml(school, {
  studentName: "Earned Fail Term",
  rollNumber: "6",
  className: "Six",
  examName: "Final Result",
  isFinal: true,
  totalObtained: 300,
  totalFullMarks: 600,
  percentage: 50,
  gpa: 2.4,
  overallGrade: "C",
  isPassed: true,
  subjects: [],
  semesterBreakdown: [
    { examName: "1st Semester", weightPercentage: 25, obtainedMarks: 180, fullMarks: 600, gpa: 0.8, grade: "F", weightedScore: 45 },
    { examName: "2nd Semester", weightPercentage: 25, obtainedMarks: 180, fullMarks: 600, gpa: 0.8, grade: "F", weightedScore: 45 },
    { examName: "3rd Semester", weightPercentage: 50, obtainedMarks: 420, fullMarks: 600, gpa: 4.0, grade: "A", weightedScore: 210 },
  ],
});
const finalWithFailedTermBody = finalWithFailedTermHtml.slice(finalWithFailedTermHtml.indexOf("<body"));
assert.equal(finalWithFailedTermBody.includes("0.80 (F)"), true, "Failed term breakdown must show earned GPA with (F)");
assert.equal(finalWithFailedTermBody.includes("pd-ms-fail-cell"), true, "Failed term breakdown cell must use pd-ms-fail-cell");
assert.equal(finalWithFailedTermBody.includes("2.40"), true, "Final GPA must display combined weighted GPA 2.40");

console.log("SEMESTER ATTENDANCE & MARKSHEET ASSERTIONS PASSED");
