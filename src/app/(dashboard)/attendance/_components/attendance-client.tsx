"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { Class, Section } from "@/lib/database.types";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { BarChart3 as ChartBar, Download as DownloadSimple, PenLine as PencilSimpleLine, CalendarCheck, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/layout/page-header";
import { AttendanceFilters, type AttendanceFilterState } from "./attendance-filters";
import { AttendanceReportTab } from "./attendance-report-tab";
import { AttendanceImportTab } from "./attendance-import-tab";
import { AttendanceManualTab } from "./attendance-manual-tab";

interface AttendanceClientProps {
    classes: Class[];
    allSections: Section[];
}

export function AttendanceClient({ classes, allSections }: AttendanceClientProps) {
    const now = new Date();

    // Shared filter state
    const [selectedClass, setSelectedClass] = useState("");
    const [selectedSection, setSelectedSection] = useState("");
    const [year, setYear] = useState(now.getFullYear());
    const [month, setMonth] = useState(now.getMonth() + 1);
    const [activeTab, setActiveTab] = useState("report");

    // Key to force refresh report tab when import/manual save completes
    const [reportRefreshKey, setReportRefreshKey] = useState(0);

    // Sections of the currently selected class (derived — no extra fetch)
    const sections = selectedClass
        ? allSections.filter((s) => s.class_id === selectedClass)
        : [];

    // Restore last selection during render (avoids cascading renders from effects)
    const [initialized, setInitialized] = useState(false);
    if (!initialized && classes.length > 0) {
        const savedClassId =
            typeof window !== "undefined"
                ? localStorage.getItem("attendance:selectedClass")
                : null;
        const preferredClass =
            savedClassId && classes.some((c) => c.id === savedClassId)
                ? savedClassId
                : classes[0].id;
        setInitialized(true);
        setSelectedClass(preferredClass);
    }

    // Resolve section whenever the class changes
    const [resolvedSectionFor, setResolvedSectionFor] = useState<string | null>(null);
    if (selectedClass && resolvedSectionFor !== selectedClass) {
        const classSections = allSections.filter((s) => s.class_id === selectedClass);
        let preferredSection = "";
        if (classSections.length > 0) {
            const savedSectionId =
                typeof window !== "undefined"
                    ? localStorage.getItem(`attendance:selectedSection:${selectedClass}`)
                    : null;
            preferredSection =
                savedSectionId && classSections.some((s) => s.id === savedSectionId)
                    ? savedSectionId
                    : classSections[0].id;
        }
        setResolvedSectionFor(selectedClass);
        setSelectedSection(preferredSection);
    }

    // Persist selections
    useEffect(() => {
        if (!selectedClass) return;
        localStorage.setItem("attendance:selectedClass", selectedClass);
    }, [selectedClass]);

    useEffect(() => {
        if (!selectedClass || !selectedSection) return;
        localStorage.setItem(
            `attendance:selectedSection:${selectedClass}`,
            selectedSection
        );
    }, [selectedClass, selectedSection]);

    const filters: AttendanceFilterState = {
        selectedClass,
        selectedSection,
        year,
        month,
    };

    // Class change handler (section is re-resolved during the next render)
    function handleClassChange(classId: string) {
        setSelectedClass(classId);
    }

    // Trigger report refresh
    function handleDataChange() {
        setReportRefreshKey((k) => k + 1);
    }

    const loading = classes.length === 0;

    return (
        <div className="space-y-5">
            {/* Page Header */}
            <PageHeader
                icon={CalendarCheck}
                title="Attendance"
                subtitle="View reports, import from Google Sheets, or enter attendance manually."
            />

            {classes.length === 0 ? (
                <div className="rounded-lg border border-dashed border-[var(--border-strong)] p-10 text-center bg-surface">
                    <div className="text-muted-foreground mb-3 flex items-center justify-center">
                        <CalendarCheck className="w-10 h-10 text-muted-foreground" strokeWidth={1.5} />
                    </div>
                    <h3 className="font-semibold text-base text-foreground mb-1">No classes created yet</h3>
                    <p className="text-sm text-muted-foreground max-w-sm mx-auto mb-5 leading-relaxed">
                        To take attendance or generate reports, please create at least one class and section first.
                    </p>
                    <Button asChild size="default" className="gap-2">
                        <Link href="/classes">
                            <Plus size={16} /> Add First Class
                        </Link>
                    </Button>
                </div>
            ) : (
                <>
                    {/* Shared Filters */}
                    <div className="bg-card rounded-lg border border-border shadow-xs p-4 sm:p-5">
                        <AttendanceFilters
                            classes={classes}
                            sections={sections}
                            filters={filters}
                            onClassChange={handleClassChange}
                            onSectionChange={setSelectedSection}
                            onYearChange={setYear}
                            onMonthChange={setMonth}
                            loading={loading}
                        />
                    </div>

                    {/* Tabs */}
                    <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-6">
                        <TabsList className="bg-muted rounded-lg p-1 h-auto flex-wrap border-0 shadow-none">
                            <TabsTrigger
                                value="report"
                                className="rounded-md text-xs font-semibold px-4 py-2 data-[state=active]:bg-card data-[state=active]:shadow-xs data-[state=active]:text-foreground text-muted-foreground transition-all"
                            >
                                <ChartBar size={14} strokeWidth={1.75} className="mr-1.5" />
                                Report
                            </TabsTrigger>
                            <TabsTrigger
                                value="import"
                                className="rounded-md text-xs font-semibold px-4 py-2 data-[state=active]:bg-card data-[state=active]:shadow-xs data-[state=active]:text-foreground text-muted-foreground transition-all"
                            >
                                <DownloadSimple size={14} strokeWidth={1.75} className="mr-1.5" />
                                Google Sheets Import
                            </TabsTrigger>
                            <TabsTrigger
                                value="manual"
                                className="rounded-md text-xs font-semibold px-4 py-2 data-[state=active]:bg-card data-[state=active]:shadow-xs data-[state=active]:text-foreground text-muted-foreground transition-all"
                            >
                                <PencilSimpleLine size={14} strokeWidth={1.75} className="mr-1.5" />
                                Manual Entry
                            </TabsTrigger>
                        </TabsList>

                        <TabsContent value="report" className="mt-0">
                            {activeTab === "report" && (
                                <AttendanceReportTab
                                    key={reportRefreshKey}
                                    filters={filters}
                                />
                            )}
                        </TabsContent>

                        <TabsContent value="import" className="mt-0">
                            {activeTab === "import" && (
                                <AttendanceImportTab
                                    filters={filters}
                                    onImportComplete={handleDataChange}
                                />
                            )}
                        </TabsContent>

                        <TabsContent value="manual" className="mt-0">
                            {activeTab === "manual" && (
                                <AttendanceManualTab
                                    filters={filters}
                                    onSaveComplete={handleDataChange}
                                />
                            )}
                        </TabsContent>
                    </Tabs>
                </>
            )}
        </div>
    );
}
