// Exam Schedule — Grid layout with Shift management, instructions, print
"use client";

import { useEffect, useState, useMemo, useCallback, useRef, type MouseEvent } from "react";
import { createClient } from "@/lib/supabase/client";
import { printHtml } from "@/lib/print-utils";
import {
    CLASS_COLUMNS,
    EXAM_COLUMNS,
    EXAM_SCHEDULE_COLUMNS,
    SUBJECT_COLUMNS,
} from "@/lib/supabase/select-columns";
import type { Class, Subject, Exam, ExamSchedule } from "@/lib/database.types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { CalendarCheck, Plus, Trash2 as Trash, Printer, X, CalendarPlus, AlertCircle as WarningCircle, Bold as TextB, Italic as TextItalic, Underline as TextUnderline, Type as TextT, Layers as Stack, Pencil } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { toast } from "sonner";

interface SchoolInfo {
    name: string;
    address: string;
    phone: string;
    email: string;
    logo_url: string;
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
        const dd = d.getDate().toString().padStart(2, "0");
        const mm = (d.getMonth() + 1).toString().padStart(2, "0");
        const yyyy = d.getFullYear();
        return {
            date: `${dd}/${mm}/${yyyy}`,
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

export default function ExamSchedulePage() {
    const supabase = useMemo(() => createClient(), []);

    const [classes, setClasses] = useState<Class[]>([]);
    const [exams, setExams] = useState<Exam[]>([]);
    const [schedules, setSchedules] = useState<ExamSchedule[]>([]);
    const [schoolInfo, setSchoolInfo] = useState<SchoolInfo | null>(null);
    const [subjectsByClass, setSubjectsByClass] = useState<Record<string, Subject[]>>({});

    const [selectedExam, setSelectedExam] = useState("");
    const [shifts, setShifts] = useState<Shift[]>([]);
    const [selectedShiftId, setSelectedShiftId] = useState("");
    const [examDates, setExamDates] = useState<string[]>([]);
    const [newDate, setNewDate] = useState("");
    const [instructions, setInstructions] = useState<Instruction[]>([]);
    const [newInstruction, setNewInstruction] = useState("");

    const [loading, setLoading] = useState(true);
    const [dialogOpen, setDialogOpen] = useState(false);
    const [dateDialogOpen, setDateDialogOpen] = useState(false);
    const [shiftDialogOpen, setShiftDialogOpen] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [confirmAction, setConfirmAction] = useState<
        | { kind: "remove-date"; date: string }
        | { kind: "duplicate-subject"; subjectName: string; dupDate: string }
        | { kind: "delete-routine" }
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
    useEffect(() => {
        (async () => {
            const [cRes, eRes, schoolRes] = await Promise.all([
                supabase.from("classes").select(CLASS_COLUMNS).order("numeric_value"),
                supabase.from("exams").select(EXAM_COLUMNS).order("term").order("exam_type"),
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                (supabase as any).from("school_info").select("name, address, phone, email, logo_url").limit(1).single(),
            ]);
            setClasses(cRes.data || []);
            setExams(eRes.data || []);
            if (schoolRes.data) setSchoolInfo(schoolRes.data as SchoolInfo);
            setLoading(false);
        })();
    }, [supabase]);

    // Load subjects for all classes
    useEffect(() => {
        if (classes.length === 0) return;
        (async () => {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const { data } = await (supabase as any).from("subjects").select(SUBJECT_COLUMNS).order("name");
            if (data) {
                const map: Record<string, Subject[]> = {};
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                for (const s of (data as any[])) {
                    if (!map[s.class_id]) map[s.class_id] = [];
                    map[s.class_id].push(s);
                }
                setSubjectsByClass(map);
            }
        })();
    }, [classes, supabase]);

    const loadedExamRef = useRef<string>("");
    const saveTimeoutRef = useRef<NodeJS.Timeout | null>(null);

    // Load schedules when exam changes
    const loadSchedules = useCallback(async () => {
        if (!selectedExam) { setSchedules([]); return; }
        const { data } = await supabase
            .from("exam_schedules")
            .select(EXAM_SCHEDULE_COLUMNS)
            .eq("exam_id", selectedExam)
            .order("exam_date");
        setSchedules(data || []);
    }, [selectedExam, supabase]);

    useEffect(() => { loadSchedules(); }, [loadSchedules]);

    // When exam changes, load saved config from backend API (database), fallback to localStorage
    useEffect(() => {
        if (!selectedExam) {
            loadedExamRef.current = "";
            setShifts([]);
            setExamDates([]);
            setInstructions([]);
            setSelectedShiftId("");
            return;
        }

        let isCancelled = false;

        (async () => {
            try {
                const res = await fetch(`/api/administration/exam-schedule/config?exam_id=${selectedExam}`);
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

                    try {
                        localStorage.setItem(`exam_config_${selectedExam}`, JSON.stringify({
                            shifts: loadedShifts,
                            dates: loadedDates,
                            instructions: loadedInstructions,
                            selectedShiftId: initialShiftId,
                        }));
                    } catch {}

                    loadedExamRef.current = selectedExam;
                    return;
                }
            } catch (err) {
                console.error("Failed to load exam config from API, trying localStorage fallback:", err);
            }

            // Fallback to localStorage if API failed
            if (!isCancelled) {
                try {
                    const saved = localStorage.getItem(`exam_config_${selectedExam}`);
                    if (saved) {
                        const config = JSON.parse(saved);
                        const loadedShifts = config.shifts || [];
                        setShifts(loadedShifts);
                        setExamDates(config.dates || []);
                        setInstructions(config.instructions || []);
                        setSelectedShiftId(config.selectedShiftId || (loadedShifts.length > 0 ? loadedShifts[0].id : ""));
                    } else {
                        setShifts([]);
                        setExamDates([]);
                        setInstructions([]);
                        setSelectedShiftId("");
                    }
                } catch {
                    setShifts([]); setExamDates([]); setInstructions([]); setSelectedShiftId("");
                }
                loadedExamRef.current = selectedExam;
            }
        })();

        return () => {
            isCancelled = true;
        };
    }, [selectedExam]);

    // Save config to database and localStorage whenever shifts, dates, instructions, or active shift changes
    useEffect(() => {
        if (!selectedExam || loadedExamRef.current !== selectedExam) return;

        const config = { shifts, dates: examDates, instructions, selectedShiftId };

        // Save immediately to localStorage
        try {
            localStorage.setItem(`exam_config_${selectedExam}`, JSON.stringify(config));
        } catch {}

        // Debounce sync to backend database
        if (saveTimeoutRef.current) {
            clearTimeout(saveTimeoutRef.current);
        }
        saveTimeoutRef.current = setTimeout(() => {
            fetch("/api/administration/exam-schedule/config", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    exam_id: selectedExam,
                    shifts,
                    dates: examDates,
                    instructions,
                    selectedShiftId,
                }),
            }).catch((err) => console.error("Failed to save exam config to database:", err));
        }, 400);

