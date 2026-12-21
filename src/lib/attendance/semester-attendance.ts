/**
 * Canonical Semester Attendance Calculation Engine
 * Resolves exact semester date windows from Exam Routine (exam_schedules / exam_routine_configs)
 * and computes Working Days, Present, and Absent counts from Daily Attendance (attendance_records).
 */

export interface ExamMetaLike {
  id: string;
  exam_type?: string | null;
  term?: number | null;
}

export interface ExamScheduleDateLike {
  exam_id: string;
  class_id?: string | null;
  exam_date?: string | null;
}

export interface ExamRoutineConfigLike {
  exam_id: string;
  dates?: string[] | null;
}

export interface AttendanceRecordLike {
  student_id?: string | null;
  section_id?: string | null;
  att_date?: string | null;
  status?: string | null;
}

export interface SemesterAttendanceWindow {
  startDate: string | null;
  endDate: string | null;
  previousExamEndDate: string | null;
  currentExamEndDate: string | null;
}

export interface StudentAttendanceSummary {
  workingDays: number;
  present: number;
  absent: number;
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const YEAR_RE = /^\d{4}$/;

function isValidIsoDate(value: string | null | undefined): value is string {
  return typeof value === "string" && ISO_DATE_RE.test(value);
}

/**
 * Pure UTC date arithmetic on YYYY-MM-DD strings (no local timezone drift).
 */
export function addDaysIso(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + days));
  const yy = String(dt.getUTCFullYear()).padStart(4, "0");
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

function pickLatestDate(
  dates: string[],
  academicYear?: string | null
): string | null {
  const valid = dates.filter(isValidIsoDate);
  if (valid.length === 0) return null;
  const scoped =
    academicYear && YEAR_RE.test(academicYear)
      ? valid.filter((d) => d.startsWith(`${academicYear}-`))
      : [];
  const pool = scoped.length > 0 ? scoped : valid;
  pool.sort();
  return pool[pool.length - 1] ?? null;
}

/**
 * Resolves the final exam date for a given exam (prioritizing class-specific exam_schedules,
 * then exam-wide exam_schedules, then exam_routine_configs.dates).
 */
export function resolveExamFinalDate(
  examId: string,
  classId: string | null | undefined,
  schedules: ExamScheduleDateLike[] | null | undefined,
  routineConfigs: ExamRoutineConfigLike[] | null | undefined,
  academicYear?: string | null
): string | null {
  const allScheds = schedules || [];

  if (classId) {
    const classDates = allScheds
      .filter((s) => s.exam_id === examId && s.class_id === classId)
      .map((s) => s.exam_date)
      .filter(isValidIsoDate);
    const classMax = pickLatestDate(classDates, academicYear);
    if (classMax) return classMax;
  }

  const examWideDates = allScheds
    .filter((s) => s.exam_id === examId)
    .map((s) => s.exam_date)
    .filter(isValidIsoDate);
  const examWideMax = pickLatestDate(examWideDates, academicYear);
  if (examWideMax) return examWideMax;

  const cfgDates = (routineConfigs || [])
    .filter((c) => c.exam_id === examId)
    .flatMap((c) => (Array.isArray(c.dates) ? c.dates : []))
    .filter(isValidIsoDate);
  return pickLatestDate(cfgDates, academicYear);
}

/**
 * Resolves the inclusive [startDate, endDate] attendance window for an exam or final transcript.
 * Rule: For any semester, start the day after the previous semester ends and end on the
 * final exam day of the current semester (capped at todayDhaka when provided).
 */
export function resolveSemesterAttendanceWindow(params: {
  targetExam?: ExamMetaLike | null;
  isFinal?: boolean;
  exams: ExamMetaLike[];
  schedules?: ExamScheduleDateLike[] | null;
  routineConfigs?: ExamRoutineConfigLike[] | null;
  classId?: string | null;
  academicYear?: string | null;
  todayDhaka?: string | null;
}): SemesterAttendanceWindow {
  const {
    targetExam,
    isFinal = false,
    exams,
    schedules,
    routineConfigs,
    classId,
    academicYear,
    todayDhaka = null,
  } = params;

  const hasYear = Boolean(academicYear && YEAR_RE.test(academicYear));
  const yearStart = hasYear ? `${academicYear}-01-01` : null;
  const yearEnd = hasYear ? `${academicYear}-12-31` : todayDhaka;
  const capEnd = (d: string | null): string | null => {
    const base = d || yearEnd || todayDhaka;
    if (!base) return null;
    if (todayDhaka && base > todayDhaka) return todayDhaka;
    return base;
  };

  const semesterExams = exams
    .filter((e) => e.exam_type === "semester" && typeof e.term === "number")
    .sort((a, b) => (a.term ?? 0) - (b.term ?? 0));

  if (isFinal) {
    let latestEnd: string | null = null;
    for (const sem of semesterExams) {
      const semEnd = resolveExamFinalDate(
        sem.id,
        classId,
        schedules,
        routineConfigs,
        academicYear
      );
      if (semEnd && (!latestEnd || semEnd > latestEnd)) {
        latestEnd = semEnd;
      }
    }
    return {
      startDate: yearStart,
      endDate: capEnd(latestEnd || yearEnd),
      previousExamEndDate: null,
      currentExamEndDate: latestEnd,
    };
  }

  if (
    targetExam &&
    (targetExam.exam_type === "semester" || targetExam.exam_type === "mct") &&
    typeof targetExam.term === "number"
  ) {
    const prevSemesters = semesterExams.filter(
      (e) => (e.term ?? 0) < (targetExam.term as number)
    );
    const prevSem =
      prevSemesters.length > 0
        ? prevSemesters[prevSemesters.length - 1]
        : null;

    const previousExamEndDate = prevSem
      ? resolveExamFinalDate(
          prevSem.id,
          classId,
          schedules,
          routineConfigs,
          academicYear
        )
      : null;
    const currentExamEndDate = resolveExamFinalDate(
      targetExam.id,
      classId,
      schedules,
      routineConfigs,
      academicYear
    );

    let startDate = previousExamEndDate
      ? addDaysIso(previousExamEndDate, 1)
      : yearStart;
    const endDate = capEnd(currentExamEndDate || yearEnd);

    if (startDate && endDate && startDate > endDate && !previousExamEndDate) {
      startDate = yearStart;
    }

    return {
      startDate,
      endDate,
      previousExamEndDate,
      currentExamEndDate,
    };
  }

  const currentExamEndDate = targetExam
    ? resolveExamFinalDate(
        targetExam.id,
        classId,
        schedules,
        routineConfigs,
        academicYear
      )
    : null;

  return {
    startDate: yearStart,
    endDate: capEnd(currentExamEndDate || yearEnd),
    previousExamEndDate: null,
    currentExamEndDate,
  };
}

