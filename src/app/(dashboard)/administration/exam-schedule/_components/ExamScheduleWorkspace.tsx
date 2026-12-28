// Exam Schedule — Grid layout with Shift management, instructions, print
"use client";

import { useEffect, useState, useMemo, useCallback, useRef } from "react";
import type { PostgrestError } from "@supabase/supabase-js";
import { useQueryClient } from "@tanstack/react-query";
import { queryKeys } from "@/lib/queries/query-keys";
import { INSTITUTION_DEFAULTS, ROUTE_TERMINOLOGY } from "@/config/terminology";
import { createClient } from "@/lib/supabase/client";
import { fetchAllPages } from "@/lib/supabase/fetch-all";
import { printHtml } from "@/lib/print-utils";
import { formatInstitutionContactLine } from "@/lib/institution-contact";
import type { SchoolInfo } from "@/lib/print-document-builder";
import { getCachedSchoolInfo } from "@/lib/cache/master-data-cache";
import { escapeHtml } from "@/lib/utils";
import { generateDocumentCode } from "@/lib/document-codes";
import { formatDhakaDate, getDhakaDateString } from "@/lib/date-utils";
import { autoFillExamSchedule, generateExamDateRange } from "@/lib/exams/exam-automation";
import {
    CLASS_COLUMNS,
    EXAM_COLUMNS,
    EXAM_SCHEDULE_COLUMNS,
    SUBJECT_COLUMNS,
} from "@/lib/supabase/select-columns";
import type { Class, Subject, Exam, ExamSchedule } from "@/lib/database.types";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DatePicker } from "@/components/ui/date-picker";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Skeleton } from "@/components/ui/skeleton";
import { CalendarCheck, Plus, Trash2 as Trash, Printer, X, CalendarPlus, AlertCircle as WarningCircle, Bold as TextB, Italic as TextItalic, Underline as TextUnderline, Type as TextT, Layers as Stack, Pencil, Copy, RotateCcw, Wand2 } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { toast } from "sonner";

export interface ExamScheduleWorkspaceProps {
    embedded?: boolean;
    controlledExamId?: string;
    onSelectExam?: (examId: string) => void;
    onDirtyChange?: (dirty: boolean) => void;
}

interface Shift {
    id: string;
    name: string;
    start_time: string;
    end_time: string;
    class_ids: string[];
}

interface Instruction {
    id: string;
    text: string;
    bold: boolean;
    italic: boolean;
    underline: boolean;
}

const DAY_NAMES: Record<number, string> = {
    0: "Sunday", 1: "Monday", 2: "Tuesday", 3: "Wednesday",
    4: "Thursday", 5: "Friday", 6: "Saturday"
};

function formatDateDisplay(dateStr: string) {
    try {
        const d = new Date(dateStr + "T00:00:00");
        const day = DAY_NAMES[d.getDay()] || "";
        return {
            date: formatDhakaDate(dateStr),
            day,
        };
    } catch { return { date: dateStr, day: "" }; }
}

function formatTime12(t: string) {
    try {
        const [h, m] = t.split(":").map(Number);
        const ampm = h >= 12 ? "PM" : "AM";
        const h12 = h % 12 || 12;
        return `${h12}:${m.toString().padStart(2, "0")} ${ampm}`;
    } catch { return t; }
}

