/**
 * Server-side Merit & Final Result Computation Engine for Certificates.
 * Mirrors /results calculation (including "__final_result__" Annual Combined)
 * and automatically falls back to computing directly from marks when cached
 * rows in `results` have not been materialized yet.
 */

import type {
  Exam,
  ExamSubjectConfig,
  GradingRule,
  Mark,
  SchoolInfo,
  Student,
  Subject,
} from "@/lib/database.types";
import {
  calculateBoardStandardSemesterSummary,
  calculateStudentFinalSummary,
  calculateStudentSemesterSummary,
  calculateSubjectGrade,
  DEFAULT_BOARD_SUBJECT_PAIRS,
  extractSemesterTerms,
  getGradeFromGpa,
  resolveEffectiveExamComponents,
  resolveEffectiveExamSubjectMarks,
  resolveSemesterWeights,
  roundToTwoDecimals,
  sortAndRankStudentResults,
  type StudentRankedResult,
  type StudentSubjectCalculation,
  type SubjectPairConfig,
} from "@/lib/academic-calculator";
import {
  compareStudentRoll,
  deduplicateGradingRules,
  isBoardEvaluationClass,
} from "@/lib/class-normalization";
import { ALL_DEFAULT_GRADING } from "@/lib/constants/exam-defaults";
import { fetchAllPages } from "@/lib/supabase/fetch-all";
import type { PostgrestError } from "@supabase/supabase-js";

export const FINAL_RESULT_ID = "__final_result__";
export const FINAL_RESULT_LABEL = "Final Exam (Annual Combined)";
const STUDENT_CHUNK_SIZE = 200;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyDbClient = { from: (table: string) => any };

export interface EvaluatedMeritEntry {
  student_id: string;
  student_code: string | null;
  student_name: string;
  roll: string;
  gender: string | null;
  father_name: string | null;
  mother_name: string | null;
  class_name: string;
  section_name: string;
  academic_year: string;
  merit_position: number;
  total_marks: number;
  total_full_marks: number;
  percentage: number;
  gpa: number;
  grade: string;
  passed: boolean;
}

interface StudentJoinRow extends Student {
  classes?:
    | { name?: string | null; numeric_value?: number | null }
    | { name?: string | null; numeric_value?: number | null }[]
    | null;
  sections?: { name?: string | null } | { name?: string | null }[] | null;
}

interface StoredResultRow {
  student_id: string;
  exam_id: string;
  academic_year: string | null;
  total_marks: number | null;
  total_full_marks: number | null;
  percentage: number | null;
  gpa: number | null;
  grade: string | null;
}

function getActiveSubjectsForExam(
  classSubjects: Subject[],
  examId: string,
  configs: ExamSubjectConfig[]
): Subject[] {
  const configsForExam = configs.filter((c) => c.exam_id === examId);
  if (configsForExam.length === 0) return classSubjects;
  const configuredIds = new Set(configsForExam.map((c) => c.subject_id));
  const matched = classSubjects.filter((s) => configuredIds.has(s.id));
  return matched.length > 0 ? matched : classSubjects;
}

function isBoardStandardForExam(params: {
  examId: string;
  className: string;
  classNumericValue?: number | null;
  schoolInfo: SchoolInfo | null;
}): boolean {
  const { examId, className, classNumericValue, schoolInfo } = params;
  if (!schoolInfo || schoolInfo.board_evaluation_mode !== "board_standard") return false;
  if (
    !isBoardEvaluationClass(
      className,
      schoolInfo.board_evaluation_classes,
      classNumericValue
    )
  ) {
    return false;
  }
  if (schoolInfo.board_evaluation_exam_scope === "specific") {
    const allowed = schoolInfo.board_evaluation_exam_ids || [];
    return allowed.includes(examId);
  }
  return true;
}

