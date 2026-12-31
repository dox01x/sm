import assert from "node:assert/strict";
import {
  computeExamDashboardMetrics,
  selectYearRows,
  type ExamDashboardPayload,
} from "../../src/lib/exams/exam-dashboard-metrics";

console.log("\n==============================================================================");
console.log("EXAMINATIONS OVERVIEW METRICS ENGINE UNIT TESTS");
console.log("==============================================================================\n");

// 1. Academic year selection aligns marks & falls back to latest year when current year empty
{
  const rows = [
    { id: "1", academic_year: "2025" },
    { id: "2", academic_year: "2024" },
    { id: "3", academic_year: "2025" },
  ];
  const fallback = selectYearRows(rows, "2026");
  assert.equal(fallback.resolvedYear, "2025");
  assert.equal(fallback.rows.length, 2);

  const exact = selectYearRows(rows, "2024");
  assert.equal(exact.resolvedYear, "2024");
  assert.equal(exact.rows.length, 1);

  console.log("  [PASS] Academic year scoping & fallback verified");
}

// 2. Group-specific subjects, active-student scoping, readiness pipeline, schedule focus & class results
{
  const payload: ExamDashboardPayload = {
    currentAcademicYear: "2026",
    classes: [
      { id: "c1", name: "Class 9", numeric_value: 9 },
      { id: "c2", name: "Class 10", numeric_value: 10 },
      { id: "c3", name: "Class 2", numeric_value: 2 },
    ],
    subjects: [
      { id: "s-c9-eng", name: "English", class_id: "c1", group_name: "Common" },
      { id: "s-c9-phy", name: "Physics", class_id: "c1", group_name: "Science" },
      { id: "s-c10-math", name: "Mathematics", class_id: "c2", group_name: null },
      { id: "s-c2-bn", name: "Bangla", class_id: "c3", group_name: null },
    ],
    students: [
      { id: "st1", class_id: "c1", section_id: "sec1", group_name: "Science", status: "active" },
      { id: "st2", class_id: "c1", section_id: "sec1", group_name: "Arts", status: "active" },
      // Transferred student without marks must NOT block Class 9 from reaching 100% completion
      { id: "st-tc", class_id: "c1", section_id: "sec1", group_name: "Science", status: "transferred" },
      { id: "st3", class_id: "c2", section_id: "sec2", group_name: null, status: "active" },
    ],
    configs: [
      { id: "cfg1", exam_id: "ex1", subject_id: "s-c9-eng", full_marks: 100, weight_percent: 100 },
      { id: "cfg2", exam_id: "ex1", subject_id: "s-c9-phy", full_marks: 75, weight_percent: 100 },
      { id: "cfg3", exam_id: "ex1", subject_id: "s-c10-math", full_marks: 50, weight_percent: 100 },
    ],
    marks: [
      { id: "m1", student_id: "st1", subject_id: "s-c9-eng", exam_id: "ex1", academic_year: "2026", total: 84 },
      { id: "m2", student_id: "st2", subject_id: "s-c9-eng", exam_id: "ex1", academic_year: "2026", total: 62 },
      { id: "m3", student_id: "st1", subject_id: "s-c9-phy", exam_id: "ex1", academic_year: "2026", total: 66 },
    ],
    results: [
      { id: "r1", student_id: "st1", exam_id: "ex1", academic_year: "2026", total_marks: 150, gpa: 5.0, grade: "A+" },
      { id: "r2", student_id: "st2", exam_id: "ex1", academic_year: "2026", total_marks: 62, gpa: 3.5, grade: "A-" },
      { id: "r3", student_id: "st3", exam_id: "ex1", academic_year: "2026", total_marks: 14, gpa: 0.0, grade: "F" },
    ],
    schedules: [
      { id: "sch-c10", exam_id: "ex1", class_id: "c2", subject_id: "s-c10-math", exam_date: "2026-06-10", start_time: "10:00", end_time: "12:00" },
      { id: "sch-c2", exam_id: "ex1", class_id: "c3", subject_id: "s-c2-bn", exam_date: "2026-06-10", start_time: "10:00", end_time: "12:00" },
      { id: "sch-early", exam_id: "ex1", class_id: "c1", subject_id: "s-c9-eng", exam_date: "2026-06-10", start_time: "9:30", end_time: "12:30" },
    ],
    seatPlansCount: 4,
    dutiesCount: 0,
    paperDistCount: 2,
    paperReturnedCount: 1,
  };

  const metrics = computeExamDashboardMetrics(payload, {
    activeExamId: "ex1",
    isPublished: false,
    todayIso: "2026-06-10",
  });

  // Transferred student st-tc excluded: 3 active candidates, expected marks 4, entered 3 (75%)
  assert.equal(metrics.totalExaminees, 3);
  assert.equal(metrics.totalExpectedMarks, 4);
  assert.equal(metrics.totalEnteredMarks, 3);
  assert.equal(metrics.marksProgressPct, 75);
  assert.equal(metrics.completedSubjectsCount, 2);
  assert.equal(metrics.pendingSubjectsCount, 1);
  assert.equal(metrics.totalActiveClassesCount, 2);

  // Class 9 is 100% Complete, Class 10 is 0% Not started
  assert.equal(metrics.classGroups[0].status, "Complete");
  assert.equal(metrics.classGroups[0].completionPct, 100);
  assert.equal(metrics.classGroups[1].status, "Not started");
  assert.equal(metrics.classGroups[1].completionPct, 0);

  // Schedule sorts numeric time (9:30 before 10:00) and grade order (Class 2 before Class 10)
  assert.equal(metrics.scheduleFocus.mode, "today");
  assert.deepEqual(
    metrics.scheduleFocus.days[0].slots.map((s) => s.id),
    ["sch-early", "sch-c2", "sch-c10"]
  );

  // Readiness stages: config(done), schedule(done), seatPlan(done), duties(next!)
  assert.equal(metrics.completedStagesCount, 3);
  assert.equal(metrics.nextStage?.id, "duties");
  assert.equal(metrics.paperReturnPct, 50);

  // Grade distribution & class-wise result summary
  assert.equal(metrics.hasResults, true);
  assert.equal(metrics.resultsCount, 3);
  assert.equal(metrics.passedCount, 2);
  assert.equal(metrics.failCount, 1);
  assert.equal(metrics.aPlusCount, 1);
  assert.equal(metrics.passRate, 66.7);
  assert.equal(metrics.classResultSummaries.length, 2);
  assert.equal(metrics.classResultSummaries[0].passRate, 100);
  assert.equal(metrics.classResultSummaries[1].passRate, 0);

  console.log("  [PASS] Active student scoping, grade/time schedule sort, readiness & results verified");
}

