"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { useSearchParams } from "next/navigation";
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
  ClipboardCheck,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/empty-state";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { WidgetErrorBoundary } from "@/components/feedback/widget-error-boundary";
import { filterDisplayClasses } from "@/lib/class-normalization";
import { formatDhakaDate } from "@/lib/date-utils";
import { isNavItemVisible, isValidRole } from "@/lib/rbac";
import type { DateRangePreset } from "@/lib/dashboard/dashboard-service";
import { DashboardHeader } from "./dashboard-header";
import { KpiGrid } from "./kpi-grid";
import { QuickActionsWidget } from "./quick-actions-widget";
import { HeroAnalyticsBento } from "./hero-analytics-bento";
import { StudentWidgets } from "./student-widgets";
import { AcademicWidgets } from "./academic-widgets";
import { DrilldownModal } from "./drilldown-modal";
import type {
  DashboardClassOption,
  DashboardData,
  TransactionItem,
} from "./types";

const FinanceWidgets = dynamic(
  () => import("./finance-widgets").then((mod) => mod.FinanceWidgets),
  {
    ssr: false,
    loading: () => (
      <div className="space-y-5">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <Skeleton className="lg:col-span-8 h-80 rounded-xl" />
          <Skeleton className="lg:col-span-4 h-80 rounded-xl" />
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          <Skeleton className="h-44 rounded-xl" />
          <Skeleton className="h-44 rounded-xl" />
          <Skeleton className="h-44 rounded-xl" />
        </div>
      </div>
    ),
  }
);