function buildRankedFromMarks(params: {
  exam: Exam;
  exams: Exam[];
  students: StudentJoinRow[];
  subjects: Subject[];
  configs: ExamSubjectConfig[];
  gradingRules: GradingRule[];
  marks: Mark[];
  schoolInfo: SchoolInfo | null;
  className: string;
  classNumericValue?: number | null;
  resolvedYear: string;
  includeAllStudents?: boolean;
  optionalByStudent?: Map<string, Set<string>>;
  hasOptionalAssignments?: boolean;
}): StudentRankedResult[] {
  const {
    exam,
    exams,
    students,
    subjects,
    configs,
    gradingRules,
    marks,
    schoolInfo,
    className,
    classNumericValue,
    resolvedYear,
    includeAllStudents = false,
    optionalByStudent,
    hasOptionalAssignments = false,
  } = params;

  const activeSubjects = getActiveSubjectsForExam(subjects, exam.id, configs);
  if (activeSubjects.length === 0) return [];

  const pairedMct =
    exam.exam_type === "semester"
      ? exams.find((e) => e.exam_type === "mct" && e.term === exam.term)
      : null;

  const configMap = new Map<string, ExamSubjectConfig>();
  for (const c of configs) {
    configMap.set(`${c.exam_id}:${c.subject_id}`, c);
  }

  const directMarkMap = new Map<string, Mark>();
  const mctMarkMap = new Map<string, Mark>();
  const mctSubjectSet = new Set<string>();
  const studentsWithAnyMark = new Set<string>();

  for (const m of marks) {
    if (m.exam_id === exam.id) {
      const key = `${m.student_id}:${m.subject_id}`;
      if (!directMarkMap.has(key)) directMarkMap.set(key, m);
      studentsWithAnyMark.add(m.student_id);
    } else if (pairedMct && m.exam_id === pairedMct.id) {
      const key = `${m.student_id}:${m.subject_id}`;
      if (!mctMarkMap.has(key)) mctMarkMap.set(key, m);
      mctSubjectSet.add(m.subject_id);
      studentsWithAnyMark.add(m.student_id);
    }
  }

  const evaluatedStudents = includeAllStudents
    ? students
    : students.filter((s) => studentsWithAnyMark.has(s.id));
  if (evaluatedStudents.length === 0) return [];

  const useBoard = isBoardStandardForExam({
    examId: exam.id,
    className,
    classNumericValue,
    schoolInfo,
  });
  const boardPairs =
    (schoolInfo?.board_subject_pairs as SubjectPairConfig[] | undefined) ||
    DEFAULT_BOARD_SUBJECT_PAIRS;

  return evaluatedStudents.map((student) => {
    const studentGroup = student.group_name || "None";
    const studentOptSet = optionalByStudent?.get(student.id);
    const applicableSubjects = activeSubjects.filter((s) => {
      if (s.group_name && s.group_name !== "Common" && s.group_name !== studentGroup) {
        return false;
      }
      if (s.is_optional && hasOptionalAssignments) {
        return Boolean(studentOptSet?.has(s.id));
      }
      return true;
    });

    const subjectResults: StudentSubjectCalculation[] = applicableSubjects.map((subject) => {
      const mC = pairedMct ? configMap.get(`${pairedMct.id}:${subject.id}`) : undefined;
      const sC = configMap.get(`${exam.id}:${subject.id}`);
      const hasMctConfig = Boolean(mC && Number(mC.full_marks ?? 0) > 0);
      const isCombinedWithMct = Boolean(
        pairedMct && (hasMctConfig || mctSubjectSet.has(subject.id))
      );

      const effectiveConfig = resolveEffectiveExamSubjectMarks({
        subject,
        exam,
        examConfig: sC,
        pairedMctConfig: mC,
        isCombinedWithMct,
      });
      const wF = effectiveConfig.fullMarks;
      const rawSemFull =
        sC && Number(sC.full_marks) > 0 ? Number(sC.full_marks) : Number(subject.full_marks || 0);
      const componentConfig =
        exam.exam_type !== "mct"
          ? resolveEffectiveExamComponents({
              subject,
              examConfig: sC ?? null,
              effectiveFullMarks: rawSemFull > 0 ? rawSemFull : wF,
            })
          : undefined;

      let wO = 0;
      let mark: Mark | null = null;
      let mctO: number | undefined;
      let semO: number | undefined;

      if (isCombinedWithMct) {
        const mM = mctMarkMap.get(`${student.id}:${subject.id}`);
        const sM = directMarkMap.get(`${student.id}:${subject.id}`);
        mctO = mM?.total ?? 0;
        semO = sM?.total ?? 0;
        const mctW = mC?.weight_percent ?? 100;
        const semW = sC?.weight_percent ?? 100;
        wO = mctO * (mctW / 100) + semO * (semW / 100);
        mark = {
          id: sM?.id ?? "",
          student_id: student.id,
          subject_id: subject.id,
          exam_id: exam.id,
          academic_year: resolvedYear,
          theory: sM?.theory ?? null,
          mcq: sM?.mcq ?? null,
          practical: sM?.practical ?? null,
          total: wO,
          created_at: sM?.created_at ?? "",
        };
      } else {
        mark = directMarkMap.get(`${student.id}:${subject.id}`) || null;
        semO = mark?.total ?? 0;
        wO = semO * (effectiveConfig.weightPercent / 100);
      }

      wO = roundToTwoDecimals(wO);
      const gradeInfo = calculateSubjectGrade(wO, wF, gradingRules, effectiveConfig.passMarks);
      const passedSubject = gradeInfo.isPass && wO >= effectiveConfig.passMarks;

      return {
        subject,
        mark,
        grade: passedSubject ? gradeInfo.grade : "F",
        gradePoint: passedSubject ? gradeInfo.gradePoint : 0,
        effectiveFullMarks: wF,
        effectivePassMarks: effectiveConfig.passMarks,
        weightedObtained: wO,
        weightedFull: wF,
        mctObtained: mctO,
        semesterObtained: semO,
        componentConfig,
      };
    });

    const effectiveSubjects = applicableSubjects.map((subj, idx) => ({
      ...subj,
      full_marks: subjectResults[idx]?.weightedFull ?? subj.full_marks,
    }));

    if (useBoard) {
      return calculateBoardStandardSemesterSummary(
        student,
        subjectResults,
        effectiveSubjects,
        boardPairs,
        gradingRules,
        { enforceComponentPass: Boolean(schoolInfo?.detailed_marks) }
      );
    }
    return calculateStudentSemesterSummary(student, subjectResults, effectiveSubjects);
  });
}

