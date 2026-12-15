/**
 * Pure domain types and accounting helpers for Exam Paper Rechecking.
 * Shared across PaperCheckingTab, RecheckPapersSection, and unit tests.
 */

export interface PaperClassInfo {
  id: string;
  name: string;
  numeric_value: number | null;
  paper_checking_rate?: number | null;
  paper_recheck_rate?: number | null;
}

export interface PaperSectionInfo {
  id: string;
  name: string;
  class_id: string;
}

export interface PaperSubjectInfo {
  id: string;
  name: string;
  class_id: string;
}

export interface PaperTeacherInfo {
  id: string;
  name: string;
  designation: string;
  phone: string;
  subject_specialty?: string | null;
}

export interface PaperRoutineInfo {
  class_id: string;
  section_id: string;
  subject_id: string;
  teacher_id: string;
}

export interface PaperScheduleInfo {
  id: string;
  class_id: string;
  subject_id: string;
  exam_date: string;
  start_time: string;
  end_time: string;
}

export interface PaperDistributionRecord {
  id: string;
  exam_id: string;
  class_id: string;
  section_id: string | null;
  subject_id: string;
  teacher_id: string;
  recheck_teacher_id?: string | null;
  total_copies: number;
  date_given: string;
  date_returned: string | null;
  date_received_from_hall: string | null;
  date_recheck_given?: string | null;
  date_recheck_returned?: string | null;
  recheck_status?: string | null;
  status: string;
  notes: string | null;
}

export type ResolvedRecheckState = "unassigned" | "pending" | "returned";

export type RecheckStatusFilter = "assigned" | "pending" | "returned" | "unassigned";

export interface RecheckSummaryStats {
  totalSubjects: number;
  totalCopies: number;
  pendingSubjects: number;
  pendingCopies: number;
  returnedSubjects: number;
  returnedCopies: number;
  teacherCount: number;
  classesCovered: number;
  unassignedCount: number;
  unassignedCopies: number;
}

export interface RecheckTeacherItem {
  distributionId: string;
  classId: string;
  sectionId: string | null;
  classLabel: string;
  subjectId: string;
  subjectName: string;
  mainTeacherName: string;
  copies: number;
  dateGiven: string | null;
  dateReturned: string | null;
  state: Exclude<ResolvedRecheckState, "unassigned">;
  isSameAsMainExaminer: boolean;
  notes: string | null;
}

export interface RecheckTeacherSummary {
  teacherId: string;
  teacherName: string;
  designation: string;
  phone: string;
  totalSubjects: number;
  totalCopies: number;
  pendingSubjects: number;
  pendingCopies: number;
  returnedSubjects: number;
  returnedCopies: number;
  earliestDateGiven: string | null;
  latestDateReturned: string | null;
  items: RecheckTeacherItem[];
}

/**
 * Sorts teacher names alphabetically in English (case-insensitive).
 */
function compareTeacherNamesAlphabetically(a: string, b: string): number {
  return (a ?? "").trim().localeCompare((b ?? "").trim(), "en", {
    sensitivity: "base",
    numeric: true,
  });
}

/**
 * Normalizes a date string, treating legacy placeholder "1970-01-01" as empty.
 */
export function normalizePaperDate(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed === "1970-01-01") return null;
  return trimmed;
}

/**
 * Resolves the effective recheck lifecycle state for a distribution row.
 */
export function resolveRecheckState(record: Pick<
  PaperDistributionRecord,
  "recheck_teacher_id" | "date_recheck_returned" | "recheck_status"
>): ResolvedRecheckState {
  if (!record.recheck_teacher_id) return "unassigned";
  const returnedDate = normalizePaperDate(record.date_recheck_returned);
  if (returnedDate || record.recheck_status === "returned") {
    return "returned";
  }
  return "pending";
}

/**
 * Computes institutional KPI counts for the Recheck Papers tab.
 */
