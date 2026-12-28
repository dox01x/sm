"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import type { PostgrestError } from "@supabase/supabase-js";
import { useQuery } from "@tanstack/react-query";
import { useReducedMotion } from "@/lib/hooks/use-reduced-motion";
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
  Award,
  Plus,
  ArrowUpRight,
  AlertCircle,
  RefreshCw,
  FileSpreadsheet,
  CreditCard,
  ClipboardCheck,
  CheckCircle2,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { fetchAllPages } from "@/lib/supabase/fetch-all";
import { queryKeys } from "@/lib/queries/query-keys";
import { getDhakaDateString } from "@/lib/date-utils";
import {
  pickDefaultExamId,
  type ExamDateRange,
} from "@/lib/exams/exam-status";
import {
  filterDisplayClasses,
  sortClassesByGrade,
} from "@/lib/class-normalization";
import { isNavItemVisible } from "@/lib/rbac";
import { useUserRole } from "@/lib/hooks/use-user-role";
import type { Exam } from "@/lib/database.types";
import { cn } from "@/lib/utils";
import {
  DASH_CARD,
  DASH_SECTION_TITLE,
} from "@/components/dashboard/dashboard-chrome";
import { ExamKpiStrip, type ExamKpiItem } from "./ExamKpiStrip";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/empty-state";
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
  seatPlansCount: number;
  dutiesCount: number;
  paperDistCount: number;
  paperReturnedCount: number;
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
  selectedExamId,
  initialExamId,
  scheduleRanges: providedRanges,
  isResolvingDefaultExam = false,
  loading = false,
  onSelectTab,
  onCreateExam,
}: {
  exams: Exam[];
  selectedExamId?: string;
  initialExamId?: string;
  scheduleRanges?: ReadonlyMap<string, ExamDateRange>;
  isResolvingDefaultExam?: boolean;
  loading?: boolean;
  onSelectTab?: (tab: string) => void;
  onCreateExam?: () => void;
}) {
  const [classFilter, setClassFilter] = useState<string>("all");
  const [pendingOnly, setPendingOnly] = useState<boolean>(false);
  const prefersReducedMotion = useReducedMotion();
  const { role } = useUserRole();
  const canViewStudents = !role || isNavItemVisible(role, "/students");
  const supabase = useMemo(() => createClient(), []);
  const todayIso = getDhakaDateString();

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
    return pickDefaultExamId(
      exams,
      providedRanges ?? new Map<string, ExamDateRange>(),
      todayIso
    );
  }, [
    selectedExamId,
    initialExamId,
    isResolvingDefaultExam,
    exams,
    providedRanges,
    todayIso,
  ]);

  useEffect(() => {
    setClassFilter("all");
  }, [activeExamId]);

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
        seatPlansRes,
        dutiesRes,
        paperAllRes,
        paperReturnedRes,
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
            .select(
              "id, student_id, exam_id, academic_year, total_marks, gpa, grade"
            )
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
        supabase
          .from("exam_seat_plans")
          .select("id", { count: "exact", head: true })
          .eq("exam_id", activeExamId),
        supabase
          .from("exam_duties")
          .select("id", { count: "exact", head: true })
          .eq("exam_id", activeExamId),
        supabase
          .from("exam_paper_distributions")
          .select("id", { count: "exact", head: true })
          .eq("exam_id", activeExamId),
        supabase
          .from("exam_paper_distributions")
          .select("id", { count: "exact", head: true })
          .eq("exam_id", activeExamId)
          .eq("status", "returned"),
      ]);

      if (schoolRes.error) {
        throw new Error(`School settings: ${schoolRes.error.message}`);
      }
      if (classesRes.error) {
        throw new Error(`Classes: ${classesRes.error.message}`);
      }
      if (subjectsRes.error) {
        throw new Error(`Subjects: ${subjectsRes.error.message}`);
      }
      if (studentsRes.error) {
        throw new Error(`Students: ${studentsRes.error.message}`);
      }
      if (configsRes.error) {
        throw new Error(`Subject configs: ${configsRes.error.message}`);
      }
      if (marksRes.error) {
        throw new Error(`Marks: ${marksRes.error.message}`);
      }
      if (resultsRes.error) {
        throw new Error(`Results: ${resultsRes.error.message}`);
      }
      if (schedulesRes.error) {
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
        seatPlansCount: seatPlansRes.error ? 0 : (seatPlansRes.count ?? 0),
        dutiesCount: dutiesRes.error ? 0 : (dutiesRes.count ?? 0),
        paperDistCount: paperAllRes.error ? 0 : (paperAllRes.count ?? 0),
        paperReturnedCount: paperReturnedRes.error ? 0 : (paperReturnedRes.count ?? 0),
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

    const { rows: scopedMarks, resolvedYear: marksResolvedYear } = selectYearRows(
      data.marks,
      data.currentAcademicYear
    );
    // Align results to the same academic year as marks whenever marks exist, preventing mixed-year dashboards
    const targetResultsYear =
      scopedMarks.length > 0 ? marksResolvedYear : data.currentAcademicYear;
    const { rows: scopedResults } = selectYearRows(
      data.results,
      targetResultsYear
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

      let trackedSubjects: SubjectRow[] = [];
      if (configuredForClass.length > 0) {
        trackedSubjects = configuredForClass;
      } else if (!hasExamConfigs || hasMarksForClass) {
        trackedSubjects = classSubjects;
      }

      if (classStudents.length === 0 || trackedSubjects.length === 0) {
        continue;
      }

      const isConfiguredOrActiveClass =
        configuredForClass.length > 0 || !hasExamConfigs || hasMarksForClass;

      if (isConfiguredOrActiveClass) {
        totalExaminees += classStudents.length;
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

        const targetCohort = isGroupSpecific
          ? applicableStudents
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

        const pct =
          effectiveExpected > 0
            ? Math.min(
                100,
                Math.round((enteredCount / effectiveExpected) * 100)
              )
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

    const totalSubjectsCount = classGroups.reduce(
      (sum, g) => sum + g.totalSubjects,
      0
    );
    const completedSubjectsCount = classGroups.reduce(
      (sum, g) => sum + g.completedSubjects,
      0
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
      totalActiveClassesCount,
      totalSubjectsCount,
      completedSubjectsCount,
      scheduledPapersCount: data.schedules.length,
    };
  }, [data]);

  const effectiveClassFilter = useMemo(() => {
    if (!computed || classFilter === "all") return "all";
    return computed.classGroups.some((g) => g.classId === classFilter)
      ? classFilter
      : "all";
  }, [computed, classFilter]);

  const filteredClassGroups = useMemo(() => {
    if (!computed) return [];
    return computed.classGroups
      .filter(
        (g) => effectiveClassFilter === "all" || g.classId === effectiveClassFilter
      )
      .map((g) => {
        if (!pendingOnly) return g;
        const remaining = g.subjects.filter(
          (s) => s.status === "Pending" || s.status === "Partial"
        );
        return { ...g, subjects: remaining };
      })
      .filter((g) => g.subjects.length > 0);
  }, [computed, effectiveClassFilter, pendingOnly]);

  const kpiItems: ExamKpiItem[] = useMemo(() => {
    if (!computed) return [];
    const passDisplay = computed.hasResults
      ? Number.isInteger(computed.passRate)
        ? `${computed.passRate}`
        : computed.passRate.toFixed(1)
      : "Pending";

    return [
      {
        id: "exam-kpi-examinees",
        label: "Examinees",
        value: computed.totalExaminees.toLocaleString(),
        badge: {
          text: `${computed.classGroups.length} ${
            computed.classGroups.length === 1 ? "class" : "classes"
          }`,
          tone: "neutral",
        },
        primaryFact: `${computed.scheduledPapersCount} scheduled paper${
          computed.scheduledPapersCount === 1 ? "" : "s"
        }`,
        secondaryFact: activeExam?.name.replace(/\bSEMESTER\b/g, "Semester"),
      },
      {
        id: "exam-kpi-subjects",
        label: "Subjects set",
        value: computed.configuredSubjectsCount.toLocaleString(),
        badge:
          computed.configuredSubjectsCount > 0
            ? { text: "Ready", tone: "accent" }
            : { text: "Default", tone: "neutral" },
        primaryFact: "Full marks & weight rules",
        secondaryFact: "Adjust marks per class",
        onClick: () => onSelectTab?.("subjectConfig"),
      },
      {
        id: "exam-kpi-marks",
        label: "Marks entered",
        value: computed.marksProgressPct,
        unit: "%",
        progressPct: computed.marksProgressPct,
        badge: {
          text: `${computed.completedSubjectsCount}/${computed.totalSubjectsCount} subjects`,
          tone:
            computed.marksProgressPct === 100
              ? "success"
              : computed.marksProgressPct > 0
                ? "warning"
                : "neutral",
        },
        primaryFact: `${computed.totalEnteredMarks.toLocaleString()} of ${computed.totalExpectedMarks.toLocaleString()} entries saved`,
        href: `/marks?examId=${encodeURIComponent(activeExamId)}`,
      },
      {
        id: "exam-kpi-results",
        label: "Pass rate",
        value: passDisplay,
        unit: computed.hasResults ? "%" : undefined,
        badge: computed.hasResults
          ? {
              text: `Avg GPA ${computed.avgGpa.toFixed(2)}`,
              tone: "success",
            }
          : { text: "Unpublished", tone: "neutral" },
        primaryFact: computed.hasResults
          ? `${computed.resultsCount.toLocaleString()} students graded`
          : "Process results after marks entry",
        secondaryFact: "Results & marksheets",
        href: `/results?examId=${encodeURIComponent(activeExamId)}`,
      },
    ];
  }, [computed, activeExam, activeExamId, onSelectTab]);

  if ((loading && exams.length === 0) || isResolvingDefaultExam) {
    return (
      <div className="space-y-5">
        <Skeleton className="h-32 rounded-2xl" />
        <Skeleton className="h-11 w-full rounded-xl" />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <Skeleton className="lg:col-span-7 h-80 rounded-2xl" />
          <Skeleton className="lg:col-span-5 h-80 rounded-2xl" />
        </div>
      </div>
    );
  }

  if (exams.length === 0) {
    return (
      <EmptyState
        icon={ClipboardCheck}
        title="No examinations created yet"
        description="Create an exam to set subject marks, seats, room duties, and enter marks."
        action={{
          label: "Create first exam",
          icon: Plus,
          variant: "default",
          onClick: () =>
            onCreateExam ? onCreateExam() : onSelectTab?.("exams"),
        }}
      />
    );
  }

  return (
    <div className="space-y-6">
      {/* Error state with explicit retry */}
      {isError && (
        <div className="rounded-2xl border border-[var(--danger-border)] bg-[var(--danger-bg)] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <AlertCircle
              className="size-5 text-[var(--danger-text)] shrink-0"
              strokeWidth={1.75}
            />
            <p className="text-sm font-medium text-foreground truncate">
              {error instanceof Error
                ? error.message
                : "Failed to load examination metrics"}
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void refetch()}
            disabled={isFetching}
            className="gap-1.5 shrink-0 border-border-strong bg-card"
          >
            <RefreshCw
              className={cn("size-4", isFetching && "animate-spin")}
              strokeWidth={1.75}
            />
            <span>Retry</span>
          </Button>
        </div>
      )}

      {/* Loading skeleton */}
      {isLoading && !computed && (
        <div className="space-y-5">
          <Skeleton className="h-32 rounded-2xl" />
          <Skeleton className="h-11 w-full rounded-xl" />
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <Skeleton className="lg:col-span-7 h-80 rounded-2xl" />
            <Skeleton className="lg:col-span-5 h-80 rounded-2xl" />
          </div>
        </div>
      )}

      {computed && (
        <>
          {/* 1. Unified Hairline KPI Strip */}
          <ExamKpiStrip
            items={kpiItems}
            ariaLabel="Selected examination summary metrics"
          />

          {/* 2. 6-Stage Exam Readiness Pipeline */}
          {(() => {
            const configuredClassCount = new Set(
              data?.configs
                .map((c) => data.subjects.find((s) => s.id === c.subject_id)?.class_id)
                .filter(Boolean)
            ).size;
            const totalClassCount =
              computed.totalActiveClassesCount ||
              computed.classGroups.length ||
              (data?.classes.length ?? 0);
            const scheduleDatesCount = new Set((data?.schedules || []).map((s) => s.exam_date)).size;
            const scheduledSlotsCount = data?.schedules.length ?? 0;
            const seatCount = data?.seatPlansCount ?? 0;
            const dutyCount = data?.dutiesCount ?? 0;
            const paperTotal = data?.paperDistCount ?? 0;
            const paperRet = data?.paperReturnedCount ?? 0;
            const isPublished = Boolean(activeExam?.is_published);

            type StageItem = {
              id: string;
              label: string;
              detail: string;
              done: boolean;
              partial?: boolean;
              tab?: string;
              href?: string;
            };

            const stages: StageItem[] = [
              {
                id: "config",
                label: "Subjects & marks",
                detail:
                  configuredClassCount > 0
                    ? `${configuredClassCount}/${totalClassCount} classes`
                    : "Using defaults",
                done:
                  totalClassCount > 0 &&
                  configuredClassCount > 0 &&
                  configuredClassCount >= totalClassCount,
                partial:
                  configuredClassCount > 0 && configuredClassCount < totalClassCount,
                tab: "subjectConfig",
              },
              {
                id: "schedule",
                label: "Exam schedule",
                detail:
                  scheduleDatesCount > 0
                    ? `${scheduleDatesCount} date${scheduleDatesCount === 1 ? "" : "s"} · ${scheduledSlotsCount} slot${scheduledSlotsCount === 1 ? "" : "s"}`
                    : "Not scheduled",
                done: scheduleDatesCount > 0,
                tab: "schedule",
              },
              {
                id: "seatPlan",
                label: "Seat plan",
                detail:
                  seatCount > 0
                    ? `${seatCount} room block${seatCount === 1 ? "" : "s"}`
                    : "Not allocated",
                done: seatCount > 0,
                tab: "seatPlan",
              },
              {
                id: "duties",
                label: "Exam duty",
                detail:
                  dutyCount > 0
                    ? `${dutyCount} assignment${dutyCount === 1 ? "" : "s"}`
                    : "Unassigned",
                done: dutyCount > 0,
                tab: "examDuties",
              },
              {
                id: "papers",
                label: "Paper checking",
                detail:
                  paperTotal > 0
                    ? `${paperRet}/${paperTotal} returned`
                    : "Not distributed",
                done:
                  paperTotal > 0 &&
                  paperRet >= paperTotal &&
                  (scheduledSlotsCount === 0 || paperTotal >= scheduledSlotsCount),
                partial:
                  paperTotal > 0 &&
                  (paperRet < paperTotal ||
                    (scheduledSlotsCount > 0 && paperTotal < scheduledSlotsCount)),
                tab: "paperChecking",
              },
              {
                id: "publish",
                label: "Marks & publish",
                detail: isPublished
                  ? "Published live"
                  : `${computed.marksProgressPct}% marks entered`,
                done: isPublished,
                partial: !isPublished && computed.marksProgressPct > 0,
                href:
                  computed.marksProgressPct >= 100
                    ? `/results/publish?examId=${encodeURIComponent(activeExamId)}`
                    : `/marks?examId=${encodeURIComponent(activeExamId)}`,
              },
            ];

            const completedCount = stages.filter((s) => s.done).length;
            const nextStage = stages.find((s) => !s.done);

            return (
              <section
                aria-label="Examination readiness pipeline"
                className={cn(DASH_CARD, "overflow-hidden")}
              >
                <div className="px-5 sm:px-6 py-4 border-b border-border flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <h2 className={DASH_SECTION_TITLE}>Examination readiness</h2>
                    <Badge
                      variant={completedCount === stages.length ? "success" : "neutral"}
                      className="tabular-nums"
                    >
                      {completedCount} of {stages.length} complete
                    </Badge>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    {canViewStudents && (
                      <Button asChild variant="outline" size="sm" className="h-9 rounded-lg border-border-strong bg-card gap-1.5">
                        <Link
                          href={
                            activeExamId
                              ? `/admit-cards?examId=${encodeURIComponent(activeExamId)}`
                              : "/admit-cards"
                          }
                        >
                          <CreditCard className="size-3.5 text-text-secondary" strokeWidth={1.75} />
                          <span>Admit cards</span>
                        </Link>
                      </Button>
                    )}
                    <Button asChild variant="outline" size="sm" className="h-9 rounded-lg border-border-strong bg-card gap-1.5">
                      <Link href={`/results?examId=${encodeURIComponent(activeExamId)}`}>
                        <FileSpreadsheet className="size-3.5 text-text-secondary" strokeWidth={1.75} />
                        <span>Results</span>
                      </Link>
                    </Button>
                    {nextStage &&
                      (nextStage.href ? (
                        <Button asChild size="sm" className="h-9 rounded-lg gap-1.5">
                          <Link href={nextStage.href}>
                            <span>Continue: {nextStage.label}</span>
                            <ArrowUpRight className="size-3.5" strokeWidth={1.75} />
                          </Link>
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => nextStage.tab && onSelectTab?.(nextStage.tab)}
                          className="h-9 rounded-lg gap-1.5"
                        >
                          <span>Continue: {nextStage.label}</span>
                          <ArrowUpRight className="size-3.5" strokeWidth={1.75} />
                        </Button>
                      ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 divide-y sm:divide-y-0 sm:divide-x divide-border">
                  {stages.map((stage, idx) => {
                    const inner = (
                      <div className="flex flex-col gap-1.5 text-left h-full">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[12.5px] font-semibold text-text-muted tabular-nums">
                            Step {idx + 1}
                          </span>
                          {stage.done ? (
                            <CheckCircle2
                              className="size-4 text-[var(--success)] shrink-0"
                              strokeWidth={2}
                            />
                          ) : stage.partial ? (
                            <span className="size-2.5 rounded-full bg-[var(--warning)] shrink-0" />
                          ) : (
                            <span className="size-2.5 rounded-full border border-border-strong shrink-0" />
                          )}
                        </div>
                        <span className="text-[14px] font-semibold text-foreground group-hover:text-[var(--link)] transition-colors">
                          {stage.label}
                        </span>
                        <span className="text-[13px] text-text-secondary tabular-nums">
                          {stage.detail}
                        </span>
                      </div>
                    );

                    const cellClass =
                      "group block w-full p-4 hover:bg-[var(--primary-pale)]/60 dark:hover:bg-[var(--accent)]/40 transition-colors cursor-pointer";

                    return stage.href ? (
                      <Link key={stage.id} href={stage.href} className={cellClass}>
                        {inner}
                      </Link>
                    ) : (
                      <button
                        key={stage.id}
                        type="button"
                        onClick={() => stage.tab && onSelectTab?.(stage.tab)}
                        className={cellClass}
                      >
                        {inner}
                      </button>
                    );
                  })}
                </div>
              </section>
            );
          })()}

          {/* 3. Operational Overview Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Left (7 cols): Class-wise marks submission */}
            <section
              aria-label="Class-wise marks submission"
              className={cn(DASH_CARD, "lg:col-span-7 overflow-hidden")}
            >
              <div className="px-5 sm:px-6 py-4 border-b border-border flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className={DASH_SECTION_TITLE}>
                    Class-wise marks submission
                  </h2>
                  <p className="text-[13px] text-text-muted mt-0.5 tabular-nums">
                    {computed.completedSubjectsCount} of{" "}
                    {computed.totalSubjectsCount} subjects completed across{" "}
                    {computed.classGroups.length}{" "}
                    {computed.classGroups.length === 1 ? "class" : "classes"}
                  </p>
                </div>

                {computed.classGroups.length > 0 && (
                  <div className="flex items-center gap-2 flex-wrap">
                    <Select
                      value={effectiveClassFilter}
                      onValueChange={setClassFilter}
                    >
                      <SelectTrigger
                        aria-label="Filter marks submission by class"
                        className="h-9 w-[150px] rounded-lg border-border-strong bg-card text-[13px]"
                      >
                        <SelectValue placeholder="All classes" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All classes</SelectItem>
                        {computed.classGroups.map((g) => (
                          <SelectItem key={g.classId} value={g.classId}>
                            {g.className}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>

                    <Select
                      value={pendingOnly ? "pending" : "all"}
                      onValueChange={(v) => setPendingOnly(v === "pending")}
                    >
                      <SelectTrigger
                        aria-label="Filter marks submission by status"
                        size="sm"
                        className="h-9 w-[144px] rounded-lg border-border-strong bg-card text-[13px]"
                      >
                        <SelectValue placeholder="All subjects" />
                      </SelectTrigger>
                      <SelectContent align="end">
                        <SelectItem value="all">All subjects</SelectItem>
                        <SelectItem value="pending">Pending only</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                )}
              </div>

              {computed.classGroups.length === 0 ? (
                <div className="py-12 px-5 text-center space-y-3">
                  <p className="text-[14px] text-text-muted">
                    No classes or subjects added for this exam yet.
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => onSelectTab?.("subjectConfig")}
                    className="border-border-strong"
                  >
                    Configure subjects
                  </Button>
                </div>
              ) : filteredClassGroups.length === 0 ? (
                <div className="py-12 px-5 text-center space-y-2.5">
                  {pendingOnly ? (
                    <>
                      <CheckCircle2
                        className="size-7 text-[var(--success-text)] mx-auto"
                        strokeWidth={1.75}
                      />
                      <p className="text-[14px] font-medium text-foreground">
                        All subjects in this view have complete marks
                      </p>
                    </>
                  ) : (
                    <p className="text-[14px] font-medium text-text-secondary">
                      No matching classes in this view
                    </p>
                  )}
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setClassFilter("all");
                      setPendingOnly(false);
                    }}
                  >
                    {pendingOnly ? "Show all subjects" : "Show all classes"}
                  </Button>
                </div>
              ) : (
                <div className="divide-y divide-border">
                  {filteredClassGroups.map((group) => {
                    const allDone =
                      group.totalSubjects > 0 &&
                      group.completedSubjects === group.totalSubjects;
                    return (
                      <div key={group.classId}>
                        <div className="px-5 sm:px-6 py-3 bg-background/60 border-b border-border flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="text-[14px] font-semibold text-foreground truncate">
                              {group.className}
                            </span>
                            <span className="text-[13px] text-text-muted tabular-nums">
                              · {group.studentCount} students
                            </span>
                          </div>
                          <Badge
                            variant={
                              allDone
                                ? "success"
                                : group.completedSubjects > 0
                                  ? "warning"
                                  : "neutral"
                            }
                            className="tabular-nums shrink-0"
                          >
                            {group.completedSubjects}/{group.totalSubjects} done
                          </Badge>
                        </div>

                        <div className="divide-y divide-border">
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
                                className="group flex items-center justify-between gap-3 px-5 sm:px-6 py-3 hover:bg-[var(--primary-pale)] dark:hover:bg-[var(--accent)] transition-colors"
                              >
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <span className="text-[14px] font-medium text-foreground group-hover:text-[var(--link)] transition-colors truncate">
                                      {subj.subjectName}
                                    </span>
                                    {subj.groupName && (
                                      <Badge
                                        variant="outline"
                                        className="h-5 px-1.5 text-[13px]"
                                      >
                                        {subj.groupName}
                                      </Badge>
                                    )}
                                  </div>
                                  <div className="flex items-center gap-2.5 mt-1.5">
                                    <div className="flex-1 max-w-[180px] h-1.5 rounded-full bg-secondary overflow-hidden">
                                      <div
                                        className="h-full rounded-full transition-[width] duration-300 motion-reduce:transition-none"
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
                                    <span className="text-[13px] text-text-muted tabular-nums">
                                      {subj.enteredCount}/{subj.expectedCount}
                                    </span>
                                  </div>
                                </div>

                                <div className="flex items-center gap-2 shrink-0">
                                  <Badge variant={statusVariant}>
                                    {subj.status}
                                  </Badge>
                                  <ArrowUpRight
                                    className="size-4 text-text-muted group-hover:text-[var(--link)] group-hover:translate-x-1 transition-transform motion-reduce:transition-none"
                                    strokeWidth={1.75}
                                  />
                                </div>
                              </Link>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Right (5 cols): Grade distribution */}
            <section
              aria-label="Grade distribution"
              className={cn(DASH_CARD, "lg:col-span-5 overflow-hidden")}
            >
              <div className="px-5 sm:px-6 py-4 border-b border-border flex items-center justify-between gap-2">
                <div>
                  <h2 className={DASH_SECTION_TITLE}>Grade distribution</h2>
                  <p className="text-[13px] text-text-muted mt-0.5 tabular-nums">
                    {computed.hasResults
                      ? `${computed.resultsCount.toLocaleString()} students graded`
                      : "Results not yet processed"}
                  </p>
                </div>
                {computed.hasResults && (
                  <Badge variant="success" className="tabular-nums">
                    GPA {computed.avgGpa.toFixed(2)}
                  </Badge>
                )}
              </div>

              <div className="p-5 sm:p-6">
                {!computed.hasResults ? (
                  <div className="py-12 text-center space-y-3">
                    <div className="size-10 rounded-lg bg-[var(--accent)] flex items-center justify-center mx-auto text-[var(--accent-foreground)]">
                      <Award className="size-5" strokeWidth={1.75} />
                    </div>
                    <p className="text-[14px] font-medium text-foreground">
                      No results generated yet
                    </p>
                    <p className="text-[13px] text-text-muted max-w-xs mx-auto">
                      Once teachers finish entering subject marks, process and
                      publish results to inspect grade spread.
                    </p>
                    <Button
                      asChild
                      variant="outline"
                      size="sm"
                      className="border-border-strong"
                    >
                      <Link
                        href={`/results?examId=${encodeURIComponent(
                          activeExamId
                        )}`}
                      >
                        Process results
                      </Link>
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-5">
                    <div className="h-64 w-full min-w-0">
                      <ResponsiveContainer
                        width="100%"
                        height={256}
                        minWidth={0}
                      >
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

                    <div className="grid grid-cols-4 sm:grid-cols-7 gap-2 sm:gap-0 sm:rounded-xl sm:border sm:border-border sm:divide-x sm:divide-border sm:overflow-hidden">
                      {computed.gradeDistribution.map((item) => (
                        <div
                          key={item.grade}
                          className="py-2.5 px-1.5 text-center bg-card max-sm:rounded-lg max-sm:border max-sm:border-border"
                        >
                          <span
                            className="text-[13px] font-semibold block"
                            style={{ color: item.color }}
                          >
                            {item.grade}
                          </span>
                          <span className="text-[14px] font-semibold text-foreground tabular-nums">
                            {item.count}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </section>
          </div>
        </>
      )}
    </div>
  );
}
