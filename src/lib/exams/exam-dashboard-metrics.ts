import {
  filterDisplayClasses,
  sortClassesByGrade,
} from "@/lib/class-normalization";
import { isStudentActive } from "@/lib/students/status";

export interface ExamDashboardClassRow {
  id: string;
  name: string;
  numeric_value: number | null;
}

export interface ExamDashboardSubjectRow {
  id: string;
  name: string;
  class_id: string;
  group_name: string | null;
}

export interface ExamDashboardStudentRow {
  id: string;
  class_id: string;
  section_id: string;
  group_name: string | null;
  status?: string | null;
}

export interface ExamDashboardConfigRow {
  id: string;
  exam_id: string;
  subject_id: string;
  full_marks: number;
  weight_percent: number;
}

export interface ExamDashboardMarkRow {
  id: string;
  student_id: string;
  subject_id: string;
  exam_id: string;
  academic_year: string;
  total: number;
}

export interface ExamDashboardResultRow {
  id: string;
  student_id: string;
  exam_id: string;
  academic_year: string;
  total_marks: number;
  gpa: number;
  grade: string;
}

export interface ExamDashboardScheduleRow {
  id: string;
  exam_id: string;
  class_id: string;
  subject_id: string;
  exam_date: string;
  start_time: string | null;
  end_time: string | null;
}

export interface ExamDashboardPayload {
  currentAcademicYear: string;
  classes: ExamDashboardClassRow[];
  subjects: ExamDashboardSubjectRow[];
  students: ExamDashboardStudentRow[];
  configs: ExamDashboardConfigRow[];
  marks: ExamDashboardMarkRow[];
  results: ExamDashboardResultRow[];
  schedules: ExamDashboardScheduleRow[];
  seatPlansCount: number;
  dutiesCount: number;
  paperDistCount: number;
  paperReturnedCount: number;
}

export interface SubjectProgressItem {
  subjectId: string;
  subjectName: string;
  groupName: string | null;
  enteredCount: number;
  expectedCount: number;
  pct: number;
  status: "Complete" | "Partial" | "Pending" | "No Students";
}

export interface ClassTrackerGroup {
  classId: string;
  className: string;
  studentCount: number;
  completedSubjects: number;
  totalSubjects: number;
  pendingSubjects: number;
  enteredMarks: number;
  expectedMarks: number;
  completionPct: number;
  status: "Complete" | "In progress" | "Not started";
  subjects: SubjectProgressItem[];
}

export type ReadinessStageId =
  | "config"
  | "schedule"
  | "seatPlan"
  | "duties"
  | "papers"
  | "publish";

export interface ReadinessStage {
  id: ReadinessStageId;
  label: string;
  detail: string;
  done: boolean;
  partial: boolean;
  tab?: string;
  href?: string;
}

export interface ScheduleSlotSummary {
  id: string;
  examDate: string;
  startTime: string;
  endTime: string;
  classId: string;
  className: string;
  subjectName: string;
}

export interface ScheduleDayGroup {
  date: string;
  isToday: boolean;
  slots: ScheduleSlotSummary[];
}

export interface ScheduleFocusSummary {
  mode: "today" | "upcoming" | "past" | "none";
  totalDates: number;
  totalSlots: number;
  days: ScheduleDayGroup[];
}

export const GRADE_ORDER = ["A+", "A", "A-", "B", "C", "D", "F"] as const;
export type GradeKey = (typeof GRADE_ORDER)[number];

// Semantic academic palette: Indigo distinction, green high pass, neutral mid pass, amber borderline, red fail
export const GRADE_COLORS: Record<GradeKey, string> = {
  "A+": "var(--chart-1)",
  A: "var(--chart-3)",
  "A-": "var(--chart-2)",
  B: "var(--chart-7)",
  C: "var(--chart-8)",
  D: "var(--chart-4)",
  F: "var(--chart-5)",
};

export interface GradeDistributionItem {
  grade: GradeKey;
  count: number;
  sharePct: number;
  color: string;
}

export interface ClassResultSummary {
  classId: string;
  className: string;
  gradedCount: number;
  passedCount: number;
  failCount: number;
  aPlusCount: number;
  passRate: number;
  avgGpa: number;
}

