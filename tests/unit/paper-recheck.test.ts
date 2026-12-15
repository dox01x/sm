import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  normalizePaperDate,
  resolveRecheckState,
  resolveMarkReturnedDates,
  computeRecheckStats,
  buildRecheckTeacherSummaries,
  filterRecheckTeacherSummaries,
  type PaperDistributionRecord,
  type PaperClassInfo,
  type PaperSectionInfo,
  type PaperSubjectInfo,
  type PaperTeacherInfo,
} from "../../src/lib/exams/paper-recheck";

console.log("\n==============================================================================");
console.log("PAPER RECHECK ACCOUNTING & POLICY TESTS");
console.log("==============================================================================\n");

// 1. Date normalization
{
  assert.equal(normalizePaperDate(null), null);
  assert.equal(normalizePaperDate(undefined), null);
  assert.equal(normalizePaperDate(""), null);
  assert.equal(normalizePaperDate("1970-01-01"), null);
  assert.equal(normalizePaperDate("2026-12-07"), "2026-12-07");
  console.log("  [PASS] normalizePaperDate strips empty and 1970-01-01 placeholders");
}

// 2. Recheck state resolution
{
  assert.equal(
    resolveRecheckState({ recheck_teacher_id: null, date_recheck_returned: null, recheck_status: null }),
    "unassigned"
  );
  assert.equal(
    resolveRecheckState({ recheck_teacher_id: "t1", date_recheck_returned: null, recheck_status: "pending" }),
    "pending"
  );
  assert.equal(
    resolveRecheckState({ recheck_teacher_id: "t1", date_recheck_returned: "2026-12-06", recheck_status: "pending" }),
    "returned"
  );
  assert.equal(
    resolveRecheckState({ recheck_teacher_id: "t1", date_recheck_returned: null, recheck_status: "returned" }),
    "returned"
  );
  console.log("  [PASS] resolveRecheckState derives unassigned, pending, and returned states accurately");
}

