"use client";

import "@/styles/print-docs.css";
import { useEffect, useState, useMemo, useCallback, useRef } from "react";
import Link from "next/link";
import type { PostgrestError } from "@supabase/supabase-js";
import { csvRow } from "@/lib/csv";
import { createClient } from "@/lib/supabase/client";
import { fetchAllPages } from "@/lib/supabase/fetch-all";
import { getDhakaDateString } from "@/lib/date-utils";
import { generateDocumentCode } from "@/lib/document-codes";
import {
    resolveSemesterAttendanceWindow,
    summarizeCohortAttendance,
    type AttendanceRecordLike,
    type ExamRoutineConfigLike,
    type ExamScheduleDateLike,
    type StudentAttendanceSummary,
} from "@/lib/attendance/semester-attendance";
import {
    isBoardEvaluationClass,
    filterDisplayClasses,
    deduplicateGradingRules,
    compareStudentRoll,
} from "@/lib/class-normalization";
import { printHtmlDirectly } from "@/lib/print-utils";
import {
    type SchoolInfo as PrintSchoolInfo,
    type MarksheetPrintData,
    type MarksheetSubjectRow,
    type MarksheetGradingScaleItem,
    renderSingleMarksheetBodyHtml,
    generateMarksheetHtml,
    generateBulkMarksheetsHtml,
    generateTabulationSheetHtml,
} from "@/lib/print-document-builder";
import {
    MARK_COLUMNS,
    STUDENT_COLUMNS,
    SUBJECT_COLUMNS,
} from "@/lib/supabase/select-columns";
import type { Class, Section, Exam, Student, Subject, Mark, GradingRule, SchoolInfo, ExamSubjectConfig } from "@/lib/database.types";
import { getCachedClasses, getCachedExams, getCachedGradingRules, getCachedSchoolInfo, getCachedExamConfigs, getCachedSections } from "@/lib/cache/master-data-cache";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { BarChart as ChartBar, Printer, Eye, AlertCircle as WarningCircle, Download as DownloadSimple, X, Megaphone, Calculator, GraduationCap, RotateCcw } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogClose } from "@/components/ui/dialog";
import { PrintPreviewModal } from "@/components/print/print-preview-modal";
import {
    calculateSubjectGrade,
    resolveEffectiveExamSubjectMarks,
    roundToTwoDecimals,
    calculateStudentSemesterSummary,
    calculateBoardStandardSemesterSummary,
    DEFAULT_BOARD_SUBJECT_PAIRS,
    type SubjectPairConfig,
    calculateStudentFinalSummary,
    sortAndRankStudentResults,
    getPositionSuffix,
    getGradeBadgeStyle,
    type StudentRankedResult,
    type StudentSubjectCalculation,
} from "@/lib/academic-calculator";
import { SEMESTER_WEIGHTS, ALL_DEFAULT_GRADING } from "@/lib/constants/exam-defaults";

const FINAL_RESULT_ID = "__final_result__";
const STUDENT_CHUNK_SIZE = 200;

function getActiveSubjectsForExam(
    classSubjects: Subject[],
    examId: string,
    configs: ExamSubjectConfig[]
): Subject[] {
    if (!examId) return classSubjects;
    const configsForExam = configs.filter((c) => c.exam_id === examId);
    if (configsForExam.length === 0) return classSubjects;
    const configuredIds = new Set(configsForExam.map((c) => c.subject_id));
    const matched = classSubjects.filter((s) => configuredIds.has(s.id));
    return matched.length > 0 ? matched : classSubjects;
}