export function computeRecheckStats(
  distributions: PaperDistributionRecord[]
): RecheckSummaryStats {
  const realRows = distributions.filter((d) => d.status !== "pending_distribution");
  const assignedTeachers = new Set<string>();
  const assignedClasses = new Set<string>();

  let totalSubjects = 0;
  let totalCopies = 0;
  let pendingSubjects = 0;
  let pendingCopies = 0;
  let returnedSubjects = 0;
  let returnedCopies = 0;
  let unassignedCount = 0;
  let unassignedCopies = 0;

  for (const row of realRows) {
    const copies = Number(row.total_copies) || 0;
    const state = resolveRecheckState(row);

    if (state === "unassigned") {
      unassignedCount += 1;
      unassignedCopies += copies;
      continue;
    }

    totalSubjects += 1;
    totalCopies += copies;
    if (row.recheck_teacher_id) assignedTeachers.add(row.recheck_teacher_id);
    if (row.class_id) assignedClasses.add(row.class_id);

    if (state === "returned") {
      returnedSubjects += 1;
      returnedCopies += copies;
    } else {
      pendingSubjects += 1;
      pendingCopies += copies;
    }
  }

  return {
    totalSubjects,
    totalCopies,
    pendingSubjects,
    pendingCopies,
    returnedSubjects,
    returnedCopies,
    teacherCount: assignedTeachers.size,
    classesCovered: assignedClasses.size,
    unassignedCount,
    unassignedCopies,
  };
}

/**
 * Resolves safe handover and return dates when marking a recheck as returned,
 * ensuring date_recheck_given is never after date_recheck_returned.
 */
export function resolveMarkReturnedDates(
  existingDateGiven: string | null | undefined,
  returnDate: string
): { date_recheck_given: string; date_recheck_returned: string } {
  const cleanGiven = normalizePaperDate(existingDateGiven);
  const safeGiven = !cleanGiven || cleanGiven > returnDate ? returnDate : cleanGiven;
  return {
    date_recheck_given: safeGiven,
    date_recheck_returned: returnDate,
  };
}

/**
 * Filters teacher summaries by teacher, class, status, and search query,
 * recalculating each teacher's subject and copy totals to match the active filter.
 */
export function filterRecheckTeacherSummaries(
  summaries: RecheckTeacherSummary[],
  filters: {
    teacherId?: string;
    classId?: string;
    statusFilter?: RecheckStatusFilter;
    searchQuery?: string;
  }
): RecheckTeacherSummary[] {
  const teacherId = filters.teacherId && filters.teacherId !== "all" ? filters.teacherId : null;
  const classId = filters.classId && filters.classId !== "all" ? filters.classId : null;
  const statusFilter = filters.statusFilter || "assigned";
  const query = (filters.searchQuery || "").trim().toLowerCase();

  let list = summaries;
  if (teacherId) {
    list = list.filter((t) => t.teacherId === teacherId);
  }

  const recomputed = list
    .map((teacher) => {
      const scopedItems = teacher.items.filter((item) => {
        if (classId && item.classId !== classId) return false;
        if (statusFilter === "pending" && item.state !== "pending") return false;
        if (statusFilter === "returned" && item.state !== "returned") return false;
        return true;
      });

      if (scopedItems.length === 0) return null;

      if (query) {
        const teacherMatches =
          teacher.teacherName.toLowerCase().includes(query) ||
          teacher.designation.toLowerCase().includes(query);
        const itemMatches = scopedItems.some(
          (i) =>
            i.classLabel.toLowerCase().includes(query) ||
            i.subjectName.toLowerCase().includes(query) ||
            i.mainTeacherName.toLowerCase().includes(query)
        );
        if (!teacherMatches && !itemMatches) return null;
      }

      const pendingItems = scopedItems.filter((i) => i.state === "pending");
      const returnedItems = scopedItems.filter((i) => i.state === "returned");

      let earliestDateGiven: string | null = null;
      let latestDateReturned: string | null = null;
      for (const item of scopedItems) {
        if (item.dateGiven && (!earliestDateGiven || item.dateGiven < earliestDateGiven)) {
          earliestDateGiven = item.dateGiven;
        }
        if (item.dateReturned && (!latestDateReturned || item.dateReturned > latestDateReturned)) {
          latestDateReturned = item.dateReturned;
        }
      }

      return {
        ...teacher,
        items: scopedItems,
        totalSubjects: scopedItems.length,
        totalCopies: scopedItems.reduce((sum, i) => sum + i.copies, 0),
        pendingSubjects: pendingItems.length,
        pendingCopies: pendingItems.reduce((sum, i) => sum + i.copies, 0),
        returnedSubjects: returnedItems.length,
        returnedCopies: returnedItems.reduce((sum, i) => sum + i.copies, 0),
        earliestDateGiven,
        latestDateReturned,
      };
    })
    .filter((t): t is RecheckTeacherSummary => t !== null);

  return recomputed.sort((a, b) =>
    compareTeacherNamesAlphabetically(a.teacherName, b.teacherName)
  );
}

