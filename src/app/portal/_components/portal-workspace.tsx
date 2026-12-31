"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import type { LucideIcon } from "lucide-react";
import {
  ArrowLeft,
  Award,
  Bell,
  BookOpen,
  Calendar,
  CalendarCheck,
  Clock,
  CreditCard,
  FileText,
  LogOut,
  MessageSquare,
  Moon,
  Receipt,
  Sun,
  TrendingUp,
  User,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { SURFACE_CARD } from "@/components/ui/surface";
import { INSTITUTION_DEFAULTS } from "@/config/terminology";
import { formatDhakaDate, getDhakaDateString } from "@/lib/date-utils";
import { formatTaka } from "@/lib/finance-utils";
import { useUrlTab } from "@/lib/hooks/use-url-tab";
import { cn, formatInstitutionName, hasBengaliScript } from "@/lib/utils";
import type { PortalTabId, StudentPortalData } from "@/lib/portal/types";
import { PortalAttendanceTab } from "./portal-attendance-tab";
import { PortalDuesTab } from "./portal-dues-tab";
import type { PortalSiblingSummary } from "./portal-header";
import { PortalBottomNav, type PortalViewId } from "./portal-bottom-nav";

const PortalTabFallback = () => (
  <div className="space-y-4 py-2">
    <Skeleton className="h-28 w-full rounded-2xl" />
    <Skeleton className="h-44 w-full rounded-2xl" />
  </div>
);

const PortalResultsTab = dynamic(
  () => import("./portal-results-tab").then((mod) => mod.PortalResultsTab),
  { ssr: false, loading: PortalTabFallback }
);
const PortalPerformanceTab = dynamic(
  () =>
    import("./portal-performance-tab").then((mod) => mod.PortalPerformanceTab),
  { ssr: false, loading: PortalTabFallback }
);
const PortalClassRoutineTab = dynamic(
  () =>
    import("./portal-routines-tab").then((mod) => mod.PortalClassRoutineTab),
  { ssr: false, loading: PortalTabFallback }
);
const PortalExamRoutineTab = dynamic(
  () =>
    import("./portal-routines-tab").then((mod) => mod.PortalExamRoutineTab),
  { ssr: false, loading: PortalTabFallback }
);
const PortalNoticesTab = dynamic(
  () => import("./portal-notices-tab").then((mod) => mod.PortalNoticesTab),
  { ssr: false, loading: PortalTabFallback }
);
const PortalStudyTab = dynamic(
  () => import("./portal-study-tab").then((mod) => mod.PortalStudyTab),
  { ssr: false, loading: PortalTabFallback }
);
const PortalMessagesTab = dynamic(
  () => import("./portal-messages-tab").then((mod) => mod.PortalMessagesTab),
  { ssr: false, loading: PortalTabFallback }
);
const PortalProfileDrawer = dynamic(
  () =>
    import("./portal-profile-drawer").then((mod) => mod.PortalProfileDrawer),
  { ssr: false }
);

const PORTAL_URL_VIEW_IDS = [
  "home",
  "dues",
  "results",
  "performance",
  "attendance",
  "schedules",
  "class_routine",
  "exam_routine",
  "study",
  "notices",
  "messages",
] as const;

type PortalUrlViewId = (typeof PORTAL_URL_VIEW_IDS)[number];

interface PortalModuleTile {
  id: PortalTabId;
  label: string;
  icon: LucideIcon;
}

const PORTAL_MODULE_SECTIONS: ReadonlyArray<{
  id: string;
  label: string;
  items: PortalModuleTile[];
}> = [
  {
    id: "academics",
    label: "Academic",
    items: [
      { id: "attendance", label: "Attendance", icon: Calendar },
      { id: "class_routine", label: "Routine", icon: Clock },
      { id: "results", label: "Results", icon: Award },
      { id: "performance", label: "Progress", icon: TrendingUp },
      { id: "study", label: "Study", icon: BookOpen },
    ],
  },
  {
    id: "fees_exams",
    label: "Fees & exams",
    items: [
      { id: "dues", label: "Fees", icon: CreditCard },
      { id: "exam_routine", label: "Admit cards", icon: FileText },
    ],
  },
  {
    id: "campus",
    label: "Campus",
    items: [
      { id: "notices", label: "Notices", icon: Bell },
      { id: "messages", label: "Messages", icon: MessageSquare },
    ],
  },
];

const MODULE_TITLES: Record<PortalTabId, string> = {
  dues: "Fees & receipts",
  results: "Results & marksheets",
  performance: "Academic progress",
  attendance: "Attendance record",
  class_routine: "Class routine",
  exam_routine: "Exams & admit cards",
  study: "Study & Hifz",
  notices: "School notices",
  messages: "Messages",
};

function getStudentInitial(name: string | null | undefined): string {
  const cleaned = (name || "").replace(/^\[[^\]]*\]\s*/, "").trim();
  const letter =
    cleaned.match(/[A-Za-z0-9]/)?.[0] || name?.match(/[A-Za-z0-9]/)?.[0];
  return (letter || "S").toUpperCase();
}