export function ExamScheduleWorkspace({
    embedded = false,
    controlledExamId,
    onSelectExam,
    onDirtyChange,
}: ExamScheduleWorkspaceProps = {}) {
    const supabase = useMemo(() => createClient(), []);
    const queryClient = useQueryClient();
    const isControlled = controlledExamId !== undefined;

    const [classes, setClasses] = useState<Class[]>([]);
    const [exams, setExams] = useState<Exam[]>([]);
    const [schedules, setSchedules] = useState<ExamSchedule[]>([]);
    const [schoolInfo, setSchoolInfo] = useState<SchoolInfo | null>(null);
    const [subjectsByClass, setSubjectsByClass] = useState<Record<string, Subject[]>>({});

    const [internalExam, setInternalExam] = useState("");
    const selectedExam = isControlled ? controlledExamId : internalExam;
    const setSelectedExam = useCallback(
        (next: string | ((prev: string) => string)) => {
            if (isControlled) {
                const resolved = typeof next === "function" ? next(controlledExamId ?? "") : next;
                onSelectExam?.(resolved);
            } else {
                setInternalExam(next);
            }
        },
        [isControlled, controlledExamId, onSelectExam]
    );
    const [shifts, setShifts] = useState<Shift[]>([]);
    const [selectedShiftId, setSelectedShiftId] = useState("");
    const [examDates, setExamDates] = useState<string[]>([]);
    const [newDate, setNewDate] = useState("");
    const [rangeStartDate, setRangeStartDate] = useState(() => getDhakaDateString());
    const [rangeDaysCount, setRangeDaysCount] = useState("6");
    const [rangeSkipMode, setRangeSkipMode] = useState<"fri" | "fri_sat" | "none">("fri");
    const [autoFilling, setAutoFilling] = useState(false);
    const [instructions, setInstructions] = useState<Instruction[]>([]);
    const [newInstruction, setNewInstruction] = useState("");

    const [loading, setLoading] = useState(true);
    const [schedulesLoading, setSchedulesLoading] = useState(false);
    const [configLoading, setConfigLoading] = useState(false);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [dialogOpen, setDialogOpen] = useState(false);
    const [dateDialogOpen, setDateDialogOpen] = useState(false);
    const [shiftDialogOpen, setShiftDialogOpen] = useState(false);
    const [cloneDialogOpen, setCloneDialogOpen] = useState(false);
    const [cloneSourceExam, setCloneSourceExam] = useState("");
    const [cloning, setCloning] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [confirmAction, setConfirmAction] = useState<
        | { kind: "remove-date"; date: string }
        | { kind: "duplicate-subject"; subjectName: string; dupDate: string }
        | { kind: "delete-routine" }
        | { kind: "delete-entry"; id: string }
        | { kind: "delete-shift"; id: string; name: string }
        | null
    >(null);

    const [shiftForm, setShiftForm] = useState<Shift>({
        id: "", name: "", start_time: "10:00", end_time: "13:00", class_ids: [],
    });

    const [formData, setFormData] = useState({
        id: "",
        class_id: "",
        subject_id: "",
        exam_date: "",
    });

    // Load initial data
    const loadInitialData = useCallback(async () => {
        setLoading(true);
        setLoadError(null);
        try {
            const [cRes, eRes, cachedSchool] = await Promise.all([
                supabase.from("classes").select(CLASS_COLUMNS).order("numeric_value"),
                supabase.from("exams").select(EXAM_COLUMNS).order("term").order("exam_type"),
                getCachedSchoolInfo(),
            ]);
            if (cRes.error) throw new Error(cRes.error.message || "Failed to load classes");
            if (eRes.error) throw new Error(eRes.error.message || "Failed to load exams");

            const loadedExams = eRes.data || [];
            setClasses(cRes.data || []);
            setExams(loadedExams);
            if (cachedSchool) setSchoolInfo(cachedSchool);

            if (!isControlled) {
                const paramExamId =
                    typeof window !== "undefined"
                        ? new URLSearchParams(window.location.search).get("examId")
                        : null;
                const matchedExam = paramExamId
                    ? loadedExams.find((ex) => ex.id === paramExamId)
                    : null;
                const defaultExamId = matchedExam?.id || loadedExams[0]?.id || "";
                if (defaultExamId) {
                    setSelectedExam((prev) => prev || defaultExamId);
                }
            }
        } catch (err: unknown) {
            const msg = err instanceof Error ? err.message : "Failed to load exam schedule data";
            setLoadError(msg);
            toast.error(msg);
        } finally {
            setLoading(false);
        }
    }, [supabase, isControlled, setSelectedExam]);

    useEffect(() => {
        void loadInitialData();
    }, [loadInitialData]);

    // Load subjects for all classes (paginated safely)
    useEffect(() => {
        if (classes.length === 0) return;
        (async () => {
            const { data, error } = await fetchAllPages<Subject>((from, to) =>
                supabase
                    .from("subjects")
                    .select(SUBJECT_COLUMNS)
                    .order("name")
                    .order("id", { ascending: true })
                    .range(from, to) as unknown as PromiseLike<{
                        data: Subject[] | null;
                        error: PostgrestError | null;
                    }>
            );
            if (error) {
                const msg = error.message || "Failed to load subjects";
                setLoadError(msg);
                toast.error(msg);
                return;
            }
            if (data) {
                const map: Record<string, Subject[]> = {};
                for (const s of data) {
                    if (!map[s.class_id]) map[s.class_id] = [];
                    map[s.class_id].push(s);
                }
                setSubjectsByClass(map);
            }
        })();
    }, [classes, supabase]);

    const loadedExamRef = useRef<string>("");
    const lastSyncedConfigRef = useRef<string>("");
    const saveTimeoutRef = useRef<NodeJS.Timeout | null>(null);
    const scheduleReqIdRef = useRef(0);

    // Load schedules when exam changes (paginated safely)
    const loadSchedules = useCallback(async () => {
        if (!selectedExam) {
            setSchedules([]);
            setSchedulesLoading(false);
            return;
        }
        const reqId = ++scheduleReqIdRef.current;
        setSchedulesLoading(true);
        try {
            const { data, error } = await fetchAllPages<ExamSchedule>((from, to) =>
                supabase
                    .from("exam_schedules")
                    .select(EXAM_SCHEDULE_COLUMNS)
                    .eq("exam_id", selectedExam)
                    .order("exam_date")
                    .order("id", { ascending: true })
                    .range(from, to) as unknown as PromiseLike<{
                        data: ExamSchedule[] | null;
                        error: PostgrestError | null;
                    }>
            );
            if (reqId !== scheduleReqIdRef.current) return;
            if (error) {
                const msg = error.message || "Failed to load exam schedules";
                setLoadError(msg);
                toast.error(msg);
                return;
            }
            setSchedules(data || []);
        } finally {
            if (reqId === scheduleReqIdRef.current) {
                setSchedulesLoading(false);
            }
        }
    }, [selectedExam, supabase]);

    useEffect(() => { void loadSchedules(); }, [loadSchedules]);

    // When exam changes, load saved config from backend API (database), fallback to localStorage
    useEffect(() => {
        if (!selectedExam) {
            loadedExamRef.current = "";
            setShifts([]);
            setExamDates([]);
            setInstructions([]);
            setSelectedShiftId("");
            setConfigLoading(false);
            return;
        }

        let isCancelled = false;
        setConfigLoading(true);

        (async () => {
            try {
                try {
                    const res = await fetch(`/api/administration/exam-schedule/config?exam_id=${selectedExam}`);
                    if (!res.ok) {
                        throw new Error(`Failed to load exam config (${res.status})`);
                    }
                    const result = await res.json();

                    if (!isCancelled && result.success && result.data) {
                        const data = result.data;
                        const loadedShifts = Array.isArray(data.shifts) ? data.shifts : [];
                        const loadedDates = Array.isArray(data.dates) ? data.dates : [];
                        const loadedInstructions = Array.isArray(data.instructions) ? data.instructions : [];
                        const initialShiftId = data.selectedShiftId || (loadedShifts.length > 0 ? loadedShifts[0].id : "");

                        setShifts(loadedShifts);
                        setExamDates(loadedDates);
                        setInstructions(loadedInstructions);
                        setSelectedShiftId(initialShiftId);

                        const initialConfigJson = JSON.stringify({
                            shifts: loadedShifts,
                            dates: loadedDates,
                            instructions: loadedInstructions,
                            selectedShiftId: initialShiftId,
                        });
                        lastSyncedConfigRef.current = initialConfigJson;

                        try {
                            localStorage.setItem(`exam_config_${selectedExam}`, initialConfigJson);
                        } catch (storageErr) {
                            console.warn("[ExamSchedulePage] localStorage cache write failed:", storageErr);
                        }

                        loadedExamRef.current = selectedExam;
                        return;
                    }
                } catch (err) {
                    console.error("Failed to load exam config from API, trying localStorage fallback:", err);
                }

                // Fallback to localStorage if API failed
                if (!isCancelled) {
                    let fallbackConfig = {
                        shifts: [] as Shift[],
                        dates: [] as string[],
                        instructions: [] as Instruction[],
                        selectedShiftId: "",
                    };
                    try {
                        const saved = localStorage.getItem(`exam_config_${selectedExam}`);
                        if (saved) {
                            const config = JSON.parse(saved);
                            const loadedShifts = config.shifts || [];
                            fallbackConfig = {
                                shifts: loadedShifts,
                                dates: config.dates || [],
                                instructions: config.instructions || [],
                                selectedShiftId: config.selectedShiftId || (loadedShifts.length > 0 ? loadedShifts[0].id : ""),
                            };
                        }
                    } catch {
                        // Use empty default config
                    }
                    setShifts(fallbackConfig.shifts);
                    setExamDates(fallbackConfig.dates);
                    setInstructions(fallbackConfig.instructions);
                    setSelectedShiftId(fallbackConfig.selectedShiftId);
                    lastSyncedConfigRef.current = JSON.stringify(fallbackConfig);
                    loadedExamRef.current = selectedExam;
                }
            } finally {
                if (!isCancelled) {
                    setConfigLoading(false);
                }
            }
        })();

        return () => {
            isCancelled = true;
        };
    }, [selectedExam]);

    // Save config to database and localStorage ONLY when user actually modifies config
    const pendingConfigBodyRef = useRef<string | null>(null);
    useEffect(() => {
        if (!selectedExam || loadedExamRef.current !== selectedExam) return;

        const config = { shifts, dates: examDates, instructions, selectedShiftId };
        const serialized = JSON.stringify(config);
        if (serialized === lastSyncedConfigRef.current) {
            pendingConfigBodyRef.current = null;
            onDirtyChange?.(false);
            return;
        }

        // Save immediately to localStorage
        try {
            localStorage.setItem(`exam_config_${selectedExam}`, serialized);
        } catch (storageErr) {
            console.warn("[ExamSchedulePage] localStorage sync failed:", storageErr);
        }

        const payloadBody = JSON.stringify({
            exam_id: selectedExam,
            shifts,
            dates: examDates,
            instructions,
            selectedShiftId,
        });
        pendingConfigBodyRef.current = payloadBody;
        onDirtyChange?.(true);

        // Debounce sync to backend database
        if (saveTimeoutRef.current) {
            clearTimeout(saveTimeoutRef.current);
        }
        saveTimeoutRef.current = setTimeout(async () => {
            try {
                const res = await fetch("/api/administration/exam-schedule/config", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: payloadBody,
                });
                if (!res.ok) {
                    const errJson = (await res.json().catch(() => ({}))) as { error?: string };
                    toast.error(errJson.error || `Could not save exam settings (${res.status})`);
                    return;
                }
                const result = (await res.json().catch(() => ({}))) as { success?: boolean; error?: string };
                if (!result.success) {
                    toast.error(result.error || "Could not save exam settings");
                    return;
                }
                lastSyncedConfigRef.current = serialized;
                pendingConfigBodyRef.current = null;
                onDirtyChange?.(false);
                void queryClient.invalidateQueries({ queryKey: ["exam-dashboard"] });
                void queryClient.invalidateQueries({ queryKey: queryKeys.examScheduleRanges() });
            } catch (err) {
                console.error("Failed to save exam config to database:", err);
                toast.error("Could not save exam settings");
            }
        }, 400);

        return () => {
            if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
        };
    }, [shifts, examDates, instructions, selectedShiftId, selectedExam, onDirtyChange, queryClient]);

    // Flush any pending debounced config write on unmount so rapid tab switches never drop edits
    useEffect(() => {
        return () => {
            onDirtyChange?.(false);
            const pending = pendingConfigBodyRef.current;
            if (pending) {
                pendingConfigBodyRef.current = null;
                void fetch("/api/administration/exam-schedule/config", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: pending,
                    keepalive: true,
                }).catch(() => {});
            }
        };
    }, [onDirtyChange]);

    const getName = (list: { id: string; name: string }[], id: string) => list.find((x) => x.id === id)?.name || "";
    const getShiftDisplayName = (s: Shift) => (s?.name || "").replace(/\s*\([\d:APMapm\s\-–—to]+\)\s*$/i, "").trim() || s?.name || "";
    const selectedShift = shifts.find((s) => s.id === selectedShiftId);
    const shiftClasses = selectedShift ? classes.filter((c) => selectedShift.class_ids.includes(c.id)) : [];
    const activeSubjects = subjectsByClass[formData.class_id] || [];
    const examName = getName(exams, selectedExam);

    // Shift CRUD
    const openAddShift = () => {
        setShiftForm({ id: "", name: "", start_time: "10:00", end_time: "13:00", class_ids: [] });
        setShiftDialogOpen(true);
    };

    const openEditShift = (shift: Shift) => {
        setShiftForm({ ...shift });
        setShiftDialogOpen(true);
    };

    const saveShift = async () => {
        if (!shiftForm.name.trim()) { toast.error("Shift name is required"); return; }
        if (!shiftForm.start_time || !shiftForm.end_time || shiftForm.end_time <= shiftForm.start_time) {
            toast.error("End time must be later than start time");
            return;
        }
        if (shiftForm.class_ids.length === 0) { toast.error("Select at least one class"); return; }

        if (shiftForm.id) {
            const prevShift = shifts.find((s) => s.id === shiftForm.id);
            setShifts((prev) => prev.map((s) => s.id === shiftForm.id ? { ...shiftForm } : s));
            // Cascade shift time edits to exam_schedules, exam_seat_plans, and exam_duties so Seat Plan & Duties stay synced
            if (
                prevShift &&
                selectedExam &&
                (prevShift.start_time !== shiftForm.start_time ||
                    prevShift.end_time !== shiftForm.end_time)
            ) {
                const prevStartNorm = prevShift.start_time.slice(0, 5);
                const prevEndNorm = prevShift.end_time.slice(0, 5);
                const affectedIds = schedules
                    .filter(
                        (sc) =>
                            sc.start_time.slice(0, 5) === prevStartNorm &&
                            sc.end_time.slice(0, 5) === prevEndNorm &&
                            shiftForm.class_ids.includes(sc.class_id)
                    )
                    .map((sc) => sc.id);

                const [schedCascade, seatRowsRes, dutyRowsRes] = await Promise.all([
                    affectedIds.length > 0
                        ? supabase
                              .from("exam_schedules")
                              .update({
                                  start_time: shiftForm.start_time,
                                  end_time: shiftForm.end_time,
                              })
                              .in("id", affectedIds)
                        : Promise.resolve({ error: null }),
                    supabase
                        .from("exam_seat_plans")
                        .select("id, start_time, end_time")
                        .eq("exam_id", selectedExam),
                    supabase
                        .from("exam_duties")
                        .select("id, start_time, end_time")
                        .eq("exam_id", selectedExam),
                ]);

                const seatIdsToCascade = (seatRowsRes.data || [])
                    .filter(
                        (r) =>
                            String(r.start_time || "").slice(0, 5) === prevStartNorm &&
                            String(r.end_time || "").slice(0, 5) === prevEndNorm
                    )
                    .map((r) => r.id);
                const dutyIdsToCascade = (dutyRowsRes.data || [])
                    .filter(
                        (r) =>
                            String(r.start_time || "").slice(0, 5) === prevStartNorm &&
                            String(r.end_time || "").slice(0, 5) === prevEndNorm
                    )
                    .map((r) => r.id);

                const [seatCascade, dutyCascade] = await Promise.all([
                    seatIdsToCascade.length > 0
                        ? supabase
                              .from("exam_seat_plans")
                              .update({
                                  start_time: shiftForm.start_time,
                                  end_time: shiftForm.end_time,
                              })
                              .in("id", seatIdsToCascade)
                        : Promise.resolve({ error: null }),
                    dutyIdsToCascade.length > 0
                        ? supabase
                              .from("exam_duties")
                              .update({
                                  start_time: shiftForm.start_time,
                                  end_time: shiftForm.end_time,
                              })
                              .in("id", dutyIdsToCascade)
                        : Promise.resolve({ error: null }),
                ]);

                if (schedCascade.error || seatCascade.error || dutyCascade.error) {
                    toast.warning("Shift saved, but some linked schedule/seat/duty times could not be synced");
                } else {
                    await loadSchedules();
                    void queryClient.invalidateQueries({ queryKey: ["exam-dashboard"] });
                    void queryClient.invalidateQueries({ queryKey: queryKeys.examScheduleRanges() });
                }
            }
            toast.success("Shift updated");
        } else {
            const newShift = { ...shiftForm, id: Date.now().toString() };
            setShifts((prev) => [...prev, newShift]);
            setSelectedShiftId(newShift.id);
            toast.success("Shift created");
        }
        setShiftDialogOpen(false);
    };

    const deleteShift = (id: string) => {
        setShifts((prev) => prev.filter((s) => s.id !== id));
        if (selectedShiftId === id) {
            const remaining = shifts.filter((s) => s.id !== id);
            setSelectedShiftId(remaining.length > 0 ? remaining[0].id : "");
        }
        toast.success("Shift deleted");
    };

    const toggleShiftClass = (classId: string) => {
        const isAdding = !shiftForm.class_ids.includes(classId);
        if (isAdding) {
            const conflictingShift = shifts.find(
                (s) => s.id !== shiftForm.id && s.class_ids.includes(classId)
            );
            if (conflictingShift) {
                toast.warning(
                    `This class is already assigned to "${conflictingShift.name}". Remove it there first to avoid shift collisions.`
                );
                return;
            }
        }
        setShiftForm((prev) => ({
            ...prev,
            class_ids: prev.class_ids.includes(classId)
                ? prev.class_ids.filter((c) => c !== classId)
                : [...prev.class_ids, classId],
        }));
    };

    // Date management
    const addDate = () => {
        if (!newDate) { toast.error("Please select a date"); return; }
        if (examDates.includes(newDate)) { toast.error("Date already exists"); return; }
        setExamDates((prev) => [...prev, newDate].sort());
        setNewDate("");
        toast.success("Date added");
    };

    const handleGenerateDateRange = () => {
        const count = Number.parseInt(rangeDaysCount, 10);
        if (!rangeStartDate || !Number.isFinite(count) || count < 1 || count > 30) {
            toast.error("Select a start date and between 1 and 30 exam days");
            return;
        }
        const skipWeekdays =
            rangeSkipMode === "fri" ? [5] : rangeSkipMode === "fri_sat" ? [5, 6] : [];
        const generated = generateExamDateRange(rangeStartDate, count, skipWeekdays);
        if (generated.length === 0) {
            toast.error("Could not generate exam dates");
            return;
        }
        const merged = Array.from(new Set([...examDates, ...generated])).sort();
        const addedCount = merged.length - examDates.length;
        setExamDates(merged);
        toast.success(
            addedCount > 0
                ? `Added ${addedCount} exam date${addedCount === 1 ? "" : "s"}`
                : "All generated dates are already in the schedule"
        );
    };

    const handleAutoFillShiftSubjects = async () => {
        if (!selectedExam || !selectedShift || examDates.length === 0) {
            toast.warning("Add at least one shift and exam date first");
            return;
        }
        if (!selectedShift.start_time || !selectedShift.end_time || selectedShift.end_time <= selectedShift.start_time) {
            toast.error("Fix shift start and end times before auto-filling subjects");
            return;
        }
        setAutoFilling(true);
        try {
            // Respect exam_subject_config when configured for this exam so excluded subjects are not auto-scheduled
            const { data: cfgRows } = await fetchAllPages<{ subject_id: string }>((from, to) =>
                supabase
                    .from("exam_subject_config")
                    .select("subject_id")
                    .eq("exam_id", selectedExam)
                    .order("id", { ascending: true })
                    .range(from, to) as unknown as PromiseLike<{
                    data: Array<{ subject_id: string }> | null;
                    error: PostgrestError | null;
                }>
            );
            const configuredSet = new Set((cfgRows || []).map((c) => c.subject_id));
            const scopedSubjectsByClass: Record<string, Subject[]> = {};
            for (const cid of selectedShift.class_ids) {
                const clsSubs = subjectsByClass[cid] || [];
                const matched =
                    configuredSet.size > 0
                        ? clsSubs.filter((s) => configuredSet.has(s.id))
                        : clsSubs;
                scopedSubjectsByClass[cid] = matched.length > 0 ? matched : clsSubs;
            }

            const suggestions = autoFillExamSchedule({
                classIds: selectedShift.class_ids,
                examDates,
                subjectsByClass: scopedSubjectsByClass,
                existingSchedules: schedules.map((s) => ({
                    class_id: s.class_id,
                    subject_id: s.subject_id,
                    exam_date: s.exam_date,
                })),
            });
            if (suggestions.length === 0) {
                toast.info("No remaining open slots or unscheduled compulsory subjects for this shift.");
                return;
            }

            const inserts = suggestions.map((s) => ({
                exam_id: selectedExam,
                class_id: s.class_id,
                subject_id: s.subject_id,
                exam_date: s.exam_date,
                start_time: selectedShift.start_time,
                end_time: selectedShift.end_time,
            }));
            const { error } = await supabase.from("exam_schedules").insert(inserts);
            if (error) throw error;
            toast.success(
                `Auto-filled ${inserts.length} subject slot${inserts.length === 1 ? "" : "s"} across ${selectedShift.name}`
            );
            await loadSchedules();
            void queryClient.invalidateQueries({ queryKey: ["exam-dashboard"] });
            void queryClient.invalidateQueries({ queryKey: queryKeys.examScheduleRanges() });
        } catch (err: unknown) {
            toast.error(err instanceof Error ? err.message : "Failed to auto-fill schedule");
        } finally {
            setAutoFilling(false);
        }
    };

    const removeDate = (date: string) => {
        const hasSchedules = schedules.some((s) => s.exam_date === date);
        if (hasSchedules) {
            setConfirmAction({ kind: "remove-date", date });
            return;
        }
        setExamDates((prev) => prev.filter((d) => d !== date));
    };

    const removeDateWithSchedules = async (date: string) => {
        const ids = schedules.filter((s) => s.exam_date === date).map((s) => s.id);
        if (ids.length > 0) {
            const { error } = await supabase.from("exam_schedules").delete().in("id", ids);
            if (error) {
                toast.error(error.message);
                return;
            }
        }
        await loadSchedules();
        setExamDates((prev) => prev.filter((d) => d !== date));
    };

    // Cell operations (scoped to active shift time when multiple shifts exist)
    const findSchedules = (classId: string, date: string) => {
        const matches = schedules.filter((s) => s.class_id === classId && s.exam_date === date);
        if (!selectedShift || shifts.length <= 1) return matches;
        const shiftMatches = matches.filter(
            (s) =>
                s.start_time.slice(0, 5) === selectedShift.start_time.slice(0, 5) &&
                s.end_time.slice(0, 5) === selectedShift.end_time.slice(0, 5)
        );
        return shiftMatches.length > 0 ? shiftMatches : matches;
    };

    const openCellDialog = (classId: string, date: string, existingId?: string) => {
        if (existingId) {
            const existing = schedules.find((s) => s.id === existingId);
            if (existing) {
                setFormData({ id: existing.id, class_id: classId, subject_id: existing.subject_id, exam_date: date });
            }
        } else {
            setFormData({ id: "", class_id: classId, subject_id: "", exam_date: date });
        }
        setDialogOpen(true);
    };

    const handleSave = async (skipDuplicateCheck = false) => {
        if (!formData.subject_id) { toast.error("Please select a subject"); return; }
        if (!selectedShift) return;

        const duplicate = skipDuplicateCheck ? undefined : schedules.find(
            (s) => s.class_id === formData.class_id && s.subject_id === formData.subject_id && s.exam_id === selectedExam && s.id !== formData.id
        );
        if (duplicate) {
            setConfirmAction({
                kind: "duplicate-subject",
                subjectName: getName(subjectsByClass[formData.class_id] || [], formData.subject_id),
                dupDate: formatDateDisplay(duplicate.exam_date).date,
            });
            return;
        }

        setSubmitting(true);
        try {
            const payload = {
                exam_id: selectedExam,
                class_id: formData.class_id,
                subject_id: formData.subject_id,
                exam_date: formData.exam_date,
                start_time: selectedShift.start_time,
                end_time: selectedShift.end_time,
                room_id: null,
                invigilator_id: null,
            };
            const res = await fetch("/api/administration/exam-schedule", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(formData.id ? { ...payload, id: formData.id } : payload),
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
            loadSchedules();
        } catch { toast.error("Failed to save"); }
        finally { setSubmitting(false); }
    };

    const performDeleteEntry = async (id: string) => {
        try {
            const res = await fetch(`/api/administration/exam-schedule?id=${encodeURIComponent(id)}`, { method: "DELETE" });
            const json = (await res.json().catch(() => ({}))) as { success?: boolean; error?: string };
            if (!res.ok || json.success === false) {
                toast.error(json.error || "Failed to delete scheduled subject");
                return;
            }
            toast.success("Scheduled subject deleted");
            loadSchedules();
        } catch { toast.error("Failed to delete scheduled subject"); }
    };

    const handleDeleteEntry = (id: string) => {
        setConfirmAction({ kind: "delete-entry", id });
    };

    // Instructions
    const addInstruction = () => {
        if (!newInstruction.trim()) return;
        setInstructions((prev) => [...prev, {
            id: Date.now().toString(), text: newInstruction.trim(),
            bold: false, italic: false, underline: false,
        }]);
        setNewInstruction("");
    };

    const toggleStyle = (id: string, style: "bold" | "italic" | "underline") => {
        setInstructions((prev) => prev.map((i) => i.id === id ? { ...i, [style]: !i[style] } : i));
    };

    const removeInstruction = (id: string) => {
        setInstructions((prev) => prev.filter((i) => i.id !== id));
    };

    const handlePrint = async () => {
        if (!selectedShift || loading || schedulesLoading || configLoading) return;

        try {
        const {
            wrapInPrintHtml,
            renderCompactHeader,
            renderDocTitle,
            renderSignatureBlocks,
            renderDocFooter,
        } = await import("@/lib/print-document-builder");

        // Exclude trailing dates that have no scheduled exams for any class in this shift
        let lastActiveIdx = -1;
        for (let i = examDates.length - 1; i >= 0; i--) {
            if (shiftClasses.some((cls) => findSchedules(cls.id, examDates[i]).length > 0)) {
                lastActiveIdx = i;
                break;
            }
        }
        const printableDates = lastActiveIdx >= 0 ? examDates.slice(0, lastActiveIdx + 1) : examDates;
        const dateCount = printableDates.length;
        const isUltraDense = dateCount >= 11;
        const isDense = dateCount >= 8;
        const classColWidth = isUltraDense ? "18mm" : isDense ? "22mm" : "26mm";
        const dateHeaderFont = isUltraDense ? "7pt" : isDense ? "8pt" : "9.5pt";
        const dayHeaderFont = isUltraDense ? "6pt" : isDense ? "7pt" : "8pt";
        const subjectFont = isUltraDense ? "6.8pt" : isDense ? "8pt" : "9.8pt";
        const dashFont = isUltraDense ? "8pt" : isDense ? "9pt" : "11pt";
        const cellPad = isUltraDense ? "1.1mm 0.7mm" : isDense ? "1.4mm 1.2mm" : "1.8mm 2.2mm";
        const tableLayoutStyle = isDense
            ? "margin-top: 2mm; margin-bottom: 4mm; table-layout: fixed; width: 100%;"
            : "margin-top: 2mm; margin-bottom: 4mm;";
        const cellOverflowStyle = isDense
            ? `padding: ${cellPad}; word-break: break-word; overflow-wrap: anywhere; line-height: 1.2;`
            : `padding: ${cellPad};`;

        // Build table header cells from active exam dates
        const headerCells = printableDates.map((date) => {
            const { date: formatted, day } = formatDateDisplay(date);
            return `<th class="pd-text-center" style="${cellOverflowStyle}"><div style="font-weight: 600; font-size: ${dateHeaderFont};">${escapeHtml(formatted)}</div><div data-regular="true" style="font-size: ${dayHeaderFont}; color: var(--p-ink-2); font-weight: 450;">${escapeHtml(day)}</div></th>`;
        }).join("");

        // Build table body rows
        const bodyRows = shiftClasses.map((cls) => {
            const cells = printableDates.map((date) => {
                const entries = findSchedules(cls.id, date);
                if (entries.length === 0) return `<td class="pd-text-center" style="${cellOverflowStyle} color: var(--p-ink-3); font-size: ${dashFont};">—</td>`;
                const parts = entries.map((entry) => `<div data-emphasis="true" style="font-size: ${subjectFont}; color: var(--p-ink);">${escapeHtml(getName(subjectsByClass[cls.id] || [], entry.subject_id))}</div>`);
                return `<td class="pd-text-center" style="${cellOverflowStyle}">${parts.join('<div style="border-top: 0.25pt dashed var(--p-hair); margin: 1mm 0;"></div>')}</td>`;
            }).join("");
            return `<tr><td class="pd-text-center" data-emphasis="true" style="width: ${classColWidth}; ${cellOverflowStyle} font-size: ${subjectFont}; background-color: var(--p-fill);">${escapeHtml(cls.name)}</td>${cells}</tr>`;
        }).join("");

        // Build instructions HTML
        let instructionsHtml = "";
        if (instructions.length > 0) {
            const items = instructions.map((inst, idx) => {
                let style = "";
                if (inst.bold) style += "font-weight:700;";
                if (inst.italic) style += "font-style:italic;";
                if (inst.underline) style += "text-decoration:underline;";
                return `<li style="font-size: 8.5pt; color: var(--p-ink-2); margin-bottom: 1mm;"><span style="color: var(--p-ink);">${idx + 1}.</span> <span style="${style}">${escapeHtml(inst.text)}</span></li>`;
            }).join("");
            instructionsHtml = `
                <div style="margin-top: 4mm; border-top: 0.5pt solid var(--p-hair); padding-top: 2.5mm; background: transparent;">
                    <div class="pd-section-title" style="font-family: var(--p-font-sans); font-size: 9pt; font-weight: 700; text-transform: uppercase; color: var(--p-ink); margin-bottom: 1.5mm;">
                        Candidate Instructions
                    </div>
                    <ul style="list-style: none; padding: 0; margin: 0;">${items}</ul>
                </div>
            `;
        }

        const shiftName = getShiftDisplayName(selectedShift);
        const timeWindow = `${formatTime12(selectedShift.start_time)} - ${formatTime12(selectedShift.end_time)}`;

        const bodyContent = `
            ${renderCompactHeader(schoolInfo)}

            ${renderDocTitle("EXAMINATION SCHEDULE")}

            <div class="pd-meta-row">
                <div><strong>EXAMINATION:</strong> ${escapeHtml(examName || "General Examination")}</div>
                <div><strong>SHIFT:</strong> ${escapeHtml(shiftName)}</div>
                <div><strong>TIME:</strong> ${escapeHtml(timeWindow)}</div>
                <div><strong>TOTAL CLASSES:</strong> ${shiftClasses.length} ${shiftClasses.length === 1 ? "Grade" : "Grades"}</div>
            </div>

            <table class="pd-table" style="${tableLayoutStyle}">
                <thead>
                    <tr>
                        <th class="pd-text-center" style="width: ${classColWidth}; ${cellOverflowStyle} font-size: ${dateHeaderFont};">Class</th>
                        ${headerCells}
                    </tr>
                </thead>
                <tbody>
                    ${bodyRows}
                </tbody>
            </table>

            ${instructionsHtml}

            ${renderSignatureBlocks([
                { title: "Controller of Examinations" },
                { title: "Academic In-Charge" },
                { title: "Principal", name: schoolInfo?.principal_name || undefined }
            ])}

            ${renderDocFooter({
                docNo: generateDocumentCode("EXS"),
                website: schoolInfo?.website || undefined,
            })}
        `;

        const html = wrapInPrintHtml({
            title: `Exam_Schedule_${examName?.replace(/\s+/g, "_")}`,
            body: bodyContent,
            orientation: "landscape",
            theme: "minimal",
            minimalVariant: "landscape",
            school: schoolInfo,
        });

        printHtml(html, {
            title: `Exam Schedule — ${examName || "Examination"}`,
            landscape: true,
        });
        } catch {
            toast.error("Failed to prepare exam schedule for printing. Please try again.");
        }
    };

    const handleCloneFromExam = async () => {
        if (!selectedExam || !cloneSourceExam || cloneSourceExam === selectedExam) {
            toast.error("Select a different source exam to clone from");
            return;
        }
        setCloning(true);
        try {
            const [schedRes, cfgRes] = await Promise.all([
                fetchAllPages<{
                    class_id: string;
                    subject_id: string;
                    exam_date: string;
                    start_time: string;
                    end_time: string;
                    room_id: string | null;
                }>((from, to) =>
                    supabase
                        .from("exam_schedules")
                        .select("class_id, subject_id, exam_date, start_time, end_time, room_id")
                        .eq("exam_id", cloneSourceExam)
                        .order("exam_date", { ascending: true })
                        .order("id", { ascending: true })
                        .range(from, to) as unknown as PromiseLike<{
                        data: Array<{
                            class_id: string;
                            subject_id: string;
                            exam_date: string;
                            start_time: string;
                            end_time: string;
                            room_id: string | null;
                        }> | null;
                        error: PostgrestError | null;
                    }>
                ),
                fetch(`/api/administration/exam-schedule/config?exam_id=${cloneSourceExam}`).then(async (r) => (r.ok ? r.json() : { success: false })).catch(() => ({ success: false })),
            ]);
            if (schedRes.error) throw schedRes.error;
            const sourceRows = schedRes.data || [];
            const srcConfig = (cfgRes as { success?: boolean; data?: { shifts?: Shift[]; dates?: string[]; instructions?: Instruction[]; selectedShiftId?: string } }).data;

            const uniqueSrcDates = Array.from(
                new Set([
                    ...(Array.isArray(srcConfig?.dates) ? srcConfig.dates : []),
                    ...sourceRows.map((r) => r.exam_date).filter(Boolean),
                ])
            ).sort();

            const dhakaToday = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Dhaka" });
            const [baseY, baseM, baseD] = dhakaToday.split("-").map(Number);
            const dateMap = new Map<string, string>();
            uniqueSrcDates.forEach((srcDate, idx) => {
                if (examDates[idx]) {
                    dateMap.set(srcDate, examDates[idx]);
                } else {
                    const dt = new Date(Date.UTC(baseY, baseM - 1, baseD + idx + 1));
                    dateMap.set(srcDate, dt.toISOString().slice(0, 10));
                }
            });

            const targetDates = Array.from(new Set([...examDates, ...Array.from(dateMap.values())])).sort();
            const clonedShifts = Array.isArray(srcConfig?.shifts) && srcConfig.shifts.length > 0 ? srcConfig.shifts : shifts;
            const clonedInstructions = Array.isArray(srcConfig?.instructions) && srcConfig.instructions.length > 0 ? srcConfig.instructions : instructions;

            if (clonedShifts.length > 0) setShifts(clonedShifts);
            if (targetDates.length > 0) setExamDates(targetDates);
            if (clonedInstructions.length > 0) setInstructions(clonedInstructions);
            if (clonedShifts.length > 0 && (!selectedShiftId || !clonedShifts.some((s) => s.id === selectedShiftId))) {
                setSelectedShiftId(srcConfig?.selectedShiftId || clonedShifts[0].id);
            }

            if (sourceRows.length > 0) {
                const existingKeys = new Set(
                    schedules.map((s) => `${s.class_id}:${s.subject_id}:${s.exam_date}`)
                );
                const inserts = sourceRows
                    .map((r) => ({
                        exam_id: selectedExam,
                        class_id: r.class_id,
                        subject_id: r.subject_id,
                        exam_date: dateMap.get(r.exam_date) || targetDates[0] || dhakaToday,
                        start_time: r.start_time,
                        end_time: r.end_time,
                        room_id: r.room_id || null,
                    }))
                    .filter((row) => !existingKeys.has(`${row.class_id}:${row.subject_id}:${row.exam_date}`));
                if (inserts.length > 0) {
                    const { error: insErr } = await supabase.from("exam_schedules").insert(inserts);
                    if (insErr) throw insErr;
                }
            }

            await loadSchedules();
            void queryClient.invalidateQueries({ queryKey: ["exam-dashboard"] });
            void queryClient.invalidateQueries({ queryKey: queryKeys.examScheduleRanges() });
            setCloneDialogOpen(false);
            toast.success(`Copied ${sourceRows.length} slot(s) and shifts. Check the dates.`);
        } catch {
            toast.error("Failed to clone exam schedule");
        } finally {
            setCloning(false);
        }
    };

    const handleDeleteRoutine = () => {
        if (!selectedExam) return;
        setConfirmAction({ kind: "delete-routine" });
    };

    const performDeleteRoutine = async () => {
        if (!selectedExam) return;

        try {
            const { error } = await supabase.from("exam_schedules").delete().eq("exam_id", selectedExam);
            if (error) throw error;
            
            // Clean up dependent seat plans and duties since the shifts and dates are gone
            const [seatRes, dutyRes] = await Promise.all([
                supabase.from("exam_seat_plans").delete().eq("exam_id", selectedExam),
                supabase.from("exam_duties").delete().eq("exam_id", selectedExam),
            ]);
            if (seatRes.error) throw seatRes.error;
            if (dutyRes.error) throw dutyRes.error;

            // Delete exam config from database and local storage
            try {
                const delCfgRes = await fetch(`/api/administration/exam-schedule/config?exam_id=${selectedExam}`, {
                    method: "DELETE",
                });
                if (!delCfgRes.ok) {
                    console.error("Failed to delete exam config from database:", delCfgRes.status);
                }
            } catch (err) {
                console.error("Failed to delete exam config from database:", err);
            }
            try {
                localStorage.removeItem(`exam_config_${selectedExam}`);
            } catch (storageErr) {
                console.warn("[ExamSchedulePage] localStorage remove failed:", storageErr);
            }
            
            setShifts([]);
            setExamDates([]);
            setInstructions([]);
            setSelectedShiftId("");
            
            toast.success("Entire exam routine deleted successfully");
            loadSchedules();
        } catch {
            toast.error("Failed to delete exam routine");
        }
    };

    if (loading) {
        return (<div className="space-y-6"><Skeleton className="h-8 w-48" /><Skeleton className="h-64 w-full" /></div>);
    }

    const hasGrid = selectedExam && examDates.length > 0 && selectedShift && shiftClasses.length > 0;

    return (
        <div className="space-y-6">
            {/* Header (standalone route only; embedded mode uses /exams masthead) */}
            {!embedded && (
                <PageHeader
                    icon={CalendarCheck}
                    title={ROUTE_TERMINOLOGY["/administration/exam-schedule"].title}
                    className="no-print"
                    actions={
                        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                            {schedules.length > 0 && selectedExam && (
                                <Button type="button" variant="destructive" size="sm" onClick={handleDeleteRoutine} className="flex-auto sm:flex-none min-w-fit gap-1.5">
                                    <Trash size={15} strokeWidth={1.5} /> Delete schedule
                                </Button>
                            )}
                            {hasGrid && (
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    disabled={loading || schedulesLoading || configLoading}
                                    onClick={handlePrint}
                                    className="flex-auto sm:flex-none min-w-fit gap-1.5 bg-background hover:bg-surface-hover"
                                >
                                    <Printer size={15} strokeWidth={1.5} /> Print routine
                                </Button>
                            )}
                        </div>
                    }
                />
            )}

            {/* Controls Row */}
            {loadError && (
                <div
                    role="alert"
                    className="rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 no-print"
                >
                    <div className="flex items-start sm:items-center gap-2.5 text-sm text-destructive">
                        <WarningCircle className="h-4 w-4 shrink-0 mt-0.5 sm:mt-0" />
                        <span>Failed to load exam schedule: {loadError}</span>
                    </div>
                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                            void loadInitialData();
                            void loadSchedules();
                        }}
                        className="shrink-0"
                    >
                        <RotateCcw size={14} className="mr-1.5" />
                        Retry
                    </Button>
                </div>
            )}

            <div className="flex items-end gap-3 flex-wrap no-print">
                {!embedded && (
                    <div className="grid gap-1.5 w-full sm:w-auto">
                        <Label htmlFor="exam-schedule-exam" className="text-muted-foreground">Exam</Label>
                        <Select name="exam_id" value={selectedExam} onValueChange={(v) => setSelectedExam(v)}>
                            <SelectTrigger id="exam-schedule-exam" className="w-full sm:w-[200px] text-sm"><SelectValue placeholder="Select exam" /></SelectTrigger>
                            <SelectContent>{exams.map((e) => (<SelectItem key={e.id} value={e.id}>{e.name}</SelectItem>))}</SelectContent>
                        </Select>
                    </div>
                )}
                {selectedExam && (
                    <>
                        <div className="grid gap-1.5 w-full sm:w-auto">
                            <Label htmlFor="exam-schedule-shift" className="text-muted-foreground">Shift</Label>
                            <div className="flex items-center gap-1.5">
                                <Select name="shift_id" value={selectedShiftId} onValueChange={setSelectedShiftId}>
                                    <SelectTrigger id="exam-schedule-shift" className="w-full sm:w-[180px] text-sm"><SelectValue placeholder="Select Shift" /></SelectTrigger>
                                    <SelectContent>
                                        {shifts.map((s) => (
                                            <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                                <TooltipProvider>
                                    <Tooltip>
                                        <TooltipTrigger asChild>
                                            <Button
                                                type="button"
                                                variant="outline"
                                                size="sm"
                                                aria-label="Add shift"
                                                className="px-2.5 gap-1.5 shrink-0"
                                                onClick={openAddShift}
                                            >
                                                <Plus size={15} strokeWidth={1.75} />
                                                <span className="hidden md:inline text-xs">Add Shift</span>
                                            </Button>
                                        </TooltipTrigger>
                                        <TooltipContent>Add a new exam shift</TooltipContent>
                                    </Tooltip>
                                    {selectedShift && (
                                        <Tooltip>
                                            <TooltipTrigger asChild>
                                                <Button
                                                    type="button"
                                                    variant="outline"
                                                    size="sm"
                                                    aria-label="Edit shift"
                                                    className="px-2.5 gap-1.5 shrink-0"
                                                    onClick={() => openEditShift(selectedShift)}
                                                >
                                                    <Pencil className="h-3.5 w-3.5" />
                                                    <span className="hidden md:inline text-xs">Edit Shift</span>
                                                </Button>
                                            </TooltipTrigger>
                                            <TooltipContent>Edit selected exam shift</TooltipContent>
                                        </Tooltip>
                                    )}
                                </TooltipProvider>
                            </div>
                        </div>
                        <Button type="button" variant="outline" size="sm" onClick={() => setDateDialogOpen(true)} className="gap-1.5 shrink-0">
                            <CalendarPlus className="h-4 w-4" /> Dates ({examDates.length})
                        </Button>
                        {hasGrid && (
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={autoFilling || schedulesLoading}
                                onClick={() => void handleAutoFillShiftSubjects()}
                                className="gap-1.5 shrink-0 border-primary/40 text-primary hover:bg-primary/5"
                            >
                                <Wand2 className="h-4 w-4" />
                                {autoFilling ? "Auto-filling..." : "Auto-fill subjects"}
                            </Button>
                        )}
                        {exams.length > 1 && (
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => {
                                    const other = exams.find((e) => e.id !== selectedExam);
                                    setCloneSourceExam(other?.id || "");
                                    setCloneDialogOpen(true);
                                }}
                                className="gap-1.5 shrink-0"
                            >
                                <Copy className="h-4 w-4" /> Clone schedule
                            </Button>
                        )}
                        {embedded && hasGrid && (
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={loading || schedulesLoading || configLoading}
                                onClick={handlePrint}
                                className="gap-1.5 shrink-0 ml-auto"
                            >
                                <Printer className="h-4 w-4" /> Print routine
                            </Button>
                        )}
                        {embedded && schedules.length > 0 && selectedExam && (
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={handleDeleteRoutine}
                                className="gap-1.5 shrink-0 text-destructive border-destructive/30 hover:bg-destructive/10 hover:text-destructive"
                            >
                                <Trash className="h-4 w-4" /> Clear routine
                            </Button>
                        )}
                    </>
                )}
            </div>

            {/* Print Header */}
            <div className="print-header">
                <h2 style={{ fontSize: 22, fontWeight: 700, fontVariationSettings: '"GRAD" 200', margin: 0, lineHeight: 1.15 }}>
                    {schoolInfo?.name || INSTITUTION_DEFAULTS.name}
                </h2>
                {schoolInfo?.address && (
                    <p style={{ fontSize: 12, margin: "4px 0 0" }}>{schoolInfo.address}</p>
                )}
                {formatInstitutionContactLine(schoolInfo) && (
                    <p style={{ fontSize: 11, margin: "2px 0 0", color: "#111827" }}>
                        {formatInstitutionContactLine(schoolInfo)}
                    </p>
                )}
                <div style={{ borderTop: "1.5pt solid #0F172A", marginTop: 8, paddingTop: 6 }}>
                    <p data-heading="true" style={{ fontSize: 15, fontWeight: 700, fontVariationSettings: '"GRAD" 200', color: "#090D16" }}>{examName}</p>
                    {selectedShift && (
                        <p style={{ fontSize: 13, fontWeight: 450, marginTop: 2 }}>
                            {getShiftDisplayName(selectedShift)} — Time: {formatTime12(selectedShift.start_time)} to {formatTime12(selectedShift.end_time)}
                        </p>
                    )}
                </div>
            </div>

            {/* GRID TABLE */}
            {hasGrid ? (
                <>
                {/* Mobile Card Schedule (< 768px) */}
                <div className="md:hidden no-print space-y-3">
                    {shiftClasses.map((cls) => (
                        <div key={cls.id} className="rounded-2xl border border-border bg-card p-3 space-y-2">
                            <div className="text-sm font-semibold text-foreground border-b border-border pb-1.5">{cls.name}</div>
                            <div className="space-y-1.5">
                                {examDates.map((date) => {
                                    const { date: formatted, day } = formatDateDisplay(date);
                                    const entries = findSchedules(cls.id, date);
                                    return (
                                        <div key={date} className="flex items-center justify-between gap-2 py-1 text-xs">
                                            <span className="text-muted-foreground font-mono shrink-0">{formatted} ({day.slice(0, 3)})</span>
                                            {entries.length > 0 ? (
                                                <div className="flex flex-wrap gap-1 justify-end">
                                                    {entries.map((entry) => (
                                                        <button
                                                            key={entry.id}
                                                            type="button"
                                                            onClick={() => openCellDialog(cls.id, date, entry.id)}
                                                            className="px-2 py-1 rounded bg-primary/10 text-primary font-medium"
                                                        >
                                                            {getName(subjectsByClass[cls.id] || [], entry.subject_id)}
                                                        </button>
                                                    ))}
                                                </div>
                                            ) : (
                                                <button
                                                    type="button"
                                                    onClick={() => openCellDialog(cls.id, date)}
                                                    className="text-muted-foreground hover:text-primary px-2 py-0.5 rounded border border-dashed border-border"
                                                >
                                                    + Assign
                                                </button>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    ))}
                </div>

                <div className="hidden md:block print:block routine-table-wrapper">
                    <table className="routine-table">
                        <thead>
                            <tr>
                                <th className="day-header" style={{ minWidth: 90 }}>Class</th>
                                {examDates.map((date) => {
                                    const { date: formatted, day } = formatDateDisplay(date);
                                    return (
                                        <th key={date} className="period-header" style={{ minWidth: 120 }}>
                                            <div>{formatted}</div>
                                            <div data-regular="true" style={{ fontSize: 10, opacity: 0.85, fontWeight: 450 }}>{day}</div>
                                        </th>
                                    );
                                })}
                            </tr>
                        </thead>
                        <tbody>
                            {shiftClasses.map((cls) => (
                                <tr key={cls.id}>
                                    <td className="day-cell">{cls.name}</td>
                                    {examDates.map((date) => {
                                        const entries = findSchedules(cls.id, date);
                                        return (
                                            <td
                                                key={date}
                                                className={`period-cell ${entries.length > 0 ? "filled" : "empty"}`}
                                            >
                                                {entries.length > 0 ? (
                                                    <div className="cell-content multi-cell">
                                                        {entries.map((entry, idx) => (
                                                            <div key={entry.id} className={`multi-entry ${idx > 0 ? "multi-entry-border" : ""}`}>
                                                                <button
                                                                    type="button"
                                                                    className="multi-entry-content text-left w-full"
                                                                    onClick={() => openCellDialog(cls.id, date, entry.id)}
                                                                >
                                                                    <div className="subject-name">{getName(subjectsByClass[cls.id] || [], entry.subject_id)}</div>
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    aria-label="Delete schedule item"
                                                                    onClick={() => handleDeleteEntry(entry.id)}
                                                                    className="delete-btn no-print"
                                                                >
                                                                    <X size={10} strokeWidth={2} className="transition-colors" />
                                                                </button>
                                                            </div>
                                                        ))}
                                                        <button
                                                            type="button"
                                                            aria-label="Add another subject"
                                                            onClick={() => openCellDialog(cls.id, date)}
                                                            className="add-more-btn no-print"
                                                            title="Add another subject"
                                                        >
                                                            <Plus size={12} strokeWidth={2} />
                                                        </button>
                                                    </div>
                                                ) : (
                                                    <button
                                                        type="button"
                                                        onClick={() => openCellDialog(cls.id, date)}
                                                        aria-label={`Schedule exam for ${cls.name} on ${formatDateDisplay(date).date}`}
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
            ) : selectedExam ? (
                <div className="flex flex-col items-center justify-center py-16 text-center border border-border rounded-2xl bg-card shadow-[var(--shadow-card)] no-print">
                    <CalendarCheck className="h-12 w-12 text-muted-foreground mb-4" />
                    <h3 className="font-semibold text-lg mb-1">
                        {shifts.length === 0 ? "Create a Shift" : examDates.length === 0 ? "Add Exam Dates" : "Select a Shift"}
                    </h3>
                    <p className="text-sm text-muted-foreground max-w-sm">
                        {shifts.length === 0
                            ? "Click the \"+\" button next to shift dropdown to create your first shift."
                            : examDates.length === 0
                            ? "Click \"Dates\" to add exam dates as columns."
                            : "Select a shift from the dropdown to view the schedule grid."}
                    </p>
                </div>
            ) : (
                <div className="flex flex-col items-center justify-center py-16 text-center border border-border rounded-2xl bg-card shadow-[var(--shadow-card)] no-print">
                    <CalendarCheck className="h-12 w-12 text-muted-foreground mb-4" />
                    <h3 className="font-semibold text-lg mb-1">Select an Exam</h3>
                    <p className="text-sm text-muted-foreground max-w-sm">Choose an exam to create its schedule.</p>
                </div>
            )}

            {/* Missing Subjects Alert */}
            {hasGrid && (() => {
                const missingByClass: { className: string; missing: string[] }[] = [];
                for (const cls of shiftClasses) {
                    const allSubjects = subjectsByClass[cls.id] || [];
                    const scheduledSubjectIds = schedules
                        .filter((s) => s.class_id === cls.id && s.exam_id === selectedExam)
                        .map((s) => s.subject_id);
                    const missing = allSubjects.filter((s) => !s.is_optional && !scheduledSubjectIds.includes(s.id));
                    if (missing.length > 0) {
                        missingByClass.push({ className: cls.name, missing: missing.map((m) => m.name) });
                    }
                }
                if (missingByClass.length === 0) return null;
                return (
                    <div className="mt-3 p-3 rounded-md border border-[var(--warning-border)] bg-[var(--warning-bg)] no-print">
                        <div className="flex items-center gap-1.5 text-[var(--warning-text)] font-semibold text-sm mb-2">
                            <WarningCircle size={16} strokeWidth={1.5} /> Missing Subjects
                        </div>
                        <div className="space-y-1">
                            {missingByClass.map((item) => (
                                <p key={item.className} className="text-xs text-[var(--warning-text)]">
                                    <strong>{item.className}:</strong> {item.missing.join(", ")}
                                </p>
                            ))}
                        </div>
                    </div>
                );
            })()}

            {/* Instructions Section */}
            {hasGrid && (
                <div className="exam-instructions-section">
                    <h3 className="text-sm font-semibold mb-3 no-print flex items-center gap-1.5">
                        <TextT className="h-4 w-4" /> Instructions
                    </h3>

                    {/* Add instruction - no-print */}
                    <div className="flex gap-2 mb-3 no-print">
                        <Input
                            id="exam-schedule-new-instruction"
                            name="new_instruction"
                            aria-label="Add exam instruction"
                            value={newInstruction}
                            onChange={(e) => setNewInstruction(e.target.value)}
                            placeholder="Add an instruction..."
                            onKeyDown={(e) => { if (e.key === "Enter") addInstruction(); }}
                            className="flex-1"
                        />
                        <Button type="button" size="sm" onClick={addInstruction} className="gap-1.5">
                            <Plus className="size-4" /> Add
                        </Button>
                    </div>

                    {/* Instructions list */}
                    {instructions.length > 0 && (
                        <div className="instructions-list">
                            <h4 className="instructions-title">Instructions:</h4>
                            <ul className="instructions-bullets">
                                {instructions.map((inst, idx) => (
                                    <li key={inst.id}>
                                        <span className="instruction-number">{idx + 1}.</span>
                                        <span
                                            className="instruction-text"
                                            style={{
                                                fontWeight: inst.bold ? 600 : 450,
                                                fontStyle: inst.italic ? "italic" : "normal",
                                                textDecoration: inst.underline ? "underline" : "none",
                                            }}
                                        >
                                            {inst.text}
                                        </span>
                                        <div className="instruction-actions no-print">
                                            <button type="button" aria-label="Toggle bold" onClick={() => toggleStyle(inst.id, "bold")} className={`action-btn ${inst.bold ? "active" : ""}`} title="Bold">
                                                <TextB className="h-3 w-3" />
                                            </button>
                                            <button type="button" aria-label="Toggle italic" onClick={() => toggleStyle(inst.id, "italic")} className={`action-btn ${inst.italic ? "active" : ""}`} title="Italic">
                                                <TextItalic className="h-3 w-3" />
                                            </button>
                                            <button type="button" aria-label="Toggle underline" onClick={() => toggleStyle(inst.id, "underline")} className={`action-btn ${inst.underline ? "active" : ""}`} title="Underline">
                                                <TextUnderline className="h-3 w-3" />
                                            </button>
                                            <button type="button" aria-label="Remove instruction" onClick={() => removeInstruction(inst.id)} className="action-btn delete" title="Remove">
                                                <Trash size={12} strokeWidth={1.5} />
                                            </button>
                                        </div>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    )}
                </div>
            )}

            {/* Clone Exam Schedule Dialog */}
            <Dialog open={cloneDialogOpen} onOpenChange={setCloneDialogOpen}>
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2">
                            <Copy className="h-4 w-4" />
                            Clone Schedule From Previous Exam
                        </DialogTitle>
                        <DialogDescription className="sr-only">
                            Copy shifts, instructions, and subject slots from an earlier exam into the selected exam.
                        </DialogDescription>
                    </DialogHeader>
                    <div className="space-y-4 py-2">
                        <div className="grid gap-1.5">
                            <Label htmlFor="exam-schedule-clone-source">Source Exam</Label>
                            <Select name="clone_source_exam" value={cloneSourceExam} onValueChange={setCloneSourceExam}>
                                <SelectTrigger id="exam-schedule-clone-source"><SelectValue placeholder="Choose source exam" /></SelectTrigger>
                                <SelectContent>
                                    {exams.filter((e) => e.id !== selectedExam).map((e) => (
                                        <SelectItem key={e.id} value={e.id}>{e.name}</SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                            <p className="text-xs text-muted-foreground">
                                Copies shifts, instructions, and subject slots into the selected exam. Dates are mapped cleanly and can be adjusted anytime.
                            </p>
                        </div>
                        <div className="flex justify-end gap-2">
                            <Button type="button" variant="outline" onClick={() => setCloneDialogOpen(false)}>Cancel</Button>
                            <Button type="button" onClick={handleCloneFromExam} disabled={!cloneSourceExam || cloning}>
                                {cloning ? "Cloning..." : "Clone Schedule"}
                            </Button>
                        </div>
                    </div>
                </DialogContent>
            </Dialog>

            {/* Shift Management Dialog */}
            <Dialog open={shiftDialogOpen} onOpenChange={setShiftDialogOpen}>
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2">
                            <Stack className="h-4 w-4" />
                            {shiftForm.id ? "Edit" : "Create"} Shift
                        </DialogTitle>
                        <DialogDescription className="sr-only">
                            Configure shift name, exam time window, and assigned classes.
                        </DialogDescription>
                    </DialogHeader>
                    <form onSubmit={(e) => { e.preventDefault(); saveShift(); }} className="grid gap-4 py-2">
                        <div className="grid gap-1.5">
                            <Label htmlFor="exam-shift-name">Shift Name *</Label>
                            <Input
                                id="exam-shift-name"
                                name="shift_name"
                                value={shiftForm.name}
                                onChange={(e) => setShiftForm((p) => ({ ...p, name: e.target.value }))}
                                placeholder="e.g. Morning Shift"
                            />
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                            <div className="grid gap-1.5">
                                <Label htmlFor="exam-shift-start-time">Start time</Label>
                                <Input id="exam-shift-start-time" name="shift_start_time" type="time" value={shiftForm.start_time} onChange={(e) => setShiftForm((p) => ({ ...p, start_time: e.target.value }))} />
                            </div>
                            <div className="grid gap-1.5">
                                <Label htmlFor="exam-shift-end-time">End time</Label>
                                <Input id="exam-shift-end-time" name="shift_end_time" type="time" value={shiftForm.end_time} onChange={(e) => setShiftForm((p) => ({ ...p, end_time: e.target.value }))} />
                            </div>
                        </div>
                        <div className="grid gap-1.5">
                            <p id="exam-shift-classes-label" className="text-sm font-medium leading-none">Classes in this shift *</p>
                            <div role="group" aria-labelledby="exam-shift-classes-label" className="flex flex-wrap gap-2.5 p-3 border border-border rounded-lg max-h-[200px] overflow-y-auto">
                                {classes.map((c) => (
                                    <label key={c.id} htmlFor={`exam-shift-class-${c.id}`} className="flex items-center gap-2 text-sm cursor-pointer select-none min-w-[100px]">
                                        <Checkbox
                                            id={`exam-shift-class-${c.id}`}
                                            checked={shiftForm.class_ids.includes(c.id)}
                                            onCheckedChange={() => toggleShiftClass(c.id)}
                                        />
                                        <span>{c.name}</span>
                                    </label>
                                ))}
                            </div>
                        </div>
                        <div className="flex gap-2">
                            <Button type="submit" className="flex-1">
                                {shiftForm.id ? "Update shift" : "Create shift"}
                            </Button>
                            {shiftForm.id && (
                                <Button
                                    type="button"
                                    variant="outline"
                                    aria-label="Delete shift"
                                    className="text-destructive hover:text-destructive hover:bg-destructive/10"
                                    onClick={() => {
                                        const id = shiftForm.id;
                                        const name = shiftForm.name || "this shift";
                                        setShiftDialogOpen(false);
                                        setConfirmAction({ kind: "delete-shift", id, name });
                                    }}
                                >
                                    <Trash size={16} strokeWidth={1.5} />
                                </Button>
                            )}
                        </div>
                    </form>
                </DialogContent>
            </Dialog>

            {/* Date Management Dialog */}
            <Dialog open={dateDialogOpen} onOpenChange={setDateDialogOpen}>
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>Manage exam dates</DialogTitle>
                        <DialogDescription className="sr-only">
                            Add or remove exam dates for the selected exam schedule.
                        </DialogDescription>
                    </DialogHeader>
                    <div className="grid gap-4 py-2">
                        {/* Quick Date-Range Generator */}
                        <div className="rounded-xl border border-border bg-surface-sunken/70 p-3 space-y-2.5">
                            <p className="text-[13px] font-semibold text-foreground">
                                Generate date range
                            </p>
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                <div className="space-y-1">
                                    <Label htmlFor="range-start-date" className="text-xs text-text-secondary">
                                        Start date
                                    </Label>
                                    <DatePicker
                                        id="range-start-date"
                                        value={rangeStartDate}
                                        onChange={setRangeStartDate}
                                        className="h-9 text-xs"
                                    />
                                </div>
                                <div className="space-y-1">
                                    <Label htmlFor="range-days-count" className="text-xs text-text-secondary">
                                        Exam days
                                    </Label>
                                    <Input
                                        id="range-days-count"
                                        type="number"
                                        min="1"
                                        max="30"
                                        value={rangeDaysCount}
                                        onChange={(e) => setRangeDaysCount(e.target.value)}
                                        className="h-9 text-xs tabular-nums"
                                    />
                                </div>
                                <div className="space-y-1">
                                    <Label htmlFor="range-skip-mode" className="text-xs text-text-secondary">
                                        Skip days
                                    </Label>
                                    <Select
                                        value={rangeSkipMode}
                                        onValueChange={(v) => setRangeSkipMode(v as "fri" | "fri_sat" | "none")}
                                    >
                                        <SelectTrigger id="range-skip-mode" className="h-9 text-xs">
                                            <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="fri">Skip Fridays</SelectItem>
                                            <SelectItem value="fri_sat">Skip Fri &amp; Sat</SelectItem>
                                            <SelectItem value="none">Include all days</SelectItem>
                                        </SelectContent>
                                    </Select>
                                </div>
                            </div>
                            <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={handleGenerateDateRange}
                                className="w-full h-9 gap-1.5 border-border-strong bg-card"
                            >
                                <Wand2 className="size-3.5 text-primary" />
                                Generate dates
                            </Button>
                        </div>

                        <div className="flex gap-2">
                            <DatePicker id="exam-schedule-new-date" value={newDate} onChange={setNewDate} placeholder="Pick exam date" className="flex-1" />
                            <Button type="button" size="sm" onClick={addDate} className="gap-1"><Plus size={12} strokeWidth={1.5} /> Add</Button>
                        </div>
                        {examDates.length > 0 ? (
                            <div className="space-y-1.5 max-h-[300px] overflow-y-auto">
                                {examDates.map((date) => {
                                    const { date: formatted, day } = formatDateDisplay(date);
                                    return (
                                        <div key={date} className="flex items-center justify-between px-3 py-2 rounded-md border text-sm">
                                            <div>
                                                <span className="font-medium">{formatted}</span>
                                                <span className="text-muted-foreground ml-2">({day})</span>
                                            </div>
                                            <Button type="button" size="icon" variant="ghost" aria-label={`Remove exam date ${formatted}`} className="h-10 w-10 sm:h-7 sm:w-7 hover:text-destructive hover:bg-destructive/10" onClick={() => removeDate(date)}>
                                                <Trash size={12} strokeWidth={1.5} />
                                            </Button>
                                        </div>
                                    );
                                })}
                            </div>
                        ) : (
                            <p className="text-sm text-muted-foreground text-center py-4">No dates added yet</p>
                        )}
                    </div>
                </DialogContent>
            </Dialog>

            {/* Cell PencilSimple Dialog */}
            <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
                <DialogContent className="sm:max-w-sm">
                    <DialogHeader>
                        <DialogTitle>
                            {formData.id ? "Edit subject" : "Assign subject"} — {getName(classes, formData.class_id)}
                        </DialogTitle>
                        <DialogDescription className="sr-only">
                            Assign or update the subject scheduled for this class and date.
                        </DialogDescription>
                    </DialogHeader>
                    <form onSubmit={(e) => { e.preventDefault(); handleSave(); }} className="grid gap-4 py-2">
                        <div className="text-sm text-muted-foreground">
                            Date: <strong>{formatDateDisplay(formData.exam_date).date}</strong> ({formatDateDisplay(formData.exam_date).day})
                        </div>
                        <div className="grid gap-1.5">
                            <Label htmlFor="exam-cell-subject">Subject *</Label>
                            <Select name="subject_id" value={formData.subject_id} onValueChange={(v) => setFormData((p) => ({ ...p, subject_id: v }))}>
                                <SelectTrigger id="exam-cell-subject"><SelectValue placeholder="Select subject" /></SelectTrigger>
                                <SelectContent>
                                    {activeSubjects.map((s) => (<SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>))}
                                </SelectContent>
                            </Select>
                            {activeSubjects.length === 0 && (
                                <p className="text-xs text-[var(--danger-text)] flex items-center gap-1">
                                    <WarningCircle size={12} strokeWidth={1.5} className="text-[var(--danger-text)]" /> No subjects found for this class
                                </p>
                            )}
                        </div>
                        <div className="flex items-center gap-2 mt-2">
                            {formData.id && (
                                <Button
                                    type="button"
                                    variant="outline"
                                    disabled={submitting}
                                    onClick={() => {
                                        const idToDelete = formData.id;
                                        setDialogOpen(false);
                                        setConfirmAction({ kind: "delete-entry", id: idToDelete });
                                    }}
                                    className="text-destructive border-destructive/30 hover:bg-destructive/10 hover:text-destructive"
                                >
                                    <Trash size={14} className="mr-1.5" />
                                    Remove
                                </Button>
                            )}
                            <Button type="submit" disabled={submitting} className="flex-1">
                                {submitting ? "Saving..." : formData.id ? "Update" : "Assign"}
                            </Button>
                        </div>
                    </form>
                </DialogContent>
            </Dialog>

            {/* Styles */}
            <style jsx global>{`
                .print-header { display: none; text-align: center; }
                .routine-table-wrapper { width: 100%; max-width: 100%; overflow-x: auto; border-radius: 16px; border: 1px solid var(--border); box-shadow: var(--shadow-card); background: var(--surface); }
                .dark .routine-table-wrapper { border-color: var(--border); }
                .routine-table { width: 100%; border-collapse: separate; border-spacing: 0; font-size: 13px; }
                .routine-table th, .routine-table td {
                    border-right: 1px solid var(--border);
                    border-bottom: 1px solid var(--border);
                    padding: 6px 8px;
                    text-align: center;
                    vertical-align: middle;
                }
                .routine-table th:last-child, .routine-table td:last-child { border-right: none; }
                .routine-table tbody tr:last-child td { border-bottom: none; }
                .dark .routine-table th, .dark .routine-table td { border-color: var(--border); }
                .day-header { background: var(--muted); color: var(--foreground); font-weight: 600; font-size: 13px; border-color: var(--border) !important; }
                .period-header { background: var(--muted); color: var(--foreground); font-size: 13px; padding: 6px 6px; border-color: var(--border) !important; }
                .day-cell { background: var(--surface-sunken); color: var(--foreground); font-weight: 500; font-size: 13px; white-space: nowrap; }
                .routine-table tbody tr:nth-child(even) .day-cell { background: var(--muted); }
                .routine-table tbody tr:nth-child(even) .period-cell { background: var(--card); }
                .dark .day-cell { background: var(--surface-sunken); color: var(--foreground); }
                .period-cell { position: relative; min-height: 45px; transition: background-color 0.15s; background: var(--surface); }
                .period-cell.empty:hover { background: var(--muted); }
                .period-cell.filled { background: var(--surface); }
                .period-cell.filled:hover { background: var(--muted); }
                .cell-content { position: relative; }
                .subject-name { font-weight: 500; font-size: 13px; line-height: 1.35; color: var(--foreground); }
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

                /* Add more button */
                .add-more-btn {
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    margin: 3px auto 0;
                    width: 24px;
                    height: 24px;
                    border-radius: 50%;
                    border: 1.5px dashed var(--border);
                    color: var(--text-muted);
                    background: none;
                    cursor: pointer;
                    opacity: 0;
                    transition: opacity 0.15s ease, border-color 0.15s ease, background-color 0.15s ease, color 0.15s ease;
                }
                .period-cell:hover .add-more-btn,
                .period-cell:focus-within .add-more-btn,
                .add-more-btn:focus-visible {
                    opacity: 1;
                }
                .add-more-btn:hover {
                    border-color: var(--ring);
                    color: var(--foreground);
                    background: var(--surface-hover);
                }

                .delete-btn { position: absolute; top: -2px; right: -2px; opacity: 0; min-width: 24px; min-height: 24px; display: inline-flex; align-items: center; justify-content: center; padding: 3px; border-radius: 4px; transition: opacity 0.15s, background-color 0.15s, color 0.15s; color: var(--danger-text); background: none; border: none; cursor: pointer; }
                .multi-entry:hover .delete-btn,
                .multi-entry:focus-within .delete-btn,
                .period-cell:hover .delete-btn,
                .period-cell:focus-within .delete-btn,
                .delete-btn:focus-visible { opacity: 1; }
                .delete-btn:hover { color: var(--danger-text); background: var(--danger-bg); }
                @media (hover: none), (pointer: coarse) {
                    .add-more-btn,
                    .delete-btn {
                        opacity: 1;
                        min-width: 32px;
                        min-height: 32px;
                    }
                }

                /* Instructions — no border */
                .instructions-list { margin-top: 8px; padding: 8px 0; }
                .instructions-title { font-weight: 660; font-variation-settings: "GRAD" 0; font-size: 13px; margin-bottom: 8px; color: var(--foreground); }
                .dark .instructions-title { color: var(--foreground); }
                .instructions-bullets { list-style: none; padding: 0; margin: 0; }
                .instructions-bullets li {
                    display: flex;
                    align-items: flex-start;
                    gap: 6px;
                    padding: 3px 0;
                    font-size: 13px;
                    line-height: 1.5;
                }
                .instruction-number { font-weight: 450; min-width: 18px; color: var(--primary); }
                .dark .instruction-number { color: var(--text-muted); }
                .instruction-text { flex: 1; }
                .instruction-actions { display: flex; gap: 2px; margin-left: 8px; }
                .action-btn {
                    padding: 3px;
                    border-radius: 4px;
                    color: var(--text-muted);
                    transition: background-color 0.15s, color 0.15s;
                    cursor: pointer;
                    background: none;
                    border: none;
                    display: inline-flex;
                    align-items: center;
                    justify-content: center;
                }
                @media (max-width: 639px) {
                    .action-btn {
                        min-width: 44px;
                        min-height: 44px;
                        min-height: 36px;
                        padding: 6px;
                    }
                }
                .action-btn:hover { background: var(--surface-hover); }
                .action-btn.active { color: var(--primary); background: var(--surface-hover); }
                .action-btn.delete:hover { color: var(--danger-text); background: var(--danger-bg); }
            `}</style>

            <ConfirmDialog
                open={confirmAction !== null}
                onOpenChange={(open) => { if (!open) setConfirmAction(null); }}
                title={
                    confirmAction?.kind === "remove-date"
                        ? "Date has scheduled exams"
                        : confirmAction?.kind === "duplicate-subject"
                          ? "Subject already scheduled"
                          : confirmAction?.kind === "delete-entry"
                            ? "Delete scheduled subject?"
                            : confirmAction?.kind === "delete-shift"
                              ? `Delete shift "${confirmAction.name}"?`
                              : "Delete entire exam routine"
                }
                description={
                    confirmAction?.kind === "remove-date"
                        ? "This date has scheduled exams. Removing it will permanently delete those schedules."
                        : confirmAction?.kind === "duplicate-subject"
                          ? `"${confirmAction.subjectName}" is already scheduled on ${confirmAction.dupDate} for this class. Assign it again on a different date?`
                          : confirmAction?.kind === "delete-entry"
                            ? "This will remove this subject from the exam schedule slot. You can reassign it later."
                            : confirmAction?.kind === "delete-shift"
                              ? "This shift will be removed from the routine. Scheduled subjects stay saved."
                              : "This will remove all scheduled subjects across all shifts and dates for this exam. Seat plans and duties that depend on them will also be removed. This action cannot be undone."
                }
                confirmLabel={
                    confirmAction?.kind === "delete-routine"
                        ? "Delete everything"
                        : confirmAction?.kind === "delete-entry" || confirmAction?.kind === "delete-shift"
                          ? "Delete"
                          : "Continue"
                }
                variant={
                    confirmAction?.kind === "delete-routine" ||
                    confirmAction?.kind === "delete-entry" ||
                    confirmAction?.kind === "delete-shift"
                        ? "destructive"
                        : "default"
                }
                onConfirm={() => {
                    const action = confirmAction;
                    setConfirmAction(null);
                    if (action?.kind === "remove-date") void removeDateWithSchedules(action.date);
                    else if (action?.kind === "duplicate-subject") void handleSave(true);
                    else if (action?.kind === "delete-entry") void performDeleteEntry(action.id);
                    else if (action?.kind === "delete-shift") deleteShift(action.id);
                    else if (action?.kind === "delete-routine") void performDeleteRoutine();
                }}
            />
        </div>
    );
}
