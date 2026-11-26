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
  const [exams, setExams] = useState<Exam[]>([]);
  const [gradingRules, setGradingRules] = useState<GradingRule[]>([]);
  const [classes, setClasses] = useState<Class[]>([]);
  const [examConfigs, setExamConfigs] = useState<ExamSubjectConfig[]>([]);
  const [loading, setLoading] = useState(true);

  const supabase = useMemo(() => createClient(), []);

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

  const examTabs: Tab[] = useMemo(
    () => [
      {
        id: "dashboard",
        label: "Dashboard",
        icon: <LayoutDashboard className="size-4" strokeWidth={1.75} />,
      },
      {
        id: "exams",
        label: "Exam Terms",
        icon: <ClipboardList className="size-4" strokeWidth={1.75} />,
      },
      {
        id: "subjectConfig",
        label: "Subject Config",
        icon: <SlidersHorizontal className="size-4" strokeWidth={1.75} />,
      },
      {
        id: "grading",
        label: "Grading System",
        icon: <Medal className="size-4" strokeWidth={1.75} />,
      },
      {
        id: "rooms",
        label: "Rooms",
        icon: <Building2 className="size-4" strokeWidth={1.75} />,
      },
      {
        id: "seatPlan",
        label: "Seat Plan",
        icon: <Users className="size-4" strokeWidth={1.75} />,
      },
      {
        id: "examDuties",
        label: "Duties",
        icon: <Briefcase className="size-4" strokeWidth={1.75} />,
      },
      {
        id: "paperChecking",
        label: "Paper Checking",
        icon: <FileCheck className="size-4" strokeWidth={1.75} />,
      },
    ],
    []
  );

  return (
    <div className="space-y-6">
      <PageHeader icon={ClipboardList} title="Examinations" />

      <VercelTabs
        tabs={examTabs}
        activeTab={activeTab}
        onTabChange={(t) => setActiveTab(t as ExamTabId)}
        className="mb-6"
      />

      <div className="space-y-4">
        {activeTab === "dashboard" && (
          <ExamDashboardTab
            exams={exams}
            loading={loading}
            onSelectTab={(t) => setActiveTab(t as ExamTabId)}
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
