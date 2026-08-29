"use client";

import { use, useEffect, useState, useCallback, useMemo } from "react";
import Link from "next/link";
import { ArrowLeft, ClipboardList } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PageHeader } from "@/components/layout/page-header";
import { createClient } from "@/lib/supabase/client";
import {
  CLASS_COLUMNS,
  EXAM_COLUMNS,
  EXAM_SUBJECT_CONFIG_COLUMNS,
  GRADING_RULE_COLUMNS,
} from "@/lib/supabase/select-columns";
import type { Exam, GradingRule, Class, ExamSubjectConfig } from "@/lib/database.types";

// Import tabs
import { ExamDashboardTab } from "../_components/ExamDashboardTab";
import { ExamTermsTab } from "../_components/ExamTermsTab";
import { ExamDutiesTab } from "../_components/ExamDutiesTab";
import { RoomsTab } from "../_components/RoomsTab";
import { SeatPlanTab } from "../_components/SeatPlanTab";
import { GradingTab } from "../_components/GradingTab";
import { SubjectConfigTab } from "../_components/SubjectConfigTab";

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
        supabase.from("exams").select(EXAM_COLUMNS).order("term").order("exam_type"),
        supabase.from("grading_rules").select(GRADING_RULE_COLUMNS).order("min_marks", { ascending: false }),
        supabase.from("classes").select(CLASS_COLUMNS).order("numeric_value"),
        supabase.from("exam_subject_config").select(EXAM_SUBJECT_CONFIG_COLUMNS),
      ]);
      setExams(examRes.data || []);
      setGradingRules(gradeRes.data || []);
      setClasses(classRes.data || []);
      setExamConfigs(configRes.data || []);
    } finally {
      setLoading(false);
    }
  }, [supabase]);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  const currentExam = exams.find((e) => e.id === examId) || exams[0];

  return (
    <div className="space-y-6">
      <PageHeader
        icon={ClipboardList}
        title={currentExam?.name || "Examination Workspace"}
        subtitle={`Term ${currentExam?.term || 1} • Type: ${currentExam?.exam_type || 'General'} • Manage subject marks, invigilation duties, seating, and grading scale.`}
        actions={
          <Button asChild variant="outline" size="sm" className="rounded-xl gap-1.5 font-semibold">
            <Link href="/exams">
              <ArrowLeft className="w-4 h-4" /> All Examinations
            </Link>
          </Button>
        }
      />

      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
        <TabsList className="bg-muted rounded-xl p-1 h-auto flex w-max md:w-full md:flex-wrap border-0 shadow-none gap-0.5">
          <TabsTrigger value="dashboard" className="rounded-lg text-xs font-semibold">Overview</TabsTrigger>
          <TabsTrigger value="exams" className="rounded-lg text-xs font-semibold">Terms & Weight</TabsTrigger>
          <TabsTrigger value="subjectConfig" className="rounded-lg text-xs font-semibold">Subject Config</TabsTrigger>
          <TabsTrigger value="grading" className="rounded-lg text-xs font-semibold">Grading Rules</TabsTrigger>
          <TabsTrigger value="rooms" className="rounded-lg text-xs font-semibold">Rooms</TabsTrigger>
          <TabsTrigger value="seatPlan" className="rounded-lg text-xs font-semibold">Seat Plan</TabsTrigger>
          <TabsTrigger value="examDuties" className="rounded-lg text-xs font-semibold">Duties</TabsTrigger>
        </TabsList>

        <TabsContent value="dashboard" className="space-y-4">
          <ExamDashboardTab exams={exams} onSelectTab={(t) => setActiveTab(t)} />
        </TabsContent>
        <TabsContent value="exams" className="space-y-4">
          <ExamTermsTab exams={exams} loading={loading} supabase={supabase} onRefresh={fetchAll} />
        </TabsContent>
        <TabsContent value="subjectConfig" className="space-y-4">
          <SubjectConfigTab
            exams={exams}
            classes={classes}
            examConfigs={examConfigs}
            supabase={supabase}
            onRefresh={fetchAll}
          />
        </TabsContent>
        <TabsContent value="grading" className="space-y-4">
          <GradingTab
            gradingRules={gradingRules}
            loading={loading}
            supabase={supabase}
            onRefresh={fetchAll}
          />
        </TabsContent>
        <TabsContent value="rooms" className="space-y-4">
          <RoomsTab />
        </TabsContent>
        <TabsContent value="seatPlan" className="space-y-4">
          <SeatPlanTab exams={exams} />
        </TabsContent>
        <TabsContent value="examDuties" className="space-y-4">
          <ExamDutiesTab exams={exams} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
