"use client";

import { useEffect, useState, useCallback, useRef, useMemo } from "react";
import type { PostgrestError } from "@supabase/supabase-js";
import { useQueryClient } from "@tanstack/react-query";
import { createClient } from "@/lib/supabase/client";
import { fetchAllPages } from "@/lib/supabase/fetch-all";
import { compareStudentRoll, filterDisplayClasses } from "@/lib/class-normalization";
import {
    resolveEffectiveExamComponents,
    resolveEffectiveExamSubjectMarks,
    roundToTwoDecimals,
} from "@/lib/academic-calculator";
import { getDhakaYearMonth } from "@/lib/date-utils";
import {
    CLASS_COLUMNS,
    EXAM_COLUMNS,
    EXAM_SUBJECT_CONFIG_COLUMNS,
    EXAM_SUBJECT_CONFIG_LEGACY_COLUMNS,
    MARK_COLUMNS,
    SECTION_COLUMNS,
    SHEET_CONFIG_COLUMNS,
    STUDENT_COLUMNS,
    SUBJECT_COLUMNS,
} from "@/lib/supabase/select-columns";
import type { Class, Section, Subject, Exam, Student, ExamSubjectConfig, Mark } from "@/lib/database.types";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { TableSkeleton } from "@/components/feedback/table-skeleton";
import { PenLine, AlertCircle, Upload, Info, RotateCcw } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { SaveChangesBar } from "@/components/ui/save-changes-bar";
import { toast } from "sonner";

import MarksSelectors from "./_components/marks-selectors";
import MarksToolbar from "./_components/marks-toolbar";
import MarksTable from "./_components/marks-table";
import type { MarkEntryData } from "./_components/marks-table";
import ImportDialog from "./_components/import-dialog";
import AutoSyncBanner from "./_components/auto-sync-banner";

interface StudentCountRow {
    class_id: string;
    section_id: string | null;
}

interface LoadErrorState {
    source: "initial" | "class" | "marks";
    message: string;
}