function buildRankedFromStoredResults(
  students: StudentJoinRow[],
  rows: StoredResultRow[]
): StudentRankedResult[] {
  const byStudent = new Map<string, StoredResultRow>();
  for (const r of rows) {
    if (!byStudent.has(r.student_id)) {
      byStudent.set(r.student_id, r);
    }
  }

  const out: StudentRankedResult[] = [];
  for (const student of students) {
    const r = byStudent.get(student.id);
    if (!r) continue;
    const totalMarks = Number(r.total_marks || 0);
    const totalFullMarks = Number(r.total_full_marks || 0);
    const gpa = Number(r.gpa || 0);
    const grade = (r.grade || "").trim() || getGradeFromGpa(gpa);
    const isPassed = grade.toUpperCase() !== "F" && gpa > 0;
    const percentage =
      Number(r.percentage || 0) > 0
        ? Number(r.percentage)
        : totalFullMarks > 0
          ? roundToTwoDecimals((totalMarks / totalFullMarks) * 100)
          : 0;

    out.push({
      student,
      subjects: [],
      totalMarks: roundToTwoDecimals(totalMarks),
      totalFullMarks: roundToTwoDecimals(totalFullMarks),
      percentage: roundToTwoDecimals(percentage),
      baseGpa: roundToTwoDecimals(gpa),
      gpa: roundToTwoDecimals(gpa),
      displayGpa: isPassed ? roundToTwoDecimals(gpa) : 0,
      grade: isPassed ? grade : "F",
      failedSubjectCount: isPassed ? 0 : 1,
      attendanceCount: 0,
      position: 0,
    });
  }
  return out;
}

