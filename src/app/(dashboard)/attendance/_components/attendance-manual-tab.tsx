"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import type { PostgrestError } from "@supabase/supabase-js";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createClient } from "@/lib/supabase/client";
import { fetchAllPages } from "@/lib/supabase/fetch-all";
import { compareStudentRoll } from "@/lib/class-normalization";
import { calculateAttendanceRate } from "@/lib/attendance/attendance-calculator";
import { getDhakaDateString, getDhakaYearMonth } from "@/lib/date-utils";
import { queryKeys } from "@/lib/queries/query-keys";
import {
    STUDENT_COLUMNS,
    STUDENT_WITH_STATUS_COLUMNS,
} from "@/lib/supabase/select-columns";
import { isStudentActive } from "@/lib/students/status";
import type { Student } from "@/lib/database.types";
import {
    ATTENDANCE_MONTHS,
    type AttendanceFilterState,
} from "./attendance-filters";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { KpiStrip } from "@/components/ui/kpi-strip";
import { SaveChangesBar } from "@/components/ui/save-changes-bar";
import { SegmentedControl } from "@/components/ui/segmented-control";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
    SURFACE_ALERT_DANGER,
    SURFACE_CARD,
    SURFACE_MASTHEAD_OUTLINE,
} from "@/components/ui/surface";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import {
    AlertCircle,
    CalendarDays,
    Check,
    CheckCheck,
    ChevronDown,
    ChevronLeft,
    ChevronRight,
    Clock,
    Eraser,
    ListChecks,
    Loader2,
    QrCode,
    RotateCcw,
    Save,
    Search,
    UserX,
    Users,
    X,
} from "lucide-react";

type CellStatus = "P" | "L" | "A" | null;
type EntryMode = "daily" | "monthly";
type StatusFilter = "all" | "P" | "L" | "A" | "unmarked";
type AttendanceGrid = Map<string, Map<number, CellStatus>>;

interface AttRecordRow {
    id?: string;
    student_id: string;
    att_date: string;
    status: string;
}

interface RosterQueryData {
    students: Student[];
    records: AttRecordRow[];
}

interface EditState {
    scopeKey: string;
    overrides: Map<string, Map<number, CellStatus>>;
}

type Props = {
    filters: AttendanceFilterState;
    selectedDay: number;
    onYearMonthChange: (year: number, month: number) => void;
    onDateSelect: (isoDate: string) => void;
    onDirtyChange?: (dirty: boolean) => void;
    onSaveComplete?: () => void;
    onOpenQrScanner?: () => void;
};

const WEEKDAY_SHORT = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"] as const;
const WEEKDAY_LONG = [
    "Sunday",
    "Monday",
    "Tuesday",
    "Wednesday",
    "Thursday",
    "Friday",
    "Saturday",
] as const;