export interface ComputedExamDashboard {
  currentAcademicYear: string;
  resolvedAcademicYear: string;
  totalExaminees: number;
  configuredSubjectsCount: number;
  configuredClassesCount: number;
  totalActiveClassesCount: number;
  totalEnteredMarks: number;
  totalExpectedMarks: number;
  marksProgressPct: number;
  totalSubjectsCount: number;
  completedSubjectsCount: number;
  pendingSubjectsCount: number;
  scheduledPapersCount: number;
  scheduledDatesCount: number;
  seatPlansCount: number;
  dutiesCount: number;
  paperDistCount: number;
  paperReturnedCount: number;
  paperReturnPct: number;
  hasResults: boolean;
  resultsCount: number;
  passedCount: number;
  failCount: number;
  aPlusCount: number;
  passRate: number;
  avgGpa: number;
  gradeDistribution: GradeDistributionItem[];
  classGroups: ClassTrackerGroup[];
  classResultSummaries: ClassResultSummary[];
  stages: ReadinessStage[];
  completedStagesCount: number;
  nextStage: ReadinessStage | null;
  scheduleFocus: ScheduleFocusSummary;
}

export function selectYearRows<T extends { academic_year: string }>(
  rows: T[],
  preferredYear: string
): { rows: T[]; resolvedYear: string } {
  if (rows.length === 0) return { rows: [], resolvedYear: preferredYear };
  const matched = rows.filter((r) => r.academic_year === preferredYear);
  if (matched.length > 0) {
    return { rows: matched, resolvedYear: preferredYear };
  }
  const years = Array.from(
    new Set(rows.map((r) => r.academic_year).filter(Boolean))
  ).sort((a, b) => b.localeCompare(a));
  const latestYear = years[0] || preferredYear;
  return {
    rows: latestYear ? rows.filter((r) => r.academic_year === latestYear) : rows,
    resolvedYear: latestYear,
  };
}

function resolveGradeFromRow(row: { grade: string; gpa: number }): GradeKey {
  const normalizedGrade = (row.grade || "").trim().toUpperCase();
  if (GRADE_ORDER.includes(normalizedGrade as GradeKey)) {
    return normalizedGrade as GradeKey;
  }
  const gpaVal = Number(row.gpa || 0);
  if (gpaVal >= 5.0) return "A+";
  if (gpaVal >= 4.0) return "A";
  if (gpaVal >= 3.5) return "A-";
  if (gpaVal >= 3.0) return "B";
  if (gpaVal >= 2.0) return "C";
  if (gpaVal >= 1.0) return "D";
  return "F";
}

function parseTimeToMinutes(raw: string): number {
  if (!raw) return Number.MAX_SAFE_INTEGER;
  const [hStr, mStr] = raw.trim().split(":");
  const h = Number(hStr);
  const m = Number(mStr ?? 0);
  if (!Number.isFinite(h) || !Number.isFinite(m)) {
    return Number.MAX_SAFE_INTEGER;
  }
  return h * 60 + m;
}

function buildScheduleFocus(
  schedules: ExamDashboardScheduleRow[],
  classNameById: Map<string, string>,
  classRankById: Map<string, number>,
  subjectNameById: Map<string, string>,
  todayIso: string
): ScheduleFocusSummary {
  if (schedules.length === 0) {
    return { mode: "none", totalDates: 0, totalSlots: 0, days: [] };
  }

  const byDate = new Map<string, ScheduleSlotSummary[]>();
  for (const row of schedules) {
    const date = (row.exam_date || "").trim().slice(0, 10);
    if (!date) continue;
    const list = byDate.get(date) || [];
    list.push({
      id: row.id,
      examDate: date,
      startTime: row.start_time || "",
      endTime: row.end_time || "",
      classId: row.class_id,
      className: classNameById.get(row.class_id) || "Class",
      subjectName: subjectNameById.get(row.subject_id) || "Subject",
    });
    byDate.set(date, list);
  }

  const sortedDates = Array.from(byDate.keys()).sort((a, b) =>
    a.localeCompare(b)
  );
  if (sortedDates.length === 0) {
    return { mode: "none", totalDates: 0, totalSlots: 0, days: [] };
  }

  let mode: ScheduleFocusSummary["mode"];
  let selectedDates: string[];

  if (byDate.has(todayIso)) {
    mode = "today";
    const nextAfterToday = sortedDates.find((d) => d > todayIso);
    selectedDates = nextAfterToday ? [todayIso, nextAfterToday] : [todayIso];
  } else {
    const upcomingDates = sortedDates.filter((d) => d > todayIso);
    if (upcomingDates.length > 0) {
      mode = "upcoming";
      selectedDates = upcomingDates.slice(0, 2);
    } else {
      mode = "past";
      selectedDates = sortedDates.slice(-2).reverse();
    }
  }

  const days: ScheduleDayGroup[] = selectedDates.map((date) => {
    const slots = [...(byDate.get(date) || [])].sort((a, b) => {
      const timeDiff =
        parseTimeToMinutes(a.startTime) - parseTimeToMinutes(b.startTime);
      if (timeDiff !== 0) return timeDiff;
      const rankA = classRankById.get(a.classId) ?? Number.MAX_SAFE_INTEGER;
      const rankB = classRankById.get(b.classId) ?? Number.MAX_SAFE_INTEGER;
      if (rankA !== rankB) return rankA - rankB;
      return a.className.localeCompare(b.className);
    });
    return {
      date,
      isToday: date === todayIso,
      slots,
    };
  });

  return {
    mode,
    totalDates: sortedDates.length,
    totalSlots: schedules.length,
    days,
  };
}

