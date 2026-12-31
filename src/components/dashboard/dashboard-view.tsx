"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import {
  AlertCircle,
  CalendarCheck,
  ClipboardList,
  Download,
  PenLine,
  Receipt,
  RefreshCw,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { PageHeader } from "@/components/layout/page-header";
import { WidgetErrorBoundary } from "@/components/feedback/widget-error-boundary";
import {
  SURFACE_CARD,
  SURFACE_MASTHEAD_ICON,
  SURFACE_MASTHEAD_OUTLINE,
  SURFACE_MASTHEAD_PRIMARY,
  SURFACE_MASTHEAD_SELECT,
} from "@/components/ui/surface";
import { filterDisplayClasses } from "@/lib/class-normalization";
import { formatTaka } from "@/lib/finance-utils";
import {
  isNavItemVisible,
  isValidRole,
  ROLE_LABELS_EN,
  type UserRole,
} from "@/lib/rbac";
import { cn, formatInstitutionName } from "@/lib/utils";
import { INSTITUTION_DEFAULTS } from "@/config/terminology";
import type { DateRangePreset } from "@/lib/dashboard/dashboard-service";
import { ClassOverviewTable } from "./class-overview-table";
import { DashboardSkeleton } from "./dashboard-skeleton";
import {
  AcademicSnapshotCard,
  GoalGaugeCard,
  OperationsDeskCard,
  ReceiptsAndActivityCard,
  type GaugeBreakdownRow,
} from "./dashboard-widgets";
import { PerformanceTimelineCard } from "./performance-timeline-card";
import { getActivityViewAllHref } from "./role-modules";
import type { DashboardClassOption, DashboardData } from "./types";

interface Props {
  initialData?: DashboardData | null;
  role: string;
  userName: string;
}

interface KpiCardItem {
  id: string;
  label: string;
  value: string;
  delta?: string;
  deltaTone?: "positive" | "negative" | "warning" | "neutral";
  footnote: string;
  href?: string;
}

const RANGE_OPTIONS: { value: DateRangePreset; label: string }[] = [
  { value: "today", label: "Today" },
  { value: "yesterday", label: "Yesterday" },
  { value: "7d", label: "Last 7 days" },
  { value: "30d", label: "Last 30 days" },
  { value: "this_week", label: "This week" },
  { value: "this_month", label: "This month" },
  { value: "prev_month", label: "Previous month" },
  { value: "this_year", label: "This year" },
];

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

function getTodayCollectionTotals(finance: DashboardData["finance"]): {
  total: number;
  cash: number;
  online: number;
} {
  if (!finance) return { total: 0, cash: 0, online: 0 };
  if (finance.todayCollectionBreakdown) {
    return finance.todayCollectionBreakdown;
  }
  if (
    typeof finance.todayCollection === "object" &&
    finance.todayCollection !== null
  ) {
    return finance.todayCollection;
  }
  return {
    total: Number(finance.todayCollection ?? 0),
    cash: Number(finance.todayCollection ?? 0),
    online: 0,
  };
}

function getPrimaryRoleCta(role: UserRole): {
  label: string;
  href: string;
  icon: typeof Receipt;
} {
  switch (role) {
    case "super_admin":
    case "admin":
    case "accountant":
      return {
        label: "Collect fee",
        href: "/finance/tuition/collect",
        icon: Receipt,
      };
    case "class_teacher":
      return {
        label: "Take attendance",
        href: "/attendance",
        icon: CalendarCheck,
      };
    case "subject_teacher":
      return {
        label: "Enter marks",
        href: "/marks",
        icon: PenLine,
      };
    case "exam_controller":
      return {
        label: "Manage exams",
        href: "/exams",
        icon: ClipboardList,
      };
  }
}

