"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import type { PostgrestError } from "@supabase/supabase-js";
import { useQuery } from "@tanstack/react-query";
import { useReducedMotion } from "framer-motion";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RechartsTooltip,
} from "recharts";
import {
  Users,
  BookOpen,
  CheckCircle2,
  Award,
  Plus,
  PenLine,
  ArrowUpRight,
  AlertCircle,
  RefreshCw,
  FileSpreadsheet,
  FileText,
  CreditCard,
  Briefcase,
  LayoutGrid,
  ClipboardCheck,
  CalendarDays,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { fetchAllPages } from "@/lib/supabase/fetch-all";
import { queryKeys } from "@/lib/queries/query-keys";
import { getDhakaDateString } from "@/lib/date-utils";
import {
  buildExamScheduleRanges,
  extractDateRange,
  formatExamDateRange,
  pickDefaultExamId,
  resolveExamStatus,
  type ExamDateRange,
} from "@/lib/exams/exam-status";
import {
  filterDisplayClasses,
  sortClassesByGrade,
} from "@/lib/class-normalization";
import { isNavItemVisible } from "@/lib/rbac";
import { useUserRole } from "@/lib/hooks/use-user-role";
import type { Exam } from "@/lib/database.types";
import {
  AnimatedCounter,
  FadeInView,
  StaggerContainer,
  StaggerItem,
} from "@/components/motion";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  CHART_BAR_CURSOR,
  CHART_TOOLTIP_STYLE,
  CHART_TOOLTIP_ITEM_STYLE,
  CHART_TOOLTIP_LABEL_STYLE,
} from "@/components/dashboard/chart-tooltip";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

interface ClassRow {
  id: string;
  name: string;
  numeric_value: number | null;
}

interface SubjectRow {
  id: string;
  name: string;
  class_id: string;
  group_name: string | null;
}

interface StudentRow {
  id: string;
  class_id: string;
  section_id: string;
  group_name: string | null;
}

interface ConfigRow {
  id: string;
  exam_id: string;
  subject_id: string;
  full_marks: number;
  weight_percent: number;
}

interface MarkRow {
  id: string;
  student_id: string;
  subject_id: string;
  exam_id: string;
  academic_year: string;
  total: number;
}

interface ResultRow {
  id: string;
  student_id: string;
  exam_id: string;
  academic_year: string;
  total_marks: number;
  gpa: number;
  grade: string;
}

interface ScheduleRow {
  id: string;
  exam_id: string;
  class_id: string;
  subject_id: string;
  exam_date: string;
}

interface ExamDashboardPayload {
  currentAcademicYear: string;
  classes: ClassRow[];
  subjects: SubjectRow[];
  students: StudentRow[];
  configs: ConfigRow[];
  marks: MarkRow[];
  results: ResultRow[];
  schedules: ScheduleRow[];
}

interface SubjectProgressItem {
  subjectId: string;
  subjectName: string;
  groupName: string | null;
  enteredCount: number;
  expectedCount: number;
  pct: number;
  status: "Complete" | "Partial" | "Pending" | "No Students";
}

interface ClassTrackerGroup {
  classId: string;
  className: string;
  studentCount: number;
  completedSubjects: number;
  totalSubjects: number;
  subjects: SubjectProgressItem[];
}

const GRADE_ORDER = ["A+", "A", "A-", "B", "C", "D", "F"] as const;

const GRADE_COLORS: Record<(typeof GRADE_ORDER)[number], string> = {
  "A+": "var(--chart-1)",
  A: "var(--chart-3)",
  "A-": "var(--chart-2)",
  B: "var(--chart-6)",
  C: "var(--chart-7)",
  D: "var(--chart-4)",
  F: "var(--chart-5)",
};

