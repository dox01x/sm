"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import { createClient } from "@/lib/supabase/client";
import { fetchAllPages } from "@/lib/supabase/fetch-all";
import { printHtml } from "@/lib/print-utils";
import {
    renderCompactHeader,
    renderDocTitle,
    renderDocFooter,
    renderSignatureBlocks,
    wrapInPrintHtml,
    amountInWords,
} from "@/lib/print-document-builder";
import { useDebounce } from "@/lib/hooks/use-debounce";
import { getCachedSchoolInfo } from "@/lib/cache/master-data-cache";
import { escapeHtml } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableFooter } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { TableSkeleton } from "@/components/feedback/table-skeleton";
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogFooter,
    DialogClose,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import { 
    Plus, Pencil, Trash2, CheckCircle, Printer, FileText, 
    Clock, Filter, Search, X, Coins, Receipt, 
    SlidersHorizontal, Send, UserCheck, FileCheck2
} from "lucide-react";
import {
    DropdownMenu,
} from "@/components/ui/dropdown-menu";
import type { Exam, SchoolInfo } from "@/lib/database.types";
import {
    resolveRecheckState,
    normalizePaperDate,
    computeRecheckStats,
} from "@/lib/exams/paper-recheck";
import { RecheckPapersSection } from "./RecheckPapersSection";

interface ClassInfo {
    id: string;
    name: string;
    numeric_value: number | null;
    paper_checking_rate?: number | null;
    paper_recheck_rate?: number | null;
}

interface SectionInfo {
    id: string;
    name: string;
    class_id: string;
}

interface SubjectInfo {
    id: string;
    name: string;
    class_id: string;
}

interface TeacherInfo {
    id: string;
    name: string;
    designation: string;
    phone: string;
    subject_specialty?: string | null;
}

interface RoutineInfo {
    class_id: string;
    section_id: string;
    subject_id: string;
    teacher_id: string;
}

interface ScheduleInfo {
    id: string;
    class_id: string;
    subject_id: string;
    exam_date: string;
    start_time: string;
    end_time: string;
}


interface Distribution {
    id: string;
    exam_id: string;
    class_id: string;
    section_id: string | null;
    subject_id: string;
    teacher_id: string;
    recheck_teacher_id?: string | null;
    total_copies: number;
    date_given: string;
    date_returned: string | null;
    date_received_from_hall: string | null;
    date_recheck_given?: string | null;
    date_recheck_returned?: string | null;
    recheck_status?: string | null;
    status: string;
    notes: string | null;
}

interface PaperDistFormData {
    class_id: string;
    section_id: string;
    subject_id: string;
    teacher_id: string;
    recheck_teacher_id: string;
    total_copies: string;
    date_given: string;
    date_returned: string;
    date_received_from_hall: string;
    notes: string;
}

const emptyForm: PaperDistFormData = {
    class_id: "",
    section_id: "",
    subject_id: "",
    teacher_id: "",
    recheck_teacher_id: "",
    total_copies: "",
    date_given: "",
    date_returned: "",
    date_received_from_hall: new Date().toISOString().split("T")[0],
    notes: "",
};

function formatBillCurrency(amount: number): string {
    return amount.toLocaleString("en-US", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    });
}

