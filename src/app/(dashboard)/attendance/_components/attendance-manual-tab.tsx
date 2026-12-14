"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { PostgrestError } from "@supabase/supabase-js";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createClient } from "@/lib/supabase/client";
import { fetchAllPages } from "@/lib/supabase/fetch-all";
import { compareStudentRoll } from "@/lib/class-normalization";
import { getDhakaDateString, getDhakaYearMonth } from "@/lib/date-utils";
import { queryKeys } from "@/lib/queries/query-keys";
import { STUDENT_COLUMNS } from "@/lib/supabase/select-columns";
import type { Student } from "@/lib/database.types";
import type { AttendanceFilterState } from "./attendance-filters";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { SaveChangesBar } from "@/components/ui/save-changes-bar";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import {
    Search,
    Save,
    Loader2,
    Pencil,
    RotateCcw,
    AlertCircle,
    Check,
    X,
    ChevronLeft,
    ChevronRight,
    ListChecks,
    CalendarDays,
} from "lucide-react";

type CellStatus = "P" | "A" | null;
type EntryMode = "daily" | "monthly";
type AttendanceGrid = Map<string, Map<number, CellStatus>>; // student_id -> day -> status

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
    onSaveComplete?: () => void;
};

function getDaysInMonth(year: number, month: number): number {
    return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function getDayOfWeekUtc(year: number, month: number, day: number): number {
    return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

function pad2(n: number): string {
    return n.toString().padStart(2, "0");
}

function buildAttendanceGrid(students: Student[], records: AttRecordRow[]): AttendanceGrid {
    const newGrid: AttendanceGrid = new Map();
    for (const stu of students) {
        newGrid.set(stu.id, new Map());
    }
    for (const rec of records) {
        const day = parseInt(rec.att_date.split("-")[2] ?? "", 10);
        if (!Number.isFinite(day)) continue;
        const studentMap = newGrid.get(rec.student_id);
        if (studentMap && (rec.status === "P" || rec.status === "A")) {
            studentMap.set(day, rec.status);
        }
    }
    return newGrid;
}

export function AttendanceManualTab({ filters, onSaveComplete }: Props) {
    const supabase = useMemo(() => createClient(), []);
    const queryClient = useQueryClient();
    const { selectedClass, selectedSection, year, month } = filters;
    const daysInMonth = getDaysInMonth(year, month);
    const scopeKey = `${selectedClass}:${selectedSection}:${year}:${month}`;
    const todayDhaka = getDhakaDateString();

    const isFutureDay = useCallback(
        (day: number) => `${year}-${pad2(month)}-${pad2(day)}` > todayDhaka,
        [year, month, todayDhaka]
    );

    const [saving, setSaving] = useState(false);
    const [sendAbsenceSms, setSendAbsenceSms] = useState(false);
    const [searchQuery, setSearchQuery] = useState("");
    const [selectedActionDay, setSelectedActionDay] = useState<number>(() =>
        Math.min(getDhakaYearMonth().day, daysInMonth)
    );
    const effectiveActionDay = Math.max(1, Math.min(selectedActionDay, daysInMonth));

    // Entry mode: deterministic SSR default, safely switches to "daily" on <768px after mount
    const [entryMode, setEntryMode] = useState<EntryMode>("monthly");
    const hasAutoDetectedModeRef = useRef(false);
    const userToggledModeRef = useRef(false);

    useEffect(() => {
        if (hasAutoDetectedModeRef.current || userToggledModeRef.current) return;
        hasAutoDetectedModeRef.current = true;
        if (typeof window !== "undefined" && window.innerWidth < 768) {
            setEntryMode("daily");
        }
    }, []);

    const handleModeChange = useCallback((mode: EntryMode) => {
        userToggledModeRef.current = true;
        setEntryMode(mode);
    }, []);

    // Active row tracking for Daily Roll Call keyboard shortcuts
    const [activeStudentId, setActiveStudentId] = useState<string | null>(null);
    const rowRefs = useRef<Record<string, HTMLDivElement | null>>({});

    // Scoped edits map (preserves dirty state cleanly across modes & background refetches)
    const [editState, setEditState] = useState<EditState>({
        scopeKey: "",
        overrides: new Map(),
    });

    const rosterQueryKey = useMemo(
        () => queryKeys.attendanceRoster(selectedClass, selectedSection, year, month),
        [selectedClass, selectedSection, year, month]
    );

    const rosterQuery = useQuery<RosterQueryData>({
        queryKey: rosterQueryKey,
        enabled: Boolean(selectedClass && selectedSection),
        queryFn: async () => {
            const startDate = `${year}-${pad2(month)}-01`;
            const endDate = `${year}-${pad2(month)}-${pad2(daysInMonth)}`;

            const [studentsRes, attRes] = await Promise.all([
                fetchAllPages<Student>((from, to) =>
                    supabase
                        .from("students")
                        .select(STUDENT_COLUMNS)
                        .eq("class_id", selectedClass)
                        .eq("section_id", selectedSection)
                        .order("id", { ascending: true })
                        .range(from, to) as unknown as PromiseLike<{
                        data: Student[] | null;
                        error: PostgrestError | null;
                    }>
                ),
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

            if (studentsRes.error) {
                console.error("[AttendanceManualTab] Failed loading students:", studentsRes.error);
                throw new Error(studentsRes.error.message || "Failed to load student roster");
            }
            if (attRes.error) {
                console.error("[AttendanceManualTab] Failed loading attendance:", attRes.error);
                throw new Error(attRes.error.message || "Failed to load attendance records");
            }

            const sortedStudents = [...(studentsRes.data ?? [])].sort((a, b) =>
                compareStudentRoll(a.roll, b.roll)
            );

            return {
                students: sortedStudents,
                records: attRes.data ?? [],
            };
        },
    });

    useEffect(() => {
        if (rosterQuery.isError && rosterQuery.error) {
            console.error("[AttendanceManualTab] Query error:", rosterQuery.error);
        }
    }, [rosterQuery.isError, rosterQuery.error]);

    const students = useMemo(
        () => rosterQuery.data?.students ?? [],
        [rosterQuery.data]
    );

    const originalGrid = useMemo(
        () => buildAttendanceGrid(students, rosterQuery.data?.records ?? []),
        [students, rosterQuery.data]
    );

    const activeOverrides = useMemo(
        () => (editState.scopeKey === scopeKey ? editState.overrides : new Map<string, Map<number, CellStatus>>()),
        [editState, scopeKey]
    );

    // Effective grid combines original DB grid + active user edits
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

    const hasChanges = activeOverrides.size > 0;

    // Apply edits cleanly, pruning overrides that revert back to originalGrid
    const applyEdits = useCallback(
        (updates: Array<{ studentId: string; day: number; status: CellStatus }>) => {
            setEditState((prev) => {
                const nextOverrides =
                    prev.scopeKey === scopeKey
                        ? new Map(prev.overrides)
                        : new Map<string, Map<number, CellStatus>>();

                for (const { studentId, day, status } of updates) {
                    const origStatus = originalGrid.get(studentId)?.get(day) ?? null;
                    const studentOverrides = new Map(nextOverrides.get(studentId) ?? new Map());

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

    // Monthly Grid cell cycling: null -> P -> A -> null (future days can only be cleared if pre-existing)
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
            else if (current === "P") newStatus = "A";
            else newStatus = null;

            applyEdits([{ studentId, day, status: newStatus }]);
        },
        [grid, applyEdits, isFutureDay]
    );

    // Explicit setter for Daily Roll Call mode
    const setCellStatus = useCallback(
        (studentId: string, day: number, status: CellStatus) => {
            if (status !== null && isFutureDay(day)) return;
            applyEdits([{ studentId, day, status }]);
        },
        [applyEdits, isFutureDay]
    );

    // Mark all present / all absent / only unmarked present for a day
    const markAllForDay = useCallback(
        (day: number, status: "P" | "A") => {
            if (isFutureDay(day)) {
                toast.info("Attendance cannot be marked for future dates.");
                return;
            }
            applyEdits(students.map((s) => ({ studentId: s.id, day, status })));
        },
        [students, applyEdits, isFutureDay]
    );

    const markUnmarkedPresent = useCallback(
        (day: number) => {
            if (isFutureDay(day)) {
                toast.info("Attendance cannot be marked for future dates.");
                return;
            }
            const updates = students
                .filter((s) => !(grid.get(s.id)?.get(day)))
                .map((s) => ({ studentId: s.id, day, status: "P" as const }));
            if (updates.length === 0) {
                toast.info("All students on this day already have attendance marked.");
                return;
            }
            applyEdits(updates);
            toast.success(`Marked ${updates.length} unmarked student(s) Present.`);
        },
        [students, grid, applyEdits, isFutureDay]
    );

    // Clear all attendance for a day (set as off-day / holiday)
    const clearAllForDay = useCallback(
        (day: number) => {
            applyEdits(students.map((s) => ({ studentId: s.id, day, status: null })));
        },
        [students, applyEdits]
    );

    // Reset unsaved changes and refetch latest server state
    const handleReset = useCallback(() => {
        setEditState({ scopeKey, overrides: new Map() });
        void rosterQuery.refetch();
    }, [scopeKey, rosterQuery]);

    // Save changes (sends only modified/cleared cells)
    const saveChanges = useCallback(async () => {
        if (!selectedClass || !selectedSection) return;
        setSaving(true);
        try {
            const records: {
                student_id: string;
                class_id: string;
                section_id: string;
                att_date: string;
                status: "P" | "A";
            }[] = [];
            const deleted: { student_id: string; att_date: string }[] = [];

            for (const [studentId, dayOverrides] of activeOverrides) {
                const origDays = originalGrid.get(studentId);
                for (const [day, nextStatus] of dayOverrides) {
                    const origStatus = origDays?.get(day) ?? null;
                    if (nextStatus === origStatus) continue;
                    const attDate = `${year}-${pad2(month)}-${pad2(day)}`;
                    if (nextStatus === "P" || nextStatus === "A") {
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
                headers: {
                    "Content-Type": "application/json",
                },
                body: JSON.stringify({ records, deleted, sendAbsenceSms }),
            });
            const json = (await res.json().catch(() => ({}))) as {
                success?: boolean;
                error?: string;
            };
            if (!res.ok || !json.success) {
                toast.error(json.error || "Save failed");
                return;
            }

            // Update React Query cache immediately from committed grid, then invalidate
            const nextRecords: AttRecordRow[] = [];
            for (const [studentId, dayMap] of grid) {
                for (const [day, status] of dayMap) {
                    if (status === "P" || status === "A") {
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
            toast.success("Saved attendance changes successfully");
            onSaveComplete?.();
        } catch (err: unknown) {
            console.error("[AttendanceManualTab] Save failed:", err);
            toast.error(err instanceof Error ? err.message : "Save failed");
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
        sendAbsenceSms,
        onSaveComplete,
    ]);

    // Filter students
    const filtered = useMemo(() => {
        if (!searchQuery.trim()) return students;
        const q = searchQuery.toLowerCase();
        return students.filter(
            (s) => s.name.toLowerCase().includes(q) || s.roll.toLowerCase().includes(q)
        );
    }, [students, searchQuery]);

    // Derive valid active index for Daily Roll Call keyboard shortcuts
    const activeIndex = useMemo(() => {
        if (filtered.length === 0) return -1;
        if (activeStudentId) {
            const found = filtered.findIndex((s) => s.id === activeStudentId);
            if (found >= 0) return found;
        }
        return 0;
    }, [filtered, activeStudentId]);

    // Daily summary stats for effectiveActionDay
    const dailyStats = useMemo(() => {
        let present = 0;
        let absent = 0;
        let unmarked = 0;
        for (const s of students) {
            const st = grid.get(s.id)?.get(effectiveActionDay) ?? null;
            if (st === "P") present++;
            else if (st === "A") absent++;
            else unmarked++;
        }
        return { present, absent, unmarked };
    }, [students, grid, effectiveActionDay]);

    // Keyboard shortcuts in Daily Roll Call mode: P = Present, A = Absent, ArrowUp/ArrowDown move row focus
    useEffect(() => {
        if (entryMode !== "daily" || filtered.length === 0 || rosterQuery.isLoading || rosterQuery.isError) {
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
                            '[role="combobox"], [role="listbox"], [role="menu"], [role="dialog"]'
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
            <div className="rounded-xl bg-card shadow-[var(--shadow-card)] border border-border p-12 text-center">
                <Pencil size={40} strokeWidth={1.5} className="text-text-muted mx-auto mb-3" />
                <p className="text-sm text-muted-foreground font-medium">Select a class and section to enter attendance manually</p>
            </div>
        );
    }

    if (rosterQuery.isLoading) {
        return (
            <div className="space-y-4">
                <div className="h-10 w-48 rounded-lg bg-skeleton animate-pulse" />
                <div className="h-64 rounded-lg bg-skeleton animate-pulse" />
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
                className="rounded-lg border border-destructive/30 bg-destructive/5 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
                <div className="flex items-start gap-3">
                    <AlertCircle className="h-5 w-5 text-destructive shrink-0 mt-0.5" />
                    <div>
                        <p className="text-sm font-semibold text-destructive">
                            Unable to load attendance roster
                        </p>
                        <p className="text-xs text-muted-foreground mt-0.5">{errMessage}</p>
                    </div>
                </div>
                <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => void rosterQuery.refetch()}
                    className="shrink-0"
                >
                    <RotateCcw size={14} className="mr-1.5" />
                    Retry
                </Button>
            </div>
        );
    }

    if (students.length === 0) {
        return (
            <div className="rounded-xl bg-card shadow-[var(--shadow-card)] border border-border p-12 text-center">
                <p className="text-sm text-muted-foreground">No students found for this class/section</p>
            </div>
        );
    }

    const activeDayOfWeek = getDayOfWeekUtc(year, month, effectiveActionDay);
    const isActiveDayFriday = activeDayOfWeek === 5;
    const isActiveDayFuture = isFutureDay(effectiveActionDay);
    const shortDays = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
    const activeDayLabel = shortDays[activeDayOfWeek] || "";

    return (
        <div className="space-y-4">
            {/* Toolbar */}
            <div className="flex items-center justify-between gap-3 flex-wrap">
                <div className="flex items-center gap-2.5 flex-1 min-w-[220px] flex-wrap">
                    <div className="relative flex-1 min-w-[180px] max-w-xs">
                        <Search size={16} strokeWidth={2} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted" />
                        <Input
                            id="attendance-manual-search"
                            name="attendance_student_search"
                            type="search"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            placeholder="Search student..."
                            aria-label="Search student"
                            className="pl-9 border border-input text-sm text-foreground"
                        />
                    </div>

                    {/* Mode Switcher: Daily Roll Call | Monthly Grid */}
                    <SegmentedControl<EntryMode>
                        ariaLabel="Attendance entry mode"
                        size="sm"
                        value={entryMode}
                        onValueChange={handleModeChange}
                        options={[
                            {
                                value: "daily",
                                label: "Daily Roll Call",
                                icon: <ListChecks className="h-3.5 w-3.5" />,
                            },
                            {
                                value: "monthly",
                                label: "Monthly Grid",
                                icon: <CalendarDays className="h-3.5 w-3.5" />,
                            },
                        ]}
                    />
                </div>

                <div className="flex items-center gap-2">
                    {hasChanges && (
                        <span className="text-xs text-[var(--warning-text)] font-semibold flex items-center gap-1.5 mr-2">
                            <span className="h-2 w-2 rounded-full bg-[var(--warning)]" />
                            Unsaved changes
                        </span>
                    )}
                    <Button
                        variant="outline"
                        size="sm"
                        onClick={handleReset}
                        disabled={saving || rosterQuery.isFetching}
                        className="font-medium"
                    >
                        <RotateCcw size={15} strokeWidth={1.75} className="mr-1.5" />
                        Reset
                    </Button>
                    <Button
                        size="sm"
                        onClick={() => void saveChanges()}
                        disabled={saving || !hasChanges}
                        className="px-4"
                    >
                        {saving ? (
                            <>
                                <Loader2 size={15} strokeWidth={2} className="mr-1.5 animate-spin" />
                                Saving…
                            </>
                        ) : (
                            <>
                                <Save size={15} strokeWidth={1.75} className="mr-1.5" />
                                Save All
                            </>
                        )}
                    </Button>
                </div>
            </div>

            {/* Day Selector & Quick Attendance Actions */}
            <div className="bg-surface-sunken p-2.5 rounded-lg text-xs space-y-2">
                <div className="flex items-center gap-2 flex-wrap">
                    <div className="flex items-center gap-1 font-semibold text-foreground shrink-0">
                        <span>Day:</span>
                        <Button
                            type="button"
                            variant="outline"
                            size="icon-xs"
                            aria-label="Previous day"
                            disabled={effectiveActionDay <= 1}
                            onClick={() => setSelectedActionDay(Math.max(1, effectiveActionDay - 1))}
                            className="min-h-0 min-w-0 h-9 w-9 sm:h-8 sm:w-8 bg-card"
                        >
                            <ChevronLeft className="h-3.5 w-3.5" />
                        </Button>
                        <Select
                            name="attendance_action_day"
                            value={String(effectiveActionDay)}
                            onValueChange={(val) => setSelectedActionDay(Number(val))}
                        >
                            <SelectTrigger id="attendance-action-day" aria-label="Select attendance day" className="h-9 sm:h-8 w-[125px] font-semibold px-2.5">
                                <SelectValue placeholder={`Day ${effectiveActionDay}`} />
                            </SelectTrigger>
                            <SelectContent className="max-h-60">
                                {Array.from({ length: daysInMonth }, (_, i) => i + 1).map((d) => {
                                    const dayOfWeek = getDayOfWeekUtc(year, month, d);
                                    const isFriday = dayOfWeek === 5;
                                    const isFuture = isFutureDay(d);
                                    const dayName = shortDays[dayOfWeek] || "";
                                    return (
                                        <SelectItem key={d} value={String(d)} className="text-xs font-medium">
                                            Day {d} ({dayName}{isFuture ? " - Future" : isFriday ? " - Off" : ""})
                                        </SelectItem>
                                    );
                                })}
                            </SelectContent>
                        </Select>
                        <Button
                            type="button"
                            variant="outline"
                            size="icon-xs"
                            aria-label="Next day"
                            disabled={effectiveActionDay >= daysInMonth}
                            onClick={() => setSelectedActionDay(Math.min(daysInMonth, effectiveActionDay + 1))}
                            className="min-h-0 min-w-0 h-9 w-9 sm:h-8 sm:w-8 bg-card"
                        >
                            <ChevronRight className="h-3.5 w-3.5" />
                        </Button>
                    </div>

                    <div className="grid grid-cols-2 sm:flex sm:items-center gap-1.5 sm:flex-wrap w-full sm:w-auto">
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={isActiveDayFuture}
                            className="w-full sm:w-auto min-w-0 min-h-0 h-9 sm:h-8 px-2.5 text-[12.5px] sm:text-[13px] bg-card whitespace-nowrap"
                            onClick={() => markAllForDay(effectiveActionDay, "P")}
                        >
                            Mark All Present
                        </Button>
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={isActiveDayFuture}
                            className="w-full sm:w-auto min-w-0 min-h-0 h-9 sm:h-8 px-2.5 text-[12.5px] sm:text-[13px] bg-card text-primary border-primary/30 hover:bg-primary/10 whitespace-nowrap"
                            onClick={() => markUnmarkedPresent(effectiveActionDay)}
                        >
                            Mark Unmarked Present
                        </Button>
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={isActiveDayFuture}
                            className="w-full sm:w-auto min-w-0 min-h-0 h-9 sm:h-8 px-2.5 text-[12.5px] sm:text-[13px] bg-card text-destructive hover:bg-destructive/10 whitespace-nowrap"
                            onClick={() => markAllForDay(effectiveActionDay, "A")}
                        >
                            Mark All Absent
                        </Button>
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="w-full sm:w-auto min-w-0 min-h-0 h-9 sm:h-8 px-2.5 text-[12.5px] sm:text-[13px] bg-card text-muted-foreground hover:text-foreground whitespace-nowrap"
                            onClick={() => clearAllForDay(effectiveActionDay)}
                            title="Clear attendance for this day (set as off-day/holiday)"
                        >
                            Clear Day (Set Off)
                        </Button>
                    </div>
                </div>

                <div className="flex items-center justify-between gap-2 flex-wrap pt-1 border-t border-border">
                    <label htmlFor="attendance-send-absence-sms" className="inline-flex items-center gap-2 text-xs text-text-muted px-2.5 py-1 rounded bg-card border border-border cursor-pointer select-none">
                        <input
                            id="attendance-send-absence-sms"
                            name="send_absence_sms"
                            type="checkbox"
                            checked={sendAbsenceSms}
                            onChange={(e) => setSendAbsenceSms(e.target.checked)}
                            className="rounded border-border accent-primary"
                        />
                        <span className="font-medium text-foreground">Absence SMS Alerts</span>
                        <span className="text-xs text-text-muted">(Opt-in · SMS charges apply)</span>
                    </label>

                    {entryMode === "daily" ? (
                        <div className="flex items-center gap-2 text-xs font-semibold">
                            <span className="text-[var(--success-text)]">
                                Present: {dailyStats.present}
                            </span>
                            <span className="text-destructive">
                                Absent: {dailyStats.absent}
                            </span>
                            <span className="text-text-muted">
                                Unmarked: {dailyStats.unmarked}
                            </span>
                        </div>
                    ) : (
                        <span className="hidden md:inline text-xs text-text-muted">
                            Click day column header to mark all Present (Ctrl+Click for Absent)
                        </span>
                    )}
                </div>
            </div>

            {filtered.length === 0 ? (
                <div className="rounded-xl bg-card shadow-[var(--shadow-card)] border border-border p-8 text-center space-y-2">
                    <p className="text-sm text-muted-foreground">No students match your search</p>
                    <Button variant="outline" size="sm" onClick={() => setSearchQuery("")}>
                        Clear Search
                    </Button>
                </div>
            ) : entryMode === "daily" ? (
                /* Fast Daily Roll Call View */
                <div className="bg-surface rounded-lg border border-border overflow-hidden">
                    <div className="flex items-center justify-between gap-2 px-4 py-2.5 border-b border-border bg-[var(--surface-sunken)] text-xs">
                        <div className="font-semibold text-foreground flex items-center gap-2">
                            <span>
                                Day {effectiveActionDay} ({activeDayLabel})
                            </span>
                            {isActiveDayFriday && (
                                <span className="rounded px-1.5 py-0.5 text-xs font-semibold bg-destructive/10 text-destructive">
                                    Friday Off
                                </span>
                            )}
                            {isActiveDayFuture && (
                                <span className="rounded px-1.5 py-0.5 text-xs font-medium bg-surface-sunken text-text-muted border border-border">
                                    Future date (locked)
                                </span>
                            )}
                        </div>
                        <span className="hidden md:inline text-xs text-text-muted">
                            Shortcuts: ArrowUp/ArrowDown move row • P Present • A Absent
                        </span>
                    </div>

                    <div className="divide-y divide-border" role="list" aria-label="Daily roll call student list">
                        {filtered.map((student, idx) => {
                            const status = grid.get(student.id)?.get(effectiveActionDay) ?? null;
                            const origStatus = originalGrid.get(student.id)?.get(effectiveActionDay) ?? null;
                            const isChanged = status !== origStatus;
                            const isActive = idx === activeIndex;

                            return (
                                <div
                                    key={student.id}
                                    ref={(el) => {
                                        rowRefs.current[student.id] = el;
                                    }}
                                    role="listitem"
                                    tabIndex={isActive ? 0 : -1}
                                    onFocus={() => setActiveStudentId(student.id)}
                                    onPointerDown={() => setActiveStudentId(student.id)}
                                    className={`flex items-center justify-between gap-3 px-3 sm:px-4 py-2.5 outline-none transition-colors ${
                                        isActive
                                            ? "bg-[var(--primary-tint)] ring-1 ring-inset ring-primary/40"
                                            : isChanged
                                              ? "bg-surface-sunken"
                                              : "hover:bg-[var(--surface-hover)]"
                                    }`}
                                >
                                    <div className="flex items-center gap-3 min-w-0 flex-1">
                                        <span className="inline-flex h-8 min-w-[38px] px-1.5 items-center justify-center rounded bg-surface-sunken font-mono text-xs font-semibold text-muted-foreground shrink-0">
                                            {student.roll}
                                        </span>
                                        <div className="min-w-0 flex-1">
                                            <p className="text-sm font-semibold text-foreground truncate">
                                                {student.name}
                                            </p>
                                            {isChanged && (
                                                <p className="text-xs font-semibold text-[var(--warning-text)]">
                                                    Modified
                                                </p>
                                            )}
                                        </div>
                                    </div>

                                    <div className="flex items-center gap-2 shrink-0">
                                        <button
                                            type="button"
                                            aria-label={`Mark ${student.name} Present`}
                                            aria-pressed={status === "P"}
                                            disabled={isActiveDayFuture && status !== "P"}
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                setActiveStudentId(student.id);
                                                setCellStatus(
                                                    student.id,
                                                    effectiveActionDay,
                                                    status === "P" ? null : "P"
                                                );
                                            }}
                                            className={`min-h-[44px] min-w-[64px] sm:min-w-[88px] px-3 rounded-md border font-semibold text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer select-none disabled:opacity-40 disabled:cursor-not-allowed ${
                                                status === "P"
                                                    ?"bg-[var(--badge-success-bg)] text-[var(--badge-success-text)] border-[var(--badge-success-border)]"
                                                    : "bg-card text-foreground border-border hover:bg-surface-hover"
                                            }`}
                                        >
                                            <Check className="h-4 w-4" />
                                            <span>P</span>
                                        </button>
                                        <button
                                            type="button"
                                            aria-label={`Mark ${student.name} Absent`}
                                            aria-pressed={status === "A"}
                                            disabled={isActiveDayFuture && status !== "A"}
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                setActiveStudentId(student.id);
                                                setCellStatus(
                                                    student.id,
                                                    effectiveActionDay,
                                                    status === "A" ? null : "A"
                                                );
                                            }}
                                            className={`min-h-[44px] min-w-[64px] sm:min-w-[88px] px-3 rounded-md border font-semibold text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer select-none disabled:opacity-40 disabled:cursor-not-allowed ${
                                                status === "A"
                                                    ?"bg-[var(--badge-error-bg)] text-[var(--badge-error-text)] border-[var(--badge-error-border)]"
                                                    : "bg-card text-foreground border-border hover:bg-surface-hover"
                                            }`}
                                        >
                                            <X className="h-4 w-4" />
                                            <span>A</span>
                                        </button>
                                    </div>
                                </div>
                            );
                        })}
                    </div>

                    <div className="border-t border-border bg-surface-sunken px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-text-muted">
                        <span>
                            {filtered.length} student{filtered.length !== 1 ? "s" : ""}
                        </span>
                        <span>
                            Present: {dailyStats.present} • Absent: {dailyStats.absent}
                        </span>
                    </div>
                </div>
            ) : (
                /* Monthly Grid View */
                <div className="bg-card rounded-xl border border-border shadow-[var(--shadow-card)] overflow-hidden w-full max-w-full min-w-0">
                    <div className="overflow-x-auto w-full max-w-full thin-scrollbar">
                        <table className="min-w-max w-full text-[13px] border-collapse">
                            <thead>
                                <tr className="h-[44px] bg-surface-sunken border-b border-border">
                                    <th className="sticky left-0 z-20 bg-surface-sunken text-left py-2 px-3 font-medium text-text-muted text-[13px] w-14 min-w-[56px] max-w-[56px] border-r border-border">
                                        Roll
                                    </th>
                                    <th className="sticky left-14 z-20 bg-surface-sunken text-left py-2 px-3 font-medium text-text-muted text-[13px] min-w-[160px] max-w-[200px] border-r border-border shadow-[2px_0_4px_-2px_rgba(0,0,0,0.08)]">
                                        Name
                                    </th>
                                    {Array.from({ length: daysInMonth }, (_, i) => i + 1).map((d) => {
                                        const dayOfWeek = getDayOfWeekUtc(year, month, d);
                                        const isFriday = dayOfWeek === 5;
                                        const isFuture = isFutureDay(d);
                                        const dayName = shortDays[dayOfWeek] || "";
                                        return (
                                            <th
                                                key={d}
                                                className={`text-center py-1.5 px-0 font-medium w-[32px] min-w-[32px] transition-colors ${
                                                    isFuture
                                                        ? "opacity-50 cursor-not-allowed text-text-muted"
                                                        : isFriday
                                                            ? "bg-destructive/10 text-destructive hover:bg-destructive/15 cursor-pointer"
                                                            : "text-muted-foreground hover:text-foreground cursor-pointer"
                                                }`}
                                                title={
                                                    isFuture
                                                        ? `Day ${d} (${dayName} - Future). Attendance cannot be recorded for future dates.`
                                                        : `Day ${d} (${dayName}${isFriday ? " - Friday Off" : ""}). Click to mark all Present, Ctrl+Click for all Absent.`
                                                }
                                                onClick={(e) => {
                                                    if (isFuture) return;
                                                    markAllForDay(d, e.ctrlKey || e.metaKey ? "A" : "P");
                                                }}
                                            >
                                                <div>{d}</div>
                                                <div className={`text-[13px] leading-tight ${isFriday && !isFuture ? "font-semibold text-destructive" : "font-medium text-text-muted"}`}>
                                                    {dayName}
                                                </div>
                                            </th>
                                        );
                                    })}
                                </tr>
                            </thead>
                            <tbody>
                                {filtered.map((student) => {
                                    const dayMap = grid.get(student.id) || new Map();
                                    return (
                                        <tr
                                            key={student.id}
                                            className="group border-b border-border hover:bg-[var(--surface-hover)] transition-colors bg-surface"
                                        >
                                            <td className="sticky left-0 z-10 bg-surface group-hover:bg-[var(--surface-hover)] py-2 px-3 font-mono font-semibold text-text-muted group-hover:text-primary transition-colors border-r border-border text-xs w-14 min-w-[56px] max-w-[56px]">
                                                {student.roll}
                                            </td>
                                            <td
                                                title={student.name}
                                                className="sticky left-14 z-10 bg-surface group-hover:bg-[var(--surface-hover)] py-2 px-3 font-semibold text-foreground group-hover:text-primary transition-colors truncate min-w-[160px] max-w-[200px] border-r border-border shadow-[2px_0_4px_-2px_rgba(0,0,0,0.08)] text-xs"
                                            >
                                                {student.name}
                                            </td>
                                            {Array.from({ length: daysInMonth }, (_, i) => i + 1).map((d) => {
                                                const dayOfWeek = getDayOfWeekUtc(year, month, d);
                                                const isFriday = dayOfWeek === 5;
                                                const isFuture = isFutureDay(d);
                                                const status = dayMap.get(d) ?? null;
                                                const origStatus = originalGrid.get(student.id)?.get(d) ?? null;
                                                const isChanged = status !== origStatus;
                                                return (
                                                    <td
                                                        key={d}
                                                        className={`text-center py-1 px-0 select-none transition-colors ${
                                                            isChanged
                                                                ? "bg-[var(--primary-tint)]"
                                                                : isFriday && !status
                                                                    ? "bg-surface-sunken"
                                                                    : ""
                                                        }`}
                                                    >
                                                        <button
                                                            type="button"
                                                            disabled={isFuture && !status}
                                                            onClick={() => toggleCell(student.id, d)}
                                                            aria-label={
                                                                isFuture && !status
                                                                    ? `${student.name} day ${d}: Future date (locked)`
                                                                    : `Toggle attendance for ${student.name} on day ${d}: ${status === "P" ? "Present" : status === "A" ? "Absent" : "Unmarked"}`
                                                            }
                                                            className="inline-flex h-6 w-6 items-center justify-center rounded-sm cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                                        >
                                                            {status === "P" ? (
                                                                <span className="inline-flex h-[22px] w-[22px] items-center justify-center rounded-sm bg-[var(--badge-success-bg)] text-[var(--badge-success-text)] border border-[var(--badge-success-border)] font-semibold text-[13px]">
                                                                    P
                                                                </span>
                                                            ) : status === "A" ? (
                                                                <span className="inline-flex h-[22px] w-[22px] items-center justify-center rounded-sm bg-[var(--badge-error-bg)] text-[var(--badge-error-text)] border border-[var(--badge-error-border)] font-semibold text-[13px]">
                                                                    A
                                                                </span>
                                                            ) : (
                                                                <span className="inline-flex h-[22px] w-[22px] items-center justify-center rounded-sm text-text-muted text-xs">
                                                                    ·
                                                                </span>
                                                            )}
                                                        </button>
                                                    </td>
                                                );
                                            })}
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                    <div className="border-t border-border bg-surface-sunken px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-text-muted">
                        <span>{filtered.length} student{filtered.length !== 1 ? "s" : ""}</span>
                    </div>
                </div>
            )}

            <SaveChangesBar
                show={hasChanges}
                saving={saving}
                label="Unsaved attendance changes"
                onSave={() => void saveChanges()}
                onReset={handleReset}
                saveLabel="Save All"
            />
        </div>
    );
}
