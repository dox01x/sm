"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useEffect, useState, useCallback, useMemo, useRef } from "react";
import type { PostgrestError } from "@supabase/supabase-js";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  RotateCw,
  Plus,
  PenLine,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { fetchAllPages } from "@/lib/supabase/fetch-all";
import { queryKeys } from "@/lib/queries/query-keys";
import type {
  Exam,
  GradingRule,
  Class,
  ExamSubjectConfig,
  SchoolInfo,
} from "@/lib/database.types";
import { deduplicateGradingRules } from "@/lib/class-normalization";
import { getDhakaDateString } from "@/lib/date-utils";
import {
  buildExamScheduleRanges,
  formatExamDateRange,
  pickDefaultExamId,
  resolveExamStatus,
  type ExamDateRange,
} from "@/lib/exams/exam-status";
import { cn } from "@/lib/utils";
import { ROUTE_TERMINOLOGY } from "@/config/terminology";
import { PageHeader } from "@/components/layout/page-header";
import {
  SURFACE_MASTHEAD_ICON,
  SURFACE_MASTHEAD_OUTLINE,
  SURFACE_MASTHEAD_PRIMARY,
  SURFACE_MASTHEAD_SELECT,
} from "@/components/ui/surface";
import { VercelTabs, type Tab } from "@/components/ui/vercel-tabs";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useUrlTab } from "@/lib/hooks/use-url-tab";
import {
  getCachedClasses,
  getCachedExams,
  getCachedGradingRules,
  getCachedExamConfigs,
  getCachedSchoolInfo,
  invalidateMasterCache,
} from "@/lib/cache/master-data-cache";

const EXAM_TAB_IDS = [
  "dashboard",
  "exams",
  "subjectConfig",
  "schedule",
  "seatPlan",
  "examDuties",
  "paperChecking",
  "setup",
] as const;
export type ExamTabId = (typeof EXAM_TAB_IDS)[number];

type ExamPhaseId = "overview" | "setupTerms" | "logistics" | "evaluation";

function getPhaseForTab(tab: ExamTabId): ExamPhaseId {
  switch (tab) {
    case "dashboard":
      return "overview";
    case "exams":
    case "subjectConfig":
    case "setup":
      return "setupTerms";
    case "schedule":
    case "seatPlan":
    case "examDuties":
      return "logistics";
    case "paperChecking":
      return "evaluation";
  }
}

const SETUP_TERMS_OPTIONS = [
  { value: "exams", label: "Exam terms" },
  { value: "subjectConfig", label: "Subjects & marks" },
  { value: "setup", label: "Rooms & grading" },
] as const;

const LOGISTICS_OPTIONS = [
  { value: "schedule", label: "Schedule" },
  { value: "seatPlan", label: "Seat plan" },
  { value: "examDuties", label: "Exam duty" },
] as const;

function TabPanelSkeleton() {
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Skeleton className="h-28 w-full rounded-2xl" />
        <Skeleton className="h-28 w-full rounded-2xl" />
        <Skeleton className="h-28 w-full rounded-2xl" />
        <Skeleton className="h-28 w-full rounded-2xl" />
      </div>
      <Skeleton className="h-72 w-full rounded-2xl" />
    </div>
  );
}