        return () => {
            if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
        };
    }, [shifts, examDates, instructions, selectedShiftId, selectedExam]);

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

    const saveShift = () => {
        if (!shiftForm.name.trim()) { toast.error("Shift name is required"); return; }
        if (shiftForm.class_ids.length === 0) { toast.error("Select at least one class"); return; }

        if (shiftForm.id) {
            setShifts((prev) => prev.map((s) => s.id === shiftForm.id ? { ...shiftForm } : s));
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

    const removeDate = (date: string) => {
        const hasSchedules = schedules.some((s) => s.exam_date === date);
        if (hasSchedules) {
            setConfirmAction({ kind: "remove-date", date });
            return;
        }
        setExamDates((prev) => prev.filter((d) => d !== date));
    };

    const removeDateWithSchedules = async (date: string) => {
        for (const s of schedules.filter((s) => s.exam_date === date)) {
            await supabase.from("exam_schedules").delete().eq("id", s.id);
        }
        loadSchedules();
        setExamDates((prev) => prev.filter((d) => d !== date));
    };

    // Cell operations
    const findSchedules = (classId: string, date: string) => {
        return schedules.filter((s) => s.class_id === classId && s.exam_date === date);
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
            const result = await res.json();
            if (!result.success) { toast.error(result.error); return; }
            toast.success(formData.id ? "Updated" : "Added");
            setDialogOpen(false);
            loadSchedules();
        } catch { toast.error("Failed to save"); }
        finally { setSubmitting(false); }
    };

    const handleDeleteEntry = async (id: string) => {
        try {
            await fetch(`/api/administration/exam-schedule?id=${id}`, { method: "DELETE" });
            toast.success("Deleted");
            loadSchedules();
        } catch { toast.error("Failed to delete"); }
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

    const handlePrint = () => {
        if (!selectedShift) return;

        // Build table header cells from exam dates
        const headerCells = examDates.map((date) => {
            const { date: formatted, day } = formatDateDisplay(date);
            return `<th><div class="p-num">${formatted}</div><div class="p-time">${day}</div></th>`;
        }).join("");

        // Build table body rows
        const bodyRows = shiftClasses.map((cls) => {
            const cells = examDates.map((date) => {
                const entries = findSchedules(cls.id, date);
                if (entries.length === 0) return `<td class="empty">—</td>`;
                const parts = entries.map((entry) => `<div class="subj">${getName(subjectsByClass[cls.id] || [], entry.subject_id)}</div>`);
                return `<td>${parts.join('<div class="multi-sep"></div>')}</td>`;
            }).join("");
            return `<tr><td class="day-col">${cls.name}</td>${cells}</tr>`;
        }).join("");

        // Build instructions HTML
        let instructionsHtml = "";
        if (instructions.length > 0) {
            const items = instructions.map((inst, idx) => {
                let style = "";
                if (inst.bold) style += "font-weight:700;";
                if (inst.italic) style += "font-style:italic;";
                if (inst.underline) style += "text-decoration:underline;";
                return `<li><span class="inst-num">${idx + 1}.</span> <span style="${style}">${inst.text}</span></li>`;
            }).join("");
            instructionsHtml = `
                <div class="inst-section">
                    <h4>Instructions</h4>
                    <ul>${items}</ul>
                </div>
            `;
        }

        const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Exam Schedule - ${examName}</title>
<link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap" rel="stylesheet">
<style>
@page { size: A4 landscape; margin: 6mm 8mm; }
* { margin: 0; padding: 0; box-sizing: border-box; }
body { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; font-family: 'Plus Jakarta Sans', sans-serif; color: #0f172a; font-size: 11px; line-height: 1.4; background: #fff; padding: 6px 12px; }

.pg { width: 100%; max-width: 1100px; margin: 0 auto; }

/* Institutional Header */
.hdr { text-align: center; margin-bottom: 6px; }
.hdr img { height: 44px; margin: 0 auto 3px; display: block; }
.hdr h1 { font-size: 20px; font-weight: 800; color: #0f172a; letter-spacing: 0.6px; margin: 0; text-transform: uppercase; }
.hdr .ad { font-size: 10px; color: #64748b; margin-top: 2px; font-weight: 500; }

/* Clean Title Ribbon */
.tbar { display: flex; align-items: center; justify-content: space-between; background: #f8fafc !important; border: 1.5px solid #334155; padding: 7px 16px; margin: 8px 0 10px 0; border-radius: 6px; }
.tbar .badge-title { font-size: 12.5px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.8px; color: #0f172a; }
.tbar .badge-scope { font-size: 12px; font-weight: 700; color: #0f172a; letter-spacing: 0.5px; }
.tbar .badge-meta { font-size: 10px; font-weight: 600; color: #475569; }

/* Routine Table Grid with Clear Crisp Borders */
table.main-table { width: 100%; border-collapse: collapse; border: 1.5px solid #334155; background: #ffffff; }

table.main-table thead th { background: #f1f5f9 !important; color: #0f172a; padding: 8px 4px; text-align: center; border: 1px solid #334155; vertical-align: middle; }
table.main-table thead th.day-th { width: 90px; min-width: 90px; font-size: 11px; font-weight: 800; letter-spacing: 0.8px; text-transform: uppercase; border: 1px solid #334155; }

.p-num { font-size: 9.5px; font-weight: 800; letter-spacing: 0.5px; text-transform: uppercase; color: #0f172a; }
.p-time { font-size: 8px; font-weight: 600; color: #475569; margin-top: 1px; text-transform: uppercase; }

table.main-table tbody tr { min-height: 40px; }
table.main-table tbody td { padding: 6px 4px; text-align: center; vertical-align: middle; border: 1px solid #334155; background: #ffffff; }

td.day-col { font-weight: 800; font-size: 10.5px; text-transform: uppercase; letter-spacing: 0.5px; width: 90px; min-width: 90px; color: #0f172a; background: #f8fafc !important; border: 1px solid #334155; text-align: center; }
td.empty { background: #ffffff !important; color: #94a3b8; font-size: 14px; font-weight: 300; }

.subj { font-weight: 700; font-size: 10.5px; color: #0f172a; line-height: 1.25; }
.multi-sep { border-top: 1px dashed #cbd5e1; margin: 3px 0; }

/* Instructions */
.inst-section { margin-top: 10px; background: #f8fafc !important; border: 1.5px solid #334155; border-radius: 6px; padding: 8px 14px; }
.inst-section h4 { font-size: 10.5px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.6px; color: #0f172a; margin-bottom: 4px; }
.inst-section ul { list-style: none; padding: 0; color: #334155; }
.inst-section li { font-size: 9.5px; line-height: 1.4; display: flex; align-items: flex-start; gap: 4px; color: #334155; }
.inst-num { font-weight: 800; min-width: 16px; color: #0f172a; }

/* Signature Section */
.sigs { width: 100%; table-layout: fixed; margin-top: 28px; border-collapse: collapse; border: none; }
.sigs td { text-align: center; vertical-align: top; border: none; padding: 0 15px; }
.sigb { width: 150px; margin: 0 auto; border-top: 1.5px solid #334155; padding-top: 4px; font-size: 10px; font-weight: 700; color: #334155; text-transform: uppercase; letter-spacing: 0.5px; }

.footer-note { text-align: center; font-size: 8.5px; color: #94a3b8; margin-top: 12px; font-weight: 500; letter-spacing: 0.4px; }
</style></head><body>
<div class="pg">

<div class="hdr">
${schoolInfo?.logo_url ? `<img src="${schoolInfo.logo_url}" alt="Logo">` : ""}
<h1>${schoolInfo?.name || "School Name"}</h1>
<p class="ad">${schoolInfo?.address || ""}${schoolInfo?.phone ? " &bull; Phone: " + schoolInfo.phone : ""}${schoolInfo?.email ? " &bull; " + schoolInfo.email : ""}</p>
</div>

<div class="tbar">
<div class="badge-title">${examName}</div>
<div class="badge-scope">${getShiftDisplayName(selectedShift).toUpperCase()} &bull; TIME: ${formatTime12(selectedShift.start_time)} TO ${formatTime12(selectedShift.end_time)}</div>
<div class="badge-meta">Issued: ${new Date().toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" })}</div>
</div>

<table class="main-table">
<thead><tr><th class="day-th">Class</th>${headerCells}</tr></thead>
<tbody>${bodyRows}</tbody>
</table>

${instructionsHtml}

<table class="sigs">
<tr>
<td><div class="sigb">Exam Controller</div></td>
<td><div class="sigb">Academic In-Charge</div></td>
<td><div class="sigb">Principal / Headmaster</div></td>
</tr>
</table>

<div class="footer-note">Computer Generated Official Schedule &bull; Valid Without Manual Signature</div>
</div>
</body></html>`;

        printHtml(html);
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
            await supabase.from("exam_seat_plans").delete().eq("exam_id", selectedExam);
            await supabase.from("exam_duties").delete().eq("exam_id", selectedExam);
            
            // Delete exam config from database and local storage
            try {
                await fetch(`/api/administration/exam-schedule/config?exam_id=${selectedExam}`, {
                    method: "DELETE",
                });
            } catch (err) {
                console.error("Failed to delete exam config from database:", err);
            }
            try {
                localStorage.removeItem(`exam_config_${selectedExam}`);
            } catch {}
            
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
        <div className="space-y-5">
            {/* Header */}
            <PageHeader
                icon={CalendarCheck}
                title="Exam Schedule"
                subtitle="Create exam routines with shifts. Manage dates, classes, and print."
                className="no-print"
                actions={
                    <div className="flex gap-2">
                        {schedules.length > 0 && selectedExam && (
                            <Button variant="destructive" size="sm" onClick={handleDeleteRoutine} className="gap-1.5 shadow-sm hover:shadow">
                                <Trash size={15} strokeWidth={1.5} className=" " /> Delete Routine
                            </Button>
                        )}
                        {hasGrid && (
                            <Button variant="outline" size="sm" onClick={handlePrint} className="gap-1.5 bg-background shadow-sm hover:bg-muted">
                                <Printer size={15} strokeWidth={1.5} className=" " /> Print
                            </Button>
                        )}
                    </div>
                }
            />

            {/* Controls Row */}
            <div className="flex items-end gap-3 flex-wrap no-print">
                <div className="grid gap-1.5">
                    <Label className="text-xs text-muted-foreground">Exam</Label>
                    <Select value={selectedExam} onValueChange={(v) => setSelectedExam(v)}>
                        <SelectTrigger className="w-[200px]"><SelectValue placeholder="Select Exam" /></SelectTrigger>
                        <SelectContent>{exams.map((e) => (<SelectItem key={e.id} value={e.id}>{e.name}</SelectItem>))}</SelectContent>
                    </Select>
                </div>
                {selectedExam && (
                    <>
                        <div className="grid gap-1.5">
                            <Label className="text-xs text-muted-foreground">Shift</Label>
                            <div className="flex gap-1.5">
                                <Select value={selectedShiftId} onValueChange={setSelectedShiftId}>
                                    <SelectTrigger className="w-[180px]"><SelectValue placeholder="Select Shift" /></SelectTrigger>
                                    <SelectContent>
                                        {shifts.map((s) => (
                                            <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                                <Button variant="outline" size="icon" className="h-9 w-9" onClick={openAddShift} title="Add Shift">
                                    <Plus size={16} strokeWidth={1.5} className=" " />
                                </Button>
                                {selectedShift && (
                                    <Button variant="outline" size="icon" className="h-9 w-9" onClick={() => openEditShift(selectedShift)} title="Edit Shift">
                                        <Pencil className="h-3.5 w-3.5" />
                                    </Button>
                                )}
                            </div>
                        </div>
                        <Button variant="outline" size="sm" onClick={() => setDateDialogOpen(true)} className="gap-1.5 h-9">
                            <CalendarPlus className="h-4 w-4" /> Dates ({examDates.length})
                        </Button>
                    </>
                )}
            </div>

            {/* Print Header */}
            <div className="print-header">
                {schoolInfo?.logo_url && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={schoolInfo.logo_url} alt="Logo" style={{ height: 48, margin: "0 auto 6px", display: "block" }} />
                )}
                <h2 style={{ fontSize: 18, fontWeight: 700, margin: 0 }}>{schoolInfo?.name || "School Name"}</h2>
                {schoolInfo?.address && <p style={{ fontSize: 12, margin: "2px 0" }}>{schoolInfo.address}</p>}
                {(schoolInfo?.phone || schoolInfo?.email) && (
                    <p style={{ fontSize: 11, margin: "2px 0", color: "#555" }}>
                        {schoolInfo?.phone && `Phone: ${schoolInfo.phone}`}
                        {schoolInfo?.phone && schoolInfo?.email && " | "}
                        {schoolInfo?.email && `Email: ${schoolInfo.email}`}
                    </p>
                )}
                <div style={{ borderTop: "2px solid #1a365d", marginTop: 8, paddingTop: 6 }}>
                    <p style={{ fontSize: 15, fontWeight: 700, color: "#1a365d" }}>{examName}</p>
                    {selectedShift && (
                        <p style={{ fontSize: 13, fontWeight: 600, marginTop: 2 }}>
                            {getShiftDisplayName(selectedShift)} — Time: {formatTime12(selectedShift.start_time)} to {formatTime12(selectedShift.end_time)}
                        </p>
                    )}
                </div>
            </div>

            {/* GRID TABLE */}
            {hasGrid ? (
                <div className="routine-table-wrapper">
                    <table className="routine-table">
                        <thead>
                            <tr>
                                <th className="day-header" style={{ minWidth: 90 }}>Class</th>
                                {examDates.map((date) => {
                                    const { date: formatted, day } = formatDateDisplay(date);
                                    return (
                                        <th key={date} className="period-header" style={{ minWidth: 120 }}>
                                            <div>{formatted}</div>
                                            <div style={{ fontSize: 10, opacity: 0.85, fontWeight: 400 }}>{day}</div>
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
                                                onClick={() => { if (entries.length === 0) openCellDialog(cls.id, date); }}
                                                style={{ cursor: "pointer" }}
                                            >
                                                {entries.length > 0 ? (
                                                    <div className="cell-content multi-cell">
                                                        {entries.map((entry, idx) => (
                                                            <div key={entry.id} className={`multi-entry ${idx > 0 ? "multi-entry-border" : ""}`}>
                                                                <div className="multi-entry-content" onClick={(e: MouseEvent) => { e.stopPropagation(); openCellDialog(cls.id, date, entry.id); }}>
                                                                    <div className="subject-name">{getName(subjectsByClass[cls.id] || [], entry.subject_id)}</div>
                                                                </div>
                                                                <button
                                                                    onClick={(e: MouseEvent) => { e.stopPropagation(); handleDeleteEntry(entry.id); }}
                                                                    className="delete-btn no-print"
                                                                >
                                                                    <X size={10} strokeWidth={2} className="text-red-500" />
                                                                </button>
                                                            </div>
                                                        ))}
                                                        <button
                                                            onClick={(e: MouseEvent) => { e.stopPropagation(); openCellDialog(cls.id, date); }}
                                                            className="add-more-btn no-print"
                                                            title="Add another subject"
                                                        >
                                                            <Plus size={12} strokeWidth={2} />
                                                        </button>
                                                    </div>
                                                ) : (
                                                    <div className="empty-cell">—</div>
                                                )}
                                            </td>
                                        );
                                    })}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            ) : selectedExam ? (
                <div className="flex flex-col items-center justify-center py-16 text-center border-2 border-dashed rounded-lg no-print">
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
                <div className="flex flex-col items-center justify-center py-16 text-center border-2 border-dashed rounded-lg no-print">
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
                    <div className="mt-3 p-3 rounded-md border border-amber-300 bg-amber-50 dark:bg-amber-900/20 dark:border-amber-700 no-print">
                        <div className="flex items-center gap-1.5 text-amber-700 dark:text-amber-400 font-semibold text-sm mb-2">
                            <WarningCircle size={16} strokeWidth={1.5} className=" " /> Missing Subjects
                        </div>
                        <div className="space-y-1">
                            {missingByClass.map((item) => (
                                <p key={item.className} className="text-xs text-amber-800 dark:text-amber-300">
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
                            value={newInstruction}
                            onChange={(e) => setNewInstruction(e.target.value)}
                            placeholder="Add an instruction..."
                            onKeyDown={(e) => { if (e.key === "Enter") addInstruction(); }}
                            className="flex-1"
                        />
                        <Button size="sm" onClick={addInstruction} className="gap-1">
                            <Plus size={12} strokeWidth={1.5} className=".5 .5" /> Add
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
                                                fontWeight: inst.bold ? 700 : 400,
                                                fontStyle: inst.italic ? "italic" : "normal",
                                                textDecoration: inst.underline ? "underline" : "none",
                                            }}
                                        >
                                            {inst.text}
                                        </span>
                                        <div className="instruction-actions no-print">
                                            <button onClick={() => toggleStyle(inst.id, "bold")} className={`action-btn ${inst.bold ? "active" : ""}`} title="TextB">
                                                <TextB className="h-3 w-3" />
                                            </button>
                                            <button onClick={() => toggleStyle(inst.id, "italic")} className={`action-btn ${inst.italic ? "active" : ""}`} title="TextItalic">
                                                <TextItalic className="h-3 w-3" />
                                            </button>
                                            <button onClick={() => toggleStyle(inst.id, "underline")} className={`action-btn ${inst.underline ? "active" : ""}`} title="TextUnderline">
                                                <TextUnderline className="h-3 w-3" />
                                            </button>
                                            <button onClick={() => removeInstruction(inst.id)} className="action-btn delete" title="Remove">
                                                <Trash size={12} strokeWidth={1.5} className=" " />
                                            </button>
                                        </div>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    )}
                </div>
            )}

            {/* Shift Management Dialog */}
            <Dialog open={shiftDialogOpen} onOpenChange={setShiftDialogOpen}>
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2">
                            <Stack className="h-4 w-4" />
                            {shiftForm.id ? "Edit" : "Create"} Shift
                        </DialogTitle>
                    </DialogHeader>
                    <form onSubmit={(e) => { e.preventDefault(); saveShift(); }} className="grid gap-4 py-2">
                        <div className="grid gap-1.5">
                            <Label>Shift Name *</Label>
                            <Input
                                value={shiftForm.name}
                                onChange={(e) => setShiftForm((p) => ({ ...p, name: e.target.value }))}
                                placeholder="e.g. Morning Shift"
                            />
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                            <div className="grid gap-1.5">
                                <Label>Start Time</Label>
                                <Input type="time" value={shiftForm.start_time} onChange={(e) => setShiftForm((p) => ({ ...p, start_time: e.target.value }))} />
                            </div>
                            <div className="grid gap-1.5">
                                <Label>End Time</Label>
                                <Input type="time" value={shiftForm.end_time} onChange={(e) => setShiftForm((p) => ({ ...p, end_time: e.target.value }))} />
                            </div>
                        </div>
                        <div className="grid gap-1.5">
                            <Label>Classes in this Shift *</Label>
                            <div className="flex flex-wrap gap-2 p-3 border rounded-md max-h-[200px] overflow-y-auto">
                                {classes.map((c) => (
                                    <label key={c.id} className="flex items-center gap-1.5 text-sm cursor-pointer select-none min-w-[100px]">
                                        <input
                                            type="checkbox"
                                            checked={shiftForm.class_ids.includes(c.id)}
                                            onChange={() => toggleShiftClass(c.id)}
                                            className="rounded accent-[#1a365d] h-4 w-4"
                                        />
                                        {c.name}
                                    </label>
                                ))}
                            </div>
                        </div>
                        <div className="flex gap-2">
                            <Button type="submit" className="flex-1">
                                {shiftForm.id ? "Update Shift" : "Create Shift"}
                            </Button>
                            {shiftForm.id && (
                                <Button type="button" variant="outline" className="text-destructive hover:text-red-700 hover:bg-destructive/10" onClick={() => { deleteShift(shiftForm.id); setShiftDialogOpen(false); }}>
                                    <Trash size={16} strokeWidth={1.5} className=" " />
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
                        <DialogTitle>Manage Exam Dates</DialogTitle>
                    </DialogHeader>
                    <div className="grid gap-4 py-2">
                        <div className="flex gap-2">
                            <Input type="date" value={newDate} onChange={(e) => setNewDate(e.target.value)} className="flex-1" />
                            <Button size="sm" onClick={addDate} className="gap-1"><Plus size={12} strokeWidth={1.5} className=".5 .5" /> Add</Button>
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
                                            <Button size="icon" variant="ghost" className="h-6 w-6 hover:text-destructive hover:bg-destructive/10" onClick={() => removeDate(date)}>
                                                <Trash size={12} strokeWidth={1.5} className=" " />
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
                            {formData.id ? "Edit" : "Assign Subject"} — {getName(classes, formData.class_id)}
                        </DialogTitle>
                    </DialogHeader>
                    <form onSubmit={(e) => { e.preventDefault(); handleSave(); }} className="grid gap-4 py-2">
                        <div className="text-sm text-muted-foreground">
                            Date: <strong>{formatDateDisplay(formData.exam_date).date}</strong> ({formatDateDisplay(formData.exam_date).day})
                        </div>
                        <div className="grid gap-1.5">
                            <Label>Subject *</Label>
                            <Select value={formData.subject_id} onValueChange={(v) => setFormData((p) => ({ ...p, subject_id: v }))}>
                                <SelectTrigger><SelectValue placeholder="Select Subject" /></SelectTrigger>
                                <SelectContent>
                                    {activeSubjects.map((s) => (<SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>))}
                                </SelectContent>
                            </Select>
                            {activeSubjects.length === 0 && (
                                <p className="text-xs text-red-600 flex items-center gap-1">
                                    <WarningCircle size={12} strokeWidth={1.5} className="text-red-500" /> No subjects found for this class
                                </p>
                            )}
                        </div>
                        <Button type="submit" disabled={submitting} className="mt-2">
                            {submitting ? "Saving..." : formData.id ? "Update" : "Assign"}
                        </Button>
                    </form>
                </DialogContent>
            </Dialog>

            {/* Styles */}
            <style jsx global>{`
                .print-header { display: none; text-align: center; }
                .routine-table-wrapper { overflow-x: auto; border-radius: 8px; border: 1px solid #cbd5e0; }
                .dark .routine-table-wrapper { border-color: #4a5568; }
                .routine-table { width: 100%; border-collapse: separate; border-spacing: 0; font-size: 12px; }
                .routine-table th, .routine-table td {
                    border-right: 1px solid #cbd5e0;
                    border-bottom: 1px solid #cbd5e0;
                    padding: 6px 8px;
                    text-align: center;
                    vertical-align: middle;
                }
                .routine-table th:last-child, .routine-table td:last-child { border-right: none; }
                .routine-table tbody tr:last-child td { border-bottom: none; }
                .dark .routine-table th, .dark .routine-table td { border-color: #4a5568; }
                .day-header { background: #1a365d; color: #fff; font-weight: 700; font-size: 11px; text-transform: uppercase; }
                .period-header { background: #1a365d; color: #fff; font-size: 11px; padding: 6px 4px; }
                .day-cell { background: #f0f4ff; font-weight: 600; font-size: 11px; white-space: nowrap; }
                .dark .day-cell { background: hsl(var(--muted)); }
                .period-cell { position: relative; min-height: 45px; transition: background-color 0.15s; }
                .period-cell.empty:hover { background: hsl(var(--accent)); }
                .period-cell.filled { background: hsl(var(--accent) / 0.5); }
                .period-cell.filled:hover { background: hsl(var(--accent)); }
                .cell-content { position: relative; }
                .subject-name { font-weight: 600; font-size: 12px; line-height: 1.3; color: hsl(var(--foreground)); }
                .empty-cell { color: hsl(var(--muted-foreground)); opacity: 0.3; font-size: 14px; }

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
                    background: hsl(var(--accent) / 0.5);
                }
                .multi-entry-border {
                    border-top: 1px dashed hsl(var(--border));
                }
                .multi-entry-content {
                    cursor: pointer;
                }

                /* Add more button */
                .add-more-btn {
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    margin: 3px auto 0;
                    width: 20px;
                    height: 20px;
                    border-radius: 50%;
                    border: 1.5px dashed hsl(var(--border));
                    color: hsl(var(--muted-foreground));
                    background: none;
                    cursor: pointer;
                    opacity: 0;
                    transition: all 0.15s ease;
                }
                .period-cell:hover .add-more-btn {
                    opacity: 1;
                }
                .add-more-btn:hover {
                    border-color: hsl(var(--ring));
                    color: hsl(var(--foreground));
                    background: hsl(var(--accent));
                }

                .delete-btn { position: absolute; top: -2px; right: -2px; opacity: 0; padding: 2px; border-radius: 4px; transition: opacity 0.15s; color: #dc2626; background: none; border: none; cursor: pointer; }
                .multi-entry:hover .delete-btn { opacity: 1; }
                .period-cell:hover .delete-btn { opacity: 1; }
                .delete-btn:hover { color: #b91c1c; background: rgba(220, 38, 38, 0.1); }

                /* Instructions — no border */
                .instructions-list { margin-top: 8px; padding: 8px 0; }
                .instructions-title { font-weight: 700; font-size: 13px; margin-bottom: 8px; color: #1a365d; }
                .dark .instructions-title { color: hsl(var(--foreground)); }
                .instructions-bullets { list-style: none; padding: 0; margin: 0; }
                .instructions-bullets li {
                    display: flex;
                    align-items: flex-start;
                    gap: 6px;
                    padding: 3px 0;
                    font-size: 12px;
                    line-height: 1.5;
                }
                .instruction-number { font-weight: 600; min-width: 18px; color: #1a365d; }
                .dark .instruction-number { color: hsl(var(--muted-foreground)); }
                .instruction-text { flex: 1; }
                .instruction-actions { display: flex; gap: 2px; margin-left: 8px; }
                .action-btn {
                    padding: 3px;
                    border-radius: 4px;
                    color: hsl(var(--muted-foreground));
                    transition: all 0.15s;
                    cursor: pointer;
                    background: none;
                    border: none;
                }
                .action-btn:hover { background: hsl(var(--accent)); }
                .action-btn.active { color: #1a365d; background: #e2e8f0; }
                .action-btn.delete:hover { color: hsl(0 72% 50%); background: hsl(0 72% 50% / 0.1); }
            `}</style>

            <ConfirmDialog
                open={confirmAction !== null}
                onOpenChange={(open) => { if (!open) setConfirmAction(null); }}
                title={
                    confirmAction?.kind === "remove-date"
                        ? "Date has scheduled exams"
                        : confirmAction?.kind === "duplicate-subject"
                          ? "Subject already scheduled"
                          : "Delete entire exam routine"
                }
                description={
                    confirmAction?.kind === "remove-date"
                        ? "This date has scheduled exams. Removing it will permanently delete those schedules."
                        : confirmAction?.kind === "duplicate-subject"
                          ? `"${confirmAction.subjectName}" is already scheduled on ${confirmAction.dupDate} for this class. Assign it again on a different date?`
                          : "This will remove all scheduled subjects across all shifts and dates for this exam. Seat plans and duties that depend on them will also be removed. This action cannot be undone."
                }
                confirmLabel={confirmAction?.kind === "delete-routine" ? "Delete everything" : "Continue"}
                variant={confirmAction?.kind === "delete-routine" ? "destructive" : "default"}
                onConfirm={() => {
                    const action = confirmAction;
                    setConfirmAction(null);
                    if (action?.kind === "remove-date") void removeDateWithSchedules(action.date);
                    else if (action?.kind === "duplicate-subject") void handleSave(true);
                    else if (action?.kind === "delete-routine") void performDeleteRoutine();
                }}
            />
        </div>
    );
}
