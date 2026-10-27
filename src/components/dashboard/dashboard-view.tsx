"use client";

import { useEffect, useState, useCallback, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { Building2, RefreshCw, AlertCircle, ArrowRight, Receipt, CalendarCheck, Clock, ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { DashboardHeader } from "./dashboard-header";
import { AttentionCenter, type DashboardAlert } from "./attention-center";
import { KpiGrid } from "./kpi-grid";
import { FinanceWidgets } from "./finance-widgets";
import { AttendanceWidgets } from "./attendance-widgets";
import { AcademicWidgets } from "./academic-widgets";
import { StudentWidgets } from "./student-widgets";
import { type TransactionItem } from "./recent-transactions-widget";
import { type ActivityItem } from "./activity-feed-widget";
import { QuickActionsWidget } from "./quick-actions-widget";
import { DrilldownModal } from "./drilldown-modal";
import type { DateRangePreset } from "@/lib/dashboard/dashboard-service";

interface DashboardData {
  timestamp: string;
  roleContext: {
    role: string;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    assignedClasses: any[];
  };
  school?: {
    name: string;
    address: string;
    phone: string;
    email: string;
    logo_url: string;
    current_academic_year: string;
  } | null;
  classes: { id: string; name: string; numeric_value: number }[];
  dateBounds: {
    preset: DateRangePreset;
    startDate: string;
    endDate: string;
  };
  students: {
    totalStudents: number;
    activeStudents: number;
    genderDistribution: { male: number; female: number; other: number; unspecified?: number };
    classDistribution: { className: string; count: number }[];
  };
  staff: {
    totalTeachers: number;
    totalGeneralStaff: number;
    totalEmployees: number;
  };
  attendance: {
    today: {
      dateLabel: string;
      present: number;
      absent: number;
      total: number;
      rate: number;
    };
    classAttendance: { className: string; rate: number; present: number; total: number }[];
    lowAttendanceClasses: { className: string; rate: number; present: number; total: number }[];
    attendanceTrend: { date: string; formattedDate: string; present: number; absent: number; rate: number }[];
  };
  finance?: {
    totalCollection: number;
    collectionTrendPct?: { pct: number; direction: "up" | "down" | "neutral"; text: string } | null;
    cashCollection: number;
    onlineCollection: number;
    todayCollection: { total: number; cash: number; online: number };
    totalOutstandingDue: number;
    dueByClass: { className: string; due: number; expected: number; collected: number }[];
    totalRefunded: number;
    onlineGateways: {
      successCount: number;
      pendingCount: number;
      failedCount: number;
    };
    collectionTrend: { date: string; formattedDate: string; cash: number; online: number; total: number }[];
    methodDistribution: { name: string; value: number; percentage: number; count: number; color: string }[];
    recentTransactions: TransactionItem[];
  } | null;
  academic: {
    totalExams: number;
    upcomingExams: { subject: string; className: string; date: string; formattedDate: string; time: string | null }[];
    totalResultsPublished: number;
    gpaDistribution: { grade: string; count: number; color: string }[];
    configuredSubjectsCount: number;
  };
  activity: ActivityItem[];
  alerts: DashboardAlert[];
}

interface Props {
  initialData?: DashboardData | null;
  role: string;
  userName: string;
}

export function DashboardView({ initialData, role, userName }: Props) {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [data, setData] = useState<DashboardData | null>(initialData || null);
  const [loading, setLoading] = useState(!initialData);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date>(new Date());
  const [selectedTx, setSelectedTx] = useState<TransactionItem | null>(null);
  const [, startTransition] = useTransition();

  const rangeParam = (searchParams.get("range") || "30d") as DateRangePreset;
  const classParam = searchParams.get("classId") || undefined;

  const fetchStats = useCallback(
    async (r = rangeParam, c = classParam, showIndicator = true) => {
      if (showIndicator) setRefreshing(true);
      setError(null);

      try {
        const query = new URLSearchParams();
        query.set("range", r);
        if (c) query.set("classId", c);

        const res = await fetch(`/api/dashboard/stats?${query.toString()}`);
        const result = await res.json();

        if (!res.ok || !result.success) {
          throw new Error(result.error || "Failed to load dashboard data");
        }

        setData(result.data);
        setLastUpdated(new Date());
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      } catch (err: any) {
        setError(err.message || "An unexpected error occurred");
        toast.error("Dashboard update failed. Click retry to reload.");
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [rangeParam, classParam]
  );

  useEffect(() => {
    if (!initialData) {
      void fetchStats(rangeParam, classParam, false);
    }
  }, [initialData, rangeParam, classParam, fetchStats]);

  const handleRangeChange = (newRange: DateRangePreset) => {
    const params = new URLSearchParams(searchParams.toString());
    params.set("range", newRange);
    startTransition(() => {
      router.replace(`/dashboard?${params.toString()}`);
    });
    void fetchStats(newRange, classParam, true);
  };

  const handleClassChange = (newClassId?: string) => {
    const params = new URLSearchParams(searchParams.toString());
    if (newClassId) params.set("classId", newClassId);
    else params.delete("classId");
    startTransition(() => {
      router.replace(`/dashboard?${params.toString()}`);
    });
    void fetchStats(rangeParam, newClassId, true);
  };

  const handleExport = (type: "summary" | "transactions" | "due", format: "csv" | "json") => {
    const query = new URLSearchParams();
    query.set("type", type);
    query.set("format", format);
    query.set("range", rangeParam);
    if (classParam) query.set("classId", classParam);

    window.open(`/api/dashboard/export?${query.toString()}`, "_blank");
    toast.success(`Exporting ${type} report as ${format.toUpperCase()}...`);
  };

  if (loading && !data) {
    return (
      <div className="space-y-6">
        <div className="h-10 w-64 bg-[#F1EEE7] rounded-[6px]" />
        <div className="h-32 bg-[#F1EEE7] rounded-[8px]" />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 h-72 bg-[#F1EEE7] rounded-[8px]" />
          <div className="lg:col-span-4 h-72 bg-[#F1EEE7] rounded-[8px]" />
        </div>
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="rounded-[8px] border border-[#EBBDB6] bg-[#FBE9E6] p-8 text-center">
        <div className="size-10 rounded-[6px] bg-white text-[#A32D22] flex items-center justify-center mx-auto mb-3 border border-[#EBBDB6]">
          <AlertCircle size={20} />
        </div>
        <h3 className="text-sm font-semibold text-[#1C2321]">Failed to Load Dashboard</h3>
        <p className="text-xs text-[#66706B] max-w-sm mx-auto mt-1 mb-4">{error}</p>
        <Button size="sm" variant="secondary" onClick={() => void fetchStats()} className="gap-1.5">
          <RefreshCw size={13} /> Retry
        </Button>
      </div>
    );
  }

  const isEmpty =
    (data?.students?.totalStudents ?? 0) === 0 &&
    (data?.classes?.length ?? 0) === 0;

  // Today's agenda items (Max 5, each 56px height)
  const agendaItems: { id: string; title: string; subtitle: string; badge: string; badgeVariant: "success" | "warning" | "destructive" | "info" | "neutral"; href: string }[] = [];

  if (data?.attendance?.today) {
    agendaItems.push({
      id: "agenda-att",
      title: "Today's Attendance",
      subtitle: data.attendance.today.total === 0 ? "Pending entry" : `${data.attendance.today.present} present · ${data.attendance.today.rate}%`,
      badge: data.attendance.today.total === 0 ? "Pending" : "Recorded",
      badgeVariant: data.attendance.today.total === 0 ? "warning" : "success",
      href: "/attendance",
    });
  }

  if (data?.academic?.upcomingExams && data.academic.upcomingExams.length > 0) {
    const nextExam = data.academic.upcomingExams[0];
    agendaItems.push({
      id: "agenda-exam",
      title: `Upcoming: ${nextExam.subject}`,
      subtitle: `${nextExam.className} · ${nextExam.formattedDate}`,
      badge: "Exam",
      badgeVariant: "info",
      href: "/exams",
    });
  }

  if (data?.alerts && data.alerts.length > 0) {
    data.alerts.slice(0, 3).forEach((alt, idx) => {
      agendaItems.push({
        id: `agenda-alert-${idx}`,
        title: alt.title,
        subtitle: alt.description,
        badge: alt.priority === "critical" ? "Urgent" : "Notice",
        badgeVariant: alt.priority === "critical" ? "destructive" : "warning",
        href: alt.actionHref,
      });
    });
  }

  return (
    <div className="space-y-6">
      {/* 1. Page Header with Title, School Info, and Filter Controls */}
      <DashboardHeader
        role={role}
        userName={userName}
        academicYear={data?.school?.current_academic_year}
        schoolName={data?.school?.name}
        range={rangeParam}
        selectedClassId={classParam}
        classes={data?.classes || []}
        isRefreshing={refreshing}
        lastUpdated={lastUpdated}
        onRangeChange={handleRangeChange}
        onClassChange={handleClassChange}
        onRefresh={() => void fetchStats()}
        onExport={handleExport}
      />

      {/* Empty State when Institution has no configured classes or students */}
      {isEmpty && (
        <div className="rounded-[8px] border border-dashed border-[#CFC9BC] p-10 text-center bg-white">
          <div className="size-10 rounded-[6px] bg-[#F1EEE7] text-[#1C2321] border border-[#E3DFD6] flex items-center justify-center mx-auto mb-3">
            <Building2 size={20} strokeWidth={1.8} />
          </div>
          <h2 className="font-serif text-[20px] font-semibold text-[#1C2321] mb-1">Welcome to School Administration</h2>
          <p className="text-[14px] text-[#66706B] max-w-md mx-auto mb-5">
            Get started by configuring your classes, adding academic sections, and registering enrolled students.
          </p>
          <Button asChild size="sm">
            <Link href="/classes">
              Create First Class <ArrowRight size={14} />
            </Link>
          </Button>
        </div>
      )}

      {/* Attention Center (Actionable Priority Triage) */}
      {!isEmpty && data?.alerts && data.alerts.length > 0 && (
        <AttentionCenter alerts={data.alerts} />
      )}

      {/* 2. Number Strip (Prompt 4.3 Item 2: 1 Container with 4 cells) */}
      {!isEmpty && data && (
        <KpiGrid
          role={role}
          studentsCount={data.students.totalStudents}
          staffCount={data.staff.totalEmployees}
          attendanceToday={data.attendance.today}
          financeMetrics={data.finance}
          academicMetrics={data.academic}
        />
      )}

      {/* Quick Navigation Links (Prompt 5 Item 2: 3-4 simple secondary buttons) */}
      {!isEmpty && (
        <QuickActionsWidget role={role} />
      )}

      {/* 3. Unequal Two-Column Grid (8 : 4) Layout */}
      {!isEmpty && data && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Column (8 cols): Recent Operations / Transactions Table */}
          <div className="lg:col-span-8 bg-white rounded-[8px] border border-[#E3DFD6] overflow-hidden">
            <div className="h-[56px] px-5 sm:px-6 flex items-center justify-between border-b border-[#E3DFD6]">
              <div className="flex items-center gap-2">
                <Receipt size={18} strokeWidth={1.8} className="text-[#155E47]" />
                <h3 className="text-[16px] font-semibold text-[#1C2321]">Recent Collection Records</h3>
              </div>
              <Button asChild variant="ghost" size="sm" className="h-[36px] px-2 text-[13px]">
                <Link href="/finance/payments" className="gap-1">
                  Full Ledger <ArrowRight size={13} />
                </Link>
              </Button>
            </div>

            <div className="overflow-x-auto thin-scrollbar">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#F1EEE7] border-b border-[#E3DFD6] h-[44px]">
                    <th className="px-5 text-[13px] font-semibold text-[#66706B]">Student</th>
                    <th className="px-4 text-[13px] font-semibold text-[#66706B]">Class</th>
                    <th className="px-4 text-[13px] font-semibold text-[#66706B]">Receipt</th>
                    <th className="px-4 text-[13px] font-semibold text-[#66706B]">Mode</th>
                    <th className="px-5 text-[13px] font-semibold text-[#66706B] text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E3DFD6]">
                  {(!data.finance?.recentTransactions || data.finance.recentTransactions.length === 0) ? (
                    <tr>
                      <td colSpan={5} className="py-12 text-center text-[14px] text-[#66706B]">
                        No collection transactions recorded in this period.
                      </td>
                    </tr>
                  ) : (
                    data.finance.recentTransactions.slice(0, 6).map((tx) => (
                      <tr
                        key={tx.id}
                        onClick={() => setSelectedTx(tx)}
                        className="h-[48px] hover:bg-[#FAF8F3] transition-colors cursor-pointer"
                      >
                        <td className="px-5 text-[14px] font-semibold text-[#1C2321] whitespace-nowrap">
                          {tx.studentName}
                        </td>
                        <td className="px-4 text-[13px] text-[#4F5A56] whitespace-nowrap">
                          {tx.className}{tx.roll ? ` (${tx.roll})` : ""}
                        </td>
                        <td className="px-4 text-[13px] text-[#66706B] font-mono whitespace-nowrap">
                          {tx.receiptNumber}
                        </td>
                        <td className="px-4 whitespace-nowrap">
                          <Badge variant="outline" className="text-[11px] font-normal">
                            {tx.method}
                          </Badge>
                        </td>
                        <td className="px-5 text-[14px] font-semibold text-[#1D6B3F] text-right tabular-nums whitespace-nowrap">
                          BDT {tx.amount.toLocaleString()}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Right Column (4 cols): Today's Tasks List (Max 5, each 56px height) */}
          <div className="lg:col-span-4 bg-white rounded-[8px] border border-[#E3DFD6] overflow-hidden">
            <div className="h-[56px] px-5 flex items-center justify-between border-b border-[#E3DFD6]">
              <div className="flex items-center gap-2">
                <CalendarCheck size={18} strokeWidth={1.8} className="text-[#155E47]" />
                <h3 className="text-[16px] font-semibold text-[#1C2321]">Today&apos;s Agenda</h3>
              </div>
              <span className="text-[12px] font-medium text-[#66706B]">
                {agendaItems.length} items
              </span>
            </div>

            <div className="divide-y divide-[#E3DFD6]">
              {agendaItems.length === 0 ? (
                <div className="h-[120px] flex items-center justify-center text-[13px] text-[#66706B]">
                  No pending agenda items today.
                </div>
              ) : (
                agendaItems.slice(0, 5).map((item) => (
                  <Link
                    key={item.id}
                    href={item.href}
                    className="h-[56px] px-5 flex items-center justify-between gap-3 hover:bg-[#FAF8F3] transition-colors group select-none"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-[14px] font-medium text-[#1C2321] group-hover:text-[#155E47] transition-colors truncate">
                        {item.title}
                      </p>
                      <p className="text-[12px] text-[#66706B] truncate">
                        {item.subtitle}
                      </p>
                    </div>
                    <Badge variant={item.badgeVariant} className="shrink-0 text-[11px]">
                      {item.badge}
                    </Badge>
                  </Link>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* 4. Financial & Revenue Analytics Grid */}
      {!isEmpty && data?.finance && (
        <FinanceWidgets
          totalCollection={data.finance.totalCollection}
          cashCollection={data.finance.cashCollection}
          onlineCollection={data.finance.onlineCollection}
          todayCollection={data.finance.todayCollection}
          totalOutstandingDue={data.finance.totalOutstandingDue}
          dueByClass={data.finance.dueByClass}
          onlineGateways={data.finance.onlineGateways}
          collectionTrend={data.finance.collectionTrend}
          methodDistribution={data.finance.methodDistribution}
          onDateClick={(d) => {
            toast.info(`Inspecting collections for ${new Date(d).toLocaleDateString("en-US", { month: "short", day: "numeric" })}`);
          }}
        />
      )}

      {/* 5. Attendance Analytics Grid */}
      {!isEmpty && data?.attendance && (
        <AttendanceWidgets
          today={data.attendance.today}
          classAttendance={data.attendance.classAttendance}
          lowAttendanceClasses={data.attendance.lowAttendanceClasses}
          attendanceTrend={data.attendance.attendanceTrend}
          onClassClick={(className) => {
            const found = data.classes.find((c) => c.name === className);
            if (found) {
              if (classParam === found.id) {
                handleClassChange(undefined);
                toast.info("Reset to all classes");
              } else {
                handleClassChange(found.id);
                toast.info(`Filtering by ${found.name}`);
              }
            }
          }}
        />
      )}

      {/* 6. Academic Examination & Student Distribution */}
      {!isEmpty && data && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-6">
            <StudentWidgets
              totalStudents={data.students.totalStudents}
              classDistribution={data.students.classDistribution}
              genderDistribution={data.students.genderDistribution}
              onClassClick={(className) => {
                const found = data.classes.find((c) => c.name === className);
                if (found) {
                  if (classParam === found.id) {
                    handleClassChange(undefined);
                    toast.info("Reset to all classes");
                  } else {
                    handleClassChange(found.id);
                    toast.info(`Filtering by ${found.name}`);
                  }
                }
              }}
            />
          </div>
          <div className="lg:col-span-6">
            <AcademicWidgets
              totalExams={data.academic.totalExams}
              upcomingExams={data.academic.upcomingExams}
              totalResultsPublished={data.academic.totalResultsPublished}
              gpaDistribution={data.academic.gpaDistribution}
              configuredSubjectsCount={data.academic.configuredSubjectsCount}
            />
          </div>
        </div>
      )}

      {/* Drilldown Modal for granular receipts */}
      <DrilldownModal
        isOpen={Boolean(selectedTx)}
        transaction={selectedTx}
        onClose={() => setSelectedTx(null)}
      />
    </div>
  );
}
