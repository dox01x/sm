"use client";

import { Suspense, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Award,
  Bell,
  BookOpen,
  Calendar,
  Clock,
  CreditCard,
  MessageSquare,
  TrendingUp,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { VercelTabs } from "@/components/ui/vercel-tabs";
import { getDhakaDayIndex } from "@/lib/date-utils";
import { useUrlTab } from "@/lib/hooks/use-url-tab";
import {
  getPortalSchoolDayIndex,
  type PortalTabId,
  type StudentPortalData,
} from "@/lib/portal/types";
import { PortalAttendanceTab } from "./portal-attendance-tab";
import { PortalDuesTab } from "./portal-dues-tab";
import { PortalHeader, type PortalSiblingSummary } from "./portal-header";
import { PortalSummaryStrip } from "./portal-summary-strip";
import { PortalBottomNav } from "./portal-bottom-nav";

const PortalTabFallback = () => (
  <div className="space-y-4 py-2">
    <Skeleton className="h-28 w-full rounded-xl" />
    <Skeleton className="h-44 w-full rounded-xl" />
  </div>
);

const PortalResultsTab = dynamic(
  () => import("./portal-results-tab").then((mod) => mod.PortalResultsTab),
  { ssr: false, loading: PortalTabFallback }
);
const PortalPerformanceTab = dynamic(
  () => import("./portal-performance-tab").then((mod) => mod.PortalPerformanceTab),
  { ssr: false, loading: PortalTabFallback }
);
const PortalClassRoutineTab = dynamic(
  () => import("./portal-routines-tab").then((mod) => mod.PortalClassRoutineTab),
  { ssr: false, loading: PortalTabFallback }
);
const PortalExamRoutineTab = dynamic(
  () => import("./portal-routines-tab").then((mod) => mod.PortalExamRoutineTab),
  { ssr: false, loading: PortalTabFallback }
);
const PortalNoticesTab = dynamic(
  () => import("./portal-notices-tab").then((mod) => mod.PortalNoticesTab),
  { ssr: false, loading: PortalTabFallback }
);
const PortalMessagesTab = dynamic(
  () => import("./portal-messages-tab").then((mod) => mod.PortalMessagesTab),
  { ssr: false, loading: PortalTabFallback }
);
const PortalProfileDrawer = dynamic(
  () => import("./portal-profile-drawer").then((mod) => mod.PortalProfileDrawer),
  { ssr: false }
);

const PORTAL_URL_TAB_IDS = [
  "dues",
  "results",
  "performance",
  "attendance",
  "schedules",
  "class_routine",
  "exam_routine",
  "notices",
  "messages",
] as const;

type PortalUrlTabId = (typeof PORTAL_URL_TAB_IDS)[number];
type PortalTopTabId =
  | "dues"
  | "results"
  | "performance"
  | "attendance"
  | "schedules"
  | "notices"
  | "messages";
type ScheduleSubTabId = "class_routine" | "exam_routine";

function PortalLoadingSkeleton() {
  return (
    <div
      className="min-h-dvh bg-background text-foreground font-sans"
      aria-busy="true"
      aria-label="Loading Guardian Portal"
    >
      <div className="border-b border-border bg-card">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 h-[68px] flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Skeleton className="size-9 rounded-lg" />
            <div className="space-y-1.5">
              <Skeleton className="h-4 w-44" />
              <Skeleton className="h-3 w-28" />
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Skeleton className="h-9 w-24 rounded-lg" />
            <Skeleton className="h-9 w-20 rounded-lg" />
          </div>
        </div>
      </div>

      <main className="max-w-[1280px] mx-auto px-4 sm:px-6 pt-5 sm:pt-6 space-y-5">
        <div className="bg-card border border-border rounded-2xl shadow-[var(--shadow-card)] overflow-hidden">
          <div className="p-4 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <Skeleton className="size-14 rounded-xl shrink-0" />
              <div className="space-y-2">
                <Skeleton className="h-6 w-48" />
                <Skeleton className="h-4 w-64" />
              </div>
            </div>
            <Skeleton className="h-10 w-36 rounded-lg" />
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-4 border-t border-border p-4 gap-4">
            <Skeleton className="h-14 rounded-lg" />
            <Skeleton className="h-14 rounded-lg" />
            <Skeleton className="h-14 rounded-lg" />
            <Skeleton className="h-14 rounded-lg" />
          </div>
        </div>

        <div className="flex items-center gap-2 border-b border-border pb-2.5 overflow-hidden">
          <Skeleton className="h-8 w-24 rounded-md" />
          <Skeleton className="h-8 w-20 rounded-md" />
          <Skeleton className="h-8 w-28 rounded-md" />
          <Skeleton className="h-8 w-24 rounded-md" />
          <Skeleton className="h-8 w-24 rounded-md" />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <Skeleton className="lg:col-span-8 h-72 rounded-2xl" />
          <Skeleton className="lg:col-span-4 h-72 rounded-2xl" />
        </div>
      </main>
    </div>
  );
}

function StudentPortalDashboardContent() {
  const router = useRouter();

  const [data, setData] = useState<StudentPortalData | null>(null);
  const [siblings, setSiblings] = useState<PortalSiblingSummary[]>([]);
  const [switchingSibling, setSwitchingSibling] = useState(false);
  const [loading, setLoading] = useState(true);
  const [urlTab, setUrlTab] = useUrlTab<PortalUrlTabId>(PORTAL_URL_TAB_IDS, "dues");
  const [lastScheduleTab, setLastScheduleTab] =
    useState<ScheduleSubTabId>("class_routine");
  const [selectedExamId, setSelectedExamId] = useState<string>("");
  const [profileOpen, setProfileOpen] = useState(false);
  const [profileMounted, setProfileMounted] = useState(false);

  const handleOpenProfile = () => {
    setProfileMounted(true);
    setProfileOpen(true);
  };

  const activeTab: PortalTabId =
    urlTab === "schedules" ? lastScheduleTab : urlTab;

  const topLevelTab: PortalTopTabId =
    activeTab === "class_routine" || activeTab === "exam_routine"
      ? "schedules"
      : activeTab;

  function selectPortalTab(tab: PortalTabId) {
    if (tab === "class_routine" || tab === "exam_routine") {
      setLastScheduleTab(tab);
    }
    setUrlTab(tab);
  }

  function handleTopTabChange(tabId: string) {
    const next = tabId as PortalTopTabId;
    if (next === "schedules") {
      setUrlTab(lastScheduleTab);
      return;
    }
    setUrlTab(next);
  }

  useEffect(() => {
    void loadPortalData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function loadPortalData() {
    setLoading(true);
    try {
      const [res, sibRes] = await Promise.all([
        fetch("/api/portal/data"),
        fetch("/api/portal/siblings").catch(() => null),
      ]);
      if (res.status === 401 || res.status === 404) {
        toast.error("Session expired or invalid. Please sign in.");
        router.push("/portal/login");
        return;
      }
      const result = await res.json();
      if (!res.ok) throw new Error(result.error || "Failed to load data");
      setData(result);
      if (result.publishedExams && result.publishedExams.length > 0) {
        setSelectedExamId(result.publishedExams[0].id);
      }
      if (sibRes && sibRes.ok) {
        const sibJson = (await sibRes.json().catch(() => ({}))) as {
          siblings?: PortalSiblingSummary[];
        };
        setSiblings(sibJson.siblings ?? []);
      }
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : "Error loading portal data";
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }

  async function handleSwitchSibling(targetStudentId: string) {
    if (switchingSibling) return;
    setSwitchingSibling(true);
    try {
      const res = await fetch("/api/portal/siblings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ student_id: targetStudentId }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string; name?: string };
      if (!res.ok) {
        toast.error(json.error || "Could not switch student profile");
        return;
      }
      toast.success(`Switched to ${json.name || "linked student"}`);
      await loadPortalData();
    } catch {
      toast.error("Failed to switch student profile");
    } finally {
      setSwitchingSibling(false);
    }
  }

  async function handleLogout() {
    try {
      await fetch("/api/portal/auth", { method: "DELETE" });
    } catch {
      // ignore network errors
    }
    if (typeof window !== "undefined") {
      localStorage.removeItem("portal_student");
    }
    toast.success("Signed out of Guardian Portal");
    router.push("/portal/login");
  }

  if (loading) {
    return <PortalLoadingSkeleton />;
  }

  if (!data || !data.student) {
    return (
      <div className="min-h-dvh flex flex-col items-center justify-center p-6 text-center space-y-4 bg-background text-foreground">
        <div className="w-full max-w-md bg-card border border-border rounded-2xl p-8 space-y-4 shadow-[var(--shadow-card)]">
          <h1 className="gw-display text-[26px] text-foreground">
            Student Record Not Found
          </h1>
          <p className="text-sm text-text-secondary">
            No student account is associated with this session.
          </p>
          <Button asChild size="lg" className="w-full h-11">
            <Link href="/portal/login">Back to Sign In</Link>
          </Button>
        </div>
      </div>
    );
  }

  const {
    student,
    schoolInfo,
    publishedExams,
    marks,
    results,
    attendance,
    finance,
    classRoutine,
    examSchedules,
    performance,
    notices,
  } = data;

  const dues = finance.dues;
  const todayPeriodsCount = classRoutine.routines.filter(
    (r) => r.day_of_week === getPortalSchoolDayIndex(getDhakaDayIndex())
  ).length;

  return (
    <div className="min-h-dvh bg-background pb-[calc(5.5rem+env(safe-area-inset-bottom))] sm:pb-16 font-sans text-foreground">
      <PortalHeader
        schoolInfo={schoolInfo}
        student={student}
        siblings={siblings}
        switchingSibling={switchingSibling}
        onSwitchSibling={(id) => void handleSwitchSibling(id)}
        onOpenProfile={handleOpenProfile}
        onLogout={handleLogout}
      />

      <main
        id="main-content"
        className="max-w-[1280px] mx-auto px-4 sm:px-6 pt-5 sm:pt-6 space-y-5"
      >
        <PortalSummaryStrip
          data={data}
          todayPeriodsCount={todayPeriodsCount}
          activeTab={activeTab}
          onSelectTab={selectPortalTab}
          onOpenProfile={handleOpenProfile}
        />

        <VercelTabs
          tabs={[
            {
              id: "dues",
              label: "Dues & Fees",
              icon: <CreditCard className="size-4" />,
              badge: dues.totalOutstanding > 0 ? "Due" : undefined,
            },
            {
              id: "results",
              label: "Results",
              icon: <Award className="size-4" />,
            },
            {
              id: "performance",
              label: "Performance",
              icon: <TrendingUp className="size-4" />,
            },
            {
              id: "attendance",
              label: "Attendance",
              icon: <Calendar className="size-4" />,
            },
            {
              id: "schedules",
              label: "Schedules",
              icon: <Clock className="size-4" />,
            },
            {
              id: "notices",
              label: "Notices",
              icon: <Bell className="size-4" />,
              badge: notices.length > 0 ? notices.length : undefined,
            },
            {
              id: "messages",
              label: "Messages",
              icon: <MessageSquare className="size-4" />,
            },
          ]}
          activeTab={topLevelTab}
          onTabChange={handleTopTabChange}
          panelIdPrefix="portal-panel"
          className="mb-4"
        />

        <div
          role="tabpanel"
          id={`portal-panel-${topLevelTab}`}
          aria-labelledby={`tab-${topLevelTab}`}
          className="space-y-4"
        >
          {topLevelTab === "schedules" && (
            <div className="flex items-center overflow-x-auto no-scrollbar">
              <SegmentedControl<ScheduleSubTabId>
                ariaLabel="Schedule view switcher"
                size="sm"
                options={[
                  {
                    value: "class_routine",
                    label: "Class Routine",
                    icon: <Clock className="size-3.5" />,
                  },
                  {
                    value: "exam_routine",
                    label: "Exam Routine",
                    icon: <BookOpen className="size-3.5" />,
                  },
                ]}
                value={
                  activeTab === "exam_routine" ? "exam_routine" : "class_routine"
                }
                onValueChange={(next) => selectPortalTab(next)}
              />
            </div>
          )}

          <div>
            {activeTab === "dues" && (
              <PortalDuesTab
                studentId={student.id}
                dues={dues}
                payments={finance.payments}
                availableGateways={finance.availableGateways}
                onPrintReceipt={(pay, format) => {
                  void import("@/lib/portal/print-templates")
                    .then((mod) => mod.printPortalPaymentReceipt(data, pay, format))
                    .catch(() => {
                      toast.error("Unable to open print preview. Please try again.");
                    });
                }}
                onPaymentComplete={() => void loadPortalData()}
              />
            )}

            {activeTab === "results" && (
              <PortalResultsTab
                publishedExams={publishedExams}
                selectedExamId={selectedExamId}
                onSelectExam={setSelectedExamId}
                marks={marks}
                results={results}
                gradingRules={data.grading_rules}
                schoolInfo={schoolInfo}
                studentClassName={student.classes?.name}
                onPrintMarksheet={(exam) => {
                  void import("@/lib/portal/print-templates")
                    .then((mod) => mod.printPortalMarksheet(data, exam))
                    .catch(() => {
                      toast.error("Unable to open print preview. Please try again.");
                    });
                }}
              />
            )}

            {activeTab === "performance" && (
              <PortalPerformanceTab
                overallGpa={performance.overallGpa}
                attendanceRate={attendance.summary.attendanceRate}
                gpaProgression={performance.gpaProgression}
                subjectPerformance={performance.subjectPerformance}
              />
            )}

            {activeTab === "attendance" && (
              <PortalAttendanceTab
                summary={attendance.summary}
                monthly={attendance.monthly}
                records={attendance.records}
                calendarEvents={data.calendarEvents}
                examSchedules={examSchedules}
              />
            )}

            {activeTab === "class_routine" && (
              <PortalClassRoutineTab
                classNameLabel={student.classes?.name}
                routines={classRoutine.routines}
                onPrintRoutine={() => {
                  void import("@/lib/portal/print-templates")
                    .then((mod) => mod.printPortalClassRoutine(data))
                    .catch(() => {
                      toast.error("Unable to open print preview. Please try again.");
                    });
                }}
              />
            )}

            {activeTab === "exam_routine" && (
              <PortalExamRoutineTab
                examSchedules={examSchedules}
                onPrintAdmitCard={(examName) => {
                  void import("@/lib/portal/print-templates")
                    .then((mod) => mod.printPortalAdmitCard(data, examName))
                    .then((result) => {
                      if (!result.ok) {
                        toast.error(
                          result.error ||
                            "Admit card is locked until the exam fee is paid."
                        );
                      }
                    })
                    .catch(() => {
                      toast.error("Unable to open admit card preview. Please try again.");
                    });
                }}
                onPrintExamRoutine={(examName) => {
                  void import("@/lib/portal/print-templates")
                    .then((mod) => mod.printPortalExamRoutine(data, examName))
                    .catch(() => {
                      toast.error("Unable to open print preview. Please try again.");
                    });
                }}
              />
            )}

            {activeTab === "notices" && <PortalNoticesTab notices={notices} />}

            {activeTab === "messages" && <PortalMessagesTab key={student.id} />}
          </div>
        </div>
      </main>

      <PortalBottomNav
        activeTab={activeTab}
        onSelectTab={selectPortalTab}
        onOpenProfile={handleOpenProfile}
        hasDues={dues.totalOutstanding > 0}
        noticeCount={notices.length}
      />

      {profileMounted && (
        <PortalProfileDrawer
          open={profileOpen}
          onOpenChange={setProfileOpen}
          student={student}
          schoolInfo={schoolInfo}
        />
      )}
    </div>
  );
}

export function PortalWorkspace() {
  return (
    <Suspense fallback={<PortalLoadingSkeleton />}>
      <StudentPortalDashboardContent />
    </Suspense>
  );
}
