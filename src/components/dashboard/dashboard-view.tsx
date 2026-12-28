"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import dynamic from "next/dynamic";
import Link from "next/link";
import { toast } from "sonner";
import {
  Building2,
  RefreshCw,
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/empty-state";
import { WidgetErrorBoundary } from "@/components/feedback/widget-error-boundary";
import { filterDisplayClasses } from "@/lib/class-normalization";
import { isNavItemVisible, isValidRole } from "@/lib/rbac";
import { cn } from "@/lib/utils";
import type { DateRangePreset } from "@/lib/dashboard/dashboard-service";
import { SURFACE_ALERT_DANGER } from "@/components/ui/surface";
import { DASH_CARD } from "./dashboard-chrome";
import { DashboardSkeleton } from "./dashboard-skeleton";
import { DashboardHeader } from "./dashboard-header";
import { QuickActionsWidget } from "./quick-actions-widget";
import { AttentionStrip } from "./attention-strip";
import { KpiGrid } from "./kpi-grid";
import { FinancePulseCard } from "./finance-pulse-card";
import { ClassOverviewTable } from "./class-overview-table";
import { RecentReceiptsCard } from "./recent-receipts-card";
import { DrilldownModal } from "./drilldown-modal";
import type {
  DashboardClassOption,
  DashboardData,
  TransactionItem,
} from "./types";

const PerformanceTimelineCard = dynamic(
  () =>
    import("./performance-timeline-card").then(
      (mod) => mod.PerformanceTimelineCard
    ),
  {
    ssr: false,
    loading: () => <Skeleton className="h-[412px] w-full rounded-2xl" />,
  }
);

const InstitutionalPulseRow = dynamic(
  () =>
    import("./institutional-pulse-row").then(
      (mod) => mod.InstitutionalPulseRow
    ),
  {
    ssr: false,
    loading: () => (
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-12 gap-5">
        <Skeleton className="xl:col-span-5 h-72 rounded-2xl" />
        <Skeleton className="xl:col-span-3 h-72 rounded-2xl" />
        <Skeleton className="md:col-span-2 xl:col-span-4 h-72 rounded-2xl" />
      </div>
    ),
  }
);

interface Props {
  initialData?: DashboardData | null;
  role: string;
  userName: string;
}

function buildDisplayClassOptions(
  rawClasses: DashboardClassOption[],
  distribution: { classId?: string; className: string; count: number }[]
): DashboardClassOption[] {
  if (!rawClasses || rawClasses.length === 0) return [];
  const countMap = new Map<string, number>();
  for (const item of distribution) {
    if (item.classId) {
      countMap.set(item.classId, item.count);
    } else {
      const matched = rawClasses.find((c) => c.name === item.className);
      if (matched) countMap.set(matched.id, item.count);
    }
  }
  return filterDisplayClasses(rawClasses, countMap);
}

export function DashboardView({ initialData, role, userName }: Props) {
  const router = useRouter();
  const searchParams = useSearchParams();

  const initialRange = (searchParams.get("range") ||
    initialData?.dateBounds?.preset ||
    "30d") as DateRangePreset;
  const initialClass = searchParams.get("classId") || undefined;

  const [data, setData] = useState<DashboardData | null>(initialData || null);
  const [availableClasses, setAvailableClasses] = useState<
    DashboardClassOption[]
  >(() => initialData?.classes || []);
  const [activeRange, setActiveRange] = useState<DateRangePreset>(initialRange);
  const [activeClassId, setActiveClassId] = useState<string | undefined>(
    initialClass
  );
  const [loading, setLoading] = useState(!initialData);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date>(() =>
    initialData?.timestamp ? new Date(initialData.timestamp) : new Date(0)
  );
  const [selectedTx, setSelectedTx] = useState<TransactionItem | null>(null);
  const [checklistDismissed, setChecklistDismissed] = useState(true);
  const [checklistOpen, setChecklistOpen] = useState(true);
  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    try {
      const dismissed =
        window.localStorage.getItem("dashboard_onboarding_dismissed") ===
        "true";
      setChecklistDismissed(dismissed);
    } catch {
      setChecklistDismissed(false);
    }
  }, []);

  const activeClassIdRef = useRef<string | undefined>(activeClassId);
  useEffect(() => {
    activeClassIdRef.current = activeClassId;
  }, [activeClassId]);

  useEffect(() => {
    if (initialData) {
      setData(initialData);
      if (!activeClassIdRef.current) {
        setAvailableClasses(initialData.classes || []);
      }
      if (initialData.timestamp) {
        setLastUpdated(new Date(initialData.timestamp));
      }
      setLoading(false);
    }
  }, [initialData]);

  const fetchStats = useCallback(
    async (
      r: DateRangePreset,
      c: string | undefined,
      showIndicator = true
    ) => {
      abortControllerRef.current?.abort();
      const controller = new AbortController();
      abortControllerRef.current = controller;

      if (showIndicator) setRefreshing(true);
      setError(null);

      try {
        const query = new URLSearchParams();
        query.set("range", r);
        if (c) query.set("classId", c);

        const res = await fetch(`/api/dashboard/stats?${query.toString()}`, {
          signal: controller.signal,
        });

        if (controller.signal.aborted) return;

        if (!res.ok) {
          const errPayload = (await res.json().catch(() => null)) as {
            error?: string;
          } | null;
          throw new Error(
            errPayload?.error ||
              `Failed to load dashboard data (HTTP ${res.status})`
          );
        }

        const result = (await res.json()) as {
          success?: boolean;
          data?: DashboardData;
          error?: string;
        };

        if (controller.signal.aborted) return;

        if (!result.success || !result.data) {
          throw new Error(result.error || "Failed to load dashboard data");
        }

        setData(result.data);
        if (!c) {
          setAvailableClasses(
            buildDisplayClassOptions(
              result.data.classes || [],
              result.data.students?.classDistribution || []
            )
          );
        }
        setLastUpdated(new Date());
      } catch (err: unknown) {
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
        const message =
          err instanceof Error ? err.message : "An unexpected error occurred";
        setError(message);
        toast.error("Could not refresh dashboard. Try again.");
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    []
  );

  useEffect(() => {
    if (!initialData) {
      void fetchStats(activeRange, activeClassId, false);
    }
    return () => {
      abortControllerRef.current?.abort();
    };
    // Initial client fetch only when SSR initialData was absent
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const syncUrlParams = useCallback(
    (nextRange: DateRangePreset, nextClassId?: string) => {
      if (typeof window === "undefined") return;
      const params = new URLSearchParams(window.location.search);
      params.set("range", nextRange);
      if (nextClassId) params.set("classId", nextClassId);
      else params.delete("classId");
      const qs = params.toString();
      window.history.replaceState(null, "", `/dashboard${qs ? `?${qs}` : ""}`);
    },
    []
  );

  const handleRangeChange = useCallback(
    (newRange: DateRangePreset) => {
      setActiveRange(newRange);
      syncUrlParams(newRange, activeClassId);
      void fetchStats(newRange, activeClassId, true);
    },
    [activeClassId, fetchStats, syncUrlParams]
  );

  const handleClassChange = useCallback(
    (newClassId?: string) => {
      setActiveClassId(newClassId);
      syncUrlParams(activeRange, newClassId);
      void fetchStats(activeRange, newClassId, true);
    },
    [activeRange, fetchStats, syncUrlParams]
  );

  const handleExport = async (
    type: "summary" | "transactions" | "due",
    format: "csv" | "json"
  ) => {
    const query = new URLSearchParams();
    query.set("type", type);
    query.set("format", format);
    query.set("range", activeRange);
    if (activeClassId) query.set("classId", activeClassId);

    const toastId = toast.loading(
      `Preparing ${type} report (${format.toUpperCase()})...`
    );

    try {
      const res = await fetch(`/api/dashboard/export?${query.toString()}`);
      if (!res.ok) {
        const errPayload = (await res.json().catch(() => null)) as {
          error?: string;
        } | null;
        throw new Error(
          errPayload?.error || "Failed to export dashboard report."
        );
      }

      const disposition = res.headers.get("Content-Disposition") ?? "";
      const filenameMatch = disposition.match(/filename="?([^";\n]+)"?/i);
      const filename =
        filenameMatch?.[1] || `dashboard_${type}_${activeRange}.${format}`;

      const blob = await res.blob();
      const blobUrl = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = blobUrl;
      anchor.download = filename;
      anchor.style.display = "none";
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);

      toast.success(`Downloaded ${filename}`, { id: toastId });
    } catch (err: unknown) {
      const message =
        err instanceof Error
          ? err.message
          : "Failed to export dashboard report.";
      toast.error(message, { id: toastId });
    }
  };

  if (loading && !data) {
    return <DashboardSkeleton />;
  }

  if (error && !data) {
    return (
      <div className={`${SURFACE_ALERT_DANGER} p-8 text-center`}>
        <div className="size-11 rounded-xl bg-card text-[var(--danger-text)] flex items-center justify-center mx-auto mb-3 border border-[var(--danger-border)]">
          <AlertCircle className="size-5" strokeWidth={1.75} />
        </div>
        <h2 className="text-base font-semibold text-foreground mb-1">
          Failed to load dashboard
        </h2>
        <p className="text-sm text-text-secondary mb-4">{error}</p>
        <Button
          size="default"
          variant="outline"
          onClick={() => void fetchStats(activeRange, activeClassId)}
          className="gap-2"
        >
          <RefreshCw className="size-4" strokeWidth={1.75} /> Retry
        </Button>
      </div>
    );
  }

  const isEmpty =
    (data?.students?.totalStudents ?? 0) === 0 &&
    (data?.classes?.length ?? 0) === 0;
  const validRole = isValidRole(role) ? role : null;
  const canManageClasses = Boolean(
    validRole && isNavItemVisible(validRole, "/classes")
  );
  const canViewFinance = Boolean(
    data?.finance && role !== "class_teacher" && role !== "exam_controller"
  );

  const recentTxs = data?.finance?.recentTransactions ?? [];
  const headerClasses =
    availableClasses.length > 0 ? availableClasses : data?.classes || [];

  const isAdminUser = role === "super_admin" || role === "admin";
  const setupMilestones = data
    ? [
        {
          id: "school",
          label: "School info",
          done: Boolean(data.school?.name?.trim()),
          href: "/settings",
        },
        {
          id: "classes",
          label: "Classes",
          done: (data.classes?.length ?? 0) > 0,
          href: "/classes",
        },
        {
          id: "staff",
          label: "Teachers & staff",
          done: (data.staff?.totalEmployees ?? 0) > 0,
          href: "/teachers",
        },
        {
          id: "students",
          label: "Students",
          done: (data.students?.totalStudents ?? 0) > 0,
          href: "/students?action=new",
        },
        {
          id: "exams",
          label: "Exams",
          done: (data.academic?.totalExams ?? 0) > 0,
          href: "/exams",
        },
      ]
    : [];
  const completedMilestones = setupMilestones.filter((m) => m.done).length;
  const showOnboardingChecklist =
    isAdminUser &&
    !checklistDismissed &&
    setupMilestones.length > 0 &&
    completedMilestones < setupMilestones.length;
  const setupProgressPct =
    setupMilestones.length > 0
      ? Math.round((completedMilestones / setupMilestones.length) * 100)
      : 0;

  return (
    <div className="space-y-6" aria-busy={refreshing}>
      {/* 1. Institutional Masthead & Filter Controls */}
      <DashboardHeader
        role={role}
        userName={userName}
        academicYear={data?.school?.current_academic_year}
        schoolName={data?.school?.name}
        range={activeRange}
        selectedClassId={activeClassId}
        classes={headerClasses}
        isRefreshing={refreshing}
        lastUpdated={lastUpdated}
        onRangeChange={handleRangeChange}
        onClassChange={handleClassChange}
        onRefresh={() => void fetchStats(activeRange, activeClassId)}
        onExport={handleExport}
      />

      {/* Non-blocking refresh failure banner when stale data is displayed */}
      {error && data && (
        <div
          role="alert"
          className={`${SURFACE_ALERT_DANGER} px-4 py-3 flex flex-wrap items-center justify-between gap-3`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <AlertCircle className="size-4 shrink-0" strokeWidth={1.75} />
            <p className="text-[13.5px] font-medium">
              Could not refresh latest data. Showing last loaded figures.
            </p>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => void fetchStats(activeRange, activeClassId)}
            className="gap-1.5 bg-card shrink-0"
          >
            <RefreshCw className="size-3.5" strokeWidth={1.75} />
            Retry
          </Button>
        </div>
      )}

      {/* Empty Institution State */}
      {isEmpty && (
        <EmptyState
          icons={[Building2]}
          title="No classes yet"
          description="Add classes to start enrolling students and recording attendance."
          action={
            canManageClasses
              ? {
                  label: "Add first class",
                  href: "/classes",
                  icon: ArrowRight,
                  variant: "default",
                }
              : undefined
          }
        />
      )}

      {/* Collapsible Setup Checklist (only when institution setup is incomplete) */}
      {showOnboardingChecklist && (
        <section
          aria-label="Setup checklist"
          className={cn(DASH_CARD, "overflow-hidden")}
        >
          <div className="px-4 sm:px-5 py-3 border-b border-border flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setChecklistOpen((v) => !v)}
              className="flex flex-wrap items-center gap-x-3 gap-y-1 text-left min-w-0 flex-1 cursor-pointer min-h-9"
            >
              <span className="text-[14px] font-semibold text-foreground">
                Setup checklist
              </span>
              <span className="text-[13px] text-text-muted tabular-nums">
                {completedMilestones} of {setupMilestones.length} complete
              </span>
              <div className="hidden sm:block w-24 h-1.5 rounded-full bg-secondary overflow-hidden">
                <div
                  className="h-full w-full origin-left rounded-full bg-primary transition-transform duration-300 motion-reduce:transition-none"
                  style={{ transform: `scaleX(${Math.max(0, Math.min(1, setupProgressPct / 100))})` }}
                />
              </div>
              {checklistOpen ? (
                <ChevronUp className="size-4 text-text-muted shrink-0" />
              ) : (
                <ChevronDown className="size-4 text-text-muted shrink-0" />
              )}
            </button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-9 text-text-muted hover:text-foreground shrink-0"
              aria-label="Dismiss setup checklist"
              onClick={() => {
                setChecklistDismissed(true);
                try {
                  window.localStorage.setItem(
                    "dashboard_onboarding_dismissed",
                    "true"
                  );
                } catch {
                  // Ignore storage restrictions
                }
              }}
            >
              <X className="size-4" />
            </Button>
          </div>
          {checklistOpen && (
            <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
              {setupMilestones.map((item) => (
                <Link
                  key={item.id}
                  href={item.href}
                  className={cn(
                    "rounded-lg border px-3 py-2.5 min-h-11 text-[13px] flex items-center gap-2 transition-colors font-medium",
                    item.done
                      ? "border-[var(--success-border)] bg-[var(--success-bg)]/50 text-[var(--success-text)]"
                      : "border-border bg-background hover:border-[var(--link)] hover:text-[var(--link)] text-foreground"
                  )}
                >
                  {item.done ? (
                    <CheckCircle2 className="size-4 shrink-0" strokeWidth={1.75} />
                  ) : (
                    <span className="size-4 rounded-full border border-border-strong shrink-0" />
                  )}
                  <span className="truncate">{item.label}</span>
                </Link>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Main Live Data Workspace */}
      {!isEmpty && data && (
        <div
          className={cn(
            "space-y-6 transition-opacity duration-200",
            refreshing && "opacity-70"
          )}
        >
          {/* 2. Top-Level Hairline KPI Strip + Quiet Shortcuts */}
          <div className="space-y-3">
            <KpiGrid role={role} data={data} />
            <QuickActionsWidget role={role} />
          </div>

          {/* 3. Live Operational Alerts (shown only when real items need attention) */}
          {data.alerts.length > 0 && <AttentionStrip alerts={data.alerts} />}

          {/* 4. Primary Operational Split (Asymmetrical 8 / 4 or 7 / 5) */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
            <div
              className={
                canViewFinance && data.finance
                  ? "xl:col-span-8 flex"
                  : "xl:col-span-7 flex"
              }
            >
              <WidgetErrorBoundary
                title="Could not load chart"
                resetKeys={[activeRange, activeClassId]}
              >
                <PerformanceTimelineCard
                  className="w-full"
                  canViewFinance={canViewFinance}
                  canViewAttendance={role === "super_admin" || role === "admin" || role === "class_teacher"}
                  collectionTrend={data.finance?.collectionTrend ?? []}
                  attendanceTrend={data.attendance.attendanceTrend}
                  cashCollection={data.finance?.cashCollection ?? 0}
                  onlineCollection={data.finance?.onlineCollection ?? 0}
                  periodAverageRate={data.attendance.periodAverageRate ?? 0}
                  onDateClick={(d) => {
                    if (canViewFinance) {
                      router.push(`/finance/daily-closing?date=${encodeURIComponent(d)}`);
                    } else if (role === "super_admin" || role === "admin" || role === "class_teacher") {
                      router.push(`/attendance?date=${encodeURIComponent(d)}`);
                    }
                  }}
                />
              </WidgetErrorBoundary>
            </div>

            <div
              className={
                canViewFinance && data.finance
                  ? "xl:col-span-4 flex"
                  : "xl:col-span-5 flex"
              }
            >
              {canViewFinance && data.finance ? (
                <FinancePulseCard
                  finance={data.finance}
                  isClassFiltered={Boolean(activeClassId)}
                />
              ) : (
                <ClassOverviewTable
                  className="w-full"
                  role={role}
                  canViewFinance={false}
                  selectedClassId={activeClassId}
                  students={data.students}
                  attendance={data.attendance}
                  onSelectClass={handleClassChange}
                />
              )}
            </div>
          </div>

          {/* 5. Streamlined Data Tables Split (7 / 5 for finance-authorized roles) */}
          {canViewFinance && data.finance && (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
              <div className="xl:col-span-7 flex">
                <ClassOverviewTable
                  className="w-full"
                  role={role}
                  canViewFinance={canViewFinance}
                  selectedClassId={activeClassId}
                  students={data.students}
                  attendance={data.attendance}
                  finance={data.finance}
                  onSelectClass={handleClassChange}
                />
              </div>
              <div className="xl:col-span-5 flex">
                <RecentReceiptsCard
                  className="w-full"
                  transactions={recentTxs}
                  onSelectTransaction={setSelectedTx}
                />
              </div>
            </div>
          )}

          {/* 6. Academic Results, Upcoming Exams & Campus Updates (5 / 3 / 4) */}
          <WidgetErrorBoundary
            title="Could not load summary"
            resetKeys={[activeRange, activeClassId]}
          >
            <InstitutionalPulseRow
              role={role}
              totalExams={data.academic.totalExams}
              upcomingExams={data.academic.upcomingExams}
              totalResultsPublished={data.academic.totalResultsPublished}
              passRate={data.academic.passRate}
              gpaDistribution={data.academic.gpaDistribution}
              configuredSubjectsCount={data.academic.configuredSubjectsCount}
              publishedNotices={data.operations?.publishedNotices ?? []}
              pendingLeaves={data.operations?.pendingLeaves ?? []}
              activity={data.activity}
            />
          </WidgetErrorBoundary>
        </div>
      )}

      <DrilldownModal
        isOpen={Boolean(selectedTx)}
        transaction={selectedTx}
        onClose={() => setSelectedTx(null)}
      />
    </div>
  );
}