const ExamDashboardTab = dynamic(
  () =>
    import("./_components/ExamDashboardTab").then((m) => m.ExamDashboardTab),
  { loading: () => <TabPanelSkeleton />, ssr: false }
);
const ExamTermsTab = dynamic(
  () => import("./_components/ExamTermsTab").then((m) => m.ExamTermsTab),
  { loading: () => <TabPanelSkeleton />, ssr: false }
);
const SubjectConfigTab = dynamic(
  () =>
    import("./_components/SubjectConfigTab").then((m) => m.SubjectConfigTab),
  { loading: () => <TabPanelSkeleton />, ssr: false }
);
const ExamScheduleWorkspace = dynamic(
  () =>
    import("../administration/exam-schedule/_components/ExamScheduleWorkspace").then(
      (m) => m.ExamScheduleWorkspace
    ),
  { loading: () => <TabPanelSkeleton />, ssr: false }
);
const ExamSetupTab = dynamic(
  () => import("./_components/ExamSetupTab").then((m) => m.ExamSetupTab),
  { loading: () => <TabPanelSkeleton />, ssr: false }
);
const SeatPlanTab = dynamic(
  () => import("./_components/SeatPlanTab").then((m) => m.SeatPlanTab),
  { loading: () => <TabPanelSkeleton />, ssr: false }
);
const ExamDutiesTab = dynamic(
  () => import("./_components/ExamDutiesTab").then((m) => m.ExamDutiesTab),
  { loading: () => <TabPanelSkeleton />, ssr: false }
);
const PaperCheckingTab = dynamic(
  () =>
    import("./_components/PaperCheckingTab").then((m) => m.PaperCheckingTab),
  { loading: () => <TabPanelSkeleton />, ssr: false }
);