function getDaysInMonth(year: number, month: number): number {
    return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function getDayOfWeekUtc(year: number, month: number, day: number): number {
    return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

function pad2(n: number): string {
    return n.toString().padStart(2, "0");
}

function stepIsoDate(isoDate: string, deltaDays: number): string {
    const [y, m, d] = isoDate.split("-").map(Number);
    const utc = new Date(Date.UTC(y, m - 1, d + deltaDays));
    return `${utc.getUTCFullYear()}-${pad2(utc.getUTCMonth() + 1)}-${pad2(
        utc.getUTCDate()
    )}`;
}

function buildAttendanceGrid(
    students: Student[],
    records: AttRecordRow[]
): AttendanceGrid {
    const newGrid: AttendanceGrid = new Map();
    for (const stu of students) {
        newGrid.set(stu.id, new Map());
    }
    for (const rec of records) {
        const day = parseInt(rec.att_date.split("-")[2] ?? "", 10);
        if (!Number.isFinite(day)) continue;
        const studentMap = newGrid.get(rec.student_id);
        const normStatus = (rec.status || "").toUpperCase().trim();
        if (
            studentMap &&
            (normStatus === "P" || normStatus === "L" || normStatus === "A")
        ) {
            studentMap.set(day, normStatus);
        }
    }
    return newGrid;
}

export function AttendanceManualTab({
    filters,
    selectedDay,
    onYearMonthChange,
    onDateSelect,
    onDirtyChange,
    onSaveComplete,
    onOpenQrScanner,
}: Props) {
    const supabase = useMemo(() => createClient(), []);
    const queryClient = useQueryClient();
    const { selectedClass, selectedSection, year, month } = filters;
    const daysInMonth = getDaysInMonth(year, month);
    const scopeKey = `${selectedClass}:${selectedSection}:${year}:${month}`;
    const todayDhaka = getDhakaDateString();
    const { year: currentYear, month: currentMonth } = getDhakaYearMonth();

    const effectiveActionDay = Math.max(1, Math.min(selectedDay, daysInMonth));
    const selectedIsoDate = `${year}-${pad2(month)}-${pad2(effectiveActionDay)}`;

    const isFutureDay = useCallback(
        (day: number) => `${year}-${pad2(month)}-${pad2(day)}` > todayDhaka,
        [year, month, todayDhaka]
    );

    const [saving, setSaving] = useState(false);
    const [searchQuery, setSearchQuery] = useState("");
    const [entryMode, setEntryMode] = useState<EntryMode>("daily");
    const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");

    const [activeStudentId, setActiveStudentId] = useState<string | null>(null);
    const rowRefs = useRef<Record<string, HTMLLIElement | null>>({});

    const [editState, setEditState] = useState<EditState>({
        scopeKey: "",
        overrides: new Map(),
    });

    const handleModeChange = useCallback((mode: EntryMode) => {
        setEntryMode(mode);
        setStatusFilter("all");
    }, []);

    // Reset quick filter and stale overrides when switching class/section/month
    useEffect(() => {
        setStatusFilter("all");
        setEditState({ scopeKey, overrides: new Map() });
    }, [scopeKey]);

    const rosterQueryKey = useMemo(
        () =>
            queryKeys.attendanceRoster(
                selectedClass,
                selectedSection,
                year,
                month
            ),
        [selectedClass, selectedSection, year, month]
    );

    const rosterQuery = useQuery<RosterQueryData>({
        queryKey: rosterQueryKey,
        enabled: Boolean(selectedClass && selectedSection),
        queryFn: async () => {
            const startDate = `${year}-${pad2(month)}-01`;
            const endDate = `${year}-${pad2(month)}-${pad2(daysInMonth)}`;

            const fetchStudents = (cols: string) =>
                fetchAllPages<Student>((from, to) =>
                    supabase
                        .from("students")
                        .select(cols)
                        .eq("class_id", selectedClass)
                        .eq("section_id", selectedSection)
                        .order("id", { ascending: true })
                        .range(from, to) as unknown as PromiseLike<{
                        data: Student[] | null;
                        error: PostgrestError | null;
                    }>
                );

            const [initialStudentsRes, attRes] = await Promise.all([
                fetchStudents(STUDENT_WITH_STATUS_COLUMNS),
                fetchAllPages<AttRecordRow>((from, to) =>
                    supabase
                        .from("attendance_records")
                        .select("id,student_id,att_date,status")
                        .eq("class_id", selectedClass)
                        .eq("section_id", selectedSection)
                        .gte("att_date", startDate)
                        .lte("att_date", endDate)
                        .order("att_date", { ascending: true })
                        .order("id", { ascending: true })
                        .range(from, to) as unknown as PromiseLike<{
                        data: AttRecordRow[] | null;
                        error: PostgrestError | null;
                    }>
                ),
            ]);

            let studentsRes = initialStudentsRes;
            if (
                studentsRes.error &&
                (studentsRes.error.code === "42703" ||
                    studentsRes.error.code === "PGRST204" ||
                    /column .* does not exist|schema cache/i.test(
                        studentsRes.error.message
                    ))
            ) {
                studentsRes = await fetchStudents(STUDENT_COLUMNS);
            }

            if (studentsRes.error) {
                throw new Error(
                    studentsRes.error.message || "Failed to load student roster"
                );
            }
            if (attRes.error) {
                throw new Error(
                    attRes.error.message || "Failed to load attendance records"
                );
            }

            const recordedStudentIds = new Set(
                (attRes.data ?? []).map((r) => r.student_id)
            );
            const eligibleStudents = (studentsRes.data ?? []).filter(
                (stu) =>
                    isStudentActive(stu.status) ||
                    recordedStudentIds.has(stu.id)
            );
            const sortedStudents = eligibleStudents.sort((a, b) =>
                compareStudentRoll(a.roll, b.roll)
            );

            return {
                students: sortedStudents,
                records: attRes.data ?? [],
            };
        },
    });

    const students = useMemo(
        () => rosterQuery.data?.students ?? [],
        [rosterQuery.data]
    );

    const originalGrid = useMemo(
        () => buildAttendanceGrid(students, rosterQuery.data?.records ?? []),
        [students, rosterQuery.data]
    );

    const activeOverrides = useMemo(
        () =>
            editState.scopeKey === scopeKey
                ? editState.overrides
                : new Map<string, Map<number, CellStatus>>(),
        [editState, scopeKey]
    );

    const grid = useMemo<AttendanceGrid>(() => {
        if (activeOverrides.size === 0) return originalGrid;
        const merged: AttendanceGrid = new Map();
        for (const [sid, origDays] of originalGrid) {
            const overrideDays = activeOverrides.get(sid);
            if (!overrideDays || overrideDays.size === 0) {
                merged.set(sid, origDays);
                continue;
            }
            const nextDays = new Map(origDays);
            for (const [day, val] of overrideDays) {
                if (val === null) {
                    nextDays.delete(day);
                } else {
                    nextDays.set(day, val);
                }
            }
            merged.set(sid, nextDays);
        }
        return merged;
    }, [originalGrid, activeOverrides]);

    const changedCount = useMemo(() => {
        let count = 0;
        for (const dayMap of activeOverrides.values()) {
            count += dayMap.size;
        }
        return count;
    }, [activeOverrides]);

    const hasChanges = changedCount > 0;

    useEffect(() => {
        onDirtyChange?.(hasChanges);
    }, [hasChanges, onDirtyChange]);

    const applyEdits = useCallback(
        (
            updates: Array<{
                studentId: string;
                day: number;
                status: CellStatus;
            }>
        ) => {
            setEditState((prev) => {
                const nextOverrides =
                    prev.scopeKey === scopeKey
                        ? new Map(prev.overrides)
                        : new Map<string, Map<number, CellStatus>>();

                for (const { studentId, day, status } of updates) {
                    const origStatus =
                        originalGrid.get(studentId)?.get(day) ?? null;
                    const studentOverrides = new Map(
                        nextOverrides.get(studentId) ?? new Map()
                    );

                    if (status === origStatus) {
                        studentOverrides.delete(day);
                    } else {
                        studentOverrides.set(day, status);
                    }

                    if (studentOverrides.size === 0) {
                        nextOverrides.delete(studentId);
                    } else {
                        nextOverrides.set(studentId, studentOverrides);
                    }
                }

                return {
                    scopeKey,
                    overrides: nextOverrides,
                };
            });
        },
        [scopeKey, originalGrid]
    );

    const toggleCell = useCallback(
        (studentId: string, day: number) => {
            const current = grid.get(studentId)?.get(day) ?? null;
            if (isFutureDay(day)) {
                if (current !== null) {
                    applyEdits([{ studentId, day, status: null }]);
                }
                return;
            }
            let newStatus: CellStatus;
            if (current === null) newStatus = "P";
            else if (current === "P") newStatus = "L";
            else if (current === "L") newStatus = "A";
            else newStatus = null;

            applyEdits([{ studentId, day, status: newStatus }]);
        },
        [grid, applyEdits, isFutureDay]
    );

    const setCellStatus = useCallback(
        (studentId: string, day: number, status: CellStatus) => {
            if (status !== null && isFutureDay(day)) return;
            applyEdits([{ studentId, day, status }]);
        },
        [applyEdits, isFutureDay]
    );

    const markAllForDay = useCallback(
        (day: number, status: "P" | "L" | "A") => {
            if (isFutureDay(day)) {
                toast.info("Attendance cannot be marked for future dates.");
                return;
            }
            const activeRows = students.filter((s) => isStudentActive(s.status));
            applyEdits(activeRows.map((s) => ({ studentId: s.id, day, status })));
        },
        [students, applyEdits, isFutureDay]
    );

    const markUnmarkedForDay = useCallback(
        (day: number, status: "P" | "A") => {
            if (isFutureDay(day)) {
                toast.info("Attendance cannot be marked for future dates.");
                return;
            }
            const updates = students
                .filter(
                    (s) => isStudentActive(s.status) && !grid.get(s.id)?.get(day)
                )
                .map((s) => ({
                    studentId: s.id,
                    day,
                    status,
                }));
            if (updates.length === 0) {
                toast.info(
                    "All students on this date already have attendance marked."
                );
                return;
            }
            applyEdits(updates);
            toast.success(
                `Marked ${updates.length} remaining ${
                    updates.length === 1 ? "student" : "students"
                } ${status === "P" ? "present" : "absent"}.`
            );
        },
        [students, grid, applyEdits, isFutureDay]
    );

    const clearAllForDay = useCallback(
        (day: number) => {
            applyEdits(
                students.map((s) => ({ studentId: s.id, day, status: null }))
            );
        },
        [students, applyEdits]
    );

    const handleReset = useCallback(() => {
        setEditState({ scopeKey, overrides: new Map() });
        void rosterQuery.refetch();
    }, [scopeKey, rosterQuery]);

    const saveChanges = useCallback(async () => {
        if (!selectedClass || !selectedSection) return;
        setSaving(true);
        try {
            const records: {
                student_id: string;
                class_id: string;
                section_id: string;
                att_date: string;
                status: "P" | "L" | "A";
            }[] = [];
            const deleted: { student_id: string; att_date: string }[] = [];

            for (const [studentId, dayOverrides] of activeOverrides) {
                const origDays = originalGrid.get(studentId);
                for (const [day, nextStatus] of dayOverrides) {
                    const origStatus = origDays?.get(day) ?? null;
                    if (nextStatus === origStatus) continue;
                    const attDate = `${year}-${pad2(month)}-${pad2(day)}`;
                    if (
                        nextStatus === "P" ||
                        nextStatus === "L" ||
                        nextStatus === "A"
                    ) {
                        records.push({
                            student_id: studentId,
                            class_id: selectedClass,
                            section_id: selectedSection,
                            att_date: attDate,
                            status: nextStatus,
                        });
                    } else if (origStatus !== null) {
                        deleted.push({
                            student_id: studentId,
                            att_date: attDate,
                        });
                    }
                }
            }

            if (records.length === 0 && deleted.length === 0) {
                toast.info("No attendance changes to save");
                setEditState({ scopeKey, overrides: new Map() });
                return;
            }

            const res = await fetch("/api/attendance/batch", {
                method: "POST",
                credentials: "include",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ records, deleted, sendAbsenceSms: false }),
            });
            const json = (await res.json().catch(() => ({}))) as {
                success?: boolean;
                error?: string;
            };
            if (!res.ok || !json.success) {
                toast.error(json.error || "Failed to save attendance");
                return;
            }

            const nextRecords: AttRecordRow[] = [];
            for (const [studentId, dayMap] of grid) {
                for (const [day, status] of dayMap) {
                    if (status === "P" || status === "L" || status === "A") {
                        nextRecords.push({
                            student_id: studentId,
                            att_date: `${year}-${pad2(month)}-${pad2(day)}`,
                            status,
                        });
                    }
                }
            }
            queryClient.setQueryData<RosterQueryData>(rosterQueryKey, {
                students,
                records: nextRecords,
            });
            setEditState({ scopeKey, overrides: new Map() });

            await queryClient.invalidateQueries({ queryKey: rosterQueryKey });
            toast.success("Attendance saved");
            onSaveComplete?.();
        } catch (err: unknown) {
            console.error("[AttendanceManualTab] Save failed:", err);
            toast.error(
                err instanceof Error ? err.message : "Failed to save attendance"
            );
        } finally {
            setSaving(false);
        }
    }, [
        selectedClass,
        selectedSection,
        activeOverrides,
        originalGrid,
        year,
        month,
        scopeKey,
        grid,
        queryClient,
        rosterQueryKey,
        students,
        onSaveComplete,
    ]);

    // Per-student monthly counts (for subtle context in Daily Roll Call & Rate column in Monthly Grid)
    const studentMonthlyStats = useMemo(() => {
        const statsMap = new Map<
            string,
            { present: number; late: number; absent: number; rate: number }
        >();
        for (const s of students) {
            const dayMap = grid.get(s.id);
            let present = 0;
            let late = 0;
            let absent = 0;
            if (dayMap) {
                for (const st of dayMap.values()) {
                    if (st === "P") present++;
                    else if (st === "L") late++;
                    else if (st === "A") absent++;
                }
            }
            statsMap.set(s.id, {
                present,
                late,
                absent,
                rate: calculateAttendanceRate(
                    present,
                    present + late + absent,
                    0
                ),
            });
        }
        return statsMap;
    }, [students, grid]);

    // Daily stats for effectiveActionDay (unmarked only counts active students so bulk actions stay consistent)
    const dailyStats = useMemo(() => {
        let present = 0;
        let late = 0;
        let absent = 0;
        let unmarked = 0;
        let activeOrMarkedTotal = 0;
        for (const s of students) {
            const st = grid.get(s.id)?.get(effectiveActionDay) ?? null;
            const active = isStudentActive(s.status);
            if (active || st !== null) {
                activeOrMarkedTotal++;
            }
            if (st === "P") present++;
            else if (st === "L") late++;
            else if (st === "A") absent++;
            else if (active) unmarked++;
        }
        const marked = present + late + absent;
        const markedPct =
            activeOrMarkedTotal > 0
                ? Math.round((marked / activeOrMarkedTotal) * 100)
                : 0;
        const presentPct = marked > 0 ? Math.round((present / marked) * 100) : 0;
        return {
            present,
            late,
            absent,
            unmarked,
            marked,
            total: activeOrMarkedTotal,
            markedPct,
            presentPct,
        };
    }, [students, grid, effectiveActionDay]);

    // Monthly stats across the current month grid
    const monthlyStats = useMemo(() => {
        const recordedDaysSet = new Set<number>();
        let totalPresent = 0;
        let totalMarked = 0;
        for (const s of students) {
            const dayMap = grid.get(s.id);
            if (!dayMap) continue;
            for (const [day, st] of dayMap) {
                if (st === "P" || st === "L" || st === "A") {
                    recordedDaysSet.add(day);
                    totalMarked++;
                    if (st === "P") totalPresent++;
                }
            }
        }
        const avgRate =
            totalMarked > 0 ? Math.round((totalPresent / totalMarked) * 100) : 0;
        return {
            recordedDays: recordedDaysSet.size,
            avgRate,
            hasData: totalMarked > 0,
        };
    }, [students, grid]);

    // Filter students by search query and active status pill
    const filtered = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        return students.filter((s) => {
            if (
                q &&
                !s.name.toLowerCase().includes(q) &&
                !s.roll.toLowerCase().includes(q)
            ) {
                return false;
            }
            if (entryMode === "daily" && statusFilter !== "all") {
                const st = grid.get(s.id)?.get(effectiveActionDay) ?? null;
                if (statusFilter === "unmarked") {
                    return isStudentActive(s.status) && st === null;
                }
                return st === statusFilter;
            }
            return true;
        });
    }, [
        students,
        searchQuery,
        entryMode,
        statusFilter,
        grid,
        effectiveActionDay,
    ]);

    const activeIndex = useMemo(() => {
        if (filtered.length === 0) return -1;
        if (activeStudentId) {
            const found = filtered.findIndex((s) => s.id === activeStudentId);
            if (found >= 0) return found;
        }
        return 0;
    }, [filtered, activeStudentId]);

    // Keyboard shortcuts in Daily Roll Call mode
    useEffect(() => {
        if (
            entryMode !== "daily" ||
            filtered.length === 0 ||
            rosterQuery.isLoading ||
            rosterQuery.isError
        ) {
            return;
        }

        const handleKeyDown = (e: KeyboardEvent) => {
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
                e.preventDefault();
                if (!saving && hasChanges) {
                    void saveChanges();
                }
                return;
            }

            if (e.ctrlKey || e.metaKey || e.altKey) return;

            const target = e.target as HTMLElement | null;
            if (
                target &&
                (target.tagName === "INPUT" ||
                    target.tagName === "TEXTAREA" ||
                    target.tagName === "SELECT" ||
                    target.isContentEditable ||
                    Boolean(
                        target.closest(
                            '[role="combobox"], [role="listbox"], [role="menu"], [role="dialog"], [role="alertdialog"], [data-slot="popover-content"]'
                        )
                    ))
            ) {
                return;
            }

            if (e.key === "ArrowDown") {
                e.preventDefault();
                const currentIdx = activeIndex >= 0 ? activeIndex : 0;
                const nextIdx = Math.min(filtered.length - 1, currentIdx + 1);
                const nextStudent = filtered[nextIdx];
                if (nextStudent) {
                    setActiveStudentId(nextStudent.id);
                    const el = rowRefs.current[nextStudent.id];
                    el?.focus({ preventScroll: false });
                    el?.scrollIntoView({ block: "nearest" });
                }
                return;
            }

            if (e.key === "ArrowUp") {
                e.preventDefault();
                const currentIdx = activeIndex >= 0 ? activeIndex : 0;
                const prevIdx = Math.max(0, currentIdx - 1);
                const prevStudent = filtered[prevIdx];
                if (prevStudent) {
                    setActiveStudentId(prevStudent.id);
                    const el = rowRefs.current[prevStudent.id];
                    el?.focus({ preventScroll: false });
                    el?.scrollIntoView({ block: "nearest" });
                }
                return;
            }

            const activeStudent = filtered[activeIndex >= 0 ? activeIndex : 0];
            if (!activeStudent) return;

            const advanceToNextRow = () => {
                const currentIdx = activeIndex >= 0 ? activeIndex : 0;
                const nextStudent = filtered[currentIdx + 1];
                if (nextStudent) {
                    setActiveStudentId(nextStudent.id);
                    const el = rowRefs.current[nextStudent.id];
                    el?.focus({ preventScroll: false });
                    el?.scrollIntoView({ block: "nearest" });
                }
            };

            if (e.key === "p" || e.key === "P") {
                e.preventDefault();
                if (isFutureDay(effectiveActionDay)) return;
                setActiveStudentId(activeStudent.id);
                setCellStatus(activeStudent.id, effectiveActionDay, "P");
                advanceToNextRow();
                return;
            }

            if (e.key === "l" || e.key === "L") {
                e.preventDefault();
                if (isFutureDay(effectiveActionDay)) return;
                setActiveStudentId(activeStudent.id);
                setCellStatus(activeStudent.id, effectiveActionDay, "L");
                advanceToNextRow();
                return;
            }

            if (e.key === "a" || e.key === "A") {
                e.preventDefault();
                if (isFutureDay(effectiveActionDay)) return;
                setActiveStudentId(activeStudent.id);
                setCellStatus(activeStudent.id, effectiveActionDay, "A");
                advanceToNextRow();
                return;
            }

            if (e.key === "Backspace" || e.key === "Delete") {
                e.preventDefault();
                setActiveStudentId(activeStudent.id);
                setCellStatus(activeStudent.id, effectiveActionDay, null);
            }
        };

        window.addEventListener("keydown", handleKeyDown);
        return () => window.removeEventListener("keydown", handleKeyDown);
    }, [
        entryMode,
        filtered,
        activeIndex,
        effectiveActionDay,
        setCellStatus,
        rosterQuery.isLoading,
        rosterQuery.isError,
        saving,
        hasChanges,
        saveChanges,
        isFutureDay,
    ]);

    if (!selectedClass || !selectedSection) {
        return (
            <EmptyState
                icon={ListChecks}
                title="Select a class and section"
                description="Choose a class and section from the header above to begin taking attendance."
            />
        );
    }

    if (rosterQuery.isLoading) {
        return (
            <div className="space-y-5">
                <Skeleton className="h-[74px] w-full rounded-2xl" />
                <Skeleton className="h-[136px] w-full rounded-2xl" />
                <div className={`${SURFACE_CARD} p-5 space-y-3`}>
                    <Skeleton className="h-10 w-full rounded-lg" />
                    <Skeleton className="h-14 w-full rounded-lg" />
                    <Skeleton className="h-14 w-full rounded-lg" />
                    <Skeleton className="h-14 w-full rounded-lg" />
                    <Skeleton className="h-14 w-full rounded-lg" />
                </div>
            </div>
        );
    }

    if (rosterQuery.isError) {
        const errMessage =
            rosterQuery.error instanceof Error
                ? rosterQuery.error.message
                : "Failed to load attendance data";
        return (
            <div
                role="alert"
                className={`${SURFACE_ALERT_DANGER} p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4`}
            >
                <div className="flex items-start gap-3">
                    <AlertCircle className="size-5 shrink-0 mt-0.5" />
                    <div>
                        <p className="text-sm font-semibold">
                            Unable to load attendance roster
                        </p>
                        <p className="text-[13px] opacity-85 mt-0.5">
                            {errMessage}
                        </p>
                    </div>
                </div>
                <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => void rosterQuery.refetch()}
                    className={`${SURFACE_MASTHEAD_OUTLINE} shrink-0`}
                >
                    <RotateCcw className="size-3.5" />
                    Retry
                </Button>
            </div>
        );
    }

    if (students.length === 0) {
        return (
            <EmptyState
                icon={Users}
                title="No students enrolled in this section"
                description="Add or assign students to this class and section before recording attendance."
                action={{
                    label: "Go to students",
                    href: "/students",
                    variant: "outline",
                }}
            />
        );
    }

    const activeDayOfWeek = getDayOfWeekUtc(year, month, effectiveActionDay);
    const isActiveDayFriday = activeDayOfWeek === 5;
    const isActiveDayFuture = isFutureDay(effectiveActionDay);
    const activeWeekdayLong = WEEKDAY_LONG[activeDayOfWeek] || "";
    const isViewingToday = selectedIsoDate === todayDhaka;
    const isViewingCurrentMonth =
        year === currentYear && month === currentMonth;

    const baseYears = [currentYear - 2, currentYear - 1, currentYear];
    const yearOptions = baseYears.includes(year)
        ? baseYears
        : [...baseYears, year].sort((a, b) => a - b);

    const kpiItems =
        entryMode === "daily"
            ? [
                  {
                      id: "enrolled",
                      label: "Enrolled",
                      value: dailyStats.total,
                      progressPct: dailyStats.markedPct,
                      primaryFact: `${dailyStats.marked} of ${dailyStats.total} marked`,
                      secondaryFact:
                          dailyStats.unmarked > 0
                              ? `${dailyStats.unmarked} unmarked`
                              : "All students marked",
                      active: statusFilter === "all",
                      onClick: () => setStatusFilter("all"),
                  },
                  {
                      id: "present",
                      label: "Present",
                      value: dailyStats.present,
                      badge:
                          dailyStats.marked > 0
                              ? {
                                    text: `${dailyStats.presentPct}%`,
                                    tone: "success" as const,
                                }
                              : undefined,
                      primaryFact: "Marked present",
                      secondaryFact: "Click to filter",
                      active: statusFilter === "P",
                      onClick: () =>
                          setStatusFilter((prev) => (prev === "P" ? "all" : "P")),
                  },
                  {
                      id: "late",
                      label: "Late",
                      value: dailyStats.late,
                      badge: {
                          text: dailyStats.late > 0 ? "Tardy" : "None",
                          tone:
                              dailyStats.late > 0
                                  ? ("warning" as const)
                                  : ("neutral" as const),
                      },
                      primaryFact: "Marked late",
                      secondaryFact: "Click to filter",
                      active: statusFilter === "L",
                      onClick: () =>
                          setStatusFilter((prev) => (prev === "L" ? "all" : "L")),
                  },
                  {
                      id: "absent",
                      label: "Absent",
                      value: dailyStats.absent,
                      badge: {
                          text: dailyStats.absent > 0 ? "Follow up" : "None",
                          tone:
                              dailyStats.absent > 0
                                  ? ("danger" as const)
                                  : ("neutral" as const),
                      },
                      primaryFact: "Marked absent",
                      secondaryFact: "Click to filter",
                      active: statusFilter === "A",
                      onClick: () =>
                          setStatusFilter((prev) => (prev === "A" ? "all" : "A")),
                  },
              ]
            : [
                  {
                      id: "enrolled",
                      label: "Enrolled",
                      value: students.length,
                      primaryFact: "Students in section",
                  },
                  {
                      id: "recorded-days",
                      label: "Recorded days",
                      value: monthlyStats.recordedDays,
                      primaryFact: `Out of ${daysInMonth} calendar days`,
                  },
                  {
                      id: "monthly-average",
                      label: "Monthly average",
                      value: monthlyStats.hasData
                          ? `${monthlyStats.avgRate}%`
                          : "—",
                      progressPct: monthlyStats.hasData
                          ? monthlyStats.avgRate
                          : 0,
                      primaryFact: monthlyStats.hasData
                          ? "Class attendance rate"
                          : "No marks recorded yet",
                  },
                  {
                      id: "unsaved-edits",
                      label: "Unsaved edits",
                      value: changedCount,
                      badge: {
                          text: hasChanges ? "Unsaved" : "Saved",
                          tone: hasChanges
                              ? ("warning" as const)
                              : ("success" as const),
                      },
                      primaryFact: hasChanges
                          ? "Click Save attendance to commit"
                          : "All changes synced",
                  },
              ];

    const quickMarkLabel =
        dailyStats.unmarked > 0 && dailyStats.unmarked < dailyStats.total
            ? "Mark remaining present"
            : "Mark all present";

    return (
        <div className={cn("space-y-5", hasChanges && "pb-24 sm:pb-20")}>
            {/* Unified Date / Month & Mode Controls Bar */}
            <section
                aria-label="Attendance date and entry mode"
                className={`${SURFACE_CARD} p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4`}
            >
                {entryMode === "daily" ? (
                    <div className="flex flex-wrap items-center gap-2.5">
                        <div className="flex items-center gap-1.5">
                            <Button
                                type="button"
                                variant="outline"
                                size="icon"
                                aria-label="Previous day"
                                onClick={() =>
                                    onDateSelect(
                                        stepIsoDate(selectedIsoDate, -1)
                                    )
                                }
                                className="size-11 sm:size-10 rounded-lg border-border-strong bg-card shrink-0"
                            >
                                <ChevronLeft className="size-4" />
                            </Button>

                            <DatePicker
                                id="attendance-date-picker"
                                value={selectedIsoDate}
                                max={todayDhaka}
                                clearable={false}
                                onChange={(iso) => {
                                    if (iso) onDateSelect(iso);
                                }}
                                aria-label="Attendance date"
                                className="h-11 sm:h-10 w-[165px] sm:w-[175px] border-border-strong font-medium"
                            />

                            <Button
                                type="button"
                                variant="outline"
                                size="icon"
                                aria-label="Next day"
                                disabled={selectedIsoDate >= todayDhaka}
                                onClick={() =>
                                    onDateSelect(
                                        stepIsoDate(selectedIsoDate, 1)
                                    )
                                }
                                className="size-11 sm:size-10 rounded-lg border-border-strong bg-card shrink-0"
                            >
                                <ChevronRight className="size-4" />
                            </Button>
                        </div>

                        {!isViewingToday && (
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => onDateSelect(todayDhaka)}
                                className="h-11 sm:h-10 px-3 rounded-lg border-border-strong bg-card text-[13px] font-medium"
                            >
                                Today
                            </Button>
                        )}

                        <Badge
                            variant="outline"
                            className={
                                isActiveDayFuture
                                    ? "bg-[var(--badge-warning-bg)] text-[var(--badge-warning-text)] border-[var(--badge-warning-border)]"
                                    : isActiveDayFriday
                                      ? "bg-[var(--badge-danger-bg)] text-[var(--badge-danger-text)] border-[var(--badge-danger-border)]"
                                      : "bg-[var(--neutral-bg)] text-[var(--neutral-text)] border-[var(--neutral-border)]"
                            }
                        >
                            {isActiveDayFuture
                                ? `${activeWeekdayLong} · Future locked`
                                : isActiveDayFriday
                                  ? `${activeWeekdayLong} · Weekly off`
                                  : activeWeekdayLong}
                        </Badge>
                    </div>
                ) : (
                    <div className="flex flex-wrap items-center gap-2.5">
                        <Select
                            value={String(month)}
                            onValueChange={(v) =>
                                onYearMonthChange(year, Number(v))
                            }
                        >
                            <SelectTrigger
                                id="attendance-grid-month"
                                aria-label="Month"
                                className="h-11 sm:h-10 w-[145px] rounded-lg border-border-strong bg-card text-[13.5px] font-medium"
                            >
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                {ATTENDANCE_MONTHS.map((m) => {
                                    const isFutureMonth =
                                        year > currentYear ||
                                        (year === currentYear &&
                                            m.v > currentMonth);
                                    return (
                                        <SelectItem
                                            key={m.v}
                                            value={String(m.v)}
                                            disabled={isFutureMonth}
                                        >
                                            {m.l}
                                        </SelectItem>
                                    );
                                })}
                            </SelectContent>
                        </Select>

                        <Select
                            value={String(year)}
                            onValueChange={(v) =>
                                onYearMonthChange(Number(v), month)
                            }
                        >
                            <SelectTrigger
                                id="attendance-grid-year"
                                aria-label="Year"
                                className="h-11 sm:h-10 w-[108px] rounded-lg border-border-strong bg-card text-[13.5px] font-medium tabular-nums"
                            >
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                {yearOptions.map((y) => (
                                    <SelectItem key={y} value={String(y)}>
                                        {y}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>

                        {!isViewingCurrentMonth && (
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() =>
                                    onYearMonthChange(currentYear, currentMonth)
                                }
                                className="h-11 sm:h-10 px-3 rounded-lg border-border-strong bg-card text-[13px] font-medium"
                            >
                                This month
                            </Button>
                        )}
                    </div>
                )}

                <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2.5">
                    <SegmentedControl<EntryMode>
                        ariaLabel="Attendance entry mode"
                        size="sm"
                        value={entryMode}
                        onValueChange={handleModeChange}
                        options={[
                            {
                                value: "daily",
                                label: "Daily roll call",
                                icon: <ListChecks className="size-3.5" />,
                            },
                            {
                                value: "monthly",
                                label: "Monthly grid",
                                icon: <CalendarDays className="size-3.5" />,
                            },
                        ]}
                    />

                    <Button
                        type="button"
                        onClick={() => void saveChanges()}
                        disabled={saving || !hasChanges}
                        className="h-11 sm:h-10 px-4 rounded-lg font-semibold gap-2"
                    >
                        {saving ? (
                            <>
                                <Loader2 className="size-4 animate-spin" />
                                <span>Saving...</span>
                            </>
                        ) : (
                            <>
                                <Save className="size-4" />
                                <span>Save attendance</span>
                                {hasChanges && (
                                    <span className="ml-0.5 rounded-md bg-primary-foreground/20 px-1.5 py-0.5 text-[13px] font-semibold leading-none tabular-nums">
                                        {changedCount}
                                    </span>
                                )}
                            </>
                        )}
                    </Button>
                </div>
            </section>

            {/* Interactive 4-Column Hairline KPI Strip */}
            <KpiStrip
                columns={4}
                ariaLabel={
                    entryMode === "daily"
                        ? "Daily roll call summary"
                        : "Monthly attendance summary"
                }
                items={kpiItems}
            />

            {/* Main Roster Card */}
            <section
                aria-label="Attendance roster"
                className={`${SURFACE_CARD} overflow-hidden w-full max-w-full min-w-0`}
            >
                {/* Roster Toolbar */}
                <div className="px-4 sm:px-5 py-3.5 border-b border-border flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[220px]">
                        <div className="relative flex-1 min-w-[200px] max-w-xs">
                            <Search className="size-4 absolute left-3 top-1/2 -translate-y-1/2 text-text-muted pointer-events-none" />
                            <Input
                                id="attendance-manual-search"
                                name="attendance_student_search"
                                type="search"
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                placeholder="Search by name or roll..."
                                aria-label="Search student"
                                className="h-11 sm:h-10 pl-9 pr-9 rounded-lg border-border-strong bg-card text-sm text-foreground"
                            />
                            {searchQuery && (
                                <button
                                    type="button"
                                    aria-label="Clear search"
                                    onClick={() => setSearchQuery("")}
                                    className="absolute right-2.5 top-1/2 -translate-y-1/2 size-6 rounded-md inline-flex items-center justify-center text-text-muted hover:text-foreground hover:bg-surface-hover cursor-pointer"
                                >
                                    <X className="size-3.5" />
                                </button>
                            )}
                        </div>

                        {entryMode === "daily" && (
                            <Select
                                value={statusFilter}
                                onValueChange={(v) =>
                                    setStatusFilter(v as StatusFilter)
                                }
                            >
                                <SelectTrigger
                                    id="attendance-status-filter"
                                    aria-label="Filter students by attendance status"
                                    className="w-full sm:w-[178px] h-11 sm:h-10 rounded-lg border-border-strong bg-card text-[13.5px] font-medium tabular-nums shrink-0"
                                >
                                    <SelectValue placeholder="All students" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="all">
                                        All students ({students.length})
                                    </SelectItem>
                                    <SelectItem value="P">
                                        Present ({dailyStats.present})
                                    </SelectItem>
                                    <SelectItem value="L">
                                        Late ({dailyStats.late})
                                    </SelectItem>
                                    <SelectItem value="A">
                                        Absent ({dailyStats.absent})
                                    </SelectItem>
                                    <SelectItem value="unmarked">
                                        Unmarked ({dailyStats.unmarked})
                                    </SelectItem>
                                </SelectContent>
                            </Select>
                        )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        {entryMode === "daily" && onOpenQrScanner && (
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={onOpenQrScanner}
                                className="h-10 sm:h-9 px-3 rounded-lg border-border-strong bg-card text-[13px] font-medium gap-1.5"
                            >
                                <QrCode className="size-4 text-primary" />
                                <span>Scan QR</span>
                            </Button>
                        )}

                        {entryMode === "daily" && (
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={isActiveDayFuture}
                                onClick={() =>
                                    dailyStats.unmarked > 0 &&
                                    dailyStats.unmarked < dailyStats.total
                                        ? markUnmarkedForDay(
                                              effectiveActionDay,
                                              "P"
                                          )
                                        : markAllForDay(effectiveActionDay, "P")
                                }
                                className="h-10 sm:h-9 px-3.5 rounded-lg border-border-strong bg-card text-[13px] font-medium gap-1.5"
                            >
                                <CheckCheck className="size-4 text-primary" />
                                <span>{quickMarkLabel}</span>
                            </Button>
                        )}

                        <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    className="h-10 sm:h-9 px-3 rounded-lg border-border-strong bg-card text-[13px] font-medium gap-1.5"
                                >
                                    <span>More actions</span>
                                    <ChevronDown className="size-3.5 text-text-muted" />
                                </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="w-56">
                                {entryMode === "daily" && (
                                    <>
                                        <DropdownMenuItem
                                            disabled={isActiveDayFuture}
                                            onSelect={() =>
                                                markUnmarkedForDay(
                                                    effectiveActionDay,
                                                    "A"
                                                )
                                            }
                                        >
                                            <UserX className="size-4 text-[var(--danger-text)]" />
                                            <span>Mark remaining absent</span>
                                        </DropdownMenuItem>
                                        <DropdownMenuItem
                                            disabled={isActiveDayFuture}
                                            onSelect={() =>
                                                markAllForDay(
                                                    effectiveActionDay,
                                                    "P"
                                                )
                                            }
                                        >
                                            <Check className="size-4 text-[var(--success-text)]" />
                                            <span>Mark all present</span>
                                        </DropdownMenuItem>
                                        <DropdownMenuItem
                                            disabled={isActiveDayFuture}
                                            onSelect={() =>
                                                markAllForDay(
                                                    effectiveActionDay,
                                                    "A"
                                                )
                                            }
                                        >
                                            <X className="size-4 text-[var(--danger-text)]" />
                                            <span>Mark all absent</span>
                                        </DropdownMenuItem>
                                        <DropdownMenuItem
                                            onSelect={() =>
                                                clearAllForDay(
                                                    effectiveActionDay
                                                )
                                            }
                                        >
                                            <Eraser className="size-4" />
                                            <span>Clear day (holiday)</span>
                                        </DropdownMenuItem>
                                        <DropdownMenuSeparator />
                                    </>
                                )}
                                <DropdownMenuItem
                                    disabled={
                                        saving ||
                                        !hasChanges ||
                                        rosterQuery.isFetching
                                    }
                                    variant="destructive"
                                    onSelect={handleReset}
                                >
                                    <RotateCcw className="size-4" />
                                    <span>Reset unsaved changes</span>
                                </DropdownMenuItem>
                            </DropdownMenuContent>
                        </DropdownMenu>
                    </div>
                </div>

                {/* Absence Alert Link & Tip Sub-bar */}
                <div className="px-4 sm:px-5 py-2.5 border-b border-border bg-surface-sunken/55 flex flex-wrap items-center justify-between gap-2.5">
                    <Link
                        href={`/administration/messages?tab=alerts&section=absences${
                            selectedClass ? `&class_id=${encodeURIComponent(selectedClass)}` : ""
                        }`}
                        className="text-[13px] font-medium text-primary hover:underline underline-offset-4"
                    >
                        Send absence alerts from Messages
                    </Link>

                    <p className="hidden lg:block text-[12.5px] text-text-muted tabular-nums">
                        {entryMode === "daily"
                            ? "Shortcuts: ↑↓ Move · P Present · L Late · A Absent · Backspace Clear · ⌘S Save"
                            : "Click any day column header to mark all present (Ctrl+Click for absent)"}
                    </p>
                </div>

                {/* Roster Content */}
                {filtered.length === 0 ? (
                    <div className="p-8 text-center space-y-3">
                        <p className="text-sm font-medium text-text-secondary">
                            No students match your current filter.
                        </p>
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => {
                                setSearchQuery("");
                                setStatusFilter("all");
                            }}
                            className={SURFACE_MASTHEAD_OUTLINE}
                        >
                            Clear filters
                        </Button>
                    </div>
                ) : entryMode === "daily" ? (
                    <>
                        <ul
                            role="list"
                            aria-label="Daily roll call student list"
                            className="divide-y divide-border"
                        >
                            {filtered.map((student, idx) => {
                                const status =
                                    grid
                                        .get(student.id)
                                        ?.get(effectiveActionDay) ?? null;
                                const origStatus =
                                    originalGrid
                                        .get(student.id)
                                        ?.get(effectiveActionDay) ?? null;
                                const isChanged = status !== origStatus;
                                const isActive = idx === activeIndex;
                                const stuStats = studentMonthlyStats.get(
                                    student.id
                                ) ?? { present: 0, late: 0, absent: 0, rate: 0 };
                                const initialChar = (
                                    student.name.trim().charAt(0) || "S"
                                ).toUpperCase();

                                return (
                                    <li
                                        key={student.id}
                                        ref={(el) => {
                                            rowRefs.current[student.id] = el;
                                        }}
                                        tabIndex={isActive ? 0 : -1}
                                        onFocus={() =>
                                            setActiveStudentId(student.id)
                                        }
                                        onPointerDown={() =>
                                            setActiveStudentId(student.id)
                                        }
                                        className={cn(
                                            "flex items-center justify-between gap-3 px-4 sm:px-5 py-3 outline-none transition-colors",
                                            isActive
                                                ? "bg-[var(--primary-pale)]/65 dark:bg-[var(--accent)]/45 ring-1 ring-inset ring-primary/35"
                                                : isChanged
                                                  ? "bg-surface-sunken/70"
                                                  : "hover:bg-[var(--primary-pale)]/35 dark:hover:bg-[var(--accent)]/25"
                                        )}
                                    >
                                        <div className="flex items-center gap-3 min-w-0 flex-1">
                                            <span className="inline-flex h-9 min-w-[44px] px-2 items-center justify-center rounded-lg bg-surface-sunken border border-border text-[13px] font-semibold text-text-secondary tabular-nums shrink-0">
                                                {student.roll}
                                            </span>
                                            <span
                                                aria-hidden="true"
                                                className="hidden sm:flex size-9 rounded-lg bg-[var(--accent)] text-[var(--accent-foreground)] border border-primary/20 items-center justify-center font-semibold text-[13.5px] shrink-0"
                                            >
                                                {initialChar}
                                            </span>
                                            <div className="min-w-0 flex-1">
                                                <div className="flex items-center gap-2">
                                                    <p className="text-[14.5px] font-semibold text-foreground truncate">
                                                        {student.name}
                                                    </p>
                                                    {isChanged && (
                                                        <span className="inline-flex items-center rounded-md border border-[var(--badge-warning-border)] bg-[var(--badge-warning-bg)] px-1.5 py-0.5 text-[13px] font-semibold leading-none text-[var(--badge-warning-text)] shrink-0">
                                                            Modified
                                                        </span>
                                                    )}
                                                </div>
                                                <p className="text-[12.5px] text-text-muted tabular-nums truncate">
                                                    {stuStats.present}P
                                                    {stuStats.late > 0
                                                        ? ` · ${stuStats.late}L`
                                                        : ""}{" "}
                                                    · {stuStats.absent}A this
                                                    month
                                                </p>
                                            </div>
                                        </div>

                                        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                                            <button
                                                type="button"
                                                aria-label={`Mark ${student.name} Present`}
                                                aria-pressed={status === "P"}
                                                disabled={
                                                    isActiveDayFuture &&
                                                    status !== "P"
                                                }
                                                onClick={() => {
                                                    setActiveStudentId(
                                                        student.id
                                                    );
                                                    setCellStatus(
                                                        student.id,
                                                        effectiveActionDay,
                                                        status === "P"
                                                            ? null
                                                            : "P"
                                                    );
                                                }}
                                                className={cn(
                                                    "size-11 sm:size-auto sm:min-h-[40px] sm:min-w-[96px] sm:px-3 rounded-lg border font-semibold text-[13.5px] inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer select-none disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                                                    status === "P"
                                                        ? "bg-[var(--badge-success-bg)] text-[var(--badge-success-text)] border-[var(--badge-success-border)]"
                                                        : "bg-card text-foreground border-border-strong hover:border-primary hover:bg-[var(--primary-pale)] dark:hover:bg-[var(--accent)]"
                                                )}
                                            >
                                                <Check className="hidden sm:block size-4 shrink-0" />
                                                <span className="hidden sm:inline">
                                                    Present
                                                </span>
                                                <span className="sm:hidden">
                                                    P
                                                </span>
                                            </button>

                                            <button
                                                type="button"
                                                aria-label={`Mark ${student.name} Late`}
                                                aria-pressed={status === "L"}
                                                disabled={
                                                    isActiveDayFuture &&
                                                    status !== "L"
                                                }
                                                onClick={() => {
                                                    setActiveStudentId(
                                                        student.id
                                                    );
                                                    setCellStatus(
                                                        student.id,
                                                        effectiveActionDay,
                                                        status === "L"
                                                            ? null
                                                            : "L"
                                                    );
                                                }}
                                                className={cn(
                                                    "size-11 sm:size-auto sm:min-h-[40px] sm:min-w-[82px] sm:px-3 rounded-lg border font-semibold text-[13.5px] inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer select-none disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                                                    status === "L"
                                                        ? "bg-[var(--badge-warning-bg)] text-[var(--badge-warning-text)] border-[var(--badge-warning-border)]"
                                                        : "bg-card text-foreground border-border-strong hover:border-[var(--warning)] hover:bg-[var(--badge-warning-bg)]/60"
                                                )}
                                            >
                                                <Clock className="hidden sm:block size-4 shrink-0" />
                                                <span className="hidden sm:inline">
                                                    Late
                                                </span>
                                                <span className="sm:hidden">
                                                    L
                                                </span>
                                            </button>

                                            <button
                                                type="button"
                                                aria-label={`Mark ${student.name} Absent`}
                                                aria-pressed={status === "A"}
                                                disabled={
                                                    isActiveDayFuture &&
                                                    status !== "A"
                                                }
                                                onClick={() => {
                                                    setActiveStudentId(
                                                        student.id
                                                    );
                                                    setCellStatus(
                                                        student.id,
                                                        effectiveActionDay,
                                                        status === "A"
                                                            ? null
                                                            : "A"
                                                    );
                                                }}
                                                className={cn(
                                                    "size-11 sm:size-auto sm:min-h-[40px] sm:min-w-[94px] sm:px-3 rounded-lg border font-semibold text-[13.5px] inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer select-none disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                                                    status === "A"
                                                        ? "bg-[var(--badge-error-bg)] text-[var(--badge-error-text)] border-[var(--badge-error-border)]"
                                                        : "bg-card text-foreground border-border-strong hover:border-destructive hover:bg-[var(--danger-bg)]/60"
                                                )}
                                            >
                                                <X className="hidden sm:block size-4 shrink-0" />
                                                <span className="hidden sm:inline">
                                                    Absent
                                                </span>
                                                <span className="sm:hidden">
                                                    A
                                                </span>
                                            </button>
                                        </div>
                                    </li>
                                );
                            })}
                        </ul>

                        <div className="border-t border-border bg-surface-sunken/70 px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-2 text-[13px] font-medium text-text-secondary tabular-nums">
                            <span>
                                Showing {filtered.length} of {students.length}{" "}
                                {students.length === 1 ? "student" : "students"}
                            </span>
                            <span>
                                Present: {dailyStats.present} · Late:{" "}
                                {dailyStats.late} · Absent: {dailyStats.absent}{" "}
                                · Unmarked: {dailyStats.unmarked}
                            </span>
                        </div>
                    </>
                ) : (
                    /* Monthly Grid Matrix */
                    <>
                        <div className="overflow-x-auto w-full max-w-full thin-scrollbar">
                            <table className="min-w-max w-full text-[13px] border-collapse">
                                <thead>
                                    <tr className="bg-surface-sunken/85 border-b border-border">
                                        <th className="sticky left-0 z-20 bg-surface-sunken text-left py-2.5 px-3 font-semibold text-text-muted text-[13px] w-16 min-w-[64px] border-r border-border">
                                            Roll
                                        </th>
                                        <th className="sticky left-16 z-20 bg-surface-sunken text-left py-2.5 px-3 font-semibold text-text-muted text-[13px] min-w-[170px] max-w-[210px] border-r border-border shadow-[2px_0_4px_-2px_rgba(0,0,0,0.08)]">
                                            Student
                                        </th>
                                        {Array.from(
                                            { length: daysInMonth },
                                            (_, i) => i + 1
                                        ).map((d) => {
                                            const dayOfWeek = getDayOfWeekUtc(
                                                year,
                                                month,
                                                d
                                            );
                                            const isFriday = dayOfWeek === 5;
                                            const isFuture = isFutureDay(d);
                                            const dayName =
                                                WEEKDAY_SHORT[dayOfWeek] || "";
                                            return (
                                                <th
                                                    key={d}
                                                    className="p-0.5 text-center w-[34px] min-w-[34px]"
                                                >
                                                    <button
                                                        type="button"
                                                        disabled={isFuture}
                                                        onClick={(e) => {
                                                            if (isFuture)
                                                                return;
                                                            markAllForDay(
                                                                d,
                                                                e.ctrlKey ||
                                                                    e.metaKey
                                                                    ? "A"
                                                                    : "P"
                                                            );
                                                        }}
                                                        aria-label={
                                                            isFuture
                                                                ? `Day ${d} (${dayName}): future date locked`
                                                                : `Mark all students present on day ${d} (${dayName})`
                                                        }
                                                        title={
                                                            isFuture
                                                                ? `Day ${d} (${dayName}) — Future date locked`
                                                                : `Day ${d} (${dayName}${
                                                                      isFriday
                                                                          ? " · Friday Off"
                                                                          : ""
                                                                  }) — Click to mark all present, Ctrl+Click for all absent`
                                                        }
                                                        className={cn(
                                                            "w-full py-1.5 rounded-md text-center font-semibold transition-colors tabular-nums cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring",
                                                            isFriday &&
                                                                !isFuture
                                                                ? "bg-[var(--danger-bg)]/70 text-[var(--danger-text)] hover:bg-[var(--danger-bg)]"
                                                                : "text-text-secondary hover:bg-[var(--primary-pale)] dark:hover:bg-[var(--accent)] hover:text-foreground"
                                                        )}
                                                    >
                                                        <span className="block leading-tight">
                                                            {d}
                                                        </span>
                                                        <span
                                                            className={cn(
                                                                "block text-[13px] font-medium leading-tight",
                                                                isFriday &&
                                                                    !isFuture
                                                                    ? "text-[var(--danger-text)]"
                                                                    : "text-text-muted"
                                                            )}
                                                        >
                                                            {dayName}
                                                        </span>
                                                    </button>
                                                </th>
                                            );
                                        })}
                                        <th className="sticky right-0 z-20 bg-surface-sunken text-center py-2.5 px-3 font-semibold text-text-muted text-[13px] min-w-[64px] border-l border-border">
                                            Rate
                                        </th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {filtered.map((student) => {
                                        const dayMap =
                                            grid.get(student.id) || new Map();
                                        const stuStats =
                                            studentMonthlyStats.get(
                                                student.id
                                            ) ?? {
                                                present: 0,
                                                late: 0,
                                                absent: 0,
                                                rate: 0,
                                            };
                                        const hasStuMarks =
                                            stuStats.present +
                                                stuStats.late +
                                                stuStats.absent >
                                            0;

                                        return (
                                            <tr
                                                key={student.id}
                                                className="group border-b border-border last:border-b-0 bg-card hover:bg-[var(--primary-pale)] dark:hover:bg-secondary transition-colors"
                                            >
                                                <td className="sticky left-0 z-10 bg-card group-hover:bg-[var(--primary-pale)] dark:group-hover:bg-secondary py-2 px-3 font-semibold text-text-secondary tabular-nums border-r border-border text-[13px] w-16 min-w-[64px]">
                                                    {student.roll}
                                                </td>
                                                <td
                                                    title={student.name}
                                                    className="sticky left-16 z-10 bg-card group-hover:bg-[var(--primary-pale)] dark:group-hover:bg-secondary py-2 px-3 font-semibold text-foreground truncate min-w-[170px] max-w-[210px] border-r border-border shadow-[2px_0_4px_-2px_rgba(0,0,0,0.08)] text-[13.5px]"
                                                >
                                                    {student.name}
                                                </td>
                                                {Array.from(
                                                    { length: daysInMonth },
                                                    (_, i) => i + 1
                                                ).map((d) => {
                                                    const dayOfWeek =
                                                        getDayOfWeekUtc(
                                                            year,
                                                            month,
                                                            d
                                                        );
                                                    const isFriday =
                                                        dayOfWeek === 5;
                                                    const isFuture =
                                                        isFutureDay(d);
                                                    const status =
                                                        dayMap.get(d) ?? null;
                                                    const origStatus =
                                                        originalGrid
                                                            .get(student.id)
                                                            ?.get(d) ?? null;
                                                    const isChanged =
                                                        status !== origStatus;
                                                    return (
                                                        <td
                                                            key={d}
                                                            className={cn(
                                                                "text-center py-1.5 px-0.5 select-none transition-colors",
                                                                isChanged
                                                                    ? "bg-[var(--primary-tint)]"
                                                                    : isFriday &&
                                                                        !status
                                                                      ? "bg-surface-sunken/70"
                                                                      : ""
                                                            )}
                                                        >
                                                            <button
                                                                type="button"
                                                                disabled={
                                                                    isFuture &&
                                                                    !status
                                                                }
                                                                onClick={() =>
                                                                    toggleCell(
                                                                        student.id,
                                                                        d
                                                                    )
                                                                }
                                                                aria-label={
                                                                    isFuture &&
                                                                    !status
                                                                        ? `${student.name} day ${d}: Future date locked`
                                                                        : `Toggle attendance for ${student.name} on day ${d}: ${
                                                                              status ===
                                                                              "P"
                                                                                  ? "Present"
                                                                                  : status ===
                                                                                      "L"
                                                                                    ? "Late"
                                                                                    : status ===
                                                                                        "A"
                                                                                      ? "Absent"
                                                                                      : "Unmarked"
                                                                          }`
                                                                }
                                                                className={cn(
                                                                    "inline-flex size-7 items-center justify-center rounded-md text-[12.5px] font-semibold transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring",
                                                                    status ===
                                                                        "P"
                                                                        ? "bg-[var(--badge-success-bg)] text-[var(--badge-success-text)] border border-[var(--badge-success-border)]"
                                                                        : status ===
                                                                            "L"
                                                                          ? "bg-[var(--badge-warning-bg)] text-[var(--badge-warning-text)] border border-[var(--badge-warning-border)]"
                                                                          : status ===
                                                                              "A"
                                                                            ? "bg-[var(--badge-error-bg)] text-[var(--badge-error-text)] border border-[var(--badge-error-border)]"
                                                                            : "text-text-muted hover:bg-surface-hover"
                                                                )}
                                                            >
                                                                {status === "P"
                                                                    ? "P"
                                                                    : status ===
                                                                        "L"
                                                                      ? "L"
                                                                      : status ===
                                                                          "A"
                                                                        ? "A"
                                                                        : "·"}
                                                            </button>
                                                        </td>
                                                    );
                                                })}
                                                <td
                                                    className={cn(
                                                        "sticky right-0 z-10 bg-card group-hover:bg-[var(--primary-pale)] dark:group-hover:bg-secondary text-center py-2 px-3 font-semibold tabular-nums border-l border-border text-[13px]",
                                                        !hasStuMarks
                                                            ? "text-text-muted"
                                                            : stuStats.rate >=
                                                                90
                                                              ? "text-[var(--success-text)]"
                                                              : stuStats.rate >=
                                                                  75
                                                                ? "text-foreground"
                                                                : "text-[var(--danger-text)]"
                                                    )}
                                                >
                                                    {hasStuMarks
                                                        ? `${stuStats.rate}%`
                                                        : "—"}
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                        <div className="border-t border-border bg-surface-sunken/70 px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-2 text-[13px] font-medium text-text-secondary tabular-nums">
                            <span>
                                {filtered.length}{" "}
                                {filtered.length === 1 ? "student" : "students"}
                            </span>
                            <div className="flex flex-wrap items-center gap-4">
                                <span className="inline-flex items-center gap-1.5">
                                    <span className="size-2 rounded-full bg-[var(--success)]" />
                                    Present
                                </span>
                                <span className="inline-flex items-center gap-1.5">
                                    <span className="size-2 rounded-full bg-[var(--warning)]" />
                                    Late
                                </span>
                                <span className="inline-flex items-center gap-1.5">
                                    <span className="size-2 rounded-full bg-[var(--danger)]" />
                                    Absent
                                </span>
                                <span className="inline-flex items-center gap-1.5">
                                    <span className="h-1 w-2.5 rounded bg-border-strong" />
                                    Unmarked
                                </span>
                            </div>
                        </div>
                    </>
                )}
            </section>

            <SaveChangesBar
                show={hasChanges}
                saving={saving}
                count={changedCount}
                label="Unsaved attendance changes"
                onSave={() => void saveChanges()}
                onReset={handleReset}
                saveLabel="Save attendance"
            />
        </div>
    );
}