function normalizeTrackedStatus(raw: string | null | undefined): "P" | "A" | null {
  const s = (raw || "").toUpperCase().trim();
  if (s === "P" || s === "PRESENT" || s === "L" || s === "LATE") return "P";
  if (s === "A" || s === "ABSENT") return "A";
  return null;
}

function isWithinWindow(
  attDate: string | null | undefined,
  window: SemesterAttendanceWindow
): attDate is string {
  if (!isValidIsoDate(attDate)) return false;
  if (window.startDate && attDate < window.startDate) return false;
  if (window.endDate && attDate > window.endDate) return false;
  return true;
}

/**
 * Summarizes attendance per student for a cohort (class or section).
 * Distinct working days are tracked per section key so a section without records
 * is never polluted by another section's recorded days.
 */
export function summarizeCohortAttendance(
  records: AttendanceRecordLike[] | null | undefined,
  studentSectionMap: Map<string, string | null>,
  window: SemesterAttendanceWindow
): Map<string, StudentAttendanceSummary> {
  const sectionDates = new Map<string, Set<string>>();
  const studentDateStatus = new Map<string, Map<string, "P" | "A">>();

  for (const r of records || []) {
    if (!r.student_id || !isWithinWindow(r.att_date, window)) continue;
    const status = normalizeTrackedStatus(r.status);
    if (!status) continue;

    const secKey = studentSectionMap.get(r.student_id) || r.section_id || "__class__";
    let dates = sectionDates.get(secKey);
    if (!dates) {
      dates = new Set<string>();
      sectionDates.set(secKey, dates);
    }
    dates.add(r.att_date);

    let perStudent = studentDateStatus.get(r.student_id);
    if (!perStudent) {
      perStudent = new Map<string, "P" | "A">();
      studentDateStatus.set(r.student_id, perStudent);
    }
    perStudent.set(r.att_date, status);
  }

  const summaries = new Map<string, StudentAttendanceSummary>();
  for (const [studentId, sectionId] of studentSectionMap.entries()) {
    const secKey = sectionId || "__class__";
    const sectionWorkingDays = sectionDates.get(secKey)?.size ?? 0;
    const perStudent = studentDateStatus.get(studentId);
    let present = 0;
    let absent = 0;
    if (perStudent) {
      for (const st of perStudent.values()) {
        if (st === "P") present++;
        else absent++;
      }
    }
    const workingDays = Math.max(sectionWorkingDays, perStudent?.size ?? 0);
    summaries.set(studentId, { workingDays, present, absent });
  }

  return summaries;
}

/**
 * Convenience wrapper for single-student views (result detail page, portal marksheet).
 */
export function summarizeSingleStudentAttendance(
  studentRecords: AttendanceRecordLike[] | null | undefined,
  cohortDateRows: AttendanceRecordLike[] | null | undefined,
  window: SemesterAttendanceWindow
): StudentAttendanceSummary {
  const dateStatus = new Map<string, "P" | "A">();
  for (const r of studentRecords || []) {
    if (!isWithinWindow(r.att_date, window)) continue;
    const status = normalizeTrackedStatus(r.status);
    if (!status) continue;
    dateStatus.set(r.att_date, status);
  }

  let present = 0;
  let absent = 0;
  for (const st of dateStatus.values()) {
    if (st === "P") present++;
    else absent++;
  }

  const workingDateSet = new Set<string>();
  const sourceRows = cohortDateRows && cohortDateRows.length > 0 ? cohortDateRows : studentRecords || [];
  for (const r of sourceRows) {
    if (!isWithinWindow(r.att_date, window)) continue;
    if (!normalizeTrackedStatus(r.status)) continue;
    workingDateSet.add(r.att_date);
  }

  const workingDays = Math.max(workingDateSet.size, dateStatus.size);
  return { workingDays, present, absent };
}