export function computeExamDashboardMetrics(
  data: ExamDashboardPayload,
  options: {
    activeExamId: string;
    isPublished: boolean;
    todayIso: string;
  }
): ComputedExamDashboard {
  const { activeExamId, isPublished, todayIso } = options;

  const { rows: scopedMarks, resolvedYear: marksResolvedYear } = selectYearRows(
    data.marks,
    data.currentAcademicYear
  );
  // Align results to marks' academic year whenever marks exist so dashboards never mix years
  const targetResultsYear =
    scopedMarks.length > 0 ? marksResolvedYear : data.currentAcademicYear;
  const { rows: scopedResults, resolvedYear: resultsResolvedYear } =
    selectYearRows(data.results, targetResultsYear);
  const resolvedAcademicYear =
    scopedMarks.length > 0 ? marksResolvedYear : resultsResolvedYear;

  const examParticipantIds = new Set<string>();
  const markKeys = new Set<string>();
  const markedSubjectIds = new Set<string>();
  for (const m of scopedMarks) {
    examParticipantIds.add(m.student_id);
    markKeys.add(`${m.student_id}::${m.subject_id}`);
    markedSubjectIds.add(m.subject_id);
  }
  for (const r of scopedResults) {
    examParticipantIds.add(r.student_id);
  }

  // Exclude inactive/transferred students from live cohorts unless they already have marks/results in this exam
  const studentCountByClassId = new Map<string, number>();
  const studentsByClassId = new Map<string, ExamDashboardStudentRow[]>();
  const studentClassById = new Map<string, string>();
  for (const s of data.students) {
    if (!s.class_id) continue;
    studentClassById.set(s.id, s.class_id);
    const eligibleForExam =
      isStudentActive(s.status) || examParticipantIds.has(s.id);
    if (!eligibleForExam) continue;

    studentCountByClassId.set(
      s.class_id,
      (studentCountByClassId.get(s.class_id) ?? 0) + 1
    );
    const list = studentsByClassId.get(s.class_id) || [];
    list.push(s);
    studentsByClassId.set(s.class_id, list);
  }

  const displayClasses = sortClassesByGrade(
    filterDisplayClasses(data.classes, studentCountByClassId)
  );
  const allSortedClasses = sortClassesByGrade(data.classes);

  const classNameById = new Map<string, string>();
  const classRankById = new Map<string, number>();
  allSortedClasses.forEach((cls, idx) => {
    classNameById.set(cls.id, cls.name);
    classRankById.set(cls.id, idx);
  });

  const subjectById = new Map<string, ExamDashboardSubjectRow>();
  const subjectNameById = new Map<string, string>();
  const subjectsByClassId = new Map<string, ExamDashboardSubjectRow[]>();
  for (const subj of data.subjects) {
    subjectById.set(subj.id, subj);
    subjectNameById.set(subj.id, subj.name);
    const list = subjectsByClassId.get(subj.class_id) || [];
    list.push(subj);
    subjectsByClassId.set(subj.class_id, list);
  }

  const configuredSubjectIds = new Set(data.configs.map((c) => c.subject_id));
  const hasExamConfigs = configuredSubjectIds.size > 0;

  const classGroups: ClassTrackerGroup[] = [];
  let totalExaminees = 0;
  let totalEnteredMarks = 0;
  let totalExpectedMarks = 0;
  let totalActiveClassesCount = 0;

  for (const cls of displayClasses) {
    const classStudents = studentsByClassId.get(cls.id) || [];
    const classSubjects = subjectsByClassId.get(cls.id) || [];
    if (classStudents.length > 0 && classSubjects.length > 0) {
      totalActiveClassesCount++;
    }

    const configuredForClass = classSubjects.filter((s) =>
      configuredSubjectIds.has(s.id)
    );
    const hasMarksForClass = classSubjects.some((s) =>
      markedSubjectIds.has(s.id)
    );

    let trackedSubjects: ExamDashboardSubjectRow[] = [];
    if (configuredForClass.length > 0) {
      trackedSubjects = configuredForClass;
    } else if (!hasExamConfigs || hasMarksForClass) {
      trackedSubjects = classSubjects;
    }

    if (classStudents.length === 0 || trackedSubjects.length === 0) {
      continue;
    }

    totalExaminees += classStudents.length;

    let classEnteredMarks = 0;
    let classExpectedMarks = 0;

    const subjectItems: SubjectProgressItem[] = trackedSubjects.map((subj) => {
      const normGroup = (subj.group_name || "").trim();
      const isGroupSpecific =
        Boolean(normGroup) &&
        normGroup.toLowerCase() !== "common" &&
        normGroup.toLowerCase() !== "none";
      const targetCohort = isGroupSpecific
        ? classStudents.filter(
            (st) =>
              (st.group_name || "").trim().toLowerCase() ===
              normGroup.toLowerCase()
          )
        : classStudents;

      const expectedCount = targetCohort.length;
      let enteredCount = 0;
      for (const st of targetCohort) {
        if (markKeys.has(`${st.id}::${subj.id}`)) {
          enteredCount++;
        }
      }

      const effectiveExpected =
        expectedCount > 0 ? expectedCount : enteredCount > 0 ? enteredCount : 0;

      totalEnteredMarks += enteredCount;
      totalExpectedMarks += effectiveExpected;
      classEnteredMarks += enteredCount;
      classExpectedMarks += effectiveExpected;

      const pct =
        effectiveExpected > 0
          ? Math.min(100, Math.round((enteredCount / effectiveExpected) * 100))
          : 0;

      let status: SubjectProgressItem["status"] = "Pending";
      if (effectiveExpected === 0) {
        status = "No Students";
      } else if (enteredCount >= effectiveExpected) {
        status = "Complete";
      } else if (enteredCount > 0) {
        status = "Partial";
      }

      return {
        subjectId: subj.id,
        subjectName: subj.name,
        groupName: isGroupSpecific ? normGroup : null,
        enteredCount,
        expectedCount: effectiveExpected,
        pct,
        status,
      };
    });

    const activeSubjects = subjectItems.filter(
      (s) => s.expectedCount > 0 || s.enteredCount > 0
    );
    const completedSubjects = activeSubjects.filter(
      (s) => s.status === "Complete"
    ).length;
    const totalSubjects = activeSubjects.length;
    const pendingSubjects = Math.max(0, totalSubjects - completedSubjects);
    const completionPct =
      classExpectedMarks > 0
        ? Math.min(
            100,
            Math.round((classEnteredMarks / classExpectedMarks) * 100)
          )
        : 0;

    const classStatus: ClassTrackerGroup["status"] =
      totalSubjects > 0 && completedSubjects >= totalSubjects
        ? "Complete"
        : classEnteredMarks > 0
          ? "In progress"
          : "Not started";

    classGroups.push({
      classId: cls.id,
      className: cls.name,
      studentCount: classStudents.length,
      completedSubjects,
      totalSubjects,
      pendingSubjects,
      enteredMarks: classEnteredMarks,
      expectedMarks: classExpectedMarks,
      completionPct,
      status: classStatus,
      subjects: subjectItems,
    });
  }

  const marksProgressPct =
    totalExpectedMarks > 0
      ? Math.min(100, Math.round((totalEnteredMarks / totalExpectedMarks) * 100))
      : 0;

  const resultByStudent = new Map<string, ExamDashboardResultRow>();
  for (const r of scopedResults) {
    if (!resultByStudent.has(r.student_id)) {
      resultByStudent.set(r.student_id, r);
    }
  }
  const dedupedResults = Array.from(resultByStudent.values());
  const hasResults = dedupedResults.length > 0;

  let passedCount = 0;
  let failCount = 0;
  let aPlusCount = 0;
  let gpaSum = 0;
  const gradeCounts: Record<GradeKey, number> = {
    "A+": 0,
    A: 0,
    "A-": 0,
    B: 0,
    C: 0,
    D: 0,
    F: 0,
  };

  const classResultAcc = new Map<
    string,
    {
      gradedCount: number;
      passedCount: number;
      failCount: number;
      aPlusCount: number;
      gpaSum: number;
    }
  >();

  for (const r of dedupedResults) {
    const resolvedGrade = resolveGradeFromRow(r);
    const gpaVal = Number(r.gpa || 0);
    gradeCounts[resolvedGrade]++;
    const isPass = resolvedGrade !== "F";
    if (isPass) passedCount++;
    else failCount++;
    if (resolvedGrade === "A+") aPlusCount++;
    gpaSum += gpaVal;

    const clsId = studentClassById.get(r.student_id);
    if (clsId) {
      const bucket = classResultAcc.get(clsId) || {
        gradedCount: 0,
        passedCount: 0,
        failCount: 0,
        aPlusCount: 0,
        gpaSum: 0,
      };
      bucket.gradedCount++;
      if (isPass) bucket.passedCount++;
      else bucket.failCount++;
      if (resolvedGrade === "A+") bucket.aPlusCount++;
      bucket.gpaSum += gpaVal;
      classResultAcc.set(clsId, bucket);
    }
  }

  const passRate = hasResults
    ? Math.round((passedCount / dedupedResults.length) * 1000) / 10
    : 0;
  const avgGpa = hasResults ? gpaSum / dedupedResults.length : 0;

  const gradeDistribution: GradeDistributionItem[] = GRADE_ORDER.map(
    (grade) => {
      const count = gradeCounts[grade];
      const sharePct = hasResults
        ? Math.round((count / dedupedResults.length) * 1000) / 10
        : 0;
      return {
        grade,
        count,
        sharePct,
        color: GRADE_COLORS[grade],
      };
    }
  );

  const classResultSummaries: ClassResultSummary[] = [];
  for (const cls of displayClasses) {
    const bucket = classResultAcc.get(cls.id);
    if (!bucket || bucket.gradedCount === 0) continue;
    classResultSummaries.push({
      classId: cls.id,
      className: cls.name,
      gradedCount: bucket.gradedCount,
      passedCount: bucket.passedCount,
      failCount: bucket.failCount,
      aPlusCount: bucket.aPlusCount,
      passRate: Math.round((bucket.passedCount / bucket.gradedCount) * 1000) / 10,
      avgGpa: bucket.gpaSum / bucket.gradedCount,
    });
  }

  const totalSubjectsCount = classGroups.reduce(
    (sum, g) => sum + g.totalSubjects,
    0
  );
  const completedSubjectsCount = classGroups.reduce(
    (sum, g) => sum + g.completedSubjects,
    0
  );
  const pendingSubjectsCount = Math.max(
    0,
    totalSubjectsCount - completedSubjectsCount
  );

  const configuredClassesSet = new Set<string>();
  for (const cfg of data.configs) {
    const clsId = subjectById.get(cfg.subject_id)?.class_id;
    if (clsId) configuredClassesSet.add(clsId);
  }
  const configuredClassesCount = configuredClassesSet.size;
  const totalClassCount =
    totalActiveClassesCount || classGroups.length || data.classes.length;

  const scheduleFocus = buildScheduleFocus(
    data.schedules,
    classNameById,
    classRankById,
    subjectNameById,
    todayIso
  );

  const scheduledDatesCount = scheduleFocus.totalDates;
  const scheduledSlotsCount = scheduleFocus.totalSlots;
  const paperReturnPct =
    data.paperDistCount > 0
      ? Math.min(
          100,
          Math.round((data.paperReturnedCount / data.paperDistCount) * 100)
        )
      : 0;

  const encodedId = encodeURIComponent(activeExamId);
  const publishStageDetail = isPublished
    ? "Published live"
    : marksProgressPct >= 100
      ? hasResults
        ? "Ready to publish"
        : "Ready to process"
      : `${marksProgressPct}% marks entered`;

  // Route to /results first when marks are 100% entered but finalized results do not exist yet
  const publishStageHref = isPublished
    ? `/results/publish?examId=${encodedId}`
    : marksProgressPct >= 100
      ? hasResults
        ? `/results/publish?examId=${encodedId}`
        : `/results?examId=${encodedId}`
      : `/marks?examId=${encodedId}`;

  const stages: ReadinessStage[] = [
    {
      id: "config",
      label: "Subjects & marks",
      detail:
        configuredClassesCount > 0
          ? `${configuredClassesCount}/${totalClassCount} classes`
          : "Using defaults",
      done:
        totalClassCount > 0 &&
        configuredClassesCount > 0 &&
        configuredClassesCount >= totalClassCount,
      partial:
        configuredClassesCount > 0 && configuredClassesCount < totalClassCount,
      tab: "subjectConfig",
    },
    {
      id: "schedule",
      label: "Exam schedule",
      detail:
        scheduledDatesCount > 0
          ? `${scheduledDatesCount} date${scheduledDatesCount === 1 ? "" : "s"} · ${scheduledSlotsCount} slot${scheduledSlotsCount === 1 ? "" : "s"}`
          : "Not scheduled",
      done: scheduledDatesCount > 0,
      partial: false,
      tab: "schedule",
    },
    {
      id: "seatPlan",
      label: "Seat plan",
      detail:
        data.seatPlansCount > 0
          ? `${data.seatPlansCount} room block${data.seatPlansCount === 1 ? "" : "s"}`
          : "Not allocated",
      done: data.seatPlansCount > 0,
      partial: false,
      tab: "seatPlan",
    },
    {
      id: "duties",
      label: "Exam duty",
      detail:
        data.dutiesCount > 0
          ? `${data.dutiesCount} assignment${data.dutiesCount === 1 ? "" : "s"}`
          : "Unassigned",
      done: data.dutiesCount > 0,
      partial: false,
      tab: "examDuties",
    },
    {
      id: "papers",
      label: "Paper checking",
      detail:
        data.paperDistCount > 0
          ? `${data.paperReturnedCount}/${data.paperDistCount} returned`
          : "Not distributed",
      done:
        data.paperDistCount > 0 &&
        data.paperReturnedCount >= data.paperDistCount &&
        (scheduledSlotsCount === 0 ||
          data.paperDistCount >= scheduledSlotsCount),
      partial:
        data.paperDistCount > 0 &&
        (data.paperReturnedCount < data.paperDistCount ||
          (scheduledSlotsCount > 0 &&
            data.paperDistCount < scheduledSlotsCount)),
      tab: "paperChecking",
    },
    {
      id: "publish",
      label: "Marks & publish",
      detail: publishStageDetail,
      done: isPublished,
      partial: !isPublished && (marksProgressPct > 0 || hasResults),
      href: publishStageHref,
    },
  ];

  const completedStagesCount = stages.filter((s) => s.done).length;
  const nextStage = stages.find((s) => !s.done) ?? null;

  return {
    currentAcademicYear: data.currentAcademicYear,
    resolvedAcademicYear,
    totalExaminees,
    configuredSubjectsCount: data.configs.length,
    configuredClassesCount,
    totalActiveClassesCount,
    totalEnteredMarks,
    totalExpectedMarks,
    marksProgressPct,
    totalSubjectsCount,
    completedSubjectsCount,
    pendingSubjectsCount,
    scheduledPapersCount: scheduledSlotsCount,
    scheduledDatesCount,
    seatPlansCount: data.seatPlansCount,
    dutiesCount: data.dutiesCount,
    paperDistCount: data.paperDistCount,
    paperReturnedCount: data.paperReturnedCount,
    paperReturnPct,
    hasResults,
    resultsCount: dedupedResults.length,
    passedCount,
    failCount,
    aPlusCount,
    passRate,
    avgGpa,
    gradeDistribution,
    classGroups,
    classResultSummaries,
    stages,
    completedStagesCount,
    nextStage,
    scheduleFocus,
  };
}