const AttendanceWidgets = dynamic(
  () => import("./attendance-widgets").then((mod) => mod.AttendanceWidgets),
  {
    ssr: false,
    loading: () => (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Skeleton className="lg:col-span-6 h-80 rounded-xl" />
        <Skeleton className="lg:col-span-6 h-80 rounded-xl" />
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
  const [domainTab, setDomainTab] = useState("overview");
  const [checklistDismissed, setChecklistDismissed] = useState(true);
  const [checklistOpen, setChecklistOpen] = useState(true);
  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    try {
      const dismissed = window.localStorage.getItem("dashboard_onboarding_dismissed") === "true";
      setChecklistDismissed(dismissed);
    } catch {
      setChecklistDismissed(false);
    }
  }, []);
  const activeClassIdRef = useRef<string | undefined>(activeClassId);
  activeClassIdRef.current = activeClassId;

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
        toast.error("Dashboard update failed. Click retry to reload.");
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
        throw new Error(errPayload?.error || "Failed to export dashboard report.");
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
        err instanceof Error ? err.message : "Failed to export dashboard report.";
      toast.error(message, { id: toastId });
    }
  };

  if (loading && !data) {
    return (
      <div className="space-y-6">
        <div className="h-14 w-80 bg-surface-sunken rounded-xl animate-pulse" />
        <Skeleton className="h-28 rounded-xl" />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <Skeleton className="lg:col-span-8 h-80 rounded-xl" />
          <Skeleton className="lg:col-span-4 h-80 rounded-xl" />
        </div>
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="rounded-xl border border-[var(--danger-border)] bg-[var(--danger-bg)] p-8 text-center">
        <div className="size-11 rounded-xl bg-card text-[var(--danger-text)] flex items-center justify-center mx-auto mb-3 border border-[var(--danger-border)]">
          <AlertCircle className="size-5" strokeWidth={1.75} />
        </div>
        <h3 className="text-base font-semibold text-foreground mb-1">
          Failed to Load Dashboard
        </h3>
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

  const recentTxs = data?.finance?.recentTransactions?.slice(0, 6) ?? [];
  const headerClasses =
    availableClasses.length > 0 ? availableClasses : data?.classes || [];
  const attendanceSpark = data?.attendance?.attendanceTrend
    ?.slice(-10)
    .map((d) => d.rate);

  const isAdminUser = role === "super_admin" || role === "admin";
  const setupMilestones = data
    ? [
        {
          id: "school",
          label: "Configure School Profile",
          done: Boolean(data.school?.name?.trim()),
          href: "/settings",
        },
        {
          id: "classes",
          label: "Set Up Classes & Sections",
          done: (data.classes?.length ?? 0) > 0,
          href: "/classes",
        },
        {
          id: "staff",
          label: "Add Teachers & Staff",
          done: (data.staff?.totalEmployees ?? 0) > 0,
          href: "/teachers",
        },
        {
          id: "students",
          label: "Enroll First Students",
          done: (data.students?.totalStudents ?? 0) > 0,
          href: "/students?action=new",
        },
        {
          id: "exams",
          label: "Create Exam & Schedule",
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

  return (
    <div className="space-y-5">
      {/* 1. Executive Header & Quick Timeframe Controls */}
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

      {isEmpty && (
        <EmptyState
          icons={[Building2]}
          title="No Classes Configured"
          description="Set up your academic classes and sections to begin admitting students and tracking attendance."
          action={
            canManageClasses
              ? {
                  label: "Create First Class",
                  href: "/classes",
                  icon: ArrowRight,
                  variant: "default",
                }
              : undefined
          }
        />
      )}

      {/* Collapsible Institution Setup Checklist (Admin Onboarding) */}
      {showOnboardingChecklist && (
        <section
          aria-label="Institution Setup Checklist"
          className="rounded-xl border border-primary/25 bg-card shadow-[var(--shadow-card)] overflow-hidden"
        >
          <div className="px-4 sm:px-5 py-3 bg-[var(--primary-tint)]/60 border-b border-border flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setChecklistOpen((v) => !v)}
              className="flex items-center gap-2.5 text-left min-w-0 cursor-pointer"
            >
              <ClipboardCheck className="size-4 text-primary shrink-0" strokeWidth={2} />
              <span className="text-sm font-semibold text-foreground truncate">
                Institution Setup Checklist
              </span>
              <Badge variant="outline" className="font-mono text-[11px] bg-card">
                {completedMilestones}/{setupMilestones.length} Complete
              </Badge>
              {checklistOpen ? (
                <ChevronUp className="size-4 text-muted-foreground shrink-0" />
              ) : (
                <ChevronDown className="size-4 text-muted-foreground shrink-0" />
              )}
            </button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-7 w-7 text-muted-foreground hover:text-foreground shrink-0"
              aria-label="Dismiss setup checklist"
              onClick={() => {
                setChecklistDismissed(true);
                try {
                  window.localStorage.setItem("dashboard_onboarding_dismissed", "true");
                } catch {
                  // ignore storage errors
                }
              }}
            >
              <X className="size-3.5" />
            </Button>
          </div>
          {checklistOpen && (
            <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
              {setupMilestones.map((item) => (
                <Link
                  key={item.id}
                  href={item.href}
                  className={`rounded-lg border px-3 py-2.5 text-xs flex items-center justify-between gap-2 transition-colors ${
                    item.done
                      ? "border-[var(--success-border)] bg-[var(--success-bg)]/50 text-[var(--success-text)]"
                      : "border-border bg-background hover:bg-surface-hover text-foreground"
                  }`}
                >
                  <span className="flex items-center gap-2 font-medium truncate">
                    {item.done ? (
                      <CheckCircle2 className="size-3.5 shrink-0" />
                    ) : (
                      <span className="size-3.5 rounded-full border border-muted-foreground/50 shrink-0" />
                    )}
                    <span className="truncate">{item.label}</span>
                  </span>
                  {!item.done && <ArrowRight className="size-3 shrink-0 text-primary" />}
                </Link>
              ))}
            </div>
          )}
        </section>
      )}

      {/* 2. Unified Hairline KPI Strip + Slim Action Bar */}
      {!isEmpty && data && (
        <div className="space-y-3">
          <KpiGrid
            role={role}
            studentsCount={data.students.totalStudents}
            activeStudentsCount={data.students.activeStudents}
            staffCount={data.staff.totalEmployees}
            staffMetrics={data.staff}
            attendanceToday={data.attendance.today}
            attendanceSparkline={attendanceSpark}
            financeMetrics={data.finance}
            academicMetrics={data.academic}
          />
          <QuickActionsWidget role={role} />
        </div>
      )}

      {/* 3. Hero Split Bento (Above-the-Fold Analytics + Alerts/Receipts Rail) */}
      {!isEmpty && data && (
        <WidgetErrorBoundary
          title="Unable to render Executive Overview"
          resetKeys={[activeRange, activeClassId]}
        >
          <HeroAnalyticsBento
            canViewFinance={canViewFinance}
            collectionTrend={data.finance?.collectionTrend ?? []}
            attendanceTrend={data.attendance.attendanceTrend}
            alerts={data.alerts ?? []}
            recentTransactions={recentTxs}
            onSelectTransaction={setSelectedTx}
            onDateClick={(d) => {
              toast.info(`Collections on ${formatDhakaDate(d)}`);
            }}
          />
        </WidgetErrorBoundary>
      )}

      {/* 4. Modular Domain Workspace (replaces 16-card endless scroll wall) */}
      {!isEmpty && data && (
        <Tabs value={domainTab} onValueChange={setDomainTab} className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <TabsList indicatorVariant="pill">
              <TabsTrigger value="overview">Overview</TabsTrigger>
              {canViewFinance && <TabsTrigger value="finance">Finance</TabsTrigger>}
              <TabsTrigger value="attendance">Attendance</TabsTrigger>
              <TabsTrigger value="academics">Academics &amp; Schedule</TabsTrigger>
              <TabsTrigger value="students">Students</TabsTrigger>
            </TabsList>
          </div>

          <TabsContent value="overview" className="space-y-5">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
              <div className="lg:col-span-5">
                <StudentWidgets
                  role={role}
                  totalStudents={data.students.totalStudents}
                  classDistribution={data.students.classDistribution}
                  genderDistribution={data.students.genderDistribution}
                />
              </div>
              <div className="lg:col-span-7">
                <AcademicWidgets
                  role={role}
                  totalExams={data.academic.totalExams}
                  upcomingExams={data.academic.upcomingExams}
                  totalResultsPublished={data.academic.totalResultsPublished}
                  gpaDistribution={data.academic.gpaDistribution}
                  configuredSubjectsCount={data.academic.configuredSubjectsCount}
                  activity={data.activity}
                />
              </div>
            </div>

            {canViewFinance && data.finance && (
              <section
                aria-label="Recent Collection Records"
                className="bg-card text-card-foreground rounded-xl border border-border overflow-hidden shadow-[var(--shadow-card)]"
              >
                <div className="min-h-[52px] px-5 sm:px-6 py-3 flex items-center justify-between gap-2 border-b border-border bg-surface-sunken/40">
                  <h3 className="text-[15px] font-semibold text-card-foreground">
                    Recent Collection Records
                  </h3>
                  <Button
                    asChild
                    variant="ghost"
                    size="xs"
                    className="h-8 px-2.5 text-[12.5px]"
                  >
                    <Link href="/finance/payments" className="gap-1.5">
                      Full Ledger{" "}
                      <ArrowRight className="size-3.5" strokeWidth={1.75} />
                    </Link>
                  </Button>
                </div>

                {recentTxs.length === 0 ? (
                  <div className="py-10 px-5 text-center text-sm text-text-muted">
                    No collection transactions recorded in this period.
                  </div>
                ) : (
                  <>
                    <div className="sm:hidden divide-y divide-border">
                      {recentTxs.map((tx) => (
                        <button
                          key={tx.id}
                          type="button"
                          onClick={() => setSelectedTx(tx)}
                          className="group w-full text-left px-5 py-3.5 min-h-[60px] flex items-center justify-between gap-3 hover:bg-surface-hover transition-colors cursor-pointer"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="text-[14px] font-medium text-card-foreground truncate">
                              {tx.studentName}
                            </p>
                            <p className="text-[12px] text-text-muted truncate mt-0.5 tabular-nums">
                              {tx.className}
                              {tx.roll ? ` (${tx.roll})` : ""} · #{tx.receiptNumber}
                            </p>
                          </div>
                          <div className="text-right shrink-0">
                            <p className="text-[13.5px] font-semibold font-mono text-foreground tabular-nums">
                              BDT {tx.amount.toLocaleString()}
                            </p>
                            <Badge variant="outline" className="text-[10.5px] mt-1 h-5 px-1.5">
                              {tx.method}
                            </Badge>
                          </div>
                        </button>
                      ))}
                    </div>

                    <div className="hidden sm:block overflow-x-auto thin-scrollbar">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="bg-surface-sunken/70 border-b border-border h-10">
                            <th className="px-6 text-[11.5px] uppercase tracking-[0.045em] font-medium text-text-muted">
                              Student
                            </th>
                            <th className="px-4 text-[11.5px] uppercase tracking-[0.045em] font-medium text-text-muted">
                              Class
                            </th>
                            <th className="px-4 text-[11.5px] uppercase tracking-[0.045em] font-medium text-text-muted">
                              Receipt
                            </th>
                            <th className="px-4 text-[11.5px] uppercase tracking-[0.045em] font-medium text-text-muted">
                              Mode
                            </th>
                            <th className="px-6 text-[11.5px] uppercase tracking-[0.045em] font-medium text-text-muted text-right">
                              Amount
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                          {recentTxs.map((tx) => (
                            <tr
                              key={tx.id}
                              className="group h-11.5 hover:bg-surface-hover transition-colors"
                            >
                              <td className="px-6 text-[13.5px] font-medium text-card-foreground whitespace-nowrap">
                                <button
                                  type="button"
                                  onClick={() => setSelectedTx(tx)}
                                  className="text-left font-medium text-card-foreground hover:text-primary transition-colors cursor-pointer focus-visible:outline-none focus-visible:underline"
                                >
                                  {tx.studentName}
                                </button>
                              </td>
                              <td className="px-4 text-[13px] text-text-secondary whitespace-nowrap">
                                {tx.className}
                                {tx.roll ? ` (${tx.roll})` : ""}
                              </td>
                              <td className="px-4 text-[13px] font-mono text-text-muted tabular-nums whitespace-nowrap">
                                {tx.receiptNumber}
                              </td>
                              <td className="px-4 whitespace-nowrap">
                                <Badge variant="outline" className="text-[11px]">
                                  {tx.method}
                                </Badge>
                              </td>
                              <td className="px-6 text-[13.5px] font-semibold font-mono text-foreground text-right tabular-nums whitespace-nowrap">
                                BDT {tx.amount.toLocaleString()}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
              </section>
            )}
          </TabsContent>

          {canViewFinance && data.finance && (
            <TabsContent value="finance">
              <WidgetErrorBoundary
                title="Unable to render Financial Analytics"
                resetKeys={[activeRange, activeClassId]}
              >
                <FinanceWidgets
                  totalCollection={data.finance.totalCollection}
                  cashCollection={data.finance.cashCollection}
                  onlineCollection={data.finance.onlineCollection}
                  todayCollection={data.finance.todayCollection}
                  todayCollectionBreakdown={data.finance.todayCollectionBreakdown}
                  totalOutstandingDue={data.finance.totalOutstandingDue}
                  dueByClass={data.finance.dueByClass}
                  onlineGateways={data.finance.onlineGateways}
                  collectionTrend={data.finance.collectionTrend}
                  methodDistribution={data.finance.methodDistribution}
                  onDateClick={(d) => {
                    toast.info(`Collections on ${formatDhakaDate(d)}`);
                  }}
                />
              </WidgetErrorBoundary>
            </TabsContent>
          )}

          <TabsContent value="attendance">
            <WidgetErrorBoundary
              title="Unable to render Attendance Analytics"
              resetKeys={[activeRange, activeClassId]}
            >
              <AttendanceWidgets
                role={role}
                today={data.attendance.today}
                classAttendance={data.attendance.classAttendance}
                lowAttendanceClasses={data.attendance.lowAttendanceClasses}
                attendanceTrend={data.attendance.attendanceTrend}
                onClassClick={(className) => {
                  const found = headerClasses.find((c) => c.name === className);
                  if (found) {
                    if (activeClassId === found.id) {
                      handleClassChange(undefined);
                      toast.info("Cleared class filter");
                    } else {
                      handleClassChange(found.id);
                      toast.info(`Filtered by ${found.name}`);
                    }
                  }
                }}
              />
            </WidgetErrorBoundary>
          </TabsContent>

          <TabsContent value="academics">
            <AcademicWidgets
              role={role}
              totalExams={data.academic.totalExams}
              upcomingExams={data.academic.upcomingExams}
              totalResultsPublished={data.academic.totalResultsPublished}
              gpaDistribution={data.academic.gpaDistribution}
              configuredSubjectsCount={data.academic.configuredSubjectsCount}
              activity={data.activity}
            />
          </TabsContent>

          <TabsContent value="students">
            <StudentWidgets
              role={role}
              totalStudents={data.students.totalStudents}
              classDistribution={data.students.classDistribution}
              genderDistribution={data.students.genderDistribution}
            />
          </TabsContent>
        </Tabs>
      )}

      <DrilldownModal
        isOpen={Boolean(selectedTx)}
        transaction={selectedTx}
        onClose={() => setSelectedTx(null)}
      />
    </div>
  );
}
