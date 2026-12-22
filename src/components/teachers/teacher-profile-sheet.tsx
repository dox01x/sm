"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { fetchAllPages } from "@/lib/supabase/fetch-all";
import { resolveEffectiveExamSubjectMarks } from "@/lib/academic-calculator";
import type { PostgrestError, SupabaseClient } from "@supabase/supabase-js";
import type { Teacher, Exam, Database } from "@/lib/database.types";
import {
    Drawer,
    DrawerBody,
    DrawerContent,
    DrawerDescription,
    DrawerHeader,
    DrawerTitle,
} from "@/components/ui/drawer";
import { EmptyState } from "@/components/ui/empty-state";
import { StatCardGroup, StatCardItem } from "@/components/ui/stat-card-group";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { Pencil, Shield, Trash2, BarChart3, Users, BookOpen, Loader2, Printer, MapPin, CreditCard } from "lucide-react";
import { printHtml } from "@/lib/print-utils";
import {
    type SchoolInfo,
    renderCompactHeader,
    renderDocTitle,
    renderSignatureBlocks,
    renderDocFooter,
    wrapInPrintHtml,
} from "@/lib/print-document-builder";
import { AddressPicker } from "@/components/common/address-picker";
import { getCachedSchoolInfo, subscribeMasterCacheInvalidation } from "@/lib/cache/master-data-cache";
import { formatTaka, getMonthName } from "@/lib/finance-utils";
import { printStaffIdCardDocument, reprintSalarySlipDocument } from "@/lib/print-staff-docs";
import { escapeHtml } from "@/lib/utils";

type TeacherProfileProps = {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    teacherId: string | null;
    onTeacherUpdated?: () => void;
    onRequestEdit?: (teacher: Teacher) => void;
    onRequestDelete?: (teacher: Teacher) => void;
};

type SubjectPerformance = {
    className: string;
    sectionName: string;
    subjectName: string;
    subjectId: string;
    classId: string;
    sectionId: string;
    totalStudents: number;
    passedCount: number;
    failedCount: number;
    averageMarks: number;
    highestMarks: number;
    passPercentage: number;
};

const days = ["Sat", "Sun", "Mon", "Tue", "Wed", "Thu"];

/** class_routines row joined with class/section/subject/room names. */
export interface TeacherRoutineRow {
    id: string;
    day_of_week: number;
    start_time: string;
    end_time: string;
    class_id: string;
    section_id: string;
    subject_id: string | null;
    classes: { name: string } | null;
    sections: { name: string } | null;
    subjects: { name: string; pass_marks: number; full_marks: number } | null;
    rooms: { name: string } | null;
}

export interface TeacherLeaveRow {
    id: string;
    start_date: string;
    end_date: string;
    reason: string | null;
    status: string;
    created_at: string;
}

export interface TeacherProxyRow {
    id: string;
    assignment_date: string;
    routine_id: string;
    original_teacher_id: string;
    proxy_teacher_id: string;
    created_at: string;
}

export interface TeacherSalaryConfigRow {
    id: string;
    basic_salary: number;
    allowances: Record<string, number> | null;
    deductions: Record<string, number> | null;
    effective_from: string;
    is_active: boolean | null;
}

export interface TeacherSalaryPaymentRow {
    id: string;
    slip_number: string;
    month: number;
    year: number;
    basic_salary?: number | null;
    allowances?: unknown;
    deductions?: unknown;
    gross_salary?: number | null;
    net_salary: number;
    payment_date: string | null;
    payment_method: string | null;
}

interface CachedTeacherProfile {
    teacher: Teacher;
    routineRows: TeacherRoutineRow[];
    leaveRows: TeacherLeaveRow[];
    proxyRows: TeacherProxyRow[];
    salaryConfig: TeacherSalaryConfigRow | null;
    salaryPayments: TeacherSalaryPaymentRow[];
    timestamp: number;
}

const teacherProfileCache = new Map<string, CachedTeacherProfile>();

let teacherMasterDataCache: { schoolInfo: SchoolInfo | null; exams: Exam[]; timestamp: number } | null = null;
const MASTER_TTL = 5 * 60 * 1000;

subscribeMasterCacheInvalidation(() => {
    teacherMasterDataCache = null;
    teacherProfileCache.clear();
});

async function getTeacherMasterData(supabase: SupabaseClient<Database>) {
    const now = Date.now();
    if (teacherMasterDataCache && (now - teacherMasterDataCache.timestamp) < MASTER_TTL) {
        return teacherMasterDataCache;
    }
    const [cachedSchoolInfo, examsRes] = await Promise.all([
        getCachedSchoolInfo(),
        supabase.from("exams").select("id,name,exam_type,term,created_at").order("term").order("exam_type"),
    ]);
    if (examsRes.error) {
        console.error("Failed to load exams in TeacherProfileSheet:", examsRes.error);
    }
    teacherMasterDataCache = {
        schoolInfo: cachedSchoolInfo || null,
        exams: examsRes.data || [],
        timestamp: now,
    };
    return teacherMasterDataCache;
}

export async function prefetchTeacherProfile(teacherId: string) {
    if (!teacherId) return;
    const cached = teacherProfileCache.get(teacherId);
    if (cached && (Date.now() - cached.timestamp) < 120000) return;

    try {
        const supabase = createClient();
        const [teacherRes, routineRes, leaveRes, proxyRes, configRes, salaryRes] = await Promise.all([
            supabase
                .from("teachers")
                .select("id,name,phone,email,subject_specialty,designation,address,proxy_count,created_at")
                .eq("id", teacherId)
                .maybeSingle(),
            fetchAllPages<TeacherRoutineRow>((from, to) =>
                supabase
                    .from("class_routines")
                    .select("id,day_of_week,start_time,end_time,class_id,section_id,subject_id,classes(name),sections(name),subjects(name,pass_marks,full_marks),rooms(name)")
                    .eq("teacher_id", teacherId)
                    .order("day_of_week")
                    .order("start_time")
                    .order("id")
                    .range(from, to) as unknown as PromiseLike<{
                        data: TeacherRoutineRow[] | null;
                        error: PostgrestError | null;
                    }>
            ),
            fetchAllPages<TeacherLeaveRow>((from, to) =>
                supabase
                    .from("leave_requests")
                    .select("id,start_date,end_date,reason,status,created_at")
                    .eq("teacher_id", teacherId)
                    .order("created_at", { ascending: false })
                    .order("id")
                    .range(from, to) as unknown as PromiseLike<{
                        data: TeacherLeaveRow[] | null;
                        error: PostgrestError | null;
                    }>
            ),
            fetchAllPages<TeacherProxyRow>((from, to) =>
                supabase
                    .from("proxy_assignments")
                    .select("id,assignment_date,routine_id,original_teacher_id,proxy_teacher_id,created_at")
                    .or(`original_teacher_id.eq.${teacherId},proxy_teacher_id.eq.${teacherId}`)
                    .order("assignment_date", { ascending: false })
                    .order("id")
                    .range(from, to) as unknown as PromiseLike<{
                        data: TeacherProxyRow[] | null;
                        error: PostgrestError | null;
                    }>
            ),
            supabase
                .from("staff_salary_config")
                .select("id,basic_salary,allowances,deductions,effective_from,is_active")
                .eq("staff_id", teacherId)
                .eq("is_active", true)
                .maybeSingle(),
            supabase
                .from("salary_payments")
                .select("id,slip_number,month,year,basic_salary,allowances,deductions,gross_salary,net_salary,payment_date,payment_method")
                .eq("staff_id", teacherId)
                .order("payment_date", { ascending: false })
                .limit(12),
        ]);

        if (teacherRes.error || routineRes.error || leaveRes.error || proxyRes.error || configRes.error || salaryRes.error) {
            return;
        }

        if (teacherRes.data) {
            teacherProfileCache.set(teacherId, {
                teacher: teacherRes.data,
                routineRows: routineRes.data || [],
                leaveRows: leaveRes.data || [],
                proxyRows: proxyRes.data || [],
                salaryConfig: (configRes.data as TeacherSalaryConfigRow | null) || null,
                salaryPayments: (salaryRes.data || []) as TeacherSalaryPaymentRow[],
                timestamp: Date.now(),
            });
        }
    } catch {
        // Ignore background prefetch errors
    }
}