/**
 * Aggregates assigned recheck records by Recheck Teacher so administrators
 * can inspect total subjects, copies, and pending/returned counts per teacher.
 */
export function buildRecheckTeacherSummaries(
  distributions: PaperDistributionRecord[],
  lookups: {
    classes: PaperClassInfo[];
    sections: PaperSectionInfo[];
    subjects: PaperSubjectInfo[];
    teachers: PaperTeacherInfo[];
  }
): RecheckTeacherSummary[] {
  const classMap = new Map(lookups.classes.map((c) => [c.id, c]));
  const sectionMap = new Map(lookups.sections.map((s) => [s.id, s]));
  const subjectMap = new Map(lookups.subjects.map((s) => [s.id, s]));
  const teacherMap = new Map(lookups.teachers.map((t) => [t.id, t]));

  const summaryMap = new Map<string, RecheckTeacherSummary>();

  for (const row of distributions) {
    if (row.status === "pending_distribution") continue;
    const state = resolveRecheckState(row);
    if (state === "unassigned" || !row.recheck_teacher_id) continue;

    const recheckTeacher = teacherMap.get(row.recheck_teacher_id);
    const mainTeacher = row.teacher_id ? teacherMap.get(row.teacher_id) : undefined;
    const cls = classMap.get(row.class_id);
    const sec = row.section_id ? sectionMap.get(row.section_id) : undefined;
    const subj = subjectMap.get(row.subject_id);

    const classLabel = cls
      ? sec
        ? `${cls.name} - ${sec.name}`
        : cls.name
      : "Unknown Class";
    const subjectName = subj?.name || "Unknown Subject";
    const copies = Number(row.total_copies) || 0;
    const dateGiven = normalizePaperDate(row.date_recheck_given);
    const dateReturned = normalizePaperDate(row.date_recheck_returned);

    if (!summaryMap.has(row.recheck_teacher_id)) {
      summaryMap.set(row.recheck_teacher_id, {
        teacherId: row.recheck_teacher_id,
        teacherName: recheckTeacher?.name || "Unknown Teacher",
        designation: recheckTeacher?.designation || "",
        phone: recheckTeacher?.phone || "",
        totalSubjects: 0,
        totalCopies: 0,
        pendingSubjects: 0,
        pendingCopies: 0,
        returnedSubjects: 0,
        returnedCopies: 0,
        earliestDateGiven: null,
        latestDateReturned: null,
        items: [],
      });
    }

    const entry = summaryMap.get(row.recheck_teacher_id)!;
    entry.totalSubjects += 1;
    entry.totalCopies += copies;
    if (state === "returned") {
      entry.returnedSubjects += 1;
      entry.returnedCopies += copies;
    } else {
      entry.pendingSubjects += 1;
      entry.pendingCopies += copies;
    }

    if (dateGiven && (!entry.earliestDateGiven || dateGiven < entry.earliestDateGiven)) {
      entry.earliestDateGiven = dateGiven;
    }
    if (dateReturned && (!entry.latestDateReturned || dateReturned > entry.latestDateReturned)) {
      entry.latestDateReturned = dateReturned;
    }

    entry.items.push({
      distributionId: row.id,
      classId: row.class_id,
      sectionId: row.section_id,
      classLabel,
      subjectId: row.subject_id,
      subjectName,
      mainTeacherName: mainTeacher?.name || "Unassigned",
      copies,
      dateGiven,
      dateReturned,
      state,
      isSameAsMainExaminer: Boolean(row.teacher_id && row.teacher_id === row.recheck_teacher_id),
      notes: row.notes,
    });
  }

  return Array.from(summaryMap.values())
    .map((summary) => ({
      ...summary,
      items: [...summary.items].sort((a, b) => {
        const clsA = classMap.get(a.classId)?.numeric_value ?? 999;
        const clsB = classMap.get(b.classId)?.numeric_value ?? 999;
        if (clsA !== clsB) return clsA - clsB;
        if (a.classLabel !== b.classLabel) return a.classLabel.localeCompare(b.classLabel);
        return a.subjectName.localeCompare(b.subjectName);
      }),
    }))
    .sort((a, b) =>
      compareTeacherNamesAlphabetically(a.teacherName, b.teacherName)
    );
}
