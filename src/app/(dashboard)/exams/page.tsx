"use client";

import { useEffect, useState, useCallback, useMemo } from "react";
import { createClient } from "@/lib/supabase/client";
import type { Exam, GradingRule, Class, ExamSubjectConfig } from "@/lib/database.types";
import { ALL_DEFAULT_GRADING, DEFAULT_EXAMS } from "@/lib/constants/exam-defaults";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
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
import { PageHeader } from "@/components/layout/page-header";
import { toast } from "sonner";
import { ExamTermsTab } from "./_components/ExamTermsTab";
import { SubjectConfigTab } from "./_components/SubjectConfigTab";
import { GradingTab } from "./_components/GradingTab";
import { SeatPlanTab } from "./_components/SeatPlanTab";
import { ExamDutiesTab } from "./_components/ExamDutiesTab";
import { RoomsTab } from "./_components/RoomsTab";
import { PaperCheckingTab } from "./_components/PaperCheckingTab";
import { ExamDashboardTab } from "./_components/ExamDashboardTab";

import { getCachedClasses, getCachedExams, getCachedGradingRules, getCachedExamConfigs, invalidateMasterCache } from "@/lib/cache/master-data-cache";

export default function ExamsPage() {
    const [activeTab, setActiveTab] = useState("dashboard");
    const [exams, setExams] = useState<Exam[]>([]);
    const [gradingRules, setGradingRules] = useState<GradingRule[]>([]);
    const [classes, setClasses] = useState<Class[]>([]);
    const [examConfigs, setExamConfigs] = useState<ExamSubjectConfig[]>([]);
    const [loading, setLoading] = useState(true);

    const supabase = useMemo(() => createClient(), []);

    const fetchAll = useCallback(async () => {
        try {
            invalidateMasterCache("exams");
            invalidateMasterCache("gradingRules");
            invalidateMasterCache("classes");
            invalidateMasterCache("examConfigs");
            const [examData, gradeData, classData, configData] = await Promise.all([
                getCachedExams(),
                getCachedGradingRules(),
                getCachedClasses(),
                getCachedExamConfigs(),
            ]);
            setExams(examData);
            setGradingRules(gradeData);
            setClasses(classData);
            setExamConfigs(configData);
        } catch {
            toast.error("Failed to load exam configuration");
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        fetchAll();
    }, [fetchAll]);

    // Auto-seed grading rules if empty
    useEffect(() => {
        if (loading || gradingRules.length > 0) return;
        void (async () => {
            await supabase.from("grading_rules").insert(ALL_DEFAULT_GRADING);
            fetchAll();
        })();
    }, [loading, gradingRules.length, fetchAll, supabase]);

    // Auto-seed exams if empty
    useEffect(() => {
        if (loading || exams.length > 0) return;
        void (async () => {
            await supabase.from("exams").insert(DEFAULT_EXAMS);
            fetchAll();
        })();
    }, [loading, exams.length, fetchAll, supabase]);

    return (
        <div className="space-y-6">
            <PageHeader
                icon={ClipboardList}
                title="Examinations"
                subtitle="Administer examination terms, grading criteria, room allocations, invigilation duties, and seat plans."
            />

            <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
                <div className="w-full overflow-x-auto no-scrollbar">
                    <TabsList className="w-max md:w-full justify-start">
                        <TabsTrigger value="dashboard">
                            <LayoutDashboard className="h-4 w-4" strokeWidth={1.5} />
                            Dashboard
                        </TabsTrigger>
                        <TabsTrigger value="exams">
                            <ClipboardList className="h-4 w-4" strokeWidth={1.5} />
                            Exam Terms
                        </TabsTrigger>
                        <TabsTrigger value="subjectConfig">
                            <SlidersHorizontal className="h-4 w-4" strokeWidth={1.5} />
                            Subject Config
                        </TabsTrigger>
                        <TabsTrigger value="grading">
                            <Medal className="h-4 w-4" strokeWidth={1.5} />
                            Grading System
                        </TabsTrigger>
                        <TabsTrigger value="rooms">
                            <Building2 className="h-4 w-4" strokeWidth={1.5} />
                            Rooms
                        </TabsTrigger>
                        <TabsTrigger value="seatPlan">
                            <Users className="h-4 w-4" strokeWidth={1.5} />
                            Seat Plan
                        </TabsTrigger>
                        <TabsTrigger value="examDuties">
                            <Briefcase className="h-4 w-4" strokeWidth={1.5} />
                            Duties
                        </TabsTrigger>
                        <TabsTrigger value="paperChecking">
                            <FileCheck className="h-4 w-4" strokeWidth={1.5} />
                            Paper Checking
                        </TabsTrigger>
                    </TabsList>
                </div>

                <TabsContent value="dashboard" className="space-y-4">
                    {activeTab === "dashboard" && <ExamDashboardTab exams={exams} onSelectTab={(t) => setActiveTab(t)} />}
                </TabsContent>

                <TabsContent value="exams" className="space-y-4">
                    {activeTab === "exams" && <ExamTermsTab exams={exams} loading={loading} supabase={supabase} onRefresh={fetchAll} />}
                </TabsContent>

                <TabsContent value="subjectConfig" className="space-y-4">
                    {activeTab === "subjectConfig" && (
                        <SubjectConfigTab
                            exams={exams}
                            classes={classes}
                            examConfigs={examConfigs}
                            supabase={supabase}
                            onRefresh={fetchAll}
                        />
                    )}
                </TabsContent>

                <TabsContent value="grading" className="space-y-4">
                    {activeTab === "grading" && <GradingTab gradingRules={gradingRules} loading={loading} supabase={supabase} onRefresh={fetchAll} />}
                </TabsContent>

                <TabsContent value="rooms" className="space-y-4">
                    {activeTab === "rooms" && <RoomsTab />}
                </TabsContent>

                <TabsContent value="seatPlan" className="space-y-4">
                    {activeTab === "seatPlan" && <SeatPlanTab exams={exams} />}
                </TabsContent>

                <TabsContent value="examDuties" className="space-y-4">
                    {activeTab === "examDuties" && <ExamDutiesTab exams={exams} />}
                </TabsContent>

                <TabsContent value="paperChecking" className="space-y-4">
                    {activeTab === "paperChecking" && <PaperCheckingTab exams={exams} />}
                </TabsContent>
            </Tabs>
        </div>
    );
}
