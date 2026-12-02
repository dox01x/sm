"use client";

import { useState, useEffect, useMemo, useCallback } from "react";
import type { PostgrestError } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";
import { fetchAllPages } from "@/lib/supabase/fetch-all";
import { csvRow } from "@/lib/csv";
import { SCHOOL_INFO_COLUMNS, PROMOTION_LOG_COLUMNS, EXAM_COLUMNS, EXAM_SUBJECT_CONFIG_COLUMNS } from "@/lib/supabase/select-columns";
import { resolveEffectiveExamSubjectMarks } from "@/lib/academic-calculator";
import type { Exam, ExamSubjectConfig } from "@/lib/database.types";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { PageHeader } from "@/components/layout/page-header";
import { toast } from "sonner";
import { ArrowUpCircle, CheckCircle2, AlertTriangle, Users, Archive, GraduationCap, ArrowRight, RotateCcw, Download, Shield, Loader2, ChevronRight, Info, Clock } from "lucide-react";

/* ────── Types ────── */
type Transition = {
    from_class: string; from_section: string;
    to_class: string; to_section?: string;
    to_section_boys?: string; to_section_girls?: string;
    gender_split: boolean; total_students: number;
    boys_count?: number; girls_count?: number; unset_count?: number;
};
type ExamineeStudent = { id: string; name: string; roll: string; student_id: string | null; section_name: string };
type PreviewData = {
    current_academic_year: string; next_academic_year: string;
    already_promoted: boolean; transitions: Transition[];
    examinee_to_archive: ExamineeStudent[];
    total_promote: number; total_new_examinee: number; total_archive: number;
};
type PromotionResult = {
    promoted: number; archived: number; new_examinee: number; held_back?: number;
    academic_year_from: string; academic_year_to: string; promotion_log_id: string;
};
type FailingStudent = {
    id: string; name: string; roll: string;
    className: string; failedCount: number;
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
    const [recentLogs, setRecentLogs] = useState<Array<{
        id: string; academic_year_from: string; academic_year_to: string;
        promoted_count: number; archived_count: number; examinee_count: number;
        performed_at: string; is_undone: boolean;
    }>>([]);
    const [promotionCheckEnabled, setPromotionCheckEnabled] = useState(true);
    const [_checkingEligibility, setCheckingEligibility] = useState(false);
    const [failingStudents, setFailingStudents] = useState<FailingStudent[]>([]);
    const [holdbackIds, setHoldbackIds] = useState<Set<string>>(() => new Set());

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
                total: number | null;
                subjects: { full_marks: number; pass_marks: number } | null;
            }
            interface EligibilityStudentRow {
                id: string;
                name: string;
                roll: string;
                classes: { name: string } | null;
            }

            // Fetch marks, exams, and per-exam subject configs in parallel
            const [marksRes, examsRes, configsRes] = await Promise.all([
                fetchAllPages<EligibilityMarkRow>((from, to) =>
                    supabase
                        .from("marks")
                        .select("id, student_id, exam_id, subject_id, total, subjects(full_marks, pass_marks)")
                        .eq("academic_year", year)
                        .order("id", { ascending: true })
                        .range(from, to) as unknown as PromiseLike<{
                        data: EligibilityMarkRow[] | null;
                        error: PostgrestError | null;
                    }>
                ),
                supabase.from("exams").select(EXAM_COLUMNS),
                supabase.from("exam_subject_config").select(EXAM_SUBJECT_CONFIG_COLUMNS),
            ]);
            if (marksRes.error) throw marksRes.error;
            const marks = marksRes.data || [];
            const examMap = new Map<string, Exam>(((examsRes.data || []) as Exam[]).map((e) => [e.id, e]));
            const configMap = new Map<string, ExamSubjectConfig>(
                ((configsRes.data || []) as ExamSubjectConfig[]).map((c) => [`${c.exam_id}:${c.subject_id}`, c])
            );

            if (marks.length > 0) {
                // Group marks per student so classes/students with semester marks are evaluated
                // on semester exams without skipping other classes that only have MCT marks yet.
                const marksByStudent = new Map<string, EligibilityMarkRow[]>();
                for (const m of marks) {
                    const list = marksByStudent.get(m.student_id);
                    if (list) list.push(m);
                    else marksByStudent.set(m.student_id, [m]);
                }

                // Track unique failed subject_ids per student so multiple exams don't inflate failed counts
                const failedSubjectsByStudent = new Map<string, Set<string>>();
                for (const [studentId, studentMarks] of marksByStudent) {
                    const semesterMarks = studentMarks.filter((m) => examMap.get(m.exam_id)?.exam_type === "semester");
                    const marksToEvaluate = semesterMarks.length > 0 ? semesterMarks : studentMarks;
                    for (const m of marksToEvaluate) {
                        if (m.total === null) continue;
                        const examObj = examMap.get(m.exam_id) || null;
                        const cfgObj = configMap.get(`${m.exam_id}:${m.subject_id}`) || null;
                        const effective = resolveEffectiveExamSubjectMarks({
                            subject: {
                                full_marks: m.subjects?.full_marks ?? 100,
                                pass_marks: m.subjects?.pass_marks ?? 33,
                            },
                            exam: examObj,
                            examConfig: cfgObj,
                            isCombinedWithMct: false,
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
        } finally {
            setCheckingEligibility(false);
        }
    }, [supabase]);

    useEffect(() => {
        (async () => {
            const { data } = await supabase.from("school_info").select(SCHOOL_INFO_COLUMNS).limit(1).maybeSingle();
            if (data) {
                const yr = data.current_academic_year || String(new Date().getFullYear());
                setSchoolInfo({ current_academic_year: yr, last_promotion_year: data.last_promotion_year || "" });
                setTargetYear(String(Number(yr) + 1));
                
                // Read and run pre-flight check if enabled
                const pCheck = localStorage.getItem("promotion_check_enabled");
                const isEnabled = pCheck === null ? true : JSON.parse(pCheck);
                setPromotionCheckEnabled(isEnabled);
                if (isEnabled) {
                    void runEligibilityCheck(yr);
                }
            }
            const { data: logs } = await supabase.from("promotion_logs").select(PROMOTION_LOG_COLUMNS).order("performed_at", { ascending: false }).limit(5);
            if (logs) setRecentLogs(logs as typeof recentLogs);
        })();
    }, [runEligibilityCheck, supabase]);

    const currentYear = new Date().getFullYear();

    const loadPreview = useCallback(async () => {
        setLoadingPreview(true);
        try {
            const res = await fetch("/api/promotion/preview");
            const json = await res.json();
            if (!res.ok || !json.success) { toast.error(json.error || "Preview failed"); return; }
            setPreview(json.data as PreviewData);
            setStep(1);
        } catch { toast.error("Failed to load preview"); } finally { setLoadingPreview(false); }
    }, []);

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
            const json = await res.json();
            if (!res.ok || !json.success) { toast.error(json.error || "Promotion failed"); return; }
            setResult(json.data as PromotionResult);
            setStep(3);
            toast.success("Promotion completed successfully.");
        } catch { toast.error("Promotion failed"); } finally { setPromoting(false); }
    }, [targetYear, holdbackIds]);

    const handleUndo = useCallback(async (logId: string) => {
        setUndoing(true);
        try {
            const res = await fetch("/api/promotion/undo", {
                method: "POST", headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ promotion_log_id: logId }),
            });
            const json = await res.json();
            if (!res.ok || !json.success) { toast.error(json.error || "Undo failed"); return; }
            setUndone(true);
            toast.success(`Promotion undone. Restored to year ${json.data.academic_year_restored}`);
        } catch { toast.error("Undo failed"); } finally { setUndoing(false); }
    }, []);

    const downloadCSV = useCallback(() => {
        if (!preview) return;
        const rows = [["From Class", "From Section", "To Class", "To Section", "Students"]];
        for (const t of preview.transitions) {
            rows.push([t.from_class, t.from_section, t.to_class, t.to_section || (t.gender_split ? "Boys/Girls" : ""), String(t.total_students)]);
        }
        const csv = rows.map((r) => csvRow([r[0], r[1], r[2], r[3], r[4]])).join("\n");
        const blob = new Blob([csv], { type: "text/csv" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a"); a.href = url; a.download = `promotion_report_${targetYear}.csv`; a.click();
        URL.revokeObjectURL(url);
    }, [preview, targetYear]);

    const { displayPromoted, displayNewExaminee } = useMemo(() => {
        if (!preview) return { displayPromoted: 0, displayNewExaminee: 0 };
        const examineeTransitionCount = (preview.transitions || [])
            .filter((t) => /examinee/i.test(t.to_class))
            .reduce((sum, t) => sum + Number(t.total_students || 0), 0);
        if (preview.total_new_examinee === 0 && examineeTransitionCount > 0) {
            return {
                displayNewExaminee: examineeTransitionCount,
                displayPromoted: Math.max(0, preview.total_promote - examineeTransitionCount),
            };
        }
        return {
            displayPromoted: preview.total_promote,
            displayNewExaminee: preview.total_new_examinee,
        };
    }, [preview]);

    return (
        <div className="space-y-6">
            <PageHeader icon={ArrowUpCircle} title="Student Promotion" />

            {/* Stepper */}
            <div className="flex items-center gap-1 overflow-x-auto pb-2">
                {STEPS.map((s, i) => (
                    <div key={s} className="flex items-center">
                        <div className={`flex items-center gap-2 px-3 py-2 rounded-md text-xs font-semibold transition-colors ${i === step ? "bg-primary text-primary-foreground" : i < step ? "bg-[var(--surface-sunken)] text-foreground border border-border" : "bg-transparent text-muted-foreground"}`}>
                            <div className={`h-5 w-5 rounded-full flex items-center justify-center text-[11px] font-bold ${i === step ? "bg-white/20 text-primary-foreground" : i < step ? "text-primary" : "text-muted-foreground"}`}>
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
                        <Card className="border border-red-200 dark:border-red-900/40 bg-red-50/50 dark:bg-red-950/20 shadow-none rounded-lg">
                            <CardContent className="py-4 flex items-start gap-3">
                                <AlertTriangle size={20} strokeWidth={2} className="text-red-500 mt-0.5 shrink-0" />
                                <div>
                                    <p className="text-sm font-bold text-red-900 dark:text-red-300 tracking-tight">Promotion Required</p>
                                    <p className="text-xs text-red-700/80 dark:text-red-400 mt-1 font-medium">Current calendar year ({currentYear}) does not match the academic year ({schoolInfo.current_academic_year}). Please run the promotion.</p>
                                </div>
                            </CardContent>
                        </Card>
                    )}

                    {currentYear.toString() === schoolInfo.current_academic_year && schoolInfo.current_academic_year && (
                        <div className="flex items-center gap-2 bg-muted/50 px-3 py-2 rounded-lg border border-border inline-flex">
                            <CheckCircle2 size={16} strokeWidth={2} className="text-muted-foreground" />
                            <p className="text-xs font-bold text-muted-foreground tracking-tight">Calendar year and active academic year are in sync ({currentYear}). Everything is up to date.</p>
                        </div>
                    )}

                    {promotionCheckEnabled && failingStudents.length > 0 && (
                        <Card className="border border-red-200 dark:border-red-900/40 bg-red-50/50 dark:bg-red-950/20 shadow-none rounded-lg">
                            <CardContent className="py-5">
                                <div className="flex items-start gap-3">
                                    <AlertTriangle size={20} strokeWidth={2.2} className="text-red-500 mt-0.5 shrink-0" />
                                    <div className="flex-1 min-w-0">
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                            <p className="text-sm font-bold text-red-900 dark:text-red-300 tracking-tight">Failing Students Detected</p>
                                            <Button
                                                type="button"
                                                size="sm"
                                                variant="outline"
                                                className="h-7 text-xs bg-card border-border"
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
                                        <p className="text-xs text-red-700/80 dark:text-red-400 mt-1 font-medium">
                                            {failingStudents.length} student(s) have scored below 33% in one or more subjects this academic year.
                                            Check &quot;Hold back&quot; on any student to keep them in their current class during promotion.
                                        </p>
                                        <div className="mt-3 overflow-x-auto max-h-48 divide-y divide-border border border-border rounded-lg bg-card">
                                            {failingStudents.map((s) => {
                                                const isHeld = holdbackIds.has(s.id);
                                                return (
                                                    <label
                                                        key={s.id}
                                                        className="flex items-center justify-between px-3 py-2 text-xs cursor-pointer hover:bg-muted/40 transition-colors gap-2"
                                                    >
                                                        <div className="flex items-center gap-2.5 min-w-0">
                                                            <Checkbox
                                                                checked={isHeld}
                                                                onCheckedChange={() => toggleHoldbackStudent(s.id)}
                                                                aria-label={`Hold back ${s.name}`}
                                                            />
                                                            <span className="font-bold text-foreground truncate">{s.name} (Roll: {s.roll || "N/A"})</span>
                                                        </div>
                                                        <div className="flex items-center gap-2 shrink-0">
                                                            <Badge variant="outline" className="bg-amber-100/60 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border-amber-200/70 dark:border-amber-800/60 text-[10px] uppercase font-bold tracking-widest px-1.5 py-0.5 shadow-none">{s.className}</Badge>
                                                            <span className="text-[10px] font-bold text-red-600 dark:text-red-400">{s.failedCount} Failed</span>
                                                            {isHeld && (
                                                                <Badge variant="outline" className="text-[10px] border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300">
                                                                    Hold Back
                                                                </Badge>
                                                            )}
                                                        </div>
                                                    </label>
                                                );
                                            })}
                                        </div>
                                    </div>
                                </div>
                            </CardContent>
                        </Card>
                    )}

                    <Card className="border border-border shadow-none bg-card rounded-lg">
                        <CardHeader><CardTitle className="text-base flex items-center gap-2 font-bold tracking-tight text-foreground"><Info size={18} strokeWidth={2} className="text-muted-foreground" />Current Status</CardTitle></CardHeader>
                        <CardContent>
                            <div className="grid gap-3 md:grid-cols-3">
                                <div className="rounded-lg border border-border p-4 bg-muted">
                                    <p className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold mb-1">Calendar Year</p>
                                    <p className="text-xl font-semibold text-foreground">{currentYear}</p>
                                    <p className="text-xs text-muted-foreground mt-0.5">Calendar year</p>
                                </div>
                                <div className={`rounded-lg border p-4 ${currentYear.toString() === schoolInfo.current_academic_year ? 'bg-muted border-border' : 'bg-[var(--danger-bg)] border-[var(--danger-border)]'}`}>
                                    <p className={`text-[11px] uppercase tracking-wider font-semibold mb-1 ${currentYear.toString() === schoolInfo.current_academic_year ? 'text-muted-foreground' : 'text-[var(--danger-text)]'}`}>Active Academic Year</p>
                                    <p className={`text-xl font-semibold ${currentYear.toString() === schoolInfo.current_academic_year ? 'text-foreground' : 'text-[var(--danger-text)]'}`}>{schoolInfo.current_academic_year || "Not set"}</p>
                                    <p className={`text-xs mt-0.5 ${currentYear.toString() === schoolInfo.current_academic_year ? 'text-muted-foreground' : 'text-[var(--danger-text)]/80'}`}>Active academic year in system</p>
                                </div>
                                <div className="rounded-lg border border-border p-4 bg-muted">
                                    <p className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold mb-1">Next Year</p>
                                    <p className="text-xl font-semibold text-foreground">{targetYear}</p>
                                    <p className="text-xs text-muted-foreground mt-0.5">Year after promotion</p>
                                </div>
                            </div>
                        </CardContent>
                    </Card>

                    {recentLogs.length > 0 && (
                        <Card className="border border-border shadow-none bg-card rounded-lg">
                            <CardHeader><CardTitle className="text-base flex items-center gap-2 font-bold tracking-tight text-foreground"><Clock size={18} strokeWidth={2} className="text-muted-foreground" />Recent Promotions</CardTitle></CardHeader>
                            <CardContent>
                                <div className="space-y-2">
                                    {recentLogs.map((log) => (
                                        <div key={log.id} className="flex items-center justify-between rounded-lg border-0 bg-muted p-3 text-sm">
                                            <div className="flex items-center gap-3">
                                                <Badge className={`border-0 shadow-none font-bold px-2 py-0.5 ${log.is_undone ? "bg-muted/80 text-muted-foreground" : "bg-muted text-foreground hover:bg-muted/80"}`}>
                                                    {log.is_undone ? "Undone" : "Active"}
                                                </Badge>
                                                <span className="font-bold text-foreground">{log.academic_year_from} → {log.academic_year_to}</span>
                                                <span className="font-bold text-muted-foreground">({log.promoted_count} promoted)</span>
                                            </div>
                                            <div className="flex items-center gap-2">
                                                <span className="text-xs font-bold text-muted-foreground/60">{new Date(log.performed_at).toLocaleDateString()}</span>
                                                {!log.is_undone && (new Date().getTime() - new Date(log.performed_at).getTime()) < 86400000 && (
                                                    <Button variant="outline" size="sm" onClick={() => handleUndo(log.id)} disabled={undoing} className="h-8 rounded-lg border-0 bg-card shadow-sm hover:bg-muted/50 text-foreground">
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

                    <Button onClick={loadPreview} disabled={loadingPreview || !targetYear || !schoolInfo.current_academic_year} className="bg-primary text-primary-foreground shadow-none hover:bg-primary/90 h-11 px-6 transition-colors">
                        {loadingPreview ? <><Loader2 size={16} strokeWidth={2} className="mr-2 animate-spin" />Loading Preview...</> : <>Preview Promotion <ArrowRight size={16} strokeWidth={2} className="ml-2" /></>}
                    </Button>
                </div>
            )}

            {/* ─── STEP 1: Preview ─── */}
            {step === 1 && preview && (
                <div className="space-y-4">
                    <div className="grid gap-3 md:grid-cols-4">
                        {[
                            { label: "Total Students", value: displayPromoted + displayNewExaminee, icon: Users, color: "text-foreground", bg: "bg-muted" },
                            { label: "Promoted", value: displayPromoted, icon: ArrowUpCircle, color: "text-muted-foreground", bg: "bg-muted" },
                            { label: "New Examinee", value: displayNewExaminee, icon: GraduationCap, color: "text-muted-foreground", bg: "bg-muted" },
                            { label: "To Archive", value: preview.total_archive, icon: Archive, color: "text-muted-foreground", bg: "bg-muted/50" },
                        ].map((s) => (
                            <Card key={s.label} className="border border-border shadow-none bg-card rounded-lg">
                                <CardContent className="py-4 flex items-center gap-3">
                                    <s.icon size={20} strokeWidth={1.5} className={`${s.color} shrink-0`} />
                                    <div>
                                        <p className="kpi-value text-2xl font-bold text-foreground tabular-nums">{s.value}</p>
                                        <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">{s.label}</p>
                                    </div>
                                </CardContent>
                            </Card>
                        ))}
                    </div>

                    <Card className="border border-border shadow-none bg-card rounded-lg">
                        <CardHeader><CardTitle className="text-base font-bold tracking-tight text-foreground">Class Transitions</CardTitle></CardHeader>
                        <CardContent>
                            <div className="space-y-2">
                                {preview.transitions.map((t, i) => (
                                    <div key={i} className="flex items-center justify-between rounded-lg border-0 bg-muted p-3 hover:bg-muted/80 transition-colors">
                                        <div className="flex items-center gap-2 text-sm">
                                            <Badge className="bg-card text-foreground border border-border/80 shadow-xs font-bold">{t.from_class} {t.from_section}</Badge>
                                            <ArrowRight size={14} strokeWidth={2} className="text-muted-foreground/60" />
                                            {t.gender_split ? (
                                                <div className="flex gap-1">
                                                    <Badge className="bg-card text-foreground border border-border/80 shadow-xs font-bold">Boys ({t.boys_count})</Badge>
                                                    <Badge className="bg-card text-foreground border border-border/80 shadow-xs font-bold">Girls ({t.girls_count})</Badge>
                                                    {(t.unset_count ?? 0) > 0 && <Badge className="bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 border-0 font-bold">Unset ({t.unset_count})</Badge>}
                                                </div>
                                            ) : (
                                                <Badge className="bg-primary text-primary-foreground hover:bg-primary/90 border-0 font-bold shadow-none">{t.to_class} {t.to_section}</Badge>
                                            )}
                                        </div>
                                        <span className="text-sm font-bold text-muted-foreground">{t.total_students} students</span>
                                    </div>
                                ))}
                                {preview.transitions.length === 0 && (
                                    <p className="text-sm font-bold text-muted-foreground/60 text-center py-6">No eligible students found for promotion.</p>
                                )}
                            </div>
                        </CardContent>
                    </Card>

                    {preview.examinee_to_archive.length > 0 && (
                        <Card className="border border-border shadow-none bg-card rounded-lg">
                            <CardHeader><CardTitle className="text-base flex items-center gap-2 font-bold tracking-tight text-foreground"><Archive size={18} strokeWidth={2} className="text-muted-foreground" />Examinee Students to Archive ({preview.examinee_to_archive.filter((s) => !holdbackIds.has(s.id)).length})</CardTitle></CardHeader>
                            <CardContent>
                                <div className="grid gap-2 md:grid-cols-2 lg:grid-cols-3">
                                    {preview.examinee_to_archive.slice(0, 12).map((s) => (
                                        <label key={s.id} className="rounded-lg bg-muted border-0 p-3 text-sm flex items-center gap-2.5 cursor-pointer hover:bg-muted/80">
                                            <Checkbox
                                                checked={holdbackIds.has(s.id)}
                                                onCheckedChange={() => toggleHoldbackStudent(s.id)}
                                                aria-label={`Hold back examinee ${s.name}`}
                                            />
                                            <span className="font-bold text-foreground truncate">{s.name}</span>
                                            <span className="font-bold text-muted-foreground ml-auto shrink-0">Roll {s.roll}</span>
                                        </label>
                                    ))}
                                    {preview.examinee_to_archive.length > 12 && (
                                        <div className="rounded-lg border-2 border-dashed border-border p-3 text-sm font-bold text-muted-foreground/60 text-center flex items-center justify-center">
                                            +{preview.examinee_to_archive.length - 12} more...
                                        </div>
                                    )}
                                </div>
                            </CardContent>
                        </Card>
                    )}

                    {holdbackIds.size > 0 && (
                        <Card className="border border-amber-500/30 bg-amber-500/5 shadow-none rounded-lg">
                            <CardContent className="py-4 flex flex-wrap items-center justify-between gap-2 text-xs">
                                <span className="font-semibold text-amber-800 dark:text-amber-300">
                                    {holdbackIds.size} student(s) marked as Hold Back and will remain in their current class/section.
                                </span>
                                <Button type="button" variant="outline" size="sm" className="h-7 text-xs" onClick={() => setHoldbackIds(new Set())}>
                                    Reset Holdbacks
                                </Button>
                            </CardContent>
                        </Card>
                    )}

                    <div className="flex gap-3">
                        <Button variant="outline" onClick={() => setStep(0)} className="h-11 border-border shadow-none hover:bg-muted/50 text-foreground px-6">← Back</Button>
                        <Button onClick={() => setStep(2)} disabled={preview.transitions.length === 0} className="bg-primary text-primary-foreground shadow-none hover:bg-primary/90 h-11 px-6">
                            Continue to Confirm <ArrowRight size={16} strokeWidth={2} className="ml-2" />
                        </Button>
                    </div>
                </div>
            )}

            {/* ─── STEP 2: Confirm ─── */}
            {step === 2 && preview && (
                <div className="space-y-4">
                    <Card className="border border-red-500/30 bg-red-500/5 shadow-none rounded-lg">
                        <CardHeader><CardTitle className="text-base flex items-center gap-2 text-red-600 dark:text-red-400 font-bold tracking-tight"><Shield size={18} strokeWidth={2} className="text-red-500" />Final Confirmation Required</CardTitle></CardHeader>
                        <CardContent className="space-y-4">
                            <div className="rounded-lg bg-card border border-red-500/20 p-4 space-y-2 text-sm font-medium text-foreground">
                                <p><strong className="font-bold text-foreground">Active Academic Year:</strong> {preview.current_academic_year} → {preview.next_academic_year}</p>
                                <p><strong className="font-bold text-foreground">Students to promote:</strong> {Math.max(0, displayPromoted + displayNewExaminee - holdbackIds.size)}</p>
                                <p><strong className="font-bold text-foreground">New Examinee:</strong> {displayNewExaminee}</p>
                                <p><strong className="font-bold text-foreground">Students to archive:</strong> {preview.total_archive}</p>
                                {holdbackIds.size > 0 && (
                                    <p className="text-amber-700 dark:text-amber-300"><strong className="font-bold">Held Back (Retained in Current Class):</strong> {holdbackIds.size}</p>
                                )}
                            </div>
                            <div className="space-y-2">
                                <p className="text-sm text-destructive font-bold">Type &quot;PROMOTE&quot; to confirm this action:</p>
                                <Input value={confirmText} onChange={(e) => setConfirmText(e.target.value.toUpperCase())} placeholder="Type PROMOTE here" className="max-w-xs font-mono font-bold tracking-widest h-11" />
                            </div>
                            <div className="flex gap-3">
                                <Button variant="outline" size="lg" onClick={() => { setStep(1); setConfirmText(""); }} className="px-6">← Back</Button>
                                <Button variant="destructive" size="lg" onClick={executePromotion} disabled={confirmText !== "PROMOTE" || promoting} className="px-6">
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
                    <Card className="border border-emerald-200 dark:border-emerald-900/50 bg-emerald-50/50 dark:bg-emerald-950/20 shadow-none rounded-lg">
                        <CardContent className="py-8 text-center space-y-4">
                            <div className="h-20 w-20 rounded-full bg-emerald-100/80 dark:bg-emerald-900/40 flex items-center justify-center mx-auto mb-2">
                                <CheckCircle2 size={40} strokeWidth={2} className="text-emerald-600 dark:text-emerald-400" />
                            </div>
                            <h2 className="text-2xl font-semibold text-foreground tracking-tight">Promotion Completed Successfully</h2>
                            <p className="text-sm font-medium text-emerald-700/80 dark:text-emerald-400">{result.academic_year_from} → {result.academic_year_to}</p>
                        </CardContent>
                    </Card>

                    <div className="grid gap-3 md:grid-cols-4">
                        <Card className="border border-border shadow-none bg-card rounded-lg"><CardContent className="py-6 text-center"><p className="kpi-value text-3xl font-bold text-foreground tabular-nums">{result.promoted}</p><p className="text-[11px] font-semibold tracking-wider uppercase text-muted-foreground mt-2">Students Promoted</p></CardContent></Card>
                        <Card className="border border-border shadow-none bg-card rounded-lg"><CardContent className="py-6 text-center"><p className="kpi-value text-3xl font-bold text-foreground tabular-nums">{result.new_examinee}</p><p className="text-[11px] font-semibold tracking-wider uppercase text-muted-foreground mt-2">New Examinee</p></CardContent></Card>
                        <Card className="border border-border shadow-none bg-card rounded-lg"><CardContent className="py-6 text-center"><p className="kpi-value text-3xl font-bold text-amber-600 dark:text-amber-400 tabular-nums">{result.held_back ?? holdbackIds.size}</p><p className="text-[11px] font-semibold tracking-wider uppercase text-muted-foreground mt-2">Held Back</p></CardContent></Card>
                        <Card className="border border-border shadow-none bg-card rounded-lg"><CardContent className="py-6 text-center"><p className="kpi-value text-3xl font-bold text-muted-foreground/60 tabular-nums">{result.archived}</p><p className="text-[11px] font-semibold tracking-wider uppercase text-muted-foreground/60 mt-2">Archived</p></CardContent></Card>
                    </div>

                    <div className="flex gap-3">
                        <Button variant="outline" onClick={downloadCSV} className="h-11 border border-border shadow-none hover:bg-muted/50 text-foreground px-6"><Download size={18} strokeWidth={2} className="mr-2" />Download CSV</Button>
                        {!undone && (
                            <Button variant="outline" onClick={() => handleUndo(result.promotion_log_id)} disabled={undoing} className="h-11 border border-red-200 dark:border-red-900/50 bg-red-50/50 dark:bg-red-950/30 text-red-700 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-950/50 shadow-none px-6">
                                <RotateCcw size={18} strokeWidth={2} className="mr-2" />{undoing ? "Undoing..." : "Undo Promotion (24h)"}
                            </Button>
                        )}
                        {undone && <Badge className="bg-red-100 dark:bg-red-950/50 text-red-800 dark:text-red-300 font-bold border-0 shadow-none h-11 px-6 text-sm flex items-center">Promotion Undone</Badge>}
                    </div>
                </div>
            )}
        </div>
    );
}