function buildRoleKpiCards(role: UserRole, data: DashboardData): KpiCardItem[] {
  const todayMoney = getTodayCollectionTotals(data.finance);
  const att = data.attendance;
  const stu = data.students;
  const staff = data.staff;
  const fin = data.finance;
  const acad = data.academic;
  const ops = data.operations;

  const attDisplayValue = att.isWeeklyHoliday
    ? "Holiday"
    : att.today.total > 0
      ? `${att.today.rate}%`
      : "Not marked";

  const attFootnote = att.isWeeklyHoliday
    ? typeof att.periodAverageRate === "number" && att.periodAverageRate > 0
      ? `Weekly holiday · Period avg ${att.periodAverageRate}%`
      : "Weekly holiday"
    : att.today.total > 0
      ? `${att.today.present}/${att.today.total} present${att.totalActiveClasses
        ? ` · ${att.classesMarkedToday ?? 0}/${att.totalActiveClasses} classes`
        : ""
      }`
      : typeof att.periodAverageRate === "number" && att.periodAverageRate > 0
        ? `No register yet today · Period avg ${att.periodAverageRate}%`
        : "No attendance register submitted today";

  if (role === "super_admin" || role === "admin") {
    const trend = fin?.collectionTrendPct;
    return [
      {
        id: "kpi-collection",
        label: "Fee collection",
        value: formatTaka(fin?.totalCollection ?? 0),
        delta: trend?.text,
        deltaTone:
          trend?.direction === "up"
            ? "positive"
            : trend?.direction === "down"
              ? "negative"
              : "neutral",
        footnote: `Today ${formatTaka(todayMoney.total)} · Cash ${formatTaka(todayMoney.cash)}`,
        href: "/finance/payments",
      },
      {
        id: "kpi-due",
        label: "Outstanding due",
        value: formatTaka(fin?.totalOutstandingDue ?? 0),
        delta:
          typeof fin?.collectionRatePct === "number"
            ? `${fin.collectionRatePct}% collected`
            : undefined,
        deltaTone:
          (fin?.totalOutstandingDue ?? 0) > 0 ? "warning" : "positive",
        footnote:
          typeof fin?.netCashflow === "number"
            ? `Net cashflow ${formatTaka(fin.netCashflow)}`
            : `Expected ${formatTaka(fin?.totalExpected ?? 0)}`,
        href: "/finance/tuition/overdue",
      },
      {
        id: "kpi-attendance",
        label: "Today's attendance",
        value: attDisplayValue,
        delta:
          !att.isWeeklyHoliday &&
            typeof att.periodAverageRate === "number" &&
            att.periodAverageRate > 0
            ? `${att.periodAverageRate}% period avg`
            : undefined,
        deltaTone:
          att.today.total > 0 && att.today.rate < 75
            ? "warning"
            : att.today.total > 0
              ? "positive"
              : "neutral",
        footnote: attFootnote,
        href: "/attendance",
      },
      {
        id: "kpi-students",
        label: "Active students",
        value: stu.activeStudents.toLocaleString(),
        delta:
          typeof stu.newInPeriod === "number" && stu.newInPeriod > 0
            ? `+${stu.newInPeriod} in period`
            : undefined,
        deltaTone: "positive",
        footnote: `${stu.genderDistribution.male} boys · ${stu.genderDistribution.female} girls · ${staff.totalTeachers} teachers`,
        href: "/students",
      },
    ];
  }

  if (role === "accountant") {
    const pendingOnline =
      ops?.pendingOnlinePaymentCount ?? fin?.onlineGateways?.pendingCount ?? 0;
    const pendingOverrides = ops?.pendingAdmitOverrideCount ?? 0;
    const totalPending = pendingOnline + pendingOverrides;
    const trend = fin?.collectionTrendPct;

    return [
      {
        id: "kpi-collection",
        label: "Fee collection",
        value: formatTaka(fin?.totalCollection ?? 0),
        delta: trend?.text,
        deltaTone:
          trend?.direction === "up"
            ? "positive"
            : trend?.direction === "down"
              ? "negative"
              : "neutral",
        footnote: `Today ${formatTaka(todayMoney.total)} · Cash ${formatTaka(todayMoney.cash)}`,
        href: "/finance/payments",
      },
      {
        id: "kpi-due",
        label: "Outstanding due",
        value: formatTaka(fin?.totalOutstandingDue ?? 0),
        delta:
          typeof fin?.collectionRatePct === "number"
            ? `${fin.collectionRatePct}% collected`
            : undefined,
        deltaTone:
          (fin?.totalOutstandingDue ?? 0) > 0 ? "warning" : "positive",
        footnote: `Session collected ${formatTaka(fin?.totalCollectedForSession ?? 0)}`,
        href: "/finance/tuition/overdue",
      },
      {
        id: "kpi-cashflow",
        label: "Net cashflow",
        value: formatTaka(fin?.netCashflow ?? 0),
        delta:
          (fin?.totalExpenses ?? 0) + (fin?.totalPayroll ?? 0) > 0
            ? `Outflow ${formatTaka((fin?.totalExpenses ?? 0) + (fin?.totalPayroll ?? 0))}`
            : undefined,
        deltaTone: (fin?.netCashflow ?? 0) >= 0 ? "positive" : "negative",
        footnote: `Digital ${formatTaka(fin?.onlineCollection ?? 0)} · Refunded ${formatTaka(fin?.totalRefunded ?? 0)}`,
        href: "/finance/ledger",
      },
      {
        id: "kpi-approvals",
        label: "Pending review",
        value: totalPending.toLocaleString(),
        delta: totalPending > 0 ? "Action needed" : "All clear",
        deltaTone: totalPending > 0 ? "warning" : "positive",
        footnote: `${pendingOnline} online payments · ${pendingOverrides} admit overrides`,
        href: pendingOverrides > 0 ? "/admit-cards?view=overrides" : "/finance/payments",
      },
    ];
  }

  if (role === "class_teacher") {
    return [
      {
        id: "kpi-students",
        label: "Assigned students",
        value: stu.activeStudents.toLocaleString(),
        footnote: `${stu.genderDistribution.male} boys · ${stu.genderDistribution.female} girls`,
        href: isNavItemVisible(role, "/students") ? "/students" : undefined,
      },
      {
        id: "kpi-attendance",
        label: "Today's attendance",
        value: attDisplayValue,
        delta:
          !att.isWeeklyHoliday && att.today.total > 0
            ? `${att.today.absent} absent`
            : undefined,
        deltaTone:
          att.today.total > 0 && att.today.rate < 75 ? "warning" : "positive",
        footnote: attFootnote,
        href: "/attendance",
      },
      {
        id: "kpi-avg",
        label: "Period attendance avg",
        value:
          typeof att.periodAverageRate === "number" && att.attendanceTrend.length > 0
            ? `${att.periodAverageRate}%`
            : "—",
        footnote: `${att.attendanceTrend.length} recorded days · ${att.lowAttendanceClasses.length} below 75%`,
        href: "/attendance?tab=report",
      },
      {
        id: "kpi-classes",
        label: "Today's classes",
        value: String(ops?.todayClassesCount ?? 0),
        footnote: `${acad.upcomingExams.length} upcoming exams · ${ops?.publishedNotices.length ?? 0} notices`,
        href: "/administration/routine",
      },
    ];
  }

  if (role === "subject_teacher") {
    return [
      {
        id: "kpi-classes",
        label: "Today's classes",
        value: String(ops?.todayClassesCount ?? 0),
        footnote: "Scheduled routine periods for today",
        href: "/administration/routine",
      },
      {
        id: "kpi-subjects",
        label: "Configured subjects",
        value: String(acad.configuredSubjectsCount),
        footnote: `${stu.activeStudents.toLocaleString()} active students in school`,
        href: isNavItemVisible(role, "/subjects") ? "/subjects" : undefined,
      },
      {
        id: "kpi-exams",
        label: "Upcoming exams",
        value: String(acad.upcomingExams.length),
        footnote: acad.upcomingExams[0]
          ? `Next: ${acad.upcomingExams[0].subject} (${acad.upcomingExams[0].formattedDate})`
          : `${acad.totalExams} total exams configured`,
        href: "/marks",
      },
      {
        id: "kpi-results",
        label: "Published results",
        value: acad.totalResultsPublished.toLocaleString(),
        delta:
          typeof acad.passRate === "number" ? `${acad.passRate}% pass` : undefined,
        deltaTone: "positive",
        footnote:
          typeof acad.aPlusCount === "number"
            ? `${acad.aPlusCount} A+ grades recorded`
            : "Academic results overview",
        href: "/results",
      },
    ];
  }

  // exam_controller
  return [
    {
      id: "kpi-exams",
      label: "Total exams",
      value: String(acad.totalExams),
      delta:
        acad.upcomingExams.length > 0
          ? `${acad.upcomingExams.length} upcoming`
          : undefined,
      deltaTone: "neutral",
      footnote: acad.upcomingExams[0]
        ? `Next: ${acad.upcomingExams[0].subject} (${acad.upcomingExams[0].formattedDate})`
        : "No upcoming exam papers",
      href: "/exams",
    },
    {
      id: "kpi-published",
      label: "Results published",
      value: acad.totalResultsPublished.toLocaleString(),
      delta:
        typeof acad.passRate === "number" ? `${acad.passRate}% pass rate` : undefined,
      deltaTone:
        typeof acad.passRate === "number" && acad.passRate < 70
          ? "warning"
          : "positive",
      footnote: "Across published exam terms",
      href: "/results",
    },
    {
      id: "kpi-aplus",
      label: "A+ achievers",
      value: String(acad.aPlusCount ?? 0),
      footnote: `${acad.configuredSubjectsCount} configured exam subjects`,
      href: "/reports/results",
    },
    {
      id: "kpi-students",
      label: "Active candidates",
      value: stu.activeStudents.toLocaleString(),
      footnote: `${data.classes.length} active classes · ${ops?.pendingAdmitOverrideCount ?? 0} admit overrides`,
      href: "/admit-cards",
    },
  ];
}