function PortalLoadingSkeleton() {
  return (
    <div
      className="w-full max-w-[1120px] mx-auto px-4 pt-4 lg:px-6 lg:pt-6 space-y-5"
      aria-busy="true"
      aria-label="Loading Student Portal"
    >
      <div className={cn(SURFACE_CARD, "overflow-hidden")}>
        <div className="px-4 sm:px-6 py-5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Skeleton className="size-11 rounded-full" />
            <div className="space-y-1.5">
              <Skeleton className="h-6 w-44" />
              <Skeleton className="h-3.5 w-52" />
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <Skeleton className="size-11 rounded-lg" />
            <Skeleton className="size-11 rounded-lg" />
            <Skeleton className="size-11 rounded-lg" />
          </div>
        </div>
        <div className="grid grid-cols-3 divide-x divide-border border-t border-border">
          <div className="p-3.5 sm:px-5 space-y-1.5">
            <Skeleton className="h-3.5 w-16" />
            <Skeleton className="h-5 w-24" />
          </div>
          <div className="p-3.5 sm:px-5 space-y-1.5">
            <Skeleton className="h-3.5 w-16" />
            <Skeleton className="h-5 w-16" />
          </div>
          <div className="p-3.5 sm:px-5 space-y-1.5">
            <Skeleton className="h-3.5 w-20" />
            <Skeleton className="h-5 w-24" />
          </div>
        </div>
      </div>
      <div className="space-y-5">
        <div className={cn(SURFACE_CARD, "p-4 sm:p-5 grid grid-cols-4 md:grid-cols-6 gap-4")}>
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="flex flex-col items-center gap-2">
              <Skeleton className="size-11 rounded-xl" />
              <Skeleton className="h-3 w-12" />
            </div>
          ))}
        </div>
        <Skeleton className="h-44 w-full rounded-2xl" />
      </div>
    </div>
  );
}

