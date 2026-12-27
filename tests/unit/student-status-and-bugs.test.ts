import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  getStudentStatusMeta,
  isStudentActive,
  normalizeStudentStatus,
  normalizeStudentStatusFilter,
  STUDENT_STATUSES,
} from "../../src/lib/students/status";
import {
  buildMonthCalendarCells,
  getEventDotColor,
  getEventsForDate,
  getEventsForMonth,
  normalizeAttendanceDayStatus,
} from "../../src/components/attendance/attendance-calendar";
import { fetchAcademicCalendarEventsSafe } from "../../src/lib/students/prefetch-profile";
import {
  bulkUpdateStudentStatusSchema,
  saveStudentSchema,
  updateStudentStatusSchema,
} from "../../src/features/students/schema";
import {
  toCoreUpdatePayload,
  toExtendedUpdateFields,
} from "../../src/features/students/mutations";

const rootDir = process.cwd();
const readSrc = (rel: string) => fs.readFileSync(path.join(rootDir, rel), "utf8");

console.log("==============================================================================");
console.log("STUDENT STATUS & REAL-WORLD BUGFIX REGRESSION TESTS");
console.log("==============================================================================\n");

// 1. Enrollment status normalization & metadata
{
  assert.deepEqual(STUDENT_STATUSES, ["active", "inactive", "transferred", "graduated"]);
  assert.equal(normalizeStudentStatus(null), "active");
  assert.equal(normalizeStudentStatus(undefined), "active");
  assert.equal(normalizeStudentStatus(""), "active");
  assert.equal(normalizeStudentStatus("ACTIVE"), "active");
  assert.equal(normalizeStudentStatus(" Inactive "), "inactive");
  assert.equal(normalizeStudentStatus("transferred"), "transferred");
  assert.equal(normalizeStudentStatus("GRADUATED"), "graduated");
  assert.equal(normalizeStudentStatus("unknown"), "active");

  assert.equal(normalizeStudentStatusFilter(undefined), "active");
  assert.equal(normalizeStudentStatusFilter("inactive"), "inactive");
  assert.equal(normalizeStudentStatusFilter("all"), "all");
  assert.equal(normalizeStudentStatusFilter("invalid", "all"), "all");

  assert.equal(isStudentActive("active"), true);
  assert.equal(isStudentActive(null), true);
  assert.equal(isStudentActive("inactive"), false);
  assert.equal(isStudentActive("transferred"), false);
  assert.equal(isStudentActive("graduated"), false);

  assert.equal(getStudentStatusMeta("active").badgeVariant, "success");
  assert.equal(getStudentStatusMeta("inactive").badgeVariant, "warning");
  assert.equal(getStudentStatusMeta("transferred").badgeVariant, "info");
  assert.equal(getStudentStatusMeta("graduated").badgeVariant, "neutral");
  console.log("  [PASS] Enrollment status normalization and metadata invariants");
}

// 2. Schema validation for status & fees_start_month
{
  const validSave = saveStudentSchema.safeParse({
    class_id: "123e4567-e89b-12d3-a456-426614174000",
    section_id: "123e4567-e89b-12d3-a456-426614174001",
    roll: "12",
    name: "Tariqul Islam",
    status: "inactive",
    fees_start_month: "4",
  });
  assert.equal(validSave.success, true);
  if (validSave.success) {
    assert.equal(validSave.data.status, "inactive");
    assert.equal(validSave.data.fees_start_month, 4);
  }

  const defaultSave = saveStudentSchema.safeParse({
    class_id: "123e4567-e89b-12d3-a456-426614174000",
    section_id: "123e4567-e89b-12d3-a456-426614174001",
    roll: "13",
    name: "Sadia Afrin",
  });
  assert.equal(defaultSave.success, true);
  if (defaultSave.success) {
    assert.equal(defaultSave.data.status, "active");
  }

  assert.equal(
    updateStudentStatusSchema.safeParse({
      student_id: "123e4567-e89b-12d3-a456-426614174002",
      status: "inactive",
    }).success,
    true
  );
  assert.equal(
    updateStudentStatusSchema.safeParse({
      student_id: "123e4567-e89b-12d3-a456-426614174002",
      status: "expelled",
    }).success,
    false
  );

  assert.equal(
    bulkUpdateStudentStatusSchema.safeParse({
      student_ids: ["123e4567-e89b-12d3-a456-426614174002"],
      status: "active",
    }).success,
    true
  );
  assert.equal(
    bulkUpdateStudentStatusSchema.safeParse({
      student_ids: [],
      status: "inactive",
    }).success,
    false
  );
  console.log("  [PASS] Zod schemas validate single & bulk student status transitions");
}

