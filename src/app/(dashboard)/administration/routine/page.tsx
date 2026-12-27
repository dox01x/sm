// Class Routine Dashboard — table grid, click-to-edit, print with school info
"use client";

import { useEffect, useState, useMemo, useCallback, useRef } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { INSTITUTION_DEFAULTS } from "@/config/terminology";
import { createClient } from "@/lib/supabase/client";
import { formatInstitutionContactLine } from "@/lib/institution-contact";
import type { SchoolInfo } from "@/lib/print-document-builder";
import { getCachedSchoolInfo } from "@/lib/cache/master-data-cache";

const PrintPreviewModal = dynamic(
    () => import("@/components/print/print-preview-modal").then((m) => m.PrintPreviewModal),
    { ssr: false }
);
import { formatTime12, getDhakaDayIndex } from "@/lib/date-utils";
import { escapeHtml, sortByEnglishName, timesOverlap } from "@/lib/utils";
import { generateDocumentCode } from "@/lib/document-codes";
import {
    CLASS_COLUMNS,
    CLASS_ROUTINE_COLUMNS,
    ROOM_COLUMNS,
    SECTION_COLUMNS,
    SUBJECT_COLUMNS,
    TEACHER_COLUMNS,
} from "@/lib/supabase/select-columns";
import type { Class, Section, Subject, Teacher, ClassRoutine, Room } from "@/lib/database.types";
import type { RoutineSettings } from "@/types/routine";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
    Credenza,
    CredenzaContent,
    CredenzaHeader,
    CredenzaTitle,
} from "@/components/ui/credenza";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { CalendarCheck, Trash2 as Trash, AlertCircle as WarningCircle, Printer, Users, LayoutGrid as GridFour, AlertTriangle as Warning, Plus, Copy, Settings, RotateCcw } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { toast } from "sonner";

const DAY_NAMES = ["Saturday", "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday"];

type ViewMode = "class" | "teacher";

function generatePeriodSlots(settings: RoutineSettings | null) {
    const periodsPerDay = settings?.periods_per_day ?? 7;
    const fallbackDuration = settings?.period_duration_minutes ?? 45;
    const periodDurations = settings?.period_durations || [];
    const breakAfterPeriod = settings?.break_after_period ?? 3;
    const breakDuration = settings?.break_duration_minutes ?? 20;
    const classStartTime = settings?.class_start_time ?? "08:00";

    const [startH, startM] = classStartTime.split(":").map(Number);
    let currentMinutes = startH * 60 + startM;
    const slots: { period: number; start: string; end: string }[] = [];

    for (let p = 1; p <= periodsPerDay; p++) {
        const startMin = currentMinutes;
        const currentPeriodDuration = periodDurations[p - 1] ?? fallbackDuration;
        const endMin = startMin + currentPeriodDuration;
        slots.push({
            period: p,
            start: `${Math.floor(startMin / 60).toString().padStart(2, "0")}:${(startMin % 60).toString().padStart(2, "0")}`,
            end: `${Math.floor(endMin / 60).toString().padStart(2, "0")}:${(endMin % 60).toString().padStart(2, "0")}`,
        });
        currentMinutes = endMin;
        if (p === breakAfterPeriod && breakDuration > 0 && p < periodsPerDay) {
            currentMinutes += breakDuration;
        }
    }
    return slots;
}

