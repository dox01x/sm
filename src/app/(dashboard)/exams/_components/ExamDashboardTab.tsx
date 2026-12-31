"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import type { PostgrestError } from "@supabase/supabase-js";
import { useQuery } from "@tanstack/react-query";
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
  AlertCircle,
  Armchair,
  ArrowUpRight,
  Award,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  Clock,
  CreditCard,
  FileCheck2,
  FileSpreadsheet,
  Plus,
  RefreshCw,
  SlidersHorizontal,
  UserCheck,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { fetchAllPages } from "@/lib/supabase/fetch-all";
import { queryKeys } from "@/lib/queries/query-keys";
import {
  formatDhakaDate,
  formatTime12,
  getDhakaDateString,
} from "@/lib/date-utils";
import {
  pickDefaultExamId,
  type ExamDateRange,
} from "@/lib/exams/exam-status";
import {
  computeExamDashboardMetrics,
  type ExamDashboardClassRow,
  type ExamDashboardConfigRow,
  type ExamDashboardMarkRow,
  type ExamDashboardPayload,
  type ExamDashboardResultRow,
  type ExamDashboardScheduleRow,
  type ExamDashboardStudentRow,
  type ExamDashboardSubjectRow,
  type GradeDistributionItem,
  type ReadinessStageId,
} from "@/lib/exams/exam-dashboard-metrics";
import { isNavItemVisible } from "@/lib/rbac";
import { useUserRole } from "@/lib/hooks/use-user-role";
import { useReducedMotion } from "@/lib/hooks/use-reduced-motion";
import type { Exam } from "@/lib/database.types";
import { cn } from "@/lib/utils";
import {
  DASH_CARD,
  DASH_LINK,
  DASH_SECTION_TITLE,
} from "@/components/dashboard/dashboard-chrome";
import {
  CHART_BAR_CURSOR,
  DashboardChartTooltip,
} from "@/components/dashboard/chart-tooltip";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/empty-state";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const STAGE_ICONS: Record<ReadinessStageId, typeof SlidersHorizontal> = {
  config: SlidersHorizontal,
  schedule: CalendarDays,
  seatPlan: Armchair,
  duties: UserCheck,
  papers: FileCheck2,
  publish: Award,
};

function GradeBarTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: Array<{ payload?: GradeDistributionItem }>;
}) {
  if (!active || !payload?.length || !payload[0]?.payload) return null;
  const item = payload[0].payload;
  return (
    <DashboardChartTooltip
      title={`Grade ${item.grade}`}
      rows={[
        {
          label: "Students",
          value: item.count.toLocaleString(),
          color: item.color,
        },
        {
          label: "Share",
          value: `${item.sharePct.toFixed(1)}%`,
        },
      ]}
    />
  );
}