// 3. Static regression invariants for /students, /students/[studentId], and StudentProfileSheet
{
  const studentsPage = readSrc("src/app/(dashboard)/students/page.tsx");
  assert.ok(
    studentsPage.includes("normalizeStudentStatusFilter") &&
      studentsPage.includes("nextRollBySection") &&
      studentsPage.includes("statusCounts"),
    "students/page.tsx must compute statusCounts, statusFilter, and server-side nextRollBySection"
  );

  const studentsView = readSrc("src/app/(dashboard)/students/_components/students-view.tsx");
  assert.ok(
    studentsView.includes("Mark inactive") &&
      studentsView.includes("Reactivate") &&
      studentsView.includes("updateStudentStatusAction") &&
      studentsView.includes("bulkUpdateStudentStatusAction") &&
      studentsView.includes("studentProfileCache.delete"),
    "students-view.tsx must expose Active/Inactive filtering, status actions, and cache invalidation"
  );
  assert.equal(
    /<div[^>]*onClick=/s.test(studentsView),
    false,
    "students-view.tsx must never use clickable <div> elements"
  );

  const profileSheet = readSrc("src/components/students/student-profile-sheet.tsx");
  assert.equal(
    profileSheet.includes(">ACTIVE<"),
    false,
    "student-profile-sheet.tsx must not hardcode ACTIVE in printed reports"
  );
  assert.ok(
    profileSheet.includes("printStatusMeta.label.toUpperCase()") &&
      profileSheet.includes("onRequestStatusChange"),
    "student-profile-sheet.tsx must render dynamic enrollment status and status toggle action"
  );

  const studentDetail = readSrc("src/app/(dashboard)/students/[studentId]/page.tsx");
  assert.ok(
    studentDetail.includes("updateStudentStatusAction") &&
      studentDetail.includes("Change enrollment status") &&
      studentDetail.includes("Reactivate student"),
    "students/[studentId]/page.tsx must allow changing enrollment status and reactivating inactive students"
  );

  const attendanceTab = readSrc("src/app/(dashboard)/attendance/_components/attendance-manual-tab.tsx");
  assert.ok(
    attendanceTab.includes("isStudentActive(stu.status)"),
    "attendance-manual-tab.tsx must exclude inactive students without historical records from daily roll call"
  );

  console.log("  [PASS] UI & downstream real-world status invariants verified");
}