function StudentPortalDashboardContent() {
  const router = useRouter();
  const { resolvedTheme, setTheme } = useTheme();

  const [data, setData] = useState<StudentPortalData | null>(null);
  const [siblings, setSiblings] = useState<PortalSiblingSummary[]>([]);
  const [switchingSibling, setSwitchingSibling] = useState(false);
  const [loading, setLoading] = useState(true);
  const [urlView, setUrlView] = useUrlTab<PortalUrlViewId>(
    PORTAL_URL_VIEW_IDS,
    "home"
  );
  const [selectedExamId, setSelectedExamId] = useState<string>("");
  const [profileOpen, setProfileOpen] = useState(false);
  const [profileMounted, setProfileMounted] = useState(false);
  const [signOutConfirmOpen, setSignOutConfirmOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [showAllActivity, setShowAllActivity] = useState(false);

  const activeView: PortalViewId =
    urlView === "schedules" ? "class_routine" : urlView;

  const handleOpenProfile = () => {
    setProfileMounted(true);
    setProfileOpen(true);
  };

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
      const json = (await res.json().catch(() => ({}))) as {
        error?: string;
        name?: string;
      };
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
    if (signingOut) return;
    setSigningOut(true);
    try {
      await fetch("/api/portal/auth", { method: "DELETE" });
    } catch {
      // ignore network errors
    } finally {
      setSigningOut(false);
      setSignOutConfirmOpen(false);
    }
    if (typeof window !== "undefined") {
      localStorage.removeItem("portal_student");
    }
    toast.success("Signed out of Guardian Portal");
    router.push("/portal/login");
  }

  const nextUpcomingExam = useMemo(() => {
    if (!data) return null;
    const todayStr = getDhakaDateString();
    return (
      data.examSchedules.find(
        (exam) => Boolean(exam.exam_date) && exam.exam_date >= todayStr
      ) ?? null
    );
  }, [data]);

  const sliderItems = useMemo(() => {
    if (!data) return [];
    const items: Array<{
      id: string;
      tag: string;
      priority: "critical" | "warning" | "info";
      title: string;
      meta: string;
      targetTab: PortalTabId;
    }> = [];

    if (data.finance.dues.totalOutstanding > 0) {
      items.push({
        id: "portal-due-alert",
        tag: "Fee due",
        priority: "critical",
        title: `Outstanding tuition: ${formatTaka(data.finance.dues.totalOutstanding)}`,
        meta: "Pay now",
        targetTab: "dues",
      });
    }

    const todayStr = getDhakaDateString();
    const upcomingExamSchedules = data.examSchedules
      .filter((exam) => Boolean(exam.exam_date) && exam.exam_date >= todayStr)
      .slice(0, 3);
    for (const exam of upcomingExamSchedules) {
      items.push({
        id: `portal-exam-${exam.id}`,
        tag: "Upcoming exam",
        priority: "info",
        title: `${exam.subjects?.name || "Subject"}${exam.exams?.name ? ` · ${exam.exams.name}` : ""}`,
        meta: formatDhakaDate(exam.exam_date),
        targetTab: "exam_routine",
      });
    }

    for (const notice of data.notices.slice(0, 5)) {
      const isUrgent =
        notice.priority === "urgent" || notice.priority === "high";
      items.push({
        id: `portal-notice-${notice.id}`,
        tag: isUrgent ? "Urgent notice" : "Notice",
        priority: isUrgent ? "critical" : "info",
        title: notice.title,
        meta: formatDhakaDate(notice.created_at),
        targetTab: "notices",
      });
    }

    return items;
  }, [data]);

  const allRecentActivity = useMemo(() => {
    if (!data) return [];
    const feed: Array<{
      id: string;
      kind: "payment" | "attendance" | "result";
      title: string;
      subtitle: string;
      badge: string;
      badgeVariant: "success" | "warning" | "destructive" | "neutral";
      sortTime: number;
      dateLabel: string;
      targetTab: PortalTabId;
    }> = [];

    for (const pay of data.finance.payments.slice(0, 8)) {
      feed.push({
        id: `pay-${pay.id}`,
        kind: "payment",
        title: `Fee paid · ${formatTaka(pay.amount_paid)}`,
        subtitle: `Receipt ${pay.receipt_number}`,
        badge: "Paid",
        badgeVariant: "success",
        sortTime: Date.parse(pay.payment_date) || 0,
        dateLabel: formatDhakaDate(pay.payment_date),
        targetTab: "dues",
      });
    }

    for (const rec of data.attendance.records.slice(0, 6)) {
      const status = (rec.status || "").toUpperCase();
      const label =
        status === "P" ? "Present" : status === "L" ? "Late" : "Absent";
      feed.push({
        id: `att-${rec.id}`,
        kind: "attendance",
        title: `Attendance · ${label}`,
        subtitle: formatDhakaDate(rec.att_date),
        badge: label,
        badgeVariant:
          status === "P"
            ? "success"
            : status === "L"
              ? "warning"
              : "destructive",
        sortTime: Date.parse(`${rec.att_date}T12:00:00+06:00`) || 0,
        dateLabel: formatDhakaDate(rec.att_date),
        targetTab: "attendance",
      });
    }

    for (const res of data.results.slice(0, 4)) {
      const resultDate = res.created_at || res.exams?.end_date || null;
      feed.push({
        id: `res-${res.id}`,
        kind: "result",
        title: res.exams?.name || "Published exam result",
        subtitle:
          res.gpa !== null && res.gpa !== undefined
            ? `GPA ${Number(res.gpa).toFixed(2)}${res.grade ? ` (${res.grade})` : ""}`
            : "Marksheet available",
        badge: "Result",
        badgeVariant: "neutral",
        sortTime: resultDate ? Date.parse(resultDate) || 0 : 0,
        dateLabel: resultDate ? formatDhakaDate(resultDate) : "Published",
        targetTab: "results",
      });
    }

    return feed.sort((a, b) => b.sortTime - a.sortTime);
  }, [data]);

  const recentActivity = useMemo(
    () => (showAllActivity ? allRecentActivity : allRecentActivity.slice(0, 5)),
    [allRecentActivity, showAllActivity]
  );

  if (loading) {
    return <PortalLoadingSkeleton />;
  }

  if (!data || !data.student) {
    return (
      <div className="min-h-dvh flex flex-col items-center justify-center p-6 text-center bg-background text-foreground">
        <div className={cn(SURFACE_CARD, "w-full max-w-md p-8 space-y-4")}>
          <h1 className="text-xl font-semibold text-foreground">
            Student record not found
          </h1>
          <p className="text-sm text-text-secondary">
            No student account is associated with this session.
          </p>
          <Button asChild size="lg" className="w-full h-11">
            <Link href="/portal/login">Back to sign in</Link>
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
  const schoolName = formatInstitutionName(
    schoolInfo?.name,
    INSTITUTION_DEFAULTS.name
  );
  const dueDisplay =
    dues.totalOutstanding > 0 ? formatTaka(dues.totalOutstanding) : "BDT 0";
  const attDisplay = `${attendance.summary.attendanceRate}%`;
  const classRollDisplay =
    [
      student.classes?.name ? `Class ${student.classes.name}` : null,
      student.roll ? `Roll ${student.roll}` : null,
    ]
      .filter(Boolean)
      .join(" · ") || "—";

  const renderAccountMenu = () => (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label="Account menu"
          className="inline-flex size-11 items-center justify-center rounded-lg border border-border-strong bg-card hover:bg-surface-hover text-foreground transition-colors cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-ring"
        >
          <User size={17} strokeWidth={1.85} aria-hidden="true" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        sideOffset={8}
        className="w-60 p-2 rounded-2xl"
      >
        <div className="px-2.5 pt-1 pb-2.5 mb-1 border-b border-border">
          <p className="font-semibold text-[14px] text-foreground truncate">
            {student.name}
          </p>
          <p className="text-xs text-text-muted truncate mt-0.5 tabular-nums">
            {classRollDisplay}
          </p>
        </div>
        <DropdownMenuItem
          onSelect={handleOpenProfile}
          className="gap-2 min-h-[40px]"
        >
          <User size={15} strokeWidth={1.75} aria-hidden="true" />
          <span>Student details</span>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onSelect={() => setSignOutConfirmOpen(true)}
          variant="destructive"
          className="gap-2 min-h-[40px]"
        >
          <LogOut size={15} strokeWidth={1.75} aria-hidden="true" />
          <span>Sign out</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  return (
    <div className="min-h-dvh bg-background pb-[calc(5.25rem+env(safe-area-inset-bottom))] lg:pb-12 font-sans text-foreground">
      {activeView === "home" ? (
        <main
          id="main-content"
          className="w-full max-w-[1120px] mx-auto px-4 pt-4 lg:px-6 lg:pt-6 space-y-5"
        >
          {/* 1. ORDERLY ACADEMY STUDENT SUMMARY HEADER */}
          <header className={cn(SURFACE_CARD, "overflow-hidden")}>
            <div className="px-4 sm:px-6 py-4 sm:py-5 flex items-start justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <span
                  aria-hidden="true"
                  className="size-11 rounded-full bg-[var(--accent)] border border-border text-[var(--accent-foreground)] font-semibold text-base flex items-center justify-center shrink-0"
                >
                  {getStudentInitial(student.name)}
                </span>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h1 className="gw-display text-[22px] sm:text-[26px] leading-[1.15] text-foreground truncate max-w-52 sm:max-w-none">
                      {student.name}
                    </h1>
                    <span className="inline-flex items-center rounded-md bg-[var(--accent)] px-2 py-0.5 text-xs font-medium text-[var(--accent-foreground)] whitespace-nowrap">
                      Student / Guardian
                    </span>
                  </div>
                  <p className="text-[13px] text-text-secondary truncate mt-0.5 tabular-nums">
                    {[
                      student.classes?.name
                        ? `Class ${student.classes.name}`
                        : null,
                      student.roll ? `Roll ${student.roll}` : null,
                      schoolName,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {siblings.length > 1 && (
                  <Select
                    value={student.id}
                    onValueChange={(val) => {
                      if (val && val !== student.id) {
                        void handleSwitchSibling(val);
                      }
                    }}
                    disabled={switchingSibling}
                  >
                    <SelectTrigger
                      size="sm"
                      aria-label="Switch linked student"
                      className="h-11 max-w-36 sm:max-w-44 rounded-lg border-border-strong bg-card text-foreground text-xs"
                    >
                      <div className="flex items-center gap-1.5 truncate">
                        <Users className="size-3.5 shrink-0 text-text-secondary" aria-hidden="true" />
                        <SelectValue placeholder="Switch" />
                      </div>
                    </SelectTrigger>
                    <SelectContent align="end">
                      {siblings.map((sib) => (
                        <SelectItem
                          key={sib.id}
                          value={sib.id}
                          className="text-xs"
                        >
                          {sib.name} ({sib.class_name || "Class"} · R-{sib.roll})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}

                <button
                  type="button"
                  onClick={() =>
                    setTheme(resolvedTheme === "dark" ? "light" : "dark")
                  }
                  aria-label="Switch color theme"
                  className="inline-flex size-11 items-center justify-center rounded-lg border border-border-strong bg-card hover:bg-surface-hover text-foreground transition-colors cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-ring"
                >
                  <Sun className="size-4 dark:hidden" strokeWidth={1.85} aria-hidden="true" />
                  <Moon
                    className="hidden size-4 dark:block"
                    strokeWidth={1.85}
                    aria-hidden="true"
                  />
                </button>

                <button
                  type="button"
                  onClick={() => setUrlView("notices")}
                  aria-label={
                    notices.length > 0
                      ? `Notices, ${notices.length} active`
                      : "Notices"
                  }
                  className="relative inline-flex size-11 items-center justify-center rounded-lg border border-border-strong bg-card hover:bg-surface-hover text-foreground transition-colors cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-ring"
                >
                  <Bell size={17} strokeWidth={1.85} aria-hidden="true" />
                  {notices.length > 0 && (
                    <span
                      aria-hidden="true"
                      className="absolute top-0.5 right-0.5 min-w-5 h-5 px-1 inline-flex items-center justify-center rounded-full bg-primary text-primary-foreground text-xs font-semibold leading-none tabular-nums"
                    >
                      {notices.length > 9 ? "9+" : notices.length}
                    </span>
                  )}
                </button>

                {renderAccountMenu()}
              </div>
            </div>

            {/* Hairline-Divided Student Live Stats Strip */}
            <div className="grid grid-cols-3 divide-x divide-border border-t border-border bg-background/40">
              <div className="px-3.5 sm:px-5 py-3 min-w-0">
                <p className="text-xs font-semibold text-text-muted leading-tight truncate">
                  Due fee
                </p>
                <p
                  className={cn(
                    "text-[15px] sm:text-[17px] font-semibold tabular-nums leading-snug mt-0.5 truncate",
                    dues.totalOutstanding > 0
                      ? "text-primary"
                      : "text-foreground"
                  )}
                >
                  {dueDisplay}
                </p>
              </div>
              <div className="px-3.5 sm:px-5 py-3 min-w-0">
                <p className="text-xs font-semibold text-text-muted leading-tight truncate">
                  Attendance
                </p>
                <p className="text-[15px] sm:text-[17px] font-semibold text-foreground tabular-nums leading-snug mt-0.5 truncate">
                  {attDisplay}
                </p>
              </div>
              <div className="px-3.5 sm:px-5 py-3 min-w-0">
                <p className="text-xs font-semibold text-text-muted leading-tight truncate">
                  Class &amp; roll
                </p>
                <p className="text-[15px] sm:text-[17px] font-semibold text-foreground tabular-nums leading-snug mt-0.5 truncate">
                  {classRollDisplay}
                </p>
              </div>
            </div>
          </header>

          <div className="space-y-5">
            {/* 2. SECTION-WISE CORE MODULES ICON GRID */}
            <section
              aria-label="Student portal modules"
              className={cn(SURFACE_CARD, "p-4 sm:p-5 space-y-5")}
            >
              {PORTAL_MODULE_SECTIONS.map((section, idx) => (
                <div
                  key={section.id}
                  className={idx > 0 ? "pt-4 border-t border-border/70" : undefined}
                >
                  <div className="flex items-center justify-between mb-3">
                    <h2 className="text-[14px] font-semibold text-foreground">
                      {section.label}
                    </h2>
                    <span className="text-xs text-text-muted tabular-nums">
                      {section.items.length}
                    </span>
                  </div>

                  <div className="grid grid-cols-4 md:grid-cols-6 lg:grid-cols-8 gap-x-2 gap-y-3.5">
                    {section.items.map((mod) => {
                      const Icon = mod.icon;
                      return (
                        <button
                          key={mod.id}
                          type="button"
                          onClick={() => setUrlView(mod.id)}
                          className="group flex flex-col items-center gap-1.5 rounded-xl py-1.5 px-1 transition-colors hover:bg-surface-hover cursor-pointer focus-visible:outline-2 focus-visible:outline-ring"
                        >
                          <span className="size-11 rounded-xl bg-surface-sunken text-foreground group-hover:bg-[var(--primary-pale)] group-hover:text-primary dark:group-hover:bg-[var(--accent)] flex items-center justify-center transition-colors">
                            <Icon size={20} strokeWidth={1.75} aria-hidden="true" />
                          </span>
                          <span className="text-xs font-medium text-foreground text-center leading-tight line-clamp-2 max-w-20">
                            {mod.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </section>

            {/* 3. CONTEXTUAL ACTION BAR (Only when action is genuinely needed) */}
            {dues.totalOutstanding > 0 ? (
              <section
                aria-label="Action needed"
                className={cn(
                  SURFACE_CARD,
                  "px-4 sm:px-5 py-3.5 flex flex-wrap items-center justify-between gap-3"
                )}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    aria-hidden="true"
                    className="size-10 rounded-lg bg-[var(--accent)] text-[var(--accent-foreground)] flex items-center justify-center shrink-0"
                  >
                    <CreditCard size={18} strokeWidth={1.75} />
                  </span>
                  <div className="min-w-0">
                    <p className="text-[14px] font-semibold text-foreground leading-snug">
                      Tuition fee due
                    </p>
                    <p className="text-[13px] text-text-secondary tabular-nums truncate">
                      {formatTaka(dues.totalOutstanding)} outstanding balance
                    </p>
                  </div>
                </div>
                <Button
                  type="button"
                  onClick={() => setUrlView("dues")}
                  className="min-h-11 sm:min-h-10 rounded-lg shrink-0 tabular-nums"
                >
                  Pay {formatTaka(dues.totalOutstanding)} due
                </Button>
              </section>
            ) : nextUpcomingExam ? (
              <section
                aria-label="Action needed"
                className={cn(
                  SURFACE_CARD,
                  "px-4 sm:px-5 py-3.5 flex flex-wrap items-center justify-between gap-3"
                )}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    aria-hidden="true"
                    className="size-10 rounded-lg bg-[var(--accent)] text-[var(--accent-foreground)] flex items-center justify-center shrink-0"
                  >
                    <FileText size={18} strokeWidth={1.75} />
                  </span>
                  <div className="min-w-0">
                    <p className="text-[14px] font-semibold text-foreground leading-snug">
                      Upcoming examination
                    </p>
                    <p className="text-[13px] text-text-secondary tabular-nums truncate">
                      {[
                        nextUpcomingExam.exams?.name ||
                          nextUpcomingExam.subjects?.name ||
                          "Exam schedule",
                        formatDhakaDate(nextUpcomingExam.exam_date),
                      ].join(" · ")}
                    </p>
                  </div>
                </div>
                <Button
                  type="button"
                  onClick={() => setUrlView("exam_routine")}
                  className="min-h-11 sm:min-h-10 rounded-lg shrink-0"
                >
                  Open admit card
                </Button>
              </section>
            ) : null}

            {/* 4. COMPACT NOTICE / ALERT SLIDER (Hidden if empty) */}
            {sliderItems.length > 0 && (
              <section aria-label="Notices and alerts" className="space-y-2.5">
                <div className="flex items-center justify-between px-0.5">
                  <h2 className="text-[14px] font-semibold text-foreground">
                    Notices &amp; alerts
                  </h2>
                  <button
                    type="button"
                    onClick={() => setUrlView("notices")}
                    className="text-[13px] font-medium text-primary hover:underline cursor-pointer"
                  >
                    View all
                  </button>
                </div>
                <div className="flex items-stretch gap-3 overflow-x-auto no-scrollbar snap-x snap-mandatory pb-1 -mx-4 px-4 lg:mx-0 lg:px-0">
                  {sliderItems.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setUrlView(item.targetTab)}
                      className="text-left w-64 sm:w-72 shrink-0 snap-start rounded-2xl border border-border bg-card p-3.5 hover:border-primary/60 transition-colors cursor-pointer flex flex-col justify-between gap-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-text-secondary">
                          <span
                            aria-hidden="true"
                            className={cn(
                              "size-2 rounded-full shrink-0",
                              item.priority === "critical"
                                ? "bg-[var(--danger)]"
                                : "bg-primary"
                            )}
                          />
                          {item.tag}
                        </span>
                        <span className="text-xs text-text-muted tabular-nums shrink-0">
                          {item.meta}
                        </span>
                      </div>
                      <p
                        lang={hasBengaliScript(item.title) ? "bn" : undefined}
                        className={cn(
                          "text-[13.5px] font-semibold text-foreground leading-snug line-clamp-2",
                          hasBengaliScript(item.title) && "font-bengali"
                        )}
                      >
                        {item.title}
                      </p>
                    </button>
                  ))}
                </div>
              </section>
            )}

            {/* 5. RECENT ACTIVITY FEED */}
            <section
              aria-label="Recent activity"
              className={cn(SURFACE_CARD, "overflow-hidden")}
            >
              <div className="px-4 sm:px-5 py-3.5 border-b border-border flex items-center justify-between gap-2">
                <h2 className="text-[14.5px] font-semibold text-foreground">
                  Recent activity
                </h2>
                {allRecentActivity.length > 5 && (
                  <button
                    type="button"
                    onClick={() => setShowAllActivity((prev) => !prev)}
                    className="inline-flex items-center text-[13px] font-medium text-primary hover:underline cursor-pointer"
                  >
                    {showAllActivity ? "Show less" : "View all"}
                  </button>
                )}
              </div>

              {recentActivity.length === 0 ? (
                <div className="px-5 py-8 text-center">
                  <p className="text-sm font-medium text-foreground">
                    No recent activity yet
                  </p>
                </div>
              ) : (
                <ul className="divide-y divide-border">
                  {recentActivity.map((item) => {
                    const Icon =
                      item.kind === "payment"
                        ? Receipt
                        : item.kind === "attendance"
                          ? CalendarCheck
                          : Award;
                    return (
                      <li key={item.id}>
                        <button
                          type="button"
                          onClick={() => setUrlView(item.targetTab)}
                          className="w-full text-left px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-surface-hover transition-colors cursor-pointer"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <span className="size-9 rounded-xl bg-surface-sunken text-foreground flex items-center justify-center shrink-0">
                              <Icon
                                size={16}
                                strokeWidth={1.75}
                                aria-hidden="true"
                              />
                            </span>
                            <div className="min-w-0">
                              <p className="text-[13.5px] font-semibold text-foreground truncate">
                                {item.title}
                              </p>
                              <p className="text-xs text-text-muted truncate mt-0.5">
                                {item.subtitle}
                              </p>
                            </div>
                          </div>
                          <div className="flex flex-col items-end gap-1 shrink-0">
                            <Badge
                              variant={item.badgeVariant}
                              className="text-xs h-5 px-2"
                            >
                              {item.badge}
                            </Badge>
                            <span className="text-xs text-text-muted tabular-nums whitespace-nowrap">
                              {item.dateLabel}
                            </span>
                          </div>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </div>
        </main>
      ) : (
        /* MODULE DRILL-IN VIEW WITH CLEAN BACK-TO-HOME HEADER */
        <div className="min-h-dvh">
          <header className="sticky top-0 z-30 bg-card border-b border-border">
            <div className="max-w-[1120px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <button
                  type="button"
                  onClick={() => setUrlView("home")}
                  className="inline-flex items-center gap-1.5 min-h-[40px] px-2.5 -ml-2 rounded-xl text-sm font-medium text-foreground hover:bg-surface-hover transition-colors cursor-pointer shrink-0"
                >
                  <ArrowLeft size={17} aria-hidden="true" />
                  <span>Home</span>
                </button>
                <span
                  aria-hidden="true"
                  className="h-4 w-px bg-border shrink-0"
                />
                <h1 className="text-[15.5px] font-semibold text-foreground truncate">
                  {MODULE_TITLES[activeView]}
                </h1>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {siblings.length > 1 && (
                  <Select
                    value={student.id}
                    onValueChange={(val) => {
                      if (val && val !== student.id) {
                        void handleSwitchSibling(val);
                      }
                    }}
                    disabled={switchingSibling}
                  >
                    <SelectTrigger
                      size="sm"
                      aria-label="Switch linked student"
                      className="max-w-[155px] text-xs"
                    >
                      <SelectValue placeholder="Switch student" />
                    </SelectTrigger>
                    <SelectContent align="end">
                      {siblings.map((sib) => (
                        <SelectItem
                          key={sib.id}
                          value={sib.id}
                          className="text-xs"
                        >
                          {sib.name} (R-{sib.roll})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}

                {renderAccountMenu()}
              </div>
            </div>
          </header>

          <main
            id="main-content"
            className="max-w-[1120px] mx-auto px-4 sm:px-6 pt-5 space-y-5"
          >
            {activeView === "dues" && (
              <PortalDuesTab
                studentId={student.id}
                dues={dues}
                payments={finance.payments}
                availableGateways={finance.availableGateways}
                onPrintReceipt={(pay, format) => {
                  void import("@/lib/portal/print-templates")
                    .then((mod) =>
                      mod.printPortalPaymentReceipt(data, pay, format)
                    )
                    .catch(() => {
                      toast.error(
                        "Unable to open print preview. Please try again."
                      );
                    });
                }}
                onPaymentComplete={() => void loadPortalData()}
              />
            )}

            {activeView === "results" && (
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
                      toast.error(
                        "Unable to open print preview. Please try again."
                      );
                    });
                }}
              />
            )}

            {activeView === "performance" && (
              <PortalPerformanceTab
                overallGpa={performance.overallGpa}
                attendanceRate={attendance.summary.attendanceRate}
                gpaProgression={performance.gpaProgression}
                subjectPerformance={performance.subjectPerformance}
              />
            )}

            {activeView === "attendance" && (
              <PortalAttendanceTab
                summary={attendance.summary}
                monthly={attendance.monthly}
                records={attendance.records}
                calendarEvents={data.calendarEvents}
                examSchedules={examSchedules}
              />
            )}

            {activeView === "class_routine" && (
              <PortalClassRoutineTab
                classNameLabel={student.classes?.name}
                routines={classRoutine.routines}
                onPrintRoutine={() => {
                  void import("@/lib/portal/print-templates")
                    .then((mod) => mod.printPortalClassRoutine(data))
                    .catch(() => {
                      toast.error(
                        "Unable to open print preview. Please try again."
                      );
                    });
                }}
              />
            )}

            {activeView === "exam_routine" && (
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
                      toast.error(
                        "Unable to open admit card preview. Please try again."
                      );
                    });
                }}
                onPrintExamRoutine={(examName) => {
                  void import("@/lib/portal/print-templates")
                    .then((mod) => mod.printPortalExamRoutine(data, examName))
                    .catch(() => {
                      toast.error(
                        "Unable to open print preview. Please try again."
                      );
                    });
                }}
              />
            )}

            {activeView === "study" && (
              <PortalStudyTab
                studyMaterials={data.studyMaterials ?? []}
                hifzProgress={data.hifzProgress ?? []}
              />
            )}

            {activeView === "notices" && <PortalNoticesTab notices={notices} />}

            {activeView === "messages" && <PortalMessagesTab key={student.id} />}
          </main>
        </div>
      )}

      <PortalBottomNav
        activeView={activeView}
        onSelectView={setUrlView}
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

      <ConfirmDialog
        open={signOutConfirmOpen}
        onOpenChange={setSignOutConfirmOpen}
        title="Sign out of Guardian Portal?"
        description="You will need your student credentials to sign back in."
        confirmLabel="Sign out"
        variant="destructive"
        loading={signingOut}
        onConfirm={() => void handleLogout()}
      />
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