function buildGaugeConfig(role: UserRole, data: DashboardData): {
  title: string;
  subtitle: string;
  percentage: number | null;
  centerLabel: string;
  centerSublabel: string;
  rows: GaugeBreakdownRow[];
  footerLabel?: string;
  footerHref?: string;
} {
  const fin = data.finance;
  const att = data.attendance;
  const acad = data.academic;

  if (fin && (role === "super_admin" || role === "admin" || role === "accountant")) {
    const rate =
      typeof fin.collectionRatePct === "number" ? fin.collectionRatePct : null;
    const rows: GaugeBreakdownRow[] = [
      {
        label: "Session collected",
        value: formatTaka(fin.totalCollectedForSession ?? fin.totalCollection),
        tone: "success",
      },
      {
        label: "Outstanding due",
        value: formatTaka(fin.totalOutstandingDue),
        tone: fin.totalOutstandingDue > 0 ? "warning" : "success",
        href: "/finance/tuition/overdue",
      },
      {
        label: "Other income",
        value: formatTaka(fin.otherIncome ?? 0),
      },
      {
        label: "Expenses & payroll",
        value: formatTaka((fin.totalExpenses ?? 0) + (fin.totalPayroll ?? 0)),
      },
      {
        label: "Net cashflow",
        value: formatTaka(fin.netCashflow ?? 0),
        tone: (fin.netCashflow ?? 0) >= 0 ? "success" : "danger",
      },
      {
        label: "Online gateways",
        value: `${fin.onlineGateways.successCount} ok · ${fin.onlineGateways.pendingCount} pending`,
        tone: fin.onlineGateways.pendingCount > 0 ? "warning" : "muted",
      },
    ];

    return {
      title: "Session fee goal",
      subtitle:
        fin.totalExpected && fin.totalExpected > 0
          ? `Of ${formatTaka(fin.totalExpected)} expected tuition`
          : "Current academic session progress",
      percentage: rate,
      centerLabel: rate !== null ? `${rate}%` : "—",
      centerSublabel:
        rate !== null ? "Session collected" : "No fee schedule set",
      rows,
      footerLabel: "Finance report",
      footerHref: "/finance/report",
    };
  }

  if (role === "class_teacher") {
    const rate =
      !att.isWeeklyHoliday && att.today.total > 0
        ? att.today.rate
        : typeof att.periodAverageRate === "number" && att.attendanceTrend.length > 0
          ? att.periodAverageRate
          : null;

    return {
      title: "Attendance target",
      subtitle: "85% institutional daily benchmark",
      percentage: rate,
      centerLabel: rate !== null ? `${rate}%` : "—",
      centerSublabel:
        !att.isWeeklyHoliday && att.today.total > 0
          ? "Today's rate"
          : att.isWeeklyHoliday
            ? "Period average"
            : "Awaiting register",
      rows: [
        {
          label: "Present today",
          value: String(att.today.present),
          tone: "success",
        },
        {
          label: "Absent today",
          value: String(att.today.absent),
          tone: att.today.absent > 0 ? "warning" : "muted",
        },
        {
          label: "Classes marked",
          value: `${att.classesMarkedToday ?? 0}/${att.totalActiveClasses ?? 0}`,
        },
        {
          label: "Unmarked classes",
          value: String(att.unmarkedClasses?.length ?? 0),
          tone:
            (att.unmarkedClasses?.length ?? 0) > 0 && !att.isWeeklyHoliday
              ? "warning"
              : "muted",
        },
        {
          label: "Period average",
          value:
            typeof att.periodAverageRate === "number" && att.attendanceTrend.length > 0
              ? `${att.periodAverageRate}%`
              : "—",
        },
      ],
      footerLabel: "Open attendance",
      footerHref: "/attendance",
    };
  }

  // subject_teacher & exam_controller
  const passRate = typeof acad.passRate === "number" ? acad.passRate : null;
  return {
    title: "Result pass rate",
    subtitle: "Published examination performance",
    percentage: passRate,
    centerLabel: passRate !== null ? `${passRate}%` : "—",
    centerSublabel:
      passRate !== null ? "Overall pass rate" : "No published results yet",
    rows: [
      {
        label: "Published results",
        value: acad.totalResultsPublished.toLocaleString(),
      },
      {
        label: "A+ grades",
        value: String(acad.aPlusCount ?? 0),
        tone: "success",
      },
      {
        label: "Total exams",
        value: String(acad.totalExams),
      },
      {
        label: "Upcoming papers",
        value: String(acad.upcomingExams.length),
      },
      {
        label: "Configured subjects",
        value: String(acad.configuredSubjectsCount),
      },
    ],
    footerLabel: isNavItemVisible(role, "/reports/results")
      ? "Result analytics"
      : "View results",
    footerHref: isNavItemVisible(role, "/reports/results")
      ? "/reports/results"
      : "/results",
  };
}

