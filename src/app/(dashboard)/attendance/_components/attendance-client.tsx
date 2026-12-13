"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { Class, Section } from "@/lib/database.types";
import { getDhakaYearMonth } from "@/lib/date-utils";
import { useUrlTab } from "@/lib/hooks/use-url-tab";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AlertCircle, BarChart3 as ChartBar, Download as DownloadSimple, PenLine as PencilSimpleLine, CalendarCheck, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/layout/page-header";
import { AttendanceFilters, type AttendanceFilterState } from "./attendance-filters";
import { AttendanceReportTab } from "./attendance-report-tab";
import { AttendanceImportTab } from "./attendance-import-tab";
import { AttendanceManualTab } from "./attendance-manual-tab";

interface AttendanceClientProps {
    classes: Class[];
    allSections: Section[];
    classCounts?: Record<string, number>;
    sectionCounts?: Record<string, number>;
    initialClassId?: string | null;
    initialSectionId?: string | null;
    loadError?: string | null;
}

function getDefaultClassId(
    classes: Class[],
    classCounts: Record<string, number>,
    initialClassId?: string | null,
): string {
    if (classes.length === 0) return "";
    const hasPopulatedClass = classes.some((c) => (classCounts[c.id] ?? 0) > 0);
    if (
        initialClassId &&
        classes.some((c) => c.id === initialClassId) &&
        (!hasPopulatedClass || (classCounts[initialClassId] ?? 0) > 0)
    ) {
        return initialClassId;
    }
    if (hasPopulatedClass) {
        return classes.find((c) => (classCounts[c.id] ?? 0) > 0)!.id;
    }
    return classes[0].id;
}

function getDefaultSectionId(
    allSections: Section[],
    classId: string,
    sectionCounts: Record<string, number> = {},
    initialSectionId?: string | null,
): string {
    if (!classId) return "";
    const classSections = allSections.filter((s) => s.class_id === classId);
    if (classSections.length === 0) return "";

    const hasPopulatedSection = classSections.some((s) => (sectionCounts[s.id] ?? 0) > 0);

    if (
        initialSectionId &&
        classSections.some((s) => s.id === initialSectionId) &&
        (!hasPopulatedSection || (sectionCounts[initialSectionId] ?? 0) > 0)
    ) {
        return initialSectionId;
    }

    if (hasPopulatedSection) {
        return classSections.find((s) => (sectionCounts[s.id] ?? 0) > 0)!.id;
    }

    return classSections[0].id;
}