// 3. Stats & teacher-wise summaries
{
  const classes: PaperClassInfo[] = [
    { id: "c6", name: "Class 6", numeric_value: 6 },
    { id: "c7", name: "Class 7", numeric_value: 7 },
  ];
  const sections: PaperSectionInfo[] = [
    { id: "sA", name: "Section A", class_id: "c6" },
    { id: "sB", name: "Section B", class_id: "c6" },
  ];
  const subjects: PaperSubjectInfo[] = [
    { id: "sub1", name: "Arabic", class_id: "c6" },
    { id: "sub2", name: "Mathematics", class_id: "c6" },
    { id: "sub3", name: "English", class_id: "c7" },
  ];
  const teachers: PaperTeacherInfo[] = [
    { id: "t1", name: "Maulana Rahman", designation: "Senior Teacher", phone: "01711000001" },
    { id: "t2", name: "Ustad Karim", designation: "Assistant Teacher", phone: "01711000002" },
    { id: "t3", name: "Teacher Hasan", designation: "Assistant Teacher", phone: "01711000003" },
  ];

  const distributions: PaperDistributionRecord[] = [
    {
      id: "d1",
      exam_id: "ex1",
      class_id: "c6",
      section_id: "sA",
      subject_id: "sub1",
      teacher_id: "t1",
      recheck_teacher_id: "t2",
      total_copies: 42,
      date_given: "2026-12-01",
      date_returned: "2026-12-03",
      date_received_from_hall: "2026-12-01",
      date_recheck_given: "2026-12-04",
      date_recheck_returned: "2026-12-06",
      recheck_status: "returned",
      status: "returned",
      notes: "Completed on time",
    },
    {
      id: "d2",
      exam_id: "ex1",
      class_id: "c6",
      section_id: "sB",
      subject_id: "sub2",
      teacher_id: "t3",
      recheck_teacher_id: "t2",
      total_copies: 38,
      date_given: "2026-12-01",
      date_returned: "2026-12-04",
      date_received_from_hall: "2026-12-01",
      date_recheck_given: "2026-12-05",
      date_recheck_returned: null,
      recheck_status: "pending",
      status: "returned",
      notes: null,
    },
    {
      id: "d3",
      exam_id: "ex1",
      class_id: "c7",
      section_id: null,
      subject_id: "sub3",
      teacher_id: "t1",
      recheck_teacher_id: "t1",
      total_copies: 30,
      date_given: "2026-12-02",
      date_returned: "2026-12-04",
      date_received_from_hall: "2026-12-02",
      date_recheck_given: "2026-12-06",
      date_recheck_returned: null,
      recheck_status: "pending",
      status: "returned",
      notes: null,
    },
    {
      id: "d4",
      exam_id: "ex1",
      class_id: "c7",
      section_id: null,
      subject_id: "sub3",
      teacher_id: "t3",
      recheck_teacher_id: null,
      total_copies: 25,
      date_given: "2026-12-02",
      date_returned: null,
      date_received_from_hall: "2026-12-02",
      date_recheck_given: null,
      date_recheck_returned: null,
      recheck_status: null,
      status: "pending",
      notes: null,
    },
    {
      id: "virtual||1",
      exam_id: "ex1",
      class_id: "c7",
      section_id: null,
      subject_id: "sub3",
      teacher_id: "",
      recheck_teacher_id: null,
      total_copies: 0,
      date_given: "",
      date_returned: null,
      date_received_from_hall: null,
      status: "pending_distribution",
      notes: null,
    },
  ];

  const stats = computeRecheckStats(distributions);
  assert.equal(stats.totalSubjects, 3);
  assert.equal(stats.totalCopies, 110);
  assert.equal(stats.pendingSubjects, 2);
  assert.equal(stats.pendingCopies, 68);
  assert.equal(stats.returnedSubjects, 1);
  assert.equal(stats.returnedCopies, 42);
  assert.equal(stats.teacherCount, 2);
  assert.equal(stats.classesCovered, 2);
  assert.equal(stats.unassignedCount, 1);
  assert.equal(stats.unassignedCopies, 25);

  const summaries = buildRecheckTeacherSummaries(distributions, {
    classes,
    sections,
    subjects,
    teachers,
  });

  assert.equal(summaries.length, 2);
  // Sorted alphabetically A-Z by teacher name (even though t2 has 2 subjects vs t1's 1)
  assert.equal(summaries[0].teacherId, "t1");
  assert.equal(summaries[0].teacherName, "Maulana Rahman");
  assert.equal(summaries[0].totalSubjects, 1);
  assert.equal(summaries[0].items[0].isSameAsMainExaminer, true);

  assert.equal(summaries[1].teacherId, "t2");
  assert.equal(summaries[1].teacherName, "Ustad Karim");
  assert.equal(summaries[1].totalSubjects, 2);
  assert.equal(summaries[1].totalCopies, 80);
  assert.equal(summaries[1].pendingSubjects, 1);
  assert.equal(summaries[1].returnedSubjects, 1);
  assert.equal(summaries[1].earliestDateGiven, "2026-12-04");
  assert.equal(summaries[1].latestDateReturned, "2026-12-06");
  assert.equal(summaries[1].items[0].classLabel, "Class 6 - Section A");
  assert.equal(summaries[1].items[1].classLabel, "Class 6 - Section B");
  console.log("  [PASS] computeRecheckStats & buildRecheckTeacherSummaries compute exact counts and A-Z teacher order");

  // 3b. Filtered teacher summaries recalculate items & totals consistently and stay sorted A-Z
  const pendingOnly = filterRecheckTeacherSummaries(summaries, { statusFilter: "pending" });
  assert.equal(pendingOnly.length, 2);
  assert.equal(pendingOnly[0].teacherId, "t1");
  assert.equal(pendingOnly[1].teacherId, "t2");
  const t2Pending = pendingOnly.find((t) => t.teacherId === "t2");
  assert.ok(t2Pending);
  assert.equal(t2Pending.totalSubjects, 1);
  assert.equal(t2Pending.totalCopies, 38);
  assert.equal(t2Pending.pendingSubjects, 1);
  assert.equal(t2Pending.returnedSubjects, 0);
  assert.equal(t2Pending.items.length, 1);
  assert.equal(t2Pending.items[0].subjectName, "Mathematics");

  // Case-insensitive alphabetical ordering overrides higher subject count
  const caseSummaries = buildRecheckTeacherSummaries(
    [
      { ...distributions[0], id: "c1", recheck_teacher_id: "tz" },
      { ...distributions[1], id: "c2", recheck_teacher_id: "tz" },
      { ...distributions[2], id: "c3", recheck_teacher_id: "ta" },
    ],
    {
      classes,
      sections,
      subjects,
      teachers: [
        { id: "ta", name: "abdul Aziz", designation: "Assistant Teacher", phone: "01711000010" },
        { id: "tz", name: "Zahirul Islam", designation: "Senior Teacher", phone: "01711000011" },
      ],
    }
  );
  assert.deepEqual(
    caseSummaries.map((s) => s.teacherId),
    ["ta", "tz"]
  );
  assert.deepEqual(
    filterRecheckTeacherSummaries(caseSummaries, { statusFilter: "assigned" }).map((s) => s.teacherId),
    ["ta", "tz"]
  );

  const returnedOnly = filterRecheckTeacherSummaries(summaries, { statusFilter: "returned" });
  assert.equal(returnedOnly.length, 1);
  assert.equal(returnedOnly[0].teacherId, "t2");
  assert.equal(returnedOnly[0].totalSubjects, 1);
  assert.equal(returnedOnly[0].totalCopies, 42);
  assert.equal(returnedOnly[0].pendingSubjects, 0);
  assert.equal(returnedOnly[0].returnedSubjects, 1);
  console.log("  [PASS] filterRecheckTeacherSummaries recalculates items and totals per active status/class filter");

  // 3c. Safe Mark Returned date clamping
  assert.deepEqual(resolveMarkReturnedDates("2026-12-04", "2026-12-07"), {
    date_recheck_given: "2026-12-04",
    date_recheck_returned: "2026-12-07",
  });
  assert.deepEqual(resolveMarkReturnedDates(null, "2026-12-07"), {
    date_recheck_given: "2026-12-07",
    date_recheck_returned: "2026-12-07",
  });
  assert.deepEqual(resolveMarkReturnedDates("1970-01-01", "2026-12-07"), {
    date_recheck_given: "2026-12-07",
    date_recheck_returned: "2026-12-07",
  });
  assert.deepEqual(resolveMarkReturnedDates("2026-12-12", "2026-12-07"), {
    date_recheck_given: "2026-12-07",
    date_recheck_returned: "2026-12-07",
  });
  console.log("  [PASS] resolveMarkReturnedDates clamps missing, placeholder, and future handover dates safely");
}

