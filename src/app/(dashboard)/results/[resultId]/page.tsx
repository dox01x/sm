"use client";

import { Suspense, use, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AlertCircle, ArrowLeft, GraduationCap, Printer, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { PostgrestError } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";
import { fetchAllPages } from "@/lib/supabase/fetch-all";
import { getDhakaDateString } from "@/lib/date-utils";
import { generateDocumentCode } from "@/lib/document-codes";
import {
  resolveSemesterAttendanceWindow,
  summarizeSingleStudentAttendance,
  type AttendanceRecordLike,
  type ExamRoutineConfigLike,
  type ExamScheduleDateLike,
} from "@/lib/attendance/semester-attendance";
import {
  EXAM_SUBJECT_CONFIG_COLUMNS,
  EXAM_SUBJECT_CONFIG_LEGACY_COLUMNS,
  SUBJECT_COLUMNS,
} from "@/lib/supabase/select-columns";
import type { Exam, ExamSubjectConfig, GradingRule, Mark, SchoolInfo, Student, Subject } from "@/lib/database.types";
import { getCachedExams, getCachedGradingRules, getCachedSchoolInfo } from "@/lib/cache/master-data-cache";
import { isBoardEvaluationClass } from "@/lib/class-normalization";
import {
  calculateBoardStandardSemesterSummary,
  calculateSubjectGrade,
  DEFAULT_BOARD_SUBJECT_PAIRS,
  getGradeFromGpa,
  resolveEffectiveExamComponents,
  resolveEffectiveExamSubjectMarks,
  type BoardComponentKey,
  type EffectiveExamComponents,
  type PairedSubjectGroup,
  type StudentSubjectCalculation,
  type SubjectPairConfig,
} from "@/lib/academic-calculator";
import { ALL_DEFAULT_GRADING } from "@/lib/constants/exam-defaults";
import { printHtml } from "@/lib/print-utils";
import type { MarksheetSubjectRow, SchoolInfo as PrintSchoolInfo } from "@/lib/print-document-builder";

interface StudentWithClassSection {
  id: string;
  student_id: string | null;
  class_id: string | null;
  section_id: string | null;
  name: string;
  roll: string;
  father_name: string | null;
  mother_name: string | null;
  date_of_birth?: string | null;
  group_name?: string | null;
  photo_url?: string | null;
  classes: { name: string; numeric_value?: number | null } | null;
  sections: { name: string } | null;
}

interface MarkWithRelations {
  id: string;
  student_id: string;
  subject_id: string;
  exam_id: string;
  academic_year: string;
  theory: number | null;
  mcq: number | null;
  practical: number | null;
  total: number;
  created_at: string;
  subjects: {
    name: string;
    full_marks: number;
    pass_marks: number;
    is_optional: boolean;
  } | null;
  exams: {
    id: string;
    name: string;
    exam_type: string;
    term: number | null;
    created_at: string;
  } | null;
}

interface ExamCohortOption {
  key: string;
  examId: string;
  examName: string;
  examType: string;
  term: number | null;
  academicYear: string;
  createdAt: string;
}

function ResultDetailContent({ resultId }: { resultId: string }) {
  const searchParams = useSearchParams();
  const requestedExamId = searchParams.get("examId");
  const requestedYear = searchParams.get("year");

  const [student, setStudent] = useState<StudentWithClassSection | null>(null);
  const [marks, setMarks] = useState<MarkWithRelations[]>([]);
  const [classSubjects, setClassSubjects] = useState<Subject[]>([]);
  const [studentOptionalAssignments, setStudentOptionalAssignments] = useState<Array<{ subject_id: string; academic_year: string }>>([]);
  const [classHasAnyOptionalAssignments, setClassHasAnyOptionalAssignments] = useState<Set<string>>(new Set());
  const [examAttendanceMap, setExamAttendanceMap] = useState<Map<string, "absent" | "expelled">>(new Map());
  const [examConfigs, setExamConfigs] = useState<ExamSubjectConfig[]>([]);
  const [schoolInfo, setSchoolInfo] = useState<SchoolInfo | null>(null);
  const [gradingRules, setGradingRules] = useState<GradingRule[]>([]);
  const [allExams, setAllExams] = useState<Exam[]>([]);
  const [selectedCohortKey, setSelectedCohortKey] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [retryKey, setRetryKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    async function loadResult() {
      try {
        setLoading(true);
        setLoadError(null);
        const supabase = createClient();
        const [{ data: st, error: stErr }, sData, gData, eData] = await Promise.all([
          supabase
            .from("students")
            .select("id, student_id, class_id, section_id, name, roll, father_name, mother_name, date_of_birth, group_name, photo_url, classes(name, numeric_value), sections(name)")
            .eq("id", resultId)
            .maybeSingle(),
          getCachedSchoolInfo(),
          getCachedGradingRules(),
          getCachedExams(),
        ]);

        if (cancelled) return;
        if (stErr) {
          setLoadError(stErr.message || "Failed to load student record.");
          return;
        }
        if (sData) setSchoolInfo(sData);
        if (gData) setGradingRules(gData);
        if (eData) setAllExams(eData);

        if (st) {
          setStudent(st as unknown as StudentWithClassSection);
          const studentClassId = (st as { class_id?: string | null }).class_id || null;

          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const untypedDb = supabase as unknown as { from: (t: string) => any };
          const [marksRes, classSubsRes, optRes, classOptProbeRes, examAttRes] = await Promise.all([
            fetchAllPages<MarkWithRelations>((from, to) =>
              supabase
                .from("marks")
                .select(
                  "id, student_id, subject_id, exam_id, academic_year, theory, mcq, practical, total, created_at, subjects(name, full_marks, pass_marks, is_optional), exams(id, name, exam_type, term, created_at)"
                )
                .eq("student_id", resultId)
                .order("created_at", { ascending: false })
                .order("id", { ascending: true })
                .range(from, to) as unknown as PromiseLike<{
                  data: MarkWithRelations[] | null;
                  error: PostgrestError | null;
                }>
            ),
            studentClassId
              ? supabase
                  .from("subjects")
                  .select(SUBJECT_COLUMNS)
                  .eq("class_id", studentClassId)
                  .order("name")
              : Promise.resolve({ data: [], error: null }),
            untypedDb
              .from("student_optional_subjects")
              .select("subject_id, academic_year")
              .eq("student_id", resultId),
            studentClassId
              ? fetchAllPages<{ academic_year?: string }>((from, to) =>
                  untypedDb
                    .from("student_optional_subjects")
                    .select("academic_year, students!inner(class_id)")
                    .eq("students.class_id", studentClassId)
                    .order("id", { ascending: true })
                    .range(from, to)
                )
              : Promise.resolve({ data: [], error: null }),
            fetchAllPages<{ exam_id: string; subject_id: string; status: string }>((from, to) =>
              untypedDb
                .from("exam_attendance")
                .select("exam_id, subject_id, status")
                .eq("student_id", resultId)
                .in("status", ["absent", "expelled"])
                .order("id", { ascending: true })
                .range(from, to)
            ),
          ]);

          if (cancelled) return;
          if (marksRes.error) {
            setLoadError(marksRes.error.message || "Failed to load student marks.");
            return;
          }

          const markRows = (marksRes.data || []) as unknown as MarkWithRelations[];
          const loadedClassSubs = (classSubsRes.error ? [] : classSubsRes.data || []) as Subject[];
          const loadedOptRows = (optRes.error ? [] : optRes.data || []) as Array<{
            subject_id: string;
            academic_year: string;
          }>;
          const classOptYears = new Set<string>(
            ((classOptProbeRes.error ? [] : classOptProbeRes.data || []) as Array<{ academic_year?: string }>)
              .map((r) => r.academic_year)
              .filter((y): y is string => Boolean(y))
          );
          const loadedAttMap = new Map<string, "absent" | "expelled">();
          if (!examAttRes.error && examAttRes.data) {
            for (const row of examAttRes.data) {
              if (row.exam_id && row.subject_id && (row.status === "absent" || row.status === "expelled")) {
                loadedAttMap.set(`${row.exam_id}::${row.subject_id}`, row.status);
              }
            }
          }

          // Include both exams present in marks AND paired MCT exams so missing MCT marks still evaluate combined configs
          const examIdSet = new Set<string>(markRows.map((row) => row.exam_id).filter(Boolean));
          if (requestedExamId) examIdSet.add(requestedExamId);
          const requestedExamObj = requestedExamId
            ? (eData || []).find((e) => e.id === requestedExamId) ?? null
            : null;
          for (const ex of eData || []) {
            if (ex.exam_type === "mct" && ex.term != null) {
              const hasMatchingSem =
                markRows.some(
                  (r) => r.exams?.exam_type === "semester" && r.exams?.term === ex.term
                ) ||
                Boolean(
                  requestedExamObj &&
                    requestedExamObj.exam_type === "semester" &&
                    requestedExamObj.term === ex.term
                );
              if (hasMatchingSem) examIdSet.add(ex.id);
            }
          }
          const uniqueExamIds = Array.from(examIdSet);
          const classSubjectIds = loadedClassSubs.map((s) => s.id);

          let cfgRows: ExamSubjectConfig[] = [];
          if (uniqueExamIds.length > 0) {
            const fetchCfgs = async (cols: string) =>
              fetchAllPages<ExamSubjectConfig>((from, to) => {
                let q = supabase
                  .from("exam_subject_config")
                  .select(cols)
                  .in("exam_id", uniqueExamIds)
                  .order("id", { ascending: true })
                  .range(from, to);
                if (classSubjectIds.length > 0) {
                  q = q.in("subject_id", classSubjectIds);
                }
                return q as unknown as PromiseLike<{
                  data: ExamSubjectConfig[] | null;
                  error: PostgrestError | null;
                }>;
              });

            const primaryCfgs = await fetchCfgs(EXAM_SUBJECT_CONFIG_COLUMNS);
            const resolvedCfgs = primaryCfgs.error
              ? await fetchCfgs(EXAM_SUBJECT_CONFIG_LEGACY_COLUMNS)
              : primaryCfgs;
            if (cancelled) return;
            if (resolvedCfgs.error) {
              setLoadError(resolvedCfgs.error.message || "Failed to load exam subject configuration.");
              return;
            }
            cfgRows = (resolvedCfgs.data || []) as unknown as ExamSubjectConfig[];
          }

          if (!cancelled) {
            setMarks(markRows);
            setClassSubjects(loadedClassSubs);
            setStudentOptionalAssignments(loadedOptRows);
            setClassHasAnyOptionalAssignments(classOptYears);
            setExamAttendanceMap(loadedAttMap);
            setExamConfigs(cfgRows);
          }
        }
      } catch (err: unknown) {
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : "Failed to load result details.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void loadResult();
    return () => {
      cancelled = true;
    };
  }, [resultId, retryKey, requestedExamId]);

  const availableCohorts = useMemo<ExamCohortOption[]>(() => {
    const map = new Map<string, ExamCohortOption>();
    for (const m of marks) {
      if (!m.exam_id) continue;
      const year = m.academic_year || schoolInfo?.current_academic_year || String(new Date().getFullYear());
      const key = `${m.exam_id}::${year}`;
      if (!map.has(key)) {
        map.set(key, {
          key,
          examId: m.exam_id,
          examName: m.exams?.name || "Academic Examination",
          examType: m.exams?.exam_type || "standalone",
          term: m.exams?.term ?? null,
          academicYear: year,
          createdAt: m.exams?.created_at || m.created_at || "",
        });
      }
    }
    if (requestedExamId) {
      const targetYear =
        requestedYear ||
        schoolInfo?.current_academic_year ||
        String(new Date().getFullYear());
      const reqKey = `${requestedExamId}::${targetYear}`;
      if (!map.has(reqKey)) {
        const reqExam = allExams.find((e) => e.id === requestedExamId);
        if (reqExam) {
          map.set(reqKey, {
            key: reqKey,
            examId: reqExam.id,
            examName: reqExam.name,
            examType: reqExam.exam_type || "standalone",
            term: reqExam.term ?? null,
            academicYear: targetYear,
            createdAt: reqExam.created_at || "",
          });
        }
      }
    }
    return Array.from(map.values()).sort((a, b) => {
      const yearCmp = b.academicYear.localeCompare(a.academicYear);
      if (yearCmp !== 0) return yearCmp;
      return b.createdAt.localeCompare(a.createdAt);
    });
  }, [marks, allExams, requestedExamId, requestedYear, schoolInfo?.current_academic_year]);

  const effectiveCohortKey = useMemo(() => {
    if (selectedCohortKey && availableCohorts.some((c) => c.key === selectedCohortKey)) {
      return selectedCohortKey;
    }
    if (requestedExamId) {
      const exactMatch = availableCohorts.find(
        (c) =>
          c.examId === requestedExamId &&
          (!requestedYear || c.academicYear === requestedYear)
      );
      if (exactMatch) return exactMatch.key;
    }
    if (schoolInfo?.current_academic_year) {
      const currentYearMatch = availableCohorts.find(
        (c) => c.academicYear === schoolInfo.current_academic_year
      );
      if (currentYearMatch) return currentYearMatch.key;
    }
    return availableCohorts[0]?.key || "";
  }, [selectedCohortKey, availableCohorts, requestedExamId, requestedYear, schoolInfo]);

  const activeCohort = useMemo(
    () => availableCohorts.find((c) => c.key === effectiveCohortKey) || null,
    [availableCohorts, effectiveCohortKey]
  );

  const filteredMarks = useMemo(() => {
    if (!activeCohort) return marks;
    return marks.filter(
      (m) =>
        m.exam_id === activeCohort.examId &&
        (m.academic_year || schoolInfo?.current_academic_year || String(new Date().getFullYear())) ===
          activeCohort.academicYear
    );
  }, [marks, activeCohort, schoolInfo?.current_academic_year]);

  const activeRules = useMemo(
    () =>
      gradingRules.length > 0
        ? gradingRules
        : (ALL_DEFAULT_GRADING as unknown as GradingRule[]),
    [gradingRules]
  );

  const examConfigMap = useMemo(() => {
    const map = new Map<string, ExamSubjectConfig>();
    for (const cfg of examConfigs) {
      map.set(`${cfg.exam_id}::${cfg.subject_id}`, cfg);
    }
    return map;
  }, [examConfigs]);

  const pairedMctMarksBySubject = useMemo(() => {
    const map = new Map<string, MarkWithRelations>();
    if (!activeCohort || activeCohort.examType !== "semester" || activeCohort.term == null) {
      return map;
    }
    for (const m of marks) {
      const mYear = m.academic_year || schoolInfo?.current_academic_year || String(new Date().getFullYear());
      if (
        m.exams?.exam_type === "mct" &&
        m.exams?.term === activeCohort.term &&
        mYear === activeCohort.academicYear &&
        !map.has(m.subject_id)
      ) {
        map.set(m.subject_id, m);
      }
    }
    return map;
  }, [marks, activeCohort, schoolInfo?.current_academic_year]);

  const pairedMctExam = useMemo(() => {
    if (!activeCohort || activeCohort.examType !== "semester" || activeCohort.term == null) {
      return null;
    }
    return (
      allExams.find(
        (e) => e.exam_type === "mct" && e.term === activeCohort.term
      ) ?? null
    );
  }, [allExams, activeCohort]);

  const computedSubjects = useMemo(() => {
    const markBySubjectId = new Map<string, MarkWithRelations>();
    for (const m of filteredMarks) {
      if (!markBySubjectId.has(m.subject_id)) {
        markBySubjectId.set(m.subject_id, m);
      }
    }

    // Build full applicable subject roster (including unentered mandatory subjects so absent subjects aren't omitted)
    const studentGroup = student?.group_name || "None";
    const cohortYear = activeCohort?.academicYear || schoolInfo?.current_academic_year || "";
    const hasYearOptScope = classHasAnyOptionalAssignments.has(cohortYear);
    const studentOptSet = new Set(
      studentOptionalAssignments
        .filter((a) => a.academic_year === cohortYear)
        .map((a) => a.subject_id)
    );

    const examConfigsForCohort = activeCohort
      ? examConfigs.filter((c) => c.exam_id === activeCohort.examId)
      : [];
    const configuredSubIds = new Set(examConfigsForCohort.map((c) => c.subject_id));

    const scopedClassSubjects = classSubjects.filter((s) => {
      if (configuredSubIds.size > 0 && !configuredSubIds.has(s.id)) {
        return false;
      }
      if (s.group_name && s.group_name !== "Common" && s.group_name !== studentGroup) {
        return false;
      }
      if (s.is_optional && hasYearOptScope) {
        return studentOptSet.has(s.id);
      }
      return true;
    });

    const subjectOrder: Array<{
      id: string;
      name: string;
      full_marks: number;
      pass_marks: number;
      is_optional: boolean;
    }> =
      scopedClassSubjects.length > 0
        ? scopedClassSubjects.map((s) => ({
            id: s.id,
            name: s.name,
            full_marks: s.full_marks,
            pass_marks: s.pass_marks,
            is_optional: Boolean(s.is_optional),
          }))
        : filteredMarks.map((m) => ({
            id: m.subject_id,
            name: m.subjects?.name || "Subject",
            full_marks: Number(m.subjects?.full_marks ?? 0),
            pass_marks: Number(m.subjects?.pass_marks ?? 0),
            is_optional: Boolean(m.subjects?.is_optional),
          }));

    return subjectOrder.map((sub) => {
      const m = markBySubjectId.get(sub.id) || null;
      const examIdForCfg = activeCohort?.examId || m?.exam_id || "";
      const cfg = examConfigMap.get(`${examIdForCfg}::${sub.id}`) || null;
      const mctMark = pairedMctMarksBySubject.get(sub.id) || null;
      const mctExamId = mctMark?.exam_id || pairedMctExam?.id || "";
      const mctCfg = mctExamId ? examConfigMap.get(`${mctExamId}::${sub.id}`) || null : null;
      const hasMctConfig = Boolean(mctCfg && Number(mctCfg.full_marks ?? 0) > 0);
      const isCombinedWithMct = Boolean(
        activeCohort?.examType === "semester" && (mctMark || hasMctConfig)
      );
      const rawFullMarks = Number(sub.full_marks ?? 0);
      const rawPassMarks = Number(sub.pass_marks ?? 0);
      const hasConfiguredFullMarks =
        rawFullMarks > 0 || (cfg !== null && Number(cfg.full_marks) > 0);
      const fullSubObj = classSubjects.find((cs) => cs.id === sub.id) || null;
      const effective = resolveEffectiveExamSubjectMarks({
        subject: {
          full_marks: rawFullMarks,
          pass_marks: rawPassMarks,
        },
        exam: activeCohort
          ? { exam_type: activeCohort.examType as "mct" | "semester" | "final" }
          : m?.exams
            ? { exam_type: m.exams.exam_type as "mct" | "semester" | "final" }
            : null,
        examConfig: cfg,
        pairedMctConfig: mctCfg,
        isCombinedWithMct,
      });
      const resolvedComponentFullMarks =
        cfg && Number(cfg.full_marks) > 0
          ? Number(cfg.full_marks)
          : fullSubObj && Number(fullSubObj.full_marks) > 0
            ? Number(fullSubObj.full_marks)
            : rawFullMarks > 0
              ? rawFullMarks
              : effective.fullMarks > 0
                ? effective.fullMarks
                : undefined;
      const componentConfig: EffectiveExamComponents | undefined =
        activeCohort?.examType !== "mct"
          ? resolveEffectiveExamComponents({
              subject: fullSubObj ?? { full_marks: rawFullMarks },
              examConfig: cfg,
              effectiveFullMarks: resolvedComponentFullMarks,
            })
          : undefined;
      const fullMarks = hasConfiguredFullMarks ? effective.fullMarks : 0;
      const passMarks = hasConfiguredFullMarks ? effective.passMarks : 0;
      const attStatus = examIdForCfg
        ? examAttendanceMap.get(`${examIdForCfg}::${sub.id}`)
        : undefined;
      const isAbsentOrExpelled = attStatus === "absent" || attStatus === "expelled";
      const rawSemesterTotal = isAbsentOrExpelled ? 0 : Number(m?.total ?? 0);
      let obtainedMarks = rawSemesterTotal;
      if (isAbsentOrExpelled) {
        obtainedMarks = 0;
      } else if (isCombinedWithMct) {
        const mctW = mctCfg?.weight_percent ?? 100;
        const semW = cfg?.weight_percent ?? 100;
        const mctTotal = Number(mctMark?.total ?? 0);
        obtainedMarks = Math.round(((mctTotal * (mctW / 100)) + (obtainedMarks * (semW / 100))) * 100 + 0.0001) / 100;
      } else {
        obtainedMarks = Math.round(obtainedMarks * (effective.weightPercent / 100) * 100 + 0.0001) / 100;
      }
      const gradeRes =
        fullMarks > 0
          ? calculateSubjectGrade(obtainedMarks, fullMarks, activeRules, passMarks)
          : { grade: "—", gradePoint: 0, isPass: false, percentage: 0 };
      const isPassed = !isAbsentOrExpelled && fullMarks > 0 && gradeRes.isPass && obtainedMarks >= passMarks;

      const syntheticRaw: MarkWithRelations = m ?? {
        id: "",
        student_id: resultId,
        subject_id: sub.id,
        exam_id: examIdForCfg,
        academic_year: cohortYear,
        theory: null,
        mcq: null,
        practical: null,
        total: 0,
        created_at: "",
        subjects: {
          name: sub.name,
          full_marks: sub.full_marks,
          pass_marks: sub.pass_marks,
          is_optional: sub.is_optional,
        },
        exams: activeCohort
          ? {
              id: activeCohort.examId,
              name: activeCohort.examName,
              exam_type: activeCohort.examType,
              term: activeCohort.term,
              created_at: activeCohort.createdAt,
            }
          : null,
      };

      return {
        raw: syntheticRaw,
        subjectId: sub.id,
        subjectName: sub.name,
        fullMarks,
        passMarks,
        obtainedMarks,
        mctObtained: isCombinedWithMct && !isAbsentOrExpelled ? Number(mctMark?.total ?? 0) : null,
        semesterObtained: isCombinedWithMct ? rawSemesterTotal : null,
        rawPaperObtained: rawSemesterTotal,
        theory: isAbsentOrExpelled ? null : (m?.theory ?? null),
        mcq: isAbsentOrExpelled ? null : (m?.mcq ?? null),
        practical: isAbsentOrExpelled ? null : (m?.practical ?? null),
        componentConfig,
        isAbsentOrExpelled,
        grade: fullMarks > 0 ? (isPassed ? gradeRes.grade : "F") : "—",
        gradePoint: fullMarks > 0 ? (isPassed ? gradeRes.gradePoint : 0) : 0,
        isPassed,
        isOptional: sub.is_optional,
        percentage: gradeRes.percentage,
      };
    });
  }, [
    filteredMarks,
    classSubjects,
    student?.group_name,
    activeCohort,
    schoolInfo?.current_academic_year,
    classHasAnyOptionalAssignments,
    studentOptionalAssignments,
    examConfigs,
    examConfigMap,
    activeRules,
    pairedMctMarksBySubject,
    pairedMctExam,
    examAttendanceMap,
    resultId,
  ]);

  const hasAnyCombinedMct = useMemo(
    () => computedSubjects.some((s) => s.mctObtained !== null),
    [computedSubjects]
  );

  const isBoardStandardActive = useMemo(() => {
    if (!schoolInfo || schoolInfo.board_evaluation_mode !== "board_standard") return false;
    if (!student?.classes?.name || !activeCohort) return false;
    const classMatches = isBoardEvaluationClass(
      student.classes.name,
      schoolInfo.board_evaluation_classes,
      student.classes.numeric_value
    );
    if (!classMatches) return false;
    if (schoolInfo.board_evaluation_exam_scope === "specific") {
      const allowedExamIds = schoolInfo.board_evaluation_exam_ids || [];
      return allowedExamIds.includes(activeCohort.examId);
    }
    return true;
  }, [schoolInfo, student, activeCohort]);

  const boardSummary = useMemo(() => {
    if (!isBoardStandardActive || !student || computedSubjects.length === 0) return null;

    const applicableSubjects: Subject[] = computedSubjects.map((s) => ({
      id: s.subjectId,
      class_id: student.class_id || "",
      name: s.subjectName,
      full_marks: s.fullMarks,
      pass_marks: s.passMarks,
      has_theory: s.componentConfig?.hasTheory ?? s.theory !== null,
      has_mcq: s.componentConfig?.hasMcq ?? s.mcq !== null,
      has_practical: s.componentConfig?.hasPractical ?? s.practical !== null,
      theory_marks: s.componentConfig?.theoryMarks ?? 0,
      mcq_marks: s.componentConfig?.mcqMarks ?? 0,
      practical_marks: s.componentConfig?.practicalMarks ?? 0,
      is_optional: s.isOptional,
      group_name: student.group_name || null,
      created_at: "",
    }));

    const subjectCalcs: StudentSubjectCalculation[] = computedSubjects.map((s, idx) => ({
      subject: applicableSubjects[idx],
      mark: {
        id: s.raw.id,
        student_id: s.raw.student_id,
        subject_id: s.raw.subject_id,
        exam_id: s.raw.exam_id,
        academic_year: s.raw.academic_year,
        theory: s.theory,
        mcq: s.mcq,
        practical: s.practical,
        total: s.obtainedMarks,
        created_at: s.raw.created_at,
      } as Mark,
      grade: s.grade,
      gradePoint: s.gradePoint,
      effectiveFullMarks: s.fullMarks,
      effectivePassMarks: s.passMarks,
      weightedObtained: s.obtainedMarks,
      weightedFull: s.fullMarks,
      semesterObtained: s.rawPaperObtained,
      componentConfig: s.componentConfig,
      isAbsentOrExpelled: s.isAbsentOrExpelled,
    }));

    const pairs =
      (schoolInfo?.board_subject_pairs as SubjectPairConfig[]) || DEFAULT_BOARD_SUBJECT_PAIRS;

    return calculateBoardStandardSemesterSummary(
      student as unknown as Student,
      subjectCalcs,
      applicableSubjects,
      pairs,
      activeRules,
      { enforceComponentPass: Boolean(schoolInfo?.detailed_marks) }
    );
  }, [isBoardStandardActive, student, computedSubjects, schoolInfo?.board_subject_pairs, schoolInfo?.detailed_marks, activeRules]);

  // Reflect Board Standard component-level pass/fail (CQ/MCQ/Practical) back into displayed subject rows
  const displaySubjects = useMemo(() => {
    if (!boardSummary) {
      return computedSubjects.map((s) => ({
        ...s,
        failedComponents: undefined as BoardComponentKey[] | undefined,
      }));
    }
    const boardBySubjectId = new Map(
      boardSummary.subjects.map((bs) => [bs.subject.id, bs])
    );
    return computedSubjects.map((s) => {
      const bs = boardBySubjectId.get(s.subjectId);
      if (!bs) return { ...s, failedComponents: undefined as BoardComponentKey[] | undefined };
      const failedComps = bs.failedComponents;
      if (failedComps && failedComps.length > 0 && !bs.isPaired) {
        return {
          ...s,
          grade: "F",
          gradePoint: 0,
          isPassed: false,
          failedComponents: failedComps,
        };
      }
      return {
        ...s,
        failedComponents: failedComps,
      };
    });
  }, [computedSubjects, boardSummary]);

  const showDetailedCols = Boolean(
    schoolInfo?.detailed_marks && activeCohort?.examType !== "mct"
  );

  if (loading) {
    return <div className="py-16 text-center text-muted-foreground">Loading marksheet...</div>;
  }

  if (loadError) {
    return (
      <div className="text-center py-16 space-y-4">
        <div role="alert" className="max-w-md mx-auto rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive flex items-center justify-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{loadError}</span>
        </div>
        <div className="flex items-center justify-center gap-2">
          <Button type="button" variant="outline" onClick={() => setRetryKey((k) => k + 1)}>
            <RotateCcw className="w-4 h-4 mr-2" /> Retry
          </Button>
          <Button asChild variant="outline">
            <Link href="/results">
              <ArrowLeft className="w-4 h-4 mr-2" /> Back to Results
            </Link>
          </Button>
        </div>
      </div>
    );
  }

  if (!student) {
    return (
      <div className="text-center py-16 space-y-4">
        <h1 className="gw-display text-[26px] text-foreground">Result Card Not Found</h1>
        <Button asChild variant="outline">
          <Link href="/results">
            <ArrowLeft className="w-4 h-4 mr-2" /> Back to Results
          </Link>
        </Button>
      </div>
    );
  }

  const rawTotalMarks = Math.round(computedSubjects.reduce((acc, s) => acc + s.obtainedMarks, 0) * 100 + 0.0001) / 100;
  const rawTotalMax = Math.round(computedSubjects.reduce((acc, s) => acc + s.fullMarks, 0) * 100 + 0.0001) / 100;
  const rawPercentage = rawTotalMax > 0 ? Math.round(((rawTotalMarks / rawTotalMax) * 100) * 100 + 0.0001) / 100 : 0;

  const mandatorySubjects = computedSubjects.filter((s) => !s.isOptional);
  const optionalSubjects = computedSubjects.filter((s) => s.isOptional);
  const hasMandatoryFail = mandatorySubjects.some((s) => !s.isPassed);

  let rawGpa = 0;
  if (!hasMandatoryFail && mandatorySubjects.length > 0) {
    const baseTotalGp = mandatorySubjects.reduce((sum, s) => sum + s.gradePoint, 0);
    const optionalBonus = optionalSubjects.reduce(
      (sum, s) => sum + Math.max(0, s.gradePoint - 2),
      0
    );
    rawGpa = Math.min(5, Math.round((((baseTotalGp + optionalBonus) / mandatorySubjects.length) * 100) + 0.0001) / 100);
  }
  const rawOverallGrade = hasMandatoryFail ? "F" : getGradeFromGpa(rawGpa);

  const totalMarks = boardSummary ? boardSummary.totalMarks : rawTotalMarks;
  const totalMax = boardSummary ? boardSummary.totalFullMarks : rawTotalMax;
  const percentage = boardSummary ? boardSummary.percentage : rawPercentage;
  const gpa = boardSummary ? boardSummary.displayGpa : rawGpa;
  const overallGrade = boardSummary ? boardSummary.grade : rawOverallGrade;
  const isPassed = boardSummary
    ? boardSummary.grade !== "F" && computedSubjects.length > 0
    : !hasMandatoryFail && computedSubjects.length > 0 && overallGrade !== "F";
  const pairedSubjects: PairedSubjectGroup[] = boardSummary?.pairedSubjects ?? [];

  const handlePrintMarksheet = async () => {
    const grading100Map = new Map<string, GradingRule>();
    activeRules
      .filter((g) => g.marks_category === 100)
      .forEach((g) => {
        if (!grading100Map.has(g.grade)) grading100Map.set(g.grade, g);
      });

    const gradingScale = Array.from(grading100Map.values())
      .sort((a, b) => b.min_marks - a.min_marks)
      .map((g) => ({
        grade: g.grade,
        minPercentage: g.min_marks,
        maxPercentage: g.max_marks,
        gradePoint: g.grade_point,
      }));

    const examName = activeCohort?.examName || "Academic Examination";
    const sessionYear =
      activeCohort?.academicYear ||
      schoolInfo?.current_academic_year ||
      String(new Date().getFullYear());

    const subjectRows: MarksheetSubjectRow[] = [];
    const hasPairedMct =
      activeCohort?.examType === "semester" &&
      (pairedMctMarksBySubject.size > 0 || computedSubjects.some((s) => s.mctObtained !== null));
    const usePairs = Boolean(boardSummary && pairedSubjects.length > 0);
    const handledIds = new Set<string>();

    displaySubjects.forEach((s) => {
      if (handledIds.has(s.subjectId)) return;
      const pair = usePairs
        ? pairedSubjects.find(
            (p) => p.paper1Subject.id === s.subjectId || p.paper2Subject.id === s.subjectId
          )
        : undefined;

      if (pair) {
        const p1 = displaySubjects.find((sub) => sub.subjectId === pair.paper1Subject.id);
        const p2 = displaySubjects.find((sub) => sub.subjectId === pair.paper2Subject.id);
        const papers = [p1, p2].filter((p): p is (typeof displaySubjects)[number] => Boolean(p));
        papers.forEach((paper, pIdx) => {
          handledIds.add(paper.subjectId);
          subjectRows.push({
            subjectName: paper.subjectName,
            fullMarks: paper.fullMarks,
            passMarks: paper.passMarks,
            obtainedMarks: paper.obtainedMarks,
            theory: paper.theory,
            mcq: paper.mcq,
            practical: paper.practical,
            failedComponents: pair.failedComponents,
            mctObtained: hasPairedMct ? paper.mctObtained : null,
            semesterObtained: hasPairedMct ? paper.semesterObtained : null,
            grade: paper.grade,
            gradePoint: paper.gradePoint,
            isPassed: paper.isPassed,
            isOptional: paper.isOptional,
            isPaired: true,
            pairedGroupName: pair.name,
            pairedRowSpan: pIdx === 0 ? papers.length : 0,
            pairedCombinedObtained: pair.totalObtained,
            pairedCombinedFullMarks: pair.totalFullMarks,
            pairedCombinedGrade: pair.grade,
            pairedCombinedGradePoint: pair.gradePoint,
            pairedCombinedPassed: pair.grade !== "F",
          });
        });
      } else {
        handledIds.add(s.subjectId);
        subjectRows.push({
          subjectName: s.subjectName,
          fullMarks: s.fullMarks,
          passMarks: s.passMarks,
          obtainedMarks: s.obtainedMarks,
          theory: s.theory,
          mcq: s.mcq,
          practical: s.practical,
          failedComponents: s.failedComponents,
          mctObtained: hasPairedMct ? s.mctObtained : null,
          semesterObtained: hasPairedMct ? s.semesterObtained : null,
          grade: s.grade,
          gradePoint: s.gradePoint,
          isPassed: s.isPassed,
          isOptional: s.isOptional,
          isPaired: false,
        });
      }
    });

    let totalWorkingDays: number | null = null;
    let daysPresent: number | null = null;
    let daysAbsent: number | null = null;
    if (student.class_id && activeCohort) {
      try {
        const supabase = createClient();
        const [schedRes, cfgRes] = await Promise.all([
          supabase
            .from("exam_schedules")
            .select("exam_id, class_id, exam_date")
            .eq("class_id", student.class_id),
          supabase.from("exam_routine_configs").select("exam_id, dates"),
        ]);
        const targetExamMeta = allExams.find((e) => e.id === activeCohort.examId) || {
          id: activeCohort.examId,
          exam_type: activeCohort.examType,
          term: activeCohort.term,
        };
        const attWindow = resolveSemesterAttendanceWindow({
          targetExam: targetExamMeta,
          isFinal: false,
          exams: allExams,
          schedules: (schedRes.error ? [] : schedRes.data || []) as ExamScheduleDateLike[],
          routineConfigs: (cfgRes.error ? [] : cfgRes.data || []) as ExamRoutineConfigLike[],
          classId: student.class_id,
          academicYear: sessionYear,
          todayDhaka: getDhakaDateString(),
        });
        if (!attWindow.startDate || !attWindow.endDate || attWindow.startDate <= attWindow.endDate) {
          const { data: cohortAtt } = await fetchAllPages<AttendanceRecordLike>((from, to) => {
            let q = supabase
              .from("attendance_records")
              .select("id, student_id, section_id, att_date, status")
              .eq("class_id", student.class_id!)
              .order("id", { ascending: true })
              .range(from, to);
            if (student.section_id) {
              q = q.eq("section_id", student.section_id);
            }
            if (attWindow.startDate) q = q.gte("att_date", attWindow.startDate);
            if (attWindow.endDate) q = q.lte("att_date", attWindow.endDate);
            return q as unknown as PromiseLike<{
              data: AttendanceRecordLike[] | null;
              error: PostgrestError | null;
            }>;
          });
          const rows = cohortAtt || [];
          const studentRows = rows.filter((r) => r.student_id === student.id);
          const summary = summarizeSingleStudentAttendance(studentRows, rows, attWindow);
          if (summary.workingDays > 0) {
            totalWorkingDays = summary.workingDays;
            daysPresent = summary.present;
            daysAbsent = summary.absent;
          }
        }
      } catch {
        // Leave attendance cells as em-dash if lookup fails
      }
    }

    const { generateMarksheetHtml } = await import("@/lib/print-document-builder");
    const verificationCode = generateDocumentCode("MR", { year: sessionYear });
    const html = generateMarksheetHtml(
      schoolInfo as unknown as PrintSchoolInfo,
      {
        studentName: student.name,
        studentId: student.student_id || null,
        rollNumber: student.roll || "—",
        className: student.classes?.name || "—",
        sectionName: student.sections?.name || null,
        groupName: student.group_name || null,
        fatherName: student.father_name || null,
        motherName: student.mother_name || null,
        dateOfBirth: student.date_of_birth || null,
        photoUrl: student.photo_url || null,
        sessionYear,
        examName,
        hasMct: hasPairedMct,
        showDetailedMarks: showDetailedCols,
        mctLabel: "MCT",
        semesterLabel: "Semester",
        totalObtained: totalMarks,
        totalFullMarks: totalMax,
        percentage,
        gpa,
        overallGrade,
        isPassed,
        totalWorkingDays,
        daysPresent,
        daysAbsent,
        subjects: subjectRows,
        gradingScale,
        serialNo: verificationCode,
        verificationCode,
      }
    );

    printHtml(html);
  };

  return (
    <div className="space-y-6 w-full max-w-full min-w-0">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-4 border-b border-border no-print">
        <div>
          <h1 className="gw-display text-[28px] sm:text-[34px] leading-[1.1] text-foreground">Official academic transcript</h1>
          {activeCohort && (
            <p className="text-[14px] text-text-muted mt-1.5">
              {activeCohort.examName} ({activeCohort.academicYear})
            </p>
          )}
        </div>
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap sm:items-center gap-2 w-full sm:w-auto">
          {availableCohorts.length > 1 && (
            <div className="col-span-2 sm:w-auto">
              <Select value={effectiveCohortKey} onValueChange={setSelectedCohortKey}>
                <SelectTrigger aria-label="Select examination cohort" className="w-full sm:w-[230px]">
                  <SelectValue placeholder="Select examination" />
                </SelectTrigger>
                <SelectContent>
                  {availableCohorts.map((c) => (
                    <SelectItem key={c.key} value={c.key}>
                      {c.examName} ({c.academicYear})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          <Button type="button" onClick={() => void handlePrintMarksheet()} variant="outline" size="sm" className="w-full sm:w-auto min-w-0 gap-1.5 min-h-[44px] sm:min-h-0">
            <Printer className="w-4 h-4" /> Print marksheet
          </Button>
          <Button asChild variant="outline" size="sm" className="w-full sm:w-auto min-w-0 min-h-[44px] sm:min-h-0">
            <Link
              href={
                activeCohort?.examId
                  ? `/results?examId=${encodeURIComponent(activeCohort.examId)}${
                      student.class_id ? `&classId=${encodeURIComponent(student.class_id)}` : ""
                    }`
                  : "/results"
              }
            >
              <ArrowLeft className="w-4 h-4 mr-1.5" /> All results
            </Link>
          </Button>
        </div>
      </div>

      {boardSummary && (
        <div className="max-w-3xl mx-auto flex items-center gap-2.5 p-3 rounded-2xl bg-[var(--success-bg)] border border-[var(--success-border)] text-[var(--success-text)] text-xs no-print">
          <GraduationCap className="h-4 w-4 shrink-0 text-[var(--success-text)]" />
          <div>
            <span className="font-semibold">Board standard active (Dakhil):</span>{" "}
            <span>
              Paired subjects are evaluated jointly (Full 200 / Pass 66). Overall GPA and Grade reflect combined board courses.
            </span>
          </div>
        </div>
      )}

      <Card className="w-full max-w-3xl mx-auto min-w-0 overflow-hidden border border-border p-4 sm:p-8 bg-card">
        <div className="text-center pb-5 sm:pb-6 border-b border-border">
          <h2 className="text-lg sm:text-xl font-semibold tracking-tight text-[var(--link)]">Academic transcript</h2>
          {activeCohort && (
            <p className="text-xs text-muted-foreground">
              {activeCohort.examName} • Session {activeCohort.academicYear}
            </p>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4 py-4 text-xs">
          <div>
            <p><span className="text-muted-foreground">Student name:</span> <strong className="text-foreground">{student.name}</strong></p>
            <p className="mt-1"><span className="text-muted-foreground">Roll number:</span> <strong className="font-sans tabular-nums text-foreground">{student.roll || "—"}</strong></p>
          </div>
          <div className="sm:text-right">
            <p><span className="text-muted-foreground">Class:</span> <strong className="text-foreground">{student.classes?.name || "—"}{student.sections?.name ? ` (${student.sections.name})` : ""}</strong></p>
            <p className="mt-1">
              <span className="text-muted-foreground">Total obtained:</span>{" "}
              <strong className="font-sans tabular-nums text-primary">{totalMarks} / {totalMax > 0 ? totalMax : "—"} ({percentage.toFixed(1)}%)</strong>
              <span className="mx-1.5 text-muted-foreground">&bull;</span>
              <span className="text-muted-foreground">GPA:</span>{" "}
              <strong className="font-sans tabular-nums text-foreground">{gpa.toFixed(2)} ({overallGrade})</strong>
            </p>
          </div>
        </div>

        {/* Mobile Subject Breakdown Cards */}
        <div className="sm:hidden mt-4 border border-border rounded-lg divide-y divide-border/60">
          {displaySubjects.length === 0 ? (
            <div className="p-6 text-center text-xs text-muted-foreground">
              No marks recorded for the selected examination.
            </div>
          ) : (
            displaySubjects.map((s) => (
              <div key={s.subjectId} className="p-3 space-y-1.5 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div className="font-semibold text-foreground">
                    {s.subjectName}
                    {s.isOptional && (
                      <span className="ml-1 text-[13px] font-normal text-muted-foreground">(Optional)</span>
                    )}
                    {s.failedComponents && s.failedComponents.length > 0 && (
                      <span className="ml-1.5 text-[13px] font-medium text-[var(--danger-text)]">
                        (Failed {s.failedComponents.join(", ")})
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0 tabular-nums">
                    <span className={`font-semibold ${!s.isPassed ? "text-[var(--danger-text)]" : "text-primary"}`}>{s.grade}</span>
                    <span className="text-muted-foreground">GP {s.gradePoint.toFixed(2)}</span>
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-[13px] text-muted-foreground tabular-nums">
                  <span>
                    Full: {s.fullMarks > 0 ? s.fullMarks : "—"}
                    {hasAnyCombinedMct ? ` • MCT: ${s.mctObtained ?? "—"} • Sem: ${s.semesterObtained ?? "—"}` : ""}
                    {showDetailedCols ? ` • CQ: ${s.theory ?? "—"} • MCQ: ${s.mcq ?? "—"} • Prac: ${s.practical ?? "—"}` : ""}
                  </span>
                  <span className="font-semibold text-foreground">Total: {s.obtainedMarks}</span>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Desktop Subject Breakdown Table */}
        <div className="hidden sm:block mt-4 w-full max-w-full overflow-x-auto border border-border rounded-xl">
          <table className="w-full text-[13.5px] text-left min-w-[540px]">
            <thead className="bg-surface-sunken/85 text-text-muted text-[13px] font-medium border-b border-border">
              <tr>
                <th className="p-3">Subject</th>
                <th className="p-3 text-center">Full marks</th>
                {hasAnyCombinedMct && (
                  <>
                    <th className="p-3 text-center">MCT</th>
                    <th className="p-3 text-center">Semester</th>
                  </>
                )}
                {showDetailedCols && (
                  <>
                    <th className="p-3 text-center">CQ</th>
                    <th className="p-3 text-center">MCQ</th>
                    <th className="p-3 text-center">Practical</th>
                  </>
                )}
                <th className="p-3 text-center">Total</th>
                <th className="p-3 text-center">Grade</th>
                <th className="p-3 text-center">GP</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/40">
              {displaySubjects.length === 0 ? (
                <tr>
                  <td
                    colSpan={5 + (hasAnyCombinedMct ? 2 : 0) + (showDetailedCols ? 3 : 0)}
                    className="p-8 text-center text-muted-foreground"
                  >
                    No marks recorded for the selected examination.
                  </td>
                </tr>
              ) : (
                displaySubjects.map((s) => (
                  <tr key={s.subjectId}>
                    <td className="p-3 font-medium">
                      {s.subjectName}
                      {s.isOptional && (
                        <span className="ml-1 text-[13px] text-muted-foreground">(Optional)</span>
                      )}
                      {s.failedComponents && s.failedComponents.length > 0 && (
                        <span className="ml-1.5 text-xs font-medium text-[var(--danger-text)]">
                          (Failed {s.failedComponents.join(", ")})
                        </span>
                      )}
                    </td>
                    <td className="p-3 text-center font-sans tabular-nums text-muted-foreground">{s.fullMarks > 0 ? s.fullMarks : "—"}</td>
                    {hasAnyCombinedMct && (
                      <>
                        <td className="p-3 text-center font-sans tabular-nums">{s.mctObtained ?? "—"}</td>
                        <td className="p-3 text-center font-sans tabular-nums">{s.semesterObtained ?? "—"}</td>
                      </>
                    )}
                    {showDetailedCols && (
                      <>
                        <td className="p-3 text-center font-sans tabular-nums">{s.theory ?? "—"}</td>
                        <td className="p-3 text-center font-sans tabular-nums">{s.mcq ?? "—"}</td>
                        <td className="p-3 text-center font-sans tabular-nums">{s.practical ?? "—"}</td>
                      </>
                    )}
                    <td className="p-3 text-center font-sans tabular-nums font-semibold text-primary">{s.obtainedMarks}</td>
                    <td className={`p-3 text-center font-semibold ${!s.isPassed ? "text-[var(--danger-text)]" : ""}`}>{s.grade}</td>
                    <td className="p-3 text-center font-sans tabular-nums font-semibold">{s.gradePoint.toFixed(2)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

export default function ResultDetailPage({
  params,
}: {
  params: Promise<{ resultId: string }>;
}) {
  const { resultId } = use(params);
  return (
    <Suspense fallback={<div className="py-16 text-center text-muted-foreground">Loading marksheet...</div>}>
      <ResultDetailContent resultId={resultId} />
    </Suspense>
  );
}