// 4. Monthly AttendanceCalendar grid, multi-day academic events & integration invariants
{
  const dec2026 = buildMonthCalendarCells(2026, 12);
  assert.equal(dec2026.length % 7, 0, "Calendar grid must always have complete 7-day rows");
  assert.equal(
    dec2026.filter((c) => c.inCurrentMonth).length,
    31,
    "December 2026 must contain 31 in-month day cells"
  );
  const dec25 = dec2026.find((c) => c.iso === "2026-12-25");
  assert.ok(dec25 && dec25.isFriday, "2026-12-25 must be marked as Friday weekly holiday");

  assert.equal(normalizeAttendanceDayStatus("P"), "present");
  assert.equal(normalizeAttendanceDayStatus("PRESENT"), "present");
  assert.equal(normalizeAttendanceDayStatus("L"), "late");
  assert.equal(normalizeAttendanceDayStatus("A"), "absent");
  assert.equal(normalizeAttendanceDayStatus("LV"), "leave");
  assert.equal(normalizeAttendanceDayStatus("unknown"), null);

  const sampleEvents = [
    {
      id: "ev-1",
      title: "Victory Day Holiday",
      category: "Holiday",
      start_date: "2026-12-16",
      end_date: "2026-12-16",
    },
    {
      id: "ev-2",
      title: "Annual Final Examination",
      category: "Exam",
      start_date: "2026-11-29",
      end_date: "2026-12-03",
    },
    {
      id: "ev-3",
      title: "New Year Orientation",
      category: "Program",
      start_date: "2027-01-02",
      end_date: "2027-01-02",
    },
  ];

  assert.equal(getEventsForDate(sampleEvents, "2026-12-01").length, 1);
  assert.equal(getEventsForDate(sampleEvents, "2026-12-16")[0]?.title, "Victory Day Holiday");
  assert.equal(getEventsForDate(sampleEvents, "2026-12-20").length, 0);
  assert.equal(
    getEventsForMonth(sampleEvents, 2026, 12).length,
    2,
    "Month query must include both in-month events and multi-day events overlapping from previous month"
  );
  assert.equal(getEventDotColor({ category: "Holiday", color: null }), "#dc2626");
  assert.equal(getEventDotColor({ category: "Exam", color: "#3B49DF" }), "#3B49DF");
  assert.equal(getEventDotColor({ category: "Event", color: "javascript:alert(1)" }), "#157A4A");

  const studentDetail = readSrc("src/app/(dashboard)/students/[studentId]/page.tsx");
  const profileSheet = readSrc("src/components/students/student-profile-sheet.tsx");
  const portalAttendance = readSrc("src/app/portal/_components/portal-attendance-tab.tsx");
  const calendarComp = readSrc("src/components/attendance/attendance-calendar.tsx");

  assert.ok(
    studentDetail.includes("<AttendanceCalendar") &&
      profileSheet.includes("<AttendanceCalendar") &&
      portalAttendance.includes("<AttendanceCalendar"),
    "Student detail, quick profile drawer, and Guardian Portal must render AttendanceCalendar"
  );
  assert.equal(
    /<div[^>]*onClick=/s.test(calendarComp),
    false,
    "AttendanceCalendar must not use clickable <div> elements"
  );
  assert.equal(
    /\.limit\([^)]*\)\s*\.catch\(/.test(studentDetail) ||
      /\.limit\([^)]*\)\s*\.catch\(/.test(readSrc("src/lib/students/prefetch-profile.ts")),
    false,
    "Must never call .catch() directly on a Supabase PostgrestFilterBuilder thenable"
  );
  console.log("  [PASS] AttendanceCalendar date math, event ranges & UI integration verified");
}

// 5. Supabase thenable-only (no .catch) compatibility for fetchAcademicCalendarEventsSafe
export const ready = (async () => {
  const thenableBuilder = {
    then(onFulfilled: (v: unknown) => unknown) {
      return Promise.resolve({
        data: [
          {
            id: "ev-thenable",
            title: "Annual Milad",
            category: "Program",
            start_date: "2026-12-20",
            end_date: "2026-12-20",
          },
        ],
        error: null,
      }).then(onFulfilled);
    },
  };
  const fakeSupabase = {
    from: () => ({
      select: () => ({
        order: () => ({
          limit: () => thenableBuilder,
        }),
      }),
    }),
  };
  const loaded = await fetchAcademicCalendarEventsSafe(fakeSupabase as never);
  assert.equal(loaded.length, 1);
  assert.equal(loaded[0]?.title, "Annual Milad");

  const failingSupabase = {
    from: () => ({
      select: () => ({
        order: () => ({
          limit: () => ({
            then(_onFulfilled: unknown, onRejected?: (err: unknown) => unknown) {
              return Promise.reject(new Error("relation does not exist")).then(undefined, onRejected);
            },
          }),
        }),
      }),
    }),
  };
  const fallback = await fetchAcademicCalendarEventsSafe(failingSupabase as never);
  assert.deepEqual(fallback, []);
  console.log("  [PASS] fetchAcademicCalendarEventsSafe safely awaits PromiseLike thenables without .catch()");
})();

