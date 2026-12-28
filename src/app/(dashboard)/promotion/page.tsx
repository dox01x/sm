"use client";

import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import type { PostgrestError } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";
import { fetchAllPages } from "@/lib/supabase/fetch-all";
import { csvRow } from "@/lib/csv";
import { compareStudentRoll } from "@/lib/class-normalization";
import { SCHOOL_INFO_COLUMNS, PROMOTION_LOG_COLUMNS, EXAM_COLUMNS, EXAM_SUBJECT_CONFIG_COLUMNS, EXAM_SUBJECT_CONFIG_LEGACY_COLUMNS } from "@/lib/supabase/select-columns";
import { invalidateMasterCache } from "@/lib/cache/master-data-cache";
import { resolveEffectiveExamSubjectMarks } from "@/lib/academic-calculator";
import { formatDhakaDate } from "@/lib/date-utils";
import {
    computeAdjustedPromotionPreview,
    type PromotionPreviewPayload,
} from "@/lib/promotion/preview-calculator";
import type { Exam, ExamSubjectConfig } from "@/lib/database.types";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PageHeader } from "@/components/layout/page-header";
import { toast } from "sonner";
import { ArrowUpCircle, CheckCircle2, AlertTriangle, Users, Archive, GraduationCap, ArrowLeft, ArrowRight, RotateCcw, Download, Shield, Loader2, ChevronDown, ChevronRight, Info, Clock, Search, PauseCircle } from "lucide-react";

/* ────── Types ────── */
type PreviewData = PromotionPreviewPayload;
type PromotionResult = {
    promoted: number; archived: number; new_examinee: number; held_back?: number;
    academic_year_from: string; academic_year_to: string; promotion_log_id: string;
};
type FailingStudent = {
    id: string; name: string; roll: string;
    className: string; failedCount: number;
};
type TransitionStudent = {
    id: string; name: string; roll: string; gender: string | null;
};
type UndoTarget = {
    id: string;
    academic_year_from: string;
    academic_year_to: string;
    total_affected: number;
};

const STEPS = ["Configure", "Preview", "Confirm", "Report"];

