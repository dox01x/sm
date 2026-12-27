import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  autoAssignShiftDuties,
  rotateDutiesByOneRoom,
  generateExamDateRange,
  autoFillExamSchedule,
  autoAssignRecheckTeachers,
  generateGradingScaleTemplate,
} from "../../src/lib/exams/exam-automation";

console.log("\n==============================================================================");
console.log("EXAMINATIONS AUTOMATION ENGINE UNIT TESTS");
console.log("==============================================================================\n");

// 1. Fair-rotation & conflict-free invigilation auto-assigner
{
  const rooms = [
    { roomId: "r1", examSubjects: [{ classId: "c1", subjectId: "math" }] },
    { roomId: "r2", examSubjects: [{ classId: "c2", subjectId: "eng" }] },
  ];
  const teachers = [
    { id: "t1", name: "Ahmad" }, // teaches c1:math -> conflict in r1
    { id: "t2", name: "Bilal" },
    { id: "t3", name: "Faruk" },
  ];
  const routines = [{ teacherId: "t1", classId: "c1", subjectId: "math" }];

  const res = autoAssignShiftDuties({
    rooms,
    teachers,
    routines,
    cumulativeCounts: { t1: 0, t2: 0, t3: 1 },
    teachersPerRoom: 1,
  });

  assert.equal(res.assignments.length, 2);
  assert.equal(res.subjectConflictFallbacks, 0, "Must avoid assigning Math teacher to Math room");
  assert.equal(res.unfilledSlots, 0);
  const r1Guard = res.assignments.find((a) => a.room_id === "r1")?.teacher_id;
  const r2Guard = res.assignments.find((a) => a.room_id === "r2")?.teacher_id;
  assert.notEqual(r1Guard, "t1", "Math teacher t1 must NOT be placed in r1");
  assert.equal(r1Guard, "t2", "Lowest-count conflict-free teacher t2 should guard r1");
  assert.equal(r2Guard, "t1", "Lowest-count conflict-free teacher t1 should guard r2");

  // Room rotation shifts teachers by +1 room and drops inactive rooms
  const rotated = rotateDutiesByOneRoom(
    [...res.assignments, { room_id: "r_inactive", teacher_id: "t3" }],
    ["r1", "r2"]
  );
  assert.equal(rotated.length, 2, "Must drop duties on rooms not in activeRoomIds");
  assert.equal(rotated.find((a) => a.teacher_id === "t2")?.room_id, "r2");
  assert.equal(rotated.find((a) => a.teacher_id === "t1")?.room_id, "r1");

  console.log("  [PASS] Fair-rotation conflict-free duty assignment & +1 room rotation verified");
}

// 2. Date-range generator (skipping Fridays)
{
  // 2026-05-07 is Thursday -> Friday 2026-05-08 must be skipped
  const dates = generateExamDateRange("2026-05-07", 4, [5]);
  assert.deepEqual(dates, ["2026-05-07", "2026-05-09", "2026-05-10", "2026-05-11"]);

  // Skipping Fri & Sat
  const datesNoWeekend = generateExamDateRange("2026-05-07", 3, [5, 6]);
  assert.deepEqual(datesNoWeekend, ["2026-05-07", "2026-05-10", "2026-05-11"]);

  console.log("  [PASS] Exam date-range generator (skip Fridays / weekends) verified");
}

// 3. Auto-fill exam schedule skips already scheduled subjects & occupied dates
{
  const suggestions = autoFillExamSchedule({
    classIds: ["c1"],
    examDates: ["2026-05-10", "2026-05-11", "2026-05-12"],
    subjectsByClass: {
      c1: [
        { id: "s1", name: "Bangla" },
        { id: "s2", name: "English" },
        { id: "s3", name: "Math" },
        { id: "s4", name: "Agriculture", is_optional: true },
      ],
    },
    existingSchedules: [{ class_id: "c1", subject_id: "s1", exam_date: "2026-05-10" }],
  });

  assert.equal(suggestions.length, 2, "Must schedule only remaining compulsory subjects on open dates");
  assert.deepEqual(
    suggestions.map((s) => `${s.subject_id}@${s.exam_date}`),
    ["s2@2026-05-11", "s3@2026-05-12"]
  );

  console.log("  [PASS] Auto-fill exam schedule verified");
}

// 4. Auto-assign recheckers strictly != main examiner and load-balanced
{
  const plan = autoAssignRecheckTeachers({
    distributions: [
      { id: "d1", teacher_id: "t1", subjectName: "Mathematics", total_copies: 40 },
      { id: "d2", teacher_id: "t2", subjectName: "English", total_copies: 35 },
    ],
    teachers: [
      { id: "t1", name: "Ahmad", subject_specialty: "Mathematics" },
      { id: "t2", name: "Bilal", subject_specialty: "English" },
      { id: "t3", name: "Kamal", subject_specialty: "Mathematics" },
    ],
  });

  assert.equal(plan.skippedCount, 0);
  assert.equal(plan.assignments.length, 2);
  assert.equal(
    plan.assignments.find((a) => a.distributionId === "d1")?.recheckTeacherId,
    "t3",
    "Math paper by t1 must go to other Math specialist t3, never t1"
  );
  assert.notEqual(
    plan.assignments.find((a) => a.distributionId === "d2")?.recheckTeacherId,
    "t2",
    "Recheck teacher must strictly differ from main examiner"
  );

  console.log("  [PASS] Load-balanced paper recheck auto-assigner verified");
}