// 6. Clearing optional profile fields (father_name, mother_name, etc.) must persist on update
{
  const clearedInput = saveStudentSchema.safeParse({
    id: "123e4567-e89b-12d3-a456-426614174099",
    class_id: "123e4567-e89b-12d3-a456-426614174000",
    section_id: "123e4567-e89b-12d3-a456-426614174001",
    roll: "12",
    name: "Tariqul Islam",
    father_name: "",
    mother_name: "   ",
    father_nid: "",
    mother_nid: "",
    phone: "",
    guardian_email: "  ",
    address: "",
    permanent_address: "",
    blood_group: "",
    date_of_birth: "",
    religion: "",
    nationality: "",
    admission_date: "",
    notes: "",
    residence_type: "non_residential",
    uses_transport: "false",
  });
  assert.equal(clearedInput.success, true, "Clearing optional fields must pass schema validation");
  if (clearedInput.success) {
    const core = toCoreUpdatePayload(clearedInput.data);
    const ext = toExtendedUpdateFields(clearedInput.data);

    assert.equal(core.father_name, "", "Cleared father_name must be written as empty string");
    assert.equal(core.mother_name, "", "Whitespace-cleared mother_name must be written as empty string");
    assert.equal(core.phone, "", "Cleared phone must be written as empty string");
    assert.equal(core.guardian_email, null, "Cleared guardian_email must be written as null");
    assert.equal(core.address, "", "Cleared address must be written as empty string");
    assert.equal(core.blood_group, "", "Cleared blood_group must be written as empty string");
    assert.equal(core.date_of_birth, "", "Cleared date_of_birth must be written as empty string");
    assert.equal(core.dormitory_info, "", "Switching to non_residential must clear dormitory_info");
    assert.equal(core.transport_route, "", "Disabling uses_transport must clear transport_route");
    assert.equal(core.pickup_point, "", "Disabling uses_transport must clear pickup_point");
    assert.equal(core.vehicle_no, "", "Disabling uses_transport must clear vehicle_no");
    assert.equal("photo_url" in core, false, "Omitted photo_url must not overwrite existing photo");

    assert.equal(ext.father_nid, null, "Cleared father_nid must be written as null");
    assert.equal(ext.mother_nid, null, "Cleared mother_nid must be written as null");
    assert.equal(ext.permanent_address, null, "Cleared permanent_address must be written as null");
    assert.equal(ext.religion, null, "Cleared religion must be written as null");
    assert.equal(ext.nationality, null, "Cleared nationality must be written as null");
    assert.equal(ext.admission_date, null, "Cleared admission_date must be written as null");
    assert.equal(ext.notes, null, "Cleared notes must be written as null");
  }

  // Omitted optional fields must stay omitted in partial update payloads
  const partialInput = saveStudentSchema.safeParse({
    class_id: "123e4567-e89b-12d3-a456-426614174000",
    section_id: "123e4567-e89b-12d3-a456-426614174001",
    roll: "12",
    name: "Tariqul Islam",
  });
  assert.equal(partialInput.success, true);
  if (partialInput.success) {
    const core = toCoreUpdatePayload(partialInput.data);
    const ext = toExtendedUpdateFields(partialInput.data);
    assert.equal("father_name" in core, false, "Omitted father_name must not be overwritten");
    assert.equal("mother_name" in core, false, "Omitted mother_name must not be overwritten");
    assert.equal("phone" in core, false, "Omitted phone must not be overwritten");
    assert.equal("father_nid" in ext, false, "Omitted father_nid must not be overwritten");
  }
  console.log("  [PASS] Clearing parent names & optional fields persists while omitted fields stay untouched");
}

console.log("\nALL STUDENT STATUS & BUGFIX REGRESSION TESTS PASSED!\n");
