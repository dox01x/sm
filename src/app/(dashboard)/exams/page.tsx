"use client";

import dynamic from "next/dynamic";
import { useEffect, useState, useCallback, useMemo } from "react";
import { toast } from "sonner";
import {
  ClipboardList,
  Medal,
  SlidersHorizontal,
  Users,
  Briefcase,
  Building2,
  FileCheck,
  LayoutDashboard,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import type {
  Exam,
  GradingRule,
  Class,
  ExamSubjectConfig,
} from "@/lib/database.types";
import { deduplicateGradingRules } from "@/lib/class-normalization";
import { VercelTabs, type Tab } from "@/components/ui/vercel-tabs";
import { SegmentedControl, type SegmentedOption } from "@/components/ui/segmented-control";
import { PageHeader } from "@/components/layout/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { useUrlTab } from "@/lib/hooks/use-url-tab";
import {
  getCachedClasses,
  getCachedExams,
  getCachedGradingRules,
  getCachedExamConfigs,
  invalidateMasterCache,
} from "@/lib/cache/master-data-cache";

const EXAM_TAB_IDS = [
  "dashboard",
  "exams",
  "subjectConfig",
  "grading",
  "rooms",
  "seatPlan",
  "examDuties",
  "paperChecking",
] as const;
type ExamTabId = (typeof EXAM_TAB_IDS)[number];

type ExamSectionId = "overview" | "terms" | "logistics" | "paperChecking";
type TermsSubTabId = "exams" | "subjectConfig" | "grading";
type LogisticsSubTabId = "rooms" | "seatPlan" | "examDuties";

function getSectionForTab(tab: ExamTabId): ExamSectionId {
  if (tab === "dashboard") return "overview";
  if (tab === "exams" || tab === "subjectConfig" || tab === "grading") {
    return "terms";
  }
  if (tab === "rooms" || tab === "seatPlan" || tab === "examDuties") {
    return "logistics";
  }
  return "paperChecking";
}

function TabPanelSkeleton() {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Skeleton className="h-28 w-full rounded-xl" />
        <Skeleton className="h-28 w-full rounded-xl" />
        <Skeleton className="h-28 w-full rounded-xl" />
        <Skeleton className="h-28 w-full rounded-xl" />
      </div>
      <Skeleton className="h-64 w-full rounded-xl" />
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
const GradingTab = dynamic(
  () => import("./_components/GradingTab").then((m) => m.GradingTab),
  { loading: () => <TabPanelSkeleton />, ssr: false }
);
const RoomsTab = dynamic(
  () => import("./_components/RoomsTab").then((m) => m.RoomsTab),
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
  const [lastTermsTab, setLastTermsTab] = useState<TermsSubTabId>("exams");
  const [lastLogisticsTab, setLastLogisticsTab] = useState<LogisticsSubTabId>("rooms");
  const [exams, setExams] = useState<Exam[]>([]);
  const [gradingRules, setGradingRules] = useState<GradingRule[]>([]);
  const [classes, setClasses] = useState<Class[]>([]);
  const [examConfigs, setExamConfigs] = useState<ExamSubjectConfig[]>([]);
  const [loading, setLoading] = useState(true);

  const supabase = useMemo(() => createClient(), []);

  const activeSection = getSectionForTab(activeTab);

  const selectTab = useCallback(
    (nextTab: ExamTabId) => {
      if (nextTab === "exams" || nextTab === "subjectConfig" || nextTab === "grading") {
        setLastTermsTab(nextTab);
      } else if (nextTab === "rooms" || nextTab === "seatPlan" || nextTab === "examDuties") {
        setLastLogisticsTab(nextTab);
      }
      setActiveTab(nextTab);
    },
    [setActiveTab]
  );

  const handleSectionChange = useCallback(
    (sectionId: string) => {
      const next = sectionId as ExamSectionId;
      if (next === "overview") {
        selectTab("dashboard");
      } else if (next === "terms") {
        selectTab(
          activeTab === "exams" || activeTab === "subjectConfig" || activeTab === "grading"
            ? activeTab
            : lastTermsTab
        );
      } else if (next === "logistics") {
        selectTab(
          activeTab === "rooms" || activeTab === "seatPlan" || activeTab === "examDuties"
            ? activeTab
            : lastLogisticsTab
        );
      } else {
        selectTab("paperChecking");
      }
    },
    [activeTab, lastTermsTab, lastLogisticsTab, selectTab]
  );

  const loadData = useCallback(async (forceRefresh = false) => {
    try {
      if (forceRefresh) {
        invalidateMasterCache("exams");
        invalidateMasterCache("gradingRules");
        invalidateMasterCache("classes");
        invalidateMasterCache("examConfigs");
      }
      const [examData, gradeData, classData, configData] = await Promise.all([
        getCachedExams(),
        getCachedGradingRules(),
        getCachedClasses(),
        getCachedExamConfigs(),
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
    } catch {
      toast.error("Failed to load exam configuration");
    } finally {
      setLoading(false);
    }
  }, []);

  const refreshAll = useCallback(() => loadData(true), [loadData]);

  useEffect(() => {
    void loadData(false);
  }, [loadData]);

  const examSectionTabs: Tab[] = useMemo(
    () => [
      {
        id: "overview",
        label: "Overview",
        icon: <LayoutDashboard className="size-4" strokeWidth={1.75} />,
      },
      {
        id: "terms",
        label: "Terms & Grading",
        icon: <ClipboardList className="size-4" strokeWidth={1.75} />,
      },
      {
        id: "logistics",
        label: "Rooms & Duties",
        icon: <Building2 className="size-4" strokeWidth={1.75} />,
      },
      {
        id: "paperChecking",
        label: "Paper Checking",
        icon: <FileCheck className="size-4" strokeWidth={1.75} />,
      },
    ],
    []
  );

  const termsSubOptions: SegmentedOption<TermsSubTabId>[] = useMemo(
    () => [
      {
        value: "exams",
        label: "Exam Terms",
        icon: <ClipboardList className="size-3.5" strokeWidth={1.75} />,
      },
      {
        value: "subjectConfig",
        label: "Subject Config",
        icon: <SlidersHorizontal className="size-3.5" strokeWidth={1.75} />,
      },
      {
        value: "grading",
        label: "Grading System",
        icon: <Medal className="size-3.5" strokeWidth={1.75} />,
      },
    ],
    []
  );

  const logisticsSubOptions: SegmentedOption<LogisticsSubTabId>[] = useMemo(
    () => [
      {
        value: "rooms",
        label: "Rooms",
        icon: <Building2 className="size-3.5" strokeWidth={1.75} />,
      },
      {
        value: "seatPlan",
        label: "Seat Plan",
        icon: <Users className="size-3.5" strokeWidth={1.75} />,
      },
      {
        value: "examDuties",
        label: "Duties",
        icon: <Briefcase className="size-3.5" strokeWidth={1.75} />,
      },
    ],
    []
  );

  return (
    <div className="space-y-6">
      <PageHeader icon={ClipboardList} title="Examinations" />

      <VercelTabs
        tabs={examSectionTabs}
        activeTab={activeSection}
        onTabChange={handleSectionChange}
        panelIdPrefix="exam-panel"
        className="mb-4"
      />

      <div
        role="tabpanel"
        id={`exam-panel-${activeSection}`}
        aria-labelledby={`tab-${activeSection}`}
        className="space-y-4"
      >
        {activeSection === "terms" && (
          <div className="flex items-center overflow-x-auto no-scrollbar">
            <SegmentedControl<TermsSubTabId>
              ariaLabel="Terms and grading views"
              size="sm"
              options={termsSubOptions}
              value={
                activeTab === "subjectConfig" || activeTab === "grading"
                  ? activeTab
                  : "exams"
              }
              onValueChange={(next) => selectTab(next)}
            />
          </div>
        )}

        {activeSection === "logistics" && (
          <div className="flex items-center overflow-x-auto no-scrollbar">
            <SegmentedControl<LogisticsSubTabId>
              ariaLabel="Rooms and duties views"
              size="sm"
              options={logisticsSubOptions}
              value={
                activeTab === "seatPlan" || activeTab === "examDuties"
                  ? activeTab
                  : "rooms"
              }
              onValueChange={(next) => selectTab(next)}
            />
          </div>
        )}

        {activeTab === "dashboard" && (
          <ExamDashboardTab
            exams={exams}
            loading={loading}
            onSelectTab={(t) => selectTab(t as ExamTabId)}
          />
        )}

        {activeTab === "exams" && (
          <ExamTermsTab
            exams={exams}
            loading={loading}
            supabase={supabase}
            onRefresh={refreshAll}
          />
        )}

        {activeTab === "subjectConfig" && (
          <SubjectConfigTab
            exams={exams}
            classes={classes}
            examConfigs={examConfigs}
            supabase={supabase}
            onRefresh={refreshAll}
          />
        )}

        {activeTab === "grading" && (
          <GradingTab
            gradingRules={gradingRules}
            loading={loading}
            supabase={supabase}
            onRefresh={refreshAll}
          />
        )}

        {activeTab === "rooms" && <RoomsTab />}

        {activeTab === "seatPlan" && <SeatPlanTab exams={exams} />}

        {activeTab === "examDuties" && <ExamDutiesTab exams={exams} />}

        {activeTab === "paperChecking" && <PaperCheckingTab exams={exams} />}
      </div>
    </div>
  );
}