export default function PromotionPage() {
    const supabase = useMemo(() => createClient(), []);
    const [step, setStep] = useState(0);
    const [schoolInfo, setSchoolInfo] = useState<{
        current_academic_year: string; last_promotion_year: string;
    }>({ current_academic_year: "", last_promotion_year: "" });
    const [targetYear, setTargetYear] = useState("");
    const [preview, setPreview] = useState<PreviewData | null>(null);
    const [loadingPreview, setLoadingPreview] = useState(false);
    const [confirmText, setConfirmText] = useState("");
    const [promoting, setPromoting] = useState(false);
    const [result, setResult] = useState<PromotionResult | null>(null);
    const [undoing, setUndoing] = useState(false);
    const [undone, setUndone] = useState(false);
    const [confirmUndoLog, setConfirmUndoLog] = useState<UndoTarget | null>(null);
    const undoInFlightRef = useRef(false);
    const [recentLogs, setRecentLogs] = useState<Array<{
        id: string; academic_year_from: string; academic_year_to: string;
        promoted_count: number; archived_count: number; examinee_count: number;
        performed_at: string; is_undone: boolean;
    }>>([]);
    const [promotionCheckEnabled, setPromotionCheckEnabled] = useState(true);
    const [checkingEligibility, setCheckingEligibility] = useState(false);
    const [failingStudents, setFailingStudents] = useState<FailingStudent[]>([]);
    const [failingSearch, setFailingSearch] = useState("");
    const [failingClassFilter, setFailingClassFilter] = useState("all");
    const [holdbackIds, setHoldbackIds] = useState<Set<string>>(() => new Set());
    const [expandedTransitions, setExpandedTransitions] = useState<Set<string>>(() => new Set());
    const [transitionStudentsByKey, setTransitionStudentsByKey] = useState<Record<string, TransitionStudent[]>>({});
    const [loadingTransitionKeys, setLoadingTransitionKeys] = useState<Set<string>>(() => new Set());
    const [loadError, setLoadError] = useState<string | null>(null);

    const toggleHoldbackStudent = useCallback((studentId: string) => {
        setHoldbackIds((prev) => {
            const next = new Set(prev);
            if (next.has(studentId)) next.delete(studentId);
            else next.add(studentId);
            return next;
        });
    }, []);

    const runEligibilityCheck = useCallback(async (year: string) => {
        if (!year) return;
        setCheckingEligibility(true);
        try {
            interface EligibilityMarkRow {
                id: string;
                student_id: string;
                exam_id: string;
                subject_id: string;
                theory: number | null;
                mcq: number | null;
                practical: number | null;
                total: number | null;
                subjects: {
                    full_marks: number;
                    pass_marks: number;
                    is_optional?: boolean | null;
                } | null;
            }
            interface EligibilityStudentRow {
                id: string;
                name: string;
                roll: string;
                classes: { name: string } | null;
            }

            // Fetch finalized annual/semester results first (which already incorporate MCT+Semester,
            // Board Standard pairing, separate CQ/MCQ/Practical pass, optional subjects, and absent/expelled),
            // falling back to raw marks only for students with no finalized result rows yet.
            const [finalResultsRes, termResultsRes, marksRes, examsRes, configsRes] = await Promise.all([
                fetchAllPages<{ student_id: string; grade: string | null }>((from, to) =>
                    supabase
                        .from("final_results")
                        .select("student_id, grade")
                        .eq("academic_year", year)
                        .order("id", { ascending: true })
                        .range(from, to) as unknown as PromiseLike<{
                        data: { student_id: string; grade: string | null }[] | null;
                        error: PostgrestError | null;
                    }>
                ),
                fetchAllPages<{ student_id: string; exam_id: string; grade: string | null }>((from, to) =>
                    supabase
                        .from("results")
                        .select("student_id, exam_id, grade")
                        .eq("academic_year", year)
                        .order("id", { ascending: true })
                        .range(from, to) as unknown as PromiseLike<{
                        data: { student_id: string; exam_id: string; grade: string | null }[] | null;
                        error: PostgrestError | null;
                    }>
                ),
                fetchAllPages<EligibilityMarkRow>((from, to) =>
                    supabase
                        .from("marks")
                        .select("id, student_id, exam_id, subject_id, theory, mcq, practical, total, subjects(full_marks, pass_marks, is_optional)")
                        .eq("academic_year", year)
                        .order("id", { ascending: true })
                        .range(from, to) as unknown as PromiseLike<{
                        data: EligibilityMarkRow[] | null;
                        error: PostgrestError | null;
                    }>
                ),
                supabase.from("exams").select(EXAM_COLUMNS),
                (async () => {
                    const primary = await fetchAllPages<ExamSubjectConfig>((from, to) =>
                        supabase
                            .from("exam_subject_config")
                            .select(EXAM_SUBJECT_CONFIG_COLUMNS)
                            .order("id", { ascending: true })
                            .range(from, to) as unknown as PromiseLike<{
                            data: ExamSubjectConfig[] | null;
                            error: PostgrestError | null;
                        }>
                    );
                    if (!primary.error) return primary;
                    return fetchAllPages<ExamSubjectConfig>((from, to) =>
                        supabase
                            .from("exam_subject_config")
                            .select(EXAM_SUBJECT_CONFIG_LEGACY_COLUMNS)
                            .order("id", { ascending: true })
                            .range(from, to) as unknown as PromiseLike<{
                            data: ExamSubjectConfig[] | null;
                            error: PostgrestError | null;
                        }>
                    );
                })(),
            ]);
            if (marksRes.error) throw marksRes.error;
            if (examsRes.error) throw examsRes.error;
            if (configsRes.error) throw configsRes.error;
            const marks = marksRes.data || [];
            const examMap = new Map<string, Exam>(((examsRes.data || []) as Exam[]).map((e) => [e.id, e]));
            const configMap = new Map<string, ExamSubjectConfig>(
                ((configsRes.data || []) as ExamSubjectConfig[]).map((c) => [`${c.exam_id}:${c.subject_id}`, c])
            );

            // Track unique failed indicators per student
            const failedSubjectsByStudent = new Map<string, Set<string>>();
            const resolvedViaFinalizedResults = new Set<string>();

            // Priority 1: Official finalized Annual Final Results (authoritative for promotion)
            if (!finalResultsRes.error && (finalResultsRes.data || []).length > 0) {
                for (const fr of finalResultsRes.data || []) {
                    if (!fr.student_id) continue;
                    resolvedViaFinalizedResults.add(fr.student_id);
                    if ((fr.grade || "").trim().toUpperCase() === "F") {
                        failedSubjectsByStudent.set(fr.student_id, new Set(["annual_final"]));
                    }
                }
            }

            // Priority 2: Official finalized Semester Results (latest term per student) for students without Final Result yet
            if (!termResultsRes.error && (termResultsRes.data || []).length > 0) {
                const latestSemResultByStudent = new Map<string, { term: number; grade: string }>();
                for (const tr of termResultsRes.data || []) {
                    if (!tr.student_id || resolvedViaFinalizedResults.has(tr.student_id)) continue;
                    const ex = examMap.get(tr.exam_id);
                    if (!ex || ex.exam_type !== "semester") continue;
                    const termNum = ex.term ?? 0;
                    const prev = latestSemResultByStudent.get(tr.student_id);
                    if (!prev || termNum >= prev.term) {
                        latestSemResultByStudent.set(tr.student_id, {
                            term: termNum,
                            grade: (tr.grade || "").trim().toUpperCase(),
                        });
                    }
                }
                for (const [studentId, info] of latestSemResultByStudent) {
                    resolvedViaFinalizedResults.add(studentId);
                    if (info.grade === "F") {
                        failedSubjectsByStudent.set(studentId, new Set([`term_${info.term}`]));
                    }
                }
            }

            // Priority 3: Raw marks fallback ONLY for students with no finalized results yet
            if (marks.length > 0) {
                const marksByStudent = new Map<string, EligibilityMarkRow[]>();
                for (const m of marks) {
                    if (resolvedViaFinalizedResults.has(m.student_id)) continue;
                    const list = marksByStudent.get(m.student_id);
                    if (list) list.push(m);
                    else marksByStudent.set(m.student_id, [m]);
                }

                for (const [studentId, studentMarks] of marksByStudent) {
                    const semesterMarks = studentMarks.filter((m) => examMap.get(m.exam_id)?.exam_type === "semester");
                    const marksToEvaluate = semesterMarks.length > 0 ? semesterMarks : studentMarks;
                    for (const m of marksToEvaluate) {
                        if (m.total === null) continue;
                        if (m.subjects?.is_optional) continue;
                        const examObj = examMap.get(m.exam_id) || null;
                        const cfgObj = configMap.get(`${m.exam_id}:${m.subject_id}`) || null;
                        const rawFullMarks = Number(m.subjects?.full_marks ?? 0);
                        const rawPassMarks = Number(m.subjects?.pass_marks ?? 0);
                        if (rawFullMarks <= 0 && !(cfgObj && Number(cfgObj.full_marks) > 0)) {
                            continue;
                        }
                        const effective = resolveEffectiveExamSubjectMarks({
                            subject: {
                                full_marks: rawFullMarks,
                                pass_marks: rawPassMarks,
                            },
                            exam: examObj,
                            examConfig: cfgObj,
                            isCombinedWithMct: false,
                            applyWeight: false,
                        });
                        if (Number(m.total) < effective.passMarks) {
                            let set = failedSubjectsByStudent.get(studentId);
                            if (!set) {
                                set = new Set<string>();
                                failedSubjectsByStudent.set(studentId, set);
                            }
                            set.add(m.subject_id);
                        }
                    }
                }
            }

            if (failedSubjectsByStudent.size > 0) {

                const studentIds = Array.from(failedSubjectsByStudent.keys());
                if (studentIds.length > 0) {
                    const studentsData: EligibilityStudentRow[] = [];
                    const STUDENT_CHUNK_SIZE = 200;

                    // Fetch student profiles and class details in chunked paginated queries
                    for (let i = 0; i < studentIds.length; i += STUDENT_CHUNK_SIZE) {
                        const chunk = studentIds.slice(i, i + STUDENT_CHUNK_SIZE);
                        const { data: chunkStudents, error: stdErr } = await fetchAllPages<EligibilityStudentRow>((from, to) =>
                            supabase
                                .from("students")
                                .select("id, name, roll, classes ( name )")
                                .in("id", chunk)
                                .order("id", { ascending: true })
                                .range(from, to) as unknown as PromiseLike<{
                                data: EligibilityStudentRow[] | null;
                                error: PostgrestError | null;
                            }>
                        );
                        if (stdErr) throw stdErr;
                        if (chunkStudents) studentsData.push(...chunkStudents);
                    }

                    const mapped = studentsData.map((s) => ({
                        id: s.id,
                        name: s.name,
                        roll: s.roll,
                        className: s.classes?.name || "N/A",
                        failedCount: failedSubjectsByStudent.get(s.id)?.size || 0
                    }));
                    setFailingStudents(mapped);
                } else {
                    setFailingStudents([]);
                }
            } else {
                setFailingStudents([]);
            }
        } catch (err) {
            console.error("Failed to run promotion eligibility check:", err);
            toast.error("Could not check promotion rules.");
        } finally {
            setCheckingEligibility(false);
        }
    }, [supabase]);

    const loadInitialState = useCallback(async () => {
        setLoadError(null);
        const [schoolRes, logsRes] = await Promise.all([
            supabase.from("school_info").select(SCHOOL_INFO_COLUMNS).limit(1).maybeSingle(),
            supabase.from("promotion_logs").select(PROMOTION_LOG_COLUMNS).order("performed_at", { ascending: false }).limit(5),
        ]);
        if (schoolRes.error) {
            const msg = `Failed to load institution settings: ${schoolRes.error.message}`;
            setLoadError(msg);
            toast.error(msg);
        } else if (schoolRes.data) {
            const yr = schoolRes.data.current_academic_year || String(new Date().getFullYear());
            setSchoolInfo({ current_academic_year: yr, last_promotion_year: schoolRes.data.last_promotion_year || "" });
            setTargetYear(String(Number(yr) + 1));

            // Read and run pre-flight check if enabled (guard malformed JSON in localStorage)
            let isEnabled = true;
            try {
                const pCheck = localStorage.getItem("promotion_check_enabled");
                if (pCheck !== null) {
                    const parsed = JSON.parse(pCheck);
                    isEnabled = typeof parsed === "boolean" ? parsed : true;
                }
            } catch {
                isEnabled = true;
            }
            setPromotionCheckEnabled(isEnabled);
            if (isEnabled) {
                void runEligibilityCheck(yr);
            }
        }
        if (logsRes.error) {
            const msg = `Failed to load promotion logs: ${logsRes.error.message}`;
            setLoadError((prev) => (prev ? `${prev} ${msg}` : msg));
            toast.error(msg);
        } else if (logsRes.data) {
            setRecentLogs(logsRes.data as typeof recentLogs);
        }
    }, [runEligibilityCheck, supabase]);

    useEffect(() => {
        void loadInitialState();
    }, [loadInitialState]);

    const currentYear = new Date().getFullYear();

    const loadPreview = useCallback(async () => {
        setLoadingPreview(true);
        try {
            const res = await fetch("/api/promotion/preview");
            if (!res.ok) {
                let errMsg = `Preview failed (${res.status})`;
                try {
                    const errJson = (await res.json()) as { error?: string };
                    if (errJson?.error) errMsg = errJson.error;
                } catch { /* non-JSON */ }
                toast.error(errMsg);
                return;
            }
            const json = await res.json();
            if (!json.success) { toast.error(json.error || "Preview failed"); return; }
            setPreview(json.data as PreviewData);
            setExpandedTransitions(new Set());
            setTransitionStudentsByKey({});
            setStep(1);
        } catch { toast.error("Failed to load preview"); } finally { setLoadingPreview(false); }
    }, []);

    const toggleTransitionExpand = useCallback(async (fromClass: string, fromSection: string) => {
        const key = `${fromClass}::${fromSection}`;
        const shouldExpand = !expandedTransitions.has(key);
        setExpandedTransitions((prev) => {
            const next = new Set(prev);
            if (shouldExpand) {
                next.add(key);
            } else {
                next.delete(key);
            }
            return next;
        });

        if (!shouldExpand || transitionStudentsByKey[key] !== undefined || !preview?.student_locations) {
            return;
        }

        const matchingIds = Object.entries(preview.student_locations)
            .filter(([, loc]) => loc.from_class === fromClass && loc.from_section === fromSection)
            .map(([id]) => id);

        if (matchingIds.length === 0) {
            setTransitionStudentsByKey((prev) => ({ ...prev, [key]: [] }));
            return;
        }

        setLoadingTransitionKeys((prev) => {
            const next = new Set(prev);
            next.add(key);
            return next;
        });

        try {
            const fetched: TransitionStudent[] = [];
            const CHUNK_SIZE = 200;
            for (let i = 0; i < matchingIds.length; i += CHUNK_SIZE) {
                const chunk = matchingIds.slice(i, i + CHUNK_SIZE);
                const { data, error } = await supabase
                    .from("students")
                    .select("id, name, roll, gender")
                    .in("id", chunk);
                if (error) throw error;
                if (data) {
                    fetched.push(...(data as TransitionStudent[]));
                }
            }
            fetched.sort((a, b) => compareStudentRoll(a.roll, b.roll));
            setTransitionStudentsByKey((prev) => ({ ...prev, [key]: fetched }));
        } catch (err) {
            console.error("Failed to load class students for promotion preview:", err);
            toast.error("Failed to load students for this class.");
        } finally {
            setLoadingTransitionKeys((prev) => {
                const next = new Set(prev);
                next.delete(key);
                return next;
            });
        }
    }, [expandedTransitions, preview, supabase, transitionStudentsByKey]);

    const executePromotion = useCallback(async () => {
        setPromoting(true);
        try {
            const res = await fetch("/api/promotion/yearly", {
                method: "POST", headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    target_academic_year: targetYear,
                    holdback_student_ids: Array.from(holdbackIds),
                }),
            });
            if (!res.ok) {
                let errMsg = `Promotion failed (${res.status})`;
                try {
                    const errJson = (await res.json()) as { error?: string };
                    if (errJson?.error) errMsg = errJson.error;
                } catch { /* non-JSON */ }
                toast.error(errMsg);
                return;
            }
            const json = await res.json();
            if (!json.success) { toast.error(json.error || "Promotion failed"); return; }
            invalidateMasterCache();
            setResult(json.data as PromotionResult);
            setStep(3);
            toast.success("Promotion completed successfully.");
            const { data: refreshedLogs } = await supabase
                .from("promotion_logs")
                .select(PROMOTION_LOG_COLUMNS)
                .order("performed_at", { ascending: false })
                .limit(5);
            if (refreshedLogs) {
                setRecentLogs(refreshedLogs as typeof recentLogs);
            }
        } catch { toast.error("Promotion failed"); } finally { setPromoting(false); }
    }, [targetYear, holdbackIds, supabase]);

    const handleUndo = useCallback(async (logId: string) => {
        undoInFlightRef.current = true;
        setUndoing(true);
        try {
            const res = await fetch("/api/promotion/undo", {
                method: "POST", headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ promotion_log_id: logId }),
            });
            if (!res.ok) {
                let errMsg = `Undo failed (${res.status})`;
                try {
                    const errJson = (await res.json()) as { error?: string };
                    if (errJson?.error) errMsg = errJson.error;
                } catch { /* non-JSON */ }
                toast.error(errMsg);
                return;
            }
            const json = await res.json();
            if (!json.success) { toast.error(json.error || "Undo failed"); return; }
            invalidateMasterCache();
            setUndone(true);
            toast.success(`Promotion undone. Restored to year ${json.data.academic_year_restored}`);
            const { data: refreshedLogs } = await supabase
                .from("promotion_logs")
                .select(PROMOTION_LOG_COLUMNS)
                .order("performed_at", { ascending: false })
                .limit(5);
            if (refreshedLogs) {
                setRecentLogs(refreshedLogs as typeof recentLogs);
            }
            if (json.data?.academic_year_restored) {
                setSchoolInfo((prev) => ({
                    ...prev,
                    current_academic_year: String(json.data.academic_year_restored),
                }));
            }
        } catch {
            toast.error("Undo failed");
        } finally {
            undoInFlightRef.current = false;
            setUndoing(false);
            setConfirmUndoLog(null);
        }
    }, [supabase]);

    const failingCountById = useMemo(
        () => new Map(failingStudents.map((s) => [s.id, s.failedCount])),
        [failingStudents]
    );

    const adjustedPreview = useMemo(() => {
        if (!preview) return null;
        return computeAdjustedPromotionPreview(preview, holdbackIds);
    }, [preview, holdbackIds]);

    const failingClassOptions = useMemo(() => {
        const set = new Set<string>();
        for (const s of failingStudents) {
            if (s.className) set.add(s.className);
        }
        return Array.from(set);
    }, [failingStudents]);

    const filteredFailingStudents = useMemo(() => {
        const q = failingSearch.trim().toLowerCase();
        return failingStudents.filter((s) => {
            if (failingClassFilter !== "all" && s.className !== failingClassFilter) return false;
            if (!q) return true;
            return (
                s.name.toLowerCase().includes(q) ||
                (s.roll || "").toLowerCase().includes(q) ||
                s.className.toLowerCase().includes(q)
            );
        });
    }, [failingStudents, failingClassFilter, failingSearch]);

    const downloadCSV = useCallback(() => {
        if (!adjustedPreview) return;
        const rows = [["From Class", "From Section", "To Class", "To Section", "Students To Promote", "Held Back"]];
        for (const t of adjustedPreview.transitions) {
            rows.push([
                t.from_class,
                t.from_section,
                t.to_class,
                t.to_section || (t.gender_split ? "Boys/Girls" : ""),
                String(t.total_students),
                String(t.held_back_count ?? 0),
            ]);
        }
        const csv = rows.map((r) => csvRow([r[0], r[1], r[2], r[3], r[4], r[5]])).join("\n");
        const blob = new Blob([csv], { type: "text/csv" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a"); a.href = url; a.download = `promotion_report_${targetYear}.csv`; a.click();
        URL.revokeObjectURL(url);
    }, [adjustedPreview, targetYear]);

    return (
        <div className="space-y-6">
            <PageHeader icon={ArrowUpCircle} title="Student Promotion" />

            {loadError && (
                <div
                    role="alert"
                    className="rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                    <div className="flex items-start sm:items-center gap-2.5 text-sm text-destructive">
                        <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 sm:mt-0" />
                        <span>{loadError}</span>
                    </div>
                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => void loadInitialState()}
                        className="shrink-0"
                    >
                        <RotateCcw size={14} className="mr-1.5" />
                        Retry
                    </Button>
                </div>
            )}

            {/* Stepper */}
            <div className="flex items-center gap-1 overflow-x-auto pb-2">
                {STEPS.map((s, i) => (
                    <div key={s} className="flex items-center">
                        <div className={`flex items-center gap-2 px-3 py-2 rounded-md text-xs font-semibold transition-colors ${i === step ? "bg-primary text-primary-foreground" : i < step ? "bg-[var(--surface-sunken)] text-foreground border border-border" : "bg-transparent text-muted-foreground"}`}>
                            <div className={`h-5 w-5 rounded-full flex items-center justify-center text-[13px] font-semibold ${i === step ? "bg-primary-foreground/15 text-primary-foreground" : i < step ? "text-primary" : "text-muted-foreground"}`}>
                                {i < step ? <CheckCircle2 size={14} strokeWidth={2} /> : i + 1}
                            </div>
                            <span className="hidden sm:inline">{s}</span>
                        </div>
                        {i < STEPS.length - 1 && <ChevronRight size={14} strokeWidth={1.5} className="text-muted-foreground/40 mx-1 shrink-0" />}
                    </div>
                ))}
            </div>

            {/* ─── STEP 0: Configure ─── */}
            {step === 0 && (
                <div className="space-y-4">
                    {currentYear.toString() !== schoolInfo.current_academic_year && schoolInfo.current_academic_year && (
                        <Card className="border border-[var(--danger-border)] bg-[var(--danger-bg)]">
                            <CardContent className="py-4 flex items-start gap-3">
                                <AlertTriangle size={20} strokeWidth={2} className="text-[var(--danger-text)] mt-0.5 shrink-0" />
                                <div>
                                    <p className="text-sm font-semibold text-[var(--danger-text)] tracking-tight">Promotion Required</p>
                                    <p className="text-xs text-[var(--danger-text)]/85 mt-1 font-medium">Current calendar year ({currentYear}) does not match the academic year ({schoolInfo.current_academic_year}). Please run the promotion.</p>
                                </div>
                            </CardContent>
                        </Card>
                    )}

                    {currentYear.toString() === schoolInfo.current_academic_year && schoolInfo.current_academic_year && (
                        <div className="inline-flex items-center gap-2 bg-surface-sunken px-3 py-2 rounded-lg">
                            <CheckCircle2 size={16} strokeWidth={2} className="text-muted-foreground" />
                            <p className="text-xs font-semibold text-muted-foreground tracking-tight">Calendar year and active academic year are in sync ({currentYear}). Everything is up to date.</p>
                        </div>
                    )}

                    <Card className="border border-border bg-card">
                        <CardHeader><CardTitle className="text-base flex items-center gap-2 font-semibold tracking-tight text-foreground"><Info size={18} strokeWidth={2} className="text-muted-foreground" />Current Status</CardTitle></CardHeader>
                        <CardContent>
                            <div className="grid gap-3 md:grid-cols-3">
                                <div className="rounded-lg p-4 bg-surface-sunken">
                                    <p className="text-[13px] text-muted-foreground font-semibold mb-1">Calendar Year</p>
                                    <p className="text-xl font-semibold text-foreground">{currentYear}</p>
                                    <p className="text-xs text-muted-foreground mt-0.5">Calendar year</p>
                                </div>
                                <div className={`rounded-lg border p-4 ${currentYear.toString() === schoolInfo.current_academic_year ? 'bg-surface-sunken border-border' : 'bg-[var(--danger-bg)] border-[var(--danger-border)]'}`}>
                                    <p className={`text-[13px] font-semibold mb-1 ${currentYear.toString() === schoolInfo.current_academic_year ? 'text-muted-foreground' : 'text-[var(--danger-text)]'}`}>Active Academic Year</p>
                                    <p className={`text-xl font-semibold ${currentYear.toString() === schoolInfo.current_academic_year ? 'text-foreground' : 'text-[var(--danger-text)]'}`}>{schoolInfo.current_academic_year || "Not set"}</p>
                                    <p className={`text-xs mt-0.5 ${currentYear.toString() === schoolInfo.current_academic_year ? 'text-muted-foreground' : 'text-[var(--danger-text)]/80'}`}>Active academic year in system</p>
                                </div>
                                <div className="rounded-lg p-4 bg-surface-sunken">
                                    <p className="text-[13px] text-muted-foreground font-semibold mb-1">Next Year</p>
                                    <p className="text-xl font-semibold text-foreground">{targetYear}</p>
                                    <p className="text-xs text-muted-foreground mt-0.5">Year after promotion</p>
                                </div>
                            </div>
                        </CardContent>
                    </Card>

                    {promotionCheckEnabled && checkingEligibility && (
                        <Card className="border border-border bg-card">
                            <CardContent className="py-4 flex items-center gap-3 text-xs text-muted-foreground">
                                <Loader2 size={16} className="animate-spin text-primary shrink-0" />
                                <span>Checking student exam results...</span>
                            </CardContent>
                        </Card>
                    )}

                    {promotionCheckEnabled && !checkingEligibility && failingStudents.length > 0 && (
                        <Card className="border border-[var(--danger-border)] bg-[var(--danger-bg)]">
                            <CardContent className="py-5">
                                <div className="flex items-start gap-3">
                                    <AlertTriangle size={20} strokeWidth={2.2} className="text-[var(--danger-text)] mt-0.5 shrink-0" />
                                    <div className="flex-1 min-w-0">
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                            <p className="text-sm font-semibold text-[var(--danger-text)] tracking-tight">Failing Students Detected</p>
                                            <Button
                                                type="button"
                                                size="sm"
                                                variant="outline"
                                                className="h-7 bg-card border-border"
                                                onClick={() => {
                                                    const allHeld = failingStudents.every((s) => holdbackIds.has(s.id));
                                                    setHoldbackIds((prev) => {
                                                        const next = new Set(prev);
                                                        if (allHeld) {
                                                            failingStudents.forEach((s) => next.delete(s.id));
                                                        } else {
                                                            failingStudents.forEach((s) => next.add(s.id));
                                                        }
                                                        return next;
                                                    });
                                                }}
                                            >
                                                {failingStudents.every((s) => holdbackIds.has(s.id))
                                                    ? "Clear Failing Holdbacks"
                                                    : "Hold Back All Failing"}
                                            </Button>
                                        </div>
                                        <p className="text-xs text-[var(--danger-text)]/85 mt-1 font-medium">
                                            {failingStudents.length} student(s) scored below passing marks in one or more subjects this academic year.
                                            Check &quot;Hold back&quot; on any student to keep them in their current class during promotion.
                                        </p>
                                        <div className="mt-3 flex flex-col sm:flex-row gap-2">
                                            <div className="relative flex-1 min-w-0">
                                                <Search className="size-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                                                <Input
                                                    value={failingSearch}
                                                    onChange={(e) => setFailingSearch(e.target.value)}
                                                    placeholder="Filter by student name or roll..."
                                                    aria-label="Filter failing students"
                                                    className="h-8 pl-8"
                                                />
                                            </div>
                                            <Select value={failingClassFilter} onValueChange={setFailingClassFilter}>
                                                <SelectTrigger className="h-8 w-full sm:w-44">
                                                    <SelectValue placeholder="All Classes" />
                                                </SelectTrigger>
                                                <SelectContent>
                                                    <SelectItem value="all">All Classes ({failingStudents.length})</SelectItem>
                                                    {failingClassOptions.map((clsName) => (
                                                        <SelectItem key={clsName} value={clsName}>
                                                            {clsName}
                                                        </SelectItem>
                                                    ))}
                                                </SelectContent>
                                            </Select>
                                        </div>
                                        <div className="mt-2.5 overflow-x-auto max-h-56 divide-y divide-border border border-border rounded-2xl bg-card">
                                            {filteredFailingStudents.map((s) => {
                                                const isHeld = holdbackIds.has(s.id);
                                                return (
                                                    <label
                                                        key={s.id}
                                                        className="flex items-center justify-between px-3 py-2 text-xs cursor-pointer hover:bg-surface-hover transition-colors gap-2"
                                                    >
                                                        <div className="flex items-center gap-2.5 min-w-0">
                                                            <Checkbox
                                                                checked={isHeld}
                                                                onCheckedChange={() => toggleHoldbackStudent(s.id)}
                                                                aria-label={`Hold back ${s.name}`}
                                                            />
                                                            <span className="font-semibold text-foreground truncate">{s.name} (Roll: {s.roll || "N/A"})</span>
                                                        </div>
                                                        <div className="flex items-center gap-2 shrink-0">
                                                            <Badge variant="warning" className="text-[13px] px-1.5 py-0.5">{s.className}</Badge>
                                                            <span className="text-[13px] font-semibold text-[var(--danger-text)]">{s.failedCount} Failed</span>
                                                            {isHeld ? (
                                                                <Badge variant="warning" className="text-[13px]">
                                                                    Hold Back
                                                                </Badge>
                                                            ) : (
                                                                <span className="text-[13px] font-medium text-muted-foreground">Hold back</span>
                                                            )}
                                                        </div>
                                                    </label>
                                                );
                                            })}
                                            {filteredFailingStudents.length === 0 && (
                                                <p className="py-4 text-center text-xs text-muted-foreground">
                                                    No failing students match the current filter.
                                                </p>
                                            )}
                                        </div>
                                    </div>
                                </div>
                            </CardContent>
                        </Card>
                    )}

                    {recentLogs.length > 0 && (
                        <Card className="border border-border bg-card">
                            <CardHeader><CardTitle className="text-base flex items-center gap-2 font-semibold tracking-tight text-foreground"><Clock size={18} strokeWidth={2} className="text-muted-foreground" />Recent Promotions</CardTitle></CardHeader>
                            <CardContent>
                                <div className="space-y-2">
                                    {recentLogs.map((log) => (
                                        <div key={log.id} className="flex items-center justify-between rounded-lg bg-surface-sunken p-3 text-sm">
                                            <div className="flex items-center gap-3">
                                                <Badge variant={log.is_undone ?"secondary" :"success"} className="px-2 py-0.5">
                                                    {log.is_undone ? "Undone" : "Active"}
                                                </Badge>
                                                <span className="font-semibold text-foreground">{log.academic_year_from} → {log.academic_year_to}</span>
                                                <span className="font-semibold text-muted-foreground">({log.promoted_count} promoted)</span>
                                            </div>
                                            <div className="flex items-center gap-2">
                                                <span className="text-xs font-semibold text-text-muted">{formatDhakaDate(log.performed_at)}</span>
                                                {!log.is_undone && (new Date().getTime() - new Date(log.performed_at).getTime()) < 86400000 && (
                                                    <Button
                                                        type="button"
                                                        variant="outline"
                                                        size="sm"
                                                        onClick={() =>
                                                            setConfirmUndoLog({
                                                                id: log.id,
                                                                academic_year_from: log.academic_year_from,
                                                                academic_year_to: log.academic_year_to,
                                                                total_affected:
                                                                    (log.promoted_count || 0) +
                                                                    (log.archived_count || 0) +
                                                                    (log.examinee_count || 0),
                                                            })
                                                        }
                                                        disabled={undoing}
                                                        className="h-8 rounded-lg border-border bg-card hover:bg-surface-hover text-foreground"
                                                    >
                                                        <RotateCcw size={14} strokeWidth={2} className="mr-1" />{undoing ? "..." : "Undo"}
                                                    </Button>
                                                )}
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </CardContent>
                        </Card>
                    )}

                    <Button onClick={loadPreview} disabled={loadingPreview || !targetYear || !schoolInfo.current_academic_year} className="bg-primary text-primary-foreground shadow-none hover:bg-primary-hover h-11 px-6 transition-colors">
                        {loadingPreview ? <><Loader2 size={16} strokeWidth={2} className="mr-2 animate-spin" />Loading Preview...</> : <>Preview Promotion <ArrowRight size={16} strokeWidth={2} className="ml-2" /></>}
                    </Button>
                </div>
            )}

            {/* ─── STEP 1: Preview ─── */}
            {step === 1 && preview && adjustedPreview && (
                <div className="space-y-4">
                    <div className="grid gap-3 grid-cols-2 md:grid-cols-5">
                        {[
                            { label: "Total Students", value: adjustedPreview.totalStudents, icon: Users, color: "text-foreground" },
                            { label: "Promoted", value: adjustedPreview.promoted, icon: ArrowUpCircle, color: "text-muted-foreground" },
                            { label: "New Examinee", value: adjustedPreview.newExaminee, icon: GraduationCap, color: "text-muted-foreground" },
                            { label: "To Archive", value: adjustedPreview.toArchive, icon: Archive, color: "text-muted-foreground" },
                            {
                                label: "Held Back",
                                value: adjustedPreview.heldBack,
                                icon: PauseCircle,
                                color: adjustedPreview.heldBack > 0 ? "text-[var(--warning-text)]" : "text-muted-foreground",
                            },
                        ].map((s) => (
                            <Card key={s.label} className={`border ${s.label ==="Held Back" && adjustedPreview.heldBack > 0 ?"border-[var(--warning-border)] bg-[var(--warning-bg)]" :"border-border bg-card"}`}>
                                <CardContent className="py-4 flex items-center gap-3">
                                    <s.icon size={20} strokeWidth={1.5} className={`${s.color} shrink-0`} />
                                    <div>
                                        <p className="kpi-value text-2xl font-medium text-foreground tabular-nums">{s.value}</p>
                                        <p className="text-[13px] font-semibold text-muted-foreground">{s.label}</p>
                                    </div>
                                </CardContent>
                            </Card>
                        ))}
                    </div>

                    <Card className="border border-border bg-card">
                        <CardHeader className="pb-2">
                            <CardTitle className="text-base font-semibold tracking-tight text-foreground">Class Transitions</CardTitle>
                            <p className="text-xs text-text-muted">Click any class transition to review enrolled students and mark individual holdbacks.</p>
                        </CardHeader>
                        <CardContent>
                            <div className="space-y-2">
                                {adjustedPreview.transitions.map((t, i) => {
                                    const transitionKey = `${t.from_class}::${t.from_section}`;
                                    const isExpanded = expandedTransitions.has(transitionKey);
                                    const isLoadingRow = loadingTransitionKeys.has(transitionKey);
                                    const rowStudents = transitionStudentsByKey[transitionKey];
                                    return (
                                        <div key={`${transitionKey}-${i}`} className="rounded-lg bg-surface-sunken overflow-hidden">
                                            <button
                                                type="button"
                                                aria-expanded={isExpanded}
                                                onClick={() => void toggleTransitionExpand(t.from_class, t.from_section)}
                                                className="w-full text-left flex flex-wrap items-center justify-between gap-2 p-3 hover:bg-surface-hover transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                                            >
                                                <div className="flex flex-wrap items-center gap-2 text-sm">
                                                    <ChevronDown
                                                        size={15}
                                                        className={`text-text-muted transition-transform duration-150 shrink-0 ${isExpanded ? "rotate-0" : "-rotate-90"}`}
                                                    />
                                                    <Badge className="bg-card text-foreground border border-border">{t.from_class} {t.from_section}</Badge>
                                                    <ArrowRight size={14} strokeWidth={2} className="text-text-muted" />
                                                    {t.gender_split ? (
                                                        <div className="flex flex-wrap items-center gap-1">
                                                            <Badge className="bg-card text-foreground border border-border">{t.to_class} Boys ({t.boys_count})</Badge>
                                                            <Badge className="bg-card text-foreground border border-border">{t.to_class} Girls ({t.girls_count})</Badge>
                                                            {(t.unset_count ?? 0) > 0 && <Badge variant="danger">Unset ({t.unset_count})</Badge>}
                                                        </div>
                                                    ) : (
                                                        <Badge className="bg-primary text-primary-foreground hover:bg-primary/90 border-0">{t.to_class} {t.to_section}</Badge>
                                                    )}
                                                </div>
                                                <div className="flex items-center gap-2 text-sm font-semibold text-muted-foreground">
                                                    <span>{t.total_students} students</span>
                                                    {(t.held_back_count ?? 0) > 0 && (
                                                        <Badge variant="warning" className="text-[13px]">
                                                            {t.held_back_count} held back
                                                        </Badge>
                                                    )}
                                                </div>
                                            </button>

                                            {isExpanded && (
                                                <div className="border-t border-border bg-card">
                                                    {isLoadingRow ? (
                                                        <div className="flex items-center gap-2 px-4 py-3 text-xs text-text-muted">
                                                            <Loader2 className="size-3.5 animate-spin text-primary" />
                                                            <span>Loading students in {t.from_class} {t.from_section}...</span>
                                                        </div>
                                                    ) : !rowStudents || rowStudents.length === 0 ? (
                                                        <p className="px-4 py-3 text-xs text-text-muted">
                                                            No individual student records available for this transition.
                                                        </p>
                                                    ) : (
                                                        <div className="max-h-60 overflow-y-auto divide-y divide-border">
                                                            {rowStudents.map((stu) => {
                                                                const isHeld = holdbackIds.has(stu.id);
                                                                const failedCount = failingCountById.get(stu.id);
                                                                return (
                                                                    <label
                                                                        key={stu.id}
                                                                        className="flex items-center justify-between gap-2 px-4 py-2 text-xs cursor-pointer hover:bg-surface-hover transition-colors"
                                                                    >
                                                                        <div className="flex items-center gap-2.5 min-w-0">
                                                                            <Checkbox
                                                                                checked={isHeld}
                                                                                onCheckedChange={() => toggleHoldbackStudent(stu.id)}
                                                                                aria-label={`Hold back ${stu.name}`}
                                                                            />
                                                                            <span className="font-mono text-text-muted shrink-0">Roll {stu.roll || "N/A"}</span>
                                                                            <span className="font-semibold text-foreground truncate">{stu.name}</span>
                                                                            {stu.gender && (
                                                                                <span className="text-[13px] text-text-muted hidden sm:inline">({stu.gender})</span>
                                                                            )}
                                                                        </div>
                                                                        <div className="flex items-center gap-2 shrink-0">
                                                                            {failedCount ? (
                                                                                <Badge variant="danger" className="text-[13px]">
                                                                                    {failedCount} Failed
                                                                                </Badge>
                                                                            ) : null}
                                                                            {isHeld ? (
                                                                                <Badge variant="warning" className="text-[13px]">
                                                                                    Hold Back
                                                                                </Badge>
                                                                            ) : (
                                                                                <span className="text-[13px] font-medium text-text-muted">Promote</span>
                                                                            )}
                                                                        </div>
                                                                    </label>
                                                                );
                                                            })}
                                                        </div>
                                                    )}
                                                </div>
                                            )}
                                        </div>
                                    );
                                })}
                                {adjustedPreview.transitions.length === 0 && (
                                    <p className="text-sm font-semibold text-text-muted text-center py-6">No eligible students found for promotion.</p>
                                )}
                            </div>
                        </CardContent>
                    </Card>

                    {preview.examinee_to_archive.length > 0 && (
                        <Card className="border border-border bg-card">
                            <CardHeader><CardTitle className="text-base flex items-center gap-2 font-semibold tracking-tight text-foreground"><Archive size={18} strokeWidth={2} className="text-muted-foreground" />Examinee Students to Archive ({adjustedPreview.toArchive})</CardTitle></CardHeader>
                            <CardContent>
                                <div className="grid gap-2 md:grid-cols-2 lg:grid-cols-3 max-h-64 overflow-y-auto pr-1">
                                    {preview.examinee_to_archive.map((s) => (
                                        <label key={s.id} className="rounded-lg bg-surface-sunken border-0 p-3 text-sm flex items-center gap-2.5 cursor-pointer hover:bg-surface-hover">
                                            <Checkbox
                                                checked={holdbackIds.has(s.id)}
                                                onCheckedChange={() => toggleHoldbackStudent(s.id)}
                                                aria-label={`Hold back examinee ${s.name}`}
                                            />
                                            <span className="font-semibold text-foreground truncate">{s.name}</span>
                                            <span className="text-xs font-medium text-muted-foreground ml-auto shrink-0">Roll {s.roll}</span>
                                        </label>
                                    ))}
                                </div>
                            </CardContent>
                        </Card>
                    )}

                    {adjustedPreview.heldBack > 0 && (
                        <Card className="border border-[var(--warning-border)] bg-[var(--warning-bg)]">
                            <CardContent className="py-4 flex flex-wrap items-center justify-between gap-2 text-xs">
                                <span className="font-semibold text-[var(--warning-text)]">
                                    {adjustedPreview.heldBack} student(s) marked as Hold Back and will remain in their current class/section.
                                </span>
                                <Button type="button" variant="outline" size="sm" className="h-7" onClick={() => setHoldbackIds(new Set())}>
                                    Reset Holdbacks
                                </Button>
                            </CardContent>
                        </Card>
                    )}

                    <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
                        <Button type="button" variant="outline" onClick={() => setStep(0)} className="flex-auto sm:flex-none min-w-fit h-11 border-border shadow-none hover:bg-surface-hover text-foreground px-6">
                            <ArrowLeft className="size-4 mr-1.5" />Back
                        </Button>
                        <Button type="button" onClick={() => setStep(2)} disabled={adjustedPreview.transitions.length === 0 && adjustedPreview.toArchive === 0} className="flex-auto sm:flex-none min-w-fit bg-primary text-primary-foreground shadow-none hover:bg-primary-hover h-11 px-6">
                            Continue to Confirm <ArrowRight size={16} strokeWidth={2} className="ml-2" />
                        </Button>
                    </div>
                </div>
            )}

            {/* ─── STEP 2: Confirm ─── */}
            {step === 2 && preview && adjustedPreview && (
                <div className="space-y-4">
                    <Card className="border border-[var(--danger-border)] bg-[var(--danger-bg)]">
                        <CardHeader><CardTitle className="text-base flex items-center gap-2 text-[var(--danger-text)] font-semibold tracking-tight"><Shield size={18} strokeWidth={2} className="text-[var(--danger-text)]" />Final Confirmation Required</CardTitle></CardHeader>
                        <CardContent className="space-y-4">
                            <div className="rounded-2xl bg-card border border-[var(--danger-border)] p-4 space-y-2 text-sm font-medium text-foreground">
                                <p><strong className="font-semibold text-foreground">Active Academic Year:</strong> {preview.current_academic_year} → {preview.next_academic_year}</p>
                                <p><strong className="font-semibold text-foreground">Students to promote:</strong> {adjustedPreview.promoted}</p>
                                <p><strong className="font-semibold text-foreground">New Examinee:</strong> {adjustedPreview.newExaminee}</p>
                                <p><strong className="font-semibold text-foreground">Students to archive:</strong> {adjustedPreview.toArchive}</p>
                                {adjustedPreview.heldBack > 0 && (
                                    <p className="text-[var(--warning-text)]"><strong className="font-semibold">Held Back (Retained in Current Class):</strong> {adjustedPreview.heldBack}</p>
                                )}
                            </div>
                            <div className="space-y-2">
                                <p className="text-sm text-[var(--danger-text)] font-semibold">Type &quot;PROMOTE&quot; to confirm this action:</p>
                                <Input value={confirmText} onChange={(e) => setConfirmText(e.target.value.toUpperCase())} placeholder="Type PROMOTE here" className="max-w-xs font-mono font-semibold" />
                            </div>
                            <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
                                <Button type="button" variant="outline" size="lg" onClick={() => { setStep(1); setConfirmText(""); }} className="flex-auto sm:flex-none min-w-fit px-6">
                                    <ArrowLeft className="size-4 mr-1.5" />Back
                                </Button>
                                <Button type="button" variant="destructive" size="lg" onClick={executePromotion} disabled={confirmText !== "PROMOTE" || promoting} className="flex-auto sm:flex-none min-w-fit px-6">
                                    {promoting ? <><Loader2 size={16} strokeWidth={2} className="mr-2 animate-spin" />Promoting...</> : <>Execute Promotion</>}
                                </Button>
                            </div>
                        </CardContent>
                    </Card>
                </div>
            )}

            {/* ─── STEP 3: Report ─── */}
            {step === 3 && result && (
                <div className="space-y-4">
                    <Card className="border border-[var(--success-border)] bg-[var(--success-bg)]">
                        <CardContent className="py-8 text-center space-y-4">
                            <div className="h-20 w-20 rounded-full bg-[var(--success-bg)] border border-[var(--success-border)] flex items-center justify-center mx-auto mb-2">
                                <CheckCircle2 size={40} strokeWidth={2} className="text-[var(--success-text)]" />
                            </div>
                            <h2 className="text-2xl font-semibold text-foreground tracking-tight">Promotion Completed Successfully</h2>
                            <p className="text-sm font-medium text-[var(--success-text)]">{result.academic_year_from} → {result.academic_year_to}</p>
                        </CardContent>
                    </Card>

                    <div className="grid gap-3 md:grid-cols-4">
                        <Card className="border border-border bg-card"><CardContent className="py-6 text-center"><p className="kpi-value text-3xl font-medium text-foreground tabular-nums">{result.promoted}</p><p className="text-[13px] font-semibold text-muted-foreground mt-2">Students Promoted</p></CardContent></Card>
                        <Card className="border border-border bg-card"><CardContent className="py-6 text-center"><p className="kpi-value text-3xl font-medium text-foreground tabular-nums">{result.new_examinee}</p><p className="text-[13px] font-semibold text-muted-foreground mt-2">New Examinee</p></CardContent></Card>
                        <Card className="border border-border bg-card"><CardContent className="py-6 text-center"><p className="kpi-value text-3xl font-medium text-[var(--warning-text)] tabular-nums">{result.held_back ?? holdbackIds.size}</p><p className="text-[13px] font-semibold text-muted-foreground mt-2">Held Back</p></CardContent></Card>
                        <Card className="border border-border bg-card"><CardContent className="py-6 text-center"><p className="kpi-value text-3xl font-medium text-text-muted tabular-nums">{result.archived}</p><p className="text-[13px] font-semibold text-text-muted mt-2">Archived</p></CardContent></Card>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
                        <Button type="button" variant="outline" onClick={downloadCSV} className="flex-auto sm:flex-none min-w-fit h-11 border border-border shadow-none hover:bg-surface-hover text-foreground px-6"><Download size={18} strokeWidth={2} className="mr-2" />Download CSV</Button>
                        {!undone && (
                            <Button
                                type="button"
                                variant="outline"
                                onClick={() =>
                                    setConfirmUndoLog({
                                        id: result.promotion_log_id,
                                        academic_year_from: result.academic_year_from,
                                        academic_year_to: result.academic_year_to,
                                        total_affected:
                                            (result.promoted || 0) +
                                            (result.archived || 0) +
                                            (result.new_examinee || 0),
                                    })
                                }
                                disabled={undoing}
                                className="flex-auto sm:flex-none min-w-fit h-11 border border-[var(--danger-border)] bg-[var(--danger-bg)] text-[var(--danger-text)] hover:bg-[var(--danger-bg)]/80 shadow-none px-6"
                            >
                                <RotateCcw size={18} strokeWidth={2} className="mr-2" />{undoing ? "Undoing..." : "Undo Promotion (24h)"}
                            </Button>
                        )}
                        {undone && <Badge variant="danger" className="flex-auto sm:flex-none min-w-fit justify-center h-11 px-6 text-sm flex items-center">Promotion Undone</Badge>}
                    </div>
                </div>
            )}

            <ConfirmDialog
                open={confirmUndoLog !== null}
                onOpenChange={(open) => {
                    if (!open && !undoInFlightRef.current) setConfirmUndoLog(null);
                }}
                title="Undo Student Promotion?"
                description={
                    confirmUndoLog
                        ? `This will revert the ${confirmUndoLog.academic_year_from} → ${confirmUndoLog.academic_year_to} academic year promotion affecting ${confirmUndoLog.total_affected} student(s) and restore their previous classes, sections, and archived records.`
                        : ""
                }
                confirmLabel="Undo Promotion"
                variant="destructive"
                loading={undoing}
                onConfirm={() => {
                    if (!confirmUndoLog || undoInFlightRef.current) return;
                    void handleUndo(confirmUndoLog.id);
                }}
            />
        </div>
    );
}
