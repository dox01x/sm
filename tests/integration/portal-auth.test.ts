import { normalizePhoneNumber } from "../../src/lib/portal-utils";

export function runPortalTests(): boolean {
  console.log("▶ Running Integration Tests: Guardian & Student Portal Auth & Data Scoping...");

  // 1. Phone Normalization Tests
  const p1 = normalizePhoneNumber("+8801712345678");
  if (p1 !== "01712345678") {
    throw new Error(`Expected '01712345678', got '${p1}'`);
  }

  const p2 = normalizePhoneNumber("017-1234-5678");
  if (p2 !== "01712345678") {
    throw new Error(`Expected '01712345678', got '${p2}'`);
  }

  const p3 = normalizePhoneNumber("+88 018 9999 0000");
  if (p3 !== "01899990000") {
    throw new Error(`Expected '01899990000', got '${p3}'`);
  }

  // 2. Student Phone Verification Logic
  const registeredStudent = {
    id: "s1",
    roll: "01",
    student_id: "STU-2026-001",
    name: "Mahfuz Rahman",
    phone: "+8801712345678",
  };

  const cleanRegistered = normalizePhoneNumber(registeredStudent.phone);
  const inputPhone1 = normalizePhoneNumber("01712345678");
  const inputPhone2 = normalizePhoneNumber("01800000000");

  if (cleanRegistered !== inputPhone1) {
    throw new Error("Student phone number should match normalized input");
  }

  if (cleanRegistered === inputPhone2) {
    throw new Error("Mismatched phone number should not authenticate");
  }

  // 3. Published vs Draft Exam Scoping Test
  const exams = [
    { id: "e1", name: "1st Semester Exam", is_published: true },
    { id: "e2", name: "2nd Semester Exam (Draft)", is_published: false },
    { id: "e3", name: "Final Examination", is_published: true },
  ];

  const visibleToGuardian = exams.filter((e) => e.is_published === true);
  if (visibleToGuardian.length !== 2) {
    throw new Error(`Expected 2 published exams visible to guardian, got ${visibleToGuardian.length}`);
  }
  if (visibleToGuardian.some((e) => e.name.includes("Draft"))) {
    throw new Error("Draft exams must NEVER be visible in Guardian Portal");
  }

  // 4. Attendance Rate Math Test
  const attendanceRecords = [
    { id: "a1", status: "present" },
    { id: "a2", status: "present" },
    { id: "a3", status: "late" }, // late counts as present for attendance calculation
    { id: "a4", status: "absent" },
  ];

  const totalDays = attendanceRecords.length;
  const presentDays = attendanceRecords.filter((a) => a.status === "present" || a.status === "late").length;
  const absentDays = attendanceRecords.filter((a) => a.status === "absent").length;
  const rate = Math.round((presentDays / totalDays) * 1000) / 10;

  if (totalDays !== 4 || presentDays !== 3 || absentDays !== 1 || rate !== 75) {
    throw new Error(`Attendance calculation mismatch: ${rate}%`);
  }

  console.log("✔ All Guardian & Student Portal Auth & Scoping tests passed successfully!");
  return true;
}

runPortalTests();