function ExamDashboardSkeleton() {
  return (
    <div
      className="space-y-6"
      aria-busy="true"
      aria-label="Loading examination overview"
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <Skeleton className="h-32 rounded-2xl" />
        <Skeleton className="h-32 rounded-2xl" />
        <Skeleton className="h-32 rounded-2xl" />
        <Skeleton className="h-32 rounded-2xl" />
      </div>
      <Skeleton className="h-44 rounded-2xl" />
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Skeleton className="lg:col-span-7 h-96 rounded-2xl" />
        <div className="lg:col-span-5 space-y-5">
          <Skeleton className="h-72 rounded-2xl" />
          <Skeleton className="h-56 rounded-2xl" />
        </div>
      </div>
    </div>
  );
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
  const [expandedClassIds, setExpandedClassIds] = useState<Set<string> | null>(
    null
  );
  const prefersReducedMotion = useReducedMotion();
  const { role } = useUserRole();
  const canViewStudents = !role || isNavItemVisible(role, "/students");
  const canViewResultReports =
    !role || isNavItemVisible(role, "/reports/results");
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
    setPendingOnly(false);
    setExpandedClassIds(null);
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
        fetchAllPages<ExamDashboardClassRow>((from, to) =>
          supabase
            .from("classes")
            .select("id, name, numeric_value")
            .order("numeric_value", { ascending: true })
            .order("id", { ascending: true })
            .range(from, to) as unknown as PromiseLike<{
            data: ExamDashboardClassRow[] | null;
            error: PostgrestError | null;
          }>
        ),
        fetchAllPages<ExamDashboardSubjectRow>((from, to) =>
          supabase
            .from("subjects")
            .select("id, name, class_id, group_name")
            .order("name", { ascending: true })
            .order("id", { ascending: true })
            .range(from, to) as unknown as PromiseLike<{
            data: ExamDashboardSubjectRow[] | null;
            error: PostgrestError | null;
          }>
        ),
        fetchAllPages<ExamDashboardStudentRow>((from, to) =>
          supabase
            .from("students")
            .select("id, class_id, section_id, group_name, status")
            .order("id", { ascending: true })
            .range(from, to) as unknown as PromiseLike<{
            data: ExamDashboardStudentRow[] | null;
            error: PostgrestError | null;
          }>
        ),
        fetchAllPages<ExamDashboardConfigRow>((from, to) =>
          supabase
            .from("exam_subject_config")
            .select("id, exam_id, subject_id, full_marks, weight_percent")
            .eq("exam_id", activeExamId)
            .order("id", { ascending: true })
            .range(from, to) as unknown as PromiseLike<{
            data: ExamDashboardConfigRow[] | null;
            error: PostgrestError | null;
          }>
        ),
        fetchAllPages<ExamDashboardMarkRow>((from, to) =>
          supabase
            .from("marks")
            .select("id, student_id, subject_id, exam_id, academic_year, total")
            .eq("exam_id", activeExamId)
            .order("id", { ascending: true })
            .range(from, to) as unknown as PromiseLike<{
            data: ExamDashboardMarkRow[] | null;
            error: PostgrestError | null;
          }>
        ),
        fetchAllPages<ExamDashboardResultRow>((from, to) =>
          supabase
            .from("results")
            .select(
              "id, student_id, exam_id, academic_year, total_marks, gpa, grade"
            )
            .eq("exam_id", activeExamId)
            .order("id", { ascending: true })
            .range(from, to) as unknown as PromiseLike<{
            data: ExamDashboardResultRow[] | null;
            error: PostgrestError | null;
          }>
        ),
        fetchAllPages<ExamDashboardScheduleRow>((from, to) =>
          supabase
            .from("exam_schedules")
            .select(
              "id, exam_id, class_id, subject_id, exam_date, start_time, end_time"
            )
            .eq("exam_id", activeExamId)
            .order("exam_date", { ascending: true })
            .order("start_time", { ascending: true })
            .order("id", { ascending: true })
            .range(from, to) as unknown as PromiseLike<{
            data: ExamDashboardScheduleRow[] | null;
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

      const fallbackYear = todayIso.slice(0, 4);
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
        paperReturnedCount: paperReturnedRes.error
          ? 0
          : (paperReturnedRes.count ?? 0),
      };
    },
  });

  const computed = useMemo(() => {
    if (!data) return null;
    return computeExamDashboardMetrics(data, {
      activeExamId,
      isPublished: Boolean(activeExam?.is_published),
      todayIso,
    });
  }, [data, activeExamId, activeExam?.is_published, todayIso]);

  const effectiveClassFilter = useMemo(() => {
    if (!computed || classFilter === "all") return "all";
    return computed.classGroups.some((g) => g.classId === classFilter)
      ? classFilter
      : "all";
  }, [computed, classFilter]);

  // Scope the Pending toggle count to the active class filter so the badge always matches the visible view
  const scopedPendingSubjectsCount = useMemo(() => {
    if (!computed) return 0;
    if (effectiveClassFilter === "all") return computed.pendingSubjectsCount;
    const match = computed.classGroups.find(
      (g) => g.classId === effectiveClassFilter
    );
    return match ? match.pendingSubjects : 0;
  }, [computed, effectiveClassFilter]);

  const filteredClassGroups = useMemo(() => {
    if (!computed) return [];
    const filtered = computed.classGroups
      .filter(
        (g) =>
          effectiveClassFilter === "all" || g.classId === effectiveClassFilter
      )
      .map((g) => {
        if (!pendingOnly) return g;
        const remaining = g.subjects.filter(
          (s) => s.status === "Pending" || s.status === "Partial"
        );
        return { ...g, subjects: remaining };
      })
      .filter((g) => g.subjects.length > 0);

    // Surface lowest-completion bottlenecks first when focusing on pending items
    if (pendingOnly) {
      return [...filtered].sort((a, b) => {
        if (a.completionPct !== b.completionPct) {
          return a.completionPct - b.completionPct;
        }
        return b.pendingSubjects - a.pendingSubjects;
      });
    }
    return filtered;
  }, [computed, effectiveClassFilter, pendingOnly]);

  // Default expansion: show first incomplete class (or all when filtered to 1-2 classes)
  const resolvedExpandedClassIds = useMemo(() => {
    if (expandedClassIds !== null) return expandedClassIds;
    const defaults = new Set<string>();
    if (filteredClassGroups.length === 0) return defaults;
    if (effectiveClassFilter !== "all" || filteredClassGroups.length <= 2) {
      for (const g of filteredClassGroups) defaults.add(g.classId);
      return defaults;
    }
    const firstIncomplete = filteredClassGroups.find(
      (g) => g.status !== "Complete"
    );
    defaults.add((firstIncomplete ?? filteredClassGroups[0]).classId);
    return defaults;
  }, [expandedClassIds, filteredClassGroups, effectiveClassFilter]);

  const toggleClassRow = (classId: string) => {
    setExpandedClassIds((prev) => {
      const next = new Set(prev ?? resolvedExpandedClassIds);
      if (next.has(classId)) next.delete(classId);
      else next.add(classId);
      return next;
    });
  };

  const allVisibleExpanded =
    filteredClassGroups.length > 0 &&
    filteredClassGroups.every((g) => resolvedExpandedClassIds.has(g.classId));

  const toggleExpandAllVisible = () => {
    if (allVisibleExpanded) {
      setExpandedClassIds(new Set());
    } else {
      setExpandedClassIds(new Set(filteredClassGroups.map((g) => g.classId)));
    }
  };

  if ((loading && exams.length === 0) || isResolvingDefaultExam) {
    return <ExamDashboardSkeleton />;
  }

  if (exams.length === 0) {
    return (
      <EmptyState
        icon={ClipboardCheck}
        title="No examinations created yet"
        description="Create an exam term to configure subject marks, schedule papers, allocate seats, assign duties, and publish results."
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

  const encodedExamId = encodeURIComponent(activeExamId);
  const marksRoute = activeExamId ? `/marks?examId=${encodedExamId}` : "/marks";
  const resultsRoute = activeExamId
    ? `/results?examId=${encodedExamId}`
    : "/results";
  const publishRoute = activeExamId
    ? `/results/publish?examId=${encodedExamId}`
    : "/results/publish";
  const admitRoute = activeExamId
    ? `/admit-cards?examId=${encodedExamId}`
    : "/admit-cards";

  const gradeChartSummary = computed?.hasResults
    ? `Grade distribution for ${computed.resultsCount} graded students: ${computed.gradeDistribution
        .filter((g) => g.count > 0)
        .map((g) => `${g.grade} ${g.count}`)
        .join(", ")}`
    : "Grade distribution chart";

  return (
    <div className="space-y-6">
      {/* Error state with explicit retry */}
      {isError && (
        <div
          role="alert"
          className="rounded-2xl border border-[var(--danger-border)] bg-[var(--danger-bg)] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div className="flex items-start sm:items-center gap-3 min-w-0">
            <AlertCircle
              className="size-5 text-[var(--danger-text)] shrink-0 mt-0.5 sm:mt-0"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <p className="text-sm font-medium text-foreground break-words">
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
            className="gap-1.5 shrink-0 border-border-strong bg-card min-h-11 sm:min-h-9"
          >
            <RefreshCw
              className={cn("size-4", isFetching && "animate-spin")}
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <span>Retry</span>
          </Button>
        </div>
      )}

      {/* Loading skeleton */}
      {isLoading && !computed && <ExamDashboardSkeleton />}

      {computed && (
        <>
          {/* 1. CONSOLIDATED HAIRLINE KPI STRIP */}
          <section aria-label="Examination key metrics">
            <div
              className={cn(
                DASH_CARD,
                "overflow-hidden grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4",
                "[&>*]:border-border",
                "max-sm:[&>*:not(:first-child)]:border-t",
                "sm:max-xl:[&>*:nth-child(2n)]:border-l sm:max-xl:[&>*:nth-child(n+3)]:border-t",
                "xl:[&>*:not(:first-child)]:border-l"
              )}
            >
              {/* Cell 1: Candidates */}
              <button
                type="button"
                onClick={() => onSelectTab?.("subjectConfig")}
                className="group flex flex-col p-4 sm:p-6 text-left min-w-0 transition-colors duration-150 motion-reduce:transition-none hover:bg-[var(--primary-pale)] dark:hover:bg-[var(--accent)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring cursor-pointer"
              >
                <div className="flex items-center justify-between gap-2 min-w-0 w-full">
                  <span className="text-[13px] font-semibold text-text-muted group-hover:text-[var(--link)] transition-colors truncate">
                    Candidates
                  </span>
                  <span className="text-xs font-semibold text-text-muted tabular-nums whitespace-nowrap shrink-0">
                    {computed.classGroups.length}{" "}
                    {computed.classGroups.length === 1 ? "class" : "classes"}
                  </span>
                </div>
                <p className="kpi-value mt-2.5 text-[26px] sm:text-[31px] leading-[1.08] font-medium tracking-[-0.025em] text-foreground tabular-nums truncate">
                  {computed.totalExaminees.toLocaleString()}
                </p>
                <p className="mt-auto pt-3 text-[13px] text-text-secondary tabular-nums truncate w-full">
                  {computed.configuredSubjectsCount > 0
                    ? `${computed.configuredSubjectsCount} subject rules · ${computed.scheduledPapersCount} slots`
                    : `${computed.totalSubjectsCount} active subjects · ${computed.scheduledPapersCount} slots`}
                </p>
              </button>

              {/* Cell 2: Marks entered */}
              <Link
                href={marksRoute}
                className="group flex flex-col p-4 sm:p-6 text-left min-w-0 transition-colors duration-150 motion-reduce:transition-none hover:bg-[var(--primary-pale)] dark:hover:bg-[var(--accent)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
              >
                <div className="flex items-center justify-between gap-2 min-w-0 w-full">
                  <span className="text-[13px] font-semibold text-text-muted group-hover:text-[var(--link)] transition-colors truncate">
                    Marks entered
                  </span>
                  <span
                    className={cn(
                      "text-xs font-semibold tabular-nums whitespace-nowrap shrink-0",
                      computed.marksProgressPct >= 100
                        ? "text-[var(--success-text)]"
                        : computed.marksProgressPct > 0
                          ? "text-[var(--warning-text)]"
                          : "text-text-muted"
                    )}
                  >
                    {computed.completedSubjectsCount}/
                    {computed.totalSubjectsCount} subjects
                  </span>
                </div>
                <p className="kpi-value mt-2.5 text-[26px] sm:text-[31px] leading-[1.08] font-medium tracking-[-0.025em] text-foreground tabular-nums truncate">
                  {computed.marksProgressPct}%
                </p>
                <p className="mt-auto pt-3 text-[13px] text-text-secondary tabular-nums truncate w-full">
                  {computed.totalEnteredMarks.toLocaleString()} of{" "}
                  {computed.totalExpectedMarks.toLocaleString()} entries
                </p>
              </Link>

              {/* Cell 3: Paper checking */}
              <button
                type="button"
                onClick={() => onSelectTab?.("paperChecking")}
                className="group flex flex-col p-4 sm:p-6 text-left min-w-0 transition-colors duration-150 motion-reduce:transition-none hover:bg-[var(--primary-pale)] dark:hover:bg-[var(--accent)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring cursor-pointer"
              >
                <div className="flex items-center justify-between gap-2 min-w-0 w-full">
                  <span className="text-[13px] font-semibold text-text-muted group-hover:text-[var(--link)] transition-colors truncate">
                    Paper checking
                  </span>
                  <span
                    className={cn(
                      "text-xs font-semibold tabular-nums whitespace-nowrap shrink-0",
                      computed.paperDistCount > 0 &&
                        computed.paperReturnedCount >= computed.paperDistCount
                        ? "text-[var(--success-text)]"
                        : computed.paperDistCount > 0
                          ? "text-[var(--warning-text)]"
                          : "text-text-muted"
                    )}
                  >
                    {computed.paperDistCount > 0
                      ? `${computed.paperReturnPct}% returned`
                      : "Not distributed"}
                  </span>
                </div>
                <p className="kpi-value mt-2.5 text-[26px] sm:text-[31px] leading-[1.08] font-medium tracking-[-0.025em] text-foreground tabular-nums truncate">
                  {computed.paperDistCount > 0
                    ? `${computed.paperReturnedCount}/${computed.paperDistCount}`
                    : "—"}
                </p>
                <p className="mt-auto pt-3 text-[13px] text-text-secondary tabular-nums truncate w-full">
                  {computed.paperDistCount === 0
                    ? "Distribute scripts to examiners"
                    : computed.paperReturnedCount >= computed.paperDistCount
                      ? "All distributed scripts returned"
                      : `${computed.paperDistCount - computed.paperReturnedCount} bundle${computed.paperDistCount - computed.paperReturnedCount === 1 ? "" : "s"} awaiting return`}
                </p>
              </button>

              {/* Cell 4: Result standing */}
              <Link
                href={resultsRoute}
                className="group flex flex-col p-4 sm:p-6 text-left min-w-0 transition-colors duration-150 motion-reduce:transition-none hover:bg-[var(--primary-pale)] dark:hover:bg-[var(--accent)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
              >
                <div className="flex items-center justify-between gap-2 min-w-0 w-full">
                  <span className="text-[13px] font-semibold text-text-muted group-hover:text-[var(--link)] transition-colors truncate">
                    Result standing
                  </span>
                  <span
                    className={cn(
                      "text-xs font-semibold tabular-nums whitespace-nowrap shrink-0",
                      computed.hasResults
                        ? computed.passRate >= 80
                          ? "text-[var(--success-text)]"
                          : "text-[var(--warning-text)]"
                        : "text-text-muted"
                    )}
                  >
                    {computed.hasResults
                      ? `GPA ${computed.avgGpa.toFixed(2)}`
                      : `Year ${computed.resolvedAcademicYear}`}
                  </span>
                </div>
                <p className="kpi-value mt-2.5 text-[26px] sm:text-[31px] leading-[1.08] font-medium tracking-[-0.025em] text-foreground tabular-nums truncate">
                  {computed.hasResults
                    ? `${computed.passRate.toFixed(1)}%`
                    : activeExam?.is_published
                      ? "Published"
                      : "Pending"}
                </p>
                <p className="mt-auto pt-3 text-[13px] text-text-secondary tabular-nums truncate w-full">
                  {computed.hasResults
                    ? `${computed.aPlusCount} A+ · ${computed.failCount} failed · ${computed.resultsCount.toLocaleString()} graded`
                    : "Generate results once marks are entered"}
                </p>
              </Link>
            </div>
          </section>

          {/* 2. 6-STAGE EXAMINATION READINESS PIPELINE */}
          <section
            aria-label="Examination readiness pipeline"
            className={cn(DASH_CARD, "overflow-hidden")}
          >
            <div className="px-5 sm:px-6 py-4 border-b border-border flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3 min-w-0">
                <h2 className={DASH_SECTION_TITLE}>Examination readiness</h2>
                <Badge
                  variant={
                    computed.completedStagesCount === computed.stages.length
                      ? "success"
                      : "neutral"
                  }
                  className="tabular-nums"
                >
                  {computed.completedStagesCount} of {computed.stages.length}{" "}
                  ready
                </Badge>

                {/* Compact 6-segment progress indicator */}
                <div
                  role="progressbar"
                  aria-label={`Examination readiness: ${computed.completedStagesCount} of ${computed.stages.length} stages ready across ${computed.totalActiveClassesCount} active classes`}
                  aria-valuemin={0}
                  aria-valuemax={computed.stages.length}
                  aria-valuenow={computed.completedStagesCount}
                  className="hidden sm:flex items-center gap-1"
                >
                  {computed.stages.map((stage) => (
                    <span
                      key={stage.id}
                      aria-hidden="true"
                      className={cn(
                        "h-1.5 w-6 rounded-full transition-colors duration-200",
                        stage.done
                          ? "bg-[var(--success)]"
                          : stage.partial
                            ? "bg-[var(--warning)]"
                            : stage.id === computed.nextStage?.id
                              ? "bg-primary/60"
                              : "bg-secondary"
                      )}
                    />
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                {canViewStudents && (
                  <Button
                    asChild
                    variant="outline"
                    size="sm"
                    className="min-h-11 sm:min-h-9 h-11 sm:h-9 rounded-lg border-border-strong bg-card gap-1.5"
                  >
                    <Link href={admitRoute}>
                      <CreditCard
                        className="size-4 text-text-secondary"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                      <span>Admit cards</span>
                    </Link>
                  </Button>
                )}

                <Button
                  asChild
                  variant="outline"
                  size="sm"
                  className="min-h-11 sm:min-h-9 h-11 sm:h-9 rounded-lg border-border-strong bg-card gap-1.5"
                >
                  <Link href={resultsRoute}>
                    <FileSpreadsheet
                      className="size-4 text-text-secondary"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    <span>Results</span>
                  </Link>
                </Button>

                {computed.nextStage ? (
                  computed.nextStage.href ? (
                    <Button
                      asChild
                      size="sm"
                      className="min-h-11 sm:min-h-9 h-11 sm:h-9 rounded-lg gap-1.5"
                    >
                      <Link href={computed.nextStage.href}>
                        <span>Continue: {computed.nextStage.label}</span>
                        <ArrowUpRight
                          className="size-4"
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                      </Link>
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      size="sm"
                      onClick={() =>
                        computed.nextStage?.tab &&
                        onSelectTab?.(computed.nextStage.tab)
                      }
                      className="min-h-11 sm:min-h-9 h-11 sm:h-9 rounded-lg gap-1.5"
                    >
                      <span>Continue: {computed.nextStage.label}</span>
                      <ArrowUpRight
                        className="size-4"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                    </Button>
                  )
                ) : (
                  <Button
                    asChild
                    size="sm"
                    className="min-h-11 sm:min-h-9 h-11 sm:h-9 rounded-lg gap-1.5"
                  >
                    <Link href={publishRoute}>
                      <span>View published results</span>
                      <ArrowUpRight
                        className="size-4"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                    </Link>
                  </Button>
                )}
              </div>
            </div>

            <div
              className={cn(
                "grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6",
                "[&>*]:border-border",
                "max-sm:[&>*:not(:first-child)]:border-t",
                "sm:max-lg:[&>*:nth-child(2n)]:border-l sm:max-lg:[&>*:nth-child(n+3)]:border-t",
                "lg:max-xl:[&>*:not(:nth-child(3n+1))]:border-l lg:max-xl:[&>*:nth-child(n+4)]:border-t",
                "xl:[&>*:not(:first-child)]:border-l"
              )}
            >
              {computed.stages.map((stage) => {
                const StageIcon = STAGE_ICONS[stage.id];
                const isNext = computed.nextStage?.id === stage.id;
                const statusLabel = stage.done
                  ? "Ready"
                  : stage.partial
                    ? "In progress"
                    : isNext
                      ? "Next up"
                      : "Pending";

                const inner = (
                  <div className="flex flex-col gap-2 text-left h-full">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={cn(
                          "inline-flex size-8 items-center justify-center rounded-lg border transition-colors",
                          stage.done
                            ? "border-[var(--success-border)] bg-[var(--success-bg)] text-[var(--success-text)]"
                            : isNext
                              ? "border-primary/25 bg-[var(--accent)] text-[var(--accent-foreground)]"
                              : "border-border bg-surface-sunken text-text-secondary"
                        )}
                      >
                        <StageIcon
                          className="size-4"
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                      </span>

                      <span
                        className={cn(
                          "inline-flex items-center gap-1 text-xs font-medium",
                          stage.done
                            ? "text-[var(--success-text)]"
                            : stage.partial
                              ? "text-[var(--warning-text)]"
                              : isNext
                                ? "text-[var(--link)]"
                                : "text-text-muted"
                        )}
                      >
                        {stage.done ? (
                          <CheckCircle2
                            className="size-3.5 shrink-0"
                            strokeWidth={2}
                            aria-hidden="true"
                          />
                        ) : stage.partial ? (
                          <Clock
                            className="size-3.5 shrink-0"
                            strokeWidth={2}
                            aria-hidden="true"
                          />
                        ) : isNext ? (
                          <span
                            aria-hidden="true"
                            className="size-2 rounded-full bg-primary shrink-0"
                          />
                        ) : (
                          <span
                            aria-hidden="true"
                            className="size-2 rounded-full border border-border-strong shrink-0"
                          />
                        )}
                        <span>{statusLabel}</span>
                      </span>
                    </div>

                    <div className="space-y-0.5 pt-0.5">
                      <span
                        className={cn(
                          "block text-[14px] font-semibold transition-colors",
                          isNext
                            ? "text-[var(--link)]"
                            : "text-foreground group-hover:text-[var(--link)]"
                        )}
                      >
                        {stage.label}
                      </span>
                      <span className="block text-[13px] text-text-secondary tabular-nums">
                        {stage.detail}
                      </span>
                    </div>
                  </div>
                );

                const cellClass = cn(
                  "group block w-full p-4 sm:p-5 transition-colors duration-150 motion-reduce:transition-none cursor-pointer focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
                  isNext
                    ? "bg-[var(--primary-pale)]/55 dark:bg-[var(--accent)]/35 hover:bg-[var(--primary-pale)] dark:hover:bg-[var(--accent)]/55"
                    : "hover:bg-[var(--primary-pale)]/60 dark:hover:bg-[var(--accent)]/40"
                );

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

          {/* 3. BALANCED 12-COLUMN OPERATIONAL WORKSPACE */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* LEFT (7 cols): Compact Expandable Class-wise Marks Ledger */}
            <section
              aria-label="Class-wise marks submission"
              className={cn(DASH_CARD, "lg:col-span-7 overflow-hidden")}
            >
              <div className="px-5 sm:px-6 py-4 border-b border-border flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <h2 className={DASH_SECTION_TITLE}>
                    Class-wise marks submission
                  </h2>
                  <p className="text-[13px] text-text-muted mt-0.5 tabular-nums">
                    {computed.completedSubjectsCount} of{" "}
                    {computed.totalSubjectsCount} subjects complete
                    {computed.pendingSubjectsCount > 0
                      ? ` · ${computed.pendingSubjectsCount} remaining`
                      : " · All complete"}
                  </p>
                </div>

                {computed.classGroups.length > 0 && (
                  <div className="flex items-center gap-2 flex-wrap">
                    {/* Fast 2-way All / Pending switcher */}
                    <div
                      role="group"
                      aria-label="Filter marks by completion status"
                      className="inline-flex items-center rounded-lg border border-border-strong bg-background p-0.5"
                    >
                      <button
                        type="button"
                        aria-pressed={!pendingOnly}
                        onClick={() => {
                          setPendingOnly(false);
                          setExpandedClassIds(null);
                        }}
                        className={cn(
                          "px-3 min-h-10 sm:min-h-8 rounded-md text-[13px] font-medium transition-colors cursor-pointer",
                          !pendingOnly
                            ? "bg-primary text-primary-foreground"
                            : "text-text-secondary hover:text-foreground"
                        )}
                      >
                        All
                      </button>
                      <button
                        type="button"
                        aria-pressed={pendingOnly}
                        onClick={() => {
                          setPendingOnly(true);
                          setExpandedClassIds(null);
                        }}
                        className={cn(
                          "px-3 min-h-10 sm:min-h-8 rounded-md text-[13px] font-medium transition-colors cursor-pointer tabular-nums",
                          pendingOnly
                            ? "bg-primary text-primary-foreground"
                            : "text-text-secondary hover:text-foreground"
                        )}
                      >
                        Pending
                        {scopedPendingSubjectsCount > 0
                          ? ` (${scopedPendingSubjectsCount})`
                          : ""}
                      </button>
                    </div>

                    <Select
                      value={effectiveClassFilter}
                      onValueChange={(value) => {
                        setClassFilter(value);
                        setExpandedClassIds(null);
                      }}
                    >
                      <SelectTrigger
                        aria-label="Filter marks submission by class"
                        className="h-11 sm:h-9 w-[148px] rounded-lg border-border-strong bg-card text-[13px]"
                      >
                        <SelectValue placeholder="All classes" />
                      </SelectTrigger>
                      <SelectContent align="end">
                        <SelectItem value="all">All classes</SelectItem>
                        {computed.classGroups.map((g) => (
                          <SelectItem key={g.classId} value={g.classId}>
                            {g.className}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}
              </div>

              {computed.classGroups.length === 0 ? (
                <div className="py-12 px-5 text-center space-y-3">
                  <p className="text-[14px] text-text-muted">
                    No active classes or subjects are linked to this examination
                    yet.
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => onSelectTab?.("subjectConfig")}
                    className="border-border-strong min-h-11 sm:min-h-9"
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
                        aria-hidden="true"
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
                      setExpandedClassIds(null);
                    }}
                    className="min-h-11 sm:min-h-9"
                  >
                    {pendingOnly ? "Show all subjects" : "Show all classes"}
                  </Button>
                </div>
              ) : (
                <>
                  {filteredClassGroups.length > 1 && (
                    <div className="px-5 sm:px-6 py-1.5 bg-surface-sunken/70 border-b border-border flex items-center justify-between gap-2 text-xs text-text-muted">
                      <span className="tabular-nums">
                        Showing {filteredClassGroups.length}{" "}
                        {filteredClassGroups.length === 1 ? "class" : "classes"}
                        {pendingOnly ? " · lowest completion first" : ""}
                      </span>
                      <button
                        type="button"
                        onClick={toggleExpandAllVisible}
                        className="font-medium text-[var(--link)] hover:underline cursor-pointer min-h-11 sm:min-h-8 inline-flex items-center"
                      >
                        {allVisibleExpanded ? "Collapse all" : "Expand all"}
                      </button>
                    </div>
                  )}

                  <div className="divide-y divide-border">
                    {filteredClassGroups.map((group) => {
                      const isExpanded = resolvedExpandedClassIds.has(
                        group.classId
                      );
                      const panelId = `class-subjects-${group.classId}`;
                      const statusVariant =
                        group.status === "Complete"
                          ? "success"
                          : group.status === "In progress"
                            ? "warning"
                            : "neutral";
                      const classFillScale =
                        Math.max(
                          group.completionPct,
                          group.enteredMarks > 0 ? 5 : 0
                        ) / 100;

                      return (
                        <div key={group.classId}>
                          <button
                            type="button"
                            aria-expanded={isExpanded}
                            aria-controls={panelId}
                            onClick={() => toggleClassRow(group.classId)}
                            className="group w-full px-5 sm:px-6 py-3.5 min-h-12 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 text-left transition-colors duration-150 motion-reduce:transition-none hover:bg-[var(--primary-pale)]/55 dark:hover:bg-[var(--accent)]/40 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring cursor-pointer"
                          >
                            <div className="flex items-center gap-2.5 min-w-0 flex-1">
                              {isExpanded ? (
                                <ChevronDown
                                  className="size-4 text-text-muted shrink-0"
                                  strokeWidth={1.75}
                                  aria-hidden="true"
                                />
                              ) : (
                                <ChevronRight
                                  className="size-4 text-text-muted shrink-0"
                                  strokeWidth={1.75}
                                  aria-hidden="true"
                                />
                              )}
                              <div className="min-w-0">
                                <div className="flex items-center gap-2 min-w-0">
                                  <span className="text-[14.5px] font-semibold text-foreground group-hover:text-[var(--link)] transition-colors truncate">
                                    {group.className}
                                  </span>
                                  <span className="text-[13px] text-text-muted tabular-nums whitespace-nowrap">
                                    {group.studentCount} students
                                  </span>
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-3 sm:gap-4 shrink-0 ml-6 sm:ml-0">
                              <div className="flex items-center gap-2">
                                <div className="w-20 sm:w-24 h-1.5 rounded-full bg-secondary overflow-hidden">
                                  <div
                                    className="h-full w-full rounded-full origin-left transition-transform duration-200 motion-reduce:transition-none"
                                    style={{
                                      transform: `scaleX(${classFillScale})`,
                                      backgroundColor:
                                        group.status === "Complete"
                                          ? "var(--success)"
                                          : group.status === "In progress"
                                            ? "var(--primary)"
                                            : "var(--chart-7)",
                                    }}
                                  />
                                </div>
                                <span className="text-[13px] font-medium text-foreground tabular-nums w-9 text-right">
                                  {group.completionPct}%
                                </span>
                              </div>

                              <Badge
                                variant={statusVariant}
                                className="tabular-nums"
                              >
                                {pendingOnly
                                  ? `${group.subjects.length} pending`
                                  : `${group.completedSubjects}/${group.totalSubjects}`}
                              </Badge>
                            </div>
                          </button>

                          {isExpanded && (
                            <div
                              id={panelId}
                              className="border-t border-border bg-surface-sunken/40 divide-y divide-border/80"
                            >
                              {group.subjects.map((subj) => {
                                const subjVariant =
                                  subj.status === "Complete"
                                    ? "success"
                                    : subj.status === "Partial"
                                      ? "warning"
                                      : "neutral";
                                const marksHref = `/marks?examId=${encodedExamId}&classId=${encodeURIComponent(
                                  group.classId
                                )}&subjectId=${encodeURIComponent(
                                  subj.subjectId
                                )}`;
                                const subjFillScale =
                                  Math.max(
                                    subj.pct,
                                    subj.enteredCount > 0 ? 5 : 0
                                  ) / 100;

                                return (
                                  <Link
                                    key={subj.subjectId}
                                    href={marksHref}
                                    className="group flex items-center justify-between gap-3 pl-10 sm:pl-12 pr-5 sm:pr-6 py-3 min-h-12 hover:bg-[var(--primary-pale)] dark:hover:bg-[var(--accent)] transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
                                  >
                                    <div className="min-w-0 flex-1">
                                      <div className="flex items-center gap-2 flex-wrap">
                                        <span className="text-[13.5px] font-medium text-foreground group-hover:text-[var(--link)] transition-colors truncate">
                                          {subj.subjectName}
                                        </span>
                                        {subj.groupName && (
                                          <Badge
                                            variant="outline"
                                            className="h-6 px-1.5 text-xs"
                                          >
                                            {subj.groupName}
                                          </Badge>
                                        )}
                                      </div>
                                      <div className="flex items-center gap-2.5 mt-1">
                                        <div className="flex-1 max-w-[150px] h-1.5 rounded-full bg-secondary overflow-hidden">
                                          <div
                                            className="h-full w-full rounded-full origin-left transition-transform duration-200 motion-reduce:transition-none"
                                            style={{
                                              transform: `scaleX(${subjFillScale})`,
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
                                          {subj.enteredCount}/
                                          {subj.expectedCount}
                                        </span>
                                      </div>
                                    </div>

                                    <div className="flex items-center gap-2 shrink-0">
                                      <Badge variant={subjVariant}>
                                        {subj.status}
                                      </Badge>
                                      <ArrowUpRight
                                        className="size-4 text-text-muted group-hover:text-[var(--link)] transition-colors"
                                        strokeWidth={1.75}
                                        aria-hidden="true"
                                      />
                                    </div>
                                  </Link>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </section>

            {/* RIGHT (5 cols): Dual Analytical & Exam-Day Logistics Stack */}
            <div className="lg:col-span-5 space-y-5 min-w-0">
              {/* Card A: Grade distribution & standing */}
              <section
                aria-label="Grade distribution"
                className={cn(DASH_CARD, "overflow-hidden")}
              >
                <div className="px-5 sm:px-6 py-4 border-b border-border flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <h2 className={DASH_SECTION_TITLE}>Grade distribution</h2>
                    <p className="text-[13px] text-text-muted mt-0.5 tabular-nums">
                      {computed.hasResults
                        ? `${computed.resultsCount.toLocaleString()} students graded`
                        : "Results not yet processed"}
                    </p>
                  </div>
                  <Link
                    href={resultsRoute}
                    className={cn(DASH_LINK, "whitespace-nowrap shrink-0")}
                  >
                    Open results
                  </Link>
                </div>

                {!computed.hasResults ? (
                  <div className="p-6 text-center space-y-3">
                    <div className="size-10 rounded-xl bg-[var(--accent)] flex items-center justify-center mx-auto text-[var(--accent-foreground)]">
                      <Award
                        className="size-5"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                    </div>
                    <div className="space-y-1">
                      <p className="text-[14.5px] font-semibold text-foreground">
                        No results processed yet
                      </p>
                      <p className="text-[13px] text-text-muted max-w-xs mx-auto tabular-nums">
                        {computed.marksProgressPct > 0
                          ? `${computed.marksProgressPct}% of subject marks are entered. Process results when teachers finish submitting.`
                          : "Once teachers enter subject marks, process results to review pass rate and grade distribution."}
                      </p>
                    </div>
                    <div className="flex items-center justify-center gap-2 pt-1 flex-wrap">
                      <Button
                        asChild
                        variant="outline"
                        size="sm"
                        className="border-border-strong min-h-11 sm:min-h-9"
                      >
                        <Link href={resultsRoute}>Process results</Link>
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div>
                    {/* Flush hairline 4-stat standing strip (no nested card border) */}
                    <dl className="grid grid-cols-2 sm:grid-cols-4 border-b border-border divide-y sm:divide-y-0 sm:divide-x divide-border bg-surface-sunken/40">
                      <div className="px-3 py-3 text-center">
                        <dt className="text-xs font-medium text-text-muted">
                          Pass rate
                        </dt>
                        <dd className="text-[15px] font-semibold text-[var(--success-text)] tabular-nums mt-0.5">
                          {computed.passRate.toFixed(1)}%
                        </dd>
                      </div>
                      <div className="px-3 py-3 text-center max-sm:border-l max-sm:border-border">
                        <dt className="text-xs font-medium text-text-muted">
                          Avg GPA
                        </dt>
                        <dd className="text-[15px] font-semibold text-foreground tabular-nums mt-0.5">
                          {computed.avgGpa.toFixed(2)}
                        </dd>
                      </div>
                      <div className="px-3 py-3 text-center">
                        <dt className="text-xs font-medium text-text-muted">
                          A+ grades
                        </dt>
                        <dd className="text-[15px] font-semibold text-[var(--link)] tabular-nums mt-0.5">
                          {computed.aPlusCount}
                        </dd>
                      </div>
                      <div className="px-3 py-3 text-center max-sm:border-l max-sm:border-border">
                        <dt className="text-xs font-medium text-text-muted">
                          Failed
                        </dt>
                        <dd
                          className={cn(
                            "text-[15px] font-semibold tabular-nums mt-0.5",
                            computed.failCount > 0
                              ? "text-[var(--danger-text)]"
                              : "text-text-muted"
                          )}
                        >
                          {computed.failCount}
                        </dd>
                      </div>
                    </dl>

                    <div
                      className="p-5 sm:p-6"
                      role="img"
                      aria-label={gradeChartSummary}
                    >
                      <div className="h-52 w-full min-w-0">
                        <ResponsiveContainer
                          width="100%"
                          height={208}
                          minWidth={0}
                        >
                          <BarChart
                            data={computed.gradeDistribution}
                            margin={{ top: 6, right: 6, left: -22, bottom: 0 }}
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
                              content={<GradeBarTooltip />}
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
                    </div>

                    {/* Flush bottom hairline grade tally */}
                    <div className="border-t border-border grid grid-cols-4 sm:grid-cols-7 divide-y sm:divide-y-0 sm:divide-x divide-border bg-surface-sunken/30">
                      {computed.gradeDistribution.map((item, idx) => (
                        <div
                          key={item.grade}
                          className={cn(
                            "py-2.5 px-1 text-center",
                            idx % 4 !== 0 && "max-sm:border-l max-sm:border-border"
                          )}
                        >
                          <span
                            className="text-xs font-semibold block"
                            style={{ color: item.color }}
                          >
                            {item.grade}
                          </span>
                          <span className="text-[14px] font-semibold text-foreground tabular-nums block">
                            {item.count}
                          </span>
                          <span className="text-xs text-text-muted tabular-nums block">
                            {Math.round(item.sharePct)}%
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </section>

              {/* Card B: Exam schedule & hall logistics */}
              <section
                aria-label="Exam schedule and hall logistics"
                className={cn(DASH_CARD, "overflow-hidden")}
              >
                <div className="px-5 sm:px-6 py-4 border-b border-border flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <h2 className={DASH_SECTION_TITLE}>
                      Schedule &amp; logistics
                    </h2>
                    {computed.scheduleFocus.mode === "today" && (
                      <Badge variant="default" dot>
                        Today
                      </Badge>
                    )}
                    {computed.scheduleFocus.mode === "upcoming" && (
                      <Badge variant="info">Upcoming</Badge>
                    )}
                    {computed.scheduleFocus.mode === "past" && (
                      <Badge variant="neutral">Completed</Badge>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => onSelectTab?.("schedule")}
                    className={cn(
                      DASH_LINK,
                      "whitespace-nowrap shrink-0 cursor-pointer"
                    )}
                  >
                    Full schedule
                  </button>
                </div>

                {computed.scheduleFocus.mode === "none" ? (
                  <div className="px-5 sm:px-6 py-7 text-center space-y-2.5">
                    <p className="text-[14px] font-medium text-foreground">
                      No exam dates scheduled yet
                    </p>
                    <p className="text-[13px] text-text-muted">
                      Add dates and shifts to generate admit cards, hall seats,
                      and invigilation rosters.
                    </p>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => onSelectTab?.("schedule")}
                      className="border-border-strong min-h-11 sm:min-h-9"
                    >
                      Set up schedule
                    </Button>
                  </div>
                ) : (
                  <div className="divide-y divide-border">
                    {computed.scheduleFocus.days.map((day) => {
                      const visibleSlots = day.slots.slice(0, 4);
                      const hiddenCount = Math.max(
                        0,
                        day.slots.length - visibleSlots.length
                      );

                      return (
                        <div key={day.date} className="px-5 sm:px-6 py-4">
                          <div className="flex items-center justify-between gap-2 mb-2.5">
                            <span className="text-[13.5px] font-semibold text-foreground tabular-nums">
                              {formatDhakaDate(day.date, {
                                weekday: "short",
                                day: "2-digit",
                                month: "short",
                                year: "numeric",
                              })}
                            </span>
                            <span className="text-xs text-text-muted tabular-nums">
                              {day.slots.length}{" "}
                              {day.slots.length === 1 ? "paper" : "papers"}
                            </span>
                          </div>

                          <ul className="space-y-2">
                            {visibleSlots.map((slot) => {
                              const timeWindow = slot.startTime
                                ? slot.endTime
                                  ? `${formatTime12(slot.startTime)} – ${formatTime12(slot.endTime)}`
                                  : formatTime12(slot.startTime)
                                : "";

                              return (
                                <li
                                  key={slot.id}
                                  className="flex items-center justify-between gap-3 text-[13.5px]"
                                >
                                  <div className="min-w-0 flex items-center gap-2">
                                    <Badge
                                      variant="neutral"
                                      className="h-6 px-2 text-xs shrink-0"
                                    >
                                      {slot.className}
                                    </Badge>
                                    <span className="font-medium text-foreground truncate">
                                      {slot.subjectName}
                                    </span>
                                  </div>
                                  {timeWindow && (
                                    <span className="text-xs text-text-muted tabular-nums whitespace-nowrap shrink-0">
                                      {timeWindow}
                                    </span>
                                  )}
                                </li>
                              );
                            })}
                          </ul>

                          {hiddenCount > 0 && (
                            <button
                              type="button"
                              onClick={() => onSelectTab?.("schedule")}
                              className="mt-1.5 min-h-11 sm:min-h-8 inline-flex items-center text-xs font-medium text-[var(--link)] hover:underline cursor-pointer"
                            >
                              +{hiddenCount} more{" "}
                              {hiddenCount === 1 ? "paper" : "papers"} on this
                              date
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Bottom 3-column Logistics Quick Strip */}
                <div className="border-t border-border grid grid-cols-3 divide-x divide-border bg-surface-sunken/40">
                  <button
                    type="button"
                    onClick={() => onSelectTab?.("seatPlan")}
                    className="group py-3 px-3 min-h-12 text-left transition-colors hover:bg-[var(--primary-pale)] dark:hover:bg-[var(--accent)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring cursor-pointer"
                  >
                    <span className="block text-xs font-medium text-text-muted group-hover:text-[var(--link)] transition-colors truncate">
                      Seat blocks
                    </span>
                    <span className="block text-[15px] font-semibold text-foreground tabular-nums mt-0.5">
                      {computed.seatPlansCount}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onSelectTab?.("examDuties")}
                    className="group py-3 px-3 min-h-12 text-left transition-colors hover:bg-[var(--primary-pale)] dark:hover:bg-[var(--accent)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring cursor-pointer"
                  >
                    <span className="block text-xs font-medium text-text-muted group-hover:text-[var(--link)] transition-colors truncate">
                      Duty roster
                    </span>
                    <span className="block text-[15px] font-semibold text-foreground tabular-nums mt-0.5">
                      {computed.dutiesCount}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onSelectTab?.("paperChecking")}
                    className="group py-3 px-3 min-h-12 text-left transition-colors hover:bg-[var(--primary-pale)] dark:hover:bg-[var(--accent)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring cursor-pointer"
                  >
                    <span className="block text-xs font-medium text-text-muted group-hover:text-[var(--link)] transition-colors truncate">
                      Scripts returned
                    </span>
                    <span className="block text-[15px] font-semibold text-foreground tabular-nums mt-0.5">
                      {computed.paperReturnedCount}/{computed.paperDistCount}
                    </span>
                  </button>
                </div>
              </section>
            </div>
          </div>

          {/* 4. CLASS-WISE RESULT SUMMARY TABLE (Only rendered when graded results exist) */}
          {computed.classResultSummaries.length > 0 && (
            <section
              aria-label="Class-wise result summary"
              className={cn(DASH_CARD, "overflow-hidden")}
            >
              <div className="px-5 sm:px-6 py-4 border-b border-border flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className={DASH_SECTION_TITLE}>
                    Class-wise result summary
                  </h2>
                  <p className="text-[13px] text-text-muted mt-0.5 tabular-nums">
                    Academic year {computed.resolvedAcademicYear} ·{" "}
                    {computed.classResultSummaries.length}{" "}
                    {computed.classResultSummaries.length === 1
                      ? "class"
                      : "classes"}{" "}
                    graded
                  </p>
                </div>
                {canViewResultReports && (
                  <Link
                    href={`/reports/results?examId=${encodedExamId}`}
                    className={cn(DASH_LINK, "whitespace-nowrap shrink-0")}
                  >
                    Result analytics
                  </Link>
                )}
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-surface-sunken/85 border-b border-border text-[13px] font-semibold text-text-muted">
                      <th scope="col" className="py-3 pl-5 sm:pl-6 pr-3">
                        Class
                      </th>
                      <th scope="col" className="py-3 px-3 text-right">
                        Graded
                      </th>
                      <th scope="col" className="py-3 px-3 text-right">
                        Passed
                      </th>
                      <th scope="col" className="py-3 px-3 text-right">
                        Failed
                      </th>
                      <th scope="col" className="py-3 px-3 text-right">
                        A+
                      </th>
                      <th scope="col" className="py-3 px-3">
                        Pass rate
                      </th>
                      <th scope="col" className="py-3 px-3 text-right">
                        Avg GPA
                      </th>
                      <th
                        scope="col"
                        className="py-3 pl-3 pr-5 sm:pr-6 text-right"
                      >
                        Sheet
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border text-[13.5px]">
                    {computed.classResultSummaries.map((row) => (
                      <tr
                        key={row.classId}
                        className="hover:bg-[var(--primary-pale)]/55 dark:hover:bg-[var(--accent)]/40 transition-colors"
                      >
                        <td className="py-3 pl-5 sm:pl-6 pr-3 font-semibold text-foreground whitespace-nowrap">
                          {row.className}
                        </td>
                        <td className="py-3 px-3 text-right text-text-secondary tabular-nums">
                          {row.gradedCount}
                        </td>
                        <td className="py-3 px-3 text-right text-[var(--success-text)] font-medium tabular-nums">
                          {row.passedCount}
                        </td>
                        <td
                          className={cn(
                            "py-3 px-3 text-right font-medium tabular-nums",
                            row.failCount > 0
                              ? "text-[var(--danger-text)]"
                              : "text-text-muted"
                          )}
                        >
                          {row.failCount}
                        </td>
                        <td className="py-3 px-3 text-right text-foreground font-medium tabular-nums">
                          {row.aPlusCount}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <div className="flex items-center gap-2.5">
                            <div className="w-20 h-1.5 rounded-full bg-secondary overflow-hidden shrink-0">
                              <div
                                className="h-full w-full rounded-full origin-left"
                                style={{
                                  transform: `scaleX(${Math.min(100, row.passRate) / 100})`,
                                  backgroundColor:
                                    row.passRate >= 80
                                      ? "var(--success)"
                                      : row.passRate >= 60
                                        ? "var(--warning)"
                                        : "var(--danger)",
                                }}
                              />
                            </div>
                            <span className="font-medium text-foreground tabular-nums">
                              {row.passRate.toFixed(1)}%
                            </span>
                          </div>
                        </td>
                        <td className="py-3 px-3 text-right font-semibold text-foreground tabular-nums">
                          {row.avgGpa.toFixed(2)}
                        </td>
                        <td className="py-2 pl-3 pr-5 sm:pr-6 text-right whitespace-nowrap">
                          <Link
                            href={`/results?examId=${encodedExamId}&classId=${encodeURIComponent(row.classId)}`}
                            className="inline-flex items-center gap-1 min-h-11 sm:min-h-8 text-[13px] font-medium text-[var(--link)] hover:underline"
                          >
                            <span>View</span>
                            <ArrowUpRight
                              className="size-3.5"
                              strokeWidth={1.75}
                              aria-hidden="true"
                            />
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