export default function ResultsPage() {
    const [classes, setClasses] = useState<Class[]>([]);
    const [sections, setSections] = useState<Section[]>([]);
    const [exams, setExams] = useState<Exam[]>([]);
    const [selectedClass, setSelectedClass] = useState("");
    const [selectedSection, setSelectedSection] = useState("");
    const [selectedExam, setSelectedExam] = useState("");
    const [results, setResults] = useState<StudentRankedResult[]>([]);
    const [gradingRules, setGradingRules] = useState<GradingRule[]>([]);
    const [schoolInfo, setSchoolInfo] = useState<SchoolInfo | null>(null);
    const [examSubjectConfigs, setExamSubjectConfigs] = useState<ExamSubjectConfig[]>([]);
    const [processing, setProcessing] = useState(false);
    const [batchProgress, setBatchProgress] = useState<{ current: number; total: number } | null>(null);
    const [generated, setGenerated] = useState(false);
    const [emptyReason, setEmptyReason] = useState<string | null>(null);
    const [reportStudent, setReportStudent] = useState<StudentRankedResult | null>(null);
    const [printPreview, setPrintPreview] = useState<{ open: boolean; title: string; html: string; landscape?: boolean }>({
        open: false,
        title: "",
        html: "",
        landscape: false,
    });
    const [currentClassSubjects, setCurrentClassSubjects] = useState<Subject[]>([]);
    const [searchQuery, setSearchQuery] = useState("");
    const [selectedAcademicYear, setSelectedAcademicYear] = useState(new Date().getFullYear().toString());
    const [resolvedAcademicYear, setResolvedAcademicYear] = useState("");
    const [sectionsLoadedForClass, setSectionsLoadedForClass] = useState("");
    const [loadError, setLoadError] = useState<string | null>(null);
    const deepLinkRef = useRef<{ examId: string | null; classId: string | null; sectionId: string | null }>({
        examId: null,
        classId: null,
        sectionId: null,
    });
    const lastAutoComputeKeyRef = useRef("");

    const supabase = useMemo(() => createClient(), []);

    const loadInitialData = useCallback(async () => {
        setLoadError(null);
        try {
            if (typeof window !== "undefined") {
                const sp = new URLSearchParams(window.location.search);
                deepLinkRef.current = {
                    examId: sp.get("examId"),
                    classId: sp.get("classId"),
                    sectionId: sp.get("sectionId"),
                };
            }
            const [cData, eData, gData, sData, cfgData, studentCountRes] = await Promise.all([
                getCachedClasses(),
                getCachedExams(),
                getCachedGradingRules(),
                getCachedSchoolInfo(),
                getCachedExamConfigs(),
                fetchAllPages<{ class_id: string }>((from, to) =>
                    supabase
                        .from("students")
                        .select("class_id")
                        .order("id", { ascending: true })
                        .range(from, to) as unknown as PromiseLike<{
                            data: { class_id: string }[] | null;
                            error: PostgrestError | null;
                        }>
                ),
            ]);
            if (studentCountRes.error) {
                throw studentCountRes.error;
            }
            const classCountMap = new Map<string, number>();
            for (const row of studentCountRes.data ?? []) {
                if (row.class_id) {
                    classCountMap.set(row.class_id, (classCountMap.get(row.class_id) ?? 0) + 1);
                }
            }
            const filteredClasses = filterDisplayClasses(cData, classCountMap);
            setClasses(filteredClasses);
            setExams(eData);
            setGradingRules(
                deduplicateGradingRules(
                    gData as unknown as Array<GradingRule & { marks_category: string }>
                ) as unknown as GradingRule[]
            );
            if (sData) {
                setSchoolInfo(sData);
                if (sData.current_academic_year) {
                    setSelectedAcademicYear(sData.current_academic_year);
                }
            }
            setExamSubjectConfigs(cfgData);

            const firstPopulatedClass =
                filteredClasses.find((c) => (classCountMap.get(c.id) ?? 0) > 0) ??
                filteredClasses[0];
            const targetClassId =
                deepLinkRef.current.classId && filteredClasses.some((c) => c.id === deepLinkRef.current.classId)
                    ? deepLinkRef.current.classId
                    : (firstPopulatedClass?.id ?? "");
            deepLinkRef.current.classId = null;
            if (targetClassId) {
                setSelectedClass((prev) => prev || targetClassId);
            }

            const targetExamId =
                deepLinkRef.current.examId &&
                    (deepLinkRef.current.examId === FINAL_RESULT_ID || eData.some((e) => e.id === deepLinkRef.current.examId))
                    ? deepLinkRef.current.examId
                    : (eData[0]?.id ?? "");
            deepLinkRef.current.examId = null;
            if (targetExamId) {
                setSelectedExam((prev) => prev || targetExamId);
            }
        } catch (err: unknown) {
            const msg = err instanceof Error ? err.message : "Failed to load results setup data";
            setLoadError(msg);
            toast.error(msg);
        } finally {
            // Initialization complete
        }
    }, [supabase]);

    useEffect(() => {
        void loadInitialData();
    }, [loadInitialData]);

    useEffect(() => {
        if (!selectedClass) {
            setSections([]);
            setSelectedSection("");
            setSectionsLoadedForClass("");
            return;
        }
        let cancelled = false;
        (async () => {
            const sData = await getCachedSections(selectedClass);
            if (cancelled) return;
            setSections(sData);
            const paramSecId = deepLinkRef.current.sectionId;
            deepLinkRef.current.sectionId = null;
            if (paramSecId && (paramSecId === "all" || sData.some((s) => s.id === paramSecId))) {
                setSelectedSection(paramSecId);
            } else {
                setSelectedSection("all");
            }
            setSectionsLoadedForClass(selectedClass);
        })();
        return () => {
            cancelled = true;
        };
    }, [selectedClass]);

    const isFinal = selectedExam === FINAL_RESULT_ID;
    const selectedExamObj = exams.find((e) => e.id === selectedExam);
    const isMCT = selectedExamObj?.exam_type === "mct";
    const isSemester = selectedExamObj?.exam_type === "semester";
    const pairedMctExam = isSemester ? exams.find((e) => e.exam_type === "mct" && e.term === selectedExamObj?.term) : null;
    const showPosition = !isMCT;

    const academicYearOptions = useMemo(() => {
        const y = new Date().getFullYear();
        const options: string[] = [];
        for (let i = y - 2; i <= y + 1; i++) options.push(i.toString());
        return options;
    }, []);

    // ── Check if Board Standard evaluation is active for exam & class ──
    const isBoardStandardForExam = useCallback(
        (targetExamId: string, classIdOverride?: string): boolean => {
            if (!schoolInfo || schoolInfo.board_evaluation_mode !== "board_standard") return false;
            const resolvedClassId = classIdOverride || selectedClass;
            const currentCls = classes.find((c) => c.id === resolvedClassId);
            if (!currentCls) return false;

            const classMatches = isBoardEvaluationClass(
                currentCls.name,
                schoolInfo.board_evaluation_classes,
                currentCls.numeric_value
            );
            if (!classMatches) return false;

            if (schoolInfo.board_evaluation_exam_scope === "specific") {
                const allowedExamIds = schoolInfo.board_evaluation_exam_ids || [];
                return allowedExamIds.includes(targetExamId);
            }
            return true;
        },
        [schoolInfo, classes, selectedClass]
    );

    const isCurrentExamBoardStandard = useMemo(() => {
        if (!selectedExam || selectedExam === FINAL_RESULT_ID) return false;
        return isBoardStandardForExam(selectedExam);
    }, [selectedExam, isBoardStandardForExam]);

    const examConfigMap = useMemo(() => {
        const map = new Map<string, ExamSubjectConfig>();
        for (const cfg of examSubjectConfigs) {
            map.set(`${cfg.exam_id}:${cfg.subject_id}`, cfg);
        }
        return map;
    }, [examSubjectConfigs]);

    const fetchMarksForExams = useCallback(
        async (targetExamIds: string[], studentIds: string[], yearFilter: string | null): Promise<Mark[]> => {
            if (targetExamIds.length === 0 || studentIds.length === 0) return [];
            const idChunks: string[][] = [];
            for (let i = 0; i < studentIds.length; i += STUDENT_CHUNK_SIZE) {
                idChunks.push(studentIds.slice(i, i + STUDENT_CHUNK_SIZE));
            }
            const chunkResults = await Promise.all(
                idChunks.map((idChunk) =>
                    fetchAllPages<Mark>((from, to) => {
                        let q = supabase
                            .from("marks")
                            .select(MARK_COLUMNS)
                            .in("exam_id", targetExamIds)
                            .in("student_id", idChunk)
                            .order("id", { ascending: true })
                            .range(from, to);
                        if (yearFilter && yearFilter !== "all") {
                            q = q.eq("academic_year", yearFilter);
                        }
                        return q as unknown as PromiseLike<{
                            data: Mark[] | null;
                            error: PostgrestError | null;
                        }>;
                    })
                )
            );
            const allMarks: Mark[] = [];
            for (const { data, error } of chunkResults) {
                if (error) throw error;
                if (data) allMarks.push(...data);
            }
            if (!yearFilter || yearFilter === "all") {
                allMarks.sort((a, b) => (b.academic_year || "").localeCompare(a.academic_year || ""));
            }
            return allMarks;
        },
        [supabase]
    );

    // ── Generate semester result for students ──
    const generateSemesterResult = useCallback(
        async (
            examId: string,
            students: Student[],
            subjects: Subject[],
            academicYearOverride?: string | null,
            prefetchedMarksByExam?: Map<string, Mark[]>,
            classIdOverride?: string
        ): Promise<StudentRankedResult[]> => {
            const exam = exams.find((e) => e.id === examId);
            if (!exam) return [];
            const activeExamSubjects = getActiveSubjectsForExam(subjects, examId, examSubjectConfigs);
            const yearFilter =
                academicYearOverride !== undefined ? academicYearOverride : selectedAcademicYear;
            const studentIds = students.map((s) => s.id);
            const pairedMct = exam.exam_type === "semester" ? exams.find((e) => e.exam_type === "mct" && e.term === exam.term) : null;

            let directMarks: Mark[];
            let mctMarks: Mark[];
            if (prefetchedMarksByExam) {
                directMarks = prefetchedMarksByExam.get(examId) || [];
                mctMarks = pairedMct ? prefetchedMarksByExam.get(pairedMct.id) || [] : [];
            } else {
                const examIds = pairedMct ? [examId, pairedMct.id] : [examId];
                const fetched = await fetchMarksForExams(examIds, studentIds, yearFilter);
                directMarks = fetched.filter((m) => m.exam_id === examId);
                mctMarks = pairedMct ? fetched.filter((m) => m.exam_id === pairedMct.id) : [];
            }

            const resolvedMarkYear =
                yearFilter && yearFilter !== "all"
                    ? yearFilter
                    : directMarks[0]?.academic_year ||
                    mctMarks[0]?.academic_year ||
                    schoolInfo?.current_academic_year ||
                    String(new Date().getFullYear());

            // Pre-index marks into Maps for O(1) lookup (eliminates O(S * Sub * M) inner scans)
            const directMarkMap = new Map<string, Mark>();
            for (const m of directMarks) {
                const key = `${m.student_id}:${m.subject_id}`;
                if (!directMarkMap.has(key)) directMarkMap.set(key, m);
            }
            const mctMarkMap = new Map<string, Mark>();
            const mctSubjectSet = new Set<string>();
            for (const m of mctMarks) {
                const key = `${m.student_id}:${m.subject_id}`;
                if (!mctMarkMap.has(key)) mctMarkMap.set(key, m);
                mctSubjectSet.add(m.subject_id);
            }

            return students.map((student) => {
                const studentGroup = student.group_name || "None";
                const applicableSubjects = activeExamSubjects.filter(
                    (s) => !s.group_name || s.group_name === "Common" || s.group_name === studentGroup
                );

                const subjectResults: StudentSubjectCalculation[] = applicableSubjects.map((subject) => {
                    const mC = pairedMct ? examConfigMap.get(`${pairedMct.id}:${subject.id}`) : undefined;
                    const sC = examConfigMap.get(`${examId}:${subject.id}`);
                    const hasMctMarks = Boolean(pairedMct && mctSubjectSet.has(subject.id));
                    const hasMctConfig = Boolean(mC);
                    const isCombinedWithMct = Boolean(pairedMct && (hasMctConfig || hasMctMarks));

                    const effectiveConfig = resolveEffectiveExamSubjectMarks({
                        subject,
                        exam,
                        examConfig: sC,
                        pairedMctConfig: mC,
                        isCombinedWithMct,
                    });
                    const wF = effectiveConfig.fullMarks;

                    let wO = 0;
                    let mark: Mark | null = null;
                    let mctO: number | undefined = undefined;
                    let semO: number | undefined = undefined;

                    if (isCombinedWithMct) {
                        const mM = mctMarkMap.get(`${student.id}:${subject.id}`);
                        const sM = directMarkMap.get(`${student.id}:${subject.id}`);
                        mctO = mM?.total ?? 0;
                        semO = sM?.total ?? 0;
                        const mctW = mC?.weight_percent ?? 100;
                        const semW = sC?.weight_percent ?? 100;
                        wO = ((mctO ?? 0) * (mctW / 100)) + ((semO ?? 0) * (semW / 100));
                        mark = {
                            id: "",
                            student_id: student.id,
                            subject_id: subject.id,
                            exam_id: examId,
                            academic_year: resolvedMarkYear,
                            theory: null,
                            mcq: null,
                            practical: null,
                            total: wO,
                            created_at: "",
                        };
                    } else {
                        mark = directMarkMap.get(`${student.id}:${subject.id}`) || null;
                        semO = mark?.total ?? 0;
                        wO = (semO ?? 0) * (effectiveConfig.weightPercent / 100);
                    }

                    wO = Math.round(wO * 100 + 0.0001) / 100;
                    const gradeInfo = calculateSubjectGrade(wO, wF, gradingRules);
                    const passedSubject = gradeInfo.isPass && wO >= effectiveConfig.passMarks;

                    return {
                        subject,
                        mark,
                        grade: passedSubject ? gradeInfo.grade : "F",
                        gradePoint: passedSubject ? gradeInfo.gradePoint : 0,
                        effectiveFullMarks: wF,
                        effectivePassMarks: effectiveConfig.passMarks,
                        weightedObtained: wO,
                        weightedFull: wF,
                        mctObtained: mctO,
                        semesterObtained: semO,
                    };
                });

                const effectiveApplicableSubjects = applicableSubjects.map((subj, idx) => ({
                    ...subj,
                    full_marks: subjectResults[idx]?.weightedFull ?? subj.full_marks,
                }));

                const resolvedClassId = classIdOverride || student.class_id || selectedClass;
                if (isBoardStandardForExam(examId, resolvedClassId)) {
                    const pairs = (schoolInfo?.board_subject_pairs as SubjectPairConfig[]) || DEFAULT_BOARD_SUBJECT_PAIRS;
                    return calculateBoardStandardSemesterSummary(
                        student,
                        subjectResults,
                        effectiveApplicableSubjects,
                        pairs,
                        gradingRules
                    );
                }
                return calculateStudentSemesterSummary(student, subjectResults, effectiveApplicableSubjects);
            });
        },
        [exams, examSubjectConfigs, fetchMarksForExams, examConfigMap, selectedAcademicYear, gradingRules, isBoardStandardForExam, schoolInfo, selectedClass]
    );

    // ── Generate Final (Annual) Result ──
    const generateFinalResult = useCallback(
        async (
            students: Student[],
            subjects: Subject[],
            academicYearOverride?: string | null,
            persistAcademicYear?: string,
            prefetchedMarksByExam?: Map<string, Mark[]>,
            classIdOverride?: string
        ): Promise<StudentRankedResult[]> => {
            const semExams = exams.filter((e) => e.exam_type === "semester");
            if (semExams.length === 0) {
                toast.error("No term exams set yet");
                return [];
            }

            let marksMap = prefetchedMarksByExam;
            if (!marksMap) {
                const yearFilter = academicYearOverride !== undefined ? academicYearOverride : selectedAcademicYear;
                const allExamIds = exams
                    .filter((e) => e.exam_type === "semester" || e.exam_type === "mct")
                    .map((e) => e.id);
                const fetched = await fetchMarksForExams(allExamIds, students.map((s) => s.id), yearFilter);
                marksMap = new Map<string, Mark[]>();
                for (const m of fetched) {
                    const list = marksMap.get(m.exam_id);
                    if (list) list.push(m);
                    else marksMap.set(m.exam_id, [m]);
                }
            }

            const semResultsArr = await Promise.all(
                semExams.map((sem) =>
                    generateSemesterResult(sem.id, students, subjects, academicYearOverride, marksMap, classIdOverride)
                )
            );

            const semResultsByTerm: Record<number, Record<string, StudentRankedResult>> = {};
            semExams.forEach((sem, i) => {
                const termNum = sem.term ?? 0;
                semResultsByTerm[termNum] = {};
                semResultsArr[i].forEach((r) => {
                    semResultsByTerm[termNum][r.student.id] = r;
                });
            });

            // Batch save semester results
            const ay =
                persistAcademicYear ||
                (selectedAcademicYear !== "all" ? selectedAcademicYear : null) ||
                schoolInfo?.current_academic_year ||
                String(new Date().getFullYear());
            const semUpsertResults = await Promise.all(
                semExams.map((sem, i) => {
                    const upserts = semResultsArr[i].map((r) => ({
                        student_id: r.student.id,
                        exam_id: sem.id,
                        academic_year: ay,
                        total_marks: r.totalMarks,
                        total_full_marks: r.totalFullMarks,
                        percentage: r.percentage,
                        gpa: r.displayGpa,
                        grade: r.grade,
                    }));
                    return supabase.from("results").upsert(upserts, { onConflict: "student_id,exam_id,academic_year" });
                })
            );
            for (const semUpsertRes of semUpsertResults) {
                if (semUpsertRes.error) throw semUpsertRes.error;
            }

            return students.map((student) => {
                const studentGroup = student.group_name || "None";
                const applicableSubjects = subjects.filter(
                    (s) => !s.group_name || s.group_name === "Common" || s.group_name === studentGroup
                );
                const studentSemMap: Record<number, StudentRankedResult | undefined> = {
                    1: semResultsByTerm[1]?.[student.id],
                    2: semResultsByTerm[2]?.[student.id],
                    3: semResultsByTerm[3]?.[student.id],
                };
                return calculateStudentFinalSummary(student, applicableSubjects, studentSemMap, SEMESTER_WEIGHTS);
            });
        },
        [exams, fetchMarksForExams, generateSemesterResult, selectedAcademicYear, schoolInfo, supabase]
    );

    const computeSeqRef = useRef(0);

    const handleGenerate = async (silent = false) => {
        if (!selectedClass || !selectedExam) return;
        const reqSeq = ++computeSeqRef.current;
        lastAutoComputeKeyRef.current = `${selectedClass}|${selectedSection}|${selectedExam}|${selectedAcademicYear}`;
        setProcessing(true);
        setEmptyReason(null);

        try {
            // Batch-fetch subjects, active class students, exam schedules, and exam routine configs in parallel
            const [
                { data: subjectsData, error: subjectsErr },
                { data: students, error: studentsErr },
                examSchedulesRes,
                examRoutineConfigsRes,
            ] = await Promise.all([
                supabase
                    .from("subjects")
                    .select(SUBJECT_COLUMNS)
                    .eq("class_id", selectedClass)
                    .order("name"),
                fetchAllPages<Student>((from, to) => {
                    let studentQuery = supabase
                        .from("students")
                        .select(STUDENT_COLUMNS)
                        .eq("class_id", selectedClass)
                        .order("id", { ascending: true })
                        .range(from, to);
                    if (selectedSection && selectedSection !== "all") {
                        studentQuery = studentQuery.eq("section_id", selectedSection);
                    }
                    return studentQuery as unknown as PromiseLike<{
                        data: Student[] | null;
                        error: PostgrestError | null;
                    }>;
                }),
                supabase
                    .from("exam_schedules")
                    .select("exam_id, class_id, exam_date"),
                supabase
                    .from("exam_routine_configs")
                    .select("exam_id, dates"),
            ]);
            if (subjectsErr) throw subjectsErr;
            if (studentsErr) throw studentsErr;
            const examScheduleDates = (examSchedulesRes.error ? [] : examSchedulesRes.data || []) as ExamScheduleDateLike[];
            const examRoutineConfigs = (examRoutineConfigsRes.error ? [] : examRoutineConfigsRes.data || []) as ExamRoutineConfigLike[];

            const subjects = (subjectsData || []) as Subject[];
            if (computeSeqRef.current !== reqSeq) return;
            if (!isFinal && !subjects.length) {
                const msg = "No subjects are configured for this class yet.";
                if (!silent) toast.info(msg);
                setResults([]);
                setEmptyReason(msg);
                setGenerated(true);
                return;
            }

            let studentsToUse = [...(students || [])].sort((a, b) => compareStudentRoll(a.roll, b.roll));

            // Historical fallback if no active students in current class
            if (!isFinal && studentsToUse.length === 0 && subjects.length > 0) {
                const subjectIds = subjects.map((s) => s.id);
                const fetchOldMarkStudentIds = async (yearFilter: string | null) => {
                    const { data: oldMarks, error: oldMarksErr } = await fetchAllPages<{ student_id: string }>(
                        (from, to) => {
                            let q = supabase
                                .from("marks")
                                .select("student_id")
                                .eq("exam_id", selectedExam)
                                .in("subject_id", subjectIds)
                                .order("id", { ascending: true })
                                .range(from, to);
                            if (yearFilter && yearFilter !== "all") {
                                q = q.eq("academic_year", yearFilter);
                            }
                            return q as unknown as PromiseLike<{
                                data: { student_id: string }[] | null;
                                error: PostgrestError | null;
                            }>;
                        }
                    );
                    if (oldMarksErr) throw oldMarksErr;
                    return Array.from(
                        new Set(
                            (oldMarks || [])
                                .map((m) => m.student_id)
                                .filter((id): id is string => Boolean(id))
                        )
                    );
                };

                let oldStudentIds = await fetchOldMarkStudentIds(
                    selectedAcademicYear && selectedAcademicYear !== "all" ? selectedAcademicYear : null
                );
                if (oldStudentIds.length === 0 && selectedAcademicYear && selectedAcademicYear !== "all") {
                    oldStudentIds = await fetchOldMarkStudentIds(null);
                }

                if (oldStudentIds.length > 0) {
                    const oldStudents: Student[] = [];
                    for (let i = 0; i < oldStudentIds.length; i += STUDENT_CHUNK_SIZE) {
                        const idChunk = oldStudentIds.slice(i, i + STUDENT_CHUNK_SIZE);
                        const { data: chunkStudents, error: oldStdErr } = await fetchAllPages<Student>((from, to) =>
                            supabase
                                .from("students")
                                .select(STUDENT_COLUMNS)
                                .in("id", idChunk)
                                .order("id", { ascending: true })
                                .range(from, to) as unknown as PromiseLike<{
                                    data: Student[] | null;
                                    error: PostgrestError | null;
                                }>
                        );
                        if (oldStdErr) throw oldStdErr;
                        if (chunkStudents) oldStudents.push(...chunkStudents);
                    }
                    studentsToUse = [...oldStudents].sort((a, b) => compareStudentRoll(a.roll, b.roll));
                    if (studentsToUse.length > 0 && !silent) {
                        toast.info("Using historical students from records for selected academic year");
                    }
                }
            }

            if (computeSeqRef.current !== reqSeq) return;

            if (!studentsToUse.length) {
                const msg = "No students found in the selected cohort.";
                if (!silent) toast.info(msg);
                setResults([]);
                setEmptyReason(msg);
                setGenerated(true);
                return;
            }
            setCurrentClassSubjects(
                isFinal ? subjects || [] : getActiveSubjectsForExam(subjects || [], selectedExam, examSubjectConfigs)
            );

            // Single-pass batch fetch: marks + attendance tie-breaker in parallel (no duplicate marks round-trips)
            const studentIds = studentsToUse.map((s) => s.id);
            const defaultYear = schoolInfo?.current_academic_year || String(new Date().getFullYear());
            const examIdsToFetch = isFinal
                ? exams.filter((e) => e.exam_type === "semester" || e.exam_type === "mct").map((e) => e.id)
                : [selectedExam, ...(pairedMctExam ? [pairedMctExam.id] : [])];

            const studentSectionMap = new Map<string, string | null>(
                studentsToUse.map((s) => [s.id, s.section_id || null])
            );

            const fetchAttendanceSummaryMap = async (
                yearScope: string | null
            ): Promise<Map<string, StudentAttendanceSummary>> => {
                const todayDhaka = getDhakaDateString();
                const window = resolveSemesterAttendanceWindow({
                    targetExam: isFinal ? null : selectedExamObj,
                    isFinal,
                    exams,
                    schedules: examScheduleDates,
                    routineConfigs: examRoutineConfigs,
                    classId: selectedClass,
                    academicYear: yearScope || defaultYear,
                    todayDhaka,
                });

                if (window.startDate && window.endDate && window.startDate > window.endDate) {
                    return summarizeCohortAttendance([], studentSectionMap, window);
                }

                const idChunks: string[][] = [];
                for (let i = 0; i < studentIds.length; i += STUDENT_CHUNK_SIZE) {
                    idChunks.push(studentIds.slice(i, i + STUDENT_CHUNK_SIZE));
                }
                const attChunks = await Promise.all(
                    idChunks.map((idChunk) =>
                        fetchAllPages<AttendanceRecordLike>((from, to) => {
                            let q = supabase
                                .from("attendance_records")
                                .select("id, student_id, section_id, att_date, status")
                                .in("student_id", idChunk)
                                .order("id", { ascending: true })
                                .range(from, to);
                            if (window.startDate) {
                                q = q.gte("att_date", window.startDate);
                            }
                            if (window.endDate) {
                                q = q.lte("att_date", window.endDate);
                            }
                            return q as unknown as PromiseLike<{
                                data: AttendanceRecordLike[] | null;
                                error: PostgrestError | null;
                            }>;
                        })
                    )
                );
                const allAttRows: AttendanceRecordLike[] = [];
                for (const { data: chunkAtt, error: attendanceError } of attChunks) {
                    if (attendanceError) throw attendanceError;
                    if (chunkAtt) allAttRows.push(...chunkAtt);
                }
                return summarizeCohortAttendance(allAttRows, studentSectionMap, window);
            };

            const initialYearFilter = selectedAcademicYear === "all" ? null : selectedAcademicYear;
            const initialAttendanceYear =
                selectedAcademicYear && selectedAcademicYear !== "all" ? selectedAcademicYear : defaultYear;
            const [initialMarks, initialAttendanceMap] = await Promise.all([
                fetchMarksForExams(examIdsToFetch, studentIds, initialYearFilter),
                fetchAttendanceSummaryMap(initialAttendanceYear),
            ]);

            let attendanceSummaryMap = initialAttendanceMap;
            let prefetchedMarks = initialMarks;
            let yearFilterForCompute: string = selectedAcademicYear;
            let activeAcademicYear: string = initialAttendanceYear;

            if (examIdsToFetch.length > 0) {
                if (selectedAcademicYear === "all") {
                    if (prefetchedMarks.length === 0) {
                        const msg = isFinal
                            ? "No semester marks recorded for these students across any session."
                            : "No examination marks recorded for this selection yet.";
                        if (!silent) toast.info(msg);
                        setResults([]);
                        setEmptyReason(msg);
                        setGenerated(true);
                        setProcessing(false);
                        return;
                    }
                    const distinctYears = Array.from(
                        new Set(prefetchedMarks.map((m) => m.academic_year).filter(Boolean))
                    ).sort((a, b) => b.localeCompare(a));
                    activeAcademicYear = distinctYears[0] || defaultYear;
                    yearFilterForCompute = distinctYears.length === 1 ? distinctYears[0] : "all";
                    if (activeAcademicYear !== initialAttendanceYear) {
                        attendanceSummaryMap = await fetchAttendanceSummaryMap(activeAcademicYear);
                    }
                } else if (prefetchedMarks.length === 0) {
                    const fallbackMarks = await fetchMarksForExams(examIdsToFetch, studentIds, null);
                    if (fallbackMarks.length === 0) {
                        const msg = isFinal
                            ? `No semester marks recorded for these students in session ${activeAcademicYear}.`
                            : `No examination marks recorded for these students in session ${activeAcademicYear}.`;
                        if (!silent) toast.info(msg);
                        setResults([]);
                        setEmptyReason(msg);
                        setGenerated(true);
                        setProcessing(false);
                        return;
                    }
                    const distinctFallback = Array.from(
                        new Set(fallbackMarks.map((m) => m.academic_year).filter(Boolean))
                    ).sort((a, b) => b.localeCompare(a));
                    const fallbackYear = distinctFallback[0] || defaultYear;
                    if (!silent) {
                        toast.info(
                            `No marks found for ${selectedAcademicYear}; loaded marks from session ${fallbackYear}.`
                        );
                    }
                    yearFilterForCompute = fallbackYear;
                    activeAcademicYear = fallbackYear;
                    prefetchedMarks = fallbackMarks.filter((m) => m.academic_year === fallbackYear);
                    if (fallbackYear !== initialAttendanceYear) {
                        attendanceSummaryMap = await fetchAttendanceSummaryMap(fallbackYear);
                    }
                }
            }
            setResolvedAcademicYear(activeAcademicYear);

            const prefetchedMarksByExam = new Map<string, Mark[]>();
            for (const m of prefetchedMarks) {
                const list = prefetchedMarksByExam.get(m.exam_id);
                if (list) list.push(m);
                else prefetchedMarksByExam.set(m.exam_id, [m]);
            }

            let studentResults: StudentRankedResult[];

            if (isFinal) {
                studentResults = await generateFinalResult(
                    studentsToUse,
                    subjects || [],
                    yearFilterForCompute,
                    activeAcademicYear,
                    prefetchedMarksByExam,
                    selectedClass
                );
                studentResults.forEach((r) => {
                    const summary = attendanceSummaryMap.get(r.student.id);
                    r.workingDays = summary?.workingDays ?? 0;
                    r.attendanceCount = summary?.present ?? 0;
                    r.absentCount = summary?.absent ?? 0;
                });
                studentResults = sortAndRankStudentResults(studentResults, true);

                // Persist final results to final_results and final_result_details with accurate academic year
                const finalResultPayloads = studentResults.map((r) => ({
                    student_id: r.student.id,
                    class_id: selectedClass,
                    academic_year: activeAcademicYear,
                    total_marks: r.totalMarks,
                    total_full_marks: r.totalFullMarks,
                    percentage: r.percentage,
                    gpa: r.displayGpa,
                    grade: r.grade,
                    position: r.position ?? null,
                }));

                const { data: frRows, error: frErr } = await supabase
                    .from("final_results")
                    .upsert(finalResultPayloads, { onConflict: "student_id,class_id,academic_year" })
                    .select("id, student_id");
                if (frErr) throw frErr;

                if (frRows && frRows.length > 0) {
                    const frMap = new Map(frRows.map((fr) => [fr.student_id, fr.id]));
                    // Payload shape mirrors the semester breakdown rows; a single
                    // boundary cast bridges the generated-types drift here.
                    const allDetails = studentResults.flatMap((r) => {
                        const frId = frMap.get(r.student.id);
                        if (!frId || !r.semesterBreakdown) return [];
                        return r.semesterBreakdown.map((b) => ({
                            final_result_id: frId,
                            term: b.term,
                            weight_percent: b.weight,
                            marks_obtained: b.totalMarks,
                            full_marks: b.totalFullMarks,
                            percentage: b.percentage,
                            gpa: b.gpa,
                            grade: b.grade,
                        }));
                    });
                    if (allDetails.length > 0) {
                        const { error: frDetailsErr } = await supabase
                            .from("final_result_details")
                            .upsert(
                                allDetails,
                                { onConflict: "final_result_id,term" }
                            );
                        if (frDetailsErr) throw frDetailsErr;
                    }
                }
            } else {
                studentResults = await generateSemesterResult(
                    selectedExam,
                    studentsToUse,
                    subjects || [],
                    yearFilterForCompute,
                    prefetchedMarksByExam,
                    selectedClass
                );
                if (computeSeqRef.current !== reqSeq) return;
                const upserts = studentResults.map((r) => ({
                    student_id: r.student.id,
                    exam_id: selectedExam,
                    academic_year: activeAcademicYear,
                    total_marks: r.totalMarks,
                    total_full_marks: r.totalFullMarks,
                    percentage: r.percentage,
                    gpa: r.displayGpa,
                    grade: r.grade,
                }));
                const { error: upsertErr } = await supabase
                    .from("results")
                    .upsert(upserts, { onConflict: "student_id,exam_id,academic_year" });
                if (upsertErr) throw upsertErr;

                studentResults.forEach((r) => {
                    const summary = attendanceSummaryMap.get(r.student.id);
                    r.workingDays = summary?.workingDays ?? 0;
                    r.attendanceCount = summary?.present ?? 0;
                    r.absentCount = summary?.absent ?? 0;
                });

                if (showPosition) {
                    studentResults = sortAndRankStudentResults(studentResults, false);
                }
            }

            if (computeSeqRef.current !== reqSeq) return;

            setResults(studentResults.sort((a, b) => compareStudentRoll(a.student.roll, b.student.roll)));
            setEmptyReason(
                studentResults.length === 0
                    ? "No results yet for this selection."
                    : null
            );
            setGenerated(true);
            if (!silent) {
                if (studentResults.length === 0) {
                    toast.info("No results yet for this selection.");
                } else {
                    toast.success(`Results computed successfully for ${studentResults.length} students`);
                }
            }
        } catch (err: unknown) {
            if (computeSeqRef.current !== reqSeq) return;
            toast.error(err instanceof Error ? err.message : "Failed to compute results");
        } finally {
            if (computeSeqRef.current === reqSeq) {
                setProcessing(false);
            }
        }
    };

    const handleGenerateRef = useRef(handleGenerate);
    handleGenerateRef.current = handleGenerate;

    useEffect(() => {
        if (!selectedClass || !selectedExam) return;
        if (sectionsLoadedForClass !== selectedClass) return;
        if (classes.length === 0 || exams.length === 0) return;
        const key = `${selectedClass}|${selectedSection}|${selectedExam}|${selectedAcademicYear}`;
        if (lastAutoComputeKeyRef.current === key) return;
        lastAutoComputeKeyRef.current = key;
        void handleGenerateRef.current(true);
    }, [selectedClass, selectedSection, selectedExam, selectedAcademicYear, sectionsLoadedForClass, classes.length, exams.length]);

    const handleBatchComputeAllClasses = async () => {
        if (!selectedExam || classes.length === 0) return;
        setProcessing(true);
        setBatchProgress({ current: 0, total: classes.length });
        let computedClasses = 0;
        let computedStudents = 0;
        const activeAcademicYear =
            selectedAcademicYear && selectedAcademicYear !== "all"
                ? selectedAcademicYear
                : schoolInfo?.current_academic_year || String(new Date().getFullYear());

        try {
            for (let idx = 0; idx < classes.length; idx++) {
                const cls = classes[idx];
                setBatchProgress({ current: idx + 1, total: classes.length });

                const [{ data: clsSubjects, error: clsSubErr }, { data: clsStudents, error: clsStdErr }] = await Promise.all([
                    supabase.from("subjects").select(SUBJECT_COLUMNS).eq("class_id", cls.id).order("name"),
                    fetchAllPages<Student>((from, to) =>
                        supabase
                            .from("students")
                            .select(STUDENT_COLUMNS)
                            .eq("class_id", cls.id)
                            .order("id", { ascending: true })
                            .range(from, to) as unknown as PromiseLike<{
                                data: Student[] | null;
                                error: PostgrestError | null;
                            }>
                    ),
                ]);
                if (clsSubErr) throw clsSubErr;
                if (clsStdErr) throw clsStdErr;

                const subjectsList = (clsSubjects || []) as Subject[];
                const studentsList = (clsStudents || []) as Student[];
                if (studentsList.length === 0 || (!isFinal && subjectsList.length === 0)) continue;

                const yearFilter = selectedAcademicYear === "all" ? null : selectedAcademicYear;

                if (isFinal) {
                    const ranked = sortAndRankStudentResults(
                        await generateFinalResult(studentsList, subjectsList, yearFilter, activeAcademicYear, undefined, cls.id),
                        true
                    );
                    if (ranked.length > 0) {
                        const { data: batchFrRows, error: batchFrErr } = await supabase
                            .from("final_results")
                            .upsert(
                                ranked.map((r) => ({
                                    student_id: r.student.id,
                                    class_id: cls.id,
                                    academic_year: activeAcademicYear,
                                    total_marks: r.totalMarks,
                                    total_full_marks: r.totalFullMarks,
                                    percentage: r.percentage,
                                    gpa: r.displayGpa,
                                    grade: r.grade,
                                    position: r.position ?? null,
                                })),
                                { onConflict: "student_id,class_id,academic_year" }
                            )
                            .select("id, student_id");
                        if (batchFrErr) throw batchFrErr;

                        if (batchFrRows && batchFrRows.length > 0) {
                            const batchFrMap = new Map(batchFrRows.map((fr) => [fr.student_id, fr.id]));
                            const batchDetails = ranked.flatMap((r) => {
                                const frId = batchFrMap.get(r.student.id);
                                if (!frId || !r.semesterBreakdown) return [];
                                return r.semesterBreakdown.map((b) => ({
                                    final_result_id: frId,
                                    term: b.term,
                                    weight_percent: b.weight,
                                    marks_obtained: b.totalMarks,
                                    full_marks: b.totalFullMarks,
                                    percentage: b.percentage,
                                    gpa: b.gpa,
                                    grade: b.grade,
                                }));
                            });
                            if (batchDetails.length > 0) {
                                const { error: batchDetailsErr } = await supabase
                                    .from("final_result_details")
                                    .upsert(batchDetails, { onConflict: "final_result_id,term" });
                                if (batchDetailsErr) throw batchDetailsErr;
                            }
                        }

                        computedClasses++;
                        computedStudents += ranked.length;
                    }
                } else {
                    const computed = await generateSemesterResult(selectedExam, studentsList, subjectsList, yearFilter, undefined, cls.id);
                    if (computed.length > 0) {
                        const { error: batchResErr } = await supabase.from("results").upsert(
                            computed.map((r) => ({
                                student_id: r.student.id,
                                exam_id: selectedExam,
                                academic_year: activeAcademicYear,
                                total_marks: r.totalMarks,
                                total_full_marks: r.totalFullMarks,
                                percentage: r.percentage,
                                gpa: r.displayGpa,
                                grade: r.grade,
                            })),
                            { onConflict: "student_id,exam_id,academic_year" }
                        );
                        if (batchResErr) throw batchResErr;
                        computedClasses++;
                        computedStudents += computed.length;
                    }
                }
            }

            toast.success(`Batch computed ${computedStudents} student result(s) across ${computedClasses} class(es).`);
        } catch (err: unknown) {
            toast.error(err instanceof Error ? err.message : "Batch computation failed");
        } finally {
            setBatchProgress(null);
            setProcessing(false);
        }
    };

    const filteredResults = results.filter((r) => {
        if (!searchQuery.trim()) return true;
        const q = searchQuery.trim().toLowerCase();
        return r.student.name.toLowerCase().includes(q) || r.student.roll.toLowerCase().includes(q);
    });

    const buildMarksheetData = (r: StudentRankedResult): MarksheetPrintData => {
        const cn = classes.find((c) => c.id === selectedClass)?.name || "";
        const sn = sections.find((s) => s.id === r.student.section_id)?.name || "";
        const rawExamName = selectedExamObj?.name || "";
        const formattedExamName = isFinal
            ? "Final Result"
            : rawExamName || "Examination";

        const grading100Map = new Map<string, GradingRule>();
        const sourceRules = gradingRules.length > 0 ? gradingRules : (ALL_DEFAULT_GRADING as unknown as GradingRule[]);
        sourceRules
            .filter((g) => g.marks_category === 100)
            .forEach((g) => {
                if (!grading100Map.has(g.grade)) {
                    grading100Map.set(g.grade, g);
                }
            });
        const gradingScale: MarksheetGradingScaleItem[] = Array.from(grading100Map.values())
            .sort((a, b) => b.min_marks - a.min_marks)
            .map((g) => ({
                grade: g.grade,
                minPercentage: g.min_marks,
                maxPercentage: g.max_marks,
                gradePoint: g.grade_point,
            }));

        const subjectRows: MarksheetSubjectRow[] = [];
        if (!isFinal && r.subjects.length > 0) {
            const allSubs = r.subjects;
            const usePairs = r.evaluationMode === "board_standard" && r.pairedSubjects && r.pairedSubjects.length > 0;
            const handledIds = new Set<string>();

            allSubs.forEach((s) => {
                if (handledIds.has(s.subject.id)) return;

                const pair = usePairs
                    ? r.pairedSubjects?.find(
                        (p) => p.paper1Subject.id === s.subject.id || p.paper2Subject.id === s.subject.id
                    )
                    : undefined;

                if (pair) {
                    const p1 = allSubs.find((sub) => sub.subject.id === pair.paper1Subject.id);
                    const p2 = allSubs.find((sub) => sub.subject.id === pair.paper2Subject.id);
                    const papers = [p1, p2].filter((p): p is StudentSubjectCalculation => Boolean(p));

                    const computeScaledPass = (subj: Subject, full: number) => {
                        const baseFull = Number(subj.full_marks ?? 0);
                        if (baseFull <= 0) return 0;
                        const rawPass = Number(subj.pass_marks ?? 0);
                        const basePass = rawPass > 0 ? rawPass : Math.round(baseFull * 0.33);
                        return Math.abs(full - baseFull) < 0.01
                            ? basePass
                            : Math.round(full * (basePass / baseFull) * 100) / 100;
                    };
                    papers.forEach((paper, pIdx) => {
                        handledIds.add(paper.subject.id);
                        subjectRows.push({
                            subjectName: paper.subject.name,
                            fullMarks: paper.weightedFull,
                            passMarks:
                                typeof paper.effectivePassMarks === "number"
                                    ? paper.effectivePassMarks
                                    : computeScaledPass(paper.subject, paper.weightedFull),
                            obtainedMarks: paper.weightedObtained,
                            mctObtained: pairedMctExam ? (paper.mctObtained ?? null) : null,
                            semesterObtained: pairedMctExam ? (paper.semesterObtained ?? null) : null,
                            grade: paper.grade,
                            gradePoint: paper.gradePoint,
                            isPassed: paper.grade !== "F",
                            isOptional: Boolean(paper.subject.is_optional),
                            isPaired: true,
                            pairedGroupName: pair.name,
                            pairedRowSpan: pIdx === 0 ? papers.length : 0,
                            pairedCombinedObtained: pair.totalObtained,
                            pairedCombinedFullMarks: pair.totalFullMarks,
                            pairedCombinedGrade: pair.grade,
                            pairedCombinedGradePoint: pair.gradePoint,
                            pairedCombinedPassed: pair.grade !== "F",
                        });
                    });
                } else {
                    handledIds.add(s.subject.id);
                    const baseFull = Number(s.subject.full_marks ?? 0);
                    const rawPass = Number(s.subject.pass_marks ?? 0);
                    const basePass = baseFull > 0 ? (rawPass > 0 ? rawPass : Math.round(baseFull * 0.33)) : 0;
                    const scaledPass =
                        typeof s.effectivePassMarks === "number"
                            ? s.effectivePassMarks
                            : baseFull <= 0
                                ? 0
                                : Math.abs(s.weightedFull - baseFull) < 0.01
                                    ? basePass
                                    : Math.round(s.weightedFull * (basePass / baseFull) * 100) / 100;
                    subjectRows.push({
                        subjectName: s.subject.name,
                        fullMarks: s.weightedFull,
                        passMarks: scaledPass,
                        obtainedMarks: s.weightedObtained,
                        mctObtained: pairedMctExam ? (s.mctObtained ?? null) : null,
                        semesterObtained: pairedMctExam ? (s.semesterObtained ?? null) : null,
                        grade: s.grade,
                        gradePoint: s.gradePoint,
                        isPassed: s.grade !== "F",
                        isOptional: Boolean(s.subject.is_optional),
                        isPaired: false,
                    });
                }
            });
        }

        const semLabels: Record<number, string> = { 1: "1st Semester", 2: "2nd Semester", 3: "3rd Semester" };
        const semesterBreakdown = isFinal && r.semesterBreakdown
            ? r.semesterBreakdown.map((b) => ({
                examName: semLabels[b.term] || `Term ${b.term}`,
                weightPercentage: b.weight,
                obtainedMarks: b.totalMarks,
                fullMarks: b.totalFullMarks,
                gpa: b.gpa,
                grade: b.grade,
                weightedScore: roundToTwoDecimals(b.totalMarks * (b.weight / 100)),
            }))
            : undefined;

        const studentExtra = r.student as unknown as {
            student_id?: string | null;
            father_name?: string | null;
            mother_name?: string | null;
            date_of_birth?: string | null;
            group_name?: string | null;
            photo_url?: string | null;
        };

        const displaySessionYear =
            resolvedAcademicYear ||
            (selectedAcademicYear === "all"
                ? schoolInfo?.current_academic_year || String(new Date().getFullYear())
                : selectedAcademicYear);

        const verificationCode = generateDocumentCode("MR", { year: displaySessionYear });

        return {
            studentName: r.student.name,
            studentId: studentExtra.student_id || null,
            rollNumber: r.student.roll,
            className: cn,
            sectionName: sn || null,
            groupName: studentExtra.group_name || null,
            sessionYear: displaySessionYear,
            fatherName: studentExtra.father_name || null,
            motherName: studentExtra.mother_name || null,
            dateOfBirth: studentExtra.date_of_birth || null,
            photoUrl: studentExtra.photo_url || null,
            examName: formattedExamName,
            isFinal,
            hasMct: Boolean(pairedMctExam),
            mctLabel: "MCT",
            semesterLabel: "Semester",
            totalObtained: r.totalMarks,
            totalFullMarks: r.totalFullMarks,
            percentage: r.percentage,
            gpa: r.displayGpa,
            overallGrade: r.grade,
            isPassed: r.grade !== "F",
            meritPosition: showPosition || isFinal ? (r.position ?? null) : null,
            totalStudentsInClass: results.length,
            totalWorkingDays: r.workingDays && r.workingDays > 0 ? r.workingDays : null,
            daysPresent: r.workingDays && r.workingDays > 0 ? (r.attendanceCount ?? 0) : null,
            daysAbsent: r.workingDays && r.workingDays > 0 ? (r.absentCount ?? 0) : null,
            subjects: subjectRows,
            semesterBreakdown,
            gradingScale,
            serialNo: verificationCode,
            verificationCode,
        };
    };

    const handlePrint = (r: StudentRankedResult) => {
        const html = generateMarksheetHtml(
            schoolInfo as unknown as PrintSchoolInfo,
            buildMarksheetData(r)
        );
        printHtmlDirectly(html);
    };

    const handlePrintAll = () => {
        const cn = classes.find((c) => c.id === selectedClass)?.name || "Class";
        const sn =
            selectedSection && selectedSection !== "all"
                ? sections.find((s) => s.id === selectedSection)?.name || ""
                : "All Sections";
        const rawExamName = selectedExamObj?.name || "Examination";
        const examLabel = isFinal ? "Final Result" : rawExamName;

        const sorted = [...filteredResults].sort(
            (a, b) => compareStudentRoll(a.student.roll, b.student.roll)
        );

        const includeSubjects = !isFinal && currentClassSubjects.length > 0 && sorted.some((r) => r.subjects.length > 0);
        const subjectCols = includeSubjects
            ? currentClassSubjects.map((sub) => {
                const matchedCalc = sorted.flatMap((r) => r.subjects).find((rs) => rs.subject.id === sub.id);

                return {
                    subjectId: sub.id,
                    subjectName: sub.name,
                    shortName: sub.name.length > 14 ? `${sub.name.slice(0, 12)}.` : sub.name,
                    fullMarks: matchedCalc?.weightedFull ?? sub.full_marks,
                };
            })
            : [];

        const rows = sorted.map((r) => ({
            rollNumber: r.student.roll,
            studentName: r.student.name,
            subjectScores: includeSubjects
                ? currentClassSubjects.map((sub) => {
                    const found = r.subjects.find((rs) => rs.subject.id === sub.id);
                    return found
                        ? {
                            obtainedMarks: found.weightedObtained,
                            grade: found.grade,
                            isPassed: found.grade !== "F",
                        }
                        : { obtainedMarks: null };
                })
                : [],
            totalObtained: r.totalMarks,
            totalFullMarks: r.totalFullMarks,
            percentage: r.percentage,
            gpa: r.displayGpa,
            overallGrade: r.grade,
            isPassed: r.grade !== "F",
            meritPosition: showPosition || isFinal ? (r.position ?? null) : null,
        }));

        const passedCount = sorted.filter((r) => r.grade !== "F").length;
        const highestTotal = sorted.length > 0 ? Math.max(...sorted.map((r) => r.totalMarks)) : null;

        const displaySessionYear =
            resolvedAcademicYear ||
            (selectedAcademicYear === "all"
                ? schoolInfo?.current_academic_year || String(new Date().getFullYear())
                : selectedAcademicYear);

        const html = generateTabulationSheetHtml(
            schoolInfo as unknown as PrintSchoolInfo,
            {
                examName: examLabel,
                className: cn,
                sectionName: sn,
                sessionYear: displaySessionYear,
                subjects: subjectCols,
                rows,
                summary: {
                    totalCandidates: sorted.length,
                    passedCount,
                    failedCount: sorted.length - passedCount,
                    passRate: sorted.length > 0 ? (passedCount / sorted.length) * 100 : 0,
                    highestTotal,
                },
            }
        );

        setPrintPreview({
            open: true,
            title: `Tabulation Sheet — ${cn} (${examLabel})`,
            html,
            landscape: true,
        });
    };

    const handlePrintAllCards = () => {
        const sorted = [...filteredResults].sort(
            (a, b) => compareStudentRoll(a.student.roll, b.student.roll)
        );
        if (sorted.length === 0) return;

        const cn = classes.find((c) => c.id === selectedClass)?.name || "Class";
        const en = isFinal ? "Final_Result" : (selectedExamObj?.name || "Exam").replace(/\s+/g, "_");
        const html = generateBulkMarksheetsHtml(
            schoolInfo as unknown as PrintSchoolInfo,
            sorted.map((r) => buildMarksheetData(r)),
            { title: `Report_Cards_${cn}_${en}` }
        );
        setPrintPreview({
            open: true,
            title: `Marksheet Cards (${sorted.length}) — ${cn}`,
            html,
            landscape: false,
        });
    };

    const handleDownloadCSV = () => {
        const cn = classes.find((c) => c.id === selectedClass)?.name || "Class";
        const en = isFinal ? "Final_Result" : selectedExamObj?.name?.replace(/\s+/g, "_") || "Exam";
        const hasSection = !selectedSection || selectedSection === "all";
        const header = csvRow(["Roll", "Name", ...(hasSection ? ["Section"] : []), "Total", "Full", "Percentage", "GPA", "Grade", ...(showPosition || isFinal ? ["Position"] : [])]);
        const rows = results.map((r) => csvRow([
            r.student.roll,
            r.student.name,
            ...(hasSection ? [sections.find((s) => s.id === r.student.section_id)?.name || "-"] : []),
            r.totalMarks,
            r.totalFullMarks,
            r.percentage.toFixed(2),
            r.displayGpa.toFixed(2),
            r.grade,
            ...(showPosition || isFinal ? [r.position || "-"] : []),
        ]));
        const csv = [header, ...rows].join("\n");
        const blob = new Blob([csv], { type: "text/csv" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `${cn}_${en}_Result.csv`;
        a.click();
        URL.revokeObjectURL(url);
    };

    return (
        <div className="space-y-6">
            <PageHeader
                icon={ChartBar}
                title="Results & Marksheets"
                actions={
                    <Button asChild variant="outline" size="sm" className="min-h-[44px] sm:min-h-0 gap-1.5 rounded-[var(--r-md)]">
                        <Link href="/results/publish">
                            <Megaphone size={14} className="text-primary" /> Publish Results
                        </Link>
                    </Button>
                }
            />

            {loadError && (
                <div
                    role="alert"
                    className="rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                    <div className="flex items-start sm:items-center gap-2.5 text-sm text-destructive">
                        <WarningCircle className="h-4 w-4 shrink-0 mt-0.5 sm:mt-0" />
                        <span>Failed to load results setup: {loadError}</span>
                    </div>
                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => void loadInitialData()}
                        className="shrink-0"
                    >
                        <RotateCcw size={14} className="mr-1.5" />
                        Retry
                    </Button>
                </div>
            )}

            {isCurrentExamBoardStandard && (
                <div className="flex items-center gap-2.5 p-3 rounded-lg bg-[var(--success-bg)] border border-[var(--success-border)] text-[var(--success-text)] text-xs animate-in fade-in-50 duration-150">
                    <GraduationCap className="h-4 w-4 shrink-0 text-[var(--success-text)]" />
                    <div>
                        <span className="font-semibold">Board Standard Active (Dakhil):</span>{" "}
                        <span>
                            Paired subjects are evaluated jointly (Full 200 / Pass 66). Divisor reflects combined courses.
                        </span>
                    </div>
                </div>
            )}

            <div className="bg-card rounded-xl border border-border shadow-[var(--shadow-card)] p-4 sm:p-5">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                    <div className="space-y-1.5">
                        <Label htmlFor="results-filter-class" className="text-[13px] text-muted-foreground">Class</Label>
                        <Select value={selectedClass} onValueChange={(v) => { setSelectedClass(v); setResolvedAcademicYear(""); setGenerated(false); setResults([]); }}>
                            <SelectTrigger id="results-filter-class" className="w-full sm:text-sm font-medium">
                                <SelectValue placeholder="Select Class" />
                            </SelectTrigger>
                            <SelectContent>
                                {classes.map((c) => (
                                    <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>

                    <div className="space-y-1.5">
                        <Label htmlFor="results-filter-section" className="text-[13px] text-muted-foreground">Section</Label>
                        <Select value={selectedSection} onValueChange={(v) => { setSelectedSection(v); setResolvedAcademicYear(""); setGenerated(false); setResults([]); }}>
                            <SelectTrigger id="results-filter-section" className="w-full sm:text-sm font-medium">
                                <SelectValue placeholder="All Sections" />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="all">All Sections</SelectItem>
                                {sections.map((s) => (
                                    <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>

                    <div className="space-y-1.5">
                        <Label htmlFor="results-filter-exam" className="text-[13px] text-muted-foreground">Exam</Label>
                        <Select value={selectedExam} onValueChange={(v) => { setSelectedExam(v); setResolvedAcademicYear(""); setGenerated(false); setEmptyReason(null); setResults([]); }}>
                            <SelectTrigger id="results-filter-exam" className="w-full sm:text-sm font-medium">
                                <SelectValue placeholder="Select Exam" />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value={FINAL_RESULT_ID}>Final Result</SelectItem>
                                {exams.map((e) => (
                                    <SelectItem key={e.id} value={e.id}>
                                        {e.name}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>

                    <div className="space-y-1.5">
                        <Label htmlFor="results-filter-session" className="text-[13px] text-muted-foreground">Session</Label>
                        <Select value={selectedAcademicYear} onValueChange={(v) => { setSelectedAcademicYear(v); setResolvedAcademicYear(""); setGenerated(false); setEmptyReason(null); setResults([]); }}>
                            <SelectTrigger id="results-filter-session" className="w-full sm:text-sm font-medium">
                                <SelectValue placeholder="Select Session" />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="all">All Sessions</SelectItem>
                                {academicYearOptions.map((y) => (
                                    <SelectItem key={y} value={y}>{y}</SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>
                </div>

                <div className="mt-4 pt-4 border-t border-border flex items-center justify-between flex-wrap gap-3">
                    <div className="flex items-center gap-2 flex-wrap">
                        <p className="text-xs text-muted-foreground">
                            {batchProgress
                                ? `Computing class ${batchProgress.current} of ${batchProgress.total}...`
                                : "Pick a class and exam to see results and GPA."}
                        </p>
                        {selectedExamObj && (
                            <Badge
                                variant="outline"
                                className={`text-[13px] font-medium ${selectedExamObj.is_published ? "border-[var(--success-border)] bg-[var(--success-bg)] text-[var(--success-text)]" : "text-muted-foreground"}`}
                            >
                                {selectedExamObj.is_published ? "Published" : "Draft"}
                            </Badge>
                        )}
                    </div>
                    <div className="flex flex-col sm:flex-row gap-2 w-full sm:w-auto">
                        <Button
                            variant="outline"
                            onClick={() => void handleBatchComputeAllClasses()}
                            disabled={!selectedExam || classes.length === 0 || processing}
                            className="gap-2 w-full sm:w-auto"
                        >
                            <Calculator size={15} strokeWidth={1.75} />
                            {batchProgress ? `Batch (${batchProgress.current}/${batchProgress.total})` : "Compute All Classes"}
                        </Button>
                        <Button onClick={() => void handleGenerate(false)} disabled={!selectedClass || !selectedExam || processing} className="gap-2 w-full sm:w-auto" >
                            <Calculator size={16} strokeWidth={1.75} />
                            {processing && !batchProgress ? "Computing Results..." : "Compute Results"}
                        </Button>
                    </div>
                </div>
            </div>

            {isFinal && (
                <Card className="bg-surface-sunken">
                    <CardContent className="py-3 px-4">
                        <p className="text-xs text-muted-foreground font-medium">
                            <strong className="text-foreground">Annual Combined Result Weighting:</strong> 1st Semester (25%) + 2nd Semester (25%) + 3rd Semester (50%)
                        </p>
                    </CardContent>
                </Card>
            )}

            {gradingRules.length === 0 && (
                <Card className="border border-destructive/20 bg-destructive/5">
                    <CardContent className="flex items-center gap-3 py-3 px-4">
                        <WarningCircle size={18} strokeWidth={1.75} className="text-destructive" />
                        <p className="text-xs text-destructive font-medium">
                            No grading rules set yet. Go to Exams &gt; Grading System to add defaults.
                        </p>
                    </CardContent>
                </Card>
            )}

            {!generated && (
                <div className="rounded-xl border border-border p-10 text-center bg-card shadow-[var(--shadow-card)]">
                    <div className="h-10 w-10 rounded-md bg-surface-sunken text-foreground flex items-center justify-center mb-3 mx-auto">
                        <ChartBar size={20} strokeWidth={1.8} />
                    </div>
                    <h2 className="font-semibold text-base text-foreground mb-1">Generate Results</h2>
                    <p className="text-xs sm:text-sm text-muted-foreground max-w-sm mx-auto">
                        Pick a class, section, exam, and session to see results and report cards.
                    </p>
                </div>
            )}

            {generated && results.length === 0 && !processing && (
                <Card className="border border-dashed border-border bg-card">
                    <CardContent className="py-10 text-center space-y-3">
                        <div className="h-10 w-10 rounded-md bg-surface-sunken text-muted-foreground flex items-center justify-center mx-auto">
                            <WarningCircle size={20} strokeWidth={1.8} />
                        </div>
                        <div className="space-y-1">
                            <h2 className="font-semibold text-base text-foreground">No Results Available</h2>
                            <p className="text-xs sm:text-sm text-muted-foreground max-w-md mx-auto">
                                {emptyReason || "No examination marks were found for the selected cohort and session."}
                            </p>
                        </div>
                        <div className="pt-1 flex flex-wrap items-center justify-center gap-2">
                            <Button asChild variant="outline" size="sm">
                                <Link href="/marks">Enter Marks</Link>
                            </Button>
                            <Button asChild variant="ghost" size="sm">
                                <Link href="/exams">Check Exam Config</Link>
                            </Button>
                        </div>
                    </CardContent>
                </Card>
            )}

            {generated && results.length > 0 && (
                <Card className="bg-card border border-border overflow-hidden">
                    <CardHeader className="py-3 px-3 sm:px-4 border-b border-border">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 w-full">
                            <Input
                                placeholder="Search student or roll..."
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                className="w-full sm:w-[240px] text-sm"
                            />
                            <div className="grid grid-cols-1 sm:flex sm:items-center gap-2 w-full sm:w-auto">
                                <Button
                                    variant="outline"
                                    size="sm"
                                    className="min-h-[44px] sm:min-h-0 rounded-[var(--r-md)] font-medium px-3 justify-center"
                                    onClick={handleDownloadCSV}
                                >
                                    <DownloadSimple size={14} className="mr-1.5 shrink-0" />
                                    <span>Export CSV</span>
                                </Button>
                                <Button
                                    variant="outline"
                                    size="sm"
                                    className="min-h-[44px] sm:min-h-0 rounded-[var(--r-md)] font-medium px-3 justify-center"
                                    onClick={handlePrintAll}
                                >
                                    <Printer size={14} className="mr-1.5 shrink-0" />
                                    <span>Tabulation Sheet</span>
                                </Button>
                                <Button
                                    variant="outline"
                                    size="sm"
                                    className="min-h-[44px] sm:min-h-0 rounded-[var(--r-md)] font-medium px-3 justify-center"
                                    onClick={handlePrintAllCards}
                                >
                                    <Printer size={14} className="mr-1.5 shrink-0" />
                                    <span>Marksheet Cards</span>
                                </Button>
                            </div>
                        </div>
                    </CardHeader>
                    <CardContent className="p-0">
                        {/* Mobile Stacked Result Cards (< 768px) */}
                        <div className="md:hidden divide-y divide-border">
                            {filteredResults.map((r) => {
                                const style = getGradeBadgeStyle(r.grade);
                                const sectionName = sections.find((s) => s.id === r.student.section_id)?.name;
                                return (
                                    <div key={r.student.id} className="p-4 space-y-3 bg-card">
                                        <div className="flex items-start justify-between gap-2">
                                            <div className="min-w-0">
                                                <div className="flex items-center gap-2">
                                                    <span className="inline-flex items-center rounded-[var(--r-sm)] bg-surface-sunken border border-border px-1.5 py-0.5 font-mono text-[13px] font-semibold text-foreground tabular-nums">
                                                        #{r.student.roll}
                                                    </span>
                                                    <p className="font-semibold text-sm text-foreground truncate">
                                                        {r.student.name}
                                                    </p>
                                                </div>
                                                {(!selectedSection || selectedSection === "all") && sectionName && (
                                                    <p className="text-xs text-muted-foreground mt-1">
                                                        Section {sectionName}
                                                    </p>
                                                )}
                                            </div>
                                            <div className="flex items-center gap-1.5 shrink-0">
                                                {(showPosition || isFinal) && r.position && (
                                                    <span className="inline-flex items-center px-2 py-0.5 rounded-[var(--r-sm)] text-[13px] font-semibold bg-surface-sunken text-text-secondary border border-border tabular-nums">
                                                        {getPositionSuffix(r.position)}
                                                    </span>
                                                )}
                                                <span className={`inline-flex items-center px-2 py-0.5 rounded-[var(--r-sm)] text-xs font-semibold border border-transparent ${style.bg} ${style.text} ${style.border}`}>
                                                    {r.grade}
                                                </span>
                                            </div>
                                        </div>

                                        <div className="grid grid-cols-3 gap-px rounded-[var(--r-md)] border border-border bg-border overflow-hidden text-center">
                                            <div className="bg-surface-sunken/60 px-2 py-2">
                                                <p className="text-[13px] font-semibold text-muted-foreground">Marks</p>
                                                <p className="text-xs font-semibold text-foreground tabular-nums mt-0.5">
                                                    {r.totalMarks}/{r.totalFullMarks}
                                                </p>
                                            </div>
                                            <div className="bg-surface-sunken/60 px-2 py-2">
                                                <p className="text-[13px] font-semibold text-muted-foreground">Percent</p>
                                                <p className="text-xs font-mono font-semibold text-foreground tabular-nums mt-0.5">
                                                    {r.percentage.toFixed(1)}%
                                                </p>
                                            </div>
                                            <div className="bg-surface-sunken/60 px-2 py-2">
                                                <p className="text-[13px] font-semibold text-muted-foreground">GPA</p>
                                                <p className="text-xs font-mono font-semibold text-foreground tabular-nums mt-0.5">
                                                    {r.displayGpa.toFixed(2)}
                                                </p>
                                            </div>
                                        </div>

                                        <Button
                                            variant="outline"
                                            size="sm"
                                            className="w-full min-h-[44px] rounded-[var(--r-md)] font-medium justify-center"
                                            onClick={() => setReportStudent(r)}
                                        >
                                            <Eye size={15} strokeWidth={1.6} className="mr-1.5" />
                                            View Report Card
                                        </Button>
                                    </div>
                                );
                            })}
                        </div>

                        {/* Desktop Results Table (>= 768px) */}
                        <div className="hidden md:block overflow-x-auto">
                            <Table containerClassName="border-0 rounded-none bg-transparent">
                                <TableHeader>
                                    <TableRow>
                                        <TableHead className="w-16 whitespace-nowrap">Roll</TableHead>
                                        <TableHead className="whitespace-nowrap">Student Name</TableHead>
                                        {(!selectedSection || selectedSection === "all") && (
                                            <TableHead className="whitespace-nowrap">Section</TableHead>
                                        )}
                                        <TableHead className="text-center whitespace-nowrap">Total Marks</TableHead>
                                        <TableHead className="text-center whitespace-nowrap">Percentage</TableHead>
                                        <TableHead className="text-center whitespace-nowrap">GPA</TableHead>
                                        <TableHead className="text-center whitespace-nowrap">Grade</TableHead>
                                        {(showPosition || isFinal) && (
                                            <TableHead className="text-center whitespace-nowrap">Position</TableHead>
                                        )}
                                        <TableHead className="text-center whitespace-nowrap">Action</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {filteredResults.map((r) => {
                                        const style = getGradeBadgeStyle(r.grade);
                                        return (
                                            <TableRow key={r.student.id} className="group hover:bg-[var(--surface-hover)] transition-colors border-b border-border">
                                                <TableCell className="font-mono font-medium tabular-nums group-hover:text-primary transition-colors">{r.student.roll}</TableCell>
                                                <TableCell className="font-medium whitespace-nowrap group-hover:text-primary transition-colors">{r.student.name}</TableCell>
                                                {(!selectedSection || selectedSection === "all") && (
                                                    <TableCell className="text-muted-foreground">
                                                        {sections.find((s) => s.id === r.student.section_id)?.name || "—"}
                                                    </TableCell>
                                                )}
                                                <TableCell className="text-center whitespace-nowrap font-medium tabular-nums">
                                                    {r.totalMarks} / {r.totalFullMarks}
                                                </TableCell>
                                                <TableCell className="text-center font-mono whitespace-nowrap tabular-nums">{r.percentage.toFixed(2)}%</TableCell>
                                                <TableCell className="text-center font-mono font-semibold tabular-nums">{r.displayGpa.toFixed(2)}</TableCell>
                                                <TableCell className="text-center">
                                                    <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-semibold border border-transparent ${style.bg} ${style.text} ${style.border}`}>
                                                        {r.grade}
                                                    </span>
                                                </TableCell>
                                                {(showPosition || isFinal) && (
                                                    <TableCell className="text-center font-semibold tabular-nums">
                                                        {r.position ? getPositionSuffix(r.position) : "—"}
                                                    </TableCell>
                                                )}
                                                <TableCell className="text-center">
                                                    <Button variant="ghost" size="sm" className="hover:bg-surface-hover font-medium" onClick={() => setReportStudent(r)}>
                                                        <Eye size={14} strokeWidth={1.5} className="mr-1.5" />
                                                        View
                                                    </Button>
                                                </TableCell>
                                            </TableRow>
                                        );
                                    })}
                                </TableBody>
                            </Table>
                        </div>
                    </CardContent>
                </Card>
            )}

            {/* Report Card Preview Dialog */}
            <Dialog open={!!reportStudent} onOpenChange={(o) => (!o ? setReportStudent(null) : null)}>
                <DialogContent
                    className="w-full max-h-[95vh] overflow-y-auto p-0 bg-card outline-none border border-border [&::-webkit-scrollbar]:hidden [&>button]:hidden"
                    style={{ msOverflowStyle: "none", scrollbarWidth: "none", maxWidth: "780px", width: "100%" }}
                >
                    <div className="flex justify-between items-center px-4 sm:px-6 py-3 sm:py-4 sticky top-0 bg-card z-10 border-b border-border">
                        <div>
                            <DialogTitle className="text-sm sm:text-base font-semibold text-foreground">Report Card Preview</DialogTitle>
                            <DialogDescription className="sr-only">
                                Preview of the student academic marksheet before printing.
                            </DialogDescription>
                        </div>
                        <div className="flex items-center gap-2">
                            <Button
                                variant="outline"
                                size="sm"
                                className="min-h-[44px] sm:min-h-0 rounded-[var(--r-md)]"
                                onClick={() => reportStudent && handlePrint(reportStudent)}
                            >
                                <Printer size={15} strokeWidth={1.5} className="mr-1.5" />
                                Print
                            </Button>
                            <DialogClose asChild>
                                <Button
                                    variant="ghost"
                                    size="icon"
                                    aria-label="Close report card preview"
                                    className="size-11 sm:size-9 rounded-[var(--r-md)] shrink-0 text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors cursor-pointer"
                                >
                                    <X size={16} strokeWidth={1.8} />
                                </Button>
                            </DialogClose>
                        </div>
                    </div>
                    {reportStudent && (
                        <div className="w-full overflow-x-auto p-3 sm:p-5 bg-surface-sunken">
                            <div
                                className="pd-page pd-ms-preview-host min-w-[680px] w-full bg-white text-[#111827] border border-border rounded-xl shadow-[var(--shadow-card)] mx-auto p-3 sm:p-5 [--p-paper:#ffffff] [--p-ink:#111827] [--p-ink-2:#334155] [--p-ink-3:#475569] [--p-fill:#F8FAFC] [--p-fill-2:#F1F5F9] [--p-hair:#475569] [--p-border:#475569] [--p-table-border:#334155] [--p-rule:#1E293B] [--p-accent:#3B49DF] [--p-danger:#B91C1C]"
                                style={{ maxWidth: "740px" }}
                                dangerouslySetInnerHTML={{
                                    __html: renderSingleMarksheetBodyHtml(
                                        schoolInfo as unknown as PrintSchoolInfo,
                                        buildMarksheetData(reportStudent)
                                    ),
                                }}
                            />
                        </div>
                    )}
                </DialogContent>
            </Dialog>

            <PrintPreviewModal
                open={printPreview.open}
                onOpenChange={(open) => setPrintPreview((prev) => ({ ...prev, open }))}
                title={printPreview.title}
                html={printPreview.html}
                landscape={printPreview.landscape}
            />
        </div>
    );
}
