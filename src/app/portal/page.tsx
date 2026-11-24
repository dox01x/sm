"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  Award,
  Bell,
  BookOpen,
  Calendar,
  CalendarCheck,
  Clock,
  CreditCard,
  RefreshCw,
  TrendingUp,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { VercelTabs } from "@/components/ui/vercel-tabs";
import { getDhakaDayIndex } from "@/lib/date-utils";
import {
  printPortalAdmitCard,
  printPortalClassRoutine,
  printPortalExamRoutine,
  printPortalMarksheet,
  printPortalPaymentReceipt,
} from "@/lib/portal/print-templates";
import {
  getPortalSchoolDayIndex,
  type PortalTabId,
  type StudentPortalData,
} from "@/lib/portal/types";
import { PortalAttendanceTab } from "./_components/portal-attendance-tab";
import { PortalDuesTab } from "./_components/portal-dues-tab";
import { PortalHeader } from "./_components/portal-header";
import { PortalNoticesTab } from "./_components/portal-notices-tab";
import { PortalPerformanceTab } from "./_components/portal-performance-tab";
import { PortalProfileDrawer } from "./_components/portal-profile-drawer";
import { PortalResultsTab } from "./_components/portal-results-tab";
import {
  PortalClassRoutineTab,
  PortalExamRoutineTab,
} from "./_components/portal-routines-tab";
import { PortalSummaryStrip } from "./_components/portal-summary-strip";

function StudentPortalDashboardContent() {
  const router = useRouter();
  const shouldReduceMotion = useReducedMotion();

  const [data, setData] = useState<StudentPortalData | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<PortalTabId>("dues");
  const [selectedExamId, setSelectedExamId] = useState<string>("");
  const [profileOpen, setProfileOpen] = useState(false);

  useEffect(() => {
    void loadPortalData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function loadPortalData() {
    setLoading(true);
    try {
      const res = await fetch("/api/portal/data");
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
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : "Error loading portal data";
      toast.error(msg);
    } finally {
      setLoading(false);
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
    toast.success("Signed out of Student Portal");
    router.push("/portal/login");
  }

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center space-y-3 bg-background text-foreground">
        <div className="size-12 rounded-xl bg-[var(--primary-tint)] border border-primary/20 flex items-center justify-center text-primary">
          <RefreshCw className="size-5 animate-spin" />
        </div>
        <p className="text-sm font-medium text-text-secondary">
          Loading Guardian Portal...
        </p>
      </div>
    );
  }

  if (!data || !data.student) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center p-6 text-center space-y-4 bg-background text-foreground">
        <div className="w-full max-w-md bg-card border border-border rounded-xl p-8 space-y-4 shadow-[var(--shadow-card)]">
          <h2 className="text-xl font-semibold text-foreground">
            Student Record Not Found
          </h2>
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
    <div className="min-h-screen bg-background pb-24 sm:pb-16 font-sans text-foreground">
      <PortalHeader
        schoolInfo={schoolInfo}
        student={student}
        onOpenProfile={() => setProfileOpen(true)}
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
          onSelectTab={setActiveTab}
          onOpenProfile={() => setProfileOpen(true)}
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
              id: "class_routine",
              label: "Class Routine",
              icon: <Clock className="size-4" />,
            },
            {
              id: "exam_routine",
              label: "Exam Routine",
              icon: <BookOpen className="size-4" />,
            },
            {
              id: "notices",
              label: "Notices",
              icon: <Bell className="size-4" />,
              badge: notices.length > 0 ? notices.length : undefined,
            },
          ]}
          activeTab={activeTab}
          onTabChange={(tabId) => setActiveTab(tabId as PortalTabId)}
          className="mb-4"
        />

        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={activeTab}
            initial={shouldReduceMotion ? { opacity: 0 } : { y: 4, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={shouldReduceMotion ? { opacity: 0 } : { y: -2, opacity: 0 }}
            transition={
              shouldReduceMotion
                ? { duration: 0.1 }
                : { duration: 0.18, ease: "easeOut" }
            }
          >
            {activeTab === "dues" && (
              <PortalDuesTab
                dues={dues}
                payments={finance.payments}
                onPrintReceipt={(pay, format) =>
                  printPortalPaymentReceipt(data, pay, format)
                }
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
                onPrintMarksheet={(exam) => printPortalMarksheet(data, exam)}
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
              />
            )}

            {activeTab === "class_routine" && (
              <PortalClassRoutineTab
                classNameLabel={student.classes?.name}
                routines={classRoutine.routines}
                onPrintRoutine={() => printPortalClassRoutine(data)}
              />
            )}

            {activeTab === "exam_routine" && (
              <PortalExamRoutineTab
                examSchedules={examSchedules}
                onPrintAdmitCard={(examName) =>
                  printPortalAdmitCard(data, examName)
                }
                onPrintExamRoutine={(examName) =>
                  printPortalExamRoutine(data, examName)
                }
              />
            )}

            {activeTab === "notices" && <PortalNoticesTab notices={notices} />}
          </motion.div>
        </AnimatePresence>
      </main>

      {/* Mobile Fixed Bottom Nav (64px + Safe Area, >= 48px Tap Targets) */}
      <nav
        aria-label="Portal Mobile Navigation"
        className="fixed bottom-0 left-0 right-0 z-30 bg-card/95 backdrop-blur-xs border-t border-border pb-[env(safe-area-inset-bottom)] sm:hidden"
      >
        <div className="flex items-center justify-around h-16 px-1">
          {[
            { id: "dues" as const, label: "Fees", icon: CreditCard },
            { id: "results" as const, label: "Results", icon: Award },
            { id: "class_routine" as const, label: "Routine", icon: Clock },
            { id: "attendance" as const, label: "Attend", icon: CalendarCheck },
            { id: "notices" as const, label: "Notices", icon: Bell },
          ].map((item) => {
            const Icon = item.icon;
            const isActiveTab = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`relative flex flex-col items-center justify-center flex-1 h-full min-h-[48px] py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                  isActiveTab
                    ? "text-primary font-semibold"
                    : "text-text-secondary"
                }`}
              >
                {isActiveTab && (
                  <span
                    aria-hidden="true"
                    className="absolute top-0 left-1/2 -translate-x-1/2 w-8 h-[2.5px] bg-primary"
                  />
                )}
                <Icon
                  className="size-5 mb-1"
                  strokeWidth={isActiveTab ? 2 : 1.65}
                />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      <PortalProfileDrawer
        open={profileOpen}
        onOpenChange={setProfileOpen}
        student={student}
        schoolInfo={schoolInfo}
      />
    </div>
  );
}

export default function StudentPortalDashboard() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex flex-col items-center justify-center space-y-3 bg-background text-foreground">
          <div className="size-12 rounded-xl bg-[var(--primary-tint)] border border-primary/20 flex items-center justify-center text-primary">
            <RefreshCw className="size-5 animate-spin" />
          </div>
          <p className="text-sm font-medium text-text-secondary">
            Loading Guardian Portal...
          </p>
        </div>
      }
    >
      <StudentPortalDashboardContent />
    </Suspense>
  );
}