export async function computeClassExamMeritList(params: {
  db: AnyDbClient;
  examId: string;
  classId: string;
  sectionId?: string | null;
  academicYear?: string | null;
}): Promise<{
  examName: string;
  academicYear: string;
  entries: EvaluatedMeritEntry[];
}> {
  const { db, examId, classId, sectionId, academicYear } = params;

  const [studentsRes, examsRes, subjectsRes, configsRes, gradingRes, schoolRes] =
    await Promise.all([
      fetchAllPages<StudentJoinRow>((from, to) => {
        let q = db
          .from("students")
          .select(
            "id, student_id, name, roll, gender, father_name, mother_name, class_id, section_id, group_name, academic_year, classes(name, numeric_value), sections(name)"
          )
          .eq("class_id", classId)
          .order("id", { ascending: true })
          .range(from, to);
        if (sectionId && sectionId !== "ALL") {
          q = q.eq("section_id", sectionId);
        }
        return q as PromiseLike<{
          data: StudentJoinRow[] | null;
          error: PostgrestError | null;
        }>;
      }),
      db.from("exams").select("id, name, exam_type, term, created_at"),
      db.from("subjects").select("*").eq("class_id", classId),
      fetchAllPages<ExamSubjectConfig>(
        (from, to) =>
          db
            .from("exam_subject_config")
            .select("*")
            .order("id", { ascending: true })
            .range(from, to) as PromiseLike<{
            data: ExamSubjectConfig[] | null;
            error: PostgrestError | null;
          }>
      ),
      fetchAllPages<GradingRule>(
        (from, to) =>
          db
            .from("grading_rules")
            .select("*")
            .order("id", { ascending: true })
            .range(from, to) as PromiseLike<{
            data: GradingRule[] | null;
            error: PostgrestError | null;
          }>
      ),
      db.from("school_info").select("*").limit(1).maybeSingle(),
    ]);

  const students = ((studentsRes.data ?? []) as StudentJoinRow[]).sort((a, b) =>
    compareStudentRoll(a.roll, b.roll)
  );
  const exams = (examsRes.data ?? []) as Exam[];
  const subjects = (subjectsRes.data ?? []) as Subject[];
  const configs = (configsRes.data ?? []) as ExamSubjectConfig[];
  const rawGrading = (gradingRes.data ?? []) as GradingRule[];
  const gradingRules: GradingRule[] =
    rawGrading.length > 0
      ? (deduplicateGradingRules(
          rawGrading as unknown as Array<GradingRule & { marks_category: string }>
        ) as unknown as GradingRule[])
      : (ALL_DEFAULT_GRADING as unknown as GradingRule[]);
  const schoolInfo = (schoolRes.data ?? null) as SchoolInfo | null;

  const targetYear =
    academicYear && academicYear !== "all"
      ? academicYear
      : schoolInfo?.current_academic_year || String(new Date().getFullYear());

  if (students.length === 0) {
    const label =
      examId === FINAL_RESULT_ID
        ? FINAL_RESULT_LABEL
        : exams.find((e) => e.id === examId)?.name || "Examination";
    return { examName: label, academicYear: targetYear, entries: [] };
  }

  const studentIds = students.map((s) => s.id);
  const firstClassRel = Array.isArray(students[0].classes)
    ? students[0].classes[0]
    : students[0].classes;
  const className = firstClassRel?.name || "";
  const classNumericValue = firstClassRel?.numeric_value ?? null;

  // Load optional subject assignments for consistent totalFullMarks & GPA bonus
  const optionalByStudent = new Map<string, Set<string>>();
  let hasOptionalAssignments = false;
  if (subjects.some((s) => s.is_optional)) {
    try {
      const optChunks: string[][] = [];
      for (let i = 0; i < studentIds.length; i += STUDENT_CHUNK_SIZE) {
        optChunks.push(studentIds.slice(i, i + STUDENT_CHUNK_SIZE));
      }
      const optResults = await Promise.all(
        optChunks.map((idChunk) =>
          fetchAllPages<{ student_id: string; subject_id: string }>(
            (from, to) =>
              db
                .from("student_optional_subjects")
                .select("student_id, subject_id")
                .in("student_id", idChunk)
                .eq("academic_year", targetYear)
                .order("id", { ascending: true })
                .range(from, to) as PromiseLike<{
                data: { student_id: string; subject_id: string }[] | null;
                error: PostgrestError | null;
              }>
          )
        )
      );
      for (const res of optResults) {
        for (const row of res.data || []) {
          if (!row.student_id || !row.subject_id) continue;
          hasOptionalAssignments = true;
          let set = optionalByStudent.get(row.student_id);
          if (!set) {
            set = new Set<string>();
            optionalByStudent.set(row.student_id, set);
          }
          set.add(row.subject_id);
        }
      }
    } catch {
      // Optional table may not be migrated yet
    }
  }

  // Helper to fetch stored results with chunking, pagination, and year fallback
  const fetchStoredResults = async (examIds: string[]): Promise<StoredResultRow[]> => {
    if (examIds.length === 0) return [];
    const chunks: string[][] = [];
    for (let i = 0; i < studentIds.length; i += STUDENT_CHUNK_SIZE) {
      chunks.push(studentIds.slice(i, i + STUDENT_CHUNK_SIZE));
    }
    const chunkResults = await Promise.all(
      chunks.map((idChunk) =>
        fetchAllPages<StoredResultRow>(
          (from, to) =>
            db
              .from("results")
              .select(
                "student_id, exam_id, academic_year, total_marks, total_full_marks, percentage, gpa, grade"
              )
              .in("exam_id", examIds)
              .in("student_id", idChunk)
              .order("id", { ascending: true })
              .range(from, to) as PromiseLike<{
              data: StoredResultRow[] | null;
              error: PostgrestError | null;
            }>
        )
      )
    );
    const all: StoredResultRow[] = [];
    for (const res of chunkResults) {
      if (res.data) all.push(...res.data);
    }
    if (academicYear && academicYear !== "all") {
      const hasAnyConcreteYear = all.some((r) => Boolean(r.academic_year));
      if (hasAnyConcreteYear) {
        return all.filter((r) => r.academic_year === academicYear);
      }
    }
    return all;
  };

  // Helper to fetch marks with chunking, pagination (no 1,000-row cap), and year fallback
  const fetchMarks = async (examIds: string[]): Promise<Mark[]> => {
    if (examIds.length === 0) return [];
    const chunks: string[][] = [];
    for (let i = 0; i < studentIds.length; i += STUDENT_CHUNK_SIZE) {
      chunks.push(studentIds.slice(i, i + STUDENT_CHUNK_SIZE));
    }
    const chunkResults = await Promise.all(
      chunks.map((idChunk) =>
        fetchAllPages<Mark>(
          (from, to) =>
            db
              .from("marks")
              .select(
                "id, student_id, subject_id, exam_id, academic_year, theory, mcq, practical, total, created_at"
              )
              .in("exam_id", examIds)
              .in("student_id", idChunk)
              .order("id", { ascending: true })
              .range(from, to) as PromiseLike<{
              data: Mark[] | null;
              error: PostgrestError | null;
            }>
        )
      )
    );
    const all: Mark[] = [];
    for (const res of chunkResults) {
      if (res.data) all.push(...res.data);
    }
    if (academicYear && academicYear !== "all") {
      const hasAnyConcreteYear = all.some((m) => Boolean(m.academic_year));
      if (hasAnyConcreteYear) {
        return all.filter((m) => m.academic_year === academicYear);
      }
    }
    return all;
  };

  let ranked: StudentRankedResult[] = [];
  let examName = "Examination";

  if (examId === FINAL_RESULT_ID) {
    examName = FINAL_RESULT_LABEL;
    const semesterExams = exams
      .filter((e) => e.exam_type === "semester")
      .sort((a, b) => (a.term ?? 99) - (b.term ?? 99));

    // Also include standalone final exam if no semester exams exist
    if (semesterExams.length === 0) {
      const finalNamed = exams.find((e) =>
        (e.name || "").toLowerCase().includes("final")
      );
      if (finalNamed) {
        return computeClassExamMeritList({
          db,
          examId: finalNamed.id,
          classId,
          sectionId,
          academicYear,
        });
      }
      return { examName, academicYear: targetYear, entries: [] };
    }

    const semIds = semesterExams.map((e) => e.id);
    const mctIds = exams.filter((e) => e.exam_type === "mct").map((e) => e.id);

    const [storedSemResults, allMarks] = await Promise.all([
      fetchStoredResults(semIds),
      fetchMarks([...semIds, ...mctIds]),
    ]);

    const semResultsByTerm: Record<number, Record<string, StudentRankedResult>> = {};
    const studentsWithAnySem = new Set<string>();

    const configuredSemesterTerms = extractSemesterTerms(exams);
    const resolvedWeights = resolveSemesterWeights(
      schoolInfo?.semester_weights,
      configuredSemesterTerms
    );

    // Only treat a semester as active when it has positive configured weight AND
    // direct Semester marks (or stored results) exist — never count unheld or 0%-excluded semesters.
    const activeSemesters = semesterExams.filter((sem) => {
      const termNum = sem.term ?? 0;
      if ((resolvedWeights[termNum] ?? 0) <= 0) return false;
      const hasDirectMarks = allMarks.some((m) => m.exam_id === sem.id);
      const hasStored = storedSemResults.some((r) => r.exam_id === sem.id);
      return hasDirectMarks || hasStored;
    });

    for (const sem of activeSemesters) {
      for (const m of allMarks) {
        if (m.exam_id === sem.id) studentsWithAnySem.add(m.student_id);
      }
      for (const r of storedSemResults) {
        if (r.exam_id === sem.id) studentsWithAnySem.add(r.student_id);
      }
    }

    const activeStudents = students.filter((s) => studentsWithAnySem.has(s.id));

    for (const sem of activeSemesters) {
      const termNum = sem.term ?? 0;
      if (!semResultsByTerm[termNum]) semResultsByTerm[termNum] = {};

      const semDirectExists = allMarks.some((m) => m.exam_id === sem.id);
      const semMarks = allMarks.filter(
        (m) =>
          m.exam_id === sem.id ||
          exams.some(
            (e) =>
              e.id === m.exam_id && e.exam_type === "mct" && e.term === sem.term
          )
      );

      let termRanked: StudentRankedResult[] = [];
      if (semDirectExists && subjects.length > 0) {
        // Evaluate ALL activeStudents for every active semester so skipping a term
        // scores 0 for that term instead of dividing by a smaller actualWeightSum.
        termRanked = buildRankedFromMarks({
          exam: sem,
          exams,
          students: activeStudents,
          subjects,
          configs,
          gradingRules,
          marks: semMarks,
          schoolInfo,
          className,
          classNumericValue,
          resolvedYear: targetYear,
          includeAllStudents: true,
          optionalByStudent,
          hasOptionalAssignments,
        });
      }
      if (termRanked.length === 0) {
        const semStored = storedSemResults.filter((r) => r.exam_id === sem.id);
        termRanked = buildRankedFromStoredResults(activeStudents, semStored);
      }

      for (const r of termRanked) {
        semResultsByTerm[termNum][r.student.id] = r;
      }
    }

    const finalSummaries = activeStudents.map((student) => {
      const studentGroup = student.group_name || "None";
      const studentOptSet = optionalByStudent.get(student.id);
      const applicableSubjects = subjects.filter((s) => {
        if (s.group_name && s.group_name !== "Common" && s.group_name !== studentGroup) {
          return false;
        }
        if (s.is_optional && hasOptionalAssignments) {
          return Boolean(studentOptSet?.has(s.id));
        }
        return true;
      });
      const studentSemMap: Record<number, StudentRankedResult | undefined> = {};
      for (const termKey of Object.keys(semResultsByTerm)) {
        const t = Number(termKey);
        if (Number.isInteger(t) && t > 0) {
          studentSemMap[t] = semResultsByTerm[t]?.[student.id];
        }
      }
      return calculateStudentFinalSummary(
        student,
        applicableSubjects,
        studentSemMap,
        resolvedWeights
      );
    });

    ranked = sortAndRankStudentResults(finalSummaries, true);
  } else {
    const targetExam = exams.find((e) => e.id === examId);
    examName = targetExam?.name || "Examination";

    const pairedMct =
      targetExam?.exam_type === "semester"
        ? exams.find((e) => e.exam_type === "mct" && e.term === targetExam.term)
        : null;

    const storedRows = await fetchStoredResults([examId]);
    let rawSummaries = buildRankedFromStoredResults(students, storedRows);

    if (rawSummaries.length === 0 && targetExam && subjects.length > 0) {
      const markExamIds = pairedMct ? [examId, pairedMct.id] : [examId];
      const fetchedMarks = await fetchMarks(markExamIds);
      rawSummaries = buildRankedFromMarks({
        exam: targetExam,
        exams,
        students,
        subjects,
        configs,
        gradingRules,
        marks: fetchedMarks,
        schoolInfo,
        className,
        classNumericValue,
        resolvedYear: targetYear,
        optionalByStudent,
        hasOptionalAssignments,
      });
    }

    ranked = sortAndRankStudentResults(rawSummaries);
  }

  const studentById = new Map(students.map((s) => [s.id, s]));

  const entries: EvaluatedMeritEntry[] = ranked.map((r, index) => {
    const stu = studentById.get(r.student.id);
    const clsRel = stu ? (Array.isArray(stu.classes) ? stu.classes[0] : stu.classes) : null;
    const secRel = stu ? (Array.isArray(stu.sections) ? stu.sections[0] : stu.sections) : null;
    const resolvedGrade = r.grade || getGradeFromGpa(r.displayGpa);
    const isPassed =
      resolvedGrade.toUpperCase() !== "F" &&
      r.displayGpa > 0 &&
      (r.failedSubjectCount ?? 0) === 0;
    const resolvedPos =
      typeof r.position === "number" && r.position > 0 ? r.position : index + 1;

    return {
      student_id: r.student.id,
      student_code: stu?.student_id || null,
      student_name: stu?.name || r.student.name,
      roll: stu?.roll || r.student.roll || "",
      gender: stu?.gender || null,
      father_name: stu?.father_name || null,
      mother_name: stu?.mother_name || null,
      class_name: clsRel?.name || className,
      section_name: secRel?.name || "",
      academic_year: targetYear,
      merit_position: resolvedPos,
      total_marks: roundToTwoDecimals(r.totalMarks),
      total_full_marks: roundToTwoDecimals(r.totalFullMarks),
      percentage: roundToTwoDecimals(r.percentage),
      gpa: roundToTwoDecimals(r.displayGpa),
      grade: resolvedGrade,
      passed: isPassed,
    };
  });

  return {
    examName,
    academicYear: targetYear,
    entries,
  };
}