export function DashboardView({ initialData, role, userName: _userName }: Props) {
  void _userName;
  const router = useRouter();
  const searchParams = useSearchParams();

  const validRole: UserRole = isValidRole(role) ? role : "class_teacher";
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

  const abortControllerRef = useRef<AbortController | null>(null);
  const activeClassIdRef = useRef<string | undefined>(activeClassId);

  useEffect(() => {
    activeClassIdRef.current = activeClassId;
  }, [activeClassId]);

  useEffect(() => {
    if (initialData) {
      setData(initialData);
      if (initialData.dateBounds?.preset) {
        setActiveRange(initialData.dateBounds.preset);
      }
      if (!activeClassIdRef.current) {
        setAvailableClasses(initialData.classes || []);
      }
      setLoading(false);
    }
  }, [initialData]);

  const resolvedSchoolName = formatInstitutionName(
    data?.school?.name,
    INSTITUTION_DEFAULTS.name
  );
  useEffect(() => {
    document.title = `Dashboard — ${resolvedSchoolName}`;
  }, [resolvedSchoolName]);

  const syncUrlFilters = useCallback(
    (range: DateRangePreset, classId?: string) => {
      if (typeof window === "undefined") return;
      const params = new URLSearchParams(window.location.search);
      if (range && range !== "30d") {
        params.set("range", range);
      } else {
        params.delete("range");
      }
      if (classId) {
        params.set("classId", classId);
      } else {
        params.delete("classId");
      }
      const nextUrl = params.toString()
        ? `${window.location.pathname}?${params.toString()}`
        : window.location.pathname;
      window.history.replaceState(null, "", nextUrl);
    },
    []
  );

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
            errPayload?.error || `Failed to load dashboard (HTTP ${res.status})`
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
      } catch (err: unknown) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        const message =
          err instanceof Error ? err.message : "Could not load dashboard";
        setError(message);
        toast.error("Could not refresh dashboard. Please try again.");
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleRangeChange = useCallback(
    (nextRange: DateRangePreset) => {
      setActiveRange(nextRange);
      syncUrlFilters(nextRange, activeClassId);
      void fetchStats(nextRange, activeClassId, true);
    },
    [activeClassId, fetchStats, syncUrlFilters]
  );

  const handleClassChange = useCallback(
    (nextClassId?: string) => {
      setActiveClassId(nextClassId);
      syncUrlFilters(activeRange, nextClassId);
      void fetchStats(activeRange, nextClassId, true);
    },
    [activeRange, fetchStats, syncUrlFilters]
  );

  const handleExport = useCallback(
    async (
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
          throw new Error("Failed to export dashboard report.");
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
        toast.error(
          err instanceof Error ? err.message : "Failed to export report.",
          { id: toastId }
        );
      }
    },
    [activeRange, activeClassId]
  );

  const viewAllActivityHref = useMemo(
    () => getActivityViewAllHref(validRole),
    [validRole]
  );
  const primaryCta = useMemo(() => getPrimaryRoleCta(validRole), [validRole]);

  if (loading && !data) {
    return <DashboardSkeleton />;
  }

  if (error && !data) {
    return (
      <div className="rounded-2xl border border-[var(--danger-border)] bg-[var(--danger-bg)] p-6 text-center space-y-3">
        <AlertCircle className="size-6 mx-auto text-[var(--danger-text)]" />
        <h1 className="text-base font-semibold text-foreground">
          Unable to load dashboard
        </h1>
        <p className="text-sm text-text-secondary">{error}</p>
        <Button
          type="button"
          variant="outline"
          onClick={() => void fetchStats(activeRange, activeClassId)}
          className="gap-2 bg-card"
        >
          <RefreshCw className="size-4" />
          Retry
        </Button>
      </div>
    );
  }

  if (!data) return null;

  const roleLabel = ROLE_LABELS_EN[validRole];
  const headerClasses =
    availableClasses.length > 0 ? availableClasses : data.classes || [];
  const canViewFinance = Boolean(
    data.finance &&
    (validRole === "super_admin" ||
      validRole === "admin" ||
      validRole === "accountant")
  );
  const canViewAttendance =
    validRole === "super_admin" ||
    validRole === "admin" ||
    validRole === "class_teacher";
  const showTimelinePrimary = canViewFinance || validRole === "class_teacher";
  const canViewAcademics = validRole !== "accountant";
  const canShowDailyMatrix = canViewFinance || canViewAttendance;
  const canFilterByClass =
    validRole !== "class_teacher" && headerClasses.length > 0;
  const canExport =
    validRole === "super_admin" ||
    validRole === "admin" ||
    validRole === "accountant";

  const kpiCards = buildRoleKpiCards(validRole, data);
  const gaugeConfig = buildGaugeConfig(validRole, data);
  const PrimaryCtaIcon = primaryCta.icon;

  return (
    <div
      className={cn(
        "space-y-6 transition-opacity duration-150",
        refreshing && "opacity-75"
      )}
      aria-busy={refreshing}
    >
      {/* 1. EDITORIAL MASTHEAD + FILTER & ACTION BAR */}
      <PageHeader
        title="Dashboard"
        badge={
          <Badge variant="neutral" className="text-xs font-medium">
            {roleLabel}
          </Badge>
        }
        meta={
          <span>
            {data.dateBounds.startDate} – {data.dateBounds.endDate}
          </span>
        }
        actionsClassName="w-full xl:w-auto flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5"
        actions={
          <>
            {/* Filter controls */}
            <div
              className={cn(
                "grid gap-2 sm:flex sm:items-center",
                canFilterByClass ? "grid-cols-2" : "grid-cols-1"
              )}
            >
              <Select
                value={activeRange}
                onValueChange={(v) => handleRangeChange(v as DateRangePreset)}
              >
                <SelectTrigger
                  aria-label="Date range"
                  className={cn(
                    SURFACE_MASTHEAD_SELECT,
                    "w-full sm:w-[144px]"
                  )}
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent align="end">
                  {RANGE_OPTIONS.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              {canFilterByClass && (
                <Select
                  value={activeClassId ?? "all"}
                  onValueChange={(v) =>
                    handleClassChange(v === "all" ? undefined : v)
                  }
                >
                  <SelectTrigger
                    aria-label="Filter by class"
                    className={cn(SURFACE_MASTHEAD_SELECT, "w-full sm:w-[152px]")}
                  >
                    <SelectValue placeholder="All classes" />
                  </SelectTrigger>
                  <SelectContent align="end">
                    <SelectItem value="all">All classes</SelectItem>
                    {headerClasses.map((cls) => (
                      <SelectItem key={cls.id} value={cls.id}>
                        {cls.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </div>

            <div
              aria-hidden="true"
              className="hidden sm:block h-5 w-px bg-border mx-1"
            />

            {/* Utility & primary action controls */}
            <div className="flex items-center gap-2 w-full sm:w-auto">
              <Button
                type="button"
                variant="outline"
                size="icon"
                onClick={() => void fetchStats(activeRange, activeClassId, true)}
                disabled={refreshing}
                aria-label="Refresh dashboard data"
                title="Refresh"
                className={SURFACE_MASTHEAD_ICON}
              >
                <RefreshCw
                  className={cn("size-4", refreshing && "animate-spin")}
                  aria-hidden="true"
                />
              </Button>

              {canExport && (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      type="button"
                      variant="outline"
                      className={cn(SURFACE_MASTHEAD_OUTLINE, "shrink-0")}
                    >
                      <Download className="size-4" aria-hidden="true" />
                      <span>Export</span>
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-48 rounded-xl p-1">
                    <DropdownMenuItem
                      onClick={() => void handleExport("summary", "csv")}
                      className="min-h-9"
                    >
                      Summary report (CSV)
                    </DropdownMenuItem>
                    {canViewFinance && (
                      <>
                        <DropdownMenuItem
                          onClick={() => void handleExport("transactions", "csv")}
                          className="min-h-9"
                        >
                          Receipts ledger (CSV)
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onClick={() => void handleExport("due", "csv")}
                          className="min-h-9"
                        >
                          Due balances (CSV)
                        </DropdownMenuItem>
                      </>
                    )}
                  </DropdownMenuContent>
                </DropdownMenu>
              )}

              {isNavItemVisible(validRole, primaryCta.href) && (
                <Button
                  asChild
                  className={cn(
                    SURFACE_MASTHEAD_PRIMARY,
                    "flex-1 sm:flex-initial justify-center"
                  )}
                >
                  <Link href={primaryCta.href}>
                    <PrimaryCtaIcon className="size-4" aria-hidden="true" />
                    <span>{primaryCta.label}</span>
                  </Link>
                </Button>
              )}
            </div>
          </>
        }
      />

      {/* 2. LIVE ATTENTION ALERTS (Only rendered when real alerts exist) */}
      {data.alerts.length > 0 && (
        <section
          aria-label="Items requiring attention"
          className={cn(
            "grid grid-cols-1 gap-3",
            data.alerts.length === 2
              ? "md:grid-cols-2"
              : data.alerts.length >= 3
                ? "md:grid-cols-2 xl:grid-cols-3"
                : undefined
          )}
        >
          {data.alerts.slice(0, 3).map((alert) => {
            const dotTone =
              alert.priority === "critical"
                ? "bg-[var(--danger)]"
                : alert.priority === "warning"
                  ? "bg-[var(--warning)]"
                  : "bg-primary";

            return (
              <Link
                key={alert.id}
                href={alert.actionHref}
                className={cn(
                  SURFACE_CARD,
                  "px-4 py-3.5 hover:border-primary/60 transition-colors flex items-center justify-between gap-3 min-w-0"
                )}
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      aria-hidden="true"
                      className={cn("size-2 rounded-full shrink-0", dotTone)}
                    />
                    <p className="text-[13.5px] font-semibold text-foreground truncate">
                      {alert.title}
                    </p>
                  </div>
                  <p className="text-xs text-text-muted truncate pl-4">
                    {alert.description}
                  </p>
                </div>
                <span className="text-xs font-medium text-[var(--link)] whitespace-nowrap shrink-0">
                  {alert.actionLabel}
                </span>
              </Link>
            );
          })}
        </section>
      )}

      {/* 3. CONSOLIDATED HAIRLINE-DIVIDED KPI STRIP (Single elevated surface) */}
      <section aria-label="Key metrics">
        <div
          className={cn(
            SURFACE_CARD,
            "overflow-hidden grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4",
            "[&>*]:border-border",
            "max-sm:[&>*:not(:first-child)]:border-t",
            "sm:max-xl:[&>*:nth-child(2n)]:border-l sm:max-xl:[&>*:nth-child(n+3)]:border-t",
            "xl:[&>*:not(:first-child)]:border-l"
          )}
        >
          {kpiCards.map((card) => {
            const deltaClass =
              card.deltaTone === "positive"
                ? "text-[var(--success-text)]"
                : card.deltaTone === "negative"
                  ? "text-[var(--danger-text)]"
                  : card.deltaTone === "warning"
                    ? "text-[var(--warning-text)]"
                    : "text-text-muted";

            const isInteractive = Boolean(card.href);

            const inner = (
              <>
                <div className="flex items-center justify-between gap-2 min-w-0">
                  <span
                    className={cn(
                      "text-[13px] font-semibold text-text-muted truncate transition-colors",
                      isInteractive && "group-hover:text-[var(--link)]"
                    )}
                  >
                    {card.label}
                  </span>
                  {card.delta && (
                    <span
                      className={cn(
                        "text-xs font-semibold tabular-nums whitespace-nowrap shrink-0",
                        deltaClass
                      )}
                    >
                      {card.delta}
                    </span>
                  )}
                </div>

                <p className="kpi-value mt-2.5 text-[26px] sm:text-[31px] leading-[1.08] font-medium tracking-[-0.025em] text-foreground tabular-nums truncate">
                  {card.value}
                </p>

                <p className="mt-auto pt-3 text-[13px] text-text-secondary tabular-nums truncate">
                  {card.footnote}
                </p>
              </>
            );

            const cellClass =
              "flex flex-col p-4 sm:p-6 text-left min-w-0 transition-colors duration-150 motion-reduce:transition-none";

            return card.href ? (
              <Link
                key={card.id}
                href={card.href}
                className={cn(
                  cellClass,
                  "group hover:bg-[var(--primary-pale)] dark:hover:bg-[var(--accent)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
                )}
              >
                {inner}
              </Link>
            ) : (
              <div key={card.id} className={cellClass}>
                {inner}
              </div>
            );
          })}
        </div>
      </section>

      {/* 4. PRIMARY VISUAL ROW: 8-COL TIMELINE (Chart | Daily grid | Table) / ACADEMICS + 4-COL GOAL GAUGE */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        <div className="xl:col-span-8 min-w-0 flex">
          {showTimelinePrimary ? (
            <WidgetErrorBoundary
              title="Could not load trend chart"
              resetKeys={[activeRange, activeClassId]}
            >
              <PerformanceTimelineCard
                className="w-full"
                canViewFinance={canViewFinance}
                canViewAttendance={canViewAttendance}
                collectionTrend={data.finance?.collectionTrend ?? []}
                attendanceTrend={data.attendance.attendanceTrend}
                cashCollection={data.finance?.cashCollection ?? 0}
                onlineCollection={data.finance?.onlineCollection ?? 0}
                periodAverageRate={data.attendance.periodAverageRate ?? 0}
                onDateClick={(date, mode) => {
                  const targetMode =
                    mode ?? (canViewFinance ? "finance" : "attendance");
                  if (targetMode === "finance" && canViewFinance) {
                    router.push(
                      `/finance/daily-closing?date=${encodeURIComponent(date)}`
                    );
                  } else if (targetMode === "attendance" && canViewAttendance) {
                    router.push(`/attendance?date=${encodeURIComponent(date)}`);
                  }
                }}
              />
            </WidgetErrorBoundary>
          ) : (
            <AcademicSnapshotCard
              role={validRole}
              academic={data.academic}
              className="w-full"
            />
          )}
        </div>

        <div className="xl:col-span-4 min-w-0 flex">
          <GoalGaugeCard {...gaugeConfig} className="w-full" />
        </div>
      </div>

      {/* 5. OPERATIONS & LEDGER BANDS (Balanced 2-column rows, zero duplicate matrix row) */}
      {canShowDailyMatrix && canViewAcademics ? (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch">
            <div className="min-w-0 flex">
              <AcademicSnapshotCard
                role={validRole}
                academic={data.academic}
                className="w-full"
              />
            </div>
            <div className="min-w-0 flex">
              <OperationsDeskCard
                role={validRole}
                operations={data.operations}
                className="w-full"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
            <div className="xl:col-span-7 min-w-0 flex">
              <ClassOverviewTable
                className="w-full"
                role={validRole}
                canViewFinance={canViewFinance}
                canViewAttendance={canViewAttendance}
                selectedClassId={activeClassId}
                students={data.students}
                attendance={data.attendance}
                finance={data.finance ?? undefined}
                onSelectClass={canFilterByClass ? handleClassChange : undefined}
              />
            </div>

            <div className="xl:col-span-5 min-w-0 flex">
              <ReceiptsAndActivityCard
                className="w-full"
                canViewFinance={canViewFinance}
                transactions={data.finance?.recentTransactions ?? []}
                activity={data.activity}
                viewAllActivityHref={viewAllActivityHref}
              />
            </div>
          </div>
        </>
      ) : (
        <>
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
            <div className="xl:col-span-6 min-w-0 flex">
              <OperationsDeskCard
                role={validRole}
                operations={data.operations}
                className="w-full"
              />
            </div>
            <div className="xl:col-span-6 min-w-0 flex">
              <ReceiptsAndActivityCard
                className="w-full"
                canViewFinance={canViewFinance}
                transactions={
                  canViewFinance ? (data.finance?.recentTransactions ?? []) : []
                }
                activity={data.activity}
                viewAllActivityHref={viewAllActivityHref}
              />
            </div>
          </div>

          <ClassOverviewTable
            className="w-full"
            role={validRole}
            canViewFinance={canViewFinance}
            canViewAttendance={canViewAttendance}
            selectedClassId={activeClassId}
            students={data.students}
            attendance={data.attendance}
            finance={canViewFinance ? (data.finance ?? undefined) : undefined}
            onSelectClass={canFilterByClass ? handleClassChange : undefined}
          />
        </>
      )}
    </div>
  );
}
