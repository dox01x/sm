"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import type { Class, Section } from "@/lib/database.types";
import { getDhakaDateString, getDhakaYearMonth } from "@/lib/date-utils";
import { useUrlTab } from "@/lib/hooks/use-url-tab";
import { ROUTE_TERMINOLOGY } from "@/config/terminology";
import { PageHeader } from "@/components/layout/page-header";
import { VercelTabs, type Tab } from "@/components/ui/vercel-tabs";
import { Button } from "@/components/ui/button";
import {
    AlertDialog,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import {
    SURFACE_ALERT_DANGER,
    SURFACE_MASTHEAD_OUTLINE,
    SURFACE_MASTHEAD_SELECT,
} from "@/components/ui/surface";
import {
    AlertCircle,
    CalendarCheck,
    Loader2,
    Plus,
    RotateCw,
} from "lucide-react";
import type { AttendanceFilterState } from "./attendance-filters";
import { AttendanceManualTab } from "./attendance-manual-tab";

const AttendanceQrScanTab = dynamic(
    () => import("./attendance-qr-scan-tab").then((m) => m.AttendanceQrScanTab),
    {
        ssr: false,
        loading: () => (
            <div className="space-y-4">
                <Skeleton className="h-20 w-full rounded-2xl" />
                <Skeleton className="h-28 w-full rounded-2xl" />
                <Skeleton className="h-80 w-full rounded-2xl" />
            </div>
        ),
    }
);

const AttendanceReportTab = dynamic(
    () => import("./attendance-report-tab").then((m) => m.AttendanceReportTab),
    {
        ssr: false,
        loading: () => (
            <div className="space-y-4">
                <Skeleton className="h-24 w-full rounded-2xl" />
                <Skeleton className="h-72 w-full rounded-2xl" />
            </div>
        ),
    }
);

const AttendanceStaffTab = dynamic(
    () => import("./attendance-staff-tab").then((m) => m.AttendanceStaffTab),
    {
        ssr: false,
        loading: () => (
            <div className="space-y-4">
                <Skeleton className="h-20 w-full rounded-2xl" />
                <Skeleton className="h-72 w-full rounded-2xl" />
            </div>
        ),
    }
);

interface AttendanceClientProps {
    classes: Class[];
    allSections: Section[];
    classCounts?: Record<string, number>;
    sectionCounts?: Record<string, number>;
    initialClassId?: string | null;
    initialSectionId?: string | null;
    academicYear?: string;
    canManageStaffAttendance?: boolean;
    loadError?: string | null;
}

type PendingScopeSwitch =
    | { type: "class"; value: string }
    | { type: "section"; value: string }
    | { type: "tab"; value: "manual" | "scan" | "report" | "staff" }
    | { type: "yearMonth"; year: number; month: number }
    | { type: "date"; isoDate: string }
    | null;

function getDaysInMonthUtc(year: number, month: number): number {
    return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function getDefaultClassId(
    classes: Class[],
    classCounts: Record<string, number>,
    initialClassId?: string | null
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
    initialSectionId?: string | null
): string {
    if (!classId) return "";
    const classSections = allSections.filter((s) => s.class_id === classId);
    if (classSections.length === 0) return "";

    const hasPopulatedSection = classSections.some(
        (s) => (sectionCounts[s.id] ?? 0) > 0
    );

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
    academicYear,
    canManageStaffAttendance = false,
    loadError,
}: AttendanceClientProps) {
    const router = useRouter();
    const initialDate = useMemo(() => getDhakaYearMonth(), []);

    const defaultClass = getDefaultClassId(classes, classCounts, initialClassId);
    const defaultSection = getDefaultSectionId(
        allSections,
        defaultClass,
        sectionCounts,
        initialSectionId
    );

    const [selectedClass, setSelectedClass] = useState(defaultClass);
    const [selectedSection, setSelectedSection] = useState(defaultSection);
    const [year, setYear] = useState(initialDate.year);
    const [month, setMonth] = useState(initialDate.month);
    const [selectedDay, setSelectedDay] = useState(initialDate.day);
    const [activeTab, setActiveTab] = useUrlTab(
        ["manual", "scan", "report", "staff"] as const,
        "manual"
    );

    const [reportRefreshKey, setReportRefreshKey] = useState(0);
    const [hasUnsavedEdits, setHasUnsavedEdits] = useState(false);
    const [pendingSwitch, setPendingSwitch] = useState<PendingScopeSwitch>(null);
    const [savingBeforeSwitch, setSavingBeforeSwitch] = useState(false);

    const manualSaveRef = useRef<(() => Promise<boolean>) | null>(null);
    const hasRestoredStorageRef = useRef(false);

    const sections = useMemo(
        () =>
            selectedClass
                ? allSections.filter((s) => s.class_id === selectedClass)
                : [],
        [allSections, selectedClass]
    );

    // Restore saved class/section preferences after hydration without SSR mismatch
    useEffect(() => {
        if (hasRestoredStorageRef.current || classes.length === 0) return;
        let cancelled = false;

        queueMicrotask(() => {
            if (cancelled || hasRestoredStorageRef.current) return;
            hasRestoredStorageRef.current = true;

            try {
                const savedClassId = window.localStorage.getItem(
                    "attendance:selectedClass"
                );
                const hasPopulatedClass = classes.some(
                    (c) => (classCounts[c.id] ?? 0) > 0
                );
                const preferredClass =
                    savedClassId &&
                        classes.some((c) => c.id === savedClassId) &&
                        (!hasPopulatedClass || (classCounts[savedClassId] ?? 0) > 0)
                        ? savedClassId
                        : getDefaultClassId(classes, classCounts, initialClassId);

                const classSections = allSections.filter(
                    (s) => s.class_id === preferredClass
                );
                const hasPopulatedSection = classSections.some(
                    (s) => (sectionCounts[s.id] ?? 0) > 0
                );
                const savedSectionId = window.localStorage.getItem(
                    `attendance:selectedSection:${preferredClass}`
                );
                const preferredSection =
                    savedSectionId &&
                        classSections.some((s) => s.id === savedSectionId) &&
                        (!hasPopulatedSection ||
                            (sectionCounts[savedSectionId] ?? 0) > 0)
                        ? savedSectionId
                        : getDefaultSectionId(
                            allSections,
                            preferredClass,
                            sectionCounts,
                            initialSectionId
                        );

                setSelectedClass((prev) =>
                    prev === preferredClass ? prev : preferredClass
                );
                setSelectedSection((prev) =>
                    prev === preferredSection ? prev : preferredSection
                );
            } catch {
                // Storage may be unavailable in restricted browsing contexts
            }
        });

        return () => {
            cancelled = true;
        };
    }, [
        classes,
        allSections,
        classCounts,
        sectionCounts,
        initialClassId,
        initialSectionId,
    ]);

    useEffect(() => {
        if (!hasRestoredStorageRef.current || !selectedClass) return;
        try {
            window.localStorage.setItem(
                "attendance:selectedClass",
                selectedClass
            );
        } catch {
            // Ignore storage quota errors
        }
    }, [selectedClass]);

    useEffect(() => {
        if (
            !hasRestoredStorageRef.current ||
            !selectedClass ||
            !selectedSection
        ) {
            return;
        }
        try {
            window.localStorage.setItem(
                `attendance:selectedSection:${selectedClass}`,
                selectedSection
            );
        } catch {
            // Ignore storage quota errors
        }
    }, [selectedClass, selectedSection]);

    const applyClassChange = useCallback(
        (classId: string) => {
            setSelectedClass(classId);
            const classSections = allSections.filter(
                (s) => s.class_id === classId
            );
            let nextSection = "";
            if (classSections.length > 0) {
                const hasPopulatedSection = classSections.some(
                    (s) => (sectionCounts[s.id] ?? 0) > 0
                );
                let savedSectionId: string | null = null;
                try {
                    savedSectionId = window.localStorage.getItem(
                        `attendance:selectedSection:${classId}`
                    );
                } catch {
                    savedSectionId = null;
                }
                nextSection =
                    savedSectionId &&
                        classSections.some((s) => s.id === savedSectionId) &&
                        (!hasPopulatedSection ||
                            (sectionCounts[savedSectionId] ?? 0) > 0)
                        ? savedSectionId
                        : getDefaultSectionId(
                            allSections,
                            classId,
                            sectionCounts,
                            initialSectionId
                        );
            }
            setSelectedSection(nextSection);
            setHasUnsavedEdits(false);
        },
        [allSections, sectionCounts, initialSectionId]
    );

    const handleClassSelect = (classId: string) => {
        if (classId === selectedClass) return;
        if (hasUnsavedEdits) {
            setPendingSwitch({ type: "class", value: classId });
            return;
        }
        applyClassChange(classId);
    };

    const handleSectionSelect = (sectionId: string) => {
        if (sectionId === selectedSection) return;
        if (hasUnsavedEdits) {
            setPendingSwitch({ type: "section", value: sectionId });
            return;
        }
        setSelectedSection(sectionId);
        setHasUnsavedEdits(false);
    };

    const handleTabSelect = (nextTabId: string) => {
        const nextTab =
            nextTabId === "staff" && canManageStaffAttendance
                ? "staff"
                : nextTabId === "report"
                    ? "report"
                    : nextTabId === "scan"
                        ? "scan"
                        : "manual";
        if (nextTab === activeTab) return;
        if (hasUnsavedEdits && activeTab === "manual") {
            setPendingSwitch({ type: "tab", value: nextTab });
            return;
        }
        setActiveTab(nextTab);
    };

    const applyYearMonthChange = useCallback(
        (nextYear: number, nextMonth: number) => {
            const now = getDhakaYearMonth();
            const safeYear = Math.min(nextYear, now.year);
            const maxMonth = safeYear === now.year ? now.month : 12;
            const safeMonth = Math.max(1, Math.min(nextMonth, maxMonth));
            const maxDayInMonth = getDaysInMonthUtc(safeYear, safeMonth);
            const maxAllowedDay =
                safeYear === now.year && safeMonth === now.month
                    ? Math.min(now.day, maxDayInMonth)
                    : maxDayInMonth;

            setYear(safeYear);
            setMonth(safeMonth);
            setSelectedDay((prev) => Math.max(1, Math.min(prev, maxAllowedDay)));
        },
        []
    );

    const applyDateSelect = useCallback((isoDate: string) => {
        const todayIso = getDhakaDateString();
        const clampedIso = isoDate > todayIso ? todayIso : isoDate;
        const parts = clampedIso.split("-").map(Number);
        if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) {
            return;
        }
        const [nextYear, nextMonth, nextDay] = parts;
        setYear(nextYear);
        setMonth(nextMonth);
        setSelectedDay(nextDay);
    }, []);

    const executePendingSwitch = useCallback(
        (target: NonNullable<PendingScopeSwitch>) => {
            setPendingSwitch(null);
            setHasUnsavedEdits(false);
            if (target.type === "class") {
                applyClassChange(target.value);
            } else if (target.type === "section") {
                setSelectedSection(target.value);
            } else if (target.type === "tab") {
                setActiveTab(target.value);
            } else if (target.type === "yearMonth") {
                applyYearMonthChange(target.year, target.month);
            } else {
                applyDateSelect(target.isoDate);
            }
        },
        [applyClassChange, setActiveTab, applyYearMonthChange, applyDateSelect]
    );

    const handleConfirmDiscardAndSwitch = () => {
        if (!pendingSwitch) return;
        executePendingSwitch(pendingSwitch);
    };

    const handleSaveAndSwitch = async () => {
        if (!pendingSwitch || !manualSaveRef.current) return;
        const target = pendingSwitch;
        setSavingBeforeSwitch(true);
        try {
            const saved = await manualSaveRef.current();
            if (saved) {
                executePendingSwitch(target);
            }
        } finally {
            setSavingBeforeSwitch(false);
        }
    };

    // Synchronize Year/Month changes cleanly while clamping future months/days
    const handleYearMonthChange = useCallback(
        (nextYear: number, nextMonth: number) => {
            const now = getDhakaYearMonth();
            const safeYear = Math.min(nextYear, now.year);
            const maxMonth = safeYear === now.year ? now.month : 12;
            const safeMonth = Math.max(1, Math.min(nextMonth, maxMonth));

            if (
                hasUnsavedEdits &&
                activeTab === "manual" &&
                (safeYear !== year || safeMonth !== month)
            ) {
                setPendingSwitch({
                    type: "yearMonth",
                    year: safeYear,
                    month: safeMonth,
                });
                return;
            }
            applyYearMonthChange(safeYear, safeMonth);
        },
        [hasUnsavedEdits, activeTab, year, month, applyYearMonthChange]
    );

    // Synchronize full YYYY-MM-DD selection from DatePicker or prev/next day arrows
    const handleDateSelect = useCallback(
        (isoDate: string) => {
            const todayIso = getDhakaDateString();
            const clampedIso = isoDate > todayIso ? todayIso : isoDate;
            const parts = clampedIso.split("-").map(Number);
            if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) {
                return;
            }
            const [nextYear, nextMonth] = parts;
            if (
                hasUnsavedEdits &&
                activeTab === "manual" &&
                (nextYear !== year || nextMonth !== month)
            ) {
                setPendingSwitch({ type: "date", isoDate: clampedIso });
                return;
            }
            applyDateSelect(clampedIso);
        },
        [hasUnsavedEdits, activeTab, year, month, applyDateSelect]
    );

    const handleDataChange = useCallback(() => {
        setReportRefreshKey((k) => k + 1);
    }, []);

    const filters: AttendanceFilterState = {
        selectedClass,
        selectedSection,
        year,
        month,
    };

    const selectedClassObj = useMemo(
        () => classes.find((c) => c.id === selectedClass) ?? null,
        [classes, selectedClass]
    );
    const selectedSectionObj = useMemo(
        () => sections.find((s) => s.id === selectedSection) ?? null,
        [sections, selectedSection]
    );

    const enrolledInScope = selectedSection
        ? sectionCounts[selectedSection] ?? 0
        : selectedClass
            ? classCounts[selectedClass] ?? 0
            : 0;

    const tabs: Tab[] = useMemo(() => {
        const base: Tab[] = [
            { id: "manual", label: "Take attendance" },
            { id: "scan", label: "Scan QR" },
            { id: "report", label: "Monthly report" },
        ];
        if (canManageStaffAttendance) {
            base.push({ id: "staff", label: "Teachers & Staff" });
        }
        return base;
    }, [canManageStaffAttendance]);

    return (
        <div className="space-y-6">
            <PageHeader
                icon={CalendarCheck}
                title={ROUTE_TERMINOLOGY["/attendance"].title}
                meta={
                    classes.length > 0 ? (
                        <>
                            {selectedClassObj && (
                                <span className="font-medium text-foreground">
                                    {selectedClassObj.name}
                                    {selectedSectionObj
                                        ? ` · ${selectedSectionObj.name}`
                                        : ""}
                                </span>
                            )}
                            {selectedClassObj && (
                                <span aria-hidden="true" className="text-border-strong">
                                    ·
                                </span>
                            )}
                            <span>
                                {enrolledInScope}{" "}
                                {enrolledInScope === 1 ? "student" : "students"}
                            </span>
                            {academicYear && (
                                <>
                                    <span
                                        aria-hidden="true"
                                        className="text-border-strong"
                                    >
                                        ·
                                    </span>
                                    <span>Session {academicYear}</span>
                                </>
                            )}
                        </>
                    ) : (
                        "Record daily roll call and review monthly attendance registers"
                    )
                }
                actions={
                    classes.length > 0 ? (
                        <>
                            <Select
                                value={selectedClass}
                                onValueChange={handleClassSelect}
                            >
                                <SelectTrigger
                                    id="attendance-masthead-class"
                                    aria-label="Class"
                                    className={`${SURFACE_MASTHEAD_SELECT} w-40 sm:w-44`}
                                >
                                    <SelectValue placeholder="Select class" />
                                </SelectTrigger>
                                <SelectContent>
                                    {classes.map((c) => (
                                        <SelectItem key={c.id} value={c.id}>
                                            {c.name}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>

                            <Select
                                value={selectedSection}
                                onValueChange={handleSectionSelect}
                                disabled={!selectedClass || sections.length === 0}
                            >
                                <SelectTrigger
                                    id="attendance-masthead-section"
                                    aria-label="Section"
                                    className={`${SURFACE_MASTHEAD_SELECT} w-36 sm:w-40`}
                                >
                                    <SelectValue
                                        placeholder={
                                            sections.length === 0
                                                ? "No sections"
                                                : "Select section"
                                        }
                                    />
                                </SelectTrigger>
                                <SelectContent>
                                    {sections.map((s) => (
                                        <SelectItem key={s.id} value={s.id}>
                                            {s.name}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>

                            {canManageStaffAttendance && (
                                <Button
                                    asChild
                                    variant="outline"
                                    size="sm"
                                    className={SURFACE_MASTHEAD_OUTLINE}
                                >
                                    <Link href="/settings?tab=integrations">
                                        Sheet sync
                                    </Link>
                                </Button>
                            )}
                        </>
                    ) : undefined
                }
            />

            {loadError && (
                <div
                    role="alert"
                    className={`${SURFACE_ALERT_DANGER} px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3`}
                >
                    <div className="flex items-start sm:items-center gap-2.5 text-sm">
                        <AlertCircle className="size-4.5 shrink-0 mt-0.5 sm:mt-0" />
                        <span>Failed to load attendance filters: {loadError}</span>
                    </div>
                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => router.refresh()}
                        className={`${SURFACE_MASTHEAD_OUTLINE} shrink-0`}
                    >
                        <RotateCw className="size-3.5" />
                        Retry
                    </Button>
                </div>
            )}

            {classes.length === 0 && !loadError ? (
                <EmptyState
                    icon={CalendarCheck}
                    title="No classes set up yet"
                    description="Create at least one class and section before taking daily roll call or generating attendance registers."
                    action={{
                        label: "Create first class",
                        href: "/classes",
                        icon: Plus,
                        variant: "default",
                    }}
                />
            ) : classes.length > 0 ? (
                <div className="space-y-5">
                    <VercelTabs
                        tabs={tabs}
                        activeTab={activeTab}
                        onTabChange={handleTabSelect}
                        panelIdPrefix="attendance-panel"
                    />

                    {activeTab === "manual" ? (
                        <div
                            id="attendance-panel-manual"
                            role="tabpanel"
                            aria-labelledby="tab-manual"
                        >
                            <AttendanceManualTab
                                filters={filters}
                                selectedDay={selectedDay}
                                onYearMonthChange={handleYearMonthChange}
                                onDateSelect={handleDateSelect}
                                onDirtyChange={setHasUnsavedEdits}
                                onSaveComplete={handleDataChange}
                                onOpenQrScanner={() => handleTabSelect("scan")}
                                saveHandlerRef={manualSaveRef}
                            />
                        </div>
                    ) : activeTab === "scan" ? (
                        <div
                            id="attendance-panel-scan"
                            role="tabpanel"
                            aria-labelledby="tab-scan"
                        >
                            <AttendanceQrScanTab
                                filters={filters}
                                selectedDay={selectedDay}
                                classNameLabel={selectedClassObj?.name}
                                sectionNameLabel={selectedSectionObj?.name}
                                onDateSelect={handleDateSelect}
                                onDataChange={handleDataChange}
                            />
                        </div>
                    ) : activeTab === "staff" && canManageStaffAttendance ? (
                        <div
                            id="attendance-panel-staff"
                            role="tabpanel"
                            aria-labelledby="tab-staff"
                        >
                            <AttendanceStaffTab />
                        </div>
                    ) : (
                        <div
                            id="attendance-panel-report"
                            role="tabpanel"
                            aria-labelledby="tab-report"
                        >
                            <AttendanceReportTab
                                key={reportRefreshKey}
                                filters={filters}
                                onYearMonthChange={handleYearMonthChange}
                            />
                        </div>
                    )}
                </div>
            ) : null}

            <AlertDialog
                open={pendingSwitch !== null}
                onOpenChange={(open) => {
                    if (!open && !savingBeforeSwitch) setPendingSwitch(null);
                }}
            >
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Unsaved attendance changes</AlertDialogTitle>
                        <AlertDialogDescription>
                            {activeTab === "manual"
                                ? "You have unsaved roll-call changes on this screen. Save them before switching, or discard them to continue."
                                : "You have unsaved roll-call changes on this screen. Switching now will discard those edits."}
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter className="sm:flex-wrap">
                        <AlertDialogCancel disabled={savingBeforeSwitch}>
                            Keep editing
                        </AlertDialogCancel>
                        <Button
                            type="button"
                            variant="destructive"
                            disabled={savingBeforeSwitch}
                            onClick={handleConfirmDiscardAndSwitch}
                        >
                            Discard and switch
                        </Button>
                        {activeTab === "manual" && (
                            <Button
                                type="button"
                                disabled={savingBeforeSwitch}
                                onClick={() => void handleSaveAndSwitch()}
                            >
                                {savingBeforeSwitch ? (
                                    <>
                                        <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                                        Saving...
                                    </>
                                ) : (
                                    "Save & switch"
                                )}
                            </Button>
                        )}
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </div>
    );
}