export function TeacherProfileSheet({
    open,
    onOpenChange,
    teacherId,
    onTeacherUpdated,
    onRequestEdit,
    onRequestDelete,
}: TeacherProfileProps) {
    const supabase = useMemo(() => createClient(), []);
    const [loading, setLoading] = useState(false);
    const [teacher, setTeacher] = useState<Teacher | null>(null);
    const [routineRows, setRoutineRows] = useState<TeacherRoutineRow[]>([]);
    const [leaveRows, setLeaveRows] = useState<TeacherLeaveRow[]>([]);
    const [proxyRows, setProxyRows] = useState<TeacherProxyRow[]>([]);
    const [salaryConfig, setSalaryConfig] = useState<TeacherSalaryConfigRow | null>(null);
    const [salaryPayments, setSalaryPayments] = useState<TeacherSalaryPaymentRow[]>([]);
    const [actionForm, setActionForm] = useState({
        name: "",
        phone: "",
        email: "",
        subject_specialty: "",
        designation: "",
        address: "",
    });
    const [saving, setSaving] = useState(false);

    // Student Performance state
    const [perfLoading, setPerfLoading] = useState(false);
    const [subjectPerformance, setSubjectPerformance] = useState<SubjectPerformance[]>([]);
    const [availableExams, setAvailableExams] = useState<Exam[]>([]);
    const [selectedExamId, setSelectedExamId] = useState<string>("");
    const [academicYear, setAcademicYear] = useState<string>("");
    const [schoolInfo, setSchoolInfo] = useState<SchoolInfo | null>(null);

    useEffect(() => {
        if (!open || !teacherId) return;
        let cancelled = false;

        void (async () => {
            // Check in-memory cache for instant rendering
            const cached = teacherProfileCache.get(teacherId);
            if (cached) {
                setTeacher(cached.teacher);
                setRoutineRows(cached.routineRows);
                setLeaveRows(cached.leaveRows);
                setProxyRows(cached.proxyRows);
                setSalaryConfig(cached.salaryConfig);
                setSalaryPayments(cached.salaryPayments);
                setActionForm({
                    name: cached.teacher.name || "",
                    phone: cached.teacher.phone || "",
                    email: cached.teacher.email || "",
                    subject_specialty: cached.teacher.subject_specialty || "",
                    designation: cached.teacher.designation || "",
                    address: cached.teacher.address || "",
                });
                setLoading(false);
            } else {
                setLoading(true);
            }

            const [teacherRes, routineRes, leaveRes, proxyRes, configRes, salaryRes] = await Promise.all([
                supabase
                    .from("teachers")
                    .select("id,name,phone,email,subject_specialty,designation,address,proxy_count,created_at")
                    .eq("id", teacherId)
                    .maybeSingle(),
                fetchAllPages<TeacherRoutineRow>((from, to) =>
                    supabase
                        .from("class_routines")
                        .select("id,day_of_week,start_time,end_time,class_id,section_id,subject_id,classes(name),sections(name),subjects(name,pass_marks,full_marks),rooms(name)")
                        .eq("teacher_id", teacherId)
                        .order("day_of_week")
                        .order("start_time")
                        .order("id")
                        .range(from, to) as unknown as PromiseLike<{
                            data: TeacherRoutineRow[] | null;
                            error: PostgrestError | null;
                        }>
                ),
                fetchAllPages<TeacherLeaveRow>((from, to) =>
                    supabase
                        .from("leave_requests")
                        .select("id,start_date,end_date,reason,status,created_at")
                        .eq("teacher_id", teacherId)
                        .order("created_at", { ascending: false })
                        .order("id")
                        .range(from, to) as unknown as PromiseLike<{
                            data: TeacherLeaveRow[] | null;
                            error: PostgrestError | null;
                        }>
                ),
                fetchAllPages<TeacherProxyRow>((from, to) =>
                    supabase
                        .from("proxy_assignments")
                        .select("id,assignment_date,routine_id,original_teacher_id,proxy_teacher_id,created_at")
                        .or(`original_teacher_id.eq.${teacherId},proxy_teacher_id.eq.${teacherId}`)
                        .order("assignment_date", { ascending: false })
                        .order("id")
                        .range(from, to) as unknown as PromiseLike<{
                            data: TeacherProxyRow[] | null;
                            error: PostgrestError | null;
                        }>
                ),
                supabase
                    .from("staff_salary_config")
                    .select("id,basic_salary,allowances,deductions,effective_from,is_active")
                    .eq("staff_id", teacherId)
                    .eq("is_active", true)
                    .maybeSingle(),
                supabase
                    .from("salary_payments")
                    .select("id,slip_number,month,year,basic_salary,allowances,deductions,gross_salary,net_salary,payment_date,payment_method")
                    .eq("staff_id", teacherId)
                    .order("payment_date", { ascending: false })
                    .limit(12),
            ]);

            if (cancelled) return;
            if (teacherRes.error || !teacherRes.data) {
                if (teacherRes.error) {
                    toast.error("Failed to load teacher profile.");
                }
                setLoading(false);
                return;
            }
            if (routineRes.error || leaveRes.error || proxyRes.error || configRes.error || salaryRes.error) {
                console.error("Partial error loading teacher details:", {
                    routineError: routineRes.error,
                    leaveError: leaveRes.error,
                    proxyError: proxyRes.error,
                    configError: configRes.error,
                    salaryError: salaryRes.error,
                });
                toast.error("Some teacher activity records failed to load.");
            }

            const fetchedTeacher = teacherRes.data;
            const fetchedRoutines = routineRes.data || [];
            const fetchedLeaves = leaveRes.data || [];
            const fetchedProxies = proxyRes.data || [];
            const fetchedConfig = (configRes.data as TeacherSalaryConfigRow | null) || null;
            const fetchedSalary = (salaryRes.data || []) as TeacherSalaryPaymentRow[];

            teacherProfileCache.set(teacherId, {
                teacher: fetchedTeacher,
                routineRows: fetchedRoutines,
                leaveRows: fetchedLeaves,
                proxyRows: fetchedProxies,
                salaryConfig: fetchedConfig,
                salaryPayments: fetchedSalary,
                timestamp: Date.now(),
            });

            setTeacher(fetchedTeacher);
            setRoutineRows(fetchedRoutines);
            setLeaveRows(fetchedLeaves);
            setProxyRows(fetchedProxies);
            setSalaryConfig(fetchedConfig);
            setSalaryPayments(fetchedSalary);
            setActionForm({
                name: fetchedTeacher.name || "",
                phone: fetchedTeacher.phone || "",
                email: fetchedTeacher.email || "",
                subject_specialty: fetchedTeacher.subject_specialty || "",
                designation: fetchedTeacher.designation || "",
                address: fetchedTeacher.address || "",
            });
            setLoading(false);
        })();

        return () => {
            cancelled = true;
        };
    }, [open, teacherId, supabase]);

    // Student performance calculation supporting Semester + Standalone exams
    useEffect(() => {
        if (!open || !teacherId) return;
        let cancelled = false;

        void (async () => {
            setPerfLoading(true);
            // 1. Get cached master data
            const master = await getTeacherMasterData(supabase);
            if (cancelled) return;
            const year = master.schoolInfo?.current_academic_year || new Date().getFullYear().toString();
            setAcademicYear(year);
            setSchoolInfo(master.schoolInfo);

            // Filter out standalone MCT exams so only Semester and Standalone main exams appear
            const validExams = (master.exams || []).filter((e) => e.exam_type !== "mct");
            setAvailableExams(validExams);

            // Default to first available exam only when no selection has been made yet (preserve explicit "all")
            const activeExamId = selectedExamId || (validExams[0]?.id || "all");
            if (!selectedExamId && activeExamId) {
                setSelectedExamId(activeExamId);
            }

            // 2. Extract assignments from routine rows or fetch if not ready
            let routines: TeacherRoutineRow[] = routineRows;
            if (!routines || routines.length === 0) {
                const { data, error: rErr } = await fetchAllPages<TeacherRoutineRow>((from, to) =>
                    supabase
                        .from("class_routines")
                        .select("id,class_id,section_id,subject_id,classes(name),sections(name),subjects(name,pass_marks,full_marks)")
                        .eq("teacher_id", teacherId)
                        .order("id")
                        .range(from, to) as unknown as PromiseLike<{
                            data: TeacherRoutineRow[] | null;
                            error: PostgrestError | null;
                        }>
                );
                if (cancelled) return;
                if (rErr) {
                    toast.error("Failed to load teacher assignments.");
                    setSubjectPerformance([]);
                    setPerfLoading(false);
                    return;
                }
                routines = data || [];
            }

            if (!routines || routines.length === 0) {
                setSubjectPerformance([]);
                setPerfLoading(false);
                return;
            }

            // Deduplicate assignments
            const uniqueAssignmentsMap = new Map<string, TeacherRoutineRow>();
            for (const r of routines) {
                if (!r.class_id || !r.section_id || !r.subject_id) continue;
                const key = `${r.class_id}-${r.section_id}-${r.subject_id}`;
                if (!uniqueAssignmentsMap.has(key)) {
                    uniqueAssignmentsMap.set(key, r);
                }
            }

            const uniqueAssignments = Array.from(uniqueAssignmentsMap.values());
            if (uniqueAssignments.length === 0) {
                setSubjectPerformance([]);
                setPerfLoading(false);
                return;
            }

            const classIds = [...new Set(uniqueAssignments.map((u) => u.class_id).filter((v): v is string => Boolean(v)))];
            const sectionIds = [...new Set(uniqueAssignments.map((u) => u.section_id).filter((v): v is string => Boolean(v)))];
            const subjectIds = [...new Set(uniqueAssignments.map((u) => u.subject_id).filter((v): v is string => Boolean(v)))];

            // 3. Paginated fetch of all students in these classes & sections
            const { data: studentsData, error: studentsErr } = await fetchAllPages<{
                id: string;
                class_id: string;
                section_id: string;
            }>((from, to) =>
                supabase
                    .from("students")
                    .select("id, class_id, section_id")
                    .in("class_id", classIds)
                    .in("section_id", sectionIds)
                    .order("id")
                    .range(from, to) as unknown as PromiseLike<{
                        data: { id: string; class_id: string; section_id: string }[] | null;
                        error: PostgrestError | null;
                    }>
            );

            if (cancelled) return;
            if (studentsErr) {
                toast.error("Failed to load students for performance report.");
                setSubjectPerformance([]);
                setPerfLoading(false);
                return;
            }
            if (!studentsData || studentsData.length === 0) {
                setSubjectPerformance([]);
                setPerfLoading(false);
                return;
            }

            const allStudentIds = studentsData.map((s) => s.id);

            // 4. Check if selected exam has a paired MCT exam (for semester exams)
            const currentExamId = activeExamId;
            const selectedExam = (master.exams || []).find((e) => e.id === currentExamId);
            const pairedMct =
                selectedExam && selectedExam.exam_type === "semester" && selectedExam.term
                    ? (master.exams || []).find((e) => e.exam_type === "mct" && e.term === selectedExam.term)
                    : null;

            const examIdsToFetch: string[] = [];
            if (currentExamId !== "all") {
                examIdsToFetch.push(currentExamId);
                if (pairedMct) {
                    examIdsToFetch.push(pairedMct.id);
                }
            }

            // 5. Batch & paginate marks and configs for these students & subjects
            interface PerfMarkRow {
                id: string;
                student_id: string;
                subject_id: string;
                exam_id: string;
                total: number | null;
            }
            interface PerfConfigRow {
                id: string;
                exam_id: string;
                subject_id: string;
                full_marks: number;
                pass_marks?: number | null;
                weight_percent: number;
            }

            const STUDENT_CHUNK_SIZE = 200;
            const fetchMarksChunked = async (): Promise<{ data: PerfMarkRow[]; error: PostgrestError | null }> => {
                const allRows: PerfMarkRow[] = [];
                for (let i = 0; i < allStudentIds.length; i += STUDENT_CHUNK_SIZE) {
                    const idChunk = allStudentIds.slice(i, i + STUDENT_CHUNK_SIZE);
                    const { data, error } = await fetchAllPages<PerfMarkRow>((from, to) => {
                        let q = supabase
                            .from("marks")
                            .select("id, student_id, subject_id, exam_id, total")
                            .in("subject_id", subjectIds)
                            .eq("academic_year", year)
                            .in("student_id", idChunk)
                            .order("id")
                            .range(from, to);
                        if (examIdsToFetch.length > 0) {
                            q = q.in("exam_id", examIdsToFetch);
                        }
                        return q as unknown as PromiseLike<{
                            data: PerfMarkRow[] | null;
                            error: PostgrestError | null;
                        }>;
                    });
                    if (error) return { data: [], error };
                    if (data) allRows.push(...data);
                }
                return { data: allRows, error: null };
            };

            const configExamIds = examIdsToFetch.length > 0 ? examIdsToFetch : (master.exams || []).map((e) => e.id);
            const [marksRes, configsRes] = await Promise.all([
                fetchMarksChunked(),
                configExamIds.length > 0
                    ? (async () => {
                        const primary = await fetchAllPages<PerfConfigRow>((from, to) =>
                            supabase
                                .from("exam_subject_config")
                                .select("id, exam_id, subject_id, full_marks, pass_marks, weight_percent")
                                .in("subject_id", subjectIds)
                                .in("exam_id", configExamIds)
                                .order("id")
                                .range(from, to) as unknown as PromiseLike<{
                                    data: PerfConfigRow[] | null;
                                    error: PostgrestError | null;
                                }>
                        );
                        if (!primary.error) return primary;
                        return fetchAllPages<PerfConfigRow>((from, to) =>
                            supabase
                                .from("exam_subject_config")
                                .select("id, exam_id, subject_id, full_marks, weight_percent")
                                .in("subject_id", subjectIds)
                                .in("exam_id", configExamIds)
                                .order("id")
                                .range(from, to) as unknown as PromiseLike<{
                                    data: PerfConfigRow[] | null;
                                    error: PostgrestError | null;
                                }>
                        );
                    })()
                    : Promise.resolve({ data: [] as PerfConfigRow[], error: null }),
            ]);

            if (cancelled) return;
            if (marksRes.error || configsRes.error) {
                toast.error("Failed to load exam marks for performance report.");
                setSubjectPerformance([]);
                setPerfLoading(false);
                return;
            }
            const marks = marksRes.data || [];
            const configs = configsRes.data || [];

            // 6. In-memory JavaScript calculation matching official term and standalone results
            const perfResults: SubjectPerformance[] = [];
            for (const r of uniqueAssignments) {
                const classSectionStudents = studentsData.filter(
                    (s) => s.class_id === r.class_id && s.section_id === r.section_id
                );

                const studentCalculations: { total: number; passed: boolean }[] = [];
                const subjectMeta = {
                    full_marks: Number(r.subjects?.full_marks ?? 0),
                    pass_marks: Number(r.subjects?.pass_marks ?? 0),
                };

                for (const st of classSectionStudents) {
                    if (selectedExam && pairedMct) {
                        // Semester Exam with MCT Pairing (1st Semester, 2nd Semester, etc.)
                        const sM = marks.find(
                            (m) => m.student_id === st.id && m.subject_id === r.subject_id && m.exam_id === currentExamId
                        );
                        const mM = marks.find(
                            (m) => m.student_id === st.id && m.subject_id === r.subject_id && m.exam_id === pairedMct.id
                        );

                        if (!sM && !mM) continue;

                        const mC = configs.find(
                            (c) => c.exam_id === pairedMct.id && c.subject_id === r.subject_id
                        );
                        const sC = configs.find(
                            (c) => c.exam_id === currentExamId && c.subject_id === r.subject_id
                        );
                        const hasMct = Boolean(mC || mM);
                        const resolved = resolveEffectiveExamSubjectMarks({
                            subject: subjectMeta,
                            exam: selectedExam,
                            examConfig: sC ?? null,
                            pairedMctConfig: hasMct ? (mC ?? null) : null,
                            isCombinedWithMct: hasMct,
                            applyWeight: hasMct,
                        });
                        const mctW = mC?.weight_percent ?? 100;
                        const semW = sC?.weight_percent ?? 100;
                        const mctO = Number(mM?.total || 0);
                        const semO = Number(sM?.total || 0);
                        const combined = hasMct
                            ? Math.round(((mctO * (mctW / 100)) + (semO * (semW / 100))) * 100) / 100
                            : semO;

                        studentCalculations.push({
                            total: combined,
                            passed: combined >= resolved.passMarks,
                        });
                    } else if (currentExamId !== "all") {
                        // Standalone Exam (e.g. Pre-Test, Test, Model Test, MCT) or Non-paired Exam
                        const sM = marks.find(
                            (m) => m.student_id === st.id && m.subject_id === r.subject_id && m.exam_id === currentExamId
                        );
                        if (!sM) continue;

                        const sC = configs.find(
                            (c) => c.exam_id === currentExamId && c.subject_id === r.subject_id
                        );
                        const resolved = resolveEffectiveExamSubjectMarks({
                            subject: subjectMeta,
                            exam: selectedExam ?? null,
                            examConfig: sC ?? null,
                            isCombinedWithMct: false,
                            applyWeight: false,
                        });
                        const semO = Number(sM.total || 0);

                        studentCalculations.push({
                            total: semO,
                            passed: semO >= resolved.passMarks,
                        });
                    } else {
                        // "All Exams" - Evaluates all semester terms and standalone exams
                        const termScores: number[] = [];
                        const termPassed: boolean[] = [];
                        for (const examItem of validExams) {
                            const pMct = examItem.exam_type === "semester" && examItem.term
                                ? (master.exams || []).find((e) => e.exam_type === "mct" && e.term === examItem.term)
                                : null;
                            const sM = marks.find(
                                (m) => m.student_id === st.id && m.subject_id === r.subject_id && m.exam_id === examItem.id
                            );
                            const mM = pMct ? marks.find(
                                (m) => m.student_id === st.id && m.subject_id === r.subject_id && m.exam_id === pMct.id
                            ) : null;

                            if (!sM && !mM) continue;

                            const mC = pMct ? configs.find(
                                (c) => c.exam_id === pMct.id && c.subject_id === r.subject_id
                            ) : null;
                            const sC = configs.find(
                                (c) => c.exam_id === examItem.id && c.subject_id === r.subject_id
                            );
                            const hasMct = Boolean(pMct && (mC || mM));
                            const resolved = resolveEffectiveExamSubjectMarks({
                                subject: subjectMeta,
                                exam: examItem,
                                examConfig: sC ?? null,
                                pairedMctConfig: hasMct ? (mC ?? null) : null,
                                isCombinedWithMct: hasMct,
                                applyWeight: hasMct,
                            });
                            const mctW = mC?.weight_percent ?? 100;
                            const semW = sC?.weight_percent ?? 100;
                            const mctO = Number(mM?.total || 0);
                            const semO = Number(sM?.total || 0);
                            const combined = hasMct
                                ? Math.round(((mctO * (mctW / 100)) + (semO * (semW / 100))) * 100) / 100
                                : semO;
                            termScores.push(combined);
                            termPassed.push(combined >= resolved.passMarks);
                        }

                        if (termScores.length === 0) continue;
                        const avgTermScore = termScores.reduce((a, b) => a + b, 0) / termScores.length;
                        studentCalculations.push({
                            total: Math.round(avgTermScore * 100) / 100,
                            passed: termPassed.every(Boolean),
                        });
                    }
                }

                if (studentCalculations.length === 0) continue;

                const totalStudents = studentCalculations.length;
                const passedCount = studentCalculations.filter((c) => c.passed).length;
                const failedCount = totalStudents - passedCount;
                const totals = studentCalculations.map((c) => c.total);
                const averageMarks = totals.reduce((a, b) => a + b, 0) / totalStudents;
                const highestMarks = Math.max(...totals);

                perfResults.push({
                    className: r.classes?.name || "-",
                    sectionName: r.sections?.name || "-",
                    subjectName: r.subjects?.name || "-",
                    subjectId: r.subject_id || "",
                    classId: r.class_id,
                    sectionId: r.section_id,
                    totalStudents,
                    passedCount,
                    failedCount,
                    averageMarks: Math.round(averageMarks * 100) / 100,
                    highestMarks,
                    passPercentage: Math.round((passedCount / totalStudents) * 100),
                });
            }

            if (cancelled) return;
            setSubjectPerformance(perfResults);
            setPerfLoading(false);
        })();

        return () => {
            cancelled = true;
        };
    }, [open, teacherId, selectedExamId, routineRows, supabase]);

    const timetable = useMemo(() => {
        const table: Record<string, TeacherRoutineRow[]> = {};
        for (const d of days) table[d] = [];
        for (const row of routineRows) {
            const key = days[row.day_of_week] || "Sat";
            if (!table[key]) table[key] = [];
            table[key].push(row);
        }
        return table;
    }, [routineRows]);

    const salaryNumbers = useMemo(() => {
        if (!salaryConfig) return { basic: 0, allowances: 0, deductions: 0, net: 0 };
        const allowances = Object.values((salaryConfig.allowances || {}) as Record<string, unknown>).reduce(
            (sum: number, value: unknown) => sum + Number(value),
            0
        );
        const deductions = Object.values((salaryConfig.deductions || {}) as Record<string, unknown>).reduce(
            (sum: number, value: unknown) => sum + Number(value),
            0
        );
        const basic = Number(salaryConfig.basic_salary || 0);
        return { basic, allowances, deductions, net: basic + allowances - deductions };
    }, [salaryConfig]);

    // Performance summary
    const perfSummary = useMemo(() => {
        if (subjectPerformance.length === 0) return { totalStudents: 0, overallPassRate: 0, avgScore: 0 };
        const totalStudents = subjectPerformance.reduce((s, p) => s + p.totalStudents, 0);
        const totalPassed = subjectPerformance.reduce((s, p) => s + p.passedCount, 0);
        const weightedAvg =
            subjectPerformance.reduce((s, p) => s + p.averageMarks * p.totalStudents, 0) / (totalStudents || 1);
        return {
            totalStudents,
            overallPassRate: totalStudents ? Math.round((totalPassed / totalStudents) * 100) : 0,
            avgScore: Math.round(weightedAvg * 100) / 100,
        };
    }, [subjectPerformance]);

    const handleSaveInline = async () => {
        if (!teacher) return;
        setSaving(true);
        const { data, error } = await supabase
            .from("teachers")
            .update({
                name: actionForm.name.trim(),
                phone: actionForm.phone.trim(),
                email: actionForm.email.trim(),
                subject_specialty: actionForm.subject_specialty.trim(),
                designation: actionForm.designation.trim(),
                address: actionForm.address.trim(),
            })
            .eq("id", teacher.id)
            .select("id,name,phone,email,subject_specialty,designation,address,proxy_count,created_at")
            .single();
        setSaving(false);
        if (error) {
            toast.error(error.message);
            return;
        }
        setTeacher(data);
        if (data) {
            const cached = teacherProfileCache.get(teacher.id);
            if (cached) {
                teacherProfileCache.set(teacher.id, { ...cached, teacher: data, timestamp: Date.now() });
            }
        }
        onTeacherUpdated?.();
        toast.success("Teacher profile updated");
    };

    // Print Performance Report Function
    const handlePrintPerformanceReport = () => {
        if (!teacher) return;
        if (subjectPerformance.length === 0) {
            toast.info("No exam performance records available to print.");
            return;
        }

        const selectedExamObj = availableExams.find((e) => e.id === selectedExamId);
        const examLabel = selectedExamId === "all" ? "All Evaluated Exams" : selectedExamObj?.name || selectedExamId;

        const rowsHTML = subjectPerformance
            .map((perf) => {
                return `
                    <tr>
                        <td data-emphasis="true" style="text-align: left;">${escapeHtml(perf.subjectName)}</td>
                        <td class="pd-text-center">${escapeHtml(perf.className)} / ${escapeHtml(perf.sectionName)}</td>
                        <td class="pd-num" data-emphasis="true">${perf.totalStudents}</td>
                        <td class="pd-num" data-emphasis="true" style="color: #157A4A;">${perf.passedCount}</td>
                        <td class="pd-num" data-emphasis="true" style="${perf.failedCount > 0 ? "color: #B91C1C;" : ""}">${perf.failedCount}</td>
                        <td class="pd-num" data-emphasis="true">${perf.passPercentage}%</td>
                        <td class="pd-num">${perf.averageMarks}</td>
                        <td class="pd-num" data-emphasis="true">${perf.highestMarks}</td>
                    </tr>
                `;
            })
            .join("");

        const headerHtml = renderCompactHeader(schoolInfo);
        const titleHtml = renderDocTitle("TEACHER STUDENT PERFORMANCE REPORT");

        const metaRowHtml = `
            <div class="pd-meta-row">
                <div><strong>FACULTY:</strong> ${escapeHtml(teacher.name)} &nbsp;|&nbsp; <strong>DESIGNATION:</strong> ${escapeHtml(teacher.designation || "Teacher")}</div>
                <div><strong>EXAMINATION:</strong> ${escapeHtml(examLabel)}</div>
                <div><strong>SESSION:</strong> ${escapeHtml(academicYear)}</div>
                <div><strong>SUBJECTS:</strong> ${subjectPerformance.length}</div>
            </div>
        `;

        const statTableHtml = `
            <table class="pd-table" style="margin-bottom: 5mm; text-align: center;">
                <tbody>
                    <tr style="background: var(--p-fill);">
                        <td data-emphasis="true" style="width: 25%; font-size: 8.5pt; color: var(--p-ink-2);">Total Students</td>
                        <td data-emphasis="true" style="width: 25%; font-size: 8.5pt; color: var(--p-ink-2);">Overall Pass Rate</td>
                        <td data-emphasis="true" style="width: 25%; font-size: 8.5pt; color: var(--p-ink-2);">Overall Avg Score</td>
                        <td data-emphasis="true" style="width: 25%; font-size: 8.5pt; color: var(--p-ink-2);">Subjects Taught</td>
                    </tr>
                    <tr>
                        <td class="pd-stat-num" style="font-size: 13pt; color: var(--p-ink);">${perfSummary.totalStudents}</td>
                        <td class="pd-stat-num" style="font-size: 13pt; color: var(--p-ink);">${perfSummary.overallPassRate}%</td>
                        <td class="pd-stat-num" style="font-size: 13pt; color: var(--p-ink);">${perfSummary.avgScore}</td>
                        <td class="pd-stat-num" style="font-size: 13pt; color: var(--p-ink);">${subjectPerformance.length}</td>
                    </tr>
                </tbody>
            </table>
        `;

        const performanceTableHtml = `
            <div class="pd-section-title" style="font-size: 10.5pt; font-weight: 700; margin: 4mm 0 2mm; text-transform: uppercase; color: var(--p-ink);">Subject-wise Student Performance Details</div>
            <table class="pd-table" style="margin-bottom: 5mm;">
                <thead>
                    <tr>
                        <th style="text-align: left; width: 45mm;">Subject</th>
                        <th class="pd-text-center">Class & Section</th>
                        <th class="pd-num">Students</th>
                        <th class="pd-num">Passed</th>
                        <th class="pd-num">Failed</th>
                        <th class="pd-num">Pass Rate</th>
                        <th class="pd-num">Avg Mark</th>
                        <th class="pd-num">Highest</th>
                    </tr>
                </thead>
                <tbody>
                    ${rowsHTML}
                </tbody>
            </table>
        `;

        const sigsHtml = renderSignatureBlocks([
            { title: "Subject Teacher" },
            { title: "Exam Controller" },
            { title: "Principal" },
        ]);

        const footerHtml = renderDocFooter({
            docNo: `FacultyPerf-${teacher.id.slice(0, 8)}-${academicYear}`,
            website: schoolInfo?.website || undefined,
        });

        const bodyContent = `
            ${headerHtml}
            ${titleHtml}
            ${metaRowHtml}
            ${statTableHtml}
            ${performanceTableHtml}
            ${sigsHtml}
            ${footerHtml}
        `;

        const html = wrapInPrintHtml({
            title: `Performance_Report_${teacher.name}`,
            body: bodyContent,
            orientation: "portrait",
            theme: "minimal",
            minimalVariant: "flow",
            school: schoolInfo,
        });

        printHtml(html);
    };

    return (
        <Drawer open={open} onOpenChange={onOpenChange}>
            <DrawerContent side="right" size="xl" className="bg-background">
                <DrawerHeader>
                    <DrawerTitle>Teacher Profile</DrawerTitle>
                    <DrawerDescription>
                        Faculty profile, weekly routine, student performance, leave, and payroll history.
                    </DrawerDescription>
                </DrawerHeader>
                <DrawerBody className="space-y-6 min-w-0 overflow-x-hidden">
                    {loading && !teacher ? (
                        <div className="flex flex-col items-center justify-center py-20 text-sm text-text-muted gap-2.5">
                            <Loader2 className="animate-spin h-5 w-5 text-primary" />
                            <span>Loading teacher profile...</span>
                        </div>
                    ) : (
                        <>
                            {/* Header Summary Card */}
                            <div className="rounded-xl bg-surface-sunken/70 p-4 sm:p-5">
                                <div className="flex items-start justify-between gap-4 flex-col sm:flex-row">
                                    <div className="flex items-center gap-3.5 min-w-0 w-full sm:w-auto">
                                        <div className="size-12 sm:size-14 rounded-xl flex items-center justify-center text-lg sm:text-xl font-semibold bg-[var(--primary-tint)] text-primary border border-primary/20 shrink-0">
                                            {teacher?.name?.charAt(0)?.toUpperCase() || "T"}
                                        </div>
                                        <div className="min-w-0">
                                            <h3 className="text-xl sm:text-2xl font-semibold text-foreground tracking-[-0.02em] truncate">
                                                {teacher?.name}
                                            </h3>
                                            <p className="text-[13px] text-text-muted mt-0.5 truncate">
                                                {teacher?.designation || "Teacher"}
                                                {teacher?.subject_specialty ? ` • ${teacher.subject_specialty}` : ""}
                                            </p>
                                        </div>
                                    </div>
                                    <div className="flex items-center gap-2 flex-wrap w-full sm:w-auto">
                                        <Button
                                            size="sm"
                                            variant="outline"
                                            onClick={() =>
                                                teacher &&
                                                void printStaffIdCardDocument(
                                                    {
                                                        id: teacher.id,
                                                        name: teacher.name,
                                                        designation: teacher.designation || "Faculty",
                                                        roleType: "teacher",
                                                        subjectSpecialty: teacher.subject_specialty || undefined,
                                                        phone: teacher.phone || undefined,
                                                        email: teacher.email || undefined,
                                                        address: teacher.address || undefined,
                                                    },
                                                    academicYear || undefined
                                                )
                                            }
                                            className="gap-1.5"
                                        >
                                            <CreditCard className="h-4 w-4" strokeWidth={1.6} />
                                            Print ID Card
                                        </Button>
                                        <Button size="sm" variant="secondary" onClick={handlePrintPerformanceReport} className="gap-1.5">
                                            <Printer className="h-4 w-4" strokeWidth={1.6} />
                                            Print Audit Report
                                        </Button>
                                        <Button size="sm" onClick={() => teacher && onRequestEdit?.(teacher)} className="gap-1.5">
                                            <Pencil className="h-4 w-4" strokeWidth={1.6} />
                                            Edit
                                        </Button>
                                    </div>
                                </div>
                            </div>

                            <Tabs defaultValue="overview" className="space-y-4 min-w-0 w-full">
                                <TabsList className="w-full justify-start overflow-x-auto no-scrollbar">
                                    <TabsTrigger value="overview">Overview</TabsTrigger>
                                    <TabsTrigger value="routine">Class Routine</TabsTrigger>
                                    <TabsTrigger value="attendance">Attendance &amp; Proxy</TabsTrigger>
                                    <TabsTrigger value="performance">Student Performance</TabsTrigger>
                                    <TabsTrigger value="payroll">Payroll</TabsTrigger>
                                    <TabsTrigger value="actions">Actions</TabsTrigger>
                                </TabsList>

                                <TabsContent value="overview" className="space-y-4 min-w-0">
                                    <Card className="min-w-0 overflow-hidden">
                                        <CardHeader><CardTitle className="text-sm">Contact &amp; Responsibilities</CardTitle></CardHeader>
                                        <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                                            <div className="min-w-0">
                                                <p className="text-text-muted text-[13px] font-medium mb-1">Phone</p>
                                                <p className="font-medium text-foreground tabular-nums break-words">{teacher?.phone || "—"}</p>
                                            </div>
                                            <div className="min-w-0">
                                                <p className="text-text-muted text-[13px] font-medium mb-1">Email</p>
                                                <p className="font-medium text-foreground break-all">{teacher?.email || "—"}</p>
                                            </div>
                                            <div className="min-w-0">
                                                <p className="text-text-muted text-[13px] font-medium mb-1">Designation</p>
                                                <p className="font-medium text-foreground break-words">{teacher?.designation || "—"}</p>
                                            </div>
                                            <div className="min-w-0">
                                                <p className="text-text-muted text-[13px] font-medium mb-1">Subject Specialty</p>
                                                <p className="font-medium text-foreground break-words">{teacher?.subject_specialty || "—"}</p>
                                            </div>
                                            <div className="min-w-0">
                                                <p className="text-text-muted text-[13px] font-medium mb-1">Proxy Classes Taken</p>
                                                <p className="font-medium text-foreground tabular-nums">{teacher?.proxy_count || 0}</p>
                                            </div>
                                            <div className="min-w-0">
                                                <p className="text-text-muted text-[13px] font-medium mb-1">Routine Entries</p>
                                                <p className="font-medium text-foreground tabular-nums">{routineRows.length}</p>
                                            </div>
                                            <div className="sm:col-span-2 pt-3 border-t border-border min-w-0">
                                                <p className="text-text-muted text-[13px] font-medium mb-1 flex items-center gap-1">
                                                    <MapPin size={12} className="text-primary" /> Full Address
                                                </p>
                                                <p className="font-medium text-foreground leading-relaxed break-words">{teacher?.address || "No address provided"}</p>
                                            </div>
                                        </CardContent>
                                    </Card>
                                </TabsContent>

                                <TabsContent value="routine" className="space-y-4 min-w-0">
                                    <Card className="min-w-0 overflow-hidden">
                                        <CardHeader><CardTitle className="text-sm">Weekly Timetable</CardTitle></CardHeader>
                                        <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                                            {days.map((day) => (
                                                <div key={day} className="rounded-xl bg-surface-sunken/60 p-3.5 min-w-0">
                                                    <p className="text-xs font-semibold text-text-muted mb-2.5">{day}</p>
                                                    {timetable[day]?.length ? timetable[day].map((r) => (
                                                        <div key={r.id} className="rounded-xl border border-border bg-card p-3 mb-2 last:mb-0 text-sm flex flex-col gap-1 min-w-0">
                                                            <p className="font-semibold text-foreground tabular-nums text-[13px]">{r.start_time} – {r.end_time}</p>
                                                            <div className="flex flex-wrap justify-between items-center gap-2 text-xs min-w-0">
                                                                <span className="text-text-muted font-medium min-w-0 truncate">{r.classes?.name} / {r.sections?.name}</span>
                                                                <Badge variant="neutral" className="text-[13px] max-w-full truncate">{r.subjects?.name}</Badge>
                                                            </div>
                                                            {r.rooms?.name && <p className="text-[13px] text-text-muted mt-0.5 truncate">Room {r.rooms.name}</p>}
                                                        </div>
                                                    )) : <p className="text-xs text-text-muted py-1">No classes scheduled.</p>}
                                                </div>
                                            ))}
                                        </CardContent>
                                    </Card>
                                </TabsContent>

                                <TabsContent value="attendance" className="space-y-4 min-w-0">
                                    <Card className="min-w-0 overflow-hidden">
                                        <CardHeader><CardTitle className="text-sm">Leave Records</CardTitle></CardHeader>
                                        <CardContent className="space-y-2.5">
                                            {leaveRows.length === 0 ? (
                                                <EmptyState
                                                    compact
                                                    title="No leave records"
                                                    description="No leave requests have been recorded for this faculty member."
                                                />
                                            ) : (
                                                leaveRows.map((l) => (
                                                    <div key={l.id} className="flex items-center justify-between gap-3 flex-wrap border-b border-border pb-3 last:border-0 last:pb-0">
                                                        <div className="flex flex-col gap-0.5 min-w-0">
                                                            <p className="text-sm font-semibold text-foreground tabular-nums">{l.start_date} to {l.end_date}</p>
                                                            <p className="text-xs text-text-muted truncate">{l.reason || "—"}</p>
                                                        </div>
                                                        <Badge
                                                            variant={
                                                                l.status === "approved"
                                                                    ? "success"
                                                                    : l.status === "rejected"
                                                                        ? "danger"
                                                                        : "warning"
                                                            }
                                                            dot
                                                            className="capitalize shrink-0"
                                                        >
                                                            {l.status}
                                                        </Badge>
                                                    </div>
                                                ))
                                            )}
                                        </CardContent>
                                    </Card>
                                    <Card className="min-w-0 overflow-hidden">
                                        <CardHeader><CardTitle className="text-sm">Proxy Class Log</CardTitle></CardHeader>
                                        <CardContent className="space-y-2.5">
                                            {proxyRows.length === 0 ? (
                                                <EmptyState
                                                    compact
                                                    title="No proxy assignments"
                                                    description="No proxy coverage assignments recorded."
                                                />
                                            ) : (
                                                proxyRows.map((p) => (
                                                    <div key={p.id} className="flex items-center justify-between gap-2 flex-wrap border-b border-border pb-3 text-sm last:border-0 last:pb-0">
                                                        <span className="font-semibold text-foreground tabular-nums">{p.assignment_date}</span>
                                                        <Badge variant="neutral" className="font-mono text-[13px]">
                                                            Routine: {p.routine_id ? p.routine_id.slice(0, 8) : "—"}
                                                        </Badge>
                                                    </div>
                                                ))
                                            )}
                                        </CardContent>
                                    </Card>
                                </TabsContent>

                                {/* Student Performance Tab */}
                                <TabsContent value="performance" className="space-y-4 min-w-0">
                                    {/* Exam Filter & Print Action */}
                                    <div className="flex items-center justify-between gap-3 flex-wrap">
                                        <div className="flex items-center gap-2.5 flex-wrap w-full sm:w-auto">
                                            <div className="flex items-center gap-2 flex-wrap w-full sm:w-auto">
                                                <Label className="font-medium text-text-muted whitespace-nowrap">Filter by Exam:</Label>
                                                <Select value={selectedExamId} onValueChange={setSelectedExamId}>
                                                    <SelectTrigger className="w-full sm:w-[190px]">
                                                        <SelectValue placeholder="Choose Exam" />
                                                    </SelectTrigger>
                                                    <SelectContent>
                                                        <SelectItem value="all">All Exams</SelectItem>
                                                        {availableExams.map((e) => (
                                                            <SelectItem key={e.id} value={e.id}>{e.name}</SelectItem>
                                                        ))}
                                                    </SelectContent>
                                                </Select>
                                            </div>
                                            {academicYear && (
                                                <Badge variant="neutral" className="font-mono">
                                                    Year: {academicYear}
                                                </Badge>
                                            )}
                                        </div>
                                        <Button
                                            size="sm"
                                            variant="outline"
                                            onClick={handlePrintPerformanceReport}
                                            disabled={subjectPerformance.length === 0}
                                            className="gap-1.5"
                                        >
                                            <Printer className="h-4 w-4" strokeWidth={1.6} />
                                            Print Report
                                        </Button>
                                    </div>

                                    {perfLoading ? (
                                        <div className="py-12 text-center text-sm text-text-muted flex flex-col items-center justify-center gap-2">
                                            <Loader2 className="animate-spin h-6 w-6 text-primary" />
                                            <span>Calculating student performance...</span>
                                        </div>
                                    ) : subjectPerformance.length === 0 ? (
                                        <EmptyState
                                            compact
                                            icons={[BarChart3, Users, BookOpen]}
                                            title="No Performance Data"
                                            description="This teacher has no class routine assignments or no marks have been entered yet for the current academic year."
                                        />
                                    ) : (
                                        <>
                                            {/* Summary KPI Strip */}
                                            <StatCardGroup columns={3}>
                                                <StatCardItem
                                                    label="Total Students"
                                                    value={perfSummary.totalStudents}
                                                    hint="Across assigned sections"
                                                />
                                                <StatCardItem
                                                    label="Pass Rate"
                                                    value={perfSummary.overallPassRate}
                                                    unit="%"
                                                    delta={
                                                        perfSummary.overallPassRate >= 60
                                                            ? "Healthy"
                                                            : perfSummary.overallPassRate >= 40
                                                                ? "Moderate"
                                                                : "Needs review"
                                                    }
                                                    deltaDirection={
                                                        perfSummary.overallPassRate >= 60
                                                            ? "up"
                                                            : perfSummary.overallPassRate >= 40
                                                                ? "flat"
                                                                : "down"
                                                    }
                                                    goodDirection="up"
                                                />
                                                <StatCardItem
                                                    label="Average Score"
                                                    value={perfSummary.avgScore}
                                                    hint="Weighted mean marks"
                                                />
                                            </StatCardGroup>

                                            {/* Per-Subject Breakdown */}
                                            <Card className="min-w-0 overflow-hidden">
                                                <CardHeader>
                                                    <CardTitle className="text-sm flex items-center gap-2">
                                                        <BarChart3 size={16} strokeWidth={1.6} className="text-text-muted" />
                                                        Subject-wise Performance
                                                    </CardTitle>
                                                </CardHeader>
                                                <CardContent className="space-y-3.5">
                                                    {subjectPerformance.map((perf, idx) => (
                                                        <div key={idx} className="rounded-xl bg-surface-sunken/50 p-4 min-w-0">
                                                            <div className="flex items-center justify-between gap-2 flex-wrap mb-3">
                                                                <div className="min-w-0">
                                                                    <p className="font-semibold text-foreground truncate">{perf.subjectName}</p>
                                                                    <p className="text-xs text-text-muted font-medium truncate">{perf.className} / {perf.sectionName}</p>
                                                                </div>
                                                                <Badge variant="neutral" className="shrink-0">
                                                                    {perf.totalStudents} students
                                                                </Badge>
                                                            </div>

                                                            {/* Pass/Fail Bar */}
                                                            <div className="h-2.5 rounded-full overflow-hidden bg-[var(--danger-bg)] border border-[var(--danger-border)]/50 flex mb-3">
                                                                <div
                                                                    className="h-full bg-[var(--success)] rounded-l-full transition-all duration-500"
                                                                    style={{ width: `${perf.passPercentage}%` }}
                                                                />
                                                            </div>

                                                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center text-sm">
                                                                <div>
                                                                    <p className="text-xs text-text-muted font-medium">Passed</p>
                                                                    <p className="font-semibold text-[var(--success-text)] tabular-nums">{perf.passedCount}</p>
                                                                </div>
                                                                <div>
                                                                    <p className="text-xs text-text-muted font-medium">Failed</p>
                                                                    <p className="font-semibold text-[var(--danger-text)] tabular-nums">{perf.failedCount}</p>
                                                                </div>
                                                                <div>
                                                                    <p className="text-xs text-text-muted font-medium">Average</p>
                                                                    <p className="font-semibold text-foreground tabular-nums">{perf.averageMarks}</p>
                                                                </div>
                                                                <div>
                                                                    <p className="text-xs text-text-muted font-medium">Highest</p>
                                                                    <p className="font-semibold text-foreground tabular-nums">{perf.highestMarks}</p>
                                                                </div>
                                                            </div>
                                                        </div>
                                                    ))}
                                                </CardContent>
                                            </Card>
                                        </>
                                    )}
                                </TabsContent>

                                <TabsContent value="payroll" className="space-y-4 min-w-0">
                                    <Card className="min-w-0 overflow-hidden">
                                        <CardHeader><CardTitle className="text-sm">Current Salary Structure</CardTitle></CardHeader>
                                        <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                                            <div className="rounded-xl bg-surface-sunken/70 p-4 min-w-0">
                                                <p className="text-xs font-medium text-text-muted mb-1">Basic Salary</p>
                                                <p className="kpi-value text-xl sm:text-2xl text-foreground tabular-nums">{formatTaka(salaryNumbers.basic)}</p>
                                            </div>
                                            <div className="rounded-xl bg-surface-sunken/70 p-4 min-w-0">
                                                <p className="text-xs font-medium text-text-muted mb-1">Estimated Net</p>
                                                <p className="kpi-value text-xl sm:text-2xl text-primary tabular-nums">{formatTaka(salaryNumbers.net)}</p>
                                            </div>
                                            <div className="rounded-xl bg-surface-sunken/70 p-4 min-w-0">
                                                <p className="text-xs font-medium text-text-muted mb-1">Allowances</p>
                                                <p className="kpi-value text-xl sm:text-2xl text-[var(--success-text)] tabular-nums">{formatTaka(salaryNumbers.allowances)}</p>
                                            </div>
                                            <div className="rounded-xl bg-surface-sunken/70 p-4 min-w-0">
                                                <p className="text-xs font-medium text-text-muted mb-1">Deductions</p>
                                                <p className="kpi-value text-xl sm:text-2xl text-[var(--danger-text)] tabular-nums">{formatTaka(salaryNumbers.deductions)}</p>
                                            </div>
                                        </CardContent>
                                    </Card>
                                    <Card className="min-w-0 overflow-hidden">
                                        <CardHeader><CardTitle className="text-sm">Recent Payments</CardTitle></CardHeader>
                                        <CardContent className="space-y-3">
                                            {salaryPayments.length === 0 ? (
                                                <EmptyState
                                                    compact
                                                    title="No salary history"
                                                    description="No salary payslips have been disbursed for this teacher yet."
                                                />
                                            ) : (
                                                salaryPayments.map((s) => (
                                                    <div key={s.id} className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-border pb-3 last:border-0 last:pb-0 text-sm">
                                                        <div className="flex flex-col gap-0.5 min-w-0">
                                                            <p className="font-semibold text-foreground truncate">{getMonthName(s.month) || s.month} {s.year}</p>
                                                            <p className="text-xs font-mono text-text-muted truncate">{s.slip_number}</p>
                                                        </div>
                                                        <div className="flex items-center justify-between sm:justify-end gap-3 flex-wrap w-full sm:w-auto">
                                                            <div className="text-left sm:text-right flex flex-col gap-0.5">
                                                                <p className="font-semibold text-foreground tabular-nums">{formatTaka(s.net_salary || 0)}</p>
                                                                <p className="text-[13px] text-text-muted tabular-nums">{s.payment_date || "—"}</p>
                                                            </div>
                                                            {teacher && (
                                                                <Button
                                                                    type="button"
                                                                    size="sm"
                                                                    variant="outline"
                                                                    className="h-8 gap-1.5"
                                                                    onClick={() => void reprintSalarySlipDocument(s, teacher)}
                                                                >
                                                                    <Printer className="h-3.5 w-3.5" />
                                                                    Reprint Payslip
                                                                </Button>
                                                            )}
                                                        </div>
                                                    </div>
                                                ))
                                            )}
                                        </CardContent>
                                    </Card>
                                </TabsContent>

                                <TabsContent value="actions" className="space-y-4 min-w-0">
                                    <Card className="min-w-0 overflow-hidden">
                                        <CardHeader><CardTitle className="text-sm">Update Profile</CardTitle></CardHeader>
                                        <CardContent className="space-y-4">
                                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                                <div className="space-y-1.5 min-w-0"><Label>Name</Label><Input value={actionForm.name} onChange={(e) => setActionForm((p) => ({ ...p, name: e.target.value }))} /></div>
                                                <div className="space-y-1.5 min-w-0"><Label>Phone</Label><Input value={actionForm.phone} onChange={(e) => setActionForm((p) => ({ ...p, phone: e.target.value }))} /></div>
                                                <div className="space-y-1.5 min-w-0"><Label>Email</Label><Input value={actionForm.email} onChange={(e) => setActionForm((p) => ({ ...p, email: e.target.value }))} /></div>
                                                <div className="space-y-1.5 min-w-0"><Label>Designation</Label><Input value={actionForm.designation} onChange={(e) => setActionForm((p) => ({ ...p, designation: e.target.value }))} /></div>
                                                <div className="space-y-1.5 sm:col-span-2 min-w-0"><Label>Subject Specialty</Label><Input value={actionForm.subject_specialty} onChange={(e) => setActionForm((p) => ({ ...p, subject_specialty: e.target.value }))} /></div>
                                            </div>

                                            {/* Structured Address Picker */}
                                            <AddressPicker
                                                value={actionForm.address}
                                                onChange={(formatted) => setActionForm((p) => ({ ...p, address: formatted }))}
                                                idPrefix="teacher-profile-edit"
                                                label="Teacher Address"
                                            />

                                            <div className="pt-1">
                                                <Button onClick={handleSaveInline} disabled={saving}>{saving ? "Saving..." : "Save Changes"}</Button>
                                            </div>
                                        </CardContent>
                                    </Card>
                                    <Card className="min-w-0 overflow-hidden">
                                        <CardHeader><CardTitle className="text-sm">System Access</CardTitle></CardHeader>
                                        <CardContent className="flex flex-wrap gap-2">
                                            <Button variant="outline" asChild>
                                                <Link href="/settings/users">
                                                    <Shield className="h-4 w-4 mr-2" strokeWidth={1.6} />Manage Access Controls
                                                </Link>
                                            </Button>
                                        </CardContent>
                                    </Card>
                                    <Card className="border-[var(--danger-border)] bg-card min-w-0 overflow-hidden">
                                        <CardHeader><CardTitle className="text-sm text-[var(--danger-text)]">Danger Zone</CardTitle></CardHeader>
                                        <CardContent className="flex flex-wrap gap-2">
                                            <Button variant="destructive" onClick={() => teacher && onRequestDelete?.(teacher)}>
                                                <Trash2 className="h-4 w-4 mr-2" strokeWidth={1.6} />Delete Teacher
                                            </Button>
                                        </CardContent>
                                    </Card>
                                </TabsContent>
                            </Tabs>
                        </>
                    )}
                </DrawerBody>
            </DrawerContent>
        </Drawer>
    );
}