export function PaperCheckingTab({ exams }: { exams: Exam[] }) {
    const [selectedExam, setSelectedExam] = useState("");
    const [loadedExamId, setLoadedExamId] = useState("");
    const [distributions, setDistributions] = useState<Distribution[]>([]);
    const [classes, setClasses] = useState<ClassInfo[]>([]);
    const [sections, setSections] = useState<SectionInfo[]>([]);
    const [subjects, setSubjects] = useState<SubjectInfo[]>([]);
    const [teachers, setTeachers] = useState<TeacherInfo[]>([]);
    const [routines, setRoutines] = useState<RoutineInfo[]>([]);
    const [schedules, setSchedules] = useState<ScheduleInfo[]>([]);
    const [selectedDate, setSelectedDate] = useState<string>("all");
    const [selectedStatus, setSelectedStatus] = useState<string>("all");
    const [searchQuery, setSearchQuery] = useState("");
    const debouncedSearch = useDebounce(searchQuery, 300);
    const [loading, setLoading] = useState(false);
    const [saving, setSaving] = useState(false);
    const [dialogOpen, setDialogOpen] = useState(false);
    const [editingId, setEditingId] = useState<string | null>(null);
    const [form, setForm] = useState<PaperDistFormData>(emptyForm);
    const [isFieldDisabled, setIsFieldDisabled] = useState(false);
    const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
    const [idToDelete, setIdToDelete] = useState<string | null>(null);

    // Remuneration & Class Rates State
    const [schoolInfo, setSchoolInfo] = useState<SchoolInfo | null>(null);
    const [activeSubTab, setActiveSubTab] = useState<"distributions" | "recheck" | "remuneration">("distributions");
    const [remunerationStatusFilter, setRemunerationStatusFilter] = useState<"all" | "returned">("all");
    const [classRatesModalOpen, setClassRatesModalOpen] = useState<boolean>(false);
    const [editingClassRates, setEditingClassRates] = useState<Record<string, string>>({});
    const [editingClassRecheckRates, setEditingClassRecheckRates] = useState<Record<string, string>>({});
    const [savingClassRates, setSavingClassRates] = useState<boolean>(false);
    const [includeOralInBill, setIncludeOralInBill] = useState<boolean>(true);
    const [oralSubjectNames, setOralSubjectNames] = useState<string[]>(["Noorani Oral", "Quran Oral"]);

    // Restore saved localStorage oral preferences post-hydration and listen for Settings changes
    useEffect(() => {
        const syncOralPreferences = () => {
            if (typeof window === "undefined") return;
            const savedOralBill = localStorage.getItem("include_oral_in_paper_bill");
            if (savedOralBill !== null) {
                try {
                    setIncludeOralInBill(JSON.parse(savedOralBill));
                } catch (err) {
                    console.warn("[PaperCheckingTab] Failed to parse include_oral_in_paper_bill:", err);
                }
            }
            const savedSubs = localStorage.getItem("oral_subject_names");
            if (savedSubs) {
                try {
                    const parsed = JSON.parse(savedSubs);
                    if (Array.isArray(parsed) && parsed.length > 0) setOralSubjectNames(parsed);
                } catch (err) {
                    console.warn("[PaperCheckingTab] Failed to parse oral_subject_names:", err);
                }
            }
        };
        queueMicrotask(syncOralPreferences);
        window.addEventListener("storage", syncOralPreferences);
        return () => window.removeEventListener("storage", syncOralPreferences);
    }, []);

    const triggerDelete = (id: string) => {
        setIdToDelete(id);
        setDeleteConfirmOpen(true);
    };

    const handleFormChange = (field: keyof PaperDistFormData, value: string) => {
        setForm(prev => {
            const next = { ...prev, [field]: value };
            if (field === "class_id") {
                next.section_id = "";
                next.subject_id = "";
            }
            if (field === "subject_id" || field === "section_id" || field === "class_id") {
                const classId = next.class_id;
                const sectionId = next.section_id;
                const subjectId = next.subject_id;
                if (classId && subjectId) {
                    const match = routines.find(r => 
                        r.class_id === classId && 
                        (sectionId ? r.section_id === sectionId : true) && 
                        r.subject_id === subjectId
                    );
                    if (match && match.teacher_id) {
                        next.teacher_id = match.teacher_id;
                    }
                }
            }
            return next;
        });
    };

    const supabase = useMemo(() => createClient(), []);

    // Load classes, subjects, teachers, sections, routines, school_info on mount
    useEffect(() => {
        const load = async () => {
            let loadedClasses: ClassInfo[] = [];
            try {
                const { data: primaryClasses, error: classErr } = await supabase
                    .from("classes")
                    .select("id, name, numeric_value, paper_checking_rate, paper_recheck_rate")
                    .order("numeric_value");
                if (!classErr && primaryClasses) {
                    loadedClasses = primaryClasses;
                } else {
                    const { data: fallbackClasses, error: fbClassErr } = await supabase
                        .from("classes")
                        .select("id, name, numeric_value")
                        .order("numeric_value");
                    if (fbClassErr) toast.error("Failed to load classes");
                    loadedClasses = (fallbackClasses || []).map(c => ({ ...c, paper_checking_rate: 0, paper_recheck_rate: 0 }));
                }
            } catch {
                const { data: fallbackClasses, error: fbClassErr } = await supabase
                    .from("classes")
                    .select("id, name, numeric_value")
                    .order("numeric_value");
                if (fbClassErr) toast.error("Failed to load classes");
                loadedClasses = (fallbackClasses || []).map(c => ({ ...c, paper_checking_rate: 0, paper_recheck_rate: 0 }));
            }

            const [subjectRes, teacherRes, sectionRes, routineRes, cachedSchool] = await Promise.all([
                fetchAllPages((from, to) =>
                    supabase
                        .from("subjects")
                        .select("id, name, class_id")
                        .order("id", { ascending: true })
                        .range(from, to)
                ),
                supabase.from("teachers").select("id, name, designation, phone, subject_specialty").order("name"),
                supabase.from("sections").select("id, name, class_id"),
                fetchAllPages((from, to) =>
                    supabase
                        .from("class_routines")
                        .select("class_id, section_id, subject_id, teacher_id")
                        .order("day_of_week")
                        .order("start_time")
                        .order("id", { ascending: true })
                        .range(from, to)
                ),
                getCachedSchoolInfo(),
            ]);

            if (subjectRes.error || teacherRes.error || sectionRes.error || routineRes.error) {
                toast.error("Failed to load paper checking metadata");
            }

            setClasses(loadedClasses);
            const initialMap: Record<string, string> = {};
            const initialRecheckMap: Record<string, string> = {};
            loadedClasses.forEach(c => {
                initialMap[c.id] = c.paper_checking_rate !== undefined && c.paper_checking_rate !== null ? String(c.paper_checking_rate) : "0";
                initialRecheckMap[c.id] = c.paper_recheck_rate !== undefined && c.paper_recheck_rate !== null ? String(c.paper_recheck_rate) : "0";
            });
            setEditingClassRates(initialMap);
            setEditingClassRecheckRates(initialRecheckMap);

            if (subjectRes.data) setSubjects(subjectRes.data);
            if (teacherRes.data) setTeachers(teacherRes.data);
            if (sectionRes.data) setSections(sectionRes.data);
            if (routineRes.data) setRoutines(routineRes.data);
            if (cachedSchool) {
                setSchoolInfo(cachedSchool);
                if (cachedSchool.include_oral_in_bill !== undefined && cachedSchool.include_oral_in_bill !== null) {
                    if (typeof window !== "undefined" && localStorage.getItem("include_oral_in_paper_bill") === null) {
                        setIncludeOralInBill(Boolean(cachedSchool.include_oral_in_bill));
                    }
                }
                if (cachedSchool.oral_subject_names && Array.isArray(cachedSchool.oral_subject_names) && cachedSchool.oral_subject_names.length > 0) {
                    if (typeof window !== "undefined" && !localStorage.getItem("oral_subject_names")) {
                        setOralSubjectNames(cachedSchool.oral_subject_names);
                    }
                }
            }
        };
        load();
    }, [supabase]);

    // Save Class Rates directly to DB
    const handleSaveClassRatesFromTab = async () => {
        setSavingClassRates(true);
        try {
            const updatePromises = classes.map(c => {
                const numVal = Math.max(0, parseFloat(editingClassRates[c.id]) || 0);
                const recheckVal = Math.max(0, parseFloat(editingClassRecheckRates[c.id]) || 0);
                return supabase.from("classes").update({ 
                    paper_checking_rate: numVal,
                    paper_recheck_rate: recheckVal,
                }).eq("id", c.id);
            });
            const updateResults = await Promise.all(updatePromises);
            const failedUpdate = updateResults.find((res) => res.error);
            if (failedUpdate?.error) throw failedUpdate.error;
            setClasses(prev => prev.map(c => ({
                ...c,
                paper_checking_rate: Math.max(0, parseFloat(editingClassRates[c.id]) || 0),
                paper_recheck_rate: Math.max(0, parseFloat(editingClassRecheckRates[c.id]) || 0),
            })));
            setClassRatesModalOpen(false);
            toast.success("Class-wise checking & rechecking rates saved successfully");
        } catch (err: unknown) {
            console.error("Failed to save class rates:", err);
            toast.error("Failed to save class rates");
        } finally {
            setSavingClassRates(false);
        }
    };

    const handleApplyPresetInTab = () => {
        const updatedMain = { ...editingClassRates };
        const updatedRecheck = { ...editingClassRecheckRates };
        classes.forEach(c => {
            const num = c.numeric_value ?? 0;
            if (num <= 2) {
                updatedMain[c.id] = "2";
                updatedRecheck[c.id] = "1";
            } else if (num <= 5) {
                updatedMain[c.id] = "3";
                updatedRecheck[c.id] = "1.5";
            } else {
                updatedMain[c.id] = "4";
                updatedRecheck[c.id] = "2";
            }
        });
        setEditingClassRates(updatedMain);
        setEditingClassRecheckRates(updatedRecheck);
        toast.info("Applied preset: Main Checking (BDT 2/3/4) & Recheck (BDT 1/1.5/2). Click Save to store.");
    };

    // Load distributions and schedules when exam changes
    const loadDistributions = useCallback(async (examId: string, silent = false) => {
        if (!examId) return;
        if (!silent) setLoading(true);
        const { data, error } = await fetchAllPages((from, to) =>
            supabase
                .from("exam_paper_distributions")
                .select("id, exam_id, class_id, section_id, subject_id, teacher_id, recheck_teacher_id, total_copies, date_given, date_returned, date_received_from_hall, date_recheck_given, date_recheck_returned, recheck_status, status, notes")
                .eq("exam_id", examId)
                .order("date_given")
                .order("id", { ascending: true })
                .range(from, to)
        );
        if (error) {
            // Fallback for previous schema if columns not yet added
            const { data: fallbackData, error: fbError } = await fetchAllPages((from, to) =>
                supabase
                    .from("exam_paper_distributions")
                    .select("id, exam_id, class_id, section_id, subject_id, teacher_id, total_copies, date_given, date_returned, date_received_from_hall, status, notes")
                    .eq("exam_id", examId)
                    .order("date_given")
                    .order("id", { ascending: true })
                    .range(from, to)
            );
            if (fbError) {
                toast.error("Failed to load distributions");
            } else {
                setDistributions((fallbackData || []).map(d => ({ ...d, recheck_teacher_id: null })));
            }
        } else {
            setDistributions(data || []);
        }
        if (!silent) setLoading(false);
        setLoadedExamId(examId);
    }, [supabase]);

    const loadSchedules = useCallback(async (examId: string) => {
        if (!examId) return;
        const { data, error } = await fetchAllPages((from, to) =>
            supabase
                .from("exam_schedules")
                .select("id, class_id, subject_id, exam_date, start_time, end_time")
                .eq("exam_id", examId)
                .order("id", { ascending: true })
                .range(from, to)
        );
        if (error) {
            toast.error("Failed to load exam schedules");
            return;
        }
        setSchedules(data || []);
    }, [supabase]);

    useEffect(() => {
        if (selectedExam) {
            Promise.resolve().then(() => {
                loadDistributions(selectedExam);
                loadSchedules(selectedExam);
            });
        } else {
            Promise.resolve().then(() => {
                setDistributions([]);
                setSchedules([]);
                setLoadedExamId("");
            });
        }
    }, [selectedExam, loadDistributions, loadSchedules]);

    const isExamDataLoading = Boolean(selectedExam) && (loading || loadedExamId !== selectedExam);

    // Derived unique exam dates from schedules
    const availableDates = useMemo(() => {
        const dates = schedules.map(s => s.exam_date);
        return Array.from(new Set(dates)).sort();
    }, [schedules]);

    // Auto-select today's date if it has scheduled exams
    useEffect(() => {
        const d = new Date();
        const todayStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
        const targetDate = availableDates.includes(todayStr) ? todayStr : "all";
        Promise.resolve().then(() => {
            setSelectedDate(prev => prev !== targetDate ? targetDate : prev);
        });
    }, [availableDates]);

    // Helper functions
    const getRoutineTeacherId = useCallback((classId: string, sectionId: string | null, subjectId: string) => {
        if (!sectionId) return "";
        const match = routines.find(r => 
            r.class_id === classId && 
            r.section_id === sectionId && 
            r.subject_id === subjectId
        );
        return match?.teacher_id || "";
    }, [routines]);

    const getClassName = useCallback((id: string) => classes.find(c => c.id === id)?.name || "—", [classes]);
    const getSectionName = useCallback((id: string | null) => {
        if (!id) return "";
        return sections.find(s => s.id === id)?.name || "";
    }, [sections]);
    const getClassNameWithSection = useCallback((dist: Distribution) => {
        const cls = getClassName(dist.class_id);
        const sec = getSectionName(dist.section_id);
        return sec ? `${cls} - ${sec}` : cls;
    }, [getClassName, getSectionName]);
    const getSubjectName = useCallback((id: string) => subjects.find(s => s.id === id)?.name || "—", [subjects]);
    const getTeacherName = useCallback((id: string) => teachers.find(t => t.id === id)?.name || "—", [teachers]);
    const getTeacherDesignation = useCallback((id: string) => teachers.find(t => t.id === id)?.designation || "—", [teachers]);

    const formatDate = useCallback((d: string) => {
        if (!d) return "—";
        const date = new Date(d + "T00:00:00");
        return date.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
    }, []);

    // Build the pre-populated (virtual + saved) list of distributions
    const displayRows = useMemo(() => {
        // 1. Filter saved distributions matching the date filter
        const matchedDists = distributions.filter(d => 
            selectedDate === "all" || schedules.some(s => 
                s.class_id === d.class_id && 
                s.subject_id === d.subject_id && 
                s.exam_date === selectedDate
            )
        );

        // Group distributions by class and subject
        const processedDists: Distribution[] = [];
        const distsByClassSubj: { [key: string]: Distribution[] } = {};
        
        matchedDists.forEach(d => {
            const key = `${d.class_id}||${d.subject_id}`;
            if (!distsByClassSubj[key]) distsByClassSubj[key] = [];
            distsByClassSubj[key].push(d);
        });

        Object.keys(distsByClassSubj).forEach(key => {
            const [classId] = key.split("||");
            const classSections = sections.filter(s => s.class_id === classId);
            const list = distsByClassSubj[key];
            
            if (classSections.length === 0) {
                // No sections, add first non-section distribution
                const d = list.find(x => !x.section_id);
                if (d) processedDists.push(d);
            } else {
                const unmatched = [...list];
                const matchedSecs = new Set<string>();

                // First pass: exact matches
                classSections.forEach(sec => {
                    const idx = unmatched.findIndex(x => x.section_id === sec.id);
                    if (idx !== -1) {
                        processedDists.push(unmatched[idx]);
                        matchedSecs.add(sec.id);
                        unmatched.splice(idx, 1);
                    }
                });

                // Second pass: assign null section_id distributions to remaining sections
                classSections.forEach(sec => {
                    if (!matchedSecs.has(sec.id)) {
                        const idx = unmatched.findIndex(x => !x.section_id);
                        if (idx !== -1) {
                            processedDists.push({
                                ...unmatched[idx],
                                section_id: sec.id
                            });
                            matchedSecs.add(sec.id);
                            unmatched.splice(idx, 1);
                        }
                    }
                });
            }
        });

        // 2. Add virtual rows for active schedules lacking a distribution
        const activeSchedules = selectedDate === "all"
            ? schedules
            : schedules.filter(s => s.exam_date === selectedDate);

        const uniqueActive: { [key: string]: ScheduleInfo } = {};
        activeSchedules.forEach(s => {
            const key = `${s.class_id}||${s.subject_id}`;
            if (!uniqueActive[key]) {
                uniqueActive[key] = s;
            }
        });

        const rows = [...processedDists];

        Object.values(uniqueActive).forEach(schedule => {
            const classSections = sections.filter(sec => sec.class_id === schedule.class_id);
            if (classSections.length === 0) {
                const hasDist = rows.some(r => r.class_id === schedule.class_id && !r.section_id && r.subject_id === schedule.subject_id);
                if (!hasDist) {
                    rows.push({
                        id: `virtual||${schedule.id}||${schedule.class_id}||none||${schedule.subject_id}`,
                        exam_id: selectedExam,
                        class_id: schedule.class_id,
                        section_id: null,
                        subject_id: schedule.subject_id,
                        teacher_id: "",
                        recheck_teacher_id: null,
                        total_copies: 0,
                        date_given: "",
                        date_returned: null,
                        date_received_from_hall: null,
                        date_recheck_given: null,
                        date_recheck_returned: null,
                        recheck_status: null,
                        status: "pending_distribution",
                        notes: "",
                    });
                }
            } else {
                classSections.forEach(sec => {
                    const hasDist = rows.some(r => 
                        r.class_id === schedule.class_id && 
                        r.section_id === sec.id && 
                        r.subject_id === schedule.subject_id
                    );
                    if (!hasDist) {
                        rows.push({
                            id: `virtual||${schedule.id}||${schedule.class_id}||${sec.id}||${schedule.subject_id}`,
                            exam_id: selectedExam,
                            class_id: schedule.class_id,
                            section_id: sec.id,
                            subject_id: schedule.subject_id,
                            teacher_id: "",
                            recheck_teacher_id: null,
                            total_copies: 0,
                            date_given: "",
                            date_returned: null,
                            date_received_from_hall: null,
                            date_recheck_given: null,
                            date_recheck_returned: null,
                            recheck_status: null,
                            status: "pending_distribution",
                            notes: "",
                        });
                    }
                });
            }
        });

        return rows;
    }, [schedules, distributions, sections, selectedDate, selectedExam]);

    // Sort display rows by Class (numeric_value) first, then by Shift (start_time)
    const sortedDisplayRows = useMemo(() => {
        return [...displayRows].sort((a, b) => {
            const classA = classes.find(c => c.id === a.class_id);
            const classB = classes.find(c => c.id === b.class_id);
            const valA = classA?.numeric_value ?? 999;
            const valB = classB?.numeric_value ?? 999;

            if (valA !== valB) {
                return valA - valB;
            }

            const schedA = schedules.find(s => s.class_id === a.class_id && s.subject_id === a.subject_id);
            const schedB = schedules.find(s => s.class_id === b.class_id && s.subject_id === b.subject_id);
            const timeA = schedA?.start_time || "";
            const timeB = schedB?.start_time || "";

            return timeA.localeCompare(timeB);
        });
    }, [displayRows, classes, schedules]);

    // Filtered display rows by status and search query
    const filteredDisplayRows = useMemo(() => {
        return sortedDisplayRows.filter(d => {
            // Status filter
            if (selectedStatus === "pending" && d.status !== "pending") return false;
            if (selectedStatus === "returned" && d.status !== "returned") return false;
            if (selectedStatus === "unassigned" && d.status !== "pending_distribution") return false;

            // Search query filter (debounced)
            if (debouncedSearch.trim()) {
                const query = debouncedSearch.toLowerCase().trim();
                const clsName = getClassNameWithSection(d).toLowerCase();
                const subjName = getSubjectName(d.subject_id).toLowerCase();
                const teacherId = d.status === "pending_distribution"
                    ? getRoutineTeacherId(d.class_id, d.section_id, d.subject_id)
                    : d.teacher_id;
                const tName = teacherId ? getTeacherName(teacherId).toLowerCase() : "";
                const recheckName = d.recheck_teacher_id ? getTeacherName(d.recheck_teacher_id).toLowerCase() : "";
                
                const matches = clsName.includes(query) || subjName.includes(query) || tName.includes(query) || recheckName.includes(query);
                if (!matches) return false;
            }

            return true;
        });
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [sortedDisplayRows, selectedStatus, debouncedSearch, getClassNameWithSection, getRoutineTeacherId, getTeacherName, getSubjectName, classes, sections, subjects, teachers]);

    // Filtered sections by selected class in form
    const filteredSections = useMemo(() => {
        if (!form.class_id) return [];
        return sections.filter(s => s.class_id === form.class_id);
    }, [sections, form.class_id]);

    // Filtered subjects by selected class in form
    const filteredSubjects = useMemo(() => {
        if (!form.class_id) return [];
        return subjects.filter(s => s.class_id === form.class_id);
    }, [subjects, form.class_id]);



    // Open dialog for add
    const handleAdd = () => {
        setEditingId(null);
        setForm(emptyForm);
        setIsFieldDisabled(false);
        setDialogOpen(true);
    };

    // Open dialog for edit
    const handleEdit = (dist: Distribution) => {
        setEditingId(dist.id);
        setForm({
            class_id: dist.class_id,
            section_id: dist.section_id || "",
            subject_id: dist.subject_id,
            teacher_id: dist.teacher_id,
            recheck_teacher_id: dist.recheck_teacher_id || "",
            total_copies: String(dist.total_copies),
            date_given: dist.date_given === "1970-01-01" ? "" : dist.date_given,
            date_returned: dist.date_returned || "",
            date_received_from_hall: dist.date_received_from_hall || "",
            notes: dist.notes || "",
        });
        setIsFieldDisabled(true);
        setDialogOpen(true);
    };

    // Open dialog for assigning a virtual row
    const handleAssign = (d: Distribution) => {
        const routineTeacherId = getRoutineTeacherId(d.class_id, d.section_id, d.subject_id);
        setEditingId(null);
        setForm({
            class_id: d.class_id,
            section_id: d.section_id || "",
            subject_id: d.subject_id,
            teacher_id: routineTeacherId,
            recheck_teacher_id: "",
            total_copies: "",
            date_given: "",
            date_returned: "",
            date_received_from_hall: new Date().toISOString().split("T")[0],
            notes: "",
        });
        setIsFieldDisabled(true);
        setDialogOpen(true);
    };

    const handleBulkDistribute = async () => {
        if (!selectedExam) return;
        const unassigned = displayRows.filter((d) => d.status === "pending_distribution");
        if (unassigned.length === 0) {
            toast.info("All scheduled papers are already distributed.");
            return;
        }
        if (teachers.length === 0) {
            toast.error("No teachers found to assign papers to.");
            return;
        }

        setSaving(true);
        try {
            const { data: studentRows, error: stdErr } = await fetchAllPages<{ id: string; class_id: string; section_id: string | null }>((from, to) =>
                supabase
                    .from("students")
                    .select("id, class_id, section_id")
                    .order("id", { ascending: true })
                    .range(from, to)
            );
            if (stdErr) throw stdErr;

            const countByClassSection = new Map<string, number>();
            const countByClass = new Map<string, number>();
            (studentRows || []).forEach((s) => {
                countByClass.set(s.class_id, (countByClass.get(s.class_id) ?? 0) + 1);
                if (s.section_id) {
                    const key = `${s.class_id}:${s.section_id}`;
                    countByClassSection.set(key, (countByClassSection.get(key) ?? 0) + 1);
                }
            });

            const loadByTeacher = new Map<string, number>();
            teachers.forEach((t) => loadByTeacher.set(t.id, 0));
            distributions.forEach((d) => {
                loadByTeacher.set(d.teacher_id, (loadByTeacher.get(d.teacher_id) ?? 0) + Number(d.total_copies || 0));
            });

            const todayStr = new Date().toISOString().split("T")[0];
            const inserts = unassigned.map((u) => {
                const routineTeacherId = getRoutineTeacherId(u.class_id, u.section_id, u.subject_id);
                let chosenTeacherId = routineTeacherId;
                if (!chosenTeacherId) {
                    const subjNameLower = getSubjectName(u.subject_id).toLowerCase();
                    const candidates = [...teachers].sort((a, b) => {
                        const aMatch = (a.subject_specialty || "").toLowerCase().includes(subjNameLower) ? 0 : 1;
                        const bMatch = (b.subject_specialty || "").toLowerCase().includes(subjNameLower) ? 0 : 1;
                        if (aMatch !== bMatch) return aMatch - bMatch;
                        return (loadByTeacher.get(a.id) ?? 0) - (loadByTeacher.get(b.id) ?? 0);
                    });
                    chosenTeacherId = candidates[0]?.id || teachers[0].id;
                }
                const copies = u.section_id
                    ? (countByClassSection.get(`${u.class_id}:${u.section_id}`) ?? 0)
                    : (countByClass.get(u.class_id) ?? 0);
                loadByTeacher.set(chosenTeacherId, (loadByTeacher.get(chosenTeacherId) ?? 0) + copies);
                return {
                    exam_id: selectedExam,
                    class_id: u.class_id,
                    section_id: u.section_id || null,
                    subject_id: u.subject_id,
                    teacher_id: chosenTeacherId,
                    total_copies: Math.max(1, copies),
                    date_given: todayStr,
                    date_received_from_hall: todayStr,
                    status: "pending",
                };
            });

            const { error: insErr } = await supabase.from("exam_paper_distributions").insert(inserts);
            if (insErr) throw insErr;
            toast.success(`Bulk distributed ${inserts.length} pending subject paper(s).`);
            await loadDistributions(selectedExam, true);
        } catch {
            toast.error("Failed to bulk distribute papers");
        } finally {
            setSaving(false);
        }
    };

    // Save (add or update)
    const handleSave = async () => {
        const classHasSections = filteredSections.length > 0;
        if (!form.class_id || (classHasSections && !form.section_id) || !form.subject_id || !form.teacher_id || !form.total_copies) {
            toast.error("Please fill all required fields");
            return;
        }
        setSaving(true);
        const existingRecord = editingId
            ? distributions.find(d => d.id === editingId)
            : distributions.find(d =>
                d.class_id === form.class_id &&
                d.section_id === (form.section_id || null) &&
                d.subject_id === form.subject_id
            );
        const recheckTeacherId = form.recheck_teacher_id || null;
        const recheckTeacherChanged = Boolean(
            recheckTeacherId &&
            existingRecord?.recheck_teacher_id &&
            existingRecord.recheck_teacher_id !== recheckTeacherId
        );
        const recheckFields = !recheckTeacherId
            ? {
                recheck_teacher_id: null,
                date_recheck_given: null,
                date_recheck_returned: null,
                recheck_status: null,
            }
            : recheckTeacherChanged
            ? {
                recheck_teacher_id: recheckTeacherId,
                date_recheck_given: null,
                date_recheck_returned: null,
                recheck_status: "pending",
            }
            : {
                recheck_teacher_id: recheckTeacherId,
                recheck_status: existingRecord?.recheck_status || "pending",
            };

        const record = {
            exam_id: selectedExam,
            class_id: form.class_id,
            section_id: form.section_id || null,
            subject_id: form.subject_id,
            teacher_id: form.teacher_id,
            ...recheckFields,
            total_copies: parseInt(form.total_copies),
            date_given: form.date_given || "1970-01-01",
            date_returned: form.date_returned || null,
            date_received_from_hall: form.date_received_from_hall || null,
            status: form.date_returned ? "returned" : "pending",
            notes: form.notes || null,
        };

        if (editingId) {
            const { error } = await supabase
                .from("exam_paper_distributions")
                .update(record)
                .eq("id", editingId);
            if (error) toast.error("Failed to update");
            else toast.success("Distribution updated");
        } else {
            // Check if there is already a record for this class_id, section_id, subject_id, and exam_id
            const targetSectionId = form.section_id || null;
            const duplicate = distributions.find(d => 
                d.class_id === form.class_id && 
                d.section_id === targetSectionId && 
                d.subject_id === form.subject_id
            );
            if (duplicate) {
                // If it already exists, update the existing one!
                const { error } = await supabase
                    .from("exam_paper_distributions")
                    .update(record)
                    .eq("id", duplicate.id);
                if (error) toast.error("Failed to update existing distribution");
                else toast.success("Existing distribution updated");
            } else {
                const { error } = await supabase
                    .from("exam_paper_distributions")
                    .insert(record);
                if (error) toast.error("Failed to add distribution");
                else toast.success("Distribution added");
            }
        }
        setSaving(false);
        setDialogOpen(false);
        loadDistributions(selectedExam, true);
    };

    // Delete
    const handleDelete = async () => {
        if (!idToDelete) return;
        setSaving(true);
        const { error } = await supabase
            .from("exam_paper_distributions")
            .delete()
            .eq("id", idToDelete);
        if (error) toast.error("Failed to delete");
        else {
            toast.success("Distribution deleted");
            loadDistributions(selectedExam, true);
        }
        setSaving(false);
        setDeleteConfirmOpen(false);
        setIdToDelete(null);
    };

    // Mark as returned
    const handleMarkReturned = async (id: string) => {
        const today = new Date().toISOString().split("T")[0];
        const { error } = await supabase
            .from("exam_paper_distributions")
            .update({ date_returned: today, status: "returned" })
            .eq("id", id);
        if (error) toast.error("Failed to update");
        else {
            toast.success("Marked as returned");
            loadDistributions(selectedExam, true);
        }
    };

    // Mark as received from exam hall
    const handleMarkReceivedFromHall = async (id: string) => {
        const todayStr = new Date().toISOString().split("T")[0];
        const { error } = await supabase
            .from("exam_paper_distributions")
            .update({ date_received_from_hall: todayStr })
            .eq("id", id);
        if (error) {
            toast.error("Failed to update receipt date");
        } else {
            toast.success("Papers marked as received from hall");
            loadDistributions(selectedExam, true);
        }
    };

    // Mark as given to teacher
    const handleMarkGiven = async (id: string) => {
        const todayStr = new Date().toISOString().split("T")[0];
        const { error } = await supabase
            .from("exam_paper_distributions")
            .update({ date_given: todayStr })
            .eq("id", id);
        if (error) {
            toast.error("Failed to update date");
        } else {
            toast.success("Papers marked as given");
            loadDistributions(selectedExam, true);
        }
    };





    // Summary stats (calculates totals of saved distributions & unassigned items)
    const stats = useMemo(() => {
        const actualDists = displayRows.filter(d => d.status !== "pending_distribution");
        const virtualDists = displayRows.filter(d => d.status === "pending_distribution");

        const total = actualDists.length;
        const pending = actualDists.filter(d => d.status === "pending").length;
        const returned = actualDists.filter(d => d.status === "returned").length;
        const unassigned = virtualDists.length;

        const totalCopies = actualDists.reduce((sum, d) => sum + d.total_copies, 0);
        const pendingCopies = actualDists.filter(d => d.status === "pending").reduce((sum, d) => sum + d.total_copies, 0);
        const returnedCopies = actualDists.filter(d => d.status === "returned").reduce((sum, d) => sum + d.total_copies, 0);

        return { total, pending, returned, unassigned, totalCopies, pendingCopies, returnedCopies };
    }, [displayRows]);

    // Recheck badge summary for sub-tab header
    const recheckTabStats = useMemo(
        () => computeRecheckStats(distributions),
        [distributions]
    );

    // Remuneration Calculation per Teacher (Class-Based Rates with Rechecking)
    const teacherRemunerationList = useMemo(() => {
        if (!selectedExam) return [];

        const activeDists = distributions.filter(d => d.status !== "pending_distribution");

        // Group by teacher (both Main Examiner & Recheck Teacher)
        const map = new Map<string, {
            teacherId: string;
            teacherName: string;
            items: {
                distId: string;
                className: string;
                subjectName: string;
                dutyType: "main" | "recheck";
                copies: number;
                mainRate: number;
                mainAmount: number;
                recheckRate: number;
                recheckAmount: number;
                totalAmount: number;
                status: string;
                dateGiven: string;
                dateReturned: string | null;
            }[];
            mainCopies: number;
            mainAmount: number;
            recheckCopies: number;
            recheckAmount: number;
            totalCopies: number;
            totalAmount: number;
        }>();

        activeDists.forEach(d => {
            const cls = classes.find(c => c.id === d.class_id);
            const sec = sections.find(s => s.id === d.section_id);
            const sub = subjects.find(s => s.id === d.subject_id);

            // If oral subjects are disabled in bill settings, exclude them from remuneration
            if (!includeOralInBill) {
                const subName = (sub?.name || "").trim().toLowerCase();
                const isOral = oralSubjectNames.length > 0
                    ? oralSubjectNames.some(name => name.trim().toLowerCase() === subName)
                    : /\b(oral|viva|viva-voce)\b/i.test(subName);
                if (isOral) return;
            }

            const className = cls?.name ? `${cls.name}${sec?.name ? ` (${sec.name})` : ""}` : "—";
            const subjectName = sub?.name || "—";
            const copies = Number(d.total_copies) || 0;
            const mainRate = Number(cls?.paper_checking_rate) || 0;
            const mainAmount = copies * mainRate;
            const recheckRate = Number(cls?.paper_recheck_rate) || 0;
            const recheckAmount = copies * recheckRate;

            // 1. Main Examiner Duty
            if (d.teacher_id && (remunerationStatusFilter !== "returned" || d.status === "returned")) {
                const teacher = teachers.find(t => t.id === d.teacher_id);
                const teacherName = teacher?.name || "Unknown Teacher";

                if (!map.has(d.teacher_id)) {
                    map.set(d.teacher_id, {
                        teacherId: d.teacher_id,
                        teacherName,
                        items: [],
                        mainCopies: 0,
                        mainAmount: 0,
                        recheckCopies: 0,
                        recheckAmount: 0,
                        totalCopies: 0,
                        totalAmount: 0,
                    });
                }

                const entry = map.get(d.teacher_id)!;
                entry.items.push({
                    distId: `${d.id}-main`,
                    className,
                    subjectName,
                    dutyType: "main",
                    copies,
                    mainRate,
                    mainAmount,
                    recheckRate: 0,
                    recheckAmount: 0,
                    totalAmount: mainAmount,
                    status: d.status,
                    dateGiven: d.date_given,
                    dateReturned: d.date_returned,
                });
                entry.mainCopies += copies;
                entry.mainAmount += mainAmount;
                entry.totalCopies += copies;
                entry.totalAmount += mainAmount;
            }

            // 2. Recheck Examiner Duty (if assigned)
            const recheckState = resolveRecheckState(d);
            if (d.recheck_teacher_id && (remunerationStatusFilter !== "returned" || recheckState === "returned")) {
                const recheckTeacher = teachers.find(t => t.id === d.recheck_teacher_id);
                const recheckTeacherName = recheckTeacher?.name || "Unknown Teacher";

                if (!map.has(d.recheck_teacher_id)) {
                    map.set(d.recheck_teacher_id, {
                        teacherId: d.recheck_teacher_id,
                        teacherName: recheckTeacherName,
                        items: [],
                        mainCopies: 0,
                        mainAmount: 0,
                        recheckCopies: 0,
                        recheckAmount: 0,
                        totalCopies: 0,
                        totalAmount: 0,
                    });
                }

                const entry = map.get(d.recheck_teacher_id)!;
                entry.items.push({
                    distId: `${d.id}-recheck`,
                    className,
                    subjectName,
                    dutyType: "recheck",
                    copies,
                    mainRate: 0,
                    mainAmount: 0,
                    recheckRate,
                    recheckAmount,
                    totalAmount: recheckAmount,
                    status: recheckState,
                    dateGiven: normalizePaperDate(d.date_recheck_given) || d.date_given,
                    dateReturned: normalizePaperDate(d.date_recheck_returned),
                });
                entry.recheckCopies += copies;
                entry.recheckAmount += recheckAmount;
                entry.totalCopies += copies;
                entry.totalAmount += recheckAmount;
            }
        });

        let result = Array.from(map.values())
            .filter(r => r.items.length > 0)
            .sort((a, b) => a.teacherName.localeCompare(b.teacherName));
        if (debouncedSearch.trim()) {
            const q = debouncedSearch.toLowerCase();
            result = result.filter(r => 
                r.teacherName.toLowerCase().includes(q) || 
                r.items.some(i => i.subjectName.toLowerCase().includes(q) || i.className.toLowerCase().includes(q))
            );
        }
        return result;
    }, [distributions, remunerationStatusFilter, teachers, classes, sections, subjects, debouncedSearch, selectedExam, includeOralInBill, oralSubjectNames]);

    const remunerationStats = useMemo(() => {
        const totalTeachers = teacherRemunerationList.length;
        const totalMainCopies = teacherRemunerationList.reduce((acc, t) => acc + t.mainCopies, 0);
        const totalMainAmount = teacherRemunerationList.reduce((acc, t) => acc + t.mainAmount, 0);
        const totalRecheckCopies = teacherRemunerationList.reduce((acc, t) => acc + t.recheckCopies, 0);
        const totalRecheckAmount = teacherRemunerationList.reduce((acc, t) => acc + t.recheckAmount, 0);
        const totalCopies = totalMainCopies + totalRecheckCopies;
        const totalAmount = totalMainAmount + totalRecheckAmount;
        return { totalTeachers, totalMainCopies, totalMainAmount, totalRecheckCopies, totalRecheckAmount, totalCopies, totalAmount };
    }, [teacherRemunerationList]);

    // Print Remuneration Bill for All Teachers (Clean English, No Emojis, Dual Main & Recheck Columns)
    const handlePrintRemunerationBill = () => {
        if (!selectedExam) {
            toast.error("Please select an exam first");
            return;
        }

        if (teacherRemunerationList.length === 0) {
            toast.warning("No evaluated paper distributions found for remuneration bill.");
            return;
        }

        const examName = exams.find(e => e.id === selectedExam)?.name || "Examination";

        const sortedClasses = [...classes].sort((a, b) => (a.numeric_value ?? 999) - (b.numeric_value ?? 999));
        const rateGroups: { names: string[]; mainRate: number; recheckRate: number }[] = [];

        for (const c of sortedClasses) {
            const m = Number(c.paper_checking_rate) || 0;
            const r = Number(c.paper_recheck_rate) || 0;
            if (m === 0 && r === 0) continue;
            const last = rateGroups[rateGroups.length - 1];
            if (last && last.mainRate === m && last.recheckRate === r) {
                last.names.push(c.name);
            } else {
                rateGroups.push({ names: [c.name], mainRate: m, recheckRate: r });
            }
        }

        const ratesSummaryText = rateGroups.length > 0
            ? rateGroups.map(g => {
                const range = g.names.length === 1 
                    ? g.names[0] 
                    : `${g.names[0]}–${g.names[g.names.length - 1]}`;
                return `${range}: Main Rate = BDT ${g.mainRate}${g.recheckRate > 0 ? `, Recheck Rate = BDT ${g.recheckRate}` : ""}`;
            }).join("  •  ")
            : "Main Rate: BDT 4.5 / script  •  Recheck Rate: BDT 2.25 / script";

        let tableRowsHtml = "";
        let slCount = 0;
        teacherRemunerationList.forEach((teacherData) => {
            slCount++;
            const rowCount = teacherData.items.length;
            teacherData.items.forEach((item, itemIdx) => {
                const isFirst = itemIdx === 0;
                const isRecheck = item.dutyType === "recheck";
                tableRowsHtml += `
                    <tr>
                        ${isFirst ? `<td rowspan="${rowCount}" style="text-align:center;font-family:var(--p-font-sans, 'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif); font-variant-numeric: tabular-nums;vertical-align:middle;font-weight:700">${slCount.toString().padStart(2, "0")}</td>` : ""}
                        ${isFirst ? `<td rowspan="${rowCount}" style="font-weight:700;vertical-align:middle;color:var(--p-ink);">${escapeHtml(teacherData.teacherName)}</td>` : ""}
                        <td>${escapeHtml(item.className)}</td>
                        <td>${escapeHtml(item.subjectName)}${isRecheck ? ` <span style="font-size:8pt;font-weight:700;color:var(--p-accent);border:0.5pt solid var(--p-accent);padding:1px 4px;border-radius:2px;margin-left:4px;">Recheck</span>` : ""}</td>
                        <td style="text-align:center;font-weight:700;font-family:var(--p-font-sans, 'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif); font-variant-numeric: tabular-nums;">${item.copies}</td>
                        <td style="text-align:right;font-weight:${!isRecheck ? 'bold' : 'normal'};font-family:var(--p-font-sans, 'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif); font-variant-numeric: tabular-nums;">${!isRecheck ? `${formatBillCurrency(item.mainAmount)}` : `—`}</td>
                        <td style="text-align:right;font-weight:${isRecheck ? 'bold' : 'normal'};font-family:var(--p-font-sans, 'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif); font-variant-numeric: tabular-nums;">${isRecheck ? `${formatBillCurrency(item.recheckAmount)}` : `—`}</td>
                        <td style="text-align:right;font-weight:bold;font-family:var(--p-font-sans, 'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif); font-variant-numeric: tabular-nums;color:var(--p-ink);">${formatBillCurrency(item.totalAmount)}</td>
                        ${isFirst ? `<td rowspan="${rowCount}" style="vertical-align:middle;text-align:center;border-bottom:0.85pt dashed var(--p-table-border, var(--p-hair));"></td>` : ""}
                    </tr>
                `;
            });
            if (rowCount > 1) {
                tableRowsHtml += `
                    <tr style="background:var(--p-fill);font-weight:bold">
                        <td colspan="4" style="text-align:right;font-size:8.5pt;color:var(--p-ink-2);">Subtotal (${escapeHtml(teacherData.teacherName)}):</td>
                        <td style="text-align:center;font-family:var(--p-font-sans, 'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif); font-variant-numeric: tabular-nums;">${teacherData.totalCopies}</td>
                        <td style="text-align:right;font-family:var(--p-font-sans, 'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif); font-variant-numeric: tabular-nums;">${formatBillCurrency(teacherData.mainAmount)}</td>
                        <td style="text-align:right;font-family:var(--p-font-sans, 'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif); font-variant-numeric: tabular-nums;">${formatBillCurrency(teacherData.recheckAmount)}</td>
                        <td style="text-align:right;font-family:var(--p-font-sans, 'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif); font-variant-numeric: tabular-nums;font-weight:700">${formatBillCurrency(teacherData.totalAmount)}</td>
                        <td></td>
                    </tr>
                `;
            }
        });

        const headerHtml = renderCompactHeader(schoolInfo, { centered: true });
        const titleHtml = renderDocTitle("EXAMINATION SCRIPT EVALUATION REMUNERATION BILL");
        const sigHtml = renderSignatureBlocks([
            { title: "Prepared By" },
            { title: "Exam Controller" },
            { title: "Principal" }
        ]);
        const footerHtml = renderDocFooter({
            docNo: `EVAL-BILL-${selectedExam.substring(0, 8).toUpperCase()}`,
            timestamp: new Date().toLocaleString(),
            website: schoolInfo?.website || undefined,
        });

        const bodyHtml = `
            ${headerHtml}
            ${titleHtml}

            <div class="pd-meta-row">
                <div><strong>EXAMINATION:</strong> ${escapeHtml(examName)}</div>
                <div><strong>EXAMINERS:</strong> ${teacherRemunerationList.length} Teachers</div>
                <div><strong>TOTAL SCRIPTS:</strong> ${remunerationStats.totalCopies}</div>
                <div><strong>TOTAL PAYABLE:</strong> BDT ${formatBillCurrency(remunerationStats.totalAmount)}</div>
            </div>

            <div style="font-size: 9pt; color: var(--p-ink-2); margin-bottom: 10px;">
                <strong>Payable in Words:</strong> ${escapeHtml(amountInWords(remunerationStats.totalAmount))}
            </div>

            <table class="pd-table" style="margin-bottom: 16px; width: 100%; table-layout: fixed;">
                <thead>
                    <tr>
                        <th style="width: 5%; text-align: center;">Sl.</th>
                        <th style="width: 19%;">Examiner Teacher</th>
                        <th style="width: 11%;">Class</th>
                        <th style="width: 16%;">Subject</th>
                        <th style="width: 7%; text-align: center;">Scripts</th>
                        <th style="width: 10%; text-align: right;">Main Amt</th>
                        <th style="width: 10%; text-align: right;">Recheck Amt</th>
                        <th style="width: 11%; text-align: right;">Total (BDT)</th>
                        <th style="width: 11%; text-align: center;">Signature</th>
                    </tr>
                </thead>
                <tbody>
                    ${tableRowsHtml}
                    <tr class="pd-total-row">
                        <td colspan="4" style="text-align: right; padding-right: 12px; font-weight: 700;">GRAND TOTAL SUMMARY</td>
                        <td style="text-align: center; font-family: var(--p-font-sans, 'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif); font-variant-numeric: tabular-nums; font-weight: 700;">${remunerationStats.totalCopies}</td>
                        <td style="text-align: right; font-family: var(--p-font-sans, 'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif); font-variant-numeric: tabular-nums; font-weight: 700;">${formatBillCurrency(remunerationStats.totalMainAmount)}</td>
                        <td style="text-align: right; font-family: var(--p-font-sans, 'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif); font-variant-numeric: tabular-nums; font-weight: 700;">${formatBillCurrency(remunerationStats.totalRecheckAmount)}</td>
                        <td style="text-align: right; font-family: var(--p-font-sans, 'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif); font-variant-numeric: tabular-nums; font-weight: 700;">${formatBillCurrency(remunerationStats.totalAmount)}</td>
                        <td></td>
                    </tr>
                </tbody>
                <tfoot>
                    <tr>
                        <td colspan="9" style="text-align: left; font-size: 8pt; font-weight: 500; color: var(--p-ink-2); padding: 5px 8px; background: var(--p-fill); border-top: 0.75pt solid var(--p-table-border, var(--p-hair)); border-bottom: none; border-left: none; border-right: none;">
                            <strong>Evaluation Rates:</strong> ${escapeHtml(ratesSummaryText)}
                        </td>
                    </tr>
                </tfoot>
            </table>

            <div style="margin-top: 28px; page-break-inside: avoid;">
                ${sigHtml}
            </div>
            <div style="margin-top: 14px;">
                ${footerHtml}
            </div>
        `;

        const fullHtml = wrapInPrintHtml({
            title: `Remuneration Bill - ${examName}`,
            orientation: "portrait",
            theme: "minimal",
            minimalVariant: "flow",
            school: schoolInfo,
            body: bodyHtml,
            extraCss: `
                @media print {
                    thead { display: table-header-group; }
                    tfoot { display: table-footer-group; }
                    tr { page-break-inside: avoid; }
                }
            `
        });
        printHtml(fullHtml);
    };

    // Print Individual Teacher Remuneration Slip / Voucher (Clean English, No Emojis)
    const handlePrintTeacherVoucher = (teacherData: {
        teacherName: string;
        items: {
            className: string;
            subjectName: string;
            dutyType: "main" | "recheck";
            copies: number;
            mainRate: number;
            mainAmount: number;
            recheckRate: number;
            recheckAmount: number;
            totalAmount: number;
        }[];
        mainCopies: number;
        mainAmount: number;
        recheckCopies: number;
        recheckAmount: number;
        totalCopies: number;
        totalAmount: number;
    }) => {
        const examName = exams.find(e => e.id === selectedExam)?.name || "Examination";

        let itemRows = "";
        teacherData.items.forEach((item, idx) => {
            const isRecheck = item.dutyType === "recheck";
            itemRows += `
                <tr>
                    <td style="text-align:center;font-family:var(--p-font-sans, 'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif); font-variant-numeric: tabular-nums;font-weight:700;">${idx + 1}</td>
                    <td style="font-weight:600;">${escapeHtml(item.className)}</td>
                    <td>${escapeHtml(item.subjectName)}</td>
                    <td style="text-align:center;font-size:8.5pt;font-weight:700;">${isRecheck ? '<span style="color:var(--p-accent);">Recheck</span>' : 'Main Checking'}</td>
                    <td style="text-align:center;font-family:var(--p-font-sans, 'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif); font-variant-numeric: tabular-nums;font-weight:700;">${item.copies}</td>
                    <td style="text-align:right;font-family:var(--p-font-sans, 'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif); font-variant-numeric: tabular-nums;">${formatBillCurrency(isRecheck ? item.recheckRate : item.mainRate)}</td>
                    <td style="text-align:right;font-family:var(--p-font-sans, 'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif); font-variant-numeric: tabular-nums;font-weight:bold;">${formatBillCurrency(item.totalAmount)}</td>
                </tr>
            `;
        });

        const headerHtml = renderCompactHeader(schoolInfo, { centered: true });
        const titleHtml = renderDocTitle("EXAMINER REMUNERATION VOUCHER");
        const sigHtml = renderSignatureBlocks([
            { title: "Examiner Signature" },
            { title: "Exam Controller" },
            { title: "Principal" }
        ]);
        const footerHtml = renderDocFooter({
            docNo: `VOUCHER-${teacherData.teacherName.toUpperCase().replace(/\s+/g, '-')}`,
            timestamp: new Date().toLocaleString(),
            website: schoolInfo?.website || undefined,
        });

        const bodyHtml = `
                ${headerHtml}
                ${titleHtml}

                <div class="pd-meta-row">
                    <div><strong>EXAMINER:</strong> ${escapeHtml(teacherData.teacherName)}</div>
                    <div><strong>EXAMINATION:</strong> ${escapeHtml(examName)}</div>
                    <div><strong>TOTAL SCRIPTS:</strong> ${teacherData.totalCopies}</div>
                    <div><strong>NET PAYABLE:</strong> BDT ${formatBillCurrency(teacherData.totalAmount)}</div>
                </div>

                <table class="pd-table" style="margin-bottom: 10px; width: 100%; table-layout: fixed;">
                    <thead>
                        <tr>
                            <th style="width: 6%; text-align: center;">Sl.</th>
                            <th style="width: 17%;">Class</th>
                            <th style="width: 27%;">Subject</th>
                            <th style="width: 16%; text-align: center;">Duty Type</th>
                            <th style="width: 9%; text-align: center;">Copies</th>
                            <th style="width: 11%; text-align: right;">Rate (BDT)</th>
                            <th style="width: 14%; text-align: right;">Amount (BDT)</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${itemRows}
                    </tbody>
                    <tfoot>
                        <tr class="pd-total-row">
                            <td colspan="4" style="text-align: right; padding-right: 12px;">TOTAL PAYABLE AMOUNT</td>
                            <td style="text-align: center; font-family: var(--p-font-sans, 'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif); font-variant-numeric: tabular-nums;">${teacherData.totalCopies}</td>
                            <td style="text-align: right; font-size: 8pt; color: var(--p-ink-2);">Summary</td>
                            <td style="text-align: right; font-family: var(--p-font-sans, 'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif); font-variant-numeric: tabular-nums; font-weight: 700; font-size: 11pt;">${formatBillCurrency(teacherData.totalAmount)}</td>
                        </tr>
                    </tfoot>
                </table>

                ${teacherData.totalAmount > 0 ? `<div style="font-size: 9pt; color: var(--p-ink-2); margin-bottom: 14px;"><strong>Payable in Words:</strong> ${escapeHtml(amountInWords(teacherData.totalAmount))}</div>` : ""}

                <div style="margin-top: 32px;">
                    ${sigHtml}
                </div>
                <div style="margin-top: 16px;">
                    ${footerHtml}
                </div>
        `;

        const fullHtml = wrapInPrintHtml({
            title: `Paper Checking Voucher - ${teacherData.teacherName}`,
            orientation: "portrait",
            theme: "minimal",
            minimalVariant: "flow",
            school: schoolInfo,
            body: bodyHtml,
        });
        printHtml(fullHtml);
    };

    // Print Distribution List (Clean English, No Emojis)
    const handlePrint = (overrideStatus?: string) => {
        const statusToUse = overrideStatus || selectedStatus;
        const rowsToPrint = sortedDisplayRows.filter(d => {
            if (statusToUse === "all") return true;
            if (statusToUse === "pending") return d.status === "pending";
            if (statusToUse === "returned") return d.status === "returned";
            if (statusToUse === "unassigned") return d.status === "pending_distribution";
            return true;
        });

        if (rowsToPrint.length === 0) {
            toast.warning("No distribution records match the selected status filter to print.");
            return;
        }

        const examName = exams.find(e => e.id === selectedExam)?.name || "Examination";
        const filterTitle = statusToUse === "pending" 
            ? "Pending Paper Checking List" 
            : statusToUse === "returned" 
            ? "Returned Paper Checking List" 
            : statusToUse === "unassigned" 
            ? "Unassigned Exam Paper List" 
            : "Paper Checking Distribution List";

        let rowsHtml = "";
        rowsToPrint.forEach((d, idx) => {
            const isVirtual = d.status === "pending_distribution";
            const statusText = isVirtual ? "Not Assigned" : d.status === "returned" ? "Returned" : "Pending Return";
            
            const teacherId = isVirtual 
                ? getRoutineTeacherId(d.class_id, d.section_id, d.subject_id)
                : d.teacher_id;
            const teacherName = teacherId ? getTeacherName(teacherId) : "—";
            const teacherPhone = teacherId ? (teachers.find(t => t.id === teacherId)?.phone || "") : "";

            rowsHtml += `<tr>
                <td style="text-align:center;font-family:var(--p-font-sans, 'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif); font-variant-numeric: tabular-nums;font-weight:700;">${idx + 1}</td>
                <td style="font-weight:700;color:var(--p-ink);">${escapeHtml(getClassNameWithSection(d))}</td>
                <td>${escapeHtml(getSubjectName(d.subject_id))}</td>
                <td>
                    <div style="font-weight:600;">${escapeHtml(teacherName)}</div>
                    ${teacherPhone ? `<div style="font-size:7.5pt;color:var(--p-ink-3);font-family:var(--p-font-sans, 'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif); font-variant-numeric: tabular-nums;">Contact: ${escapeHtml(teacherPhone)}</div>` : ''}
                </td>
                <td style="text-align:center;font-weight:700;font-family:var(--p-font-sans, 'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif); font-variant-numeric: tabular-nums;">${isVirtual ? "0" : d.total_copies}</td>
                <td style="text-align:center;font-size:8.5pt;">${isVirtual || d.date_given === "1970-01-01" ? "—" : formatDate(d.date_given)}</td>
                <td style="text-align:center;font-size:8.5pt;">${!isVirtual && d.date_returned ? formatDate(d.date_returned) : "—"}</td>
                <td style="text-align:center;font-size:8.5pt;font-weight:600;color:var(--p-ink);">${statusText}</td>
                <td style="font-size:8pt;color:var(--p-ink-2);">${escapeHtml(d.notes || "—")}</td>
            </tr>`;
        });

        const headerHtml = renderCompactHeader(schoolInfo, { centered: true });
        const titleHtml = renderDocTitle(filterTitle.toUpperCase());
        const sigHtml = renderSignatureBlocks([
            { title: "Distribution Custodian" },
            { title: "Exam Controller" },
            { title: "Principal", name: schoolInfo?.principal_name || undefined }
        ]);
        const footerHtml = renderDocFooter({
            docNo: `DISTRIB-${selectedExam.substring(0, 8).toUpperCase()}`,
            timestamp: new Date().toLocaleString(),
            website: schoolInfo?.website || undefined,
        });

        const bodyHtml = `
                ${headerHtml}
                ${titleHtml}

                <div class="pd-meta-row">
                    <div><strong>EXAMINATION:</strong> ${escapeHtml(examName)}</div>
                    <div><strong>STATUS FILTER:</strong> ${escapeHtml(statusToUse.toUpperCase())}</div>
                    <div><strong>TOTAL RECORDS:</strong> ${rowsToPrint.length}</div>
                    <div><strong>DATE:</strong> ${escapeHtml(formatDate(new Date().toISOString()))}</div>
                </div>

                <table class="pd-table" style="margin-bottom: 16px; width: 100%; table-layout: fixed;">
                    <thead>
                        <tr>
                            <th style="width: 5%; text-align: center;">Sl.</th>
                            <th style="width: 14%;">Class & Section</th>
                            <th style="width: 15%;">Subject</th>
                            <th style="width: 18%;">Examiner Teacher</th>
                            <th style="width: 7%; text-align: center;">Copies</th>
                            <th style="width: 10%; text-align: center;">Date Given</th>
                            <th style="width: 10%; text-align: center;">Date Returned</th>
                            <th style="width: 9%; text-align: center;">Status</th>
                            <th style="width: 12%;">Remarks</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${rowsHtml}
                    </tbody>
                </table>

                <div style="margin-top: 32px;">
                    ${sigHtml}
                </div>
                <div style="margin-top: 16px;">
                    ${footerHtml}
                </div>
        `;

        const fullHtml = wrapInPrintHtml({
            title: `${filterTitle} - ${examName}`,
            orientation: "portrait",
            theme: "minimal",
            minimalVariant: "flow",
            school: schoolInfo,
            body: bodyHtml,
        });
        printHtml(fullHtml);
    };

    return (
        <div className="space-y-6 w-full max-w-full min-w-0">
            {/* Top Sub-Tab Switcher */}
            <div className="flex items-center gap-2 overflow-x-auto border-b border-border pb-3 -mx-1 px-1 sm:mx-0 sm:px-0 sm:flex-wrap sm:overflow-visible thin-scrollbar">
                <Button type="button" variant={activeSubTab === "distributions" ? "default" : "outline"} onClick={() => setActiveSubTab("distributions")}
 className={`h-10 shrink-0 whitespace-nowrap px-3.5 sm:px-4 text-xs gap-2 ${
 activeSubTab === "distributions" ? "bg-primary text-primary-foreground shadow-none" : "border-border text-foreground"
 }`}
 >
                    <FileText className="h-4 w-4 shrink-0" /> Paper Distributions
                </Button>
                <Button type="button" variant={activeSubTab === "recheck" ? "default" : "outline"} onClick={() => setActiveSubTab("recheck")}
 className={`h-10 shrink-0 whitespace-nowrap px-3.5 sm:px-4 text-xs gap-2 ${
 activeSubTab === "recheck" ? "bg-primary text-primary-foreground shadow-none" : "border-border text-foreground"
 }`}
 >
                    <FileCheck2 className="h-4 w-4 shrink-0" /> Recheck Papers
                    {selectedExam && recheckTabStats.totalSubjects > 0 && (
                        <span
                            className={`ml-0.5 inline-flex items-center justify-center rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums leading-none ${
                                activeSubTab === "recheck"
                                    ? "bg-primary-foreground/20 text-primary-foreground"
                                    : "bg-[var(--primary-tint)] text-[var(--accent-foreground)]"
                            }`}
                        >
                            {recheckTabStats.totalSubjects}
                        </span>
                    )}
                </Button>
                <Button type="button" variant={activeSubTab === "remuneration" ? "default" : "outline"} onClick={() => setActiveSubTab("remuneration")}
 className={`h-10 shrink-0 whitespace-nowrap px-3.5 sm:px-4 text-xs gap-2 ${
 activeSubTab === "remuneration" 
 ? "bg-[var(--success-bg)] text-[var(--success-text)] border border-[var(--success-border)] hover:bg-[var(--success-bg)]/80 shadow-none" 
 : "border-border text-foreground hover:bg-[var(--success-bg)] hover:text-[var(--success-text)]"
 }`}
 >
                    <Coins className="h-4 w-4 shrink-0" /> Checking Remuneration & Bill
                </Button>
            </div>

            {/* Sub-Tab 1: Paper Distributions */}
            {activeSubTab === "distributions" && (
                <>
                    {/* Filters */}
                    <div className="flex flex-col gap-3 bg-card p-3 sm:p-4 rounded-lg border border-border">
                        <div className="flex flex-col lg:flex-row lg:items-center gap-2.5">
                            {/* Exam Selector */}
                            <Select value={selectedExam} onValueChange={setSelectedExam}>
                                <SelectTrigger className="w-full lg:w-[220px] h-10 sm:h-9 text-xs">
                                    <SelectValue placeholder="Select Exam" />
                                </SelectTrigger>
                                <SelectContent>
                                    {exams.map(e => (
                                        <SelectItem key={e.id} value={e.id} className="text-xs">{e.name}</SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>

                            {selectedExam && availableDates.length > 0 && (
                                <Select value={selectedDate} onValueChange={setSelectedDate}>
                                    <SelectTrigger className="w-full lg:w-[170px] h-10 sm:h-9 text-xs">
                                        <SelectValue placeholder="All Exam Dates" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="all" className="text-xs">All Dates</SelectItem>
                                        {availableDates.map(date => (
                                            <SelectItem key={date} value={date} className="text-xs">
                                                {formatDate(date)}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            )}

                            {selectedExam && (
                                <Select value={selectedStatus} onValueChange={setSelectedStatus}>
                                    <SelectTrigger className="w-full lg:w-[190px] h-10 sm:h-9 text-xs">
                                        <SelectValue placeholder="All Statuses" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="all" className="text-xs font-medium">All Statuses</SelectItem>
                                        <SelectItem value="pending" className="text-xs text-[var(--warning-text)] font-semibold">Pending Returns Only</SelectItem>
                                        <SelectItem value="returned" className="text-xs text-[var(--success-text)] font-semibold">Returned Papers Only</SelectItem>
                                        <SelectItem value="unassigned" className="text-xs text-muted-foreground font-medium">Not Distributed Yet</SelectItem>
                                    </SelectContent>
                                </Select>
                            )}

                            {selectedExam && (
                                <div className="relative w-full lg:w-[220px]">
                                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                                    <Input value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)}
 aria-label="Search paper distributions by teacher or subject"
 placeholder="Search teacher, subject..."
 className="w-full h-10 sm:h-9 pl-8 pr-8 border border-input bg-card hover:bg-accent/50 transition-colors text-xs font-medium shadow-none focus-visible:ring-1 focus-visible:ring-ring/30"
 />
                                    {searchQuery && (
                                        <button
                                            type="button"
                                            onClick={() => setSearchQuery("")}
                                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-destructive transition-colors cursor-pointer"
                                            aria-label="Clear search"
                                        >
                                            <X className="h-3.5 w-3.5" strokeWidth={2} />
                                        </button>
                                    )}
                                </div>
                            )}

                            <div className="w-full lg:w-auto lg:ml-auto flex flex-col sm:flex-row gap-2">
                                {selectedExam && sortedDisplayRows.length > 0 && (
                                    <DropdownMenu
                                        align="end"
                                        triggerClassName="w-full sm:w-auto h-10 sm:h-9 rounded-xl text-xs"
                                        options={[
                                            {
                                                label: "Print Filtered List",
                                                onClick: () => handlePrint(),
                                                Icon: <Printer className="h-4 w-4" />,
                                            },
                                            {
                                                label: "Print Pending List Only",
                                                onClick: () => handlePrint("pending"),
                                                Icon: <Clock className="h-4 w-4 text-[var(--warning)]" />,
                                            },
                                            {
                                                label: "Print Returned List",
                                                onClick: () => handlePrint("returned"),
                                                Icon: <CheckCircle className="h-4 w-4 text-[var(--success)]" />,
                                            },
                                            {
                                                label: "Print Unassigned List",
                                                onClick: () => handlePrint("unassigned"),
                                                Icon: <FileText className="h-4 w-4 text-text-muted" />,
                                            },
                                        ]}
                                    >
                                        <span className="inline-flex items-center gap-1.5">
                                            <Printer className="h-3.5 w-3.5" />
                                            <span>Print Reports</span>
                                        </span>
                                    </DropdownMenu>
                                )}
                                {selectedExam && stats.unassigned > 0 && (
                                    <Button
                                        variant="outline"
                                        onClick={handleBulkDistribute}
                                        disabled={saving}
                                        className="w-full sm:w-auto h-11 shadow-none transition-all duration-200 gap-2"
                                    >
                                        <UserCheck className="h-4 w-4 text-primary" /> Bulk Distribute ({stats.unassigned})
                                    </Button>
                                )}
                                {selectedExam && (
                                    <Button onClick={handleAdd} className="w-full sm:w-auto h-11 bg-primary text-primary-foreground hover:bg-primary/90 shadow-none transition-all duration-200 gap-2" >
                                        <Plus className="h-4 w-4" /> Add Distribution
                                    </Button>
                                )}
                            </div>
                        </div>

                        {/* Quick Status Filter Tabs */}
                        {selectedExam && sortedDisplayRows.length > 0 && (
                            <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-border/40">
                                <span className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider mr-1 flex items-center gap-1">
                                    <Filter className="h-3 w-3" /> Quick Filter:
                                </span>
                                <Button variant={selectedStatus === "all" ? "default" : "ghost"} size="sm" onClick={() => setSelectedStatus("all")}
 className={`h-10 sm:h-8 rounded-lg text-xs px-3 transition-all ${
 selectedStatus === "all" ? "shadow-xs" : "text-muted-foreground hover:text-foreground"
 }`}
 >
                                    All ({sortedDisplayRows.length})
                                </Button>
                                <Button variant={selectedStatus === "pending" ? "outline" : "ghost"} size="sm" onClick={() => setSelectedStatus("pending")}
 className={`h-10 sm:h-8 rounded-lg text-xs px-3 transition-all gap-1.5 ${
 selectedStatus === "pending"
 ? "bg-[var(--warning-bg)] text-[var(--warning-text)] border-[var(--warning-border)] hover:bg-[var(--warning-bg)]/80 font-semibold shadow-xs"
 : "text-[var(--warning-text)] hover:bg-[var(--warning-bg)]"
 }`}
 >
                                    <Clock className="h-3 w-3" />
                                    Pending Returns ({stats.pending})
                                </Button>
                                <Button variant={selectedStatus === "returned" ? "outline" : "ghost"} size="sm" onClick={() => setSelectedStatus("returned")}
 className={`h-10 sm:h-8 rounded-lg text-xs px-3 transition-all gap-1.5 ${
 selectedStatus === "returned"
 ? "bg-[var(--success-bg)] text-[var(--success-text)] border-[var(--success-border)] hover:bg-[var(--success-bg)]/80 font-semibold shadow-xs"
 : "text-[var(--success-text)] hover:bg-[var(--success-bg)]"
 }`}
 >
                                    <CheckCircle className="h-3 w-3" />
                                    Returned Papers ({stats.returned})
                                </Button>
                                <Button variant={selectedStatus === "unassigned" ? "default" : "ghost"} size="sm" onClick={() => setSelectedStatus("unassigned")}
 className={`h-10 sm:h-8 rounded-lg text-xs px-3 transition-all gap-1.5 ${
 selectedStatus === "unassigned"
 ? "bg-foreground text-background hover:bg-foreground/90 shadow-xs"
 : "text-muted-foreground hover:bg-muted"
 }`}
 >
                                    Not Distributed ({stats.unassigned})
                                </Button>
                            </div>
                        )}
                    </div>

                    {!selectedExam && (
                        <div className="flex flex-col items-center justify-center py-16 text-center">
                            <FileText className="h-12 w-12 text-muted-foreground/30 mb-4" />
                            <p className="text-muted-foreground font-medium">Select an exam to manage paper checking distributions</p>
                        </div>
                    )}

                    {selectedExam && isExamDataLoading && (
                        <div className="space-y-4">
                            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                                <Skeleton className="h-24 rounded-lg" />
                                <Skeleton className="h-24 rounded-lg" />
                                <Skeleton className="h-24 rounded-lg" />
                                <Skeleton className="h-24 rounded-lg" />
                            </div>
                            <TableSkeleton rows={6} columns={7} />
                        </div>
                    )}

                    {selectedExam && !isExamDataLoading && (
                        <>
                            {/* Stats Cards */}
                            {sortedDisplayRows.length > 0 && (
                                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                                    <Card className="shadow-none border-border rounded-lg">
                                        <CardContent className="p-4 text-center">
                                            <p className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold mb-1">Total Assigned</p>
                                            <p className="kpi-value text-2xl font-sans font-semibold text-foreground tabular-nums">{stats.total}</p>
                                            <p className="text-xs text-muted-foreground mt-0.5">{stats.totalCopies} total copies</p>
                                        </CardContent>
                                    </Card>
                                    <Card className="shadow-none border-border rounded-lg">
                                        <CardContent className="p-4 text-center">
                                            <p className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold mb-1">Total Copies</p>
                                            <p className="kpi-value text-2xl font-sans font-semibold text-foreground tabular-nums">{stats.totalCopies}</p>
                                            <p className="text-xs text-muted-foreground mt-0.5">Distributed to teachers</p>
                                        </CardContent>
                                    </Card>
                                    <Card className="shadow-none rounded-lg bg-[var(--warning-bg)] border-[var(--warning-border)]">
                                        <CardContent className="p-4 text-center">
                                            <p className="text-[11px] uppercase tracking-wider text-[var(--warning-text)] font-semibold mb-1 flex items-center justify-center gap-1">
                                                <Clock className="h-3 w-3" /> Pending Returns
                                            </p>
                                            <p className="kpi-value text-2xl font-sans font-semibold text-[var(--warning-text)] tabular-nums">{stats.pending}</p>
                                            <p className="text-xs text-[var(--warning-text)] opacity-85 font-medium mt-0.5">{stats.pendingCopies} unreturned copies</p>
                                        </CardContent>
                                    </Card>
                                    <Card className="shadow-none rounded-lg bg-[var(--success-bg)] border-[var(--success-border)]">
                                        <CardContent className="p-4 text-center">
                                            <p className="text-[11px] uppercase tracking-wider text-[var(--success-text)] font-semibold mb-1 flex items-center justify-center gap-1">
                                                <CheckCircle className="h-3 w-3" /> Returned Papers
                                            </p>
                                            <p className="kpi-value text-2xl font-sans font-semibold text-[var(--success-text)] tabular-nums">{stats.returned}</p>
                                            <p className="text-xs text-[var(--success-text)] opacity-85 font-medium mt-0.5">{stats.returnedCopies} checked copies</p>
                                        </CardContent>
                                    </Card>
                                </div>
                            )}

                            {/* Table */}
                            <Card className="shadow-none border border-border rounded-lg overflow-hidden bg-card">
                                <CardHeader className="py-3 px-4 bg-muted/30 border-b border-border flex flex-row items-center justify-between rounded-none">
                                    <div className="flex items-center gap-2">
                                        <CardTitle className="text-sm">
                                            Paper Distributions
                                        </CardTitle>
                                        {selectedStatus !== "all" && (
                                            <Badge variant={selectedStatus === "pending" ? "warning" : selectedStatus === "returned" ? "success" : "neutral"} className="text-xs px-2.5 py-0.5 font-semibold capitalize">
                                                Filter: {selectedStatus === "pending" ? "Pending Returns Only" : selectedStatus === "returned" ? "Returned Papers Only" : "Not Distributed"}
                                            </Badge>
                                        )}
                                        {searchQuery && (
                                            <Badge variant="outline" className="text-xs px-2 py-0.5">
                                                Search: &quot;{searchQuery}&quot;
                                            </Badge>
                                        )}
                                    </div>
                                    {(selectedStatus !== "all" || searchQuery) && (
                                        <Button variant="ghost" size="sm" onClick={() => { setSelectedStatus("all"); setSearchQuery(""); }} 
 className="h-10 sm:h-7 text-xs text-muted-foreground hover:text-foreground"
 >
                                            Clear Filters
                                        </Button>
                                    )}
                                </CardHeader>
                                <CardContent className="p-0 sm:p-0">
                                    {loading ? (
                                        <div className="flex justify-center py-12 text-muted-foreground text-sm">Loading...</div>
                                    ) : filteredDisplayRows.length === 0 ? (
                                        <div className="flex flex-col items-center justify-center py-12 text-center">
                                            <FileText className="h-8 w-8 text-muted-foreground/30 mb-3" />
                                            <p className="text-muted-foreground text-sm">No records match the selected filter</p>
                                            <Button variant="link" size="sm" onClick={() => setSelectedStatus("all")} className="mt-1 text-xs h-10 sm:h-8">Reset Filters</Button>
                                        </div>
                                    ) : (
                                        <>
                                            {/* Desktop View */}
                                            <div className="hidden md:block w-full max-w-full overflow-x-auto">
                                                <Table variant="plain" className="w-full" containerClassName="w-full max-w-full overflow-x-auto">
                                                    <TableHeader>
                                                        <TableRow className="hover:bg-transparent">
                                                            <TableHead className=" w-8 text-center px-2">#</TableHead>
                                                            <TableHead className=" px-2">Class &amp; Sec</TableHead>
                                                            <TableHead className=" px-2">Subject</TableHead>
                                                            <TableHead className=" px-2">Received (Hall)</TableHead>
                                                            <TableHead className=" px-2">Examiner</TableHead>
                                                            <TableHead className=" px-2">Rechecker</TableHead>
                                                            <TableHead className=" text-center w-12 px-1">Copies</TableHead>
                                                            <TableHead className=" px-2">Given</TableHead>
                                                            <TableHead className=" px-2">Returned</TableHead>
                                                            <TableHead className=" text-center px-2">Status</TableHead>
                                                            <TableHead className=" px-2">Remarks</TableHead>
                                                            <TableHead className=" text-center w-[85px] sticky right-0 bg-muted z-20 border-l border-border">
                                                                Actions
                                                            </TableHead>
                                                        </TableRow>
                                                    </TableHeader>
                                                    <TableBody>
                                                        {filteredDisplayRows.map((d, idx) => {
                                                            const isVirtual = d.status === "pending_distribution";
                                                            return (
                                                                <TableRow key={d.id} className="group/row hover:bg-muted/50 transition-colors">
                                                                    <TableCell className="text-xs text-center text-muted-foreground px-2">{idx + 1}</TableCell>
                                                                    <TableCell className="text-xs font-bold text-foreground px-2 whitespace-nowrap">
                                                                        {getClassNameWithSection(d)}
                                                                    </TableCell>
                                                                    <TableCell className="text-xs px-2">{getSubjectName(d.subject_id)}</TableCell>
                                                                    <TableCell className="text-xs px-2 whitespace-nowrap">
                                                                        {d.date_received_from_hall ? (
                                                                            <div className="flex items-center gap-1 text-emerald-600 font-semibold text-[11px]">
                                                                                <CheckCircle className="h-3 w-3 text-emerald-500 shrink-0" />
                                                                                <span>{formatDate(d.date_received_from_hall)}</span>
                                                                            </div>
                                                                        ) : isVirtual ? (
                                                                            <span className="text-muted-foreground/45">—</span>
                                                                        ) : (
                                                                            <Button
                                                                                variant="outline"
                                                                                size="sm"
                                                                                className="h-8 sm:h-7.5 rounded-md text-[11px] px-2.5 border-dashed border-[var(--success-border)] text-[var(--success-text)] hover:bg-[var(--success-bg)] hover:text-[var(--success-text)] gap-1"
                                                                                onClick={() => handleMarkReceivedFromHall(d.id)}
                                                                                title="Mark as Received from Hall"
                                                                            >
                                                                                <CheckCircle className="h-3 w-3" /> Mark Received
                                                                            </Button>
                                                                        )}
                                                                    </TableCell>
                                                                    <TableCell className="text-xs px-2">
                                                                        {(() => {
                                                                            const teacherId = isVirtual 
                                                                                ? getRoutineTeacherId(d.class_id, d.section_id, d.subject_id)
                                                                                : d.teacher_id;
                                                                            if (teacherId) {
                                                                                const desig = getTeacherDesignation(teacherId);
                                                                                return (
                                                                                    <div>
                                                                                        <div className="font-semibold text-foreground text-xs">{getTeacherName(teacherId)}</div>
                                                                                        {desig && desig !== "—" && (
                                                                                            <div className="text-[10px] text-muted-foreground">{desig}</div>
                                                                                        )}
                                                                                    </div>
                                                                                );
                                                                            }
                                                                            return <span className="text-muted-foreground/45">—</span>;
                                                                        })()}
                                                                    </TableCell>
                                                                    <TableCell className="text-xs px-2">
                                                                        {d.recheck_teacher_id ? (
                                                                            <div>
                                                                                <div className="font-semibold text-primary text-xs">{getTeacherName(d.recheck_teacher_id)}</div>
                                                                                {(() => {
                                                                                    const desig = getTeacherDesignation(d.recheck_teacher_id);
                                                                                    return desig && desig !== "—" ? (
                                                                                        <div className="text-[10px] text-muted-foreground">{desig}</div>
                                                                                    ) : null;
                                                                                })()}
                                                                            </div>
                                                                        ) : (
                                                                            <span className="text-muted-foreground/40 text-[11px]">—</span>
                                                                        )}
                                                                    </TableCell>
                                                                    <TableCell className="text-xs text-center font-mono font-bold px-1">
                                                                        {isVirtual ? <span className="text-muted-foreground/45">—</span> : d.total_copies}
                                                                    </TableCell>
                                                                    <TableCell className="text-xs px-2 text-[11px] whitespace-nowrap">
                                                                        {!isVirtual && d.date_given && d.date_given !== "1970-01-01" ? (
                                                                            formatDate(d.date_given)
                                                                        ) : isVirtual ? (
                                                                            <span className="text-muted-foreground/45">—</span>
                                                                        ) : (
                                                                            <Button
                                                                                variant="outline"
                                                                                size="sm"
                                                                                className="h-8 sm:h-7.5 rounded-md text-[11px] px-2.5 border-dashed border-[var(--info-border)] text-[var(--info-text)] hover:bg-[var(--info-bg)] hover:text-[var(--info-text)] gap-1"
                                                                                onClick={() => handleMarkGiven(d.id)}
                                                                                title="Mark as Given to Teacher"
                                                                            >
                                                                                <Send className="h-3 w-3" /> Mark Given
                                                                            </Button>
                                                                        )}
                                                                    </TableCell>
                                                                    <TableCell className="text-xs px-2 whitespace-nowrap">
                                                                        {!isVirtual && d.date_returned ? (
                                                                            <span className="text-[11px]">{formatDate(d.date_returned)}</span>
                                                                        ) : isVirtual ? (
                                                                            <span className="text-muted-foreground/45">—</span>
                                                                        ) : (
                                                                            <Button
                                                                                variant="ghost"
                                                                                size="sm"
                                                                                className="h-8 sm:h-7.5 text-[11.5px] text-[var(--warning-text)] hover:text-[var(--warning-text)] hover:bg-[var(--warning-bg)] rounded-md px-2.5 font-medium"
                                                                                onClick={() => handleMarkReturned(d.id)}
                                                                            >
                                                                                Mark Returned
                                                                            </Button>
                                                                        )}
                                                                    </TableCell>
                                                                    <TableCell className="text-xs text-center px-2 whitespace-nowrap">
                                                                        {isVirtual ? (
                                                                            <Badge variant="outline" className="text-[10px] px-1.5 py-0 bg-muted/60 text-muted-foreground border-border">
                                                                                Not Distributed
                                                                            </Badge>
                                                                        ) : (
                                                                            <Badge variant={d.status === "returned" ? "default" : "secondary"} className={`text-[10px] px-2 py-0.5 capitalize font-semibold shadow-none ${ d.status === "returned" ? "bg-emerald-600 text-white hover:bg-emerald-600" : "bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300" }`} >
                                                                                {d.status === "returned" ? "Returned" : "Pending"}
                                                                            </Badge>
                                                                        )}
                                                                    </TableCell>
                                                                    <TableCell className="text-[11px] text-muted-foreground max-w-[100px] truncate px-2">
                                                                        {d.notes || "—"}
                                                                    </TableCell>
                                                                    <TableCell className="text-xs text-center px-1 sticky right-0 bg-card group-hover/row:bg-muted/50 transition-colors z-10 shadow-[-3px_0_6px_-2px_rgba(0,0,0,0.08)]">
                                                                        {!isVirtual ? (
                                                                            <div className="flex items-center justify-center gap-1">
                                                                                <Button
                                                                                    variant="ghost"
                                                                                    size="icon"
                                                                                    className="h-8 w-8 text-muted-foreground hover:text-foreground"
                                                                                    onClick={() => handleEdit(d)}
                                                                                    aria-label={`Edit distribution for ${getClassNameWithSection(d)} ${getSubjectName(d.subject_id)}`}
                                                                                    title="Edit Distribution"
                                                                                >
                                                                                    <Pencil className="h-3.5 w-3.5" />
                                                                                </Button>
                                                                                <Button
                                                                                    variant="ghost"
                                                                                    size="icon"
                                                                                    className="h-8 w-8 text-destructive hover:text-destructive hover:bg-destructive/10"
                                                                                    onClick={() => triggerDelete(d.id)}
                                                                                    aria-label={`Delete distribution for ${getClassNameWithSection(d)} ${getSubjectName(d.subject_id)}`}
                                                                                    title="Delete Distribution"
                                                                                >
                                                                                    <Trash2 className="h-3.5 w-3.5" />
                                                                                </Button>
                                                                            </div>
                                                                        ) : (
                                                                            <Button variant="outline" size="sm" className="h-8 text-[10.5px] px-2 hover:bg-primary hover:text-primary-foreground transition-all duration-200" onClick={() => handleAssign(d)}
 >
                                                                                Entry
                                                                            </Button>
                                                                        )}
                                                                    </TableCell>
                                                                </TableRow>
                                                            );
                                                        })}
                                                    </TableBody>
                                                </Table>
                                            </div>

                                            {/* Mobile Card List View */}
                                            <div className="md:hidden divide-y divide-border">
                                                {filteredDisplayRows.map((d, idx) => {
                                                    const isVirtual = d.status === "pending_distribution";
                                                    return (
                                                        <div key={d.id} className="p-4 space-y-3">
                                                            <div className="flex items-start justify-between gap-2">
                                                                <div className="space-y-0.5">
                                                                    <div className="flex items-center gap-2">
                                                                        <span className="text-xs font-mono text-muted-foreground">#{idx + 1}</span>
                                                                        <span className="font-bold text-sm text-foreground">{getClassNameWithSection(d)}</span>
                                                                    </div>
                                                                    <div className="text-sm font-bold text-primary">{getSubjectName(d.subject_id)}</div>
                                                                </div>
                                                                {isVirtual ? (
                                                                    <Badge variant="outline" className="text-[10px] bg-muted/60 text-muted-foreground border-border">
                                                                        Not Distributed
                                                                    </Badge>
                                                                ) : (
                                                                    <Badge variant={d.status === "returned" ? "default" : "secondary"} className={`text-[10px] capitalize font-semibold shadow-none ${ d.status === "returned" ? "bg-emerald-600 text-white" : "bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300" }`} >
                                                                        {d.status === "returned" ? "Returned" : "Pending"}
                                                                    </Badge>
                                                                )}
                                                            </div>

                                                            <div className="grid grid-cols-2 gap-2 text-xs bg-muted/40 p-2.5 rounded-lg border border-border/50">
                                                                <div>
                                                                    <span className="text-muted-foreground block text-[10px] uppercase tracking-wider font-bold">Examiner</span>
                                                                    <span className="font-semibold text-foreground">
                                                                        {(() => {
                                                                            const teacherId = isVirtual ? getRoutineTeacherId(d.class_id, d.section_id, d.subject_id) : d.teacher_id;
                                                                            return teacherId ? getTeacherName(teacherId) : "—";
                                                                        })()}
                                                                    </span>
                                                                </div>
                                                                <div>
                                                                    <span className="text-muted-foreground block text-[10px] uppercase tracking-wider font-bold">Rechecker</span>
                                                                    <span className="font-semibold text-primary">
                                                                        {d.recheck_teacher_id ? getTeacherName(d.recheck_teacher_id) : "—"}
                                                                    </span>
                                                                </div>
                                                                <div>
                                                                    <span className="text-muted-foreground block text-[10px] uppercase tracking-wider font-bold">Copies</span>
                                                                    <span className="font-bold font-mono text-foreground">{isVirtual ? "—" : d.total_copies}</span>
                                                                </div>
                                                                <div>
                                                                    <span className="text-muted-foreground block text-[10px] uppercase tracking-wider font-bold">Status</span>
                                                                    <span>{isVirtual ? "—" : d.status === "returned" ? "Returned" : "Pending"}</span>
                                                                </div>
                                                            </div>

                                                            {d.notes && (
                                                                <div className="text-xs text-muted-foreground bg-muted/20 p-2 rounded-lg">
                                                                    <span className="font-bold text-[10px] text-muted-foreground block uppercase tracking-wider mb-0.5">Remarks</span>
                                                                    {d.notes}
                                                                </div>
                                                            )}

                                                            {/* Actions */}
                                                            <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-border/40">
                                                                {!isVirtual ? (
                                                                    <>
                                                                        {(!d.date_given || d.date_given === "1970-01-01") && (
                                                                            <Button
                                                                                variant="ghost"
                                                                                size="sm"
                                                                                className="h-10 sm:h-8 text-[var(--info-text)] hover:text-[var(--info-text)] hover:bg-[var(--info-bg)] px-3 sm:px-2 text-xs font-medium"
                                                                                onClick={() => handleMarkGiven(d.id)}
                                                                            >
                                                                                <Send className="h-3.5 w-3.5 mr-1" /> Given
                                                                            </Button>
                                                                        )}
                                                                        {d.status === "pending" && (
                                                                            <Button
                                                                                variant="ghost"
                                                                                size="sm"
                                                                                className="h-10 sm:h-8 text-[var(--success-text)] hover:text-[var(--success-text)] hover:bg-[var(--success-bg)] px-3 sm:px-2 text-xs font-medium"
                                                                                onClick={() => handleMarkReturned(d.id)}
                                                                            >
                                                                                <CheckCircle className="h-3.5 w-3.5 mr-1" /> Return
                                                                            </Button>
                                                                        )}
                                                                        <Button variant="ghost" size="sm" className="h-10 sm:h-8 px-3 sm:px-2 text-xs" onClick={() => handleEdit(d)}
 >
                                                                            <Pencil className="h-3.5 w-3.5 mr-1" /> Edit
                                                                        </Button>
                                                                        <Button variant="ghost" size="sm" className="h-10 sm:h-8 text-destructive hover:text-destructive hover:bg-destructive/10 px-3 sm:px-2 text-xs" onClick={() => triggerDelete(d.id)}
 >
                                                                            <Trash2 className="h-3.5 w-3.5 mr-1" /> Delete
                                                                        </Button>
                                                                    </>
                                                                ) : (
                                                                    <Button variant="outline" size="sm" className="h-10 sm:h-8 w-full text-xs hover:bg-primary hover:text-primary-foreground transition-all duration-200" onClick={() => handleAssign(d)}
 >
                                                                        Entry Distribution
                                                                    </Button>
                                                                )}
                                                            </div>
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        </>
                                    )}
                                </CardContent>
                            </Card>
                        </>
                    )}
                </>
            )}

            {/* Sub-Tab 2: Recheck Papers */}
            {activeSubTab === "recheck" && (
                <RecheckPapersSection
                    exams={exams}
                    selectedExam={selectedExam}
                    onSelectExam={setSelectedExam}
                    distributions={distributions}
                    classes={classes}
                    sections={sections}
                    subjects={subjects}
                    teachers={teachers}
                    routines={routines}
                    schoolInfo={schoolInfo}
                    loading={isExamDataLoading}
                    supabase={supabase}
                    onRefresh={() => loadDistributions(selectedExam, true)}
                />
            )}

            {/* Sub-Tab 3: Paper Checking Remuneration & Bill */}
            {activeSubTab === "remuneration" && (
                <>
                    {/* Top Filters & Exam Selector for Remuneration */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-card p-3 sm:p-4 rounded-lg border border-border">
                        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
                            <Select value={selectedExam} onValueChange={setSelectedExam}>
                                <SelectTrigger className="w-full sm:w-[240px] h-10 sm:h-9 text-xs">
                                    <SelectValue placeholder="Select Exam" />
                                </SelectTrigger>
                                <SelectContent>
                                    {exams.map(e => (
                                        <SelectItem key={e.id} value={e.id} className="text-xs">{e.name}</SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>

                            {selectedExam && (
                                <div className="relative w-full sm:w-[240px]">
                                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                                    <Input value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)}
 aria-label="Search checking remuneration by teacher or subject"
 placeholder="Search teacher, subject..."
 className="w-full h-10 sm:h-9 pl-8 pr-8 text-xs"
 />
                                    {searchQuery && (
                                        <button
                                            type="button"
                                            onClick={() => setSearchQuery("")}
                                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-destructive transition-colors cursor-pointer"
                                            aria-label="Clear search"
                                        >
                                            <X className="h-3.5 w-3.5" strokeWidth={2} />
                                        </button>
                                    )}
                                </div>
                            )}
                        </div>

                        {selectedExam && !isExamDataLoading && teacherRemunerationList.length > 0 && (
                            <Button onClick={handlePrintRemunerationBill} size="sm" className="gap-1.5 h-10 sm:h-9 w-full sm:w-auto">
                                <Printer className="h-3.5 w-3.5" /> Print Remuneration Bill
                            </Button>
                        )}
                    </div>

                    {!selectedExam ? (
                        <div className="flex flex-col items-center justify-center py-16 text-center">
                            <Coins className="h-12 w-12 text-muted-foreground/30 mb-4" />
                            <p className="text-muted-foreground font-medium">Select an exam to calculate and view paper checking remuneration bill</p>
                        </div>
                    ) : isExamDataLoading ? (
                        <div className="space-y-4">
                            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
                                <Skeleton className="h-24 rounded-lg" />
                                <Skeleton className="h-24 rounded-lg" />
                                <Skeleton className="h-24 rounded-lg" />
                                <Skeleton className="h-24 rounded-lg" />
                            </div>
                            <TableSkeleton rows={6} columns={8} />
                        </div>
                    ) : (
                        <>
                            {/* Remuneration KPI & Class Rates Settings */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
                                <Card className="shadow-none border-border rounded-lg bg-card">
                                    <CardContent className="p-4">
                                        <div className="flex items-center justify-between mb-1">
                                            <span className="text-[10px] uppercase tracking-widest text-muted-foreground font-bold">Class Rates</span>
                                            <Button variant="ghost" size="sm" onClick={() => setClassRatesModalOpen(true)}
 className="h-10 sm:h-7 px-2.5 sm:px-2 text-xs sm:text-[10px] text-primary hover:text-primary"
 >
                                                <SlidersHorizontal className="h-3 w-3 mr-1" /> Configure
                                            </Button>
                                        </div>
                                        <p className="text-sm font-bold text-foreground mt-1">Checking &amp; Recheck</p>
                                        <p className="text-[10px] text-muted-foreground mt-0.5">Custom per-class evaluation fees</p>
                                    </CardContent>
                                </Card>

                                <Card className="shadow-none border-border rounded-lg bg-card">
                                    <CardContent className="p-4 text-center">
                                        <p className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold mb-1">Evaluators &amp; Recheckers</p>
                                        <p className="kpi-value text-2xl font-sans font-semibold text-foreground tabular-nums">{remunerationStats.totalTeachers}</p>
                                        <p className="text-xs text-muted-foreground mt-0.5">Teachers in bill</p>
                                    </CardContent>
                                </Card>

                                <Card className="shadow-none border-border rounded-lg bg-card">
                                    <CardContent className="p-4 text-center">
                                        <p className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold mb-1">Main vs Recheck Amount</p>
                                        <p className="text-xs font-semibold text-foreground">
                                            Main: <span className="font-mono text-emerald-700">BDT {formatBillCurrency(remunerationStats.totalMainAmount)}</span>
                                        </p>
                                        <p className="text-xs font-semibold text-foreground mt-0.5">
                                            Recheck: <span className="font-mono text-primary">BDT {formatBillCurrency(remunerationStats.totalRecheckAmount)}</span>
                                        </p>
                                    </CardContent>
                                </Card>

                                <Card className="shadow-none border-emerald-200 dark:border-emerald-800 bg-emerald-50/50 dark:bg-emerald-900/10 rounded-lg">
                                    <CardContent className="p-4 text-center">
                                        <p className="text-[11px] uppercase tracking-wider text-emerald-700 dark:text-emerald-400 font-semibold mb-1 flex items-center justify-center gap-1">
                                            <Coins className="h-3.5 w-3.5" /> Total Remuneration Bill
                                        </p>
                                        <p className="kpi-value text-2xl font-sans font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">BDT {formatBillCurrency(remunerationStats.totalAmount)}</p>
                                        <p className="text-xs text-emerald-700/80 font-medium mt-0.5">{remunerationStats.totalCopies} total scripts evaluated</p>
                                    </CardContent>
                                </Card>
                            </div>

                            {/* Remuneration Table Card */}
                            <Card className="w-full max-w-full min-w-0 shadow-none border border-border rounded-lg overflow-hidden bg-card">
                                <CardHeader className="py-3 px-4 bg-muted/30 border-b border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-none">
                                    <div className="flex items-center gap-2 flex-wrap">
                                        <CardTitle className="text-sm font-bold flex items-center gap-2">
                                            <Receipt className="h-4 w-4 text-emerald-600" />
                                            Teacher Remuneration Bill Sheet
                                        </CardTitle>
                                        <Button variant="outline" size="sm" onClick={() => setClassRatesModalOpen(true)}
 className="h-10 sm:h-8 text-xs rounded-lg px-3 sm:px-2.5 border-border"
 >
                                            <SlidersHorizontal className="h-3 w-3 mr-1 text-muted-foreground" /> Class Rates
                                        </Button>
                                    </div>
                                    <div className="flex items-center gap-2 flex-wrap">
                                        <div className="flex items-center gap-1 bg-muted p-1 rounded-lg">
                                            <Button variant={remunerationStatusFilter === "all" ? "default" : "ghost"} size="sm" onClick={() => setRemunerationStatusFilter("all")}
 className="h-10 sm:h-7 text-xs rounded-lg px-3 sm:px-2.5"
 >
                                                All Assigned
                                            </Button>
                                            <Button variant={remunerationStatusFilter === "returned" ? "default" : "ghost"} size="sm" onClick={() => setRemunerationStatusFilter("returned")}
 className="h-10 sm:h-7 text-xs rounded-lg px-3 sm:px-2.5 text-emerald-600 hover:text-emerald-700"
 >
                                                Returned Only
                                            </Button>
                                        </div>
                                    </div>
                                </CardHeader>
                                <CardContent className="p-0 sm:p-0">
                                    {teacherRemunerationList.length === 0 ? (
                                        <div className="flex flex-col items-center justify-center py-16 text-center">
                                            <Receipt className="h-10 w-10 text-muted-foreground/30 mb-3" />
                                            <p className="text-muted-foreground text-sm">No paper checking distributions found for this exam</p>
                                        </div>
                                    ) : (
                                        <>
                                            {/* Mobile Remuneration Card List */}
                                            <div className="md:hidden divide-y divide-border">
                                                {teacherRemunerationList.map((teacherData, tIdx) => (
                                                    <div key={teacherData.teacherId} className="p-3.5 space-y-2.5">
                                                        <div className="flex items-center justify-between gap-2">
                                                            <div className="min-w-0">
                                                                <span className="text-[11px] font-semibold text-muted-foreground tabular-nums mr-1.5">
                                                                    #{(tIdx + 1).toString().padStart(2, "0")}
                                                                </span>
                                                                <span className="text-sm font-bold text-foreground">
                                                                    {teacherData.teacherName}
                                                                </span>
                                                            </div>
                                                            <Button variant="outline" size="sm" onClick={() => handlePrintTeacherVoucher(teacherData)}
                                                                className="h-10 px-3 text-xs text-primary border-border shrink-0 gap-1.5 rounded-lg"
                                                                title="Print Individual Teacher Bill Slip"
                                                            >
                                                                <Printer className="h-3.5 w-3.5" /> Slip
                                                            </Button>
                                                        </div>
                                                        <div className="space-y-1.5">
                                                            {teacherData.items.map((item) => {
                                                                const isRecheck = item.dutyType === "recheck";
                                                                return (
                                                                    <div key={item.distId} className="flex items-center justify-between gap-2 text-xs bg-muted/40 rounded-md px-2.5 py-2">
                                                                        <div className="min-w-0">
                                                                            <div className="font-semibold text-foreground truncate">{item.className} • {item.subjectName}</div>
                                                                            <div className="flex items-center gap-1.5 mt-0.5 text-[11px] text-muted-foreground tabular-nums">
                                                                                <Badge variant={isRecheck ? "outline" : "secondary"} className={`text-[10px] px-1.5 py-0 font-semibold ${isRecheck ? "bg-primary/10 text-primary border-primary/30" : "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"}`}>
                                                                                    {isRecheck ? "Recheck" : "Main"}
                                                                                </Badge>
                                                                                <span>{item.copies} copies @ BDT {formatBillCurrency(isRecheck ? item.recheckRate : item.mainRate)}</span>
                                                                            </div>
                                                                        </div>
                                                                        <div className="font-bold text-foreground tabular-nums whitespace-nowrap">
                                                                            BDT {formatBillCurrency(item.totalAmount)}
                                                                        </div>
                                                                    </div>
                                                                );
                                                            })}
                                                        </div>
                                                        <div className="flex items-center justify-between pt-1 border-t border-border/50 text-xs">
                                                            <span className="text-muted-foreground font-medium tabular-nums">Total ({teacherData.totalCopies} copies)</span>
                                                            <span className="font-bold text-primary tabular-nums">
                                                                BDT {formatBillCurrency(teacherData.totalAmount)}
                                                            </span>
                                                        </div>
                                                    </div>
                                                ))}
                                                <div className="p-3.5 bg-muted/60 flex items-center justify-between text-xs font-bold">
                                                    <span>GRAND TOTAL ({remunerationStats.totalCopies} copies)</span>
                                                    <span className="text-primary tabular-nums">BDT {formatBillCurrency(remunerationStats.totalAmount)}</span>
                                                </div>
                                            </div>

                                            {/* Desktop Remuneration Table */}
                                            <div className="hidden md:block w-full max-w-full overflow-x-auto">
                                                <Table className="w-full min-w-[880px]" containerClassName="w-full max-w-full overflow-x-auto border-0 rounded-none bg-transparent">
                                                    <TableHeader>
                                                        <TableRow className="hover:bg-transparent">
                                                            <TableHead className=" w-9 text-center px-1">Sl.</TableHead>
                                                            <TableHead className=" px-2 min-w-[130px]">Teacher Name</TableHead>
                                                            <TableHead className=" px-2 min-w-[100px]">Class &amp; Sec</TableHead>
                                                            <TableHead className=" px-2 min-w-[110px]">Subject</TableHead>
                                                            <TableHead className=" text-center px-1.5 w-16">Duty</TableHead>
                                                            <TableHead className=" text-center px-1.5 w-14">Copies</TableHead>
                                                            <TableHead className=" text-center px-1.5">Main Rate</TableHead>
                                                            <TableHead className=" text-right px-2">Main Amt</TableHead>
                                                            <TableHead className=" text-center px-1.5">Recheck Rate</TableHead>
                                                            <TableHead className=" text-right px-2">Recheck Amt</TableHead>
                                                            <TableHead className=" text-right px-2.5">Total Amount</TableHead>
                                                            <TableHead className=" text-center w-16 px-1">Slip</TableHead>
                                                        </TableRow>
                                                    </TableHeader>
                                                    <TableBody>
                                                        {teacherRemunerationList.map((teacherData, tIdx) => {
                                                            const rowCount = teacherData.items.length;
                                                            return (
                                                                <React.Fragment key={teacherData.teacherId}>
                                                                    {teacherData.items.map((item, itemIdx) => {
                                                                        const isFirst = itemIdx === 0;
                                                                        const isRecheck = item.dutyType === "recheck";
                                                                        return (
                                                                            <TableRow key={item.distId} className="hover:bg-muted/30">
                                                                                {isFirst && (
                                                                                    <TableCell
                                                                                        rowSpan={rowCount}
                                                                                        className="text-xs text-center font-sans tabular-nums text-muted-foreground align-middle border-r border-border/40 bg-background/30 font-semibold px-1 py-2"
                                                                                    >
                                                                                        {(tIdx + 1).toString().padStart(2, "0")}
                                                                                    </TableCell>
                                                                                )}
                                                                                {isFirst && (
                                                                                    <TableCell
                                                                                        rowSpan={rowCount}
                                                                                        className="text-xs font-bold text-foreground align-middle border-r border-border/40 bg-background/30 px-2 py-2"
                                                                                    >
                                                                                        {teacherData.teacherName}
                                                                                    </TableCell>
                                                                                )}
                                                                                <TableCell className="text-xs font-medium px-2 py-2">{item.className}</TableCell>
                                                                                <TableCell className="text-xs px-2 py-2">{item.subjectName}</TableCell>
                                                                                <TableCell className="text-xs text-center px-1.5 py-2">
                                                                                    <Badge variant={isRecheck ? "outline" : "secondary"} className={`text-[10px] px-1.5 py-0.5 font-semibold ${ isRecheck ? "bg-primary/10 text-primary border-primary/30" : "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300" }`} >
                                                                                        {isRecheck ? "Recheck" : "Main"}
                                                                                    </Badge>
                                                                                </TableCell>
                                                                                <TableCell className="text-xs text-center font-sans tabular-nums font-semibold px-1.5 py-2">
                                                                                    {item.copies}
                                                                                </TableCell>
                                                                                <TableCell className="text-xs text-center font-sans tabular-nums text-muted-foreground px-1.5 py-2">
                                                                                    {!isRecheck ? `BDT ${formatBillCurrency(item.mainRate)}` : "—"}
                                                                                </TableCell>
                                                                                <TableCell className="text-xs text-right font-sans tabular-nums font-semibold text-foreground px-2 py-2">
                                                                                    {!isRecheck ? `BDT ${formatBillCurrency(item.mainAmount)}` : "—"}
                                                                                </TableCell>
                                                                                <TableCell className="text-xs text-center font-sans tabular-nums text-muted-foreground px-1.5 py-2">
                                                                                    {isRecheck ? `BDT ${formatBillCurrency(item.recheckRate)}` : "—"}
                                                                                </TableCell>
                                                                                <TableCell className="text-xs text-right font-sans tabular-nums font-semibold text-primary px-2 py-2">
                                                                                    {isRecheck ? `BDT ${formatBillCurrency(item.recheckAmount)}` : "—"}
                                                                                </TableCell>
                                                                                <TableCell className="text-xs text-right font-sans tabular-nums font-bold text-foreground px-2.5 py-2 whitespace-nowrap">
                                                                                    BDT {formatBillCurrency(item.totalAmount)}
                                                                                </TableCell>
                                                                                {isFirst && (
                                                                                    <TableCell
                                                                                        rowSpan={rowCount}
                                                                                        className="text-xs text-center align-middle border-l border-border/40 bg-background/30 px-1 py-2"
                                                                                    >
                                                                                        <Button variant="ghost" size="sm" onClick={() => handlePrintTeacherVoucher(teacherData)}
 className="h-8 px-2 text-xs text-primary hover:bg-primary/10 gap-1 rounded-lg"
 title="Print Individual Teacher Bill Slip"
 >
                                                                                            <Printer className="h-3 w-3" /> Slip
                                                                                        </Button>
                                                                                    </TableCell>
                                                                                )}
                                                                            </TableRow>
                                                                        );
                                                                    })}
                                                                    {rowCount > 1 && (
                                                                        <TableRow className="bg-muted/40 font-semibold border-b border-border/80">
                                                                            <TableCell colSpan={5} className="text-xs text-right text-muted-foreground font-bold px-2 py-2">
                                                                                Subtotal ({teacherData.teacherName}):
                                                                            </TableCell>
                                                                            <TableCell className="text-xs text-center font-sans tabular-nums font-bold px-1.5 py-2">
                                                                                {teacherData.totalCopies}
                                                                            </TableCell>
                                                                            <TableCell className="text-xs text-center text-muted-foreground px-1.5 py-2">—</TableCell>
                                                                            <TableCell className="text-xs text-right font-sans tabular-nums font-semibold px-2 py-2">
                                                                                BDT {formatBillCurrency(teacherData.mainAmount)}
                                                                            </TableCell>
                                                                            <TableCell className="text-xs text-center text-muted-foreground px-1.5 py-2">—</TableCell>
                                                                            <TableCell className="text-xs text-right font-sans tabular-nums font-semibold text-primary px-2 py-2">
                                                                                BDT {formatBillCurrency(teacherData.recheckAmount)}
                                                                            </TableCell>
                                                                            <TableCell className="text-xs text-right font-sans tabular-nums font-bold text-emerald-600 dark:text-emerald-400 px-2.5 py-2 whitespace-nowrap">
                                                                                BDT {formatBillCurrency(teacherData.totalAmount)}
                                                                            </TableCell>
                                                                            <TableCell className="border-l border-border/40 bg-background/30 px-1 py-2"></TableCell>
                                                                        </TableRow>
                                                                    )}
                                                                </React.Fragment>
                                                            );
                                                        })}
                                                    </TableBody>
                                                    <TableFooter>
                                                        <TableRow className="bg-muted/70 font-semibold border-t-2 border-border text-foreground">
                                                            <TableCell colSpan={5} className="text-xs font-semibold text-right px-2 py-2.5">
                                                                GRAND TOTAL
                                                            </TableCell>
                                                            <TableCell className="text-xs font-semibold text-center font-sans tabular-nums px-1.5 py-2.5">
                                                                {remunerationStats.totalCopies}
                                                            </TableCell>
                                                            <TableCell className="text-xs font-medium text-center font-sans text-[10px] px-1.5 py-2.5">
                                                                Class-wise
                                                            </TableCell>
                                                            <TableCell className="text-xs font-semibold text-right font-sans tabular-nums px-2 py-2.5">
                                                                BDT {formatBillCurrency(remunerationStats.totalMainAmount)}
                                                            </TableCell>
                                                            <TableCell className="text-xs font-medium text-center font-sans text-[10px] px-1.5 py-2.5">
                                                                Class-wise
                                                            </TableCell>
                                                            <TableCell className="text-xs font-semibold text-right font-sans tabular-nums text-primary px-2 py-2.5">
                                                                BDT {formatBillCurrency(remunerationStats.totalRecheckAmount)}
                                                            </TableCell>
                                                            <TableCell className="text-xs font-semibold text-right font-sans tabular-nums text-emerald-700 dark:text-emerald-400 px-2.5 py-2.5 whitespace-nowrap" style={{ fontSize: "13px" }}>
                                                                BDT {formatBillCurrency(remunerationStats.totalAmount)}
                                                            </TableCell>
                                                            <TableCell className="border-l border-border/40 bg-background/30 px-1 py-2.5"></TableCell>
                                                        </TableRow>
                                                    </TableFooter>
                                                </Table>
                                            </div>
                                        </>
                                    )}
                                </CardContent>
                            </Card>
                        </>
                    )}
                </>
            )}

            {/* Class Rates Configuration Modal */}
            <Dialog open={classRatesModalOpen} onOpenChange={setClassRatesModalOpen}>
                <DialogContent className="sm:max-w-2xl p-6 border-border">
                    <DialogHeader>
                        <div className="flex items-center justify-between">
                            <DialogTitle className="text-base font-bold text-foreground flex items-center gap-2">
                                <SlidersHorizontal className="h-4 w-4 text-primary" />
                                Class-Wise Checking &amp; Recheck Rates (BDT)
                            </DialogTitle>
                            <Button variant="outline" size="sm" onClick={handleApplyPresetInTab} className="h-10 sm:h-8 text-xs px-2.5 border-dashed border-primary/50 text-primary hover:bg-primary/5" >
                                Apply Standard Preset
                            </Button>
                        </div>
                    </DialogHeader>
                    <div className="py-3 space-y-3">
                        <p className="text-xs text-muted-foreground">
                            Set evaluation fee and rechecking fee per script for each class.
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[340px] overflow-y-auto pr-1">
                            {classes.map((cls) => (
                                <div key={cls.id} className="p-3 rounded-lg bg-muted/60 border border-border/70 space-y-2">
                                    <div className="flex items-center justify-between">
                                        <Label className="text-xs font-bold text-foreground">{cls.name}</Label>
                                    </div>
                                    <div className="grid grid-cols-2 gap-2">
                                        <div className="space-y-1">
                                            <span className="text-[10px] font-semibold text-muted-foreground block">Main Checking</span>
                                            <div className="relative">
                                                <span className="absolute left-2 top-1/2 -translate-y-1/2 text-muted-foreground font-bold text-[10px]">BDT</span>
                                                <Input type="number" min="0" step="0.5" value={editingClassRates[cls.id] ?? "0"} onChange={(e) => setEditingClassRates(prev => ({ ...prev, [cls.id]: e.target.value }))}
 className="pl-8 h-10 sm:h-8 bg-card border-border/80 text-xs font-sans tabular-nums font-bold text-right"
 />
                                            </div>
                                        </div>
                                        <div className="space-y-1">
                                            <span className="text-[10px] font-semibold text-primary block">Recheck</span>
                                            <div className="relative">
                                                <span className="absolute left-2 top-1/2 -translate-y-1/2 text-muted-foreground font-bold text-[10px]">BDT</span>
                                                <Input type="number" min="0" step="0.5" value={editingClassRecheckRates[cls.id] ?? "0"} onChange={(e) => setEditingClassRecheckRates(prev => ({ ...prev, [cls.id]: e.target.value }))}
 className="pl-8 h-10 sm:h-8 bg-card border-border/80 text-xs font-sans tabular-nums font-bold text-right text-primary"
 />
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                    <DialogFooter className="pt-2">
                        <Button variant="outline" onClick={() => setClassRatesModalOpen(false)}
 className="px-4 h-10 border-border text-xs"
 >
                            Cancel
                        </Button>
                        <Button onClick={handleSaveClassRatesFromTab} disabled={savingClassRates} className=" px-4 h-10 bg-primary text-primary-foreground text-xs" >
                            {savingClassRates ? "Saving..." : "Save Class Rates"}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* Add/Edit Dialog */}
            <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
                <DialogContent className="sm:max-w-lg ">
                    <DialogHeader>
                        <DialogTitle>{editingId ? "Edit Distribution" : "Add Paper Distribution"}</DialogTitle>
                    </DialogHeader>
                    <div className="grid gap-4 py-2">
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                            <div className="space-y-2">
                                <Label className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Class *</Label>
                                <Select value={form.class_id} onValueChange={v => handleFormChange("class_id", v)} disabled={isFieldDisabled}>
                                    <SelectTrigger className="h-10 ">
                                        <SelectValue placeholder="Select Class" />
                                    </SelectTrigger>
                                    <SelectContent className="rounded-lg">
                                        {classes.map(c => (
                                            <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                            <div className="space-y-2">
                                <Label className="text-xs font-bold text-muted-foreground uppercase tracking-wider">
                                    Section {filteredSections.length > 0 && "*"}
                                </Label>
                                <Select value={form.section_id} onValueChange={v => handleFormChange("section_id", v)} disabled={isFieldDisabled || !form.class_id || filteredSections.length === 0}>
                                    <SelectTrigger className="h-10 ">
                                        <SelectValue placeholder={filteredSections.length === 0 ? "No Sections" : "Select Section"} />
                                    </SelectTrigger>
                                    <SelectContent className="rounded-lg">
                                        {filteredSections.map(s => (
                                            <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                            <div className="space-y-2">
                                <Label className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Subject *</Label>
                                <Select value={form.subject_id} onValueChange={v => handleFormChange("subject_id", v)} disabled={isFieldDisabled || !form.class_id}>
                                    <SelectTrigger className="h-10 ">
                                        <SelectValue placeholder="Select Subject" />
                                    </SelectTrigger>
                                    <SelectContent className="rounded-lg">
                                        {filteredSubjects.map(s => (
                                            <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div className="space-y-2">
                                <Label className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Examiner Teacher *</Label>
                                <Select value={form.teacher_id} onValueChange={v => handleFormChange("teacher_id", v)}>
                                    <SelectTrigger className="h-10 ">
                                        <SelectValue placeholder="Select Examiner" />
                                    </SelectTrigger>
                                    <SelectContent className="rounded-lg">
                                        {teachers.map(t => (
                                            <SelectItem key={t.id} value={t.id}>{t.name} — {t.designation}</SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>

                            <div className="space-y-2">
                                <div className="flex items-center justify-between">
                                    <Label className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Recheck Teacher</Label>
                                    <span className="text-[10px] text-muted-foreground font-medium">(Optional)</span>
                                </div>
                                <Select 
                                    value={form.recheck_teacher_id || "_none"} 
                                    onValueChange={v => handleFormChange("recheck_teacher_id", v === "_none" ? "" : v)}
                                >
                                    <SelectTrigger className="h-10 ">
                                        <SelectValue placeholder="Select Rechecker (Optional)" />
                                    </SelectTrigger>
                                    <SelectContent className="rounded-lg">
                                        <SelectItem value="_none">None (No Rechecker)</SelectItem>
                                        {teachers.map(t => (
                                            <SelectItem key={t.id} value={t.id}>{t.name} — {t.designation}</SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div className="space-y-2">
                                <Label className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Copies *</Label>
                                <Input type="number" min="1" value={form.total_copies} onChange={e => handleFormChange("total_copies", e.target.value)}
 className="h-10 "
 placeholder="e.g. 40"
 />
                            </div>
                            <div className="space-y-2">
                                <Label className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Received from Hall</Label>
                                <Input type="date" value={form.date_received_from_hall} onChange={e => handleFormChange("date_received_from_hall", e.target.value)}
 className="h-10 "
 />
                            </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div className="space-y-2">
                                <Label className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Date Given *</Label>
                                <Input type="date" value={form.date_given} onChange={e => handleFormChange("date_given", e.target.value)}
 className="h-10 "
 />
                            </div>
                            <div className="space-y-2">
                                <Label className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Date Returned</Label>
                                <Input type="date" value={form.date_returned} onChange={e => handleFormChange("date_returned", e.target.value)}
 className="h-10 "
 />
                            </div>
                        </div>

                        <div className="space-y-2">
                            <Label className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Remarks</Label>
                            <Input value={form.notes} onChange={e => handleFormChange("notes", e.target.value)}
 className="h-10 "
 placeholder="Any notes..."
 />
                        </div>
                    </div>
                    <DialogFooter>
                        <DialogClose asChild>
                            <Button variant="outline">Cancel</Button>
                        </DialogClose>
                        <Button onClick={handleSave} disabled={saving}>
                            {saving ? "Saving..." : editingId ? "Update" : "Add"}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* Delete Confirmation Dialog */}
            <Dialog open={deleteConfirmOpen} onOpenChange={setDeleteConfirmOpen}>
                <DialogContent className="sm:max-w-[400px] p-6 border-border">
                    <DialogHeader>
                        <DialogTitle className="text-lg font-bold text-foreground">Confirm Delete</DialogTitle>
                    </DialogHeader>
                    <div className="py-4">
                        <p className="text-sm text-muted-foreground leading-relaxed">
                            Are you sure you want to delete this paper distribution? This action cannot be undone.
                        </p>
                    </div>
                    <DialogFooter className="pt-2">
                        <Button variant="outline" onClick={() => {
 setDeleteConfirmOpen(false);
 setIdToDelete(null);
 }}
 className="rounded-lg px-4 h-10 border-border "
 >
                            Cancel
                        </Button>
                        <Button variant="destructive" onClick={handleDelete} disabled={saving} className=" px-4 h-10 bg-destructive hover:bg-destructive/90 text-destructive-foreground " >
                            {saving ? "Deleting..." : "Delete"}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    );
}