// 3. 100% marks entered without finalized results routes to /results (not /results/publish), and historical graduated students with marks stay included
{
  const payload: ExamDashboardPayload = {
    currentAcademicYear: "2026",
    classes: [{ id: "c1", name: "Class 10", numeric_value: 10 }],
    subjects: [{ id: "s1", name: "Bangla", class_id: "c1", group_name: null }],
    students: [
      { id: "st-grad", class_id: "c1", section_id: "sec1", group_name: null, status: "graduated" },
    ],
    configs: [{ id: "cfg1", exam_id: "ex2", subject_id: "s1", full_marks: 100, weight_percent: 100 }],
    marks: [{ id: "m1", student_id: "st-grad", subject_id: "s1", exam_id: "ex2", academic_year: "2025", total: 78 }],
    results: [],
    schedules: [],
    seatPlansCount: 0,
    dutiesCount: 0,
    paperDistCount: 0,
    paperReturnedCount: 0,
  };

  const beforeResults = computeExamDashboardMetrics(payload, {
    activeExamId: "ex2",
    isPublished: false,
    todayIso: "2026-06-10",
  });
  assert.equal(beforeResults.totalExaminees, 1, "Graduated student with historical marks must stay included");
  assert.equal(beforeResults.marksProgressPct, 100);
  const publishStageBefore = beforeResults.stages.find((s) => s.id === "publish");
  assert.equal(publishStageBefore?.detail, "Ready to process");
  assert.equal(publishStageBefore?.href, "/results?examId=ex2");

  const withResults = computeExamDashboardMetrics(
    {
      ...payload,
      results: [{ id: "r1", student_id: "st-grad", exam_id: "ex2", academic_year: "2025", total_marks: 78, gpa: 4.0, grade: "A" }],
    },
    { activeExamId: "ex2", isPublished: false, todayIso: "2026-06-10" }
  );
  const publishStageReady = withResults.stages.find((s) => s.id === "publish");
  assert.equal(publishStageReady?.detail, "Ready to publish");
  assert.equal(publishStageReady?.href, "/results/publish?examId=ex2");

  console.log("  [PASS] 100%-marks publish routing guard & historical graduated-student preservation verified");
}

// 4. Empty / unscheduled exam produces clean zero states without NaN
{
  const emptyPayload: ExamDashboardPayload = {
    currentAcademicYear: "2026",
    classes: [],
    subjects: [],
    students: [],
    configs: [],
    marks: [],
    results: [],
    schedules: [],
    seatPlansCount: 0,
    dutiesCount: 0,
    paperDistCount: 0,
    paperReturnedCount: 0,
  };

  const metrics = computeExamDashboardMetrics(emptyPayload, {
    activeExamId: "ex-empty",
    isPublished: false,
    todayIso: "2026-06-10",
  });

  assert.equal(metrics.marksProgressPct, 0);
  assert.equal(metrics.passRate, 0);
  assert.equal(metrics.avgGpa, 0);
  assert.equal(metrics.scheduleFocus.mode, "none");
  assert.equal(metrics.completedStagesCount, 0);
  assert.equal(metrics.nextStage?.id, "config");

  console.log("  [PASS] Empty exam zero-state invariants verified");
}

console.log("\nALL EXAMINATIONS OVERVIEW METRICS ENGINE TESTS PASSED!\n");