function getAvailableSubjects(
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

function isMarkEntryEntered(
    entry: MarkEntryData | undefined,
    useDetailedMode: boolean,
    hasTheory: boolean,
    hasMcq: boolean,
    hasPractical: boolean
): boolean {
    if (!entry) return false;
    if (useDetailedMode && (hasTheory || hasMcq || hasPractical)) {
        return (
            (hasTheory && entry.theory.trim() !== "") ||
            (hasMcq && entry.mcq.trim() !== "") ||
            (hasPractical && entry.practical.trim() !== "")
        );
    }
    return entry.marks.trim() !== "";
}

function countEnteredMarks(
    entries: Record<string, MarkEntryData>,
    useDetailedMode: boolean,
    hasTheory: boolean,
    hasMcq: boolean,
    hasPractical: boolean
): number {
    let count = 0;
    for (const entry of Object.values(entries)) {
        if (isMarkEntryEntered(entry, useDetailedMode, hasTheory, hasMcq, hasPractical)) {
            count++;
        }
    }
    return count;
}

/**
 * Marks Entry Page — Orchestrator Component
 *
 * Responsibilities:
 * - Data fetching (classes, sections, subjects, exams, students, marks) via fetchAllPages
 * - Class normalization & populated default section/subject resolution
 * - State coordination between child components
 * - Batch save via server API (/api/marks/batch) + React Query cache invalidation
 * - Google Sheets sync management
 */
export default function MarksPage() {
    const queryClient = useQueryClient();
    const supabase = useMemo(() => createClient(), []);
    const fallbackYear = useMemo(() => String(getDhakaYearMonth().year), []);

    // ── Dropdown data & counts ──
    const [classes, setClasses] = useState<Class[]>([]);
    const [sections, setSections] = useState<Section[]>([]);
    const [subjects, setSubjects] = useState<Subject[]>([]);
    const [exams, setExams] = useState<Exam[]>([]);
    const [examSubjectConfigs, setExamSubjectConfigs] = useState<ExamSubjectConfig[]>([]);
    const [classCounts, setClassCounts] = useState<Record<string, number>>({});
    const [sectionCounts, setSectionCounts] = useState<Record<string, number>>({});
    const [schoolCurrentYear, setSchoolCurrentYear] = useState<string>(fallbackYear);

    // ── Selection state ──
    const [selectedClass, setSelectedClass] = useState("");
    const [selectedSection, setSelectedSection] = useState("");
    const [selectedSubject, setSelectedSubject] = useState("");
    const [selectedExam, setSelectedExam] = useState("");
    const [academicYear, setAcademicYear] = useState(fallbackYear);

    // Refs to keep latest exam/configs/counts/selection accessible across async callbacks
    const selectedExamRef = useRef(selectedExam);
    const selectionKeyRef = useRef(
        `${selectedClass}|${selectedSection}|${selectedSubject}|${selectedExam}|${academicYear}`
    );
    selectionKeyRef.current = `${selectedClass}|${selectedSection}|${selectedSubject}|${selectedExam}|${academicYear}`;
    const examConfigsRef = useRef(examSubjectConfigs);
    const sectionCountsRef = useRef(sectionCounts);
    const deepLinkInitRef = useRef(false);
    const deepLinkRef = useRef<{
        examId: string | null;
        classId: string | null;
        sectionId: string | null;
        subjectId: string | null;
    }>({ examId: null, classId: null, sectionId: null, subjectId: null });
    useEffect(() => {
        selectedExamRef.current = selectedExam;
    }, [selectedExam]);
    useEffect(() => {
        examConfigsRef.current = examSubjectConfigs;
    }, [examSubjectConfigs]);
    useEffect(() => {
        sectionCountsRef.current = sectionCounts;
    }, [sectionCounts]);

    // ── Mark data ──
    const [students, setStudents] = useState<Student[]>([]);
    const [markEntries, setMarkEntries] = useState<Record<string, MarkEntryData>>({});
    const markEntriesRef = useRef<Record<string, MarkEntryData>>({});
    const [enteredCount, setEnteredCount] = useState(0);
    const [loaded, setLoaded] = useState(false);
    const [saving, setSaving] = useState(false);
    const [autoSaving, setAutoSaving] = useState(false);
    const [hasUnsaved, setHasUnsaved] = useState(false);
    const [hasSavedOnce, setHasSavedOnce] = useState(false);
    const [isFetchingMarks, setIsFetchingMarks] = useState(false);
    const [loadError, setLoadError] = useState<LoadErrorState | null>(null);
    const [otherSessionYears, setOtherSessionYears] = useState<string[]>([]);
    const [loadedMarksCount, setLoadedMarksCount] = useState(0);
    const [resolvedSessionYear, setResolvedSessionYear] = useState<string>(fallbackYear);
    const cachedStudentsRef = useRef<Record<string, Student[]>>({});
    const classLoadSeqRef = useRef(0);
    const marksLoadSeqRef = useRef(0);

    // ── Auto-save debounce ──
    const autoSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const savingRef = useRef(false);
    const pendingSaveRef = useRef(false);

    // ── Settings ──
    const [detailedMarks, setDetailedMarks] = useState(false);

    // ── Import / Sync ──
    const [importDialogOpen, setImportDialogOpen] = useState(false);
    const [sheetsForm, setSheetsForm] = useState({ sheetId: "", range: "" });
    const [sheetsLoading, setSheetsLoading] = useState(false);
    const [autoSyncEnabled, setAutoSyncEnabled] = useState(false);
    const [syncIntervalSec, setSyncIntervalSec] = useState(7);
    const [lastSyncTime, setLastSyncTime] = useState<Date | null>(null);
    const [syncStatus, setSyncStatus] = useState<"idle" | "syncing" | "error">("idle");
    const autoSyncRef = useRef<ReturnType<typeof setInterval> | null>(null);

    // ── Derived values ──
    const currentSubject = subjects.find((s) => s.id === selectedSubject);
    const currentExam = exams.find((e) => e.id === selectedExam);
    const isMCT = currentExam?.exam_type === "mct";

    const currentConfig = examSubjectConfigs.find(
        (c) => c.exam_id === selectedExam && c.subject_id === selectedSubject
    );
    const pairedMctExam =
        currentExam?.exam_type === "semester" && currentExam.term != null
            ? exams.find((e) => e.exam_type === "mct" && e.term === currentExam.term) ?? null
            : null;
    const pairedMctConfig = pairedMctExam
        ? examSubjectConfigs.find(
              (c) => c.exam_id === pairedMctExam.id && c.subject_id === selectedSubject
          ) ?? null
        : null;
    const rawSubjectFullMarks = Number(currentSubject?.full_marks ?? 0);
    const rawSubjectPassMarks = Number(currentSubject?.pass_marks ?? 0);
    const rawConfigFullMarks = Number(currentConfig?.full_marks ?? 0);
    const hasConfiguredFullMarks = rawSubjectFullMarks > 0 || rawConfigFullMarks > 0;
    const resolvedMarksConfig = resolveEffectiveExamSubjectMarks({
        subject: {
            full_marks: rawSubjectFullMarks,
            pass_marks: rawSubjectPassMarks,
        },
        exam: currentExam ?? null,
        examConfig: currentConfig ?? null,
        isCombinedWithMct: false,
        applyWeight: false,
    });
    const resolvedCombinedPassConfig = pairedMctConfig
        ? resolveEffectiveExamSubjectMarks({
              subject: {
                  full_marks: rawSubjectFullMarks,
                  pass_marks: rawSubjectPassMarks,
              },
              exam: currentExam ?? null,
              examConfig: currentConfig ?? null,
              pairedMctConfig,
              isCombinedWithMct: true,
              applyWeight: true,
          })
        : resolvedMarksConfig;
    const effectiveFullMarks = hasConfiguredFullMarks
        ? (currentSubject ? resolvedMarksConfig.fullMarks : roundToTwoDecimals(rawConfigFullMarks))
        : 0;
    const effectivePassMarks = hasConfiguredFullMarks
        ? (currentSubject
            ? resolvedCombinedPassConfig.passMarks
            : roundToTwoDecimals(effectiveFullMarks * 0.33))
        : 0;
    const isMctUsingDefault = Boolean(isMCT && currentSubject && !currentConfig);
    const resolvedComponents = resolveEffectiveExamComponents({
        subject: currentSubject ?? null,
        examConfig: currentConfig ?? null,
        effectiveFullMarks,
    });
    const effectiveTheoryMarks = resolvedComponents.theoryMarks;
    const effectiveMcqMarks = resolvedComponents.mcqMarks;
    const effectivePracticalMarks = resolvedComponents.practicalMarks;
    const effectiveHasTheory = resolvedComponents.hasTheory;
    const effectiveHasMcq = resolvedComponents.hasMcq;
    const effectiveHasPractical = resolvedComponents.hasPractical;

    const useDetailed = detailedMarks && !isMCT;
    const showTheory = useDetailed && effectiveHasTheory;
    const showMcq = useDetailed && effectiveHasMcq;
    const showPractical = useDetailed && effectiveHasPractical;
    const maxTheory = isMCT ? effectiveFullMarks : effectiveTheoryMarks;
    const maxMcq = effectiveMcqMarks;
    const maxPractical = effectivePracticalMarks;

    const academicYearOptions = useMemo(() => {
        const y = getDhakaYearMonth().year;
        const yearSet = new Set<string>();
        for (let i = y + 1; i >= y - 2; i--) yearSet.add(i.toString());
        if (schoolCurrentYear) yearSet.add(schoolCurrentYear);
        if (academicYear && academicYear !== "all") yearSet.add(academicYear);
        const sortedYears = Array.from(yearSet).sort((a, b) => b.localeCompare(a));
        return ["all", ...sortedYears];
    }, [schoolCurrentYear, academicYear]);

    const filteredSubjects = useMemo(
        () => getAvailableSubjects(subjects, selectedExam, examSubjectConfigs),
        [subjects, selectedExam, examSubjectConfigs]
    );

    const currentSubjectIndex = useMemo(
        () => filteredSubjects.findIndex((s) => s.id === selectedSubject),
        [filteredSubjects, selectedSubject]
    );
    const nextSubject =
        currentSubjectIndex >= 0 && currentSubjectIndex + 1 < filteredSubjects.length
            ? filteredSubjects[currentSubjectIndex + 1]
            : null;

    // ── Initial master data + lightweight student counts ──
    const loadInitialData = useCallback(async () => {
        setLoadError(null);
        try {
            const [classesRes, examsRes, configsRes, schoolRes, countsRes] = await Promise.all([
                supabase.from("classes").select(CLASS_COLUMNS).order("numeric_value"),
                supabase.from("exams").select(EXAM_COLUMNS).order("term").order("exam_type"),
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
                supabase.from("school_info").select("detailed_marks,current_academic_year").limit(1).maybeSingle(),
                fetchAllPages<StudentCountRow>((from, to) =>
                    supabase
                        .from("students")
                        .select("class_id, section_id")
                        .order("id", { ascending: true })
                        .range(from, to) as unknown as PromiseLike<{
                            data: StudentCountRow[] | null;
                            error: PostgrestError | null;
                        }>
                ),
            ]);

            if (classesRes.error) throw new Error(`Classes: ${classesRes.error.message}`);
            if (examsRes.error) throw new Error(`Exams: ${examsRes.error.message}`);
            if (configsRes.error) throw new Error(`Exam configs: ${configsRes.error.message}`);
            if (schoolRes.error) throw new Error(`School settings: ${schoolRes.error.message}`);
            if (countsRes.error) throw new Error(`Student counts: ${countsRes.error.message}`);

            const classCountMap = new Map<string, number>();
            const sectionCountMap = new Map<string, number>();
            for (const row of countsRes.data ?? []) {
                if (row.class_id) {
                    classCountMap.set(row.class_id, (classCountMap.get(row.class_id) ?? 0) + 1);
                }
                if (row.section_id) {
                    sectionCountMap.set(row.section_id, (sectionCountMap.get(row.section_id) ?? 0) + 1);
                }
            }

            const classCountsObj: Record<string, number> = {};
            classCountMap.forEach((v, k) => {
                classCountsObj[k] = v;
            });
            const sectionCountsObj: Record<string, number> = {};
            sectionCountMap.forEach((v, k) => {
                sectionCountsObj[k] = v;
            });

            const rawClasses = (classesRes.data ?? []) as Class[];
            const displayClasses = filterDisplayClasses(rawClasses, classCountMap);
            const examList = (examsRes.data ?? []) as Exam[];
            const configList = (configsRes.data ?? []) as ExamSubjectConfig[];
            const schoolInfo = schoolRes.data as {
                detailed_marks?: boolean;
                current_academic_year?: string;
            } | null;

            setClassCounts(classCountsObj);
            setSectionCounts(sectionCountsObj);
            sectionCountsRef.current = sectionCountsObj;
            setClasses(displayClasses);
            setExams(examList);
            setExamSubjectConfigs(configList);
            examConfigsRef.current = configList;

            if (schoolInfo?.detailed_marks) setDetailedMarks(true);
            if (schoolInfo?.current_academic_year) {
                setSchoolCurrentYear(schoolInfo.current_academic_year);
                setAcademicYear((prev) =>
                    prev === fallbackYear ? schoolInfo.current_academic_year! : prev
                );
                setResolvedSessionYear(schoolInfo.current_academic_year);
            }

            if (!deepLinkInitRef.current && typeof window !== "undefined") {
                deepLinkInitRef.current = true;
                const sp = new URLSearchParams(window.location.search);
                deepLinkRef.current = {
                    examId: sp.get("examId"),
                    classId: sp.get("classId"),
                    sectionId: sp.get("sectionId"),
                    subjectId: sp.get("subjectId"),
                };
            }

            const deepExamId = deepLinkRef.current.examId;
            if (deepExamId && examList.some((e) => e.id === deepExamId)) {
                deepLinkRef.current.examId = null;
                selectedExamRef.current = deepExamId;
                setSelectedExam(deepExamId);
            } else {
                setSelectedExam((prev) => {
                    if (prev && examList.some((e) => e.id === prev)) return prev;
                    const nextExamId = examList[0]?.id ?? "";
                    selectedExamRef.current = nextExamId;
                    return nextExamId;
                });
            }

            const deepClassId = deepLinkRef.current.classId;
            if (deepClassId && displayClasses.some((c) => c.id === deepClassId)) {
                deepLinkRef.current.classId = null;
                setSelectedClass(deepClassId);
            } else {
                setSelectedClass((prev) => {
                    if (prev && displayClasses.some((c) => c.id === prev)) return prev;
                    const firstPopulated =
                        displayClasses.find((c) => (classCountMap.get(c.id) ?? 0) > 0) ??
                        displayClasses[0];
                    return firstPopulated?.id ?? "";
                });
            }
        } catch (err: unknown) {
            const msg = err instanceof Error ? err.message : "Failed to load marks setup data";
            console.error("[MarksPage] Initial load error:", err);
            setLoadError({ source: "initial", message: msg });
            toast.error(msg);
        }
    }, [supabase, fallbackYear]);

    useEffect(() => {
        void loadInitialData();
    }, [loadInitialData]);

    // ── Fetch sections + subjects when class changes, auto-picking populated section & first subject ──
    const loadClassDetails = useCallback(
        async (classId: string) => {
            if (!classId) {
                setSections([]);
                setSubjects([]);
                setSelectedSection("");
                setSelectedSubject("");
                return;
            }
            const reqSeq = ++classLoadSeqRef.current;
            setLoadError((prev) => (prev?.source === "class" ? null : prev));

            try {
                const [secRes, subRes] = await Promise.all([
                    supabase
                        .from("sections")
                        .select(SECTION_COLUMNS)
                        .eq("class_id", classId)
                        .order("name"),
                    supabase
                        .from("subjects")
                        .select(SUBJECT_COLUMNS)
                        .eq("class_id", classId)
                        .order("name"),
                ]);

                if (classLoadSeqRef.current !== reqSeq) return;
                if (secRes.error) throw new Error(`Sections: ${secRes.error.message}`);
                if (subRes.error) throw new Error(`Subjects: ${subRes.error.message}`);

                const sData = (secRes.data ?? []) as Section[];
                const subData = (subRes.data ?? []) as Subject[];
                setSections(sData);
                setSubjects(subData);

                const counts = sectionCountsRef.current;
                const deepSectionId = deepLinkRef.current.sectionId;
                if (deepSectionId && sData.some((s) => s.id === deepSectionId)) {
                    deepLinkRef.current.sectionId = null;
                    setSelectedSection(deepSectionId);
                } else {
                    const firstPopulatedSection =
                        sData.find((s) => (counts[s.id] ?? 0) > 0) ?? sData[0];
                    setSelectedSection(firstPopulatedSection?.id ?? "");
                }

                const availableSubs = getAvailableSubjects(
                    subData,
                    selectedExamRef.current,
                    examConfigsRef.current
                );
                const deepSubjectId = deepLinkRef.current.subjectId;
                if (deepSubjectId && availableSubs.some((s) => s.id === deepSubjectId)) {
                    deepLinkRef.current.subjectId = null;
                    setSelectedSubject(deepSubjectId);
                } else {
                    setSelectedSubject(availableSubs[0]?.id ?? "");
                }
            } catch (err: unknown) {
                if (classLoadSeqRef.current !== reqSeq) return;
                const msg =
                    err instanceof Error ? err.message : "Failed to load sections and subjects";
                console.error("[MarksPage] Class dependency load error:", err);
                setSections([]);
                setSubjects([]);
                setSelectedSection("");
                setSelectedSubject("");
                setLoadError({ source: "class", message: msg });
                toast.error(msg);
            }
        },
        [supabase]
    );

    useEffect(() => {
        void loadClassDetails(selectedClass);
    }, [selectedClass, loadClassDetails]);

    // ── Load students + existing marks using fetchAllPages ──
    const loadMarks = useCallback(async () => {
        // Cancel any pending debounced auto-save from the previous subject/exam/section
        // so it cannot fire after selection changes and overwrite the newly selected subject.
        if (autoSaveTimerRef.current) {
            clearTimeout(autoSaveTimerRef.current);
            autoSaveTimerRef.current = null;
        }
        pendingSaveRef.current = false;

        if (!selectedClass || !selectedSection || !selectedSubject || !selectedExam) {
            setStudents([]);
            setMarkEntries({});
            markEntriesRef.current = {};
            setEnteredCount(0);
            setLoaded(false);
            setOtherSessionYears([]);
            setLoadedMarksCount(0);
            return;
        }

        const reqSeq = ++marksLoadSeqRef.current;
        setIsFetchingMarks(true);
        setLoadError((prev) => (prev?.source === "marks" ? null : prev));
        setOtherSessionYears([]);

        try {
            const subjectData = subjects.find((s) => s.id === selectedSubject);
            const groupKey =
                subjectData?.group_name && subjectData.group_name !== "Common"
                    ? subjectData.group_name
                    : "all";
            const cacheKey = `${selectedClass}-${selectedSection}-${groupKey}`;

            let sortedStudents: Student[] = [];

            if (cachedStudentsRef.current[cacheKey]) {
                sortedStudents = cachedStudentsRef.current[cacheKey];
            } else {
                const studentsRes = await fetchAllPages<Student>((from, to) => {
                    let query = supabase
                        .from("students")
                        .select(STUDENT_COLUMNS)
                        .eq("class_id", selectedClass)
                        .eq("section_id", selectedSection);

                    if (groupKey !== "all") {
                        query = query.eq("group_name", groupKey);
                    }
                    return query
                        .order("id", { ascending: true })
                        .range(from, to) as unknown as PromiseLike<{
                            data: Student[] | null;
                            error: PostgrestError | null;
                        }>;
                });

                if (studentsRes.error) {
                    throw new Error(`Students: ${studentsRes.error.message}`);
                }

                sortedStudents = [...(studentsRes.data ?? [])].sort((a, b) =>
                    compareStudentRoll(a.roll, b.roll)
                );
                cachedStudentsRef.current[cacheKey] = sortedStudents;
            }

            if (marksLoadSeqRef.current !== reqSeq) return;

            const studentIds = sortedStudents.map((s) => s.id);
            const existingMarks: Mark[] = [];
            const CHUNK_SIZE = 200;

            for (let i = 0; i < studentIds.length; i += CHUNK_SIZE) {
                const idChunk = studentIds.slice(i, i + CHUNK_SIZE);
                const marksRes = await fetchAllPages<Mark>((from, to) => {
                    let markQuery = supabase
                        .from("marks")
                        .select(MARK_COLUMNS)
                        .eq("subject_id", selectedSubject)
                        .eq("exam_id", selectedExam)
                        .in("student_id", idChunk);

                    if (academicYear && academicYear !== "all") {
                        markQuery = markQuery.eq("academic_year", academicYear);
                    }

                    return markQuery
                        .order("id", { ascending: true })
                        .range(from, to) as unknown as PromiseLike<{
                            data: Mark[] | null;
                            error: PostgrestError | null;
                        }>;
                });

                if (marksRes.error) {
                    throw new Error(`Marks: ${marksRes.error.message}`);
                }
                if (marksRes.data) {
                    existingMarks.push(...marksRes.data);
                }
            }

            if (marksLoadSeqRef.current !== reqSeq) return;

            // When viewing "All Sessions", sort newest academic_year first per student
            const orderedMarks =
                academicYear === "all"
                    ? [...existingMarks].sort((a, b) => {
                        const yearCmp = (b.academic_year || "").localeCompare(
                            a.academic_year || ""
                        );
                        if (yearCmp !== 0) return yearCmp;
                        return (b.created_at || "").localeCompare(a.created_at || "");
                    })
                    : existingMarks;

            // Defensive session check when specific academicYear returns 0 marks
            let detectedOtherYears: string[] = [];
            if (academicYear !== "all" && orderedMarks.length === 0 && studentIds.length > 0) {
                const probeRes = await supabase
                    .from("marks")
                    .select("academic_year")
                    .eq("subject_id", selectedSubject)
                    .eq("exam_id", selectedExam)
                    .in("student_id", studentIds.slice(0, 100))
                    .limit(50);

                if (probeRes.error) {
                    console.warn(
                        "[MarksPage] Failed checking other session years:",
                        probeRes.error.message
                    );
                } else {
                    const yearSet = new Set<string>();
                    for (const row of probeRes.data ?? []) {
                        if (row.academic_year && row.academic_year !== academicYear) {
                            yearSet.add(row.academic_year);
                        }
                    }
                    detectedOtherYears = Array.from(yearSet).sort((a, b) => b.localeCompare(a));
                }
            }

            if (marksLoadSeqRef.current !== reqSeq) return;

            // Resolve session year to use if saving while in "All Sessions"
            const distinctLoadedYears = Array.from(
                new Set(orderedMarks.map((m) => m.academic_year).filter(Boolean))
            );
            const nextResolvedYear =
                distinctLoadedYears.length === 1
                    ? distinctLoadedYears[0]
                    : schoolCurrentYear || fallbackYear;
            setResolvedSessionYear(nextResolvedYear);

            setStudents(sortedStudents);
            setLoadedMarksCount(orderedMarks.length);
            setOtherSessionYears(detectedOtherYears);

            const marksByStudent = new Map<string, Mark>();
            for (const m of orderedMarks) {
                if (!marksByStudent.has(m.student_id)) {
                    marksByStudent.set(m.student_id, m);
                }
            }

            const entries: Record<string, MarkEntryData> = {};
            for (const student of sortedStudents) {
                const existing = marksByStudent.get(student.id);
                entries[student.id] = {
                    student_id: student.id,
                    marks: existing?.total?.toString() || "",
                    theory: existing?.theory?.toString() || "",
                    mcq: existing?.mcq?.toString() || "",
                    practical: existing?.practical?.toString() || "",
                    existing_id: existing?.id,
                };
            }

            const examObj = exams.find((e) => e.id === selectedExam);
            const subObj = subjects.find((s) => s.id === selectedSubject);
            const cfgObj = examConfigsRef.current.find(
                (c) => c.exam_id === selectedExam && c.subject_id === selectedSubject
            );
            const compFlags = resolveEffectiveExamComponents({
                subject: subObj ?? null,
                examConfig: cfgObj ?? null,
            });
            const detailedActive = detailedMarks && examObj?.exam_type !== "mct";
            const count = countEnteredMarks(
                entries,
                detailedActive,
                compFlags.hasTheory,
                compFlags.hasMcq,
                compFlags.hasPractical
            );

            markEntriesRef.current = entries;
            setMarkEntries(entries);
            setEnteredCount(count);
            setLoaded(true);
            setHasUnsaved(false);
            setHasSavedOnce(false);
        } catch (err: unknown) {
            if (marksLoadSeqRef.current !== reqSeq) return;
            const msg = err instanceof Error ? err.message : "Failed to load marks";
            console.error("[MarksPage] Load marks error:", err);
            setLoadError({ source: "marks", message: msg });
            setLoaded(false);
            toast.error(msg);
        } finally {
            if (marksLoadSeqRef.current === reqSeq) {
                setIsFetchingMarks(false);
            }
        }
    }, [
        selectedClass,
        selectedSection,
        selectedSubject,
        selectedExam,
        academicYear,
        subjects,
        exams,
        detailedMarks,
        schoolCurrentYear,
        fallbackYear,
        supabase,
    ]);

    useEffect(() => {
        void loadMarks();
    }, [loadMarks]);

    /**
     * Save all marks via the server-validated batch API.
     * Reads from markEntriesRef (always up-to-date) rather than state.
     * Returns true when saved (or nothing to save), false when saving failed.
     */
    const handleSave = useCallback(
        async (silent = false): Promise<boolean> => {
            if (!currentSubject) return false;
            if (autoSaveTimerRef.current) {
                clearTimeout(autoSaveTimerRef.current);
                autoSaveTimerRef.current = null;
            }
            if (savingRef.current) {
                pendingSaveRef.current = true;
                return false;
            }
            savingRef.current = true;
            if (silent) {
                setAutoSaving(true);
            } else {
                setSaving(true);
            }

            try {
                const entries = Object.entries(markEntriesRef.current)
                    .map(([studentId, entry]) => {
                        let theory: number | null = null;
                        let mcq: number | null = null;
                        let practical: number | null = null;
                        let total: number;
                        let hasInput = false;

                        if (useDetailed && (showTheory || showMcq || showPractical)) {
                            const tStr = showTheory ? (entry.theory || "").trim() : "";
                            const mStr = showMcq ? (entry.mcq || "").trim() : "";
                            const pStr = showPractical ? (entry.practical || "").trim() : "";

                            theory =
                                tStr !== ""
                                    ? (isNaN(parseFloat(tStr)) ? 0 : roundToTwoDecimals(parseFloat(tStr)))
                                    : null;
                            mcq =
                                mStr !== ""
                                    ? (isNaN(parseFloat(mStr)) ? 0 : roundToTwoDecimals(parseFloat(mStr)))
                                    : null;
                            practical =
                                pStr !== ""
                                    ? (isNaN(parseFloat(pStr)) ? 0 : roundToTwoDecimals(parseFloat(pStr)))
                                    : null;
                            total = roundToTwoDecimals((theory ?? 0) + (mcq ?? 0) + (practical ?? 0));

                            hasInput = tStr !== "" || mStr !== "" || pStr !== "";
                        } else {
                            const mStr = (entry.marks || "").trim();
                            const val =
                                mStr !== ""
                                    ? (isNaN(parseFloat(mStr)) ? 0 : roundToTwoDecimals(parseFloat(mStr)))
                                    : 0;
                            total = val;
                            if (effectiveHasTheory) {
                                theory = mStr !== "" ? val : null;
                            } else if (effectiveHasMcq) {
                                mcq = mStr !== "" ? val : null;
                            } else if (effectiveHasPractical) {
                                practical = mStr !== "" ? val : null;
                            }

                            hasInput = mStr !== "";
                        }

                        return {
                            student_id: studentId,
                            theory,
                            mcq,
                            practical,
                            total,
                            hasInput,
                            existing_id: entry.existing_id,
                        };
                    })
                    .filter((e) => e.hasInput || e.existing_id)
                    .map(({ hasInput: _hasInput, existing_id: _existing_id, ...rest }) => rest);

                if (entries.length === 0) {
                    if (!silent) toast.info("No marks to save");
                    return true;
                }

                const saveAcademicYear =
                    academicYear && academicYear !== "all"
                        ? academicYear
                        : resolvedSessionYear || schoolCurrentYear || fallbackYear;

                const capturedSelectionKey = selectionKeyRef.current;

                const res = await fetch("/api/marks/batch", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        subject_id: selectedSubject,
                        exam_id: selectedExam,
                        academic_year: saveAcademicYear,
                        entries,
                    }),
                });

                const json = (await res.json().catch(() => ({}))) as {
                    count?: number;
                    savedStudentIds?: string[];
                    error?: string;
                };

                if (!res.ok) {
                    throw new Error(json.error || "Failed to save marks");
                }

                // Only mutate local grid state if the user has not switched selection while this save was in flight.
                if (selectionKeyRef.current === capturedSelectionKey) {
                    const savedIds = new Set(json.savedStudentIds ?? entries.map((e) => e.student_id));
                    let mutatedEntries = false;
                    const nextRefEntries: Record<string, MarkEntryData> = { ...markEntriesRef.current };
                    for (const sid of savedIds) {
                        const row = nextRefEntries[sid];
                        if (row && !row.existing_id) {
                            nextRefEntries[sid] = { ...row, existing_id: `persisted:${sid}` };
                            mutatedEntries = true;
                        }
                    }
                    if (mutatedEntries) {
                        markEntriesRef.current = nextRefEntries;
                        setMarkEntries(nextRefEntries);
                    }
                    setHasUnsaved(false);
                    setHasSavedOnce(true);
                    setLoadedMarksCount(entries.length);
                }

                if (!silent) toast.success(`${json.count ?? entries.length} marks saved`);

                await Promise.all([
                    queryClient.invalidateQueries({ queryKey: ["exam-dashboard"] }),
                    queryClient.invalidateQueries({ queryKey: ["marks-grid"] }),
                ]);

                return true;
            } catch (err: unknown) {
                console.error("[MarksPage] Save failed:", err);
                toast.error(err instanceof Error ? err.message : "Failed to save marks");
                return false;
            } finally {
                savingRef.current = false;
                if (silent) {
                    setAutoSaving(false);
                } else {
                    setSaving(false);
                }
                // If another save was queued during this one, fire it
                if (pendingSaveRef.current) {
                    pendingSaveRef.current = false;
                    void handleSave(true);
                }
            }
        },
        [
            currentSubject,
            useDetailed,
            effectiveHasTheory,
            effectiveHasMcq,
            effectiveHasPractical,
            showTheory,
            showMcq,
            showPractical,
            selectedSubject,
            selectedExam,
            academicYear,
            resolvedSessionYear,
            schoolCurrentYear,
            fallbackYear,
            queryClient,
        ]
    );

    // Keep a ref to the latest handleSave so the debounced timer never goes stale
    const handleSaveRef = useRef(handleSave);
    useEffect(() => {
        handleSaveRef.current = handleSave;
    }, [handleSave]);

    // ── Cell commit handler (called on blur / arrow nav from MarkInputCell) ──
    const handleCellCommit = useCallback(
        (studentId: string, field: "marks" | "theory" | "mcq" | "practical", value: string) => {
            const prev = markEntriesRef.current[studentId];
            if (!prev) return;
            // Only update if value actually changed
            if (prev[field] === value) return;
            const nextEntry = { ...prev, [field]: value };
            markEntriesRef.current[studentId] = nextEntry;
            setMarkEntries((curr) => ({ ...curr, [studentId]: nextEntry }));
            setHasUnsaved(true);

            const hasTheoryFlag = effectiveHasTheory;
            const hasMcqFlag = effectiveHasMcq;
            const hasPracticalFlag = effectiveHasPractical;
            const wasEntered = isMarkEntryEntered(
                prev,
                useDetailed,
                hasTheoryFlag,
                hasMcqFlag,
                hasPracticalFlag
            );
            const isNowEntered = isMarkEntryEntered(
                nextEntry,
                useDetailed,
                hasTheoryFlag,
                hasMcqFlag,
                hasPracticalFlag
            );
            if (wasEntered !== isNowEntered) {
                setEnteredCount((c) => Math.max(0, c + (isNowEntered ? 1 : -1)));
            }

            // Debounced silent auto-save after 600ms
            if (autoSaveTimerRef.current) {
                clearTimeout(autoSaveTimerRef.current);
            }
            autoSaveTimerRef.current = setTimeout(() => {
                autoSaveTimerRef.current = null;
                void handleSaveRef.current(true);
            }, 600);
        },
        [useDetailed, effectiveHasTheory, effectiveHasMcq, effectiveHasPractical]
    );

    const handleGridPaste = useCallback(
        (startRow: number, startCol: number, matrix: string[][]) => {
            if (!students.length || matrix.length === 0) return;
            const visibleCols: Array<{
                field: "marks" | "theory" | "mcq" | "practical";
                max: number;
            }> = !useDetailed
                    ? [{ field: "marks", max: effectiveFullMarks }]
                    : [
                        ...(showTheory ? [{ field: "theory" as const, max: maxTheory }] : []),
                        ...(showMcq ? [{ field: "mcq" as const, max: maxMcq }] : []),
                        ...(showPractical ? [{ field: "practical" as const, max: maxPractical }] : []),
                    ];
            if (visibleCols.length === 0) return;

            const nextEntries: Record<string, MarkEntryData> = { ...markEntriesRef.current };
            let updatedCells = 0;
            let clampedMaxCells = 0;
            let clampedMinCells = 0;

            const normalizePastedCell = (raw: string): string => {
                let ascii = "";
                for (let i = 0; i < raw.length; i++) {
                    const code = raw.charCodeAt(i);
                    if (code >= 0x09e6 && code <= 0x09ef) {
                        ascii += String.fromCharCode(48 + (code - 0x09e6));
                    } else {
                        ascii += raw[i];
                    }
                }
                const trimmed = ascii.trim();
                const isNegative = trimmed.startsWith("-");
                const digits = trimmed.replace(/[^0-9.]/g, "");
                return digits ? (isNegative ? `-${digits}` : digits) : "";
            };

            for (let r = 0; r < matrix.length; r++) {
                const targetRow = startRow + r;
                if (targetRow < 0 || targetRow >= students.length) break;
                const student = students[targetRow];
                const prevEntry = nextEntries[student.id];
                if (!prevEntry) continue;

                const rowValues = matrix[r] || [];
                const patched: MarkEntryData = { ...prevEntry };
                let rowChanged = false;

                for (let c = 0; c < rowValues.length; c++) {
                    const targetCol = startCol + c;
                    if (targetCol < 0 || targetCol >= visibleCols.length) break;
                    const colDef = visibleCols[targetCol];
                    const clean = normalizePastedCell(rowValues[c] ?? "");
                    if (clean === "") continue;
                    const num = Number(clean);
                    if (!Number.isFinite(num)) continue;
                    let finalNum = num;
                    if (finalNum < 0) {
                        finalNum = 0;
                        clampedMinCells++;
                    } else if (finalNum > colDef.max) {
                        finalNum = colDef.max;
                        clampedMaxCells++;
                    }
                    const finalStr = String(finalNum);
                    if (patched[colDef.field] !== finalStr) {
                        patched[colDef.field] = finalStr;
                        rowChanged = true;
                        updatedCells++;
                    }
                }
                if (rowChanged) {
                    nextEntries[student.id] = patched;
                }
            }

            if (updatedCells === 0) return;

            markEntriesRef.current = nextEntries;
            setMarkEntries({ ...nextEntries });
            setEnteredCount(
                countEnteredMarks(
                    nextEntries,
                    useDetailed,
                    effectiveHasTheory,
                    effectiveHasMcq,
                    effectiveHasPractical
                )
            );
            setHasUnsaved(true);

            if (autoSaveTimerRef.current) {
                clearTimeout(autoSaveTimerRef.current);
            }
            autoSaveTimerRef.current = setTimeout(() => {
                autoSaveTimerRef.current = null;
                void handleSaveRef.current(true);
            }, 600);

            if (clampedMinCells > 0) {
                toast.warning("Minimum mark is 0. Input clamped to 0.", {
                    id: "marks-min-clamp",
                });
            }
            if (clampedMaxCells > 0) {
                toast.success(`Pasted ${updatedCells} mark(s) (${clampedMaxCells} clamped to max)`);
            } else {
                toast.success(`Pasted ${updatedCells} mark(s) from spreadsheet`);
            }
        },
        [
            students,
            useDetailed,
            effectiveFullMarks,
            effectiveHasTheory,
            effectiveHasMcq,
            effectiveHasPractical,
            showTheory,
            maxTheory,
            showMcq,
            maxMcq,
            showPractical,
            maxPractical,
        ]
    );

    // Cleanup auto-save timer on unmount
    useEffect(() => {
        return () => {
            if (autoSaveTimerRef.current) {
                clearTimeout(autoSaveTimerRef.current);
            }
        };
    }, []);

    // ── Google Sheets fetch (shared for manual + auto-sync) ──
    const fetchSheetData = useCallback(
        async (sheetId: string, range: string, silent = false): Promise<number> => {
            const res = await fetch("/api/sheets", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ sheetId, range }),
            });
            if (!res.ok) {
                const errJson = (await res.json().catch(() => ({}))) as { error?: string };
                throw new Error(errJson.error || `Failed to fetch sheet (${res.status})`);
            }
            const json = await res.json();

            const rows: string[][] = json.data || [];
            if (rows.length < 2) {
                if (!silent) toast.error("No data rows found");
                return 0;
            }

            const headers = rows[0].map((h: string) => h.toLowerCase().trim());
            const rollIdx = headers.findIndex((h) => h === "roll");
            const marksIdx = headers.findIndex((h) => h === "marks" || h === "number");
            const theoryIdx = headers.findIndex((h) => h === "theory");
            const mcqIdx = headers.findIndex((h) => h === "mcq");
            const practicalIdx = headers.findIndex((h) => h === "practical");

            if (rollIdx < 0) {
                if (!silent) toast.error("Sheet must have a 'roll' column");
                return 0;
            }

            // Build updates from sheet data
            const newEntries = { ...markEntriesRef.current };
            let matched = 0;

            for (let i = 1; i < rows.length; i++) {
                const row = rows[i];
                const roll = (row[rollIdx] || "").trim();
                const student = students.find((s) => s.roll === roll);
                if (student && newEntries[student.id]) {
                    if (marksIdx >= 0) {
                        newEntries[student.id] = {
                            ...newEntries[student.id],
                            marks: (row[marksIdx] || "").trim(),
                        };
                    }
                    if (useDetailed) {
                        if (theoryIdx >= 0) {
                            newEntries[student.id] = {
                                ...newEntries[student.id],
                                theory: (row[theoryIdx] || "").trim(),
                            };
                        }
                        if (mcqIdx >= 0) {
                            newEntries[student.id] = {
                                ...newEntries[student.id],
                                mcq: (row[mcqIdx] || "").trim(),
                            };
                        }
                        if (practicalIdx >= 0) {
                            newEntries[student.id] = {
                                ...newEntries[student.id],
                                practical: (row[practicalIdx] || "").trim(),
                            };
                        }
                    }
                    matched++;
                }
            }

            markEntriesRef.current = newEntries;
            setMarkEntries({ ...newEntries }); // trigger re-render so cells pick up new initialValues
            setEnteredCount(
                countEnteredMarks(
                    newEntries,
                    useDetailed,
                    effectiveHasTheory,
                    effectiveHasMcq,
                    effectiveHasPractical
                )
            );
            setHasUnsaved(true);
            return matched;
        },
        [students, useDetailed, effectiveHasTheory, effectiveHasMcq, effectiveHasPractical]
    );

    const handleGoogleSheetsFetch = useCallback(async () => {
        if (!sheetsForm.sheetId || !sheetsForm.range) {
            toast.error("Sheet ID and Range are required");
            return;
        }
        setSheetsLoading(true);
        try {
            const count = await fetchSheetData(sheetsForm.sheetId, sheetsForm.range);
            if (count > 0) {
                toast.success("Marks imported from Google Sheets");

                // Persist config
                const delRes = await supabase
                    .from("sheet_configs")
                    .delete()
                    .eq("type", "marks")
                    .eq("class_id", selectedClass)
                    .eq("section_id", selectedSection)
                    .eq("subject_id", selectedSubject)
                    .eq("exam_id", selectedExam);
                if (delRes.error) {
                    console.warn("[MarksPage] Failed clearing old sheet config:", delRes.error.message);
                }

                const insRes = await supabase.from("sheet_configs").insert({
                    type: "marks",
                    class_id: selectedClass,
                    section_id: selectedSection,
                    subject_id: selectedSubject,
                    exam_id: selectedExam,
                    sheet_id: sheetsForm.sheetId,
                    sheet_range: sheetsForm.range,
                });
                if (insRes.error) {
                    console.warn("[MarksPage] Failed saving sheet config:", insRes.error.message);
                }

                setImportDialogOpen(false);
            }
        } catch (err: unknown) {
            toast.error(err instanceof Error ? err.message : "Failed to fetch Google Sheets data");
        } finally {
            setSheetsLoading(false);
        }
    }, [
        sheetsForm,
        fetchSheetData,
        supabase,
        selectedClass,
        selectedSection,
        selectedSubject,
        selectedExam,
    ]);

    // ── Auto-sync interval ──
    useEffect(() => {
        if (autoSyncRef.current) {
            clearInterval(autoSyncRef.current);
            autoSyncRef.current = null;
        }
        if (!autoSyncEnabled || !sheetsForm.sheetId || !sheetsForm.range || !loaded) {
            setSyncStatus("idle");
            return;
        }

        const doSync = async () => {
            setSyncStatus("syncing");
            try {
                await fetchSheetData(sheetsForm.sheetId, sheetsForm.range, true);
                setLastSyncTime(new Date());
                setSyncStatus("idle");
            } catch {
                setSyncStatus("error");
            }
        };

        void doSync();
        autoSyncRef.current = setInterval(doSync, syncIntervalSec * 1000);

        return () => {
            if (autoSyncRef.current) {
                clearInterval(autoSyncRef.current);
                autoSyncRef.current = null;
            }
        };
    }, [
        autoSyncEnabled,
        syncIntervalSec,
        sheetsForm.sheetId,
        sheetsForm.range,
        loaded,
        fetchSheetData,
    ]);

    // Reset sync on selection change
    useEffect(() => {
        setAutoSyncEnabled(false);
        setSheetsForm({ sheetId: "", range: "" });
    }, [selectedClass, selectedSection, selectedSubject, selectedExam]);

    // Auto-fill sheets form from saved config
    useEffect(() => {
        if (!selectedClass || !selectedSection || !selectedSubject || !selectedExam || !loaded) return;
        (async () => {
            try {
                const { data: config, error: cfgErr } = await supabase
                    .from("sheet_configs")
                    .select(SHEET_CONFIG_COLUMNS)
                    .eq("type", "marks")
                    .eq("class_id", selectedClass)
                    .eq("section_id", selectedSection)
                    .eq("subject_id", selectedSubject)
                    .eq("exam_id", selectedExam)
                    .maybeSingle();

                if (cfgErr) {
                    console.warn("[MarksPage] Sheet config fetch failed:", cfgErr.message);
                    return;
                }

                if (config) {
                    setSheetsForm({ sheetId: config.sheet_id, range: config.sheet_range });
                } else {
                    const { data: anyConfig, error: anyErr } = await supabase
                        .from("sheet_configs")
                        .select("sheet_id")
                        .eq("type", "marks")
                        .eq("class_id", selectedClass)
                        .eq("section_id", selectedSection)
                        .limit(1)
                        .maybeSingle();
                    if (anyErr) {
                        console.warn("[MarksPage] Fallback sheet config fetch failed:", anyErr.message);
                        return;
                    }
                    if (anyConfig) {
                        setSheetsForm({ sheetId: anyConfig.sheet_id, range: "" });
                    }
                }
            } catch {
                // Non-critical auto-fill
            }
        })();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [selectedClass, selectedSection, selectedSubject, selectedExam, loaded]);

    /** Handle import from CSV/Sheets dialog */
    const handleImport = useCallback(
        (updates: Record<string, Partial<MarkEntryData>>) => {
            const newEntries = { ...markEntriesRef.current };
            for (const [studentId, fields] of Object.entries(updates)) {
                if (newEntries[studentId]) {
                    newEntries[studentId] = { ...newEntries[studentId], ...fields };
                }
            }
            markEntriesRef.current = newEntries;
            setMarkEntries({ ...newEntries });
            setEnteredCount(
                countEnteredMarks(
                    newEntries,
                    useDetailed,
                    effectiveHasTheory,
                    effectiveHasMcq,
                    effectiveHasPractical
                )
            );
            setHasUnsaved(true);
        },
        [useDetailed, effectiveHasTheory, effectiveHasMcq, effectiveHasPractical]
    );

    /** Toggle auto-sync with config persistence */
    const handleToggleAutoSync = useCallback(async () => {
        if (!autoSyncEnabled) {
            if (!sheetsForm.sheetId || !sheetsForm.range) {
                toast.error("Required for sync");
                return;
            }
            const delRes = await supabase
                .from("sheet_configs")
                .delete()
                .eq("type", "marks")
                .eq("class_id", selectedClass)
                .eq("section_id", selectedSection)
                .eq("subject_id", selectedSubject)
                .eq("exam_id", selectedExam);
            if (delRes.error) {
                toast.error(`Failed updating sync config: ${delRes.error.message}`);
                return;
            }
            const insRes = await supabase.from("sheet_configs").insert({
                type: "marks",
                class_id: selectedClass,
                section_id: selectedSection,
                subject_id: selectedSubject,
                exam_id: selectedExam,
                sheet_id: sheetsForm.sheetId,
                sheet_range: sheetsForm.range,
            });
            if (insRes.error) {
                toast.error(`Failed saving sync config: ${insRes.error.message}`);
                return;
            }
            setAutoSyncEnabled(true);
            setImportDialogOpen(false);
            toast.success("Sync Started");
        } else {
            setAutoSyncEnabled(false);
            toast.info("Sync Stopped");
        }
    }, [
        autoSyncEnabled,
        sheetsForm,
        supabase,
        selectedClass,
        selectedSection,
        selectedSubject,
        selectedExam,
    ]);

    /** Handle exam change — preserve subject if still valid, else pick first configured/available */
    const handleExamChange = useCallback(
        (nextExamId: string) => {
            setSelectedExam(nextExamId);
            selectedExamRef.current = nextExamId;
            const nextSubjects = getAvailableSubjects(subjects, nextExamId, examSubjectConfigs);
            setSelectedSubject((prevSub) => {
                if (prevSub && nextSubjects.some((s) => s.id === prevSub)) return prevSub;
                return nextSubjects[0]?.id ?? "";
            });
        },
        [subjects, examSubjectConfigs]
    );

    /** Save pending marks (if any) and advance to the next subject */
    const handleNextSubject = useCallback(async () => {
        if (!nextSubject) return;
        if (hasUnsaved || autoSaveTimerRef.current !== null) {
            const savedOk = await handleSave(false);
            if (!savedOk) return;
        }
        setSelectedSubject(nextSubject.id);
    }, [nextSubject, hasUnsaved, handleSave]);

    const handleRetry = useCallback(() => {
        if (loadError?.source === "initial") {
            void loadInitialData();
        } else if (loadError?.source === "class") {
            void loadClassDetails(selectedClass);
        } else {
            cachedStudentsRef.current = {};
            void loadMarks();
        }
    }, [loadError, loadInitialData, loadClassDetails, selectedClass, loadMarks]);

    // ── Render ──
    return (
        <div className="space-y-5 sm:space-y-6 min-w-0 max-w-full">
            {/* ── Page Header (no subtitle per institutional spec) ── */}
            <PageHeader
                icon={PenLine}
                title="Marks Entry"
                actions={
                    <div className="flex items-center gap-2 flex-wrap">
                        {lastSyncTime && (
                            <span className="text-muted-foreground text-xs font-medium">
                                Synced: {lastSyncTime.toLocaleTimeString()}
                            </span>
                        )}
                        <Button
                            variant="outline"
                            className="border-border text-foreground"
                            onClick={() => setImportDialogOpen(true)}
                            disabled={!loaded}
                        >
                            <Upload size={16} strokeWidth={1.75} className="mr-1.5" />
                            Import
                        </Button>
                    </div>
                }
            />

            {/* ── Error + Retry Banner ── */}
            {loadError && (
                <div
                    role="alert"
                    className="rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                    <div className="flex items-start sm:items-center gap-2.5 text-sm text-destructive">
                        <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 sm:mt-0" />
                        <span>Failed to load data: {loadError.message}</span>
                    </div>
                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={handleRetry}
                        className="shrink-0"
                    >
                        <RotateCcw size={14} className="mr-1.5" />
                        Retry
                    </Button>
                </div>
            )}

            {/* ── Auto-sync banner ── */}
            <AutoSyncBanner
                enabled={autoSyncEnabled}
                intervalSec={syncIntervalSec}
                syncStatus={syncStatus}
                lastSyncTime={lastSyncTime}
                onStop={() => setAutoSyncEnabled(false)}
            />

            {/* ── Import Dialog ── */}
            <ImportDialog
                open={importDialogOpen}
                onOpenChange={setImportDialogOpen}
                students={students}
                useDetailed={useDetailed}
                currentSubjectName={currentSubject?.name || ""}
                onImport={handleImport}
                sheetsForm={sheetsForm}
                onSheetsFormChange={setSheetsForm}
                autoSyncEnabled={autoSyncEnabled}
                onToggleAutoSync={handleToggleAutoSync}
                syncIntervalSec={syncIntervalSec}
                onSyncIntervalChange={setSyncIntervalSec}
                onFetchSheets={handleGoogleSheetsFetch}
                sheetsLoading={sheetsLoading}
            />

            {/* ── Selectors ── */}
            <div className="bg-card rounded-2xl border border-border shadow-[var(--shadow-card)] p-3.5 sm:p-5">
                <MarksSelectors
                    classes={classes}
                    sections={sections}
                    subjects={filteredSubjects}
                    exams={exams}
                    academicYearOptions={academicYearOptions}
                    classCounts={classCounts}
                    sectionCounts={sectionCounts}
                    selectedClass={selectedClass}
                    selectedSection={selectedSection}
                    selectedSubject={selectedSubject}
                    selectedExam={selectedExam}
                    academicYear={academicYear}
                    onClassChange={setSelectedClass}
                    onSectionChange={setSelectedSection}
                    onSubjectChange={setSelectedSubject}
                    onExamChange={handleExamChange}
                    onAcademicYearChange={setAcademicYear}
                />
            </div>

            {/* ── Defensive Academic Year Fallback Notice ── */}
            {loaded &&
                !isFetchingMarks &&
                students.length > 0 &&
                academicYear !== "all" &&
                loadedMarksCount === 0 && (
                    <div className="rounded-lg bg-surface-sunken px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                        <div className="flex items-start sm:items-center gap-2.5 text-foreground">
                            <Info className="h-4 w-4 text-primary shrink-0 mt-0.5 sm:mt-0" />
                            <span>
                                {otherSessionYears.length > 0
                                    ? `No marks found for session ${academicYear}, but existing marks were found in session ${otherSessionYears.join(", ")}.`
                                    : `No marks recorded yet for session ${academicYear}.`}
                            </span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0 flex-wrap">
                            {otherSessionYears.length > 0 && (
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="xs"
                                    onClick={() => setAcademicYear(otherSessionYears[0])}
                                >
                                    Switch to {otherSessionYears[0]}
                                </Button>
                            )}
                            <Button
                                type="button"
                                variant="secondary"
                                size="xs"
                                onClick={() => setAcademicYear("all")}
                            >
                                View All Sessions
                            </Button>
                        </div>
                    </div>
                )}

            {/* ── Empty states / Loading ── */}
            {isFetchingMarks ? (
                <TableSkeleton rows={8} columns={useDetailed ? 5 : 3} />
            ) : !loaded ? (
                <EmptyState
                    icon={PenLine}
                    title="Select filters above"
                    description="Pick an exam, class, section, and subject to enter marks."
                />
            ) : loaded && students.length === 0 ? (
                <EmptyState
                    icon={AlertCircle}
                    title="No students found"
                    description="No enrolled students match the selected class, section, and subject group."
                />
            ) : (
                loaded && students.length > 0 && currentSubject && (
                    <Card className="bg-card border border-border overflow-hidden min-w-0 max-w-full">
                        <MarksToolbar
                            subjectName={currentSubject.name}
                            examName={currentExam?.name || ""}
                            fullMarks={effectiveFullMarks}
                            passMarks={isMCT ? undefined : effectivePassMarks}
                            isMctUsingDefault={isMctUsingDefault}
                            studentCount={students.length}
                            enteredCount={enteredCount}
                            saving={saving}
                            autoSaving={autoSaving}
                            hasErrors={!hasUnsaved}
                            hasUnsaved={hasUnsaved}
                            hasSaved={hasSavedOnce}
                            hasNextSubject={Boolean(nextSubject)}
                            nextSubjectName={nextSubject?.name}
                            onSave={() => void handleSave(false)}
                            onNextSubject={() => void handleNextSubject()}
                        />

                        {effectiveFullMarks <= 0 && (
                            <div
                                role="alert"
                                className="mx-4 sm:mx-5 mt-3 rounded-lg border border-[var(--warning-border)] bg-[var(--warning-bg)] px-3.5 py-2.5 flex items-center gap-2 text-xs text-[var(--warning-text)]"
                            >
                                <AlertCircle className="h-4 w-4 shrink-0" />
                                <span>
                                    Full marks is 0 for {currentSubject.name}. Set full marks in Subjects or Exam Settings first.
                                </span>
                            </div>
                        )}

                        <MarksTable
                            students={students}
                            markEntries={markEntries}
                            useDetailed={useDetailed}
                            showTheory={showTheory}
                            showMcq={showMcq}
                            showPractical={showPractical}
                            effectiveFullMarks={effectiveFullMarks}
                            maxTheory={maxTheory}
                            maxMcq={maxMcq}
                            maxPractical={maxPractical}
                            onCellCommit={handleCellCommit}
                            onGridPaste={handleGridPaste}
                        />
                    </Card>
                )
            )}

            <SaveChangesBar
                show={loaded && students.length > 0 && hasUnsaved}
                saving={saving || autoSaving}
                label="Unsaved marks"
                saveLabel="Save Marks"
                onSave={() => void handleSave(false)}
            />
        </div>
    );
}