// 5. Custom full-marks NCTB grading template generator (gap-free)
{
  for (const full of [40, 60, 80, 100]) {
    const scale = generateGradingScaleTemplate(full);
    assert.equal(scale.length, 7, `Scale for ${full} marks must have 7 bands`);
    assert.equal(scale[0].max_marks, full);
    assert.equal(scale[scale.length - 1].min_marks, 0);
    // Verify contiguous non-overlapping coverage from 0 to full
    const asc = [...scale].sort((a, b) => a.min_marks - b.min_marks);
    for (let i = 1; i < asc.length; i++) {
      assert.equal(
        asc[i].min_marks,
        asc[i - 1].max_marks + 1,
        `Scale ${full} must have zero gaps between ${asc[i - 1].grade} and ${asc[i].grade}`
      );
    }
  }

  // Small scale (5-10 marks): no passing band may ever overlap 0 or F
  for (const small of [5, 8, 10]) {
    const scale = generateGradingScaleTemplate(small);
    const fBand = scale.find((b) => b.grade === "F");
    assert.ok(fBand, `Scale ${small} must include F band`);
    for (const band of scale) {
      if (band.grade !== "F") {
        assert.ok(
          band.min_marks > fBand.max_marks,
          `Passing grade ${band.grade} on scale ${small} must be strictly above F max (${fBand.max_marks})`
        );
      }
    }
  }

  console.log("  [PASS] Custom full-marks NCTB grading scale template generator verified");
}

// 6. Phase 2 & 3 UI wiring & deep bug-audit invariants
{
  const read = (rel: string) => fs.readFileSync(path.join(process.cwd(), rel), "utf8");

  const examsPage = read("src/app/(dashboard)/exams/page.tsx");
  assert.ok(examsPage.includes("ExamScheduleWorkspace"), "Exams hub must embed ExamScheduleWorkspace");
  assert.ok(examsPage.includes("ExamSetupTab"), "Exams hub must embed unified ExamSetupTab");
  assert.ok(examsPage.includes("School-wide setup"), "Exams masthead must show School-wide setup scope");
  assert.ok(examsPage.includes("hideCreateButton"), "Exams hub must suppress duplicate Add exam CTA");

  const setupTab = read("src/app/(dashboard)/exams/_components/ExamSetupTab.tsx");
  assert.ok(setupTab.includes("/settings?tab=exam_rates"), "ExamSetupTab must link to valid /settings?tab=exam_rates");

  const gradingTab = read("src/app/(dashboard)/exams/_components/GradingTab.tsx");
  assert.ok(
    gradingTab.includes('.upsert(ALL_DEFAULT_GRADING, { onConflict: "marks_category,grade" })'),
    "GradingTab reset must use upsert on (marks_category,grade) to avoid 23505"
  );

  const publishRoute = read("src/app/api/results/publish/route.ts");
  const updatePos = publishRoute.indexOf('.update({ is_published: normalized.is_published })');
  const verifyPos = publishRoute.indexOf('No finalized results exist for this exam');
  assert.ok(verifyPos > 0 && updatePos > verifyPos, "Publish route must verify finalized results BEFORE setting is_published");
  assert.ok(publishRoute.includes('.order("created_at", { ascending: true })'), "Publish route SMS dedupe must order chronologically by created_at");

  const marksPage = read("src/app/(dashboard)/marks/page.tsx");
  assert.ok(marksPage.includes("persistedPrimaryIdsRef"), "MarksPage must track live server persistence separately from Undo/Redo snapshots");
  assert.ok(marksPage.includes("primaryEditVerRef"), "MarksPage must use per-student edit versions to prevent in-flight auto-save race");

  const dashboardTab = read("src/app/(dashboard)/exams/_components/ExamDashboardTab.tsx");
  assert.ok(dashboardTab.includes("Examination readiness pipeline"), "Overview tab must include 6-stage Examination readiness pipeline");
  assert.ok(dashboardTab.includes("totalActiveClassesCount"), "Overview Stage 1 must use totalActiveClassesCount denominator");

  const dutiesTab = read("src/app/(dashboard)/exams/_components/ExamDutiesTab.tsx");
  assert.ok(dutiesTab.includes("autoAssignShiftDuties"), "ExamDutiesTab must wire autoAssignShiftDuties");
  assert.ok(dutiesTab.includes("rotateDutiesByOneRoom"), "ExamDutiesTab must wire rotateDutiesByOneRoom");
  assert.ok(dutiesTab.includes("defaultGuestTeachers"), "ExamDutiesTab must isolate guest duty overrides per exam");

  const seatPlanTab = read("src/app/(dashboard)/exams/_components/SeatPlanTab.tsx");
  assert.ok(seatPlanTab.includes("handleAutoAllocateAllShifts"), "SeatPlanTab must support 1-click all-shifts allocation");
  assert.ok(seatPlanTab.includes("confirmAllShiftsOpen"), "SeatPlanTab must confirm before overwriting all shifts");

  const paperTab = read("src/app/(dashboard)/exams/_components/PaperCheckingTab.tsx");
  assert.ok(paperTab.includes("selectedDistIds"), "PaperCheckingTab must support multi-select batch transitions");

  const recheckSection = read("src/app/(dashboard)/exams/_components/RecheckPapersSection.tsx");
  assert.ok(recheckSection.includes("autoAssignRecheckTeachers"), "RecheckPapersSection must wire autoAssignRecheckTeachers");

  const marksSelectors = read("src/app/(dashboard)/marks/_components/marks-selectors.tsx");
  assert.ok(marksSelectors.includes("subjectCompletionById"), "MarksSelectors must display per-subject completion badges");

  console.log("  [PASS] Phase 2 & 3 Examinations UI, automation & deep-audit invariants verified");
}

console.log("\nALL EXAMINATIONS AUTOMATION ENGINE TESTS PASSED!\n");