export function AttendanceClient({
    classes,
    allSections,
    classCounts = {},
    sectionCounts = {},
    initialClassId,
    initialSectionId,
    loadError,
}: AttendanceClientProps) {
    const router = useRouter();
    const initialDate = getDhakaYearMonth();

    // Deterministic SSR-safe initial values (no localStorage reads during render)
    const defaultClass = getDefaultClassId(classes, classCounts, initialClassId);
    const defaultSection = getDefaultSectionId(
        allSections,
        defaultClass,
        sectionCounts,
        initialSectionId,
    );

    // Shared filter state
    const [selectedClass, setSelectedClass] = useState(defaultClass);
    const [selectedSection, setSelectedSection] = useState(defaultSection);
    const [year, setYear] = useState(initialDate.year);
    const [month, setMonth] = useState(initialDate.month);
    const [activeTab, setActiveTab] = useUrlTab(["manual", "report", "import"] as const, "manual");

    // Key to force refresh report tab when import/manual save completes
    const [reportRefreshKey, setReportRefreshKey] = useState(0);

    // Track whether saved localStorage preferences have been restored on the client
    const hasRestoredStorageRef = useRef(false);

    // Sections of the currently selected class (derived — no extra fetch)
    const sections = selectedClass
        ? allSections.filter((s) => s.class_id === selectedClass)
        : [];

    // Restore last selection after hydration on the client to avoid SSR mismatches
    useEffect(() => {
        if (hasRestoredStorageRef.current || classes.length === 0) return;
        let cancelled = false;

        queueMicrotask(() => {
            if (cancelled || hasRestoredStorageRef.current) return;
            hasRestoredStorageRef.current = true;

            try {
                const savedClassId = window.localStorage.getItem("attendance:selectedClass");
                const hasPopulatedClass = classes.some((c) => (classCounts[c.id] ?? 0) > 0);
                const preferredClass =
                    savedClassId &&
                        classes.some((c) => c.id === savedClassId) &&
                        (!hasPopulatedClass || (classCounts[savedClassId] ?? 0) > 0)
                        ? savedClassId
                        : getDefaultClassId(classes, classCounts, initialClassId);

                const classSections = allSections.filter((s) => s.class_id === preferredClass);
                const hasPopulatedSection = classSections.some(
                    (s) => (sectionCounts[s.id] ?? 0) > 0,
                );
                const savedSectionId = window.localStorage.getItem(
                    `attendance:selectedSection:${preferredClass}`,
                );
                const preferredSection =
                    savedSectionId &&
                        classSections.some((s) => s.id === savedSectionId) &&
                        (!hasPopulatedSection || (sectionCounts[savedSectionId] ?? 0) > 0)
                        ? savedSectionId
                        : getDefaultSectionId(
                            allSections,
                            preferredClass,
                            sectionCounts,
                            initialSectionId,
                        );

                setSelectedClass((prev) => (prev === preferredClass ? prev : preferredClass));
                setSelectedSection((prev) => (prev === preferredSection ? prev : preferredSection));
            } catch {
                // Storage may be unavailable in restricted browsing contexts
            }
        });

        return () => {
            cancelled = true;
        };
    }, [classes, allSections, classCounts, sectionCounts, initialClassId, initialSectionId]);

    // Persist selections after initial hydration restoration
    useEffect(() => {
        if (!hasRestoredStorageRef.current || !selectedClass) return;
        try {
            window.localStorage.setItem("attendance:selectedClass", selectedClass);
        } catch {
            // Ignore storage quota / privacy errors
        }
    }, [selectedClass]);

    useEffect(() => {
        if (!hasRestoredStorageRef.current || !selectedClass || !selectedSection) return;
        try {
            window.localStorage.setItem(
                `attendance:selectedSection:${selectedClass}`,
                selectedSection,
            );
        } catch {
            // Ignore storage quota / privacy errors
        }
    }, [selectedClass, selectedSection]);

    const filters: AttendanceFilterState = {
        selectedClass,
        selectedSection,
        year,
        month,
    };

    // Class change handler resolves the preferred populated section for the new class
    function handleClassChange(classId: string) {
        setSelectedClass(classId);
        const classSections = allSections.filter((s) => s.class_id === classId);
        let nextSection = "";
        if (classSections.length > 0) {
            const hasPopulatedSection = classSections.some(
                (s) => (sectionCounts[s.id] ?? 0) > 0,
            );
            let savedSectionId: string | null = null;
            try {
                savedSectionId = window.localStorage.getItem(
                    `attendance:selectedSection:${classId}`,
                );
            } catch {
                savedSectionId = null;
            }
            nextSection =
                savedSectionId &&
                    classSections.some((s) => s.id === savedSectionId) &&
                    (!hasPopulatedSection || (sectionCounts[savedSectionId] ?? 0) > 0)
                    ? savedSectionId
                    : getDefaultSectionId(allSections, classId, sectionCounts, initialSectionId);
        }
        setSelectedSection(nextSection);
    }

    // Clamp month when switching to the current year so future months cannot stay selected
    function handleYearChange(nextYear: number) {
        setYear(nextYear);
        const now = getDhakaYearMonth();
        if (nextYear === now.year && month > now.month) {
            setMonth(now.month);
        } else if (nextYear > now.year) {
            setYear(now.year);
            if (month > now.month) setMonth(now.month);
        }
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
                title="Daily Attendance"
            />

            {loadError && (
                <div
                    role="alert"
                    className="rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 flex items-center justify-between gap-3"
                >
                    <div className="flex items-center gap-2.5 text-sm text-destructive">
                        <AlertCircle className="h-4 w-4 shrink-0" />
                        <span>Failed to load attendance filters: {loadError}</span>
                    </div>
                    <Button variant="outline" size="sm" onClick={() => router.refresh()}>
                        Retry
                    </Button>
                </div>
            )}

            {classes.length === 0 && !loadError ? (
                <div className="rounded-xl border border-border p-10 text-center bg-card shadow-[var(--shadow-card)]">
                    <div className="text-muted-foreground mb-3 flex items-center justify-center">
                        <CalendarCheck className="w-10 h-10 text-muted-foreground" strokeWidth={1.5} />
                    </div>
                    <h2 className="font-semibold text-base text-foreground mb-1">No classes created yet</h2>
                    <p className="text-sm text-muted-foreground max-w-sm mx-auto mb-5 leading-relaxed">
                        To take attendance or generate reports, please create at least one class and section first.
                    </p>
                    <Button asChild size="default" className="gap-2">
                        <Link href="/classes">
                            <Plus size={16} /> Add First Class
                        </Link>
                    </Button>
                </div>
            ) : classes.length > 0 ? (
                <>
                    {/* Shared Filters */}
                    <div className="bg-card rounded-xl border border-border shadow-[var(--shadow-card)] p-4 sm:p-5">
                        <AttendanceFilters
                            classes={classes}
                            sections={sections}
                            classCounts={classCounts}
                            sectionCounts={sectionCounts}
                            filters={filters}
                            onClassChange={handleClassChange}
                            onSectionChange={setSelectedSection}
                            onYearChange={handleYearChange}
                            onMonthChange={setMonth}
                            loading={loading}
                        />
                    </div>

                    {/* Tabs */}
                    <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as typeof activeTab)} className="space-y-6">
                        <div className="w-full overflow-x-auto no-scrollbar">
                            <TabsList className="w-full flex flex-wrap sm:flex-nowrap h-auto justify-start gap-1">
                                <TabsTrigger value="manual" className="gap-2">
                                    <PencilSimpleLine className="h-4 w-4" strokeWidth={1.5} />
                                    Manual Entry
                                </TabsTrigger>
                                <TabsTrigger value="report" className="gap-2">
                                    <ChartBar className="h-4 w-4" strokeWidth={1.5} />
                                    Report
                                </TabsTrigger>
                                <TabsTrigger value="import" className="gap-2">
                                    <DownloadSimple className="h-4 w-4" strokeWidth={1.5} />
                                    Google Sheets Import
                                </TabsTrigger>
                            </TabsList>
                        </div>

                        <TabsContent value="report" className="space-y-4">
                            {activeTab === "report" && (
                                <AttendanceReportTab
                                    key={reportRefreshKey}
                                    filters={filters}
                                />
                            )}
                        </TabsContent>

                        <TabsContent value="import" className="space-y-4">
                            {activeTab === "import" && (
                                <AttendanceImportTab
                                    filters={filters}
                                    onImportComplete={handleDataChange}
                                />
                            )}
                        </TabsContent>

                        <TabsContent value="manual" className="space-y-4">
                            {activeTab === "manual" && (
                                <AttendanceManualTab
                                    filters={filters}
                                    onSaveComplete={handleDataChange}
                                />
                            )}
                        </TabsContent>
                    </Tabs>
                </>
            ) : null}
        </div>
    );
}
