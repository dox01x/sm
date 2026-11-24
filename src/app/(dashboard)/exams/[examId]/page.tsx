"use client";

import dynamic from "next/dynamic";
import { use, useEffect, useState, useCallback, useMemo } from "react";
import Link from "next/link";
import type { PostgrestError } from "@supabase/supabase-js";
import { toast } from "sonner";
import {
  ArrowLeft,
  ClipboardList,
  LayoutDashboard,
  SlidersHorizontal,
  Medal,
  Building2,
  Users,
  Briefcase,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { VercelTabs, type Tab } from "@/components/ui/vercel-tabs";
import { PageHeader } from "@/components/layout/page-header";
import { createClient } from "@/lib/supabase/client";
import { fetchAllPages } from "@/lib/supabase/fetch-all";
import { deduplicateGradingRules } from "@/lib/class-normalization";
import {
  CLASS_COLUMNS,
  EXAM_COLUMNS,
  EXAM_SUBJECT_CONFIG_COLUMNS,
  GRADING_RULE_COLUMNS,
} from "@/lib/supabase/select-columns";
import type {
  Exam,
  GradingRule,
  Class,
  ExamSubjectConfig,
} from "@/lib/database.types";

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
    import("../_components/ExamDashboardTab").then((m) => m.ExamDashboardTab),
  { loading: () => <TabPanelSkeleton />, ssr: false }
);
const ExamTermsTab = dynamic(
  () => import("../_components/ExamTermsTab").then((m) => m.ExamTermsTab),
  { loading: () => <TabPanelSkeleton />, ssr: false }
);
const SubjectConfigTab = dynamic(
  () =>
    import("../_components/SubjectConfigTab").then((m) => m.SubjectConfigTab),
  { loading: () => <TabPanelSkeleton />, ssr: false }
);
const GradingTab = dynamic(
  () => import("../_components/GradingTab").then((m) => m.GradingTab),
  { loading: () => <TabPanelSkeleton />, ssr: false }
);
const RoomsTab = dynamic(
  () => import("../_components/RoomsTab").then((m) => m.RoomsTab),
  { loading: () => <TabPanelSkeleton />, ssr: false }
);
const SeatPlanTab = dynamic(
  () => import("../_components/SeatPlanTab").then((m) => m.SeatPlanTab),
  { loading: () => <TabPanelSkeleton />, ssr: false }
);
const ExamDutiesTab = dynamic(
  () => import("../_components/ExamDutiesTab").then((m) => m.ExamDutiesTab),
  { loading: () => <TabPanelSkeleton />, ssr: false }
);

export default function ExamDetailPage({
  params,
}: {
  params: Promise<{ examId: string }>;
}) {
  const { examId } = use(params);
  const [activeTab, setActiveTab] = useState("dashboard");
  const [exams, setExams] = useState<Exam[]>([]);
  const [gradingRules, setGradingRules] = useState<GradingRule[]>([]);
  const [classes, setClasses] = useState<Class[]>([]);
  const [examConfigs, setExamConfigs] = useState<ExamSubjectConfig[]>([]);
  const [loading, setLoading] = useState(true);

  const supabase = useMemo(() => createClient(), []);

  const fetchAll = useCallback(async () => {
    try {
      setLoading(true);
      const [examRes, gradeRes, classRes, configRes] = await Promise.all([
        supabase
          .from("exams")
          .select(EXAM_COLUMNS)
          .order("term")
          .order("exam_type"),
        supabase
          .from("grading_rules")
          .select(GRADING_RULE_COLUMNS)
          .order("min_marks", { ascending: false }),
        supabase.from("classes").select(CLASS_COLUMNS).order("numeric_value"),
        fetchAllPages<ExamSubjectConfig>((from, to) =>
          supabase
            .from("exam_subject_config")
            .select(EXAM_SUBJECT_CONFIG_COLUMNS)
            .order("id", { ascending: true })
            .range(from, to) as unknown as PromiseLike<{
            data: ExamSubjectConfig[] | null;
            error: PostgrestError | null;
          }>
        ),
      ]);

      if (examRes.error) throw new Error(examRes.error.message);
      if (gradeRes.error) throw new Error(gradeRes.error.message);
      if (classRes.error) throw new Error(classRes.error.message);
      if (configRes.error) throw new Error(configRes.error.message);

      setExams(examRes.data || []);
      setGradingRules(
        deduplicateGradingRules(
          (gradeRes.data || []) as unknown as Array<
            GradingRule & { marks_category: string }
          >
        ) as unknown as GradingRule[]
      );
      setClasses(classRes.data || []);
      setExamConfigs(configRes.data || []);
    } catch (err: unknown) {
      console.error("[ExamDetailPage] Load error:", err);
      toast.error(
        err instanceof Error ? err.message : "Failed to load examination data"
      );
    } finally {
      setLoading(false);
    }
  }, [supabase]);

  useEffect(() => {
    void fetchAll();
  }, [fetchAll]);

  const currentExam = exams.find((e) => e.id === examId) || exams[0];

  const detailTabs: Tab[] = useMemo(
    () => [
      {
        id: "dashboard",
        label: "Overview",
        icon: <LayoutDashboard className="size-4" strokeWidth={1.75} />,
      },
      {
        id: "exams",
        label: "Terms & Weight",
        icon: <ClipboardList className="size-4" strokeWidth={1.75} />,
      },
      {
        id: "subjectConfig",
        label: "Subject Config",
        icon: <SlidersHorizontal className="size-4" strokeWidth={1.75} />,
      },
      {
        id: "grading",
        label: "Grading Rules",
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
    ],
    []
  );

  return (
    <div className="space-y-6">
      <PageHeader
        icon={ClipboardList}
        title={currentExam?.name || "Examination Workspace"}
        badge={
          currentExam ? (
            <Badge variant="outline" className="tabular-nums uppercase">
              {currentExam.exam_type} · Term {currentExam.term ?? 1}
            </Badge>
          ) : undefined
        }
        actions={
          <Button asChild variant="outline" size="sm" className="gap-1.5">
            <Link href="/exams">
              <ArrowLeft className="size-4" strokeWidth={1.75} />
              All Examinations
            </Link>
          </Button>
        }
      />

      <VercelTabs
        tabs={detailTabs}
        activeTab={activeTab}
        onTabChange={setActiveTab}
        className="mb-6"
      />

      <div className="space-y-4">
        {activeTab === "dashboard" && (
          <ExamDashboardTab
            exams={exams}
            initialExamId={examId}
            loading={loading}
            onSelectTab={(t) => setActiveTab(t)}
          />
        )}
        {activeTab === "exams" && (
          <ExamTermsTab
            exams={exams}
            loading={loading}
            supabase={supabase}
            onRefresh={fetchAll}
          />
        )}
        {activeTab === "subjectConfig" && (
          <SubjectConfigTab
            exams={exams}
            classes={classes}
            examConfigs={examConfigs}
            supabase={supabase}
            onRefresh={fetchAll}
          />
        )}
        {activeTab === "grading" && (
          <GradingTab
            gradingRules={gradingRules}
            loading={loading}
            supabase={supabase}
            onRefresh={fetchAll}
          />
        )}
        {activeTab === "rooms" && <RoomsTab />}
        {activeTab === "seatPlan" && <SeatPlanTab exams={exams} />}
        {activeTab === "examDuties" && <ExamDutiesTab exams={exams} />}
      </div>
    </div>
  );
}