export default function RoutinePage() {
    const supabase = useMemo(() => createClient(), []);

    const [classes, setClasses] = useState<Class[]>([]);
    const [sections, setSections] = useState<Section[]>([]);
    const [allSections, setAllSections] = useState<Section[]>([]);
    const [subjects, setSubjects] = useState<Subject[]>([]);
    const [allSubjects, setAllSubjects] = useState<Subject[]>([]);
    const [teachers, setTeachers] = useState<Teacher[]>([]);
    const [rooms, setRooms] = useState<Room[]>([]);
    const [routines, setRoutines] = useState<ClassRoutine[]>([]);
    const [allRoutines, setAllRoutines] = useState<ClassRoutine[]>([]);
    const [settings, setSettings] = useState<RoutineSettings | null>(null);
    const [schoolInfo, setSchoolInfo] = useState<SchoolInfo | null>(null);

    const [selectedClass, setSelectedClass] = useState("");
    const [selectedSection, setSelectedSection] = useState("");
    const [selectedTeacher, setSelectedTeacher] = useState("");
    const [viewMode, setViewMode] = useState<ViewMode>("class");
    const [selectedMobileDay, setSelectedMobileDay] = useState<number>(() => {
        const sunBased = getDhakaDayIndex(); // 0=Sun..6=Sat
        if (sunBased === 6) return 0; // Saturday
        if (sunBased === 5) return 0; // Friday off -> Saturday
        return sunBased + 1; // Sun->1..Thu->5
    });
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [dialogOpen, setDialogOpen] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [conflictWarnings, setConflictWarnings] = useState<string[]>([]);
    const [reassignInfo, setReassignInfo] = useState<{ subjectName: string; from: string; to: string } | null>(null);
    const [deleteRoutineConfirm, setDeleteRoutineConfirm] = useState<{ open: boolean; id: string | null; loading: boolean }>({
        open: false,
        id: null,
        loading: false,
    });
    const [printPreview, setPrintPreview] = useState<{ open: boolean; title: string; html: string }>({
        open: false,
        title: "",
        html: "",
    });

    // For teacher view editing, we need to pick class+section
    const [dialogClassId, setDialogClassId] = useState("");
    const [dialogSectionId, setDialogSectionId] = useState("");
    const [dialogSections, setDialogSections] = useState<Section[]>([]);
    const [dialogSubjects, setDialogSubjects] = useState<Subject[]>([]);

    const [formData, setFormData] = useState({
        id: "",
        subject_id: "",
        teacher_id: "",
        day_of_week: 0,
        start_time: "08:00",
        end_time: "08:45",
    });

    const periodSlots = useMemo(() => generatePeriodSlots(settings), [settings]);
    const workingDays = useMemo(() => settings?.working_days || DAY_NAMES, [settings]);
    const deepLinkSectionRef = useRef<string | null>(null);

    // Load initial data
    const loadInitialData = useCallback(async () => {
        setLoading(true);
        setLoadError(null);
        try {
            const [cRes, tRes, rRes, settingsRes, cachedSchool, secRes, subRes] = await Promise.all([
                supabase.from("classes").select(CLASS_COLUMNS).order("numeric_value"),
                supabase.from("teachers").select(TEACHER_COLUMNS).order("name"),
                supabase.from("rooms").select(ROOM_COLUMNS).order("name"),
                fetch("/api/administration/routine/settings").then(async (r) => {
                    if (!r.ok) {
                        const errJson = (await r.json().catch(() => ({}))) as { error?: string };
                        throw new Error(errJson.error || `Failed to load routine settings (${r.status})`);
                    }
                    return r.json();
                }),
                getCachedSchoolInfo(),
                supabase.from("sections").select(SECTION_COLUMNS),
                supabase.from("subjects").select(SUBJECT_COLUMNS),
            ]);

            if (cRes.error) throw new Error(cRes.error.message || "Failed to load classes");
            if (tRes.error) throw new Error(tRes.error.message || "Failed to load teachers");
            if (rRes.error) throw new Error(rRes.error.message || "Failed to load rooms");
            if (secRes.error) throw new Error(secRes.error.message || "Failed to load sections");
            if (subRes.error) throw new Error(subRes.error.message || "Failed to load subjects");

            const loadedClasses = cRes.data || [];
            const loadedTeachers = sortByEnglishName(tRes.data || []);
            const loadedAllSections = (secRes.data || []).sort((a, b) => a.name.localeCompare(b.name));
            setClasses(loadedClasses);
            setTeachers(loadedTeachers);
            setRooms(rRes.data || []);
            if (settingsRes.success && settingsRes.data) setSettings(settingsRes.data);
            if (cachedSchool) setSchoolInfo(cachedSchool);
            setAllSections(loadedAllSections);
            setAllSubjects(subRes.data || []);

            const classIdsWithSections = new Set(loadedAllSections.map((s) => s.class_id));
            const firstPopulatedClass =
                loadedClasses.find((c) => classIdsWithSections.has(c.id)) ?? loadedClasses[0];

            let targetClassId = firstPopulatedClass?.id ?? "";
            let targetSectionId = "";
            let targetTeacherId = loadedTeachers[0]?.id ?? "";

            if (typeof window !== "undefined") {
                const sp = new URLSearchParams(window.location.search);
                const paramClassId = sp.get("classId");
                const paramSectionId = sp.get("sectionId");
                const paramTeacherId = sp.get("teacherId");
                const paramMode = sp.get("mode");
                if (paramMode === "teacher") {
                    setViewMode("teacher");
                }
                if (paramClassId && loadedClasses.some((c) => c.id === paramClassId)) {
                    targetClassId = paramClassId;
                }
                if (paramSectionId) {
                    deepLinkSectionRef.current = paramSectionId;
                    targetSectionId = paramSectionId;
                }
                if (paramTeacherId && loadedTeachers.some((t) => t.id === paramTeacherId)) {
                    targetTeacherId = paramTeacherId;
                }
            }

            if (targetClassId) {
                const classSections = loadedAllSections.filter((s) => s.class_id === targetClassId);
                setSelectedClass((prev) => prev || targetClassId);
                setSections(classSections);
                const resolvedSecId =
                    targetSectionId && classSections.some((s) => s.id === targetSectionId)
                        ? targetSectionId
                        : (classSections[0]?.id ?? "");
                if (resolvedSecId) {
                    setSelectedSection((prev) => prev || resolvedSecId);
                }
            }
            if (targetTeacherId) {
                setSelectedTeacher((prev) => prev || targetTeacherId);
            }
        } catch (err: unknown) {
            const msg = err instanceof Error ? err.message : "Failed to load routine data";
            setLoadError(msg);
            toast.error(msg);
        } finally {
            setLoading(false);
        }
    }, [supabase]);

    useEffect(() => {
        void loadInitialData();
    }, [loadInitialData]);

    const loadAllRoutines = useCallback(async () => {
        const { data, error } = await supabase
            .from("class_routines")
            .select(CLASS_ROUTINE_COLUMNS)
            .order("day_of_week")
            .order("start_time");
        if (error) {
            toast.error(error.message || "Failed to load routine overview");
            return;
        }
        setAllRoutines(data || []);
    }, [supabase]);

    useEffect(() => {
        void loadAllRoutines();
    }, [loadAllRoutines]);

    useEffect(() => {
        if (!selectedClass) { setSections([]); setSelectedSection(""); return; }
        (async () => {
            const { data, error } = await supabase.from("sections").select(SECTION_COLUMNS).eq("class_id", selectedClass).order("name");
            if (error) {
                toast.error(error.message || "Failed to load sections");
                return;
            }
            const loadedSecs = data || [];
            setSections(loadedSecs);
            const paramSecId = deepLinkSectionRef.current;
            if (paramSecId && loadedSecs.some((s) => s.id === paramSecId)) {
                deepLinkSectionRef.current = null;
                setSelectedSection(paramSecId);
            } else {
                deepLinkSectionRef.current = null;
                setSelectedSection(loadedSecs[0]?.id || "");
            }
        })();
    }, [selectedClass, supabase]);

    useEffect(() => {
        if (!selectedClass) { setSubjects([]); return; }
        (async () => {
            const { data, error } = await supabase.from("subjects").select(SUBJECT_COLUMNS).eq("class_id", selectedClass).order("name");
            if (error) {
                toast.error(error.message || "Failed to load subjects");
                return;
            }
            setSubjects(data || []);
        })();
    }, [selectedClass, supabase]);

    // Load dialog sections/subjects when class changes (for teacher view)
    useEffect(() => {
        if (!dialogClassId) { setDialogSections([]); setDialogSectionId(""); setDialogSubjects([]); return; }
        (async () => {
            const [secRes, subRes] = await Promise.all([
                supabase.from("sections").select(SECTION_COLUMNS).eq("class_id", dialogClassId).order("name"),
                supabase.from("subjects").select(SUBJECT_COLUMNS).eq("class_id", dialogClassId).order("name"),
            ]);
            if (secRes.error) {
                toast.error(secRes.error.message || "Failed to load class sections");
            } else {
                setDialogSections(secRes.data || []);
            }
            if (subRes.error) {
                toast.error(subRes.error.message || "Failed to load class subjects");
            } else {
                setDialogSubjects(subRes.data || []);
            }
            setDialogSectionId("");
        })();
    }, [dialogClassId, supabase]);

    const loadRoutines = useCallback(async () => {
        if (viewMode === "class") {
            if (!selectedClass || !selectedSection) { setRoutines([]); return; }
            const { data, error } = await supabase.from("class_routines").select(CLASS_ROUTINE_COLUMNS)
                .eq("class_id", selectedClass).eq("section_id", selectedSection)
                .order("day_of_week").order("start_time");
            if (error) {
                toast.error(error.message || "Failed to load class routine");
                return;
            }
            setRoutines(data || []);
        } else {
            if (!selectedTeacher) { setRoutines([]); return; }
            const { data, error } = await supabase.from("class_routines").select(CLASS_ROUTINE_COLUMNS)
                .eq("teacher_id", selectedTeacher)
                .order("day_of_week").order("start_time");
            if (error) {
                toast.error(error.message || "Failed to load teacher routine");
                return;
            }
            setRoutines(data || []);
        }
    }, [selectedClass, selectedSection, selectedTeacher, viewMode, supabase]);

    useEffect(() => { loadRoutines(); }, [loadRoutines]);

    // Conflict check
    useEffect(() => {
        if (!formData.teacher_id || !formData.start_time || !formData.end_time) { setConflictWarnings([]); return; }
        const check = async () => {
            try {
                const classId = viewMode === "class" ? selectedClass : dialogClassId;
                const res = await fetch("/api/administration/routine/conflict-check", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        teacher_id: formData.teacher_id,
                        day_of_week: formData.day_of_week, start_time: formData.start_time,
                        end_time: formData.end_time, exclude_id: formData.id || undefined,
                        class_id: classId,
                    }),
                });
                if (!res.ok) {
                    setConflictWarnings([]);
                    return;
                }
                const result = await res.json();
                if (result.success && result.data.conflicts && result.data.conflicts.length > 0) {
                    setConflictWarnings(result.data.conflicts.map((c: { message: string }) => c.message));
                } else { setConflictWarnings([]); }
            } catch { /* ignore */ }
        };
        const timer = setTimeout(check, 300);
        return () => clearTimeout(timer);
    }, [formData.teacher_id, formData.day_of_week, formData.start_time, formData.end_time, formData.id, viewMode, selectedClass, dialogClassId]);

    const handleCopyDaySchedule = () => {
        const nextCopy = async () => {
            if (viewMode !== "class" || !selectedClass || !selectedSection) return;
            const srcDay = Number(copyFromDay);
            const dstDay = Number(copyToDay);
            if (srcDay === dstDay) {
                toast.error("Source and target days must be different");
                return;
            }
            const sourceSlots = routines.filter((r) => r.day_of_week === srcDay);
            if (sourceSlots.length === 0) {
                toast.info(`No periods scheduled on ${DAY_NAMES[srcDay] || "that day"} to copy.`);
                return;
            }
            const existingTarget = routines.filter((r) => r.day_of_week === dstDay);
            const inserts = sourceSlots
                .filter((s) => !existingTarget.some((e) => timesOverlap(e.start_time, e.end_time, s.start_time, s.end_time)))
                .map((s) => ({
                    class_id: selectedClass,
                    section_id: selectedSection,
                    subject_id: s.subject_id,
                    teacher_id: s.teacher_id,
                    room_id: s.room_id || null,
                    day_of_week: dstDay,
                    start_time: s.start_time,
                    end_time: s.end_time,
                }));

            if (inserts.length === 0) {
                toast.info(`${DAY_NAMES[dstDay]} already has overlapping slots for all periods.`);
                return;
            }

            setCopyingDay(true);
            try {
                const { error } = await supabase.from("class_routines").insert(inserts);
                if (error) throw error;
                toast.success(`Copied ${inserts.length} period(s) from ${DAY_NAMES[srcDay]} to ${DAY_NAMES[dstDay]}`);
                await loadRoutines();
                await loadAllRoutines();
            } catch {
                toast.error("Failed to copy day schedule");
            } finally {
                setCopyingDay(false);
            }
        };
        void nextCopy();
    };

    const getName = (list: { id: string; name: string }[], id: string) => list.find((x) => x.id === id)?.name || "";
    const getTeacher = (id: string) => teachers.find((x) => x.id === id);

    const findRoutinesForSlot = (dayIndex: number, slot: { start: string; end: string }) => {
        return routines.filter((r) => r.day_of_week === dayIndex && timesOverlap(r.start_time, r.end_time, slot.start, slot.end));
    };

    const openCellDialog = (dayIndex: number, slot: { period: number; start: string; end: string }, existingId?: string) => {
        if (existingId) {
            const existing = routines.find((r) => r.id === existingId);
            if (existing) {
                setFormData({ id: existing.id, subject_id: existing.subject_id, teacher_id: existing.teacher_id, day_of_week: dayIndex, start_time: slot.start, end_time: slot.end });
                if (viewMode === "teacher") {
                    setDialogClassId(existing.class_id);
                    setDialogSectionId(existing.section_id);
                }
            }
        } else {
            setFormData({ id: "", subject_id: "", teacher_id: viewMode === "teacher" ? selectedTeacher : "", day_of_week: dayIndex, start_time: slot.start, end_time: slot.end });
            if (viewMode === "teacher") {
                setDialogClassId("");
                setDialogSectionId("");
            }
        }
        setConflictWarnings([]);
        setDialogOpen(true);
    };

    const handleSave = async (skipDuplicateCheck = false) => {
        const classId = viewMode === "class" ? selectedClass : dialogClassId;
        const sectionId = viewMode === "class" ? selectedSection : dialogSectionId;

        if (!formData.subject_id || !formData.teacher_id || !classId || !sectionId) {
            toast.error("Please fill in all required fields");
            return;
        }

        if (!skipDuplicateCheck) {
            const existingForSubject = allRoutines.find(
                (r) => r.class_id === classId && r.section_id === sectionId && r.subject_id === formData.subject_id && r.teacher_id !== formData.teacher_id && r.id !== formData.id
            );
            if (existingForSubject) {
                setReassignInfo({
                    subjectName: getName(allSubjects, formData.subject_id),
                    from: getName(teachers, existingForSubject.teacher_id),
                    to: getName(teachers, formData.teacher_id),
                });
                return;
            }
        }

        setSubmitting(true);
        try {
            const res = await fetch("/api/administration/routine", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    ...formData,
                    class_id: classId,
                    section_id: sectionId,
                }),
            });
            if (!res.ok) {
                const errJson = (await res.json().catch(() => ({}))) as { error?: string };
                toast.error(errJson.error || `Failed to save (${res.status})`);
                return;
            }
            const result = await res.json();
            if (!result.success) { toast.error(result.error || "Failed to save"); return; }
            toast.success(formData.id ? "Updated" : "Added");
            setDialogOpen(false);
            await loadRoutines();
            await loadAllRoutines();
        } catch { toast.error("Failed to save"); }
        finally { setSubmitting(false); }
    };

    const [copyFromDay, setCopyFromDay] = useState("0");
    const [copyToDay, setCopyToDay] = useState("1");
    const [copyingDay, setCopyingDay] = useState(false);

    const confirmDeleteRoutine = async () => {
        if (!deleteRoutineConfirm.id) return;
        setDeleteRoutineConfirm((prev) => ({ ...prev, loading: true }));
        try {
            const res = await fetch(`/api/administration/routine?id=${deleteRoutineConfirm.id}`, { method: "DELETE" });
            if (!res.ok) {
                const errJson = (await res.json().catch(() => ({}))) as { error?: string };
                toast.error(errJson.error || `Failed to delete period (${res.status})`);
                setDeleteRoutineConfirm((prev) => ({ ...prev, loading: false }));
                return;
            }
            const result = await res.json();
            if (!result.success) {
                toast.error(result.error || "Failed to delete period");
                setDeleteRoutineConfirm((prev) => ({ ...prev, loading: false }));
                return;
            }
            toast.success("Period deleted");
            setDeleteRoutineConfirm({ open: false, id: null, loading: false });
            await loadRoutines();
            await loadAllRoutines();
        } catch {
            toast.error("Failed to delete period");
            setDeleteRoutineConfirm((prev) => ({ ...prev, loading: false }));
        }
    };

    const hasConflict = (r: ClassRoutine) => {
        return allRoutines.some((other) =>
            other.id !== r.id && other.teacher_id === r.teacher_id && other.day_of_week === r.day_of_week &&
            timesOverlap(other.start_time, other.end_time, r.start_time, r.end_time) &&
            other.class_id !== r.class_id
        );
    };

    const hasWarning = (r: ClassRoutine) => {
        return allRoutines.some((other) =>
            other.id !== r.id && other.teacher_id === r.teacher_id && other.day_of_week === r.day_of_week &&
            timesOverlap(other.start_time, other.end_time, r.start_time, r.end_time) &&
            other.class_id === r.class_id
        );
    };

    const globalConflicts = useMemo(() => {
        const conflicts: { teacherName: string; day: string; details: string }[] = [];
        const byTeacherDay = new Map<string, ClassRoutine[]>();
        for (const r of allRoutines) {
            const key = `${r.teacher_id}__${r.day_of_week}`;
            if (!byTeacherDay.has(key)) byTeacherDay.set(key, []);
            byTeacherDay.get(key)!.push(r);
        }
        for (const [, group] of byTeacherDay) {
            for (let i = 0; i < group.length; i++) {
                for (let j = i + 1; j < group.length; j++) {
                    const a = group[i], b = group[j];
                    if (timesOverlap(a.start_time, a.end_time, b.start_time, b.end_time)) {
                        if (a.class_id === b.class_id) continue;
                        conflicts.push({ teacherName: getName(teachers, a.teacher_id), day: DAY_NAMES[a.day_of_week] || `Day ${a.day_of_week}`, details: `${formatTime12(a.start_time)} - ${formatTime12(a.end_time)} vs ${formatTime12(b.start_time)} - ${formatTime12(b.end_time)}` });
                    }
                }
            }
        }
        return conflicts;
    }, [allRoutines, teachers]);

    const globalWarnings = useMemo(() => {
        const warnings: { teacherName: string; day: string; details: string }[] = [];
        const byTeacherDay = new Map<string, ClassRoutine[]>();
        for (const r of allRoutines) {
            const key = `${r.teacher_id}__${r.day_of_week}`;
            if (!byTeacherDay.has(key)) byTeacherDay.set(key, []);
            byTeacherDay.get(key)!.push(r);
        }
        for (const [, group] of byTeacherDay) {
            for (let i = 0; i < group.length; i++) {
                for (let j = i + 1; j < group.length; j++) {
                    const a = group[i], b = group[j];
                    if (timesOverlap(a.start_time, a.end_time, b.start_time, b.end_time)) {
                        if (a.class_id === b.class_id) {
                            warnings.push({ teacherName: getName(teachers, a.teacher_id), day: DAY_NAMES[a.day_of_week] || `Day ${a.day_of_week}`, details: `${formatTime12(a.start_time)}-${formatTime12(a.end_time)} (${getName(classes, a.class_id)})` });
                        }
                    }
                }
            }
        }
        return warnings;
    }, [allRoutines, teachers, classes]);

    const handlePrint = async () => {
        try {
        const {
            wrapInPrintHtml,
            renderCompactHeader,
            renderDocTitle,
            renderSignatureBlocks,
            renderDocFooter,
        } = await import("@/lib/print-document-builder");
        const headerCells = periodSlots
            .map(
                (slot) =>
                    `<th class="pd-text-center">
                        <div style="font-weight: 600; font-size: 9.5pt;">Period ${escapeHtml(slot.period)}</div>
                        <div data-regular="true" style="font-size: 8pt; color: var(--p-ink-2); font-weight: 450;">${escapeHtml(formatTime12(slot.start))} – ${escapeHtml(formatTime12(slot.end))}</div>
                    </th>`
            )
            .join("");

        const bodyRows = workingDays
            .map((dayName, dayIndex) => {
                const cells = periodSlots
                    .map((slot) => {
                        const entries = findRoutinesForSlot(dayIndex, slot);
                        if (entries.length === 0) return `<td class="pd-text-center" style="color: var(--p-ink-3); font-size: 11pt;">—</td>`;
                        if (viewMode === "class") {
                            const parts = entries.map((entry) => {
                                const teacher = getTeacher(entry.teacher_id);
                                const subjName = getName(allSubjects, entry.subject_id);
                                const roomName = entry.room_id ? getName(rooms, entry.room_id) : "";
                                return `
                                    <div style="padding: 1.5mm 0; text-align: center;">
                                        <div data-emphasis="true" style="font-size: 9.8pt; color: var(--p-ink); line-height: 1.25;">${escapeHtml(subjName)}</div>
                                        <div style="font-size: 8.5pt; color: var(--p-ink-2); margin-top: 0.8mm; line-height: 1.1;">
                                            <span>${escapeHtml(teacher?.name || "")}</span>
                                            ${teacher?.phone ? `<span style="font-family: var(--p-font-sans); font-variant-numeric: tabular-nums; font-size: 7.5pt; display: block; color: var(--p-ink-3);">${escapeHtml(teacher.phone)}</span>` : ""}
                                            ${roomName ? `<span style="font-size: 7.5pt; display: block; color: var(--p-ink-3); margin-top: 0.4mm;">Room: ${escapeHtml(roomName)}</span>` : ""}
                                        </div>
                                    </div>
                                `;
                            });
                            return `<td>${parts.join("")}</td>`;
                        } else {
                            const parts = entries.map((entry) => {
                                const subjName = getName(allSubjects, entry.subject_id);
                                const roomName = entry.room_id ? getName(rooms, entry.room_id) : "";
                                return `
                                    <div style="padding: 1.5mm 0; text-align: center;">
                                        <div data-emphasis="true" style="font-size: 9.8pt; color: var(--p-ink); line-height: 1.25;">${escapeHtml(getName(classes, entry.class_id))} (${escapeHtml(getName(allSections, entry.section_id))})</div>
                                        <div style="font-size: 8.5pt; color: var(--p-ink-2); margin-top: 0.8mm; line-height: 1.1;">
                                            <span>${escapeHtml(subjName)}</span>
                                            ${roomName ? `<span style="font-size: 7.5pt; display: block; color: var(--p-ink-3); margin-top: 0.4mm;">Room: ${escapeHtml(roomName)}</span>` : ""}
                                        </div>
                                    </div>
                                `;
                            });
                            return `<td>${parts.join("")}</td>`;
                        }
                    })
                    .join("");
                return `<tr><td class="pd-text-center" data-emphasis="true" style="width: 28mm; background-color: var(--p-fill);">${escapeHtml(dayName)}</td>${cells}</tr>`;
            })
            .join("");

        const sessionYear = String(schoolInfo?.current_academic_year || new Date().getFullYear());
        const scopeMetaHtml =
            viewMode === "class"
                ? `<div><strong>CLASS:</strong> ${escapeHtml(selectedClassName)} &nbsp;|&nbsp; <strong>SECTION:</strong> ${escapeHtml(selectedSectionName)}</div>`
                : `<div><strong>FACULTY MEMBER:</strong> ${escapeHtml(getName(teachers, selectedTeacher))}</div>`;

        const bodyContent = `
            ${renderCompactHeader(schoolInfo)}

            ${renderDocTitle("CLASS ROUTINE & SCHEDULE")}

            <div class="pd-meta-row">
                ${scopeMetaHtml}
                <div><strong>SESSION:</strong> ${escapeHtml(sessionYear)}</div>
                <div><strong>WORKING DAYS:</strong> ${workingDays.length} Days</div>
                <div><strong>PERIODS / DAY:</strong> ${periodSlots.length} Slots</div>
            </div>

            <table class="pd-table" style="margin-top: 2mm; margin-bottom: 5mm;">
                <thead>
                    <tr>
                        <th class="pd-text-center" style="width: 28mm;">Day</th>
                        ${headerCells}
                    </tr>
                </thead>
                <tbody>
                    ${bodyRows}
                </tbody>
            </table>

            ${renderSignatureBlocks([
            { title: "Class Teacher" },
            { title: "Academic In-Charge" },
            {
                title: "Principal",
                name: schoolInfo?.principal_name || undefined,
            }
        ])}

            ${renderDocFooter({
            docNo: generateDocumentCode("CRT"),
            website: schoolInfo?.website || undefined,
        })}
        `;

        const html = wrapInPrintHtml({
            title: `Class_Routine_${viewMode === "class" ? `${selectedClassName}_${selectedSectionName}` : getName(teachers, selectedTeacher)}`,
            body: bodyContent,
            orientation: "landscape",
            theme: "minimal",
            minimalVariant: "landscape",
            school: schoolInfo,
        });

        setPrintPreview({
            open: true,
            title: `Class Routine — ${viewMode === "class" ? `${selectedClassName} (${selectedSectionName})` : getName(teachers, selectedTeacher)}`,
            html,
        });
        } catch {
            toast.error("Failed to prepare routine for printing. Please try again.");
        }
    };

    if (loading) {
        return (<div className="space-y-6"><Skeleton className="h-8 w-48" /><Skeleton className="h-64 w-full" /></div>);
    }

    const selectedClassName = getName(classes, selectedClass);
    const selectedSectionName = getName(sections, selectedSection);
    const hasSelection = viewMode === "class" ? (selectedClass && selectedSection) : selectedTeacher;

    // For teacher view dialog, use dialog-specific subjects; for class view use main subjects
    const activeSubjects = viewMode === "teacher" ? dialogSubjects : subjects;

    return (
        <div className="space-y-6 min-w-0">
            {/* Header */}
            <PageHeader
                icon={CalendarCheck}
                title="Class Routine"
                className="no-print"
                actions={
                    <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 w-full sm:w-auto">
                        <Button
                            asChild
                            variant="outline"
                            size="sm"
                            className={`w-full sm:w-auto min-w-0 gap-1.5 ${!hasSelection ? "col-span-2 sm:col-span-1" : ""}`}
                        >
                            <Link href="/administration/routine/settings">
                                <Settings size={15} strokeWidth={1.5} /> Settings
                            </Link>
                        </Button>
                        {hasSelection && (
                            <Button variant="outline" size="sm" onClick={handlePrint} className="w-full sm:w-auto min-w-0 gap-1.5">
                                <Printer size={16} strokeWidth={1.5} /> Print
                            </Button>
                        )}
                    </div>
                }
            />

            {/* Conflict Alerts */}
            {loadError && (
                <div
                    role="alert"
                    className="rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 no-print"
                >
                    <div className="flex items-start sm:items-center gap-2.5 text-sm text-destructive">
                        <WarningCircle className="h-4 w-4 shrink-0 mt-0.5 sm:mt-0" />
                        <span>Failed to load routine data: {loadError}</span>
                    </div>
                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                            void loadInitialData();
                            void loadAllRoutines();
                        }}
                        className="shrink-0"
                    >
                        <RotateCcw size={14} className="mr-1.5" />
                        Retry
                    </Button>
                </div>
            )}

            {globalConflicts.length > 0 && (
                <div className="rounded-lg border border-[var(--danger-border)] bg-[var(--danger-bg)] p-3 no-print mb-3">
                    <div className="flex items-start gap-2">
                        <Warning size={16} strokeWidth={1.5} className="text-[var(--danger-text)] shrink-0 mt-0.5" />
                        <div>
                            <p className="text-sm font-medium text-[var(--danger-text)]">{globalConflicts.length} Conflict{globalConflicts.length > 1 ? "s" : ""} Detected</p>
                            {globalConflicts.slice(0, 3).map((c, i) => (
                                <p key={i} className="text-xs text-[var(--danger-text)]/90 mt-0.5"><span className="font-medium">{c.teacherName}</span> — {c.day}: {c.details}</p>
                            ))}
                        </div>
                    </div>
                </div>
            )}

            {/* Warning Alerts */}
            {globalWarnings.length > 0 && (
                <div className="rounded-lg border border-[var(--warning-border)] bg-[var(--warning-bg)] p-3 no-print mb-3">
                    <div className="flex items-start gap-2">
                        <Warning size={16} strokeWidth={1.5} className="text-[var(--warning-text)] shrink-0 mt-0.5" />
                        <div>
                            <p className="text-sm font-medium text-[var(--warning-text)]">{globalWarnings.length} Warning{globalWarnings.length > 1 ? "s" : ""} Detected</p>
                            {globalWarnings.slice(0, 3).map((w, i) => (
                                <p key={i} className="text-xs text-[var(--warning-text)]/90 mt-0.5"><span className="font-medium">{w.teacherName}</span> — {w.day}: {w.details}</p>
                            ))}
                        </div>
                    </div>
                </div>
            )}

            {/* View Toggle & Filters */}
            <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3 flex-wrap no-print">
                <SegmentedControl<ViewMode>
                    ariaLabel="Routine view mode"
                    size="sm"
                    value={viewMode}
                    onValueChange={setViewMode}
                    options={[
                        {
                            value: "class",
                            label: "Class View",
                            icon: <GridFour className="h-3.5 w-3.5" />,
                        },
                        {
                            value: "teacher",
                            label: "Teacher View",
                            icon: <Users className="h-3.5 w-3.5" />,
                        },
                    ]}
                />
                {viewMode === "class" ? (
                    <>
                        <Select value={selectedClass} onValueChange={setSelectedClass}><SelectTrigger className="w-full sm:w-[160px]"><SelectValue placeholder="Select Class" /></SelectTrigger><SelectContent>{classes.map((c) => (<SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>))}</SelectContent></Select>
                        <Select value={selectedSection} onValueChange={setSelectedSection}><SelectTrigger className="w-full sm:w-[160px]"><SelectValue placeholder="Select Section" /></SelectTrigger><SelectContent>{sections.map((s) => (<SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>))}</SelectContent></Select>
                        {selectedClass && selectedSection && (
                            <div className="flex items-center gap-1.5 flex-wrap border border-border rounded-xl px-2 py-1 bg-card">
                                <span className="text-xs text-muted-foreground font-medium">Copy Day:</span>
                                <Select value={copyFromDay} onValueChange={setCopyFromDay}>
                                    <SelectTrigger className="h-7 w-[105px]"><SelectValue /></SelectTrigger>
                                    <SelectContent>
                                        {workingDays.map((d, idx) => (<SelectItem key={idx} value={String(idx)}>{d}</SelectItem>))}
                                    </SelectContent>
                                </Select>
                                <span className="text-xs text-muted-foreground">to</span>
                                <Select value={copyToDay} onValueChange={setCopyToDay}>
                                    <SelectTrigger className="h-7 w-[105px]"><SelectValue /></SelectTrigger>
                                    <SelectContent>
                                        {workingDays.map((d, idx) => (<SelectItem key={idx} value={String(idx)}>{d}</SelectItem>))}
                                    </SelectContent>
                                </Select>
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="xs"
                                    disabled={copyingDay}
                                    onClick={() => handleCopyDaySchedule()}
                                    className="h-7 px-2 text-xs gap-1"
                                >
                                    <Copy className="size-3" /> {copyingDay ? "Copying..." : "Copy"}
                                </Button>
                            </div>
                        )}
                    </>
                ) : (
                    <Select value={selectedTeacher} onValueChange={setSelectedTeacher}><SelectTrigger className="w-full sm:w-[220px]"><SelectValue placeholder="Select Teacher" /></SelectTrigger><SelectContent>{teachers.map((t) => (<SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>))}</SelectContent></Select>
                )}
                {teachers.length === 0 && (<div className="flex items-center gap-1.5 text-[var(--warning-text)] text-sm"><WarningCircle size={16} strokeWidth={1.5} /><span>Add teachers first</span></div>)}
            </div>

            {/* Print Header with School Info */}
            <div className="print-header">
                <h2 style={{ fontSize: 22, fontWeight: 700, fontVariationSettings: '"GRAD" 200', margin: 0, lineHeight: 1.15 }}>
                    {schoolInfo?.name || INSTITUTION_DEFAULTS.name}
                </h2>
                {schoolInfo?.address && (
                    <p style={{ fontSize: 12, margin: "4px 0 0" }}>{schoolInfo.address}</p>
                )}
                {formatInstitutionContactLine(schoolInfo) && (
                    <p style={{ fontSize: 11, margin: "2px 0 0", color: "#334155" }}>
                        {formatInstitutionContactLine(schoolInfo)}
                    </p>
                )}
                <div className="print-header-divider">
                    <p>
                        {viewMode === "class"
                            ? `Class: ${selectedClassName} — Section: ${selectedSectionName}`
                            : `Teacher: ${getName(teachers, selectedTeacher)}`}
                    </p>
                    <p>Weekly Class Routine</p>
                </div>
            </div>

            {/* TABLE GRID */}
            {hasSelection ? (
                <>
                    {/* Mobile Day Switcher + Vertical Period Timeline */}
                    <div className="md:hidden no-print space-y-3">
                        <Select
                            value={String(Math.min(selectedMobileDay, Math.max(0, workingDays.length - 1)))}
                            onValueChange={(v) => setSelectedMobileDay(Number(v))}
                        >
                            <SelectTrigger
                                aria-label="Filter routine by day"
                                className="w-full h-11"
                            >
                                <SelectValue placeholder="Select day" />
                            </SelectTrigger>
                            <SelectContent>
                                {workingDays.map((dayName, dayIdx) => {
                                    const dayCount = periodSlots.reduce((acc, s) => acc + findRoutinesForSlot(dayIdx, s).length, 0);
                                    return (
                                        <SelectItem key={dayName} value={String(dayIdx)}>
                                            {dayCount > 0 ? `${dayName} (${dayCount})` : dayName}
                                        </SelectItem>
                                    );
                                })}
                            </SelectContent>
                        </Select>

                        <div className="space-y-2.5">
                            {(() => {
                                const activeDay = Math.min(selectedMobileDay, Math.max(0, workingDays.length - 1));
                                return periodSlots.map((slot) => {
                                    const entries = findRoutinesForSlot(activeDay, slot);
                                    const anyConflict = entries.some((e) => hasConflict(e));
                                    const anyWarning = !anyConflict && entries.some((e) => hasWarning(e));

                                    return (
                                        <div
                                            key={slot.period}
                                            className={`rounded-xl border p-3.5 space-y-2.5 bg-card ${anyConflict
                                                ? "border-[var(--danger-border)] bg-[var(--danger-bg)]/40"
                                                : anyWarning
                                                    ? "border-[var(--warning-border)] bg-[var(--warning-bg)]/40"
                                                    : "border-border"
                                                }`}
                                        >
                                            <div className="flex items-center justify-between gap-2">
                                                <div className="flex items-center gap-2">
                                                    <Badge variant="secondary" className="font-mono text-[13px] tabular-nums">
                                                        Period {slot.period}
                                                    </Badge>
                                                    <span className="text-xs font-mono text-text-muted tabular-nums">
                                                        {formatTime12(slot.start)} – {formatTime12(slot.end)}
                                                    </span>
                                                </div>
                                                <Button
                                                    type="button"
                                                    variant="ghost"
                                                    size="xs"
                                                    onClick={() => openCellDialog(activeDay, slot)}
                                                    className="h-8 px-2 text-xs text-primary"
                                                >
                                                    <Plus className="size-3.5 mr-1" />
                                                    Add
                                                </Button>
                                            </div>

                                            {entries.length === 0 ? (
                                                <button
                                                    type="button"
                                                    onClick={() => openCellDialog(activeDay, slot)}
                                                    className="w-full min-h-[44px] rounded-lg border border-dashed border-border text-xs text-text-muted hover:text-foreground hover:border-border-strong transition-colors cursor-pointer"
                                                >
                                                    Tap to assign period
                                                </button>
                                            ) : (
                                                <div className="space-y-2">
                                                    {entries.map((entry) => {
                                                        const teacher = getTeacher(entry.teacher_id);
                                                        const conflict = hasConflict(entry);
                                                        const warning = !conflict && hasWarning(entry);
                                                        return (
                                                            <div
                                                                key={entry.id}
                                                                className="flex items-center justify-between gap-2 rounded-lg border border-border bg-background px-3 py-2.5"
                                                            >
                                                                <button
                                                                    type="button"
                                                                    onClick={() => openCellDialog(activeDay, slot, entry.id)}
                                                                    className="flex-1 text-left min-w-0 cursor-pointer"
                                                                >
                                                                    <p className="text-sm font-semibold text-foreground truncate flex items-center gap-1.5">
                                                                        {viewMode === "class"
                                                                            ? getName(allSubjects, entry.subject_id)
                                                                            : `${getName(classes, entry.class_id)} (${getName(allSections, entry.section_id)})`}
                                                                        {conflict && <Warning className="size-3.5 text-[var(--danger-text)] shrink-0" />}
                                                                        {warning && <Warning className="size-3.5 text-[var(--warning-text)] shrink-0" />}
                                                                    </p>
                                                                    <p className="text-xs text-text-muted truncate mt-0.5">
                                                                        {viewMode === "class"
                                                                            ? teacher?.name || "Unassigned"
                                                                            : getName(allSubjects, entry.subject_id)}
                                                                    </p>
                                                                </button>
                                                                <Button
                                                                    type="button"
                                                                    variant="ghost"
                                                                    size="icon-xs"
                                                                    aria-label="Delete period"
                                                                    onClick={() =>
                                                                        setDeleteRoutineConfirm({
                                                                            open: true,
                                                                            id: entry.id,
                                                                            loading: false,
                                                                        })
                                                                    }
                                                                    className="size-9 text-text-muted hover:text-[var(--danger-text)] hover:bg-[var(--danger-bg)] shrink-0"
                                                                >
                                                                    <Trash className="size-4" />
                                                                </Button>
                                                            </div>
                                                        );
                                                    })}
                                                </div>
                                            )}
                                        </div>
                                    );
                                });
                            })()}
                        </div>
                    </div>

                    {/* Desktop Weekly Table Grid */}
                    <div className="hidden md:block print:block routine-table-wrapper">
                        <table className="routine-table">
                            <thead>
                                <tr>
                                    <th className="day-header">Day</th>
                                    {periodSlots.map((slot) => (
                                        <th key={slot.period} className="period-header">
                                            <div>Period {slot.period}</div>
                                            <div data-regular="true" style={{ fontSize: 10, fontWeight: 450, opacity: 0.85 }}>{formatTime12(slot.start)} - {formatTime12(slot.end)}</div>
                                        </th>
                                    ))}
                                </tr>
                            </thead>
                            <tbody>
                                {workingDays.map((dayName, dayIndex) => (
                                    <tr key={dayIndex}>
                                        <td className="day-cell"><span className="font-semibold text-xs">{dayName}</span></td>
                                        {periodSlots.map((slot) => {
                                            const entries = findRoutinesForSlot(dayIndex, slot);
                                            const anyConflict = entries.some((e) => hasConflict(e));
                                            const anyWarning = !anyConflict && entries.some((e) => hasWarning(e));

                                            return (
                                                <td
                                                    key={slot.period}
                                                    className={`period-cell ${entries.length > 0 ? "filled" : "empty"} ${anyConflict ? "conflict" : ""} ${anyWarning ? "warning" : ""}`}
                                                >
                                                    {entries.length > 0 ? (
                                                        <div className="cell-content multi-cell">
                                                            {entries.map((entry, idx) => {
                                                                const conflict = hasConflict(entry);
                                                                const warning = !conflict && hasWarning(entry);
                                                                const teacher = getTeacher(entry.teacher_id);
                                                                return (
                                                                    <div key={entry.id} className={`multi-entry ${idx > 0 ? "multi-entry-border" : ""}`}>
                                                                        {conflict && <Warning size={10} strokeWidth={1.5} className="text-[var(--danger-text)] absolute top-0 right-0 no-print" />}
                                                                        {warning && <Warning size={10} strokeWidth={1.5} className="text-[var(--warning-text)] absolute top-0 right-0 no-print" />}
                                                                        <button
                                                                            type="button"
                                                                            className="multi-entry-content text-left w-full"
                                                                            onClick={() => openCellDialog(dayIndex, slot, entry.id)}
                                                                        >
                                                                            {viewMode === "class" ? (
                                                                                <>
                                                                                    <div className="subject-name">{getName(allSubjects, entry.subject_id)}</div>
                                                                                    <div className="teacher-name">{teacher?.name || ""}</div>
                                                                                    {teacher?.phone && <div className="teacher-phone">{teacher.phone}</div>}
                                                                                </>
                                                                            ) : (
                                                                                <>
                                                                                    <div className="subject-name">{getName(classes, entry.class_id)} — {getName(allSections, entry.section_id)}</div>
                                                                                    <div className="teacher-name">{getName(allSubjects, entry.subject_id)}</div>
                                                                                </>
                                                                            )}
                                                                        </button>
                                                                        <button type="button" onClick={() => setDeleteRoutineConfirm({ open: true, id: entry.id, loading: false })} className="delete-btn no-print" title="Delete period" aria-label="Delete period">
                                                                            <Trash size={12} strokeWidth={1.5} />
                                                                        </button>
                                                                    </div>
                                                                );
                                                            })}
                                                            <button
                                                                type="button"
                                                                onClick={() => openCellDialog(dayIndex, slot)}
                                                                className="add-more-btn no-print"
                                                                title="Add another subject"
                                                                aria-label="Add another subject"
                                                            >
                                                                <Plus size={12} strokeWidth={2} />
                                                            </button>
                                                        </div>
                                                    ) : (
                                                        <button
                                                            type="button"
                                                            onClick={() => openCellDialog(dayIndex, slot)}
                                                            aria-label={`Assign period ${slot.period} on ${dayName}`}
                                                            className="empty-cell-btn"
                                                        >
                                                            —
                                                        </button>
                                                    )}
                                                </td>
                                            );
                                        })}
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>

                </>
            ) : (
                <div className="flex flex-col items-center justify-center py-16 text-center border border-border rounded-xl bg-card shadow-[var(--shadow-card)] no-print">
                    <CalendarCheck className="h-12 w-12 text-muted-foreground mb-4" />
                    <h3 className="font-semibold text-lg mb-1">{viewMode === "class" ? "Select Class & Section" : "Select a Teacher"}</h3>
                    <p className="text-sm text-muted-foreground max-w-sm">{viewMode === "class" ? "Choose a class and section to view or manage the weekly routine." : "Choose a teacher to view their weekly schedule."}</p>
                </div>
            )}

            {/* Teacher Quick Overview */}
            {viewMode === "class" && !selectedClass && teachers.length > 0 && (
                <div className="no-print">
                    <h3 className="text-sm font-semibold mb-3 flex items-center gap-2"><Users size={16} strokeWidth={1.5} className="text-muted-foreground" /> Teacher Overview</h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                        {teachers.map((t) => {
                            const count = allRoutines.filter((r) => r.teacher_id === t.id).length;
                            const conflict = globalConflicts.some((c) => c.teacherName === t.name);
                            return (
                                <button type="button" key={t.id} onClick={() => { setViewMode("teacher"); setSelectedTeacher(t.id); }}
                                    className={`text-left rounded-lg p-3 transition-colors ${conflict ? "bg-[var(--danger-bg)] border border-[var(--danger-border)] hover:opacity-90" : "bg-accent/50 hover:bg-accent"}`}>
                                    <div className="flex items-center justify-between">
                                        <span className="text-sm font-medium truncate">{t.name}</span>
                                        <Badge variant="secondary" className="text-[13px] ml-2 shrink-0">{count}</Badge>
                                    </div>
                                    <div className="text-[13px] text-muted-foreground mt-0.5">{t.designation || t.subject_specialty || "Teacher"}</div>
                                    {conflict && (<div className="flex items-center gap-1 mt-1"><Warning size={12} strokeWidth={1.5} className="text-[var(--danger-text)]" /><span className="text-[13px] text-[var(--danger-text)] font-medium">Has conflicts</span></div>)}
                                </button>
                            );
                        })}
                    </div>
                </div>
            )}

            {/* Add/Edit Period Modal (Bottom Sheet on mobile) */}
            <Credenza open={dialogOpen} onOpenChange={setDialogOpen}>
                <CredenzaContent className="sm:max-w-md">
                    <CredenzaHeader>
                        <CredenzaTitle>{formData.id ? "Edit" : "Add"} — {DAY_NAMES[formData.day_of_week]}, {formatTime12(formData.start_time)} - {formatTime12(formData.end_time)}</CredenzaTitle>
                    </CredenzaHeader>
                    <form onSubmit={(e) => { e.preventDefault(); handleSave(); }} className="grid gap-4 py-2">
                        {conflictWarnings.length > 0 && (
                            <div className="rounded-lg border border-[var(--danger-border)] bg-[var(--danger-bg)] p-3">
                                <div className="flex items-center gap-1.5 mb-1"><Warning size={16} strokeWidth={1.5} className="text-[var(--danger-text)]" /><span className="text-sm font-medium text-[var(--danger-text)]">Conflict Warning</span></div>
                                {conflictWarnings.map((w, i) => (<p key={i} className="text-xs text-[var(--danger-text)] mt-0.5">{w}</p>))}
                            </div>
                        )}

                        {/* Teacher view: need to pick class + section */}
                        {viewMode === "teacher" && (
                            <>
                                <div className="grid gap-1.5">
                                    <Label>Class *</Label>
                                    <Select value={dialogClassId} onValueChange={setDialogClassId}>
                                        <SelectTrigger><SelectValue placeholder="Select Class" /></SelectTrigger>
                                        <SelectContent>{classes.map((c) => (<SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>))}</SelectContent>
                                    </Select>
                                </div>
                                <div className="grid gap-1.5">
                                    <Label>Section *</Label>
                                    <Select value={dialogSectionId} onValueChange={setDialogSectionId}>
                                        <SelectTrigger><SelectValue placeholder="Select Section" /></SelectTrigger>
                                        <SelectContent>{dialogSections.map((s) => (<SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>))}</SelectContent>
                                    </Select>
                                </div>
                            </>
                        )}

                        <div className="grid gap-1.5">
                            <Label>Subject *</Label>
                            <Select value={formData.subject_id} onValueChange={(v) => setFormData((p) => ({ ...p, subject_id: v }))}>
                                <SelectTrigger><SelectValue placeholder="Select Subject" /></SelectTrigger>
                                <SelectContent>{activeSubjects.map((s) => (<SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>))}</SelectContent>
                            </Select>
                        </div>
                        <div className="grid gap-1.5">
                            <Label>Teacher *</Label>
                            <Select value={formData.teacher_id} onValueChange={(v) => setFormData((p) => ({ ...p, teacher_id: v }))}>
                                <SelectTrigger><SelectValue placeholder="Select Teacher" /></SelectTrigger>
                                <SelectContent>{teachers.map((t) => (<SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>))}</SelectContent>
                            </Select>
                        </div>
                        <Button type="submit" disabled={submitting} className="mt-2">{submitting ? "Saving..." : formData.id ? "Update" : "Add Period"}</Button>
                    </form>
                </CredenzaContent>
            </Credenza>

            {/* Styles */}
            <style jsx global>{`
                .print-header { display: none; text-align: center; }

                /* ── Routine Table — Design System Theme ── */
                .routine-table-wrapper {
                    width: 100%;
                    max-width: 100%;
                    overflow-x: auto;
                    border-radius: 8px;
                    border: 1px solid var(--border);
                    box-shadow: none;
                    background: var(--surface);
                }
                .dark .routine-table-wrapper {
                    border-color: var(--border);
                }
                .routine-table {
                    width: 100%;
                    min-width: max-content;
                    border-collapse: separate;
                    border-spacing: 0;
                    font-size: 12px;
                }
                .routine-table th, .routine-table td {
                    border-right: 1px solid var(--border);
                    border-bottom: 1px solid var(--border);
                    padding: 7px 8px;
                    text-align: center;
                    vertical-align: middle;
                }
                .routine-table th:last-child, .routine-table td:last-child { border-right: none; }
                .routine-table tbody tr:last-child td { border-bottom: none; }
                .dark .routine-table th, .dark .routine-table td { border-color: var(--border); }

                /* Header row — Neutral Institutional Slate */
                .day-header {
                    background: var(--muted);
                    color: var(--foreground);
                    font-weight: 600;
                    font-size: 11px;
                    text-transform: uppercase;
                    letter-spacing: 0.06em;
                    width: 86px;
                    min-width: 86px;
                    border-color: var(--border) !important;
                }
                .period-header {
                    background: var(--muted);
                    color: var(--foreground);
                    font-size: 11px;
                    padding: 8px 6px;
                    min-width: 100px;
                    border-color: var(--border) !important;
                }

                /* Day column cells */
                .day-cell {
                    background: var(--surface-sunken);
                    font-weight: 500;
                    font-size: 11px;
                    text-transform: uppercase;
                    letter-spacing: 0.04em;
                    white-space: nowrap;
                    color: var(--foreground);
                }
                .dark .day-cell { background: var(--surface-sunken); color: var(--foreground); }

                /* Alternating row stripes */
                .routine-table tbody tr:nth-child(even) .day-cell { background: var(--muted); }
                .routine-table tbody tr:nth-child(even) .period-cell { background: var(--card); }
                .dark .routine-table tbody tr:nth-child(even) .day-cell { background: var(--surface-sunken); }
                .dark .routine-table tbody tr:nth-child(even) .period-cell { background: var(--surface-sunken); }

                /* Period cells */
                .period-cell {
                    position: relative;
                    min-height: 60px;
                    transition: all 0.15s ease;
                    cursor: pointer;
                    background: var(--surface);
                }
                .period-cell.empty:hover {
                    background: var(--muted) !important;
                    box-shadow: inset 0 0 0 1px var(--border-strong);
                }
                .period-cell.filled {
                    background: var(--surface);
                }
                .period-cell.filled:hover {
                    background: var(--muted);
                    box-shadow: inset 0 0 0 1px var(--primary);
                }
                .period-cell.conflict {
                    background: var(--danger-soft) !important;
                    box-shadow: inset 0 0 0 1px var(--destructive);
                }
                .dark .period-cell.conflict { background: var(--danger-soft) !important; }
                .period-cell.warning {
                    background: var(--warning-soft) !important;
                    box-shadow: inset 0 0 0 1px var(--warning);
                }
                .dark .period-cell.warning { background: var(--warning-soft) !important; }

                /* Cell content */
                .cell-content { position: relative; }
                .subject-name {
                    font-weight: 450;
                    font-size: 11.5px;
                    line-height: 1.3;
                    color: var(--foreground);
                }
                .teacher-name {
                    font-size: 10px;
                    color: var(--text-muted);
                    margin-top: 2px;
                    font-weight: 400;
                }
                .teacher-phone {
                    font-size: 9px;
                    color: var(--text-muted);
                    opacity: 0.65;
                    margin-top: 1px;
                }
                .empty-cell-btn {
                    width: 100%;
                    min-height: 44px;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    background: transparent;
                    border: none;
                    border-radius: 4px;
                    cursor: pointer;
                    color: var(--text-muted);
                    opacity: 0.45;
                    font-size: 14px;
                    transition: opacity 0.15s ease;
                }
                .empty-cell-btn:hover,
                .empty-cell-btn:focus-visible {
                    opacity: 0.9;
                    outline: 2px solid var(--ring);
                    outline-offset: -2px;
                }

                /* Multi-subject cell */
                .multi-cell {
                    display: flex;
                    flex-direction: column;
                    gap: 0;
                }
                .multi-entry {
                    position: relative;
                    padding: 3px 2px;
                    cursor: pointer;
                    border-radius: 4px;
                    transition: background 0.15s;
                }
                .multi-entry:hover {
                    background: var(--surface-hover);
                }
                .multi-entry-border {
                    border-top: 1px dashed var(--border);
                }
                .multi-entry-content {
                    cursor: pointer;
                    background: transparent;
                    border: none;
                    padding: 0;
                    font: inherit;
                    color: inherit;
                    display: block;
                    width: 100%;
                }

                /* Add more button in multi-cell */
                .add-more-btn {
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    margin: 3px auto 0;
                    width: 20px;
                    height: 20px;
                    border-radius: 50%;
                    border: 1.5px dashed var(--border-strong);
                    color: var(--text-muted);
                    background: none;
                    cursor: pointer;
                    opacity: 0;
                    transition: all 0.15s ease;
                }
                .period-cell:hover .add-more-btn {
                    opacity: 1;
                }
                .add-more-btn:hover {
                    border-color: var(--primary);
                    color: var(--primary);
                    background: var(--primary-tint);
                }

                /* Delete button */
                .delete-btn {
                    position: absolute;
                    top: -2px;
                    right: -2px;
                    opacity: 0;
                    padding: 3px;
                    border-radius: 6px;
                    transition: all 0.15s ease;
                    color: var(--muted-foreground);
                    background: none;
                    border: none;
                    cursor: pointer;
                }
                .multi-entry:hover .delete-btn { opacity: 1; }
                .period-cell:hover .delete-btn { opacity: 1; }
                .delete-btn:hover {
                    color: var(--destructive);
                    background: var(--danger-soft);
                }
            `}</style>

            <ConfirmDialog
                open={reassignInfo !== null}
                onOpenChange={(open) => { if (!open) setReassignInfo(null); }}
                title="Subject already assigned"
                description={
                    reassignInfo
                        ? `"${reassignInfo.subjectName}" is currently assigned to "${reassignInfo.from}". Change the teacher to "${reassignInfo.to}"?`
                        : ""
                }
                confirmLabel="Change teacher"
                onConfirm={() => { setReassignInfo(null); void handleSave(true); }}
            />

            <ConfirmDialog
                open={deleteRoutineConfirm.open}
                onOpenChange={(open) => setDeleteRoutineConfirm((prev) => ({ ...prev, open }))}
                title="Delete Timetable Period?"
                description="Are you sure you want to remove this period from the schedule? This action cannot be undone."
                confirmLabel="Delete Period"
                variant="destructive"
                loading={deleteRoutineConfirm.loading}
                onConfirm={confirmDeleteRoutine}
            />

            <PrintPreviewModal
                open={printPreview.open}
                onOpenChange={(open) => setPrintPreview((prev) => ({ ...prev, open }))}
                title={printPreview.title}
                html={printPreview.html}
                landscape
            />
        </div>
    );
}