// 4. Institutional policy static checks (strict English, no window.open, no clickable div/span)
{
  const filesToCheck = [
    "src/lib/exams/paper-recheck.ts",
    "src/app/(dashboard)/exams/_components/RecheckPapersSection.tsx",
    "src/app/(dashboard)/exams/_components/PaperCheckingTab.tsx",
  ];
  const bengaliRegex = /[\u0980-\u09FF]/;

  for (const relPath of filesToCheck) {
    const src = fs.readFileSync(path.join(process.cwd(), relPath), "utf8");
    assert.ok(!bengaliRegex.test(src), `${relPath} must not contain Bengali script`);
    assert.ok(!src.includes("window.open("), `${relPath} must not call window.open() directly`);
    assert.ok(!/<div[^>]*onClick/.test(src), `${relPath} must not use clickable div elements`);
    assert.ok(!/<span[^>]*onClick/.test(src), `${relPath} must not use clickable span elements`);
  }

  const tabSrc = fs.readFileSync(
    path.join(process.cwd(), "src/app/(dashboard)/exams/_components/PaperCheckingTab.tsx"),
    "utf8"
  );
  assert.ok(tabSrc.includes("Recheck Papers"), "PaperCheckingTab must expose Recheck Papers sub-tab");
  assert.ok(tabSrc.includes("<RecheckPapersSection"), "PaperCheckingTab must render RecheckPapersSection");
  console.log("  [PASS] Static institutional policy checks passed (English-only, print preview, semantic controls)");
}
