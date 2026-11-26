"use client";

import { useEffect, useMemo, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";
import type { AttendanceRecord, Class, Database, Exam, Result, Section, Student } from "@/lib/database.types";
import { getCachedSchoolInfo, subscribeMasterCacheInvalidation } from "@/lib/cache/master-data-cache";
import { escapeHtml } from "@/lib/utils";
import { issueCertificateSerial } from "@/lib/certificates";
import type { FeeDetailItem } from "@/types/finance";
import { Drawer, DrawerBody, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle } from "@/components/ui/drawer";
import { HeatCalendar, type HeatCalendarDatum } from "@/components/ui/heat-calendar";
import { StatCardGroup, StatCardItem } from "@/components/ui/stat-card-group";
import { EmptyState } from "@/components/ui/empty-state";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import dynamic from "next/dynamic";
const StudentTrendChart = dynamic(() => import("./student-trend-chart"), {
    ssr: false,
    loading: () => <div className="h-64 rounded-lg bg-muted/60 animate-pulse" />,
});
import { toast } from "sonner";
import { Pencil, Printer, Trash2, MoveRight, TrendingUp, TrendingDown, Minus, ArrowUp, ArrowDown, Loader2, Home, Bus, Building2, Clock, School, FileText, Award, CreditCard, GraduationCap } from "lucide-react";
import type { SchoolInfo } from "@/lib/print-document-builder";
import {
    DropdownMenu,
} from "@/components/ui/dropdown-menu";
import { formatTaka, isPaymentVoid } from "@/lib/finance-utils";
import { AddressPicker } from "@/components/common/address-picker";

type Props = {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    studentId: string | null;
    onStudentUpdated?: () => void;
    onRequestEdit?: (student: Student) => void;
    onRequestTransfer?: (student: Student) => void;
    onRequestDelete?: (student: Student) => void;
};

type MarkTrend = { exam: string; percentage: number };

type SubjectMark = {
    subjectId: string;
    subjectName: string;
    examId: string;
    total: number;
    passMark: number;
    fullMark: number;
};

type SubjectTrendRow = {
    subjectName: string;
    subjectId: string;
    marksByExam: { examId: string; total: number; passMark: number; fullMark: number; change: number | null; passed: boolean }[];
};

type ExamCategory = "mct" | "semester" | "standalone" | "semesterAndStandalone";

type CategoryComparison = {
    category: ExamCategory;
    categoryLabel: string;
    fromExam: string;
    toExam: string;
    fromPercentage: number;
    toPercentage: number;
    changePercentage: number;
    fromTotalMarks: number;
    toTotalMarks: number;
    changeTotalMarks: number;
    direction: "up" | "down" | "same";
};

const getExamCategory = (exam?: Exam | null): ExamCategory => {
    if (!exam) return "standalone";
    if (exam.exam_type === "mct") return "mct";
    if (exam.exam_type === "semester") return "semester";
    if (exam.exam_type === "standalone") return "standalone";
    const nameLower = (exam.name || "").toLowerCase();
    if (nameLower.includes("mct") || nameLower.includes("monthly")) return "mct";
    if (nameLower.includes("semester")) return "semester";
    return "standalone";
};


export interface StudentFeeRow {
    id?: string;
    receipt_number: string;
    amount_due: number;
    amount_paid: number;
    discount?: number | null;
    fine?: number | null;
    payment_date: string | null;
    fee_type: string;
    status?: string;
    note?: string | null;
    void_reason?: string | null;
    fee_details?: FeeDetailItem[];
}

function mapSubjectMarks(
    rows: ReadonlyArray<{
        subject_id: string;
        exam_id: string;
        total: number | null;
        subjects?:
            | { name?: string | null; pass_marks?: number | null; full_marks?: number | null }
            | Array<{ name?: string | null; pass_marks?: number | null; full_marks?: number | null }>
            | null;
    }> | null | undefined
): SubjectMark[] {
    return (rows || []).map((m) => {
        const subj = Array.isArray(m.subjects) ? m.subjects[0] : m.subjects;
        return {
            subjectId: m.subject_id,
            subjectName: subj?.name || "-",
            examId: m.exam_id,
            total: Number(m.total || 0),
            passMark: Number(subj?.pass_marks || 33),
            fullMark: Number(subj?.full_marks || 100),
        };
    });
}

interface MasterData {
    classes: Class[];
    sections: Section[];
    exams: Exam[];
    schoolInfo: SchoolInfo | null;
    feeStructures: { class_name: string; fee_type: string; amount: number }[];
    timestamp: number;
}

let masterDataCache: MasterData | null = null;
const MASTER_DATA_TTL = 5 * 60 * 1000; // 5 minutes

async function getMasterData(supabase: SupabaseClient<Database>): Promise<MasterData> {
    const now = Date.now();
    if (masterDataCache && (now - masterDataCache.timestamp) < MASTER_DATA_TTL) {
        return masterDataCache;
    }

    const currentYearStr = new Date().getFullYear().toString();
    const [classesRes, sectionsRes, examsRes, cachedSchoolInfo, feeStructRes] = await Promise.all([
        supabase.from("classes").select("id,name,numeric_value,created_at").order("numeric_value"),
        supabase.from("sections").select("id,class_id,name,created_at").order("name"),
        supabase.from("exams").select("id,name,exam_type,term,created_at").order("term").order("exam_type"),
        getCachedSchoolInfo(),
        supabase.from("fee_structure").select("class_name,fee_type,amount").eq("academic_year", currentYearStr).eq("is_active", true),
    ]);

    masterDataCache = {
        classes: classesRes.data || [],
        sections: sectionsRes.data || [],
        exams: examsRes.data || [],
        schoolInfo: cachedSchoolInfo || null,
        feeStructures: feeStructRes.data || [],
        timestamp: now,
    };
    return masterDataCache;
}

interface CachedProfile {
    student: Student;
    results: Result[];
    attendance: AttendanceRecord[];
    fees: StudentFeeRow[];
    subjectMarks: SubjectMark[];
    timestamp: number;
}

const studentProfileCache = new Map<string, CachedProfile>();

subscribeMasterCacheInvalidation(() => {
    masterDataCache = null;
    studentProfileCache.clear();
});

export async function prefetchStudentProfile(studentId: string) {
    if (!studentId) return;
    const cached = studentProfileCache.get(studentId);
    if (cached && (Date.now() - cached.timestamp) < 120000) return;

    try {
        const supabase = createClient();
        const [studentRes, resultRes, attendanceRes, feeRes, marksRes] = await Promise.all([
            supabase.from("students").select("id,student_id,class_id,section_id,roll,name,gender,father_name,mother_name,date_of_birth,phone,address,blood_group,group_name,photo_url,residence_type,uses_transport,transport_route,pickup_point,vehicle_no,dormitory_info,created_at").eq("id", studentId).maybeSingle(),
            supabase.from("results").select("id,student_id,exam_id,academic_year,total_marks,total_full_marks,percentage,gpa,grade,created_at").eq("student_id", studentId).order("created_at"),
            supabase.from("attendance_records").select("id,student_id,class_id,section_id,att_date,status,source,created_at,updated_at").eq("student_id", studentId).order("att_date", { ascending: false }).limit(300),
            supabase.from("tuition_payments").select("id,receipt_number,amount_due,amount_paid,discount,fine,payment_date,fee_type,status,note,void_reason").eq("student_id", studentId).order("payment_date", { ascending: false }),
            supabase.from("marks").select("student_id,subject_id,exam_id,total,subjects(name,pass_marks,full_marks)").eq("student_id", studentId).order("created_at"),
            getMasterData(supabase),
        ]);

        if (studentRes.data) {
            const processedMarks = mapSubjectMarks(marksRes.data);

            studentProfileCache.set(studentId, {
                student: studentRes.data,
                results: resultRes.data || [],
                attendance: attendanceRes.data || [],
                fees: feeRes.data || [],
                subjectMarks: processedMarks,
                timestamp: Date.now(),
            });
        }
    } catch {
        // Ignore background prefetch errors
    }
}

export function StudentProfileSheet({
    open,
    onOpenChange,
    studentId,
    onStudentUpdated,
    onRequestEdit,
    onRequestTransfer,
    onRequestDelete,
}: Props) {
    const supabase = useMemo(() => createClient(), []);
    const [loading, setLoading] = useState(false);
    const [student, setStudent] = useState<Student | null>(null);
    const [classes, setClasses] = useState<Class[]>([]);
    const [sections, setSections] = useState<Section[]>([]);
    const [results, setResults] = useState<Result[]>([]);
    const [exams, setExams] = useState<Exam[]>([]);
    const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
    const [fees, setFees] = useState<StudentFeeRow[]>([]);
    const [feeStructures, setFeeStructures] = useState<{ fee_type: string; amount: number }[]>([]);
    const [subjectMarks, setSubjectMarks] = useState<SubjectMark[]>([]);
    const [schoolInfo, setSchoolInfo] = useState<SchoolInfo | null>(null);
    const [selectedCategoryTab, setSelectedCategoryTab] = useState<ExamCategory | "all">("all");
    const [actionForm, setActionForm] = useState({
        name: "",
        phone: "",
        address: "",
        father_name: "",
        mother_name: "",
        blood_group: "",
        residence_type: "non_residential",
        uses_transport: false,
        transport_route: "",
        pickup_point: "",
        vehicle_no: "",
        dormitory_info: "",
        transferClassId: "",
        transferSectionId: "",
        transferRoll: "",
    });
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        if (!open && typeof document !== "undefined") {
            document.body.style.pointerEvents = "";
        }
        return () => {
            if (typeof document !== "undefined") {
                document.body.style.pointerEvents = "";
            }
        };
    }, [open]);

    useEffect(() => {
        if (!open || !studentId) return;
        let cancelled = false;

        void (async () => {
            // Check if in-memory cached profile exists
            const cached = studentProfileCache.get(studentId);
            if (cached) {
                setStudent(cached.student);
                setResults(cached.results);
                setAttendance(cached.attendance);
                setFees(cached.fees);
                setSubjectMarks(cached.subjectMarks);
                setActionForm((prev) => ({
                    ...prev,
                    name: cached.student.name || "",
                    phone: cached.student.phone || "",
                    address: cached.student.address || "",
                    father_name: cached.student.father_name || "",
                    mother_name: cached.student.mother_name || "",
                    blood_group: cached.student.blood_group || "",
                    residence_type: cached.student.residence_type || "non_residential",
                    uses_transport: Boolean(cached.student.uses_transport),
                    transport_route: cached.student.transport_route || "",
                    pickup_point: cached.student.pickup_point || "",
                    vehicle_no: cached.student.vehicle_no || "",
                    dormitory_info: cached.student.dormitory_info || "",
                    transferClassId: cached.student.class_id || "",
                    transferSectionId: cached.student.section_id || "",
                    transferRoll: cached.student.roll || "",
                }));

                if (masterDataCache) {
                    setClasses(masterDataCache.classes);
                    setSections(masterDataCache.sections);
                    setExams(masterDataCache.exams);
                    if (masterDataCache.schoolInfo) setSchoolInfo(masterDataCache.schoolInfo);
                    const sClass = masterDataCache.classes.find((c) => c.id === cached.student.class_id);
                    if (sClass) {
                        const matchedFeeStructs = masterDataCache.feeStructures.filter((f) => f.class_name === sClass.name);
                        setFeeStructures(matchedFeeStructs);
                    }
                }
                setLoading(false);
            } else {
                setLoading(true);
            }

            const [studentRes, resultRes, attendanceRes, feeRes, marksRes, masterData] = await Promise.all([
                supabase.from("students").select("id,student_id,class_id,section_id,roll,name,gender,father_name,mother_name,date_of_birth,phone,address,blood_group,group_name,photo_url,residence_type,uses_transport,transport_route,pickup_point,vehicle_no,dormitory_info,created_at").eq("id", studentId).maybeSingle(),
                supabase.from("results").select("id,student_id,exam_id,academic_year,total_marks,total_full_marks,percentage,gpa,grade,created_at").eq("student_id", studentId).order("created_at"),
                supabase.from("attendance_records").select("id,student_id,class_id,section_id,att_date,status,source,created_at,updated_at").eq("student_id", studentId).order("att_date", { ascending: false }).limit(300),
                supabase.from("tuition_payments").select("id,receipt_number,amount_due,amount_paid,discount,fine,payment_date,fee_type,status,note,void_reason").eq("student_id", studentId).order("payment_date", { ascending: false }),
                supabase.from("marks").select("student_id,subject_id,exam_id,total,subjects(name,pass_marks,full_marks)").eq("student_id", studentId).order("created_at"),
                getMasterData(supabase),
            ]);

            if (cancelled) return;
            if (studentRes.error || !studentRes.data) {
                setLoading(false);
                return;
            }

            const fetchedStudent = studentRes.data;
            const processedMarks = mapSubjectMarks(marksRes.data);

            // Save to profile cache
            studentProfileCache.set(studentId, {
                student: fetchedStudent,
                results: resultRes.data || [],
                attendance: attendanceRes.data || [],
                fees: feeRes.data || [],
                subjectMarks: processedMarks,
                timestamp: Date.now(),
            });

            setStudent(fetchedStudent);
            setClasses(masterData.classes);
            setSections(masterData.sections);
            setExams(masterData.exams);
            if (masterData.schoolInfo) setSchoolInfo(masterData.schoolInfo);

            const studentClass = masterData.classes.find((c) => c.id === fetchedStudent.class_id);
            if (studentClass) {
                const matchedFeeStructs = masterData.feeStructures.filter((f) => f.class_name === studentClass.name);
                setFeeStructures(matchedFeeStructs);
            }

            setResults(resultRes.data || []);
            setAttendance(attendanceRes.data || []);
            setFees(feeRes.data || []);
            setSubjectMarks(processedMarks);

            setActionForm((prev) => ({
                ...prev,
                name: fetchedStudent.name || "",
                phone: fetchedStudent.phone || "",
                address: fetchedStudent.address || "",
                father_name: fetchedStudent.father_name || "",
                mother_name: fetchedStudent.mother_name || "",
                blood_group: fetchedStudent.blood_group || "",
                residence_type: fetchedStudent.residence_type || "non_residential",
                uses_transport: Boolean(fetchedStudent.uses_transport),
                transport_route: fetchedStudent.transport_route || "",
                pickup_point: fetchedStudent.pickup_point || "",
                vehicle_no: fetchedStudent.vehicle_no || "",
                dormitory_info: fetchedStudent.dormitory_info || "",
                transferClassId: fetchedStudent.class_id || "",
                transferSectionId: fetchedStudent.section_id || "",
                transferRoll: fetchedStudent.roll || "",
            }));

            setLoading(false);
        })();

        return () => {
            cancelled = true;
        };
    }, [open, studentId, supabase]);

    const transferSections = useMemo(() => {
        if (!actionForm.transferClassId) return [];
        return sections.filter((s) => s.class_id === actionForm.transferClassId);
    }, [actionForm.transferClassId, sections]);

    const currentClass = classes.find((c) => c.id === student?.class_id);
    const currentSection = sections.find((s) => s.id === student?.section_id);

    const attendanceSummary = useMemo(() => {
        let present = 0;
        let absent = 0;
        const monthly: Record<string, { present: number; absent: number }> = {};
        for (const row of attendance) {
            if (row.status === "P") present += 1;
            if (row.status === "A") absent += 1;
            const month = row.att_date.slice(0, 7);
            if (!monthly[month]) monthly[month] = { present: 0, absent: 0 };
            if (row.status === "P") monthly[month].present += 1;
            if (row.status === "A") monthly[month].absent += 1;
        }
        const total = present + absent;
        return {
            present,
            absent,
            percentage: total ? Math.round((present / total) * 100) : 0,
            monthly,
        };
    }, [attendance]);

    const attendanceHeatmapData: HeatCalendarDatum[] = useMemo(() => {
        return attendance.map((row) => {
            const raw = (row.status || "").toUpperCase().trim();
            let status: HeatCalendarDatum["status"] = "none";
            let label = "No record";
            let value = 0;

            if (raw === "P" || raw === "PRESENT") {
                status = "present";
                label = "Present";
                value = 100;
            } else if (raw === "L" || raw === "LATE") {
                status = "late";
                label = "Late";
                value = 50;
            } else if (raw === "A" || raw === "ABSENT") {
                status = "absent";
                label = "Absent";
                value = 0;
            }

            return {
                date: row.att_date.slice(0, 10),
                value,
                status,
                label,
            };
        });
    }, [attendance]);

    const currentGpa = useMemo(() => {
        if (!results.length) return "0.00";
        return Math.max(...results.map((r) => r.gpa || 0)).toFixed(2);
    }, [results]);

    const allExamResults = useMemo(() => {
        const list: {
            id: string;
            student_id: string;
            exam_id: string;
            percentage: number;
            total_marks: number;
            total_full_marks: number;
            created_at?: string;
        }[] = [];

        const processedExamIds = new Set<string>();

        const sortedExams = [...exams].sort((a, b) => {
            const termA = a.term ?? 99;
            const termB = b.term ?? 99;
            if (termA !== termB) return termA - termB;
            const typeWeight = (type?: string) => (type === "mct" ? 1 : type === "semester" ? 2 : 3);
            return typeWeight(a.exam_type) - typeWeight(b.exam_type);
        });

        for (const exam of sortedExams) {
            const existingRes = results.find((r) => r.exam_id === exam.id);
            if (existingRes) {
                list.push({
                    id: existingRes.id,
                    student_id: existingRes.student_id,
                    exam_id: existingRes.exam_id,
                    percentage: Number(existingRes.percentage || 0),
                    total_marks: Number(existingRes.total_marks || 0),
                    total_full_marks: Number(existingRes.total_full_marks || 0),
                    created_at: existingRes.created_at,
                });
                processedExamIds.add(exam.id);
            } else {
                const examMarks = subjectMarks.filter((m) => m.examId === exam.id);
                if (examMarks.length > 0) {
                    const total_marks = examMarks.reduce((s, m) => s + m.total, 0);
                    const total_full_marks = examMarks.reduce((s, m) => s + m.fullMark, 0);
                    const percentage = total_full_marks > 0 ? Number(((total_marks / total_full_marks) * 100).toFixed(2)) : 0;
                    list.push({
                        id: `marks-${exam.id}`,
                        student_id: studentId || "",
                        exam_id: exam.id,
                        percentage,
                        total_marks,
                        total_full_marks,
                    });
                    processedExamIds.add(exam.id);
                }
            }
        }

        for (const r of results) {
            if (!processedExamIds.has(r.exam_id)) {
                list.push({
                    id: r.id,
                    student_id: r.student_id,
                    exam_id: r.exam_id,
                    percentage: Number(r.percentage || 0),
                    total_marks: Number(r.total_marks || 0),
                    total_full_marks: Number(r.total_full_marks || 0),
                    created_at: r.created_at,
                });
                processedExamIds.add(r.exam_id);
            }
        }

        return list;
    }, [results, subjectMarks, exams, studentId]);

    const trendData: MarkTrend[] = useMemo(() => {
        const filteredResults = allExamResults.filter((r) => {
            if (selectedCategoryTab === "all") return true;
            const exam = exams.find((e) => e.id === r.exam_id);
            const cat = getExamCategory(exam);
            if (selectedCategoryTab === "semesterAndStandalone") {
                return cat === "semester" || cat === "standalone";
            }
            return cat === selectedCategoryTab;
        });

        return filteredResults.map((r) => ({
            exam: exams.find((e) => e.id === r.exam_id)?.name || r.exam_id.slice(0, 6),
            percentage: Number(r.percentage || 0),
        }));
    }, [allExamResults, exams, selectedCategoryTab]);

    // Categorized progress comparisons (MCT, Semester, Standalone, and Semester vs Standalone)
    const categorizedComparisons = useMemo(() => {
        const categories: { key: ExamCategory; label: string }[] = [
            { key: "mct", label: "MCT vs MCT Comparison" },
            { key: "semester", label: "Semester vs Semester Comparison" },
            { key: "standalone", label: "Standalone Exams Comparison" },
            { key: "semesterAndStandalone", label: "Semester & Standalone Comparison" },
        ];

        const res: Record<ExamCategory, CategoryComparison[]> = {
            mct: [],
            semester: [],
            standalone: [],
            semesterAndStandalone: [],
        };

        for (const cat of categories) {
            const catResults = allExamResults.filter((r) => {
                const exam = exams.find((e) => e.id === r.exam_id);
                const c = getExamCategory(exam);
                if (cat.key === "semesterAndStandalone") {
                    return c === "semester" || c === "standalone";
                }
                return c === cat.key;
            });

            if (catResults.length < 2) continue;

            for (let i = 1; i < catResults.length; i++) {
                const prev = catResults[i - 1];
                const curr = catResults[i];
                const prevPct = Number(prev.percentage || 0);
                const currPct = Number(curr.percentage || 0);
                const changePct = Number((currPct - prevPct).toFixed(2));

                const prevMarks = Number(prev.total_marks || 0);
                const currMarks = Number(curr.total_marks || 0);
                const changeMarks = Number((currMarks - prevMarks).toFixed(2));

                const prevExam = exams.find((e) => e.id === prev.exam_id);
                const currExam = exams.find((e) => e.id === curr.exam_id);

                res[cat.key].push({
                    category: cat.key,
                    categoryLabel: cat.label,
                    fromExam: prevExam?.name || prev.exam_id.slice(0, 6),
                    toExam: currExam?.name || curr.exam_id.slice(0, 6),
                    fromPercentage: prevPct,
                    toPercentage: currPct,
                    changePercentage: changePct,
                    fromTotalMarks: prevMarks,
                    toTotalMarks: currMarks,
                    changeTotalMarks: changeMarks,
                    direction: changePct > 0 ? "up" : changePct < 0 ? "down" : "same",
                });
            }
        }

        return res;
    }, [allExamResults, exams]);

    // Categorized Subject Trends
    const categorizedSubjectTrends = useMemo(() => {
        const categories: { key: ExamCategory; label: string }[] = [
            { key: "mct", label: "MCT Exams" },
            { key: "semester", label: "Semester Exams" },
            { key: "standalone", label: "Standalone Exams" },
            { key: "semesterAndStandalone", label: "Semester & Standalone Exams" },
        ];

        const trendMap: Record<ExamCategory, { orderedExams: { id: string; name: string }[]; rows: SubjectTrendRow[] }> = {
            mct: { orderedExams: [], rows: [] },
            semester: { orderedExams: [], rows: [] },
            standalone: { orderedExams: [], rows: [] },
            semesterAndStandalone: { orderedExams: [], rows: [] },
        };

        if (subjectMarks.length === 0) return trendMap;

        const subjectMap = new Map<string, string>();
        for (const m of subjectMarks) {
            if (!subjectMap.has(m.subjectId)) {
                subjectMap.set(m.subjectId, m.subjectName);
            }
        }

        for (const cat of categories) {
            const catExams = exams.filter((e) => {
                const c = getExamCategory(e);
                if (cat.key === "semesterAndStandalone") {
                    return c === "semester" || c === "standalone";
                }
                return c === cat.key;
            });
            const examIdsInMarks = [...new Set(subjectMarks.map((m) => m.examId))];
            const orderedExams = catExams
                .filter((e) => examIdsInMarks.includes(e.id))
                .map((e) => ({ id: e.id, name: e.name }));

            if (orderedExams.length === 0) continue;

            const rows: SubjectTrendRow[] = [];
            for (const [subjectId, subjectName] of subjectMap) {
                const marksByExam = orderedExams.map((exam, examIdx) => {
                    const mark = subjectMarks.find((m) => m.subjectId === subjectId && m.examId === exam.id);
                    const total = mark?.total ?? 0;
                    const passMark = mark?.passMark ?? 33;
                    const fullMark = mark?.fullMark ?? 100;
                    const passed = total >= passMark;

                    let change: number | null = null;
                    if (examIdx > 0) {
                        const prevExam = orderedExams[examIdx - 1];
                        const prevMark = subjectMarks.find((m) => m.subjectId === subjectId && m.examId === prevExam.id);
                        if (prevMark) {
                            change = Number((total - prevMark.total).toFixed(2));
                        }
                    }

                    return { examId: exam.id, total, passMark, fullMark, change, passed };
                });
                rows.push({ subjectName, subjectId, marksByExam });
            }

            trendMap[cat.key] = { orderedExams, rows };
        }

        return trendMap;
    }, [subjectMarks, exams]);

    // Global Subject Trend (All Exams)
    const subjectTrend = useMemo((): { orderedExams: { id: string; name: string }[]; rows: SubjectTrendRow[] } => {
        if (subjectMarks.length === 0) return { orderedExams: [], rows: [] };

        const examIdsInMarks = [...new Set(subjectMarks.map((m) => m.examId))];
        const orderedExams = exams
            .filter((e) => examIdsInMarks.includes(e.id))
            .map((e) => ({ id: e.id, name: e.name }));

        if (orderedExams.length === 0) return { orderedExams: [], rows: [] };

        const subjectMap = new Map<string, string>();
        for (const m of subjectMarks) {
            if (!subjectMap.has(m.subjectId)) {
                subjectMap.set(m.subjectId, m.subjectName);
            }
        }

        const rows: SubjectTrendRow[] = [];
        for (const [subjectId, subjectName] of subjectMap) {
            const marksByExam = orderedExams.map((exam, examIdx) => {
                const mark = subjectMarks.find((m) => m.subjectId === subjectId && m.examId === exam.id);
                const total = mark?.total ?? 0;
                const passMark = mark?.passMark ?? 33;
                const fullMark = mark?.fullMark ?? 100;
                const passed = total >= passMark;

                let change: number | null = null;
                if (examIdx > 0) {
                    const prevExam = orderedExams[examIdx - 1];
                    const prevMark = subjectMarks.find((m) => m.subjectId === subjectId && m.examId === prevExam.id);
                    if (prevMark) {
                        change = Number((total - prevMark.total).toFixed(2));
                    }
                }

                return { examId: exam.id, total, passMark, fullMark, change, passed };
            });
            rows.push({ subjectName, subjectId, marksByExam });
        }

        return { orderedExams, rows };
    }, [subjectMarks, exams]);

    const financialStats = useMemo(() => {
        const activePayments = fees.filter(f => !isPaymentVoid(f));
        const totalPaid = activePayments.reduce((sum, f) => sum + Number(f.amount_paid || 0), 0);
        const totalDiscount = activePayments.reduce((sum, f) => sum + Number(f.discount || 0), 0);
        const totalFine = activePayments.reduce((sum, f) => sum + Number(f.fine || 0), 0);

        let annualAssigned = 0;
        feeStructures.forEach(fs => {
            const fType = (fs.fee_type || '').toLowerCase().trim();
            const isMonthly = ['tuition', 'tuition fee', 'hostel', 'transport', 'boarding'].includes(fType);
            annualAssigned += Number(fs.amount) * (isMonthly ? 12 : 1);
        });

        const netPayableYear = Math.max(0, annualAssigned + totalFine - totalDiscount);
        const pendingDue = Math.max(0, netPayableYear - totalPaid);

        return {
            annualAssigned,
            totalPaid,
            totalDiscount,
            totalFine,
            pendingDue
        };
    }, [fees, feeStructures]);

    const handleUpdateBasic = async () => {
        if (!student) return;
        setSaving(true);
        const { error, data } = await supabase
            .from("students")
            .update({
                name: actionForm.name.trim(),
                phone: actionForm.phone.trim(),
                address: actionForm.address.trim(),
                father_name: actionForm.father_name.trim(),
                mother_name: actionForm.mother_name.trim(),
                blood_group: actionForm.blood_group.trim(),
                residence_type: actionForm.residence_type || "non_residential",
                uses_transport: actionForm.uses_transport,
                transport_route: actionForm.transport_route.trim(),
                pickup_point: actionForm.pickup_point.trim(),
                vehicle_no: actionForm.vehicle_no.trim(),
                dormitory_info: actionForm.dormitory_info.trim(),
            })
            .eq("id", student.id)
            .select("id,student_id,class_id,section_id,roll,name,gender,father_name,mother_name,date_of_birth,phone,address,blood_group,group_name,residence_type,uses_transport,transport_route,pickup_point,vehicle_no,dormitory_info,created_at")
            .single();

        if (error) {
            toast.error(error.message);
            setSaving(false);
            return;
        }

        setStudent(data);
        setSaving(false);
        onStudentUpdated?.();
        toast.success("Student profile updated");
    };

    const handleTransferInline = async () => {
        if (!student) return;
        if (!actionForm.transferClassId || !actionForm.transferSectionId || !actionForm.transferRoll.trim()) {
            toast.error("Select class, section and roll");
            return;
        }
        setSaving(true);
        const { error } = await supabase
            .from("students")
            .update({
                class_id: actionForm.transferClassId,
                section_id: actionForm.transferSectionId,
                roll: actionForm.transferRoll.trim(),
            })
            .eq("id", student.id);
        setSaving(false);
        if (error) {
            toast.error(error.message);
            return;
        }
        toast.success("Student transferred");
        onStudentUpdated?.();
    };

    // Elevated Print Academic Performance Report Generator (Dynamic based on selected mode)
    // Elevated Print Academic Performance Report Generator (Dynamic based on selected mode)
    const handlePrintReport = async (mode?: ExamCategory | "all") => {
        if (!student) return;
        const printMode = mode || selectedCategoryTab;

        const renderComparisonTableHTML = (title: string, list: CategoryComparison[]) => {
            if (list.length === 0) return "";
            const rowsHTML = list
                .map((comp) => {
                    const pctSign = comp.changePercentage > 0 ? "+" : "";
                    const markSign = comp.changeTotalMarks > 0 ? "+" : "";
                    const arrow = comp.direction === "up" ? "▲" : comp.direction === "down" ? "▼" : "●";

                    return `
                        <tr>
                            <td style="text-align: left;"><strong>${escapeHtml(comp.fromExam)}</strong> → <strong>${escapeHtml(comp.toExam)}</strong></td>
                            <td class="pd-num">${comp.fromPercentage.toFixed(2)}%</td>
                            <td class="pd-num">${comp.toPercentage.toFixed(2)}%</td>
                            <td class="pd-text-center" style="font-weight: 700;">${arrow} ${pctSign}${comp.changePercentage.toFixed(2)}%</td>
                            <td class="pd-num"><strong>${markSign}${comp.changeTotalMarks.toFixed(2)}</strong></td>
                        </tr>
                    `;
                })
                .join("");

            return `
                <div class="pd-section-title" style="font-size: 10.5pt; font-weight: 700; margin: 4mm 0 2mm; text-transform: uppercase; color: var(--p-ink);">${escapeHtml(title)}</div>
                <table class="pd-table" style="margin-bottom: 4mm;">
                    <thead>
                        <tr>
                            <th style="text-align: left;">Exam Transition</th>
                            <th class="pd-num">Previous %</th>
                            <th class="pd-num">Current %</th>
                            <th class="pd-text-center">Difference %</th>
                            <th class="pd-num">Marks Diff</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${rowsHTML}
                    </tbody>
                </table>
            `;
        };

        const renderSubjectTrendHTML = (trendObj: { orderedExams: { id: string; name: string }[]; rows: SubjectTrendRow[] }) => {
            if (trendObj.orderedExams.length === 0 || trendObj.rows.length === 0) return "";

            const headerHTML = trendObj.orderedExams
                .map((e) => `<th class="pd-text-center">${escapeHtml(e.name)}</th>`)
                .join("");

            const rowsHTML = trendObj.rows
                .map((row) => {
                    const cellsHTML = row.marksByExam
                        .map((m) => {
                            if (m.total <= 0) return `<td class="pd-text-center" style="color: var(--p-ink-3);">—</td>`;
                            let changeBadge = "";
                            if (m.change !== null) {
                                const sign = m.change > 0 ? "+" : "";
                                const arrow = m.change > 0 ? "▲" : m.change < 0 ? "▼" : "●";
                                changeBadge = `<div style="font-size: 7.5pt; color: var(--p-ink-2); font-weight: 600;">${arrow} ${sign}${m.change.toFixed(1)}</div>`;
                            }
                            return `<td class="pd-text-center"><strong>${m.total}</strong>${changeBadge}</td>`;
                        })
                        .join("");

                    return `
                        <tr>
                            <td style="text-align: left; font-weight: 600;">${escapeHtml(row.subjectName)}</td>
                            ${cellsHTML}
                        </tr>
                    `;
                })
                .join("");

            return `
                <div class="pd-section-title" style="font-size: 10.5pt; font-weight: 700; margin: 4mm 0 2mm; text-transform: uppercase; color: var(--p-ink);">Subject-wise Marks &amp; Mark Differences</div>
                <table class="pd-table" style="margin-bottom: 5mm;">
                    <thead>
                        <tr>
                            <th style="text-align: left; width: 45mm;">Subject</th>
                            ${headerHTML}
                        </tr>
                    </thead>
                    <tbody>
                        ${rowsHTML}
                    </tbody>
                </table>
            `;
        };

        let comparisonHTML = "";
        if (printMode === "all") {
            comparisonHTML += renderComparisonTableHTML("Previous MCT Exams Performance Comparison", categorizedComparisons.mct);
            comparisonHTML += renderComparisonTableHTML("Previous Exam Performance Comparison", categorizedComparisons.semesterAndStandalone);
        } else if (printMode === "mct") {
            comparisonHTML += renderComparisonTableHTML("Previous MCT Exams Performance Comparison", categorizedComparisons.mct);
        } else if (printMode === "semesterAndStandalone") {
            comparisonHTML += renderComparisonTableHTML("Previous Exam Performance Comparison", categorizedComparisons.semesterAndStandalone);
        } else if (printMode === "semester") {
            comparisonHTML += renderComparisonTableHTML("Previous Semester Exams Performance Comparison", categorizedComparisons.semester);
        } else if (printMode === "standalone") {
            comparisonHTML += renderComparisonTableHTML("Previous Standalone Exams Performance Comparison", categorizedComparisons.standalone);
        }
        const activeTrend = printMode === "all" ? subjectTrend : categorizedSubjectTrends[printMode];
        const subjectHTML = renderSubjectTrendHTML(activeTrend);

        const [
            {
                renderCompactHeader,
                renderDocTitle,
                renderSignatureBlocks,
                renderDocFooter,
                wrapInPrintHtml,
            },
            { printHtml },
        ] = await Promise.all([
            import("@/lib/print-document-builder"),
            import("@/lib/print-utils"),
        ]);

        const academicYear = schoolInfo?.current_academic_year || String(new Date().getFullYear());
        const headerHtml = renderCompactHeader(schoolInfo);
        const titleHtml = renderDocTitle("Student Academic Performance Report", `Session ${academicYear} • ID: ${student.student_id || student.roll}`);

        const metaTableHtml = `
            <table class="pd-table" style="margin-bottom: 4mm;">
                <tbody>
                    <tr>
                        <td style="width: 20%; font-weight: 600; color: var(--p-ink-2); background: var(--p-fill);">Student Name</td>
                        <td style="width: 30%; font-weight: 700;">${escapeHtml(student.name)}</td>
                        <td style="width: 20%; font-weight: 600; color: var(--p-ink-2); background: var(--p-fill);">Class &amp; Section</td>
                        <td style="width: 30%; font-weight: 600;">${escapeHtml(currentClass?.name || "—")} (${escapeHtml(currentSection?.name || "—")})</td>
                    </tr>
                    <tr>
                        <td style="font-weight: 600; color: var(--p-ink-2); background: var(--p-fill);">Roll Number</td>
                        <td style="font-weight: 700;">${escapeHtml(student.roll)}</td>
                        <td style="font-weight: 600; color: var(--p-ink-2); background: var(--p-fill);">Student ID</td>
                        <td style="font-weight: 600;">${escapeHtml(student.student_id || "—")}</td>
                    </tr>
                </tbody>
            </table>
        `;

        const statTableHtml = `
            <table class="pd-table" style="margin-bottom: 5mm; text-align: center;">
                <tbody>
                    <tr style="background: var(--p-fill);">
                        <td style="width: 25%; font-size: 8.5pt; font-weight: 600; color: var(--p-ink-2);">Current GPA</td>
                        <td style="width: 25%; font-size: 8.5pt; font-weight: 600; color: var(--p-ink-2);">Attendance Rate</td>
                        <td style="width: 25%; font-size: 8.5pt; font-weight: 600; color: var(--p-ink-2);">Exams Evaluated</td>
                        <td style="width: 25%; font-size: 8.5pt; font-weight: 600; color: var(--p-ink-2);">Current Status</td>
                    </tr>
                    <tr>
                        <td style="font-size: 14pt; font-weight: 700; color: var(--p-ink);">${currentGpa}</td>
                        <td style="font-size: 14pt; font-weight: 700; color: var(--p-ink);">${attendanceSummary.percentage}%</td>
                        <td style="font-size: 14pt; font-weight: 700; color: var(--p-ink);">${results.length}</td>
                        <td style="font-size: 14pt; font-weight: 700; color: var(--p-accent);">ACTIVE</td>
                    </tr>
                </tbody>
            </table>
        `;

        const sigsHtml = renderSignatureBlocks([
            { title: "Class Teacher" },
            { title: "Exam Controller" },
            { title: "Principal / Headmaster" },
        ]);

        const footerHtml = renderDocFooter({
            docNo: `AcademicReport-${student.roll}-${academicYear}`,
            website: schoolInfo?.website || undefined,
        });

        const bodyContent = `
            ${headerHtml}
            ${titleHtml}
            ${metaTableHtml}
            ${statTableHtml}
            ${comparisonHTML}
            ${subjectHTML}
            ${sigsHtml}
            ${footerHtml}
        `;

        const html = wrapInPrintHtml({
            title: `Academic_Report_${student.name}_${student.roll}`,
            body: bodyContent,
            orientation: "portrait",
            theme: "minimal",
            minimalVariant: "flow",
            school: schoolInfo,
        });

        printHtml(html);
    };

    const handlePrintIdCard = async () => {
        if (!student) return;
        const academicYear = schoolInfo?.current_academic_year || String(new Date().getFullYear());
        const [{ generateStudentIdCardHtml }, { printHtml }] = await Promise.all([
            import("@/lib/print-document-builder"),
            import("@/lib/print-utils"),
        ]);
        const html = generateStudentIdCardHtml({
            id: student.id,
            name: student.name,
            roll: student.roll,
            studentId: student.student_id || student.roll,
            className: currentClass?.name || "—",
            sectionName: currentSection?.name || "—",
            bloodGroup: student.blood_group || undefined,
            guardianName: student.father_name || student.mother_name || undefined,
            emergencyPhone: student.phone || undefined,
            address: student.address || undefined,
            photoUrl: student.photo_url || undefined,
            academicYear,
        }, schoolInfo);
        printHtml(html);
    };

    const handlePrintTestimonial = async () => {
        if (!student) return;
        const academicYear = schoolInfo?.current_academic_year || String(new Date().getFullYear());
        const [serialNumber, { generateTestimonialHtml }, { printHtml }] = await Promise.all([
            issueCertificateSerial({
                certificateType: "TESTIMONIAL",
                studentId: student.id,
                studentName: student.name,
                studentRoll: student.roll,
                className: currentClass?.name ?? null,
                academicYear,
            }),
            import("@/lib/print-document-builder"),
            import("@/lib/print-utils"),
        ]);
        const html = generateTestimonialHtml({
            studentName: student.name,
            fatherName: student.father_name || undefined,
            motherName: student.mother_name || undefined,
            address: student.address || undefined,
            roll: student.roll,
            studentId: student.student_id || undefined,
            className: currentClass?.name || "—",
            sectionName: currentSection?.name || undefined,
            academicYear,
            dateOfBirth: student.date_of_birth || undefined,
        }, schoolInfo, { serialNumber });
        printHtml(html);
    };

    const handlePrintTransferCertificate = async () => {
        if (!student) return;
        const academicYear = schoolInfo?.current_academic_year || String(new Date().getFullYear());
        const duesCleared = financialStats.pendingDue <= 0;
        const [serialNumber, { generateTransferCertificateHtml }, { printHtml }] = await Promise.all([
            issueCertificateSerial({
                certificateType: "TC",
                studentId: student.id,
                studentName: student.name,
                studentRoll: student.roll,
                className: currentClass?.name ?? null,
                academicYear,
                metadata: { duesCleared },
            }),
            import("@/lib/print-document-builder"),
            import("@/lib/print-utils"),
        ]);
        const html = generateTransferCertificateHtml({
            studentName: student.name,
            fatherName: student.father_name || undefined,
            motherName: student.mother_name || undefined,
            roll: student.roll,
            admissionNo: student.student_id || `ADM-${student.roll}`,
            lastClass: currentClass?.name || "—",
            sectionName: currentSection?.name || undefined,
            dateOfBirth: student.date_of_birth || undefined,
            academicYear,
            duesCleared,
        }, schoolInfo, { serialNumber });
        printHtml(html);
    };

    const handlePrintAdmissionForm = async () => {
        if (!student) return;
        const [{ generateAdmissionFormHtml }, { printHtml }] = await Promise.all([
            import("@/lib/print-document-builder"),
            import("@/lib/print-utils"),
        ]);
        const html = generateAdmissionFormHtml({
            formNo: student.student_id ? `ADM-${student.student_id}` : undefined,
            seekingClass: currentClass?.name || undefined,
            studentName: student.name,
            gender: student.gender || undefined,
            dateOfBirth: student.date_of_birth || undefined,
            bloodGroup: student.blood_group || undefined,
            fatherName: student.father_name || undefined,
            motherName: student.mother_name || undefined,
            fatherPhone: student.phone || undefined,
            emergencyContact: student.phone || undefined,
            presentAddress: student.address || undefined,
            permanentAddress: student.address || undefined,
        }, schoolInfo);
        printHtml(html);
    };

    const handlePrintHonorCertificate = async () => {
        if (!student) return;
        const academicYear = schoolInfo?.current_academic_year || String(new Date().getFullYear());
        const achievement = `Outstanding Academic Excellence & Exemplary Discipline (GPA: ${currentGpa})`;
        const [serialNumber, { generateHonorCertificateHtml }, { printHtml }] = await Promise.all([
            issueCertificateSerial({
                certificateType: "MERIT",
                studentId: student.id,
                studentName: student.name,
                studentRoll: student.roll,
                className: currentClass?.name ?? null,
                academicYear,
                metadata: { achievement },
            }),
            import("@/lib/print-document-builder"),
            import("@/lib/print-utils"),
        ]);
        const html = generateHonorCertificateHtml({
            studentName: student.name,
            className: currentClass?.name || "—",
            sectionName: currentSection?.name || undefined,
            roll: student.roll,
            achievement,
            academicYear,
        }, schoolInfo, { serialNumber });
        printHtml(html);
    };

    const handlePrintAdmitCard = async () => {
        if (!student) return;
        const latestExam = exams.length > 0 ? exams[exams.length - 1] : null;
        let scheduleItems: Array<{ date: string; day?: string; subject: string; time: string; room?: string }> = [];

        if (latestExam && student.class_id) {
            const supabase = createClient();
            const { data: schedRows } = await supabase
                .from("exam_schedules")
                .select("exam_date, start_time, end_time, subjects(name), rooms(name)")
                .eq("exam_id", latestExam.id)
                .eq("class_id", student.class_id)
                .order("exam_date")
                .order("start_time");

            scheduleItems = (schedRows || []).map((row) => {
                const subObj = Array.isArray(row.subjects) ? row.subjects[0] : row.subjects;
                const roomObj = Array.isArray(row.rooms) ? row.rooms[0] : row.rooms;
                const parsedDate = row.exam_date ? new Date(row.exam_date) : null;
                const d = parsedDate
                    ? parsedDate.toLocaleDateString("en-GB", {
                        day: "2-digit",
                        month: "short",
                        year: "numeric",
                    })
                    : "TBA";
                const day = parsedDate
                    ? parsedDate.toLocaleDateString("en-GB", { weekday: "short" })
                    : undefined;
                const start = row.start_time ? String(row.start_time).slice(0, 5) : "";
                const end = row.end_time ? String(row.end_time).slice(0, 5) : "";
                return {
                    date: d,
                    day,
                    subject: subObj?.name || "Subject",
                    time: start && end ? `${start} - ${end}` : start || "TBA",
                    room: roomObj?.name || undefined,
                };
            });
        }

        const [{ generateAdmitCardHtml }, { printHtml }] = await Promise.all([
            import("@/lib/print-document-builder"),
            import("@/lib/print-utils"),
        ]);
        const html = generateAdmitCardHtml(
            {
                examName: latestExam?.name || "Upcoming Examination",
                academicYear:
                    schoolInfo?.current_academic_year || String(new Date().getFullYear()),
                studentName: student.name,
                fatherName: student.father_name || undefined,
                className: currentClass?.name || "—",
                sectionName: currentSection?.name || undefined,
                roll: student.roll,
                studentId: student.student_id || student.roll,
                studentPhotoUrl: student.photo_url || undefined,
                schedule: scheduleItems,
            },
            schoolInfo
        );
        printHtml(html);
    };

    const formatDeltaBadge = (change: number, suffix: string = "%") => {
        const isUp = change > 0;
        const isDown = change < 0;
        const sign = isUp ? "+" : "";
        const formatted = `${sign}${change.toFixed(2)}${suffix}`;

        return (
            <Badge variant="secondary" className={`border font-semibold text-xs px-2.5 py-1 ${ isUp ? "bg-[var(--success-bg)] border-[var(--success-border)] text-[var(--success-text)]" : isDown ? "bg-[var(--danger-bg)] border-[var(--danger-border)] text-[var(--danger-text)]" : "bg-[var(--surface-sunken)] border-border text-muted-foreground" }`} >
                {isUp ? "▲ " : isDown ? "▼ " : "● "}
                {formatted}
            </Badge>
        );
    };

    return (
        <Drawer open={open} onOpenChange={(val) => {
            if (!val && typeof document !== "undefined") {
                document.body.style.pointerEvents = "";
            }
            onOpenChange(val);
        }}>
            <DrawerContent side="right" size="xl" className="bg-background">
                <DrawerHeader className="bg-card">
                    <DrawerTitle>Student Profile</DrawerTitle>
                    <DrawerDescription>Academic progress, examination records, attendance, and administrative records.</DrawerDescription>
                </DrawerHeader>
                {loading ? (
                    <DrawerBody className="flex items-center justify-center p-8 text-sm text-text-muted">
                        <Loader2 className="animate-spin mr-2.5 h-5 w-5 text-primary" />
                        <span>Loading profile…</span>
                    </DrawerBody>
                ) : !student ? (
                    <DrawerBody className="flex items-center justify-center">
                        <EmptyState
                            title="Student profile unavailable"
                            description="Unable to load this student record. Please try closing and reopening the panel."
                            compact
                        />
                    </DrawerBody>
                ) : (
                    <DrawerBody className="space-y-5 sm:space-y-6">
                        {/* Profile Header Card */}
                        <div className="rounded-lg border border-border bg-card p-5 sm:p-6">
                            <div className="flex items-start justify-between gap-4 flex-col sm:flex-row">
                                <div className="flex items-center gap-4 min-w-0">
                                    <div className="h-16 w-16 rounded-lg bg-[var(--primary-tint)] text-primary border border-border flex items-center justify-center text-2xl font-bold shrink-0">
                                        {student.name.charAt(0).toUpperCase()}
                                    </div>
                                    <div className="min-w-0">
                                        <h3 className="text-xl sm:text-2xl font-bold text-foreground truncate">{student.name}</h3>
                                        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                                            <span className="font-semibold text-foreground">Roll: <span className="font-mono">{student.roll}</span></span>
                                            <span>•</span>
                                            <span>{currentClass?.name || "—"}</span>
                                            <span>•</span>
                                            <span>{currentSection?.name || "—"}</span>
                                            {student.student_id && (
                                                <>
                                                    <span>•</span>
                                                    <span className="font-mono">{student.student_id}</span>
                                                </>
                                            )}
                                        </div>
                                        <div className="mt-2.5 flex flex-wrap items-center gap-2">
                                            {/* Residence Type Badge */}
                                            <span className="inline-flex items-center h-6 px-2 text-xs font-medium rounded bg-[var(--surface-sunken)] border border-border text-foreground">
                                                {student.residence_type === "residential"
                                                    ? "Residential"
                                                    : student.residence_type === "day_care"
                                                    ? "Day Care"
                                                    : "Non-Residential"}
                                            </span>

                                            {/* Transport Badge */}
                                            {student.uses_transport && (
                                                <span className="inline-flex items-center h-6 px-2 text-xs font-medium rounded bg-[var(--surface-sunken)] border border-border text-foreground">
                                                    Transport: {student.transport_route || "Enrolled"}
                                                </span>
                                            )}
                                        </div>
                                    </div>
                                </div>
                                <div className="flex items-center gap-2 flex-wrap w-full sm:w-auto">
                                    <DropdownMenu
                                        align="end"
                                        buttonSize="sm"
                                        triggerClassName="gap-1.5"
                                        options={[
                                            {
                                                label: "Examination Admit Card",
                                                onClick: () => setTimeout(() => void handlePrintAdmitCard(), 100),
                                                Icon: <GraduationCap className="h-4 w-4" />,
                                            },
                                            {
                                                label: "Student ID Card (CR80)",
                                                onClick: () => setTimeout(handlePrintIdCard, 100),
                                                Icon: <CreditCard className="h-4 w-4" />,
                                            },
                                            {
                                                label: "Testimonial / Certificate",
                                                onClick: () => setTimeout(() => void handlePrintTestimonial(), 100),
                                                Icon: <FileText className="h-4 w-4" />,
                                            },
                                            {
                                                label: "Transfer Certificate (TC)",
                                                onClick: () => setTimeout(() => void handlePrintTransferCertificate(), 100),
                                                Icon: <MoveRight className="h-4 w-4" />,
                                            },
                                            {
                                                label: "Admission Form (Archival)",
                                                onClick: () => setTimeout(handlePrintAdmissionForm, 100),
                                                Icon: <School className="h-4 w-4" />,
                                            },
                                            {
                                                label: "Certificate of Merit",
                                                onClick: () => setTimeout(() => void handlePrintHonorCertificate(), 100),
                                                Icon: <Award className="h-4 w-4" />,
                                            },
                                            {
                                                label: "Academic Progress Report",
                                                onClick: () => setTimeout(() => handlePrintReport(selectedCategoryTab), 100),
                                                Icon: <Printer className="h-4 w-4" />,
                                            },
                                        ]}
                                    >
                                        <span className="inline-flex items-center gap-1.5">
                                            <Printer className="h-4 w-4 shrink-0" strokeWidth={1.5} />
                                            <span>Print Documents</span>
                                        </span>
                                    </DropdownMenu>
                                    <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => onRequestTransfer?.(student)}>
                                        <MoveRight className="h-4 w-4" strokeWidth={1.5} />
                                        Transfer
                                    </Button>
                                    <Button size="sm" className="gap-1.5" onClick={() => onRequestEdit?.(student)}>
                                        <Pencil className="h-4 w-4" strokeWidth={1.5} />
                                        Edit Profile
                                    </Button>
                                </div>
                            </div>
                        </div>

                        <Tabs defaultValue="overview" className="space-y-5">
                            <TabsList className="w-full justify-start overflow-x-auto no-scrollbar">
                                <TabsTrigger value="overview">Overview</TabsTrigger>
                                <TabsTrigger value="academic">Academic Progress</TabsTrigger>
                                <TabsTrigger value="attendance">Attendance</TabsTrigger>
                                <TabsTrigger value="fees">Fee Records</TabsTrigger>
                                <TabsTrigger value="actions">Administrative Actions</TabsTrigger>
                            </TabsList>

                            <TabsContent value="overview" className="space-y-5">
                                {/* Label - Value Two-Column Sections */}
                                <div className="grid gap-5 md:grid-cols-2">
                                    {/* Personal & Parent Info */}
                                    <div className="rounded-lg border border-border bg-card p-5 space-y-1">
                                        <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground pb-2 border-b border-border">
                                            Personal & Parent Details
                                        </h2>
                                        <div className="divide-y divide-border/60">
                                            <div className="flex flex-col sm:flex-row sm:items-baseline py-2.5">
                                                <span className="w-full sm:w-40 text-sm text-muted-foreground shrink-0 font-medium">Gender</span>
                                                <span className="text-sm text-foreground font-medium">{student.gender || "—"}</span>
                                            </div>
                                            <div className="flex flex-col sm:flex-row sm:items-baseline py-2.5">
                                                <span className="w-full sm:w-40 text-sm text-muted-foreground shrink-0 font-medium">Date of Birth</span>
                                                <span className="text-sm text-foreground font-medium">{student.date_of_birth || "—"}</span>
                                            </div>
                                            <div className="flex flex-col sm:flex-row sm:items-baseline py-2.5">
                                                <span className="w-full sm:w-40 text-sm text-muted-foreground shrink-0 font-medium">Father&apos;s Name</span>
                                                <span className="text-sm text-foreground font-medium">{student.father_name || "—"}</span>
                                            </div>
                                            <div className="flex flex-col sm:flex-row sm:items-baseline py-2.5">
                                                <span className="w-full sm:w-40 text-sm text-muted-foreground shrink-0 font-medium">Mother&apos;s Name</span>
                                                <span className="text-sm text-foreground font-medium">{student.mother_name || "—"}</span>
                                            </div>
                                            <div className="flex flex-col sm:flex-row sm:items-baseline py-2.5">
                                                <span className="w-full sm:w-40 text-sm text-muted-foreground shrink-0 font-medium">Contact Phone</span>
                                                <span className="text-sm text-foreground font-medium font-mono">{student.phone || "—"}</span>
                                            </div>
                                            <div className="flex flex-col sm:flex-row sm:items-baseline py-2.5">
                                                <span className="w-full sm:w-40 text-sm text-muted-foreground shrink-0 font-medium">Blood Group</span>
                                                <span className="text-sm text-foreground font-medium">{student.blood_group || "—"}</span>
                                            </div>
                                            <div className="flex flex-col sm:flex-row sm:items-baseline py-2.5">
                                                <span className="w-full sm:w-40 text-sm text-muted-foreground shrink-0 font-medium">Address</span>
                                                <span className="text-sm text-foreground font-medium leading-relaxed">{student.address || "No address provided"}</span>
                                            </div>
                                        </div>
                                    </div>

                                    {/* Residence & Transport Info */}
                                    <div className="rounded-lg border border-border bg-card p-5 space-y-1">
                                        <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground pb-2 border-b border-border">
                                            Residence & Transport
                                        </h2>
                                        <div className="divide-y divide-border/60">
                                            <div className="flex flex-col sm:flex-row sm:items-baseline py-2.5">
                                                <span className="w-full sm:w-40 text-sm text-muted-foreground shrink-0 font-medium">Residence Type</span>
                                                <span className="text-sm text-foreground font-medium capitalize">
                                                    {student.residence_type === "residential"
                                                        ? "Residential"
                                                        : student.residence_type === "day_care"
                                                        ? "Day Care"
                                                        : "Non-Residential"}
                                                </span>
                                            </div>
                                            {student.residence_type === "residential" ? (
                                                <div className="flex flex-col sm:flex-row sm:items-baseline py-2.5">
                                                    <span className="w-full sm:w-40 text-sm text-muted-foreground shrink-0 font-medium">Dormitory Info</span>
                                                    <span className="text-sm text-foreground font-medium">{student.dormitory_info || "—"}</span>
                                                </div>
                                            ) : (
                                                <>
                                                    <div className="flex flex-col sm:flex-row sm:items-baseline py-2.5">
                                                        <span className="w-full sm:w-40 text-sm text-muted-foreground shrink-0 font-medium">School Transport</span>
                                                        <span className="text-sm text-foreground font-medium">
                                                            {student.uses_transport ? "Active (Yes)" : "Not Used"}
                                                        </span>
                                                    </div>
                                                    {student.uses_transport && (
                                                        <>
                                                            <div className="flex flex-col sm:flex-row sm:items-baseline py-2.5">
                                                                <span className="w-full sm:w-40 text-sm text-muted-foreground shrink-0 font-medium">Route</span>
                                                                <span className="text-sm text-foreground font-medium">{student.transport_route || "—"}</span>
                                                            </div>
                                                            <div className="flex flex-col sm:flex-row sm:items-baseline py-2.5">
                                                                <span className="w-full sm:w-40 text-sm text-muted-foreground shrink-0 font-medium">Pickup Point</span>
                                                                <span className="text-sm text-foreground font-medium">{student.pickup_point || "—"}</span>
                                                            </div>
                                                            <div className="flex flex-col sm:flex-row sm:items-baseline py-2.5">
                                                                <span className="w-full sm:w-40 text-sm text-muted-foreground shrink-0 font-medium">Vehicle / Bus</span>
                                                                <span className="text-sm text-foreground font-medium">{student.vehicle_no || "—"}</span>
                                                            </div>
                                                        </>
                                                    )}
                                                </>
                                            )}
                                        </div>
                                    </div>
                                </div>

                                {/* 2-Segment KPI Strip */}
                                <StatCardGroup columns={2}>
                                    <StatCardItem
                                        label="Attendance Rate"
                                        value={attendanceSummary.percentage}
                                        unit="%"
                                        delta={`${attendanceSummary.present}/${attendanceSummary.present + attendanceSummary.absent} days`}
                                        deltaDirection={attendanceSummary.percentage >= 75 ? "up" : "down"}
                                        goodDirection="up"
                                    />
                                    <StatCardItem
                                        label="Current Cumulative GPA"
                                        value={currentGpa}
                                        delta={results.length > 0 ? `${results.length} exam${results.length === 1 ? "" : "s"}` : "No exams"}
                                        goodDirection="neutral"
                                    />
                                </StatCardGroup>
                            </TabsContent>

                                <TabsContent value="academic" className="space-y-4">
                                    {/* Action & Filter Bar for Academic Tab */}
                                    <div className="flex items-center justify-between flex-wrap gap-3 bg-muted/40 p-3.5 rounded-lg border border-border/40">
                                        <div className="flex items-center gap-1.5 bg-background p-1 rounded-lg border border-border/60 flex-wrap">
                                            <Button
 size="sm"
 variant={selectedCategoryTab === "all" ? "default" : "ghost"}
 className="h-8 text-xs px-3 rounded-md"
 onClick={() => setSelectedCategoryTab("all")}
 >
                                                All Examinations
                                            </Button>
                                            <Button
 size="sm"
 variant={selectedCategoryTab === "mct" ? "default" : "ghost"}
 className="h-8 text-xs px-3 rounded-md"
 onClick={() => setSelectedCategoryTab("mct")}
 >
                                                MCT vs MCT
                                            </Button>
                                            <Button
 size="sm"
 variant={selectedCategoryTab === "semesterAndStandalone" ? "default" : "ghost"}
 className="h-8 text-xs px-3 rounded-md"
 onClick={() => setSelectedCategoryTab("semesterAndStandalone")}
 >
                                                Semester vs Semester vs Standalone
                                            </Button>
                                        </div>
                                        <Button size="sm" onClick={() => handlePrintReport(selectedCategoryTab)} className="gap-1.5 shadow-sm ">
                                            <Printer className="h-4 w-4" />
                                            Print
                                        </Button>
                                    </div>

                                    {/* Performance Trend Chart */}
                                    <Card>
                                        <CardHeader>
                                            <CardTitle className="text-sm">
                                                Performance Trend ({selectedCategoryTab === "all" ? "All Exams" : selectedCategoryTab === "mct" ? "MCT Exams" : "Semester & Standalone Exams"})
                                            </CardTitle>
                                        </CardHeader>
                                        <CardContent className="h-64">
                                            <StudentTrendChart data={trendData} />
                                        </CardContent>
                                    </Card>

                                    {/* Categorized Exam Comparisons */}
                                    <Card>
                                        <CardHeader>
                                            <div className="flex items-center justify-between flex-wrap gap-2">
                                                <CardTitle className="text-sm flex items-center gap-2">
                                                    <TrendingUp size={16} strokeWidth={1.5} className="text-primary" />
                                                    Exam Performance Comparisons
                                                </CardTitle>
                                            </div>
                                        </CardHeader>
                                        <CardContent className="space-y-4">
                                            {/* MCT vs MCT Comparison */}
                                            {(selectedCategoryTab === "all" || selectedCategoryTab === "mct") && categorizedComparisons.mct.length > 0 && (
                                                <div className="space-y-2">
                                                    <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                                                        <span className="h-2 w-2 rounded-full bg-foreground"></span>
                                                        MCT vs MCT Comparison
                                                    </h4>
                                                    <div className="grid gap-2">
                                                        {categorizedComparisons.mct.map((comp, idx) => (
                                                            <div key={idx} className="rounded-lg border border-border/50 bg-muted/20 p-3.5 flex items-center justify-between flex-wrap gap-3">
                                                                <div className="flex items-center gap-3">
                                                                    <div className="text-center min-w-[80px]">
                                                                        <p className="text-xs text-muted-foreground font-medium">{comp.fromExam}</p>
                                                                        <p className="text-base font-bold">{comp.fromPercentage.toFixed(2)}%</p>
                                                                        <p className="text-[10px] text-muted-foreground">({comp.fromTotalMarks} marks)</p>
                                                                    </div>
                                                                    <div className="flex items-center px-1">
                                                                        {comp.direction === "up" && <ArrowUp size={18} className="text-[var(--success-text)]" />}
                                                                        {comp.direction === "down" && <ArrowDown size={18} className="text-[var(--danger-text)]" />}
                                                                        {comp.direction === "same" && <Minus size={18} className="text-text-disabled" />}
                                                                    </div>
                                                                    <div className="text-center min-w-[80px]">
                                                                        <p className="text-xs text-muted-foreground font-medium">{comp.toExam}</p>
                                                                        <p className="text-base font-bold">{comp.toPercentage.toFixed(2)}%</p>
                                                                        <p className="text-[10px] text-muted-foreground">({comp.toTotalMarks} marks)</p>
                                                                    </div>
                                                                </div>
                                                                <div className="flex items-center gap-2">
                                                                    {formatDeltaBadge(comp.changePercentage, "%")}
                                                                    <span className="font-medium text-xs text-muted-foreground">
                                                                        {comp.changeTotalMarks > 0 ? "+" : ""}{comp.changeTotalMarks.toFixed(2)} Marks
                                                                    </span>
                                                                </div>
                                                            </div>
                                                        ))}
                                                    </div>
                                                </div>
                                            )}

                                            {/* Semester vs Semester vs Standalone Comparison */}
                                            {(selectedCategoryTab === "all" || selectedCategoryTab === "semesterAndStandalone") && categorizedComparisons.semesterAndStandalone.length > 0 && (
                                                <div className="space-y-2 pt-1">
                                                    <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                                                        <span className="h-2 w-2 rounded-full bg-muted-foreground"></span>
                                                        Semester vs Semester vs Standalone Comparison
                                                    </h4>
                                                    <div className="grid gap-2">
                                                        {categorizedComparisons.semesterAndStandalone.map((comp, idx) => (
                                                            <div key={idx} className="rounded-lg border border-border/50 bg-muted/20 p-3.5 flex items-center justify-between flex-wrap gap-3">
                                                                <div className="flex items-center gap-3">
                                                                    <div className="text-center min-w-[80px]">
                                                                        <p className="text-xs text-muted-foreground font-medium">{comp.fromExam}</p>
                                                                        <p className="text-base font-bold">{comp.fromPercentage.toFixed(2)}%</p>
                                                                        <p className="text-[10px] text-muted-foreground">({comp.fromTotalMarks} marks)</p>
                                                                    </div>
                                                                    <div className="flex items-center px-1">
                                                                        {comp.direction === "up" && <ArrowUp size={18} className="text-[var(--success-text)]" />}
                                                                        {comp.direction === "down" && <ArrowDown size={18} className="text-[var(--danger-text)]" />}
                                                                        {comp.direction === "same" && <Minus size={18} className="text-text-disabled" />}
                                                                    </div>
                                                                    <div className="text-center min-w-[80px]">
                                                                        <p className="text-xs text-muted-foreground font-medium">{comp.toExam}</p>
                                                                        <p className="text-base font-bold">{comp.toPercentage.toFixed(2)}%</p>
                                                                        <p className="text-[10px] text-muted-foreground">({comp.toTotalMarks} marks)</p>
                                                                    </div>
                                                                </div>
                                                                <div className="flex items-center gap-2">
                                                                    {formatDeltaBadge(comp.changePercentage, "%")}
                                                                    <span className="font-medium text-xs text-muted-foreground">
                                                                        {comp.changeTotalMarks > 0 ? "+" : ""}{comp.changeTotalMarks.toFixed(2)} Marks
                                                                    </span>
                                                                </div>
                                                            </div>
                                                        ))}
                                                    </div>
                                                </div>
                                            )}

                                            {categorizedComparisons.mct.length === 0 &&
                                                categorizedComparisons.semesterAndStandalone.length === 0 && (
                                                    <p className="text-sm text-muted-foreground">Insufficient exam records for comparative analysis (at least 2 exams needed).</p>
                                                )}
                                        </CardContent>
                                    </Card>

                                    {/* Subject-wise Trend Table with 2 Decimal Mark Change */}
                                    {subjectTrend.orderedExams.length > 0 && subjectTrend.rows.length > 0 && (
                                        <Card>
                                            <CardHeader>
                                                <CardTitle className="text-sm">Subject-wise Marks & Differences Across Exams</CardTitle>
                                            </CardHeader>
                                            <CardContent>
                                                {(() => {
                                                    const activeTrend = selectedCategoryTab === "all" ? subjectTrend : categorizedSubjectTrends[selectedCategoryTab];
                                                    if (!activeTrend.orderedExams.length || !activeTrend.rows.length) {
                                                        return <p className="text-sm text-muted-foreground py-4 text-center">No subject mark records available for this exam category.</p>;
                                                    }

                                                    return (
                                                        <div className="overflow-x-auto">
                                                            <Table>
                                                                <TableHeader>
                                                                    <TableRow>
                                                                        <TableHead className="font-semibold min-w-[140px]">Subject</TableHead>
                                                                        {activeTrend.orderedExams.map((exam) => (
                                                                            <TableHead key={exam.id} className="text-center font-semibold min-w-[110px]">{exam.name}</TableHead>
                                                                        ))}
                                                                    </TableRow>
                                                                </TableHeader>
                                                                <TableBody>
                                                                    {activeTrend.rows.map((row) => (
                                                                        <TableRow key={row.subjectId}>
                                                                            <TableCell className="font-medium text-foreground">{row.subjectName}</TableCell>
                                                                            {row.marksByExam.map((mark, idx) => (
                                                                                <TableCell key={`${row.subjectId}-${idx}`} className="text-center">
                                                                                    {mark.total > 0 ? (
                                                                                        <div className="flex flex-col items-center gap-0.5">
                                                                                            <span className={`font-semibold text-sm tabular-nums ${mark.passed ? 'text-foreground' : 'text-[var(--danger-text)]'}`}>
                                                                                                {mark.total}
                                                                                            </span>
                                                                                            {mark.change !== null && (
                                                                                                <span className={`text-[11px] font-semibold flex items-center gap-0.5 px-1.5 py-0.5 rounded tabular-nums ${
                                                                                                    mark.change > 0
                                                                                                        ? 'bg-[var(--success-bg)] text-[var(--success-text)]'
                                                                                                        : mark.change < 0
                                                                                                        ? 'bg-[var(--danger-bg)] text-[var(--danger-text)]'
                                                                                                        : 'bg-[var(--surface-sunken)] text-muted-foreground'
                                                                                                }`}>
                                                                                                    {mark.change > 0 ? (
                                                                                                        <><TrendingUp size={11} />+{mark.change.toFixed(2)}</>
                                                                                                    ) : mark.change < 0 ? (
                                                                                                        <><TrendingDown size={11} />{mark.change.toFixed(2)}</>
                                                                                                    ) : (
                                                                                                        <><Minus size={11} />0.00</>
                                                                                                    )}
                                                                                                </span>
                                                                                            )}
                                                                                        </div>
                                                                                    ) : (
                                                                                        <span className="text-muted-foreground text-xs">—</span>
                                                                                    )}
                                                                                </TableCell>
                                                                            ))}
                                                                        </TableRow>
                                                                    ))}
                                                                </TableBody>
                                                            </Table>
                                                        </div>
                                                    );
                                                })()}
                                            </CardContent>
                                        </Card>
                                    )}

                                    {/* Exam History */}
                                    <Card>
                                        <CardHeader><CardTitle className="text-sm">Exam History</CardTitle></CardHeader>
                                        <CardContent className="space-y-3">
                                            {results.length === 0 && <p className="text-sm text-muted-foreground">No exam records.</p>}
                                            {results.map((r) => (
                                                <div key={r.id} className="flex items-center justify-between border-b border-border/50 pb-3 last:border-0 last:pb-0">
                                                    <div>
                                                        <p className="font-semibold text-foreground">{exams.find((e) => e.id === r.exam_id)?.name || r.exam_id}</p>
                                                        <p className="text-xs text-muted-foreground font-medium">Year {r.academic_year}</p>
                                                    </div>
                                                    <div className="text-right">
                                                        <p className="text-base font-bold text-foreground">{Number(r.percentage).toFixed(2)}%</p>
                                                        <p className="text-xs text-muted-foreground font-medium">GPA {Number(r.gpa).toFixed(2)}</p>
                                                    </div>
                                                </div>
                                            ))}
                                        </CardContent>
                                    </Card>
                                </TabsContent>

                                <TabsContent value="attendance" className="space-y-4">
                                    <StatCardGroup columns={3}>
                                        <StatCardItem
                                            label="Present"
                                            value={attendanceSummary.present}
                                            goodDirection="up"
                                            deltaDirection={attendanceSummary.present > 0 ? "up" : "flat"}
                                            delta="Days attended"
                                        />
                                        <StatCardItem
                                            label="Absent"
                                            value={attendanceSummary.absent}
                                            goodDirection="down"
                                            deltaDirection={attendanceSummary.absent > 0 ? "up" : "down"}
                                            delta={attendanceSummary.absent > 0 ? "Missed days" : "Zero absences"}
                                        />
                                        <StatCardItem
                                            label="Attendance Rate"
                                            value={attendanceSummary.percentage}
                                            unit="%"
                                            goodDirection="up"
                                            deltaDirection={attendanceSummary.percentage >= 75 ? "up" : "down"}
                                            delta={attendanceSummary.percentage >= 75 ? "On track" : "Low"}
                                        />
                                    </StatCardGroup>
                                    <Card>
                                        <CardContent className="p-5">
                                            <HeatCalendar
                                                data={attendanceHeatmapData}
                                                mode="status"
                                                weeks={16}
                                                title="Attendance Activity"
                                                subtitle="Daily presence across the last 16 weeks"
                                            />
                                        </CardContent>
                                    </Card>
                                    <Card>
                                        <CardHeader><CardTitle className="text-sm">Monthly Breakdown</CardTitle></CardHeader>
                                        <CardContent className="space-y-3">
                                            {Object.keys(attendanceSummary.monthly).length === 0 ? (
                                                <p className="text-sm text-text-muted py-3 text-center">No attendance records found for this student.</p>
                                            ) : (
                                                Object.entries(attendanceSummary.monthly).sort((a, b) => b[0].localeCompare(a[0])).map(([month, v]) => (
                                                    <div key={month} className="flex items-center justify-between border-b border-border/50 pb-3 last:border-0 last:pb-0">
                                                        <span className="font-medium text-foreground font-mono tabular-nums">{month}</span>
                                                        <span className="text-sm font-medium tabular-nums">
                                                            <span className="text-[var(--success-text)]">P: {v.present}</span>
                                                            <span className="text-border-strong mx-2">|</span>
                                                            <span className="text-[var(--danger-text)]">A: {v.absent}</span>
                                                        </span>
                                                    </div>
                                                ))
                                            )}
                                        </CardContent>
                                    </Card>
                                </TabsContent>

                                <TabsContent value="fees" className="space-y-4">
                                    <Card>
                                        <CardHeader className="flex flex-row items-center justify-between pb-2">
                                            <CardTitle className="text-sm font-bold">Financial Summary ({new Date().getFullYear()})</CardTitle>
                                            <Button 
 size="sm" 
 className="h-8 bg-primary text-primary-foreground hover:bg-primary/90 text-xs"
 onClick={() => {
 if (student) {
 window.location.href = `/finance/tuition/collect?student_id=${student.id}`;
 }
 }}
 >
                                                Collect Fees
                                            </Button>
                                        </CardHeader>
                                        <CardContent className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
                                            <div className="rounded-lg border border-border bg-surface p-3.5">
                                                <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-1">Annual Fee</p>
                                                <p className="text-lg font-bold font-mono text-foreground">{formatTaka(financialStats.annualAssigned)}</p>
                                            </div>
                                            <div className="rounded-lg border border-border bg-surface p-3.5">
                                                <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-1">Total Paid</p>
                                                <p className="text-lg font-bold text-[var(--success-text)] tabular-nums">{formatTaka(financialStats.totalPaid)}</p>
                                            </div>
                                            <div className="rounded-lg border border-border bg-surface p-3.5">
                                                <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-1">Total Discount</p>
                                                <p className="text-lg font-bold text-[var(--warning-text)] tabular-nums">{formatTaka(financialStats.totalDiscount)}</p>
                                            </div>
                                            <div className="rounded-lg border border-[var(--danger-border)] bg-[var(--danger-bg)] p-3.5">
                                                <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--danger-text)] mb-1">Pending Due</p>
                                                <p className="text-lg font-semibold font-mono text-[var(--danger-text)] tabular-nums">{formatTaka(financialStats.pendingDue)}</p>
                                            </div>
                                        </CardContent>
                                    </Card>

                                    <Card>
                                        <CardHeader className="pb-3"><CardTitle className="text-sm font-bold">Fee Payment History ({fees.length})</CardTitle></CardHeader>
                                        <CardContent className="space-y-3">
                                            {fees.length === 0 && <p className="text-sm text-muted-foreground py-4 text-center">No payment history found for this student.</p>}
                                            {fees.map((f) => {
                                                const isVoid = isPaymentVoid(f);
                                                return (
                                                    <div key={f.id || f.receipt_number} className={`flex items-center justify-between border-b border-border/50 pb-3 last:border-0 last:pb-0 ${isVoid ? 'opacity-50 line-through' : ''}`}>
                                                        <div>
                                                            <div className="flex items-center gap-2">
                                                                <p className="text-sm font-bold text-foreground">{f.fee_type}</p>
                                                                {isVoid ? (
                                                                    <Badge variant="outline" className="bg-[var(--danger-bg)] text-[var(--danger-text)] border-[var(--danger-border)] text-[10px] font-semibold px-1.5 h-4">VOIDED</Badge>
                                                                ) : (
                                                                    <Badge className="bg-[var(--success-bg)] text-[var(--success-text)] border border-[var(--success-border)] text-[9px] font-semibold px-1.5 h-4">PAID</Badge>
                                                                )}
                                                            </div>
                                                            <p className="text-xs text-muted-foreground font-mono mt-0.5">{f.receipt_number}</p>
                                                        </div>
                                                        <div className="text-right text-sm">
                                                            <p className="font-mono font-bold text-foreground">{formatTaka(f.amount_paid)}</p>
                                                            <p className="text-xs text-muted-foreground mt-0.5">{f.payment_date ? new Date(f.payment_date).toLocaleDateString('en-GB') : "-"}</p>
                                                        </div>
                                                    </div>
                                                );
                                            })}
                                        </CardContent>
                                    </Card>
                                </TabsContent>

                                <TabsContent value="actions" className="space-y-4">
                                    <Card>
                                        <CardHeader><CardTitle className="text-sm">Inline Update Profile Information</CardTitle></CardHeader>
                                        <CardContent className="space-y-4">
                                            <div className="grid md:grid-cols-2 gap-3">
                                                <div className="space-y-1"><Label htmlFor="profile-name">Name</Label><Input id="profile-name" value={actionForm.name} onChange={(e) => setActionForm((p) => ({ ...p, name: e.target.value }))} /></div>
                                                <div className="space-y-1"><Label htmlFor="profile-phone">Phone</Label><Input id="profile-phone" value={actionForm.phone} onChange={(e) => setActionForm((p) => ({ ...p, phone: e.target.value }))} /></div>
                                                <div className="space-y-1"><Label htmlFor="profile-father">Father Name</Label><Input id="profile-father" value={actionForm.father_name} onChange={(e) => setActionForm((p) => ({ ...p, father_name: e.target.value }))} /></div>
                                                <div className="space-y-1"><Label htmlFor="profile-mother">Mother Name</Label><Input id="profile-mother" value={actionForm.mother_name} onChange={(e) => setActionForm((p) => ({ ...p, mother_name: e.target.value }))} /></div>
                                                <div className="space-y-1"><Label htmlFor="profile-blood">Blood Group</Label><Input id="profile-blood" value={actionForm.blood_group} onChange={(e) => setActionForm((p) => ({ ...p, blood_group: e.target.value }))} /></div>
                                            </div>

                                            {/* Residence Type & Transport Section */}
                                            <div className="rounded-lg border border-border/80 bg-muted/20 p-3.5 space-y-3">
                                                <div className="flex items-center justify-between">
                                                    <Label className="text-xs font-bold text-foreground flex items-center gap-1.5">
                                                        <Home size={15} className="text-primary" />
                                                        Residence Type
                                                    </Label>
                                                </div>
                                                <div className="grid grid-cols-3 gap-2">
                                                    {[
                                                        { value: "non_residential", label: "Non-Residential", icon: School },
                                                        { value: "residential", label: "Residential", icon: Building2 },
                                                        { value: "day_care", label: "Day Care", icon: Clock },
                                                    ].map((opt) => {
                                                        const IconComp = opt.icon;
                                                        const isSelected = actionForm.residence_type === opt.value;
                                                        return (
                                                            <button
                                                                key={opt.value}
                                                                type="button"
                                                                onClick={() => setActionForm((p) => ({ ...p, residence_type: opt.value }))}
                                                                className={`flex items-center justify-center gap-1.5 h-[38px] px-3 rounded-[var(--r-md)] border text-xs font-semibold transition-colors cursor-pointer ${
                                                                    isSelected
                                                                        ? "bg-[var(--primary-tint)] text-primary border-primary/30"
                                                                        : "bg-card hover:bg-surface-sunken text-text-secondary border-border"
                                                                }`}
                                                            >
                                                                <IconComp size={15} />
                                                                <span>{opt.label}</span>
                                                            </button>
                                                        );
                                                    })}
                                                </div>

                                                {(actionForm.residence_type === "non_residential" || actionForm.residence_type === "day_care") && (
                                                    <div className="pt-2 border-t border-border/50 space-y-2.5">
                                                        <div className="flex items-center justify-between">
                                                            <Label className="text-xs font-medium text-foreground flex items-center gap-1.5">
                                                                <Bus size={14} className="text-muted-foreground" /> Uses School Transport
                                                            </Label>
                                                            <div className="flex items-center gap-1 bg-surface-sunken p-1 rounded-[var(--r-md)] border border-border">
                                                                <button
                                                                    type="button"
                                                                    onClick={() => setActionForm((p) => ({ ...p, uses_transport: true }))}
                                                                    className={`h-7 px-3 text-xs rounded-[var(--r-sm)] font-semibold transition-colors cursor-pointer ${
                                                                        actionForm.uses_transport
                                                                            ? "bg-[var(--primary-tint)] text-primary border border-primary/30"
                                                                            : "text-text-secondary hover:text-foreground border border-transparent"
                                                                    }`}
                                                                >
                                                                    Yes
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => setActionForm((p) => ({ ...p, uses_transport: false }))}
                                                                    className={`h-7 px-3 text-xs rounded-[var(--r-sm)] font-semibold transition-colors cursor-pointer ${
                                                                        !actionForm.uses_transport
                                                                            ? "bg-card text-foreground border border-border"
                                                                            : "text-text-secondary hover:text-foreground border border-transparent"
                                                                    }`}
                                                                >
                                                                    No
                                                                </button>
                                                            </div>
                                                        </div>

                                                        {actionForm.uses_transport && (
                                                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                                                                <div className="space-y-1">
                                                                    <Label htmlFor="profile-route" className="text-[11px] text-muted-foreground font-medium">Route</Label>
                                                                    <Input id="profile-route" placeholder="e.g. Route 4 (Agrabad - Campus)" value={actionForm.transport_route} onChange={(e) => setActionForm((p) => ({ ...p, transport_route: e.target.value }))}
 className="h-8.5 text-xs"
 />
                                                                </div>
                                                                <div className="space-y-1">
                                                                    <Label htmlFor="profile-pickup" className="text-[11px] text-muted-foreground font-medium">Pickup Point</Label>
                                                                    <Input id="profile-pickup" placeholder="e.g. GEC Circle" value={actionForm.pickup_point} onChange={(e) => setActionForm((p) => ({ ...p, pickup_point: e.target.value }))}
 className="h-8.5 text-xs"
 />
                                                                </div>
                                                                <div className="space-y-1">
                                                                    <Label htmlFor="profile-vehicle" className="text-[11px] text-muted-foreground font-medium">Vehicle / Bus No</Label>
                                                                    <Input id="profile-vehicle" placeholder="e.g. Bus-05" value={actionForm.vehicle_no} onChange={(e) => setActionForm((p) => ({ ...p, vehicle_no: e.target.value }))}
 className="h-8.5 text-xs"
 />
                                                                </div>
                                                            </div>
                                                        )}
                                                    </div>
                                                )}

                                                {actionForm.residence_type === "residential" && (
                                                    <div className="pt-2 border-t border-border/50 space-y-1">
                                                        <Label htmlFor="profile-dormitory" className="text-xs font-medium text-foreground">Hostel / Dormitory & Room Details</Label>
                                                        <Input id="profile-dormitory" placeholder="e.g. Hall A, 3rd Floor, Room 302" value={actionForm.dormitory_info} onChange={(e) => setActionForm((p) => ({ ...p, dormitory_info: e.target.value }))}
 className="h-8.5 text-xs"
 />
                                                    </div>
                                                )}
                                            </div>

                                            {/* Structured Address Picker */}
                                            <AddressPicker
                                                value={actionForm.address}
                                                onChange={(formatted) => setActionForm((p) => ({ ...p, address: formatted }))}
                                                idPrefix="student-profile-edit"
                                            />

                                            <div className="mt-2"><Button onClick={handleUpdateBasic} disabled={saving}>{saving ? "Saving..." : "Save Changes"}</Button></div>
                                        </CardContent>
                                    </Card>

                                    <Card>
                                        <CardHeader><CardTitle className="text-sm">Section Transfer Workflow</CardTitle></CardHeader>
                                        <CardContent className="grid md:grid-cols-3 gap-4">
                                            <div className="space-y-1">
                                                <Label>Class</Label>
                                                <Select value={actionForm.transferClassId} onValueChange={(v) => setActionForm((p) => ({ ...p, transferClassId: v, transferSectionId: "" }))}>
                                                    <SelectTrigger><SelectValue placeholder="Select class" /></SelectTrigger>
                                                    <SelectContent>{classes.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
                                                </Select>
                                            </div>
                                            <div className="space-y-1">
                                                <Label>Section</Label>
                                                <Select value={actionForm.transferSectionId} onValueChange={(v) => setActionForm((p) => ({ ...p, transferSectionId: v }))}>
                                                    <SelectTrigger><SelectValue placeholder="Select section" /></SelectTrigger>
                                                    <SelectContent>{transferSections.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}</SelectContent>
                                                </Select>
                                            </div>
                                            <div className="space-y-1">
                                                <Label>New Roll</Label>
                                                <Input value={actionForm.transferRoll} onChange={(e) => setActionForm((p) => ({ ...p, transferRoll: e.target.value }))} />
                                            </div>
                                            <div className="md:col-span-3 mt-2"><Button variant="outline" onClick={handleTransferInline} disabled={saving}>{saving ? "Processing..." : "Transfer Student"}</Button></div>
                                        </CardContent>
                                    </Card>

                                    <Card>
                                        <CardHeader className="pb-3">
                                            <CardTitle className="text-sm font-semibold flex items-center gap-2">
                                                <FileText className="h-4 w-4 text-primary" />
                                                Official Institutional Documents & Certificates
                                            </CardTitle>
                                        </CardHeader>
                                        <CardContent className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                                            <Button variant="outline" size="sm" onClick={handlePrintIdCard} className="justify-start gap-2 h-10">
                                                <CreditCard className="h-4 w-4 text-primary shrink-0" />
                                                <span>Student ID Card (CR80)</span>
                                            </Button>
                                            <Button variant="outline" size="sm" onClick={() => void handlePrintTestimonial()} className="justify-start gap-2 h-10">
                                                <FileText className="h-4 w-4 text-primary shrink-0" />
                                                <span>Testimonial / Certificate</span>
                                            </Button>
                                            <Button variant="outline" size="sm" onClick={() => void handlePrintTransferCertificate()} className="justify-start gap-2 h-10">
                                                <MoveRight className="h-4 w-4 text-primary shrink-0" />
                                                <span>Transfer Certificate (TC)</span>
                                            </Button>
                                            <Button variant="outline" size="sm" onClick={handlePrintAdmissionForm} className="justify-start gap-2 h-10">
                                                <School className="h-4 w-4 text-primary shrink-0" />
                                                <span>Admission Form (Archival)</span>
                                            </Button>
                                            <Button variant="outline" size="sm" onClick={() => void handlePrintHonorCertificate()} className="justify-start gap-2 h-10">
                                                <Award className="h-4 w-4 text-primary shrink-0" />
                                                <span>Certificate of Merit</span>
                                            </Button>
                                            <Button variant="outline" size="sm" onClick={() => handlePrintReport(selectedCategoryTab)} className="justify-start gap-2 h-10">
                                                <Printer className="h-4 w-4 text-primary shrink-0" />
                                                <span>Academic Progress Report</span>
                                            </Button>
                                        </CardContent>
                                    </Card>

                                    <Card className="border-[var(--danger-border)] bg-card">
                                        <CardHeader><CardTitle className="text-sm text-[var(--danger-text)]">Danger Zone</CardTitle></CardHeader>
                                        <CardContent className="flex gap-2">
                                            <Button variant="destructive" onClick={() => onRequestDelete?.(student)}><Trash2 className="h-4 w-4 mr-1" strokeWidth={1.2} />Delete Student</Button>
                                        </CardContent>
                                    </Card>
                                </TabsContent>
                            </Tabs>
                    </DrawerBody>
                )}
            </DrawerContent>
        </Drawer>
    );
}