function selectYearRows<T extends { academic_year: string }>(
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

export function ExamDashboardTab({
  exams,
  initialExamId,
  loading = false,
  onSelectTab,
}: {
  exams: Exam[];
  initialExamId?: string;
  loading?: boolean;
  onSelectTab?: (tab: string) => void;
}) {
  const [selection, setSelection] = useState<{
    forInitial?: string;
    examId: string;
  }>({ forInitial: initialExamId, examId: "" });
  const selectedExamId =
    selection.forInitial === initialExamId ? selection.examId : "";
  const prefersReducedMotion = useReducedMotion();
  const { role } = useUserRole();
  const canViewStudents = !role || isNavItemVisible(role, "/students");
  const supabase = useMemo(() => createClient(), []);
  const todayIso = getDhakaDateString();

  const scheduleRangesQuery = useQuery<Map<string, ExamDateRange>>({
    queryKey: queryKeys.examScheduleRanges(),
    enabled: exams.length > 0,
    queryFn: async () => {
      const [allSchedulesRes, routineConfigsRes] = await Promise.all([
        fetchAllPages<{ exam_id: string | null; exam_date: string | null }>(
          (from, to) =>
            supabase
              .from("exam_schedules")
              .select("exam_id, exam_date")
              .order("exam_date", { ascending: true })
              .order("id", { ascending: true })
              .range(from, to) as unknown as PromiseLike<{
              data: { exam_id: string | null; exam_date: string | null }[] | null;
              error: PostgrestError | null;
            }>
        ),
        supabase
          .from("exam_routine_configs")
          .select("exam_id, dates")
          .then(
            (res) => res,
            () => ({ data: null, error: null })
          ),
      ]);

      if (allSchedulesRes.error) {
        console.error(
          "[ExamDashboardTab] exam_schedules ranges error:",
          allSchedulesRes.error
        );
      }

      return buildExamScheduleRanges(
        allSchedulesRes.data || [],
        routineConfigsRes.error ? [] : routineConfigsRes.data || []
      );
    },
  });

  const scheduleRanges = useMemo(
    () => scheduleRangesQuery.data ?? new Map<string, ExamDateRange>(),
    [scheduleRangesQuery.data]
  );

  const hasExplicitSelection = Boolean(
    (selectedExamId && exams.some((e) => e.id === selectedExamId)) ||
      (initialExamId && exams.some((e) => e.id === initialExamId))
  );

  const isResolvingDefaultExam =
    !hasExplicitSelection && exams.length > 0 && scheduleRangesQuery.isPending;

  const activeExamId = useMemo(() => {
    if (selectedExamId && exams.some((e) => e.id === selectedExamId)) {
      return selectedExamId;
    }
    if (initialExamId && exams.some((e) => e.id === initialExamId)) {
      return initialExamId;
    }
    if (isResolvingDefaultExam) {
      return "";
    }
    return pickDefaultExamId(exams, scheduleRanges, todayIso);
  }, [
    selectedExamId,
    initialExamId,
    isResolvingDefaultExam,
    exams,
    scheduleRanges,
    todayIso,
  ]);

  const activeExam = useMemo(
    () => exams.find((e) => e.id === activeExamId) || null,
    [exams, activeExamId]
  );

  const {
    data,
    isLoading,
    isError,
    error,
    refetch,
    isFetching,
  } = useQuery<ExamDashboardPayload>({
    queryKey: queryKeys.examDashboard(activeExamId),
    enabled: Boolean(activeExamId),
    queryFn: async () => {
      const [
        schoolRes,
        classesRes,
        subjectsRes,
        studentsRes,
        configsRes,
        marksRes,
        resultsRes,
        schedulesRes,
      ] = await Promise.all([
        supabase
          .from("school_info")
          .select("current_academic_year")
          .limit(1)
          .maybeSingle(),
        fetchAllPages<ClassRow>((from, to) =>
          supabase
            .from("classes")
            .select("id, name, numeric_value")
            .order("numeric_value", { ascending: true })
            .order("id", { ascending: true })
            .range(from, to) as unknown as PromiseLike<{
            data: ClassRow[] | null;
            error: PostgrestError | null;
          }>
        ),
        fetchAllPages<SubjectRow>((from, to) =>
          supabase
            .from("subjects")
            .select("id, name, class_id, group_name")
            .order("name", { ascending: true })
            .order("id", { ascending: true })
            .range(from, to) as unknown as PromiseLike<{
            data: SubjectRow[] | null;
            error: PostgrestError | null;
          }>
        ),
        fetchAllPages<StudentRow>((from, to) =>
          supabase
            .from("students")
            .select("id, class_id, section_id, group_name")
            .order("id", { ascending: true })
            .range(from, to) as unknown as PromiseLike<{
            data: StudentRow[] | null;
            error: PostgrestError | null;
          }>
        ),
        fetchAllPages<ConfigRow>((from, to) =>
          supabase
            .from("exam_subject_config")
            .select("id, exam_id, subject_id, full_marks, weight_percent")
            .eq("exam_id", activeExamId)
            .order("id", { ascending: true })
            .range(from, to) as unknown as PromiseLike<{
            data: ConfigRow[] | null;
            error: PostgrestError | null;
          }>
        ),
        fetchAllPages<MarkRow>((from, to) =>
          supabase
            .from("marks")
            .select("id, student_id, subject_id, exam_id, academic_year, total")
            .eq("exam_id", activeExamId)
            .order("id", { ascending: true })
            .range(from, to) as unknown as PromiseLike<{
            data: MarkRow[] | null;
            error: PostgrestError | null;
          }>
        ),
        fetchAllPages<ResultRow>((from, to) =>
          supabase
            .from("results")
            .select("id, student_id, exam_id, academic_year, total_marks, gpa, grade")
            .eq("exam_id", activeExamId)
            .order("id", { ascending: true })
            .range(from, to) as unknown as PromiseLike<{
            data: ResultRow[] | null;
            error: PostgrestError | null;
          }>
        ),
        fetchAllPages<ScheduleRow>((from, to) =>
          supabase
            .from("exam_schedules")
            .select("id, exam_id, class_id, subject_id, exam_date")
            .eq("exam_id", activeExamId)
            .order("exam_date", { ascending: true })
            .order("id", { ascending: true })
            .range(from, to) as unknown as PromiseLike<{
            data: ScheduleRow[] | null;
            error: PostgrestError | null;
          }>
        ),
      ]);

      if (schoolRes.error) {
        console.error("[ExamDashboardTab] school_info error:", schoolRes.error);
        throw new Error(`School settings: ${schoolRes.error.message}`);
      }
      if (classesRes.error) {
        console.error("[ExamDashboardTab] classes error:", classesRes.error);
        throw new Error(`Classes: ${classesRes.error.message}`);
      }
      if (subjectsRes.error) {
        console.error("[ExamDashboardTab] subjects error:", subjectsRes.error);
        throw new Error(`Subjects: ${subjectsRes.error.message}`);
      }
      if (studentsRes.error) {
        console.error("[ExamDashboardTab] students error:", studentsRes.error);
        throw new Error(`Students: ${studentsRes.error.message}`);
      }
      if (configsRes.error) {
        console.error("[ExamDashboardTab] configs error:", configsRes.error);
        throw new Error(`Subject configs: ${configsRes.error.message}`);
      }
      if (marksRes.error) {
        console.error("[ExamDashboardTab] marks error:", marksRes.error);
        throw new Error(`Marks: ${marksRes.error.message}`);
      }
      if (resultsRes.error) {
        console.error("[ExamDashboardTab] results error:", resultsRes.error);
        throw new Error(`Results: ${resultsRes.error.message}`);
      }
      if (schedulesRes.error) {
        console.error("[ExamDashboardTab] schedules error:", schedulesRes.error);
        throw new Error(`Exam schedules: ${schedulesRes.error.message}`);
      }

      const fallbackYear = String(new Date().getFullYear());
      const currentAcademicYear =
        schoolRes.data?.current_academic_year?.trim() || fallbackYear;

      return {
        currentAcademicYear,
        classes: classesRes.data || [],
        subjects: subjectsRes.data || [],
        students: studentsRes.data || [],
        configs: configsRes.data || [],
        marks: marksRes.data || [],
        results: resultsRes.data || [],
        schedules: schedulesRes.data || [],
      };
    },
  });

  const computed = useMemo(() => {
    if (!data) return null;

    const studentCountByClassId = new Map<string, number>();
    const studentsByClassId = new Map<string, StudentRow[]>();
    for (const s of data.students) {
      if (!s.class_id) continue;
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

    const { rows: scopedMarks } = selectYearRows(
      data.marks,
      data.currentAcademicYear
    );
    const { rows: scopedResults } = selectYearRows(
      data.results,
      data.currentAcademicYear
    );

    const markKeys = new Set<string>();
    const markedSubjectIds = new Set<string>();
    for (const m of scopedMarks) {
      markKeys.add(`${m.student_id}::${m.subject_id}`);
      markedSubjectIds.add(m.subject_id);
    }

    const configuredSubjectIds = new Set(data.configs.map((c) => c.subject_id));
    const hasExamConfigs = configuredSubjectIds.size > 0;

    const subjectsByClassId = new Map<string, SubjectRow[]>();
    for (const subj of data.subjects) {
      const list = subjectsByClassId.get(subj.class_id) || [];
      list.push(subj);
      subjectsByClassId.set(subj.class_id, list);
    }

    const classGroups: ClassTrackerGroup[] = [];
    let totalExaminees = 0;
    let totalEnteredMarks = 0;
    let totalExpectedMarks = 0;

    for (const cls of displayClasses) {
      const classStudents = studentsByClassId.get(cls.id) || [];
      const classSubjects = subjectsByClassId.get(cls.id) || [];
      const configuredForClass = classSubjects.filter((s) =>
        configuredSubjectIds.has(s.id)
      );
      const hasMarksForClass = classSubjects.some((s) =>
        markedSubjectIds.has(s.id)
      );

      let trackedSubjects: SubjectRow[] = [];
      if (configuredForClass.length > 0) {
        trackedSubjects = configuredForClass;
      } else if (!hasExamConfigs || hasMarksForClass) {
        trackedSubjects = classSubjects;
      }

      const isConfiguredOrActiveClass =
        configuredForClass.length > 0 || !hasExamConfigs || hasMarksForClass;

      if (isConfiguredOrActiveClass) {
        totalExaminees += classStudents.length;
      }

      if (classStudents.length === 0 || trackedSubjects.length === 0) {
        continue;
      }

      const subjectItems: SubjectProgressItem[] = trackedSubjects.map((subj) => {
        const normGroup = (subj.group_name || "").trim();
        const isGroupSpecific =
          Boolean(normGroup) &&
          normGroup.toLowerCase() !== "common" &&
          normGroup.toLowerCase() !== "none";
        const applicableStudents = isGroupSpecific
          ? classStudents.filter(
              (st) =>
                (st.group_name || "").trim().toLowerCase() ===
                normGroup.toLowerCase()
            )
          : classStudents;

        const targetCohort =
          applicableStudents.length > 0 ? applicableStudents : classStudents;
        const expectedCount =
          applicableStudents.length > 0
            ? applicableStudents.length
            : isGroupSpecific
            ? 0
            : classStudents.length;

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

      classGroups.push({
        classId: cls.id,
        className: cls.name,
        studentCount: classStudents.length,
        completedSubjects,
        totalSubjects: activeSubjects.length,
        subjects: subjectItems,
      });
    }

    const marksProgressPct =
      totalExpectedMarks > 0
        ? Math.min(
            100,
            Math.round((totalEnteredMarks / totalExpectedMarks) * 100)
          )
        : 0;

    // Deduplicate results by student_id for pass rate, average GPA & grade distribution
    const resultByStudent = new Map<string, ResultRow>();
    for (const r of scopedResults) {
      if (!resultByStudent.has(r.student_id)) {
        resultByStudent.set(r.student_id, r);
      }
    }
    const dedupedResults = Array.from(resultByStudent.values());
    const hasResults = dedupedResults.length > 0;

    let passedCount = 0;
    let gpaSum = 0;
    const gradeCounts: Record<(typeof GRADE_ORDER)[number], number> = {
      "A+": 0,
      A: 0,
      "A-": 0,
      B: 0,
      C: 0,
      D: 0,
      F: 0,
    };

    for (const r of dedupedResults) {
      const normalizedGrade = (r.grade || "").trim().toUpperCase();
      let resolvedGrade: (typeof GRADE_ORDER)[number];

      if (Object.hasOwn(gradeCounts, normalizedGrade)) {
        resolvedGrade = normalizedGrade as (typeof GRADE_ORDER)[number];
      } else {
        const gpaVal = Number(r.gpa || 0);
        if (gpaVal >= 5.0) resolvedGrade = "A+";
        else if (gpaVal >= 4.0) resolvedGrade = "A";
        else if (gpaVal >= 3.5) resolvedGrade = "A-";
        else if (gpaVal >= 3.0) resolvedGrade = "B";
        else if (gpaVal >= 2.0) resolvedGrade = "C";
        else if (gpaVal >= 1.0) resolvedGrade = "D";
        else resolvedGrade = "F";
      }

      gradeCounts[resolvedGrade]++;
      if (resolvedGrade !== "F") {
        passedCount++;
      }
      gpaSum += Number(r.gpa || 0);
    }

    const passRate = hasResults
      ? Math.round((passedCount / dedupedResults.length) * 1000) / 10
      : 0;
    const avgGpa = hasResults ? gpaSum / dedupedResults.length : 0;

    const gradeDistribution = GRADE_ORDER.map((grade) => ({
      grade,
      count: gradeCounts[grade],
      color: GRADE_COLORS[grade],
    }));

    const scheduleRange =
      extractDateRange(data.schedules.map((s) => s.exam_date)) ??
      scheduleRanges.get(activeExamId) ??
      null;

    const examStatus = resolveExamStatus(
      activeExam,
      scheduleRange,
      todayIso,
      data.marks.length > 0
    );

    return {
      currentAcademicYear: data.currentAcademicYear,
      totalExaminees,
      configuredSubjectsCount: data.configs.length,
      totalEnteredMarks,
      totalExpectedMarks,
      marksProgressPct,
      hasResults,
      resultsCount: dedupedResults.length,
      passRate,
      avgGpa,
      gradeDistribution,
      classGroups,
      examStatus,
      scheduleRange,
    };
  }, [data, activeExam, activeExamId, scheduleRanges, todayIso]);

  if ((loading && exams.length === 0) || isResolvingDefaultExam) {
    return (
      <div className="space-y-5">
        <Skeleton className="h-20 rounded-xl" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <Skeleton className="h-28 rounded-xl" />
          <Skeleton className="h-28 rounded-xl" />
          <Skeleton className="h-28 rounded-xl" />
          <Skeleton className="h-28 rounded-xl" />
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <Skeleton className="lg:col-span-7 h-80 rounded-xl" />
          <Skeleton className="lg:col-span-5 h-80 rounded-xl" />
        </div>
      </div>
    );
  }

  if (exams.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-border-strong bg-card p-10 text-center">
        <div className="size-11 rounded-xl bg-[var(--primary-tint)] text-primary border border-primary/20 flex items-center justify-center mx-auto mb-3">
          <ClipboardCheck className="size-5" strokeWidth={1.75} />
        </div>
        <h3 className="text-base font-bold text-foreground mb-4">
          No Examinations Created
        </h3>
        <Button onClick={() => onSelectTab?.("exams")} className="gap-1.5">
          <Plus className="size-4" strokeWidth={1.75} />
          Create Exam
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* 1. Exam Selector & Session Header */}
      <section
        aria-label="Examination Selector"
        className="rounded-xl border border-border bg-card p-5 sm:p-6 shadow-[var(--shadow-card)]"
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-center gap-3 flex-wrap min-w-0">
            <h2 className="text-lg sm:text-xl font-bold text-foreground tracking-tight truncate">
              {activeExam?.name || "Select Examination"}
            </h2>
            {computed && (
              <Badge
                variant={computed.examStatus.variant}
                dot={computed.examStatus.key === "ongoing"}
                className="text-xs"
              >
                {computed.examStatus.label}
              </Badge>
            )}
            {computed?.scheduleRange && (
              <Badge variant="neutral" className="text-xs tabular-nums">
                <CalendarDays className="size-3.5" strokeWidth={1.75} />
                {formatExamDateRange(
                  computed.scheduleRange.startDate,
                  computed.scheduleRange.endDate
                )}
              </Badge>
            )}
            {computed?.currentAcademicYear && (
              <Badge variant="outline" className="text-xs tabular-nums">
                Session {computed.currentAcademicYear}
              </Badge>
            )}
          </div>

          <div className="flex items-center gap-2.5 flex-wrap shrink-0">
            <Select
              value={activeExamId}
              onValueChange={(val) =>
                setSelection({ forInitial: initialExamId, examId: val })
              }
            >
              <SelectTrigger
                aria-label="Select examination"
                className="w-[220px] h-10 text-[13px] bg-card border-border-strong"
              >
                <SelectValue placeholder="Select Exam" />
              </SelectTrigger>
              <SelectContent>
                {exams.map((e) => (
                  <SelectItem key={e.id} value={e.id}>
                    {e.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Button
              variant="outline"
              size="default"
              onClick={() => onSelectTab?.("exams")}
              className="h-10 gap-1.5"
            >
              <Plus className="size-[18px]" strokeWidth={1.75} />
              <span>Create Exam</span>
            </Button>

            <Button asChild size="default" className="h-10 gap-1.5">
              <Link href={`/marks?examId=${encodeURIComponent(activeExamId)}`}>
                <PenLine className="size-[18px]" strokeWidth={1.75} />
                <span>Enter Marks</span>
              </Link>
            </Button>
          </div>
        </div>
      </section>

      {/* Error State with Explicit Retry */}
      {isError && (
        <div className="rounded-xl border border-[var(--danger-border)] bg-[var(--danger-bg)] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <AlertCircle
              className="size-5 text-[var(--danger-text)] shrink-0"
              strokeWidth={1.75}
            />
            <p className="text-sm font-semibold text-foreground truncate">
              {error instanceof Error
                ? error.message
                : "Failed to load examination metrics"}
            </p>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void refetch()}
            disabled={isFetching}
            className="gap-1.5 shrink-0"
          >
            <RefreshCw
              className={`size-4 ${isFetching ? "animate-spin" : ""}`}
              strokeWidth={1.75}
            />
            Retry
          </Button>
        </div>
      )}

      {/* Loading Skeleton */}
      {isLoading && !computed && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <Skeleton className="h-28 rounded-xl" />
            <Skeleton className="h-28 rounded-xl" />
            <Skeleton className="h-28 rounded-xl" />
            <Skeleton className="h-28 rounded-xl" />
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <Skeleton className="lg:col-span-7 h-80 rounded-xl" />
            <Skeleton className="lg:col-span-5 h-80 rounded-xl" />
          </div>
        </div>
      )}

      {computed && (
        <>
          {/* 2. Exam KPI Strip (4 Cards) */}
          <StaggerContainer className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <StaggerItem>
              <div className="rounded-xl border border-border bg-card p-5 sm:p-6 shadow-[var(--shadow-card)] flex flex-col justify-between gap-4 h-full">
                <div className="flex items-start justify-between gap-3">
                  <span className="text-[13px] font-medium text-text-secondary">
                    Total Examinees
                  </span>
                  <div className="flex size-9 items-center justify-center rounded-lg bg-[var(--primary-tint)] text-primary border border-primary/20">
                    <Users className="size-[18px]" strokeWidth={1.75} />
                  </div>
                </div>
                <div className="flex items-end justify-between gap-2">
                  <span className="kpi-value text-2xl sm:text-[26px] font-bold text-foreground tabular-nums leading-none">
                    <AnimatedCounter
                      to={computed.totalExaminees}
                      separator=","
                    />
                  </span>
                  <Badge variant="neutral" className="text-[11px] tabular-nums">
                    {computed.classGroups.length} Classes
                  </Badge>
                </div>
              </div>
            </StaggerItem>

            <StaggerItem>
              <div className="rounded-xl border border-border bg-card p-5 sm:p-6 shadow-[var(--shadow-card)] flex flex-col justify-between gap-4 h-full">
                <div className="flex items-start justify-between gap-3">
                  <span className="text-[13px] font-medium text-text-secondary">
                    Subjects Configured
                  </span>
                  <div className="flex size-9 items-center justify-center rounded-lg bg-[var(--primary-tint)] text-primary border border-primary/20">
                    <BookOpen className="size-[18px]" strokeWidth={1.75} />
                  </div>
                </div>
                <div className="flex items-end justify-between gap-2">
                  <span className="kpi-value text-2xl sm:text-[26px] font-bold text-foreground tabular-nums leading-none">
                    <AnimatedCounter
                      to={computed.configuredSubjectsCount}
                      separator=","
                    />
                  </span>
                  <Button
                    variant="ghost"
                    size="xs"
                    onClick={() => onSelectTab?.("subjectConfig")}
                    className="text-primary h-6 px-2 text-xs"
                  >
                    Configure
                  </Button>
                </div>
              </div>
            </StaggerItem>

            <StaggerItem>
              <div className="rounded-xl border border-border bg-card p-5 sm:p-6 shadow-[var(--shadow-card)] flex flex-col justify-between gap-3 h-full">
                <div className="flex items-start justify-between gap-3">
                  <span className="text-[13px] font-medium text-text-secondary">
                    Marks Entry Progress
                  </span>
                  <div className="flex size-9 items-center justify-center rounded-lg bg-[var(--primary-tint)] text-primary border border-primary/20">
                    <CheckCircle2 className="size-[18px]" strokeWidth={1.75} />
                  </div>
                </div>
                <div className="space-y-2.5">
                  <div className="flex items-end justify-between gap-2">
                    <span className="kpi-value text-2xl sm:text-[26px] font-bold text-foreground tabular-nums leading-none">
                      <AnimatedCounter
                        to={computed.marksProgressPct}
                        suffix="%"
                      />
                    </span>
                    <span className="text-xs font-medium text-text-muted tabular-nums">
                      {computed.totalEnteredMarks}/{computed.totalExpectedMarks}
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-surface-sunken overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[var(--chart-2)] transition-all duration-500"
                      style={{ width: `${computed.marksProgressPct}%` }}
                    />
                  </div>
                </div>
              </div>
            </StaggerItem>

            <StaggerItem>
              <div className="rounded-xl border border-border bg-card p-5 sm:p-6 shadow-[var(--shadow-card)] flex flex-col justify-between gap-4 h-full">
                <div className="flex items-start justify-between gap-3">
                  <span className="text-[13px] font-medium text-text-secondary">
                    Pass Rate
                  </span>
                  <div className="flex size-9 items-center justify-center rounded-lg bg-[var(--primary-tint)] text-primary border border-primary/20">
                    <Award className="size-[18px]" strokeWidth={1.75} />
                  </div>
                </div>
                {computed.hasResults ? (
                  <div className="flex items-end justify-between gap-2 flex-wrap">
                    <span className="kpi-value text-2xl sm:text-[26px] font-bold text-foreground tabular-nums leading-none">
                      <AnimatedCounter
                        to={computed.passRate}
                        decimals={Number.isInteger(computed.passRate) ? 0 : 1}
                        suffix="%"
                      />
                    </span>
                    <Badge variant="success" className="text-[11px] tabular-nums">
                      GPA {computed.avgGpa.toFixed(2)}
                    </Badge>
                  </div>
                ) : (
                  <div className="flex items-end justify-between gap-2">
                    <span className="text-xl font-bold text-text-muted">
                      Pending
                    </span>
                    <Badge variant="neutral" className="text-[11px]">
                      Unpublished
                    </Badge>
                  </div>
                )}
              </div>
            </StaggerItem>
          </StaggerContainer>

          {/* 3. One-Click Document Generation Bar */}
          <FadeInView delay={0.05}>
            <section
              aria-label="Document Generation and Shortcuts"
              className="rounded-xl border border-border bg-card p-4 sm:px-6 shadow-[var(--shadow-card)] flex flex-wrap items-center justify-between gap-3"
            >
              <span className="text-xs font-bold uppercase tracking-wider text-text-muted">
                Documents &amp; Actions
              </span>

              <div className="flex flex-wrap items-center gap-2">
                {canViewStudents && (
                  <Button
                    asChild
                    variant="outline"
                    size="sm"
                    className="h-9 gap-1.5"
                  >
                    <Link href="/students">
                      <CreditCard className="size-4 text-primary" strokeWidth={1.75} />
                      <span>Admit Cards</span>
                    </Link>
                  </Button>
                )}

                <Button
                  asChild
                  variant="outline"
                  size="sm"
                  className="h-9 gap-1.5"
                >
                  <Link
                    href={`/results?examId=${encodeURIComponent(
                      activeExamId
                    )}`}
                  >
                    <FileSpreadsheet
                      className="size-4 text-primary"
                      strokeWidth={1.75}
                    />
                    <span>Tabulation Sheet</span>
                  </Link>
                </Button>

                <Button
                  asChild
                  variant="outline"
                  size="sm"
                  className="h-9 gap-1.5"
                >
                  <Link
                    href={`/results?examId=${encodeURIComponent(activeExamId)}`}
                  >
                    <FileText className="size-4 text-primary" strokeWidth={1.75} />
                    <span>Marksheets</span>
                  </Link>
                </Button>

                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => onSelectTab?.("seatPlan")}
                  className="h-9 gap-1.5"
                >
                  <LayoutGrid
                    className="size-4 text-text-secondary"
                    strokeWidth={1.75}
                  />
                  <span>Seat Plan</span>
                </Button>

                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => onSelectTab?.("examDuties")}
                  className="h-9 gap-1.5"
                >
                  <Briefcase
                    className="size-4 text-text-secondary"
                    strokeWidth={1.75}
                  />
                  <span>Invigilation Duties</span>
                </Button>
              </div>
            </section>
          </FadeInView>

          {/* 4. Structured Exam Overview Grid */}
          <FadeInView delay={0.08}>
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              {/* Left (7 cols): Class-wise Marks Submission Tracker */}
              <section
                aria-label="Class-wise Marks Submission Tracker"
                className="lg:col-span-7 rounded-xl border border-border bg-card p-5 sm:p-6 shadow-[var(--shadow-card)]"
              >
                <div className="flex items-center justify-between gap-3 mb-4 pb-3 border-b border-border">
                  <h3 className="text-[15px] font-bold text-foreground">
                    Class-wise Marks Submission
                  </h3>
                  <Badge variant="neutral" className="text-[11px] tabular-nums">
                    {computed.classGroups.length} Classes
                  </Badge>
                </div>

                {computed.classGroups.length === 0 ? (
                  <div className="py-12 text-center text-sm text-text-muted">
                    No classes or subjects configured for this exam.
                  </div>
                ) : (
                  <div className="space-y-4">
                    {computed.classGroups.map((group) => (
                      <div
                        key={group.classId}
                        className="rounded-xl border border-border bg-surface-sunken/40 overflow-hidden"
                      >
                        <div className="px-4 py-3 bg-surface border-b border-border flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="text-sm font-bold text-foreground truncate">
                              {group.className}
                            </span>
                            <span className="text-xs text-text-muted tabular-nums">
                              ({group.studentCount} students)
                            </span>
                          </div>
                          <Badge
                            variant={
                              group.totalSubjects > 0 &&
                              group.completedSubjects === group.totalSubjects
                                ? "success"
                                : group.completedSubjects > 0
                                ? "warning"
                                : "neutral"
                            }
                            className="text-[11px] tabular-nums shrink-0"
                          >
                            {group.completedSubjects}/{group.totalSubjects} Done
                          </Badge>
                        </div>

                        <div className="divide-y divide-border bg-card">
                          {group.subjects.map((subj) => {
                            const statusVariant =
                              subj.status === "Complete"
                                ? "success"
                                : subj.status === "Partial"
                                ? "warning"
                                : "neutral";
                            const marksHref = `/marks?examId=${encodeURIComponent(
                              activeExamId
                            )}&classId=${encodeURIComponent(
                              group.classId
                            )}&subjectId=${encodeURIComponent(subj.subjectId)}`;

                            return (
                              <Link
                                key={subj.subjectId}
                                href={marksHref}
                                className="group flex items-center justify-between gap-3 px-4 py-2.5 hover:bg-surface-hover/60 transition-colors"
                              >
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-2">
                                    <span className="text-[13.5px] font-semibold text-foreground group-hover:text-primary transition-colors truncate">
                                      {subj.subjectName}
                                    </span>
                                    {subj.groupName && (
                                      <Badge
                                        variant="outline"
                                        className="text-[10px] h-5 px-1.5 shrink-0"
                                      >
                                        {subj.groupName}
                                      </Badge>
                                    )}
                                  </div>
                                  <div className="flex items-center gap-2.5 mt-1.5">
                                    <div className="flex-1 max-w-[180px] h-1.5 rounded-full bg-surface-sunken overflow-hidden">
                                      <div
                                        className="h-full rounded-full transition-all duration-300"
                                        style={{
                                          width: `${Math.max(
                                            subj.pct,
                                            subj.enteredCount > 0 ? 5 : 0
                                          )}%`,
                                          backgroundColor:
                                            subj.status === "Complete"
                                              ? "var(--chart-3)"
                                              : subj.status === "Partial"
                                              ? "var(--chart-4)"
                                              : "var(--chart-7)",
                                        }}
                                      />
                                    </div>
                                    <span className="text-xs text-text-muted tabular-nums">
                                      {subj.enteredCount}/{subj.expectedCount}
                                    </span>
                                  </div>
                                </div>

                                <div className="flex items-center gap-2 shrink-0">
                                  <Badge
                                    variant={statusVariant}
                                    className="text-[11px]"
                                  >
                                    {subj.status}
                                  </Badge>
                                  <ArrowUpRight
                                    className="size-4 text-text-muted group-hover:text-primary transition-colors"
                                    strokeWidth={1.75}
                                  />
                                </div>
                              </Link>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Right (5 cols): Grade Distribution Performance Chart */}
              <section
                aria-label="Grade Distribution"
                className="lg:col-span-5 rounded-xl border border-border bg-card p-5 sm:p-6 shadow-[var(--shadow-card)]"
              >
                <div className="flex items-center justify-between gap-2 mb-4 pb-3 border-b border-border">
                  <h3 className="text-[15px] font-bold text-foreground">
                    Grade Distribution
                  </h3>
                  <Badge variant="neutral" className="text-[11px] tabular-nums">
                    {computed.resultsCount} Students
                  </Badge>
                </div>

                {!computed.hasResults ? (
                  <div className="py-16 text-center space-y-3">
                    <Award
                      className="size-8 text-text-muted/50 mx-auto"
                      strokeWidth={1.75}
                    />
                    <p className="text-sm font-medium text-text-muted">
                      No results generated yet
                    </p>
                    <Button asChild variant="outline" size="sm">
                      <Link
                        href={`/results?examId=${encodeURIComponent(
                          activeExamId
                        )}`}
                      >
                        Process Results
                      </Link>
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="h-64 w-full min-w-0">
                      <ResponsiveContainer width="100%" height={256} minWidth={0}>
                        <BarChart
                          data={computed.gradeDistribution}
                          margin={{ top: 8, right: 8, left: -20, bottom: 0 }}
                        >
                          <CartesianGrid
                            stroke="var(--border)"
                            strokeDasharray="3 3"
                            vertical={false}
                            opacity={0.75}
                          />
                          <XAxis
                            dataKey="grade"
                            tick={{ fill: "var(--text-muted)", fontSize: 12 }}
                            tickLine={false}
                            axisLine={false}
                          />
                          <YAxis
                            allowDecimals={false}
                            tick={{ fill: "var(--text-muted)", fontSize: 11 }}
                            tickLine={false}
                            axisLine={false}
                          />
                          <RechartsTooltip
                            cursor={CHART_BAR_CURSOR}
                            contentStyle={CHART_TOOLTIP_STYLE}
                            itemStyle={CHART_TOOLTIP_ITEM_STYLE}
                            labelStyle={CHART_TOOLTIP_LABEL_STYLE}
                            formatter={(value) => [value ?? 0, "Students"]}
                          />
                          <Bar
                            dataKey="count"
                            radius={[6, 6, 0, 0]}
                            isAnimationActive={!prefersReducedMotion}
                          >
                            {computed.gradeDistribution.map((entry) => (
                              <Cell key={entry.grade} fill={entry.color} />
                            ))}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    </div>

                    <div className="grid grid-cols-4 sm:grid-cols-7 gap-2 pt-3 border-t border-border">
                      {computed.gradeDistribution.map((item) => (
                        <div
                          key={item.grade}
                          className="rounded-lg bg-surface-sunken/70 border border-border/60 py-2 px-1.5 text-center"
                        >
                          <span
                            className="text-xs font-bold block"
                            style={{ color: item.color }}
                          >
                            {item.grade}
                          </span>
                          <span className="text-sm font-bold text-foreground tabular-nums">
                            {item.count}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </section>
            </div>
          </FadeInView>
        </>
      )}
    </div>
  );
}