export default function ExamsPage() {
  const [activeTab, setActiveTab] = useUrlTab(EXAM_TAB_IDS, "dashboard");
  const [setupSubTab, setSetupSubTab] = useState<"rooms" | "grading">("rooms");
  const [exams, setExams] = useState<Exam[]>([]);
  const [gradingRules, setGradingRules] = useState<GradingRule[]>([]);
  const [classes, setClasses] = useState<Class[]>([]);
  const [examConfigs, setExamConfigs] = useState<ExamSubjectConfig[]>([]);
  const [schoolInfo, setSchoolInfo] = useState<SchoolInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [explicitExamId, setExplicitExamId] = useState<string>("");
  const [urlExamId, setUrlExamId] = useState<string>("");
  const [createTrigger, setCreateTrigger] = useState(0);
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [tabHasDirtyEdits, setTabHasDirtyEdits] = useState(false);
  const lastPhaseTabRef = useRef<{
    setupTerms: "exams" | "subjectConfig" | "setup";
    logistics: "schedule" | "seatPlan" | "examDuties";
  }>({
    setupTerms: "exams",
    logistics: "schedule",
  });
  const router = useRouter();
  const [dirtySwitchDialog, setDirtySwitchDialog] = useState<{
    open: boolean;
    title: string;
    description: string;
    pendingAction: (() => void) | null;
  }>({ open: false, title: "", description: "", pendingAction: null });

  const supabase = useMemo(() => createClient(), []);
  const queryClient = useQueryClient();
  const todayIso = getDhakaDateString();

  // Safety net so dirty-edit flags can never leak across tab switches
  useEffect(() => {
    setTabHasDirtyEdits(false);
    if (
      activeTab === "exams" ||
      activeTab === "subjectConfig" ||
      activeTab === "setup"
    ) {
      lastPhaseTabRef.current.setupTerms = activeTab;
    } else if (
      activeTab === "schedule" ||
      activeTab === "seatPlan" ||
      activeTab === "examDuties"
    ) {
      lastPhaseTabRef.current.logistics = activeTab;
    }
  }, [activeTab]);

  // Read initial ?examId= and map legacy ?tab=rooms / ?tab=grading into unified Exam setup tab
  useEffect(() => {
    if (typeof window === "undefined") return;
    const sp = new URLSearchParams(window.location.search);
    const raw = sp.get("examId");
    if (raw && raw.trim()) {
      setUrlExamId(raw.trim());
    }
    const rawTab = sp.get("tab");
    if (rawTab === "rooms" || rawTab === "grading") {
      setSetupSubTab(rawTab);
      setActiveTab("setup");
    }
  }, [setActiveTab]);

  const loadData = useCallback(async (forceRefresh = false) => {
    if (forceRefresh) {
      setRefreshing(true);
    }
    try {
      if (forceRefresh) {
        invalidateMasterCache("exams");
        invalidateMasterCache("gradingRules");
        invalidateMasterCache("classes");
        invalidateMasterCache("subjects");
        invalidateMasterCache("examConfigs");
        invalidateMasterCache("schoolInfo");
      }
      const [examData, gradeData, classData, configData, school] =
        await Promise.all([
          getCachedExams(),
          getCachedGradingRules(),
          getCachedClasses(),
          getCachedExamConfigs(),
          getCachedSchoolInfo(),
        ]);
      setExams(examData);
      setGradingRules(
        deduplicateGradingRules(
          gradeData as unknown as Array<
            GradingRule & { marks_category: string }
          >
        ) as unknown as GradingRule[]
      );
      setClasses(classData);
      setExamConfigs(configData);
      setSchoolInfo(school);
    } catch {
      toast.error("Could not load exam settings");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  const refreshAll = useCallback(async () => {
    await Promise.all([
      loadData(true),
      queryClient.invalidateQueries({ queryKey: ["exam-dashboard"] }),
      queryClient.invalidateQueries({ queryKey: ["exam-has-marks"] }),
    ]);
  }, [loadData, queryClient]);

  useEffect(() => {
    void loadData(false);
  }, [loadData]);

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
          "[ExamsPage] exam_schedules ranges error:",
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

  const isResolvingDefaultExam =
    !explicitExamId &&
    !urlExamId &&
    exams.length > 0 &&
    scheduleRangesQuery.isPending;

  const activeExamId = useMemo(() => {
    if (explicitExamId && exams.some((e) => e.id === explicitExamId)) {
      return explicitExamId;
    }
    if (urlExamId && exams.some((e) => e.id === urlExamId)) {
      return urlExamId;
    }
    if (isResolvingDefaultExam) {
      return "";
    }
    return pickDefaultExamId(exams, scheduleRanges, todayIso);
  }, [explicitExamId, urlExamId, isResolvingDefaultExam, exams, scheduleRanges, todayIso]);

  const activeExam = useMemo(
    () => exams.find((e) => e.id === activeExamId) || null,
    [exams, activeExamId]
  );

  const activeExamRange = useMemo(
    () => (activeExamId ? scheduleRanges.get(activeExamId) ?? null : null),
    [activeExamId, scheduleRanges]
  );

  const activeExamHasMarksQuery = useQuery<boolean>({
    queryKey: ["exam-has-marks", activeExamId],
    enabled: Boolean(activeExamId) && !activeExamRange,
    queryFn: async () => {
      const { count, error } = await supabase
        .from("marks")
        .select("id", { count: "exact", head: true })
        .eq("exam_id", activeExamId);
      if (error) return false;
      return (count ?? 0) > 0;
    },
  });

  const activeExamStatus = useMemo(
    () =>
      activeExam
        ? resolveExamStatus(
          activeExam,
          activeExamRange,
          todayIso,
          Boolean(activeExamHasMarksQuery.data)
        )
        : null,
    [activeExam, activeExamRange, todayIso, activeExamHasMarksQuery.data]
  );

  const syncExamToUrl = useCallback((nextId: string) => {
    if (typeof window === "undefined") return;
    try {
      const url = new URL(window.location.href);
      if (nextId) {
        url.searchParams.set("examId", nextId);
      } else {
        url.searchParams.delete("examId");
      }
      window.history.replaceState(
        null,
        "",
        url.pathname + url.search + url.hash
      );
    } catch {
      // Ignore history errors in restricted environments
    }
  }, []);

  const runWithDirtyCheck = useCallback(
    (title: string, description: string, action: () => void) => {
      if (tabHasDirtyEdits) {
        setDirtySwitchDialog({
          open: true,
          title,
          description,
          pendingAction: () => {
            setTabHasDirtyEdits(false);
            action();
          },
        });
        return;
      }
      action();
    },
    [tabHasDirtyEdits]
  );

  const handleSelectExam = useCallback(
    (nextExamId: string) => {
      if (!nextExamId || nextExamId === activeExamId) return;
      runWithDirtyCheck(
        "Unsaved changes",
        "You have unsaved edits for the current examination. Stay here to save them first, or discard them to switch examinations.",
        () => {
          setExplicitExamId(nextExamId);
          setUrlExamId(nextExamId);
          syncExamToUrl(nextExamId);
        }
      );
    },
    [activeExamId, runWithDirtyCheck, syncExamToUrl]
  );

  const handleSelectTab = useCallback(
    (nextTab: string) => {
      const typed = nextTab as ExamTabId;
      if (typed === activeTab) return;
      runWithDirtyCheck(
        "Unsaved changes",
        "You have unsaved edits on this screen. Stay here to save them first, or discard them to switch views.",
        () => {
          if (typed !== "exams") {
            setCreateTrigger(0);
          }
          setActiveTab(typed);
        }
      );
    },
    [activeTab, runWithDirtyCheck, setActiveTab]
  );

  const activePhase = useMemo(() => getPhaseForTab(activeTab), [activeTab]);

  const handleSelectPhase = useCallback(
    (nextPhaseId: string) => {
      const typedPhase = nextPhaseId as ExamPhaseId;
      if (typedPhase === activePhase) return;
      const targetTab: ExamTabId =
        typedPhase === "overview"
          ? "dashboard"
          : typedPhase === "setupTerms"
            ? lastPhaseTabRef.current.setupTerms
            : typedPhase === "logistics"
              ? lastPhaseTabRef.current.logistics
              : "paperChecking";
      handleSelectTab(targetTab);
    },
    [activePhase, handleSelectTab]
  );

  const handleOpenTabWithExam = useCallback(
    (examId: string, tab: ExamTabId) => {
      runWithDirtyCheck(
        "Unsaved changes",
        "You have unsaved edits on this screen. Stay here to save them first, or discard them to continue.",
        () => {
          if (examId) {
            setExplicitExamId(examId);
            setUrlExamId(examId);
            syncExamToUrl(examId);
          }
          if (tab !== "exams") {
            setCreateTrigger(0);
          }
          setActiveTab(tab);
        }
      );
    },
    [runWithDirtyCheck, setActiveTab, syncExamToUrl]
  );

  const handleCreateExamClick = useCallback(() => {
    runWithDirtyCheck(
      "Unsaved changes",
      "You have unsaved edits on this screen. Stay here to save them first, or discard them to open the new examination form.",
      () => {
        setActiveTab("exams");
        setCreateTrigger((c) => c + 1);
      }
    );
  }, [runWithDirtyCheck, setActiveTab]);

  const handleCreateTriggerConsumed = useCallback(() => {
    setCreateTrigger(0);
  }, []);

  const handleRefreshAll = useCallback(async () => {
    const performRefresh = async () => {
      setRefreshNonce((n) => n + 1);
      await Promise.all([
        loadData(true),
        scheduleRangesQuery.refetch(),
        queryClient.invalidateQueries({ queryKey: ["exam-dashboard"] }),
        queryClient.invalidateQueries({ queryKey: ["exam-has-marks"] }),
      ]);
    };
    if (tabHasDirtyEdits) {
      runWithDirtyCheck(
        "Unsaved changes",
        "Refreshing now will discard your unsaved edits on this screen. Stay here to save them first, or discard them to refresh.",
        () => {
          void performRefresh();
        }
      );
      return;
    }
    await performRefresh();
  }, [loadData, queryClient, scheduleRangesQuery, tabHasDirtyEdits, runWithDirtyCheck]);

  const handleEnterMarksClick = useCallback(() => {
    const targetUrl = activeExamId
      ? `/marks?examId=${encodeURIComponent(activeExamId)}`
      : "/marks";
    runWithDirtyCheck(
      "Unsaved changes",
      "You have unsaved edits on this screen. Stay here to save them first, or discard them to open Marks Entry.",
      () => {
        router.push(targetUrl);
      }
    );
  }, [activeExamId, runWithDirtyCheck, router]);

  const phaseTabs: Tab[] = useMemo(
    () => [
      { id: "overview", label: "Overview" },
      { id: "setupTerms", label: "Setup & Terms" },
      { id: "logistics", label: "Logistics" },
      { id: "evaluation", label: "Evaluation" },
    ],
    []
  );

  return (
    <div className="space-y-6">
      <PageHeader
        className="mb-0"
        title={ROUTE_TERMINOLOGY["/exams"].title}
        meta={
          activeTab === "setup" ? (
            <span className="text-[13.5px] text-text-muted">School-wide setup</span>
          ) : activeExamStatus || activeExamRange ? (
            <>
              {activeExamStatus && (
                <Badge
                  variant={activeExamStatus.variant}
                  dot={activeExamStatus.key === "ongoing"}
                >
                  {activeExamStatus.label}
                </Badge>
              )}
              {activeExamRange && (
                <span className="text-[13.5px] text-text-muted tabular-nums">
                  {formatExamDateRange(
                    activeExamRange.startDate,
                    activeExamRange.endDate
                  )}
                </span>
              )}
            </>
          ) : undefined
        }
        actionsClassName="grid grid-cols-2 gap-2.5 sm:flex sm:flex-wrap sm:items-center shrink-0"
        actions={
          <>
            <div className="col-span-2 flex items-center gap-2 sm:contents">
              <Select
                value={activeExamId}
                onValueChange={handleSelectExam}
                disabled={exams.length === 0}
              >
                <SelectTrigger
                  aria-label="Active examination"
                  className={cn(
                    SURFACE_MASTHEAD_SELECT,
                    "flex-1 min-w-0 sm:flex-initial sm:w-[230px]"
                  )}
                >
                  <SelectValue
                    placeholder={
                      exams.length === 0
                        ? "No examinations yet"
                        : "Select examination"
                    }
                  />
                </SelectTrigger>
                <SelectContent>
                  {exams.map((exam) => (
                    <SelectItem key={exam.id} value={exam.id}>
                      {exam.name.replace(/\bSEMESTER\b/g, "Semester")}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Button
                type="button"
                variant="outline"
                size="icon-sm"
                onClick={() => void handleRefreshAll()}
                disabled={refreshing}
                aria-label="Refresh examination data"
                title="Refresh examination data"
                className={SURFACE_MASTHEAD_ICON}
              >
                <RotateCw
                  className={cn(
                    "size-4",
                    refreshing
                      ? "animate-spin text-primary"
                      : "text-text-secondary"
                  )}
                  strokeWidth={1.75}
                />
              </Button>
            </div>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleCreateExamClick}
              className={cn(SURFACE_MASTHEAD_OUTLINE, "w-full sm:w-auto")}
            >
              <Plus className="size-4" strokeWidth={1.75} />
              <span>New exam</span>
            </Button>

            <Button
              type="button"
              size="sm"
              onClick={handleEnterMarksClick}
              className={cn(SURFACE_MASTHEAD_PRIMARY, "w-full sm:w-auto")}
            >
              <PenLine className="size-4" strokeWidth={1.75} />
              <span>Enter marks</span>
            </Button>
          </>
        }
      />

      {/* Primary 4-Phase Lifecycle Navigation */}
      <VercelTabs
        tabs={phaseTabs}
        activeTab={activePhase}
        onTabChange={handleSelectPhase}
        panelIdPrefix="exam-phase-panel"
        className="mb-2"
      />

      <div
        role="tabpanel"
        id={`exam-phase-panel-${activePhase}`}
        aria-labelledby={`tab-${activePhase}`}
        className="space-y-6"
      >
        {activePhase === "setupTerms" && (
          <div className="overflow-x-auto no-scrollbar">
            <SegmentedControl<ExamTabId>
              ariaLabel="Setup and terms views"
              value={activeTab}
              onValueChange={handleSelectTab}
              options={SETUP_TERMS_OPTIONS}
            />
          </div>
        )}

        {activePhase === "logistics" && (
          <div className="overflow-x-auto no-scrollbar">
            <SegmentedControl<ExamTabId>
              ariaLabel="Examination logistics views"
              value={activeTab}
              onValueChange={handleSelectTab}
              options={LOGISTICS_OPTIONS}
            />
          </div>
        )}
        {activeTab === "dashboard" && (
          <ExamDashboardTab
            exams={exams}
            selectedExamId={activeExamId}
            scheduleRanges={scheduleRanges}
            isResolvingDefaultExam={isResolvingDefaultExam}
            loading={loading}
            onSelectTab={(t) => handleSelectTab(t)}
            onCreateExam={handleCreateExamClick}
          />
        )}

        {activeTab === "exams" && (
          <ExamTermsTab
            exams={exams}
            loading={loading}
            supabase={supabase}
            onRefresh={refreshAll}
            activeExamId={activeExamId}
            onSelectExam={handleSelectExam}
            onOpenTabWithExam={handleOpenTabWithExam}
            createTrigger={createTrigger}
            onCreateTriggerConsumed={handleCreateTriggerConsumed}
            hideCreateButton
          />
        )}

        {activeTab === "subjectConfig" && (
          <SubjectConfigTab
            key={`cfg-${refreshNonce}`}
            exams={exams}
            classes={classes}
            examConfigs={examConfigs}
            supabase={supabase}
            onRefresh={refreshAll}
            selectedExamId={activeExamId}
            onSelectExam={handleSelectExam}
            onDirtyChange={setTabHasDirtyEdits}
            detailedMarksEnabled={Boolean(schoolInfo?.detailed_marks)}
          />
        )}

        {activeTab === "schedule" && (
          <ExamScheduleWorkspace
            key={`schedule-${refreshNonce}`}
            embedded
            controlledExamId={activeExamId}
            onSelectExam={handleSelectExam}
            onDirtyChange={setTabHasDirtyEdits}
          />
        )}

        {activeTab === "setup" && (
          <ExamSetupTab
            initialSection={setupSubTab}
            gradingRules={gradingRules}
            loading={loading}
            supabase={supabase}
            onRefresh={refreshAll}
            refreshNonce={refreshNonce}
          />
        )}

        {activeTab === "seatPlan" && (
          <SeatPlanTab
            key={`seat-${refreshNonce}`}
            exams={exams}
            selectedExamId={activeExamId}
            onSelectExam={handleSelectExam}
            onDirtyChange={setTabHasDirtyEdits}
          />
        )}

        {activeTab === "examDuties" && (
          <ExamDutiesTab
            key={`duties-${refreshNonce}`}
            exams={exams}
            selectedExamId={activeExamId}
            onSelectExam={handleSelectExam}
            onDirtyChange={setTabHasDirtyEdits}
          />
        )}

        {activeTab === "paperChecking" && (
          <PaperCheckingTab
            key={`papers-${refreshNonce}`}
            exams={exams}
            selectedExamId={activeExamId}
            onSelectExam={handleSelectExam}
            onDirtyChange={setTabHasDirtyEdits}
          />
        )}
      </div>

      <ConfirmDialog
        open={dirtySwitchDialog.open}
        onOpenChange={(open) =>
          setDirtySwitchDialog((prev) => ({ ...prev, open }))
        }
        title={dirtySwitchDialog.title}
        description={dirtySwitchDialog.description}
        confirmLabel="Discard and continue"
        cancelLabel="Keep editing"
        variant="destructive"
        onConfirm={() => {
          const action = dirtySwitchDialog.pendingAction;
          setDirtySwitchDialog({
            open: false,
            title: "",
            description: "",
            pendingAction: null,
          });
          action?.();
        }}
      />
    </div>
  );
}
