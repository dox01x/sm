"use client";

import { useEffect, useState, useCallback, useRef, useMemo } from "react";
import type { PostgrestError } from "@supabase/supabase-js";
import { useQueryClient } from "@tanstack/react-query";
import { createClient } from "@/lib/supabase/client";
import { fetchAllPages } from "@/lib/supabase/fetch-all";
import {
    compareStudentRoll,
    filterDisplayClasses,
    isBoardEvaluationClass,
} from "@/lib/class-normalization";
import {
    resolveEffectiveExamComponents,
    resolveEffectiveExamSubjectMarks,
    roundToTwoDecimals,
} from "@/lib/academic-calculator";
import { ALL_DEFAULT_GRADING } from "@/lib/constants/exam-defaults";
import { getDhakaYearMonth } from "@/lib/date-utils";
import {
    CLASS_COLUMNS,
    EXAM_COLUMNS,
    EXAM_SUBJECT_CONFIG_COLUMNS,
    EXAM_SUBJECT_CONFIG_LEGACY_COLUMNS,
    GRADING_RULE_COLUMNS,
    MARK_COLUMNS,
    SECTION_COLUMNS,
    SHEET_CONFIG_COLUMNS,
    STUDENT_COLUMNS,
    SUBJECT_COLUMNS,
} from "@/lib/supabase/select-columns";
import type {
    Class,
    Section,
    Subject,
    Exam,
    Student,
    ExamSubjectConfig,
    GradingRule,
    Mark,
} from "@/lib/database.types";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { TableSkeleton } from "@/components/feedback/table-skeleton";
import { PenLine, AlertCircle, Upload, Download, Info, RotateCcw, Lock, Unlock } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { SaveChangesBar } from "@/components/ui/save-changes-bar";
import { ROUTE_TERMINOLOGY } from "@/config/terminology";
import { useUserRole } from "@/lib/hooks/use-user-role";
import { toast } from "sonner";

import MarksSelectors from "./_components/marks-selectors";
import MarksToolbar from "./_components/marks-toolbar";
import MarksTable from "./_components/marks-table";
import ImportDialog from "./_components/import-dialog";
import AutoSyncBanner from "./_components/auto-sync-banner";
import {
    buildEditableColumns,
    buildMarksSheetCsv,
    computeRowResult,
    matchImportedMarkColumn,
    sanitizeImportedMarkValue,
    type MarkCellField,
    type MarkEntryData,
    type MarksSheetCalcConfig,
} from "./_components/marks-sheet-utils";

interface StudentCountRow {
    class_id: string;
    section_id: string | null;
}

interface LoadErrorState {
    source: "initial" | "class" | "marks";
    message: string;
}

interface UndoSnapshot {
    entries: Record<string, MarkEntryData>;
    dirtyExams: Array<"mct" | "primary">;
}

const MAX_UNDO_HISTORY = 30;

function getAvailableSubjects(
    classSubjects: Subject[],
    examIds: string[],
    configs: ExamSubjectConfig[]
): Subject[] {
    const activeIds = new Set(examIds.filter(Boolean));
    if (activeIds.size === 0) return classSubjects;
    const configsForExams = configs.filter((c) => activeIds.has(c.exam_id));
    if (configsForExams.length === 0) return classSubjects;
    const configuredIds = new Set(configsForExams.map((c) => c.subject_id));
    const matched = classSubjects.filter((s) => configuredIds.has(s.id));
    return matched.length > 0 ? matched : classSubjects;
}

function resolvePairedTermExams(exams: Exam[], selectedExamId: string): {
    selectedExam: Exam | null;
    mctExam: Exam | null;
    semesterExam: Exam | null;
    hasPairedTerm: boolean;
} {
    const selectedExam = exams.find((e) => e.id === selectedExamId) ?? null;
    if (!selectedExam || selectedExam.term == null) {
        return {
            selectedExam,
            mctExam: selectedExam?.exam_type === "mct" ? selectedExam : null,
            semesterExam: selectedExam?.exam_type === "semester" ? selectedExam : null,
            hasPairedTerm: false,
        };
    }

    if (selectedExam.exam_type === "semester") {
        const mctExam =
            exams.find((e) => e.exam_type === "mct" && e.term === selectedExam.term) ?? null;
        return {
            selectedExam,
            mctExam,
            semesterExam: selectedExam,
            hasPairedTerm: Boolean(mctExam),
        };
    }

    if (selectedExam.exam_type === "mct") {
        const semesterExam =
            exams.find((e) => e.exam_type === "semester" && e.term === selectedExam.term) ?? null;
        return {
            selectedExam,
            mctExam: selectedExam,
            semesterExam,
            hasPairedTerm: Boolean(semesterExam),
        };
    }

    return {
        selectedExam,
        mctExam: null,
        semesterExam: null,
        hasPairedTerm: false,
    };
}

function cloneEntries(
    entries: Record<string, MarkEntryData>
): Record<string, MarkEntryData> {
    const copy: Record<string, MarkEntryData> = {};
    for (const [k, v] of Object.entries(entries)) {
        copy[k] = { ...v };
    }
    return copy;
}

/**
 * Marks Entry Page — Excel-Style Combined MCT + Semester Orchestrator
 *
 * Responsibilities:
 * - Master & grading-rule data loading via fetchAllPages
 * - Automatic MCT + Semester term pairing with live Total, Grade, and GPA calculation
 * - Dual-exam batch saving via /api/marks/batch with race-safe selection keys & auto-save
 * - Sheet-level Undo/Redo, Excel multi-cell paste, Ctrl+D fill-down, CSV export/import & Sheets sync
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
    const [gradingRules, setGradingRules] = useState<GradingRule[]>([]);
    const [classCounts, setClassCounts] = useState<Record<string, number>>({});
    const [sectionCounts, setSectionCounts] = useState<Record<string, number>>({});
    const [schoolCurrentYear, setSchoolCurrentYear] = useState<string>(fallbackYear);

    // ── Selection & view mode state ──
    const [selectedClass, setSelectedClass] = useState("");
    const [selectedSection, setSelectedSection] = useState("");
    const [selectedSubject, setSelectedSubject] = useState("");
    const [selectedExam, setSelectedExam] = useState("");
    const [academicYear, setAcademicYear] = useState(fallbackYear);
    const [sheetMode, setSheetMode] = useState<"combined" | "single">("combined");

    // Refs to keep latest state accessible across async callbacks
    const selectedExamRef = useRef(selectedExam);
    const examsRef = useRef(exams);
    const selectionKeyRef = useRef(
        `${selectedClass}|${selectedSection}|${selectedSubject}|${selectedExam}|${academicYear}|${sheetMode}`
    );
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
        selectionKeyRef.current = `${selectedClass}|${selectedSection}|${selectedSubject}|${selectedExam}|${academicYear}|${sheetMode}`;
    }, [selectedClass, selectedSection, selectedSubject, selectedExam, academicYear, sheetMode]);

    useEffect(() => {
        selectedExamRef.current = selectedExam;
    }, [selectedExam]);
    useEffect(() => {
        examsRef.current = exams;
    }, [exams]);
    useEffect(() => {
        examConfigsRef.current = examSubjectConfigs;
    }, [examSubjectConfigs]);
    useEffect(() => {
        sectionCountsRef.current = sectionCounts;
    }, [sectionCounts]);

    // ── Role & Published Lock ──
    const { role: userRole } = useUserRole();
    const canUnlockPublished =
        userRole === "super_admin" ||
        userRole === "admin" ||
        userRole === "exam_controller";
    const [unlockedExamIds, setUnlockedExamIds] = useState<Record<string, boolean>>({});
    const teacherAssignmentsRef = useRef<Array<{ class_id: string; section_id: string }> | null>(null);
    const subjectAssignmentsRef = useRef<Array<{ class_id: string; subject_id: string; section_id: string | null }> | null>(null);

    // ── Mark data & undo/redo ──
    const [students, setStudents] = useState<Student[]>([]);
    const [markEntries, setMarkEntries] = useState<Record<string, MarkEntryData>>({});
    const [attendanceByStudent, setAttendanceByStudent] = useState<
        Record<string, "present" | "absent" | "expelled">
    >({});
    const attendanceByStudentRef = useRef<
        Record<string, "present" | "absent" | "expelled">
    >({});
    useEffect(() => {
        attendanceByStudentRef.current = attendanceByStudent;
    }, [attendanceByStudent]);
    const markEntriesRef = useRef<Record<string, MarkEntryData>>({});
    // Live server-persisted student IDs (never rewound by Undo/Redo snapshots)
    const persistedPrimaryIdsRef = useRef<Set<string>>(new Set());
    const persistedMctIdsRef = useRef<Set<string>>(new Set());
    // Per-student monotonic edit revision counters (prevents in-flight auto-save from clearing newer edits)
    const editSeqRef = useRef(0);
    const primaryEditVerRef = useRef<Map<string, number>>(new Map());
    const mctEditVerRef = useRef<Map<string, number>>(new Map());
    const dirtyExamsRef = useRef<Set<"mct" | "primary">>(new Set());
    const dirtyMctStudentIdsRef = useRef<Set<string>>(new Set());
    const dirtyPrimaryStudentIdsRef = useRef<Set<string>>(new Set());
    const undoStackRef = useRef<UndoSnapshot[]>([]);
    const redoStackRef = useRef<UndoSnapshot[]>([]);
    const [historyCounts, setHistoryCounts] = useState({ undo: 0, redo: 0 });
    const [loaded, setLoaded] = useState(false);
    const [saving, setSaving] = useState(false);
    const [autoSaving, setAutoSaving] = useState(false);
    const [hasUnsaved, setHasUnsaved] = useState(false);
    const [hasSavedOnce, setHasSavedOnce] = useState(false);
    const [saveError, setSaveError] = useState<string | null>(null);
    const [manualSaveNeeded, setManualSaveNeeded] = useState(false);
    const [isFetchingMarks, setIsFetchingMarks] = useState(false);
    const [loadError, setLoadError] = useState<LoadErrorState | null>(null);
    const [otherSessionYears, setOtherSessionYears] = useState<string[]>([]);
    const [loadedMarksCount, setLoadedMarksCount] = useState(0);
    const [resolvedSessionYear, setResolvedSessionYear] = useState<string>(fallbackYear);
    const [subjectCompletionById, setSubjectCompletionById] = useState<
        Record<string, { entered: number; total: number }>
    >({});
    const subjectCompletionSeqRef = useRef(0);
    const cachedStudentsRef = useRef<Record<string, Student[]>>({});
    const classLoadSeqRef = useRef(0);
    const marksLoadSeqRef = useRef(0);

    // ── Auto-save debounce ──
    const autoSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const savingRef = useRef(false);
    const inFlightSavePromiseRef = useRef<Promise<boolean> | null>(null);
    const pendingSaveRef = useRef(false);

    // ── Settings ──
    const [detailedMarks, setDetailedMarks] = useState(false);
    const [boardSettings, setBoardSettings] = useState<{
        mode: string | null;
        classes: string[] | null;
        examScope: string | null;
        examIds: string[] | null;
    }>({ mode: null, classes: null, examScope: null, examIds: null });

    // ── Import / Sync ──
    const [importDialogOpen, setImportDialogOpen] = useState(false);
    const [sheetsForm, setSheetsForm] = useState({ sheetId: "", range: "" });
    const [sheetsLoading, setSheetsLoading] = useState(false);
    const [autoSyncEnabled, setAutoSyncEnabled] = useState(false);
    const [syncIntervalSec, setSyncIntervalSec] = useState(7);
    const [lastSyncTime, setLastSyncTime] = useState<Date | null>(null);
    const [syncStatus, setSyncStatus] = useState<"idle" | "syncing" | "error">("idle");
    const autoSyncRef = useRef<ReturnType<typeof setInterval> | null>(null);

    // ── Derived exam pairing & marks calculation config ──
    const currentSubject = useMemo(
        () => subjects.find((s) => s.id === selectedSubject) ?? null,
        [subjects, selectedSubject]
    );

    const pairedTerm = useMemo(
        () => resolvePairedTermExams(exams, selectedExam),
        [exams, selectedExam]
    );

    const pairedMctConfig = useMemo(
        () =>
            pairedTerm.mctExam && selectedSubject
                ? examSubjectConfigs.find(
                    (c) =>
                        c.exam_id === pairedTerm.mctExam!.id &&
                        c.subject_id === selectedSubject
                ) ?? null
                : null,
        [examSubjectConfigs, pairedTerm.mctExam, selectedSubject]
    );

    const subjectHasMct = Boolean(
        pairedMctConfig && Number(pairedMctConfig.full_marks ?? 0) > 0
    );
    const hasPairedTermForSubject = pairedTerm.hasPairedTerm && subjectHasMct;
    const isCombinedMode = hasPairedTermForSubject && sheetMode === "combined";
    const activeMctExam = isCombinedMode ? pairedTerm.mctExam : null;
    const activePrimaryExam = isCombinedMode
        ? pairedTerm.semesterExam
        : pairedTerm.selectedExam;
    const isSingleMct = !isCombinedMode && activePrimaryExam?.exam_type === "mct";

    const isPrimaryExamPublished = Boolean(activePrimaryExam?.is_published);
    const isMctExamPublished = Boolean(activeMctExam?.is_published);
    const isAnyActiveExamPublished = isPrimaryExamPublished || isMctExamPublished;
    const activeLockKey = isCombinedMode
        ? `${activePrimaryExam?.id ?? ""}::${activeMctExam?.id ?? ""}`
        : (activePrimaryExam?.id ?? "");
    const isPublishedUnlocked = Boolean(activeLockKey && unlockedExamIds[activeLockKey]);
    const isPublishedLocked = isAnyActiveExamPublished && !isPublishedUnlocked;

    const mctConfig = isCombinedMode ? pairedMctConfig : null;

    const primaryConfig = useMemo(
        () =>
            activePrimaryExam
                ? examSubjectConfigs.find(
                    (c) =>
                        c.exam_id === activePrimaryExam.id &&
                        c.subject_id === selectedSubject
                ) ?? null
                : null,
        [examSubjectConfigs, activePrimaryExam, selectedSubject]
    );

    const activeGradingRules = useMemo<GradingRule[]>(
        () =>
            gradingRules.length > 0
                ? gradingRules
                : (ALL_DEFAULT_GRADING as unknown as GradingRule[]),
        [gradingRules]
    );

    const {
        calcConfig,
        mctComponents,
        primaryComponents,
    } = useMemo(() => {
        const rawSubjectFull = Number(currentSubject?.full_marks ?? 0);
        const rawSubjectPass = Number(currentSubject?.pass_marks ?? 0);
        const rawPrimaryCfgFull = Number(primaryConfig?.full_marks ?? 0);
        const rawMctCfgFull = Number(mctConfig?.full_marks ?? 0);

        const hasPrimaryFull = isSingleMct
            ? rawPrimaryCfgFull > 0
            : rawSubjectFull > 0 || rawPrimaryCfgFull > 0;
        const primaryPaperRes = resolveEffectiveExamSubjectMarks({
            subject: { full_marks: rawSubjectFull, pass_marks: rawSubjectPass },
            exam: activePrimaryExam,
            examConfig: primaryConfig,
            isCombinedWithMct: false,
            applyWeight: false,
        });
        const primaryMaxMarks = hasPrimaryFull
            ? currentSubject
                ? primaryPaperRes.fullMarks
                : roundToTwoDecimals(rawPrimaryCfgFull)
            : 0;

        // MCT is only enabled when explicitly configured with full_marks > 0 for this subject
        const hasMctFull = Boolean(activeMctExam && mctConfig && rawMctCfgFull > 0);
        const mctPaperRes = hasMctFull
            ? resolveEffectiveExamSubjectMarks({
                subject: { full_marks: rawSubjectFull, pass_marks: rawSubjectPass },
                exam: activeMctExam,
                examConfig: mctConfig,
                isCombinedWithMct: false,
                applyWeight: false,
            })
            : null;
        const mctMaxMarks = hasMctFull
            ? currentSubject
                ? mctPaperRes!.fullMarks
                : roundToTwoDecimals(rawMctCfgFull)
            : 0;

        const mctWeightPercent = roundToTwoDecimals(
            Number(mctConfig?.weight_percent ?? 100)
        );
        const primaryWeightPercent = isSingleMct
            ? 100
            : roundToTwoDecimals(Number(primaryConfig?.weight_percent ?? 100));

        const evaluatedRes = resolveEffectiveExamSubjectMarks({
            subject: { full_marks: rawSubjectFull, pass_marks: rawSubjectPass },
            exam: activePrimaryExam,
            examConfig: primaryConfig,
            pairedMctConfig: isCombinedMode ? mctConfig : null,
            isCombinedWithMct: isCombinedMode,
            applyWeight: true,
        });

        const evaluatedFullMarks = hasPrimaryFull
            ? currentSubject
                ? evaluatedRes.fullMarks
                : isCombinedMode
                    ? roundToTwoDecimals(
                        mctMaxMarks * (mctWeightPercent / 100) +
                        primaryMaxMarks * (primaryWeightPercent / 100)
                    )
                    : primaryMaxMarks
            : 0;
        const evaluatedPassMarks = hasPrimaryFull
            ? currentSubject
                ? evaluatedRes.passMarks
                : roundToTwoDecimals(evaluatedFullMarks * 0.33)
            : 0;

        const resolvedPrimaryComps = resolveEffectiveExamComponents({
            subject: currentSubject,
            examConfig: primaryConfig,
            effectiveFullMarks: primaryMaxMarks,
        });
        const resolvedMctComps = resolveEffectiveExamComponents({
            subject: currentSubject,
            examConfig: mctConfig,
            effectiveFullMarks: mctMaxMarks,
        });

        const useDetailed = detailedMarks && !isSingleMct;

        const activeClassObj = classes.find((c) => c.id === selectedClass);
        const isBoardStandardExam =
            boardSettings.mode === "board_standard" &&
            Boolean(activeClassObj) &&
            isBoardEvaluationClass(
                activeClassObj!.name,
                boardSettings.classes,
                activeClassObj!.numeric_value
            ) &&
            (boardSettings.examScope !== "specific" ||
                (boardSettings.examIds ?? []).includes(activePrimaryExam?.id ?? selectedExam));

        const config: MarksSheetCalcConfig = {
            isCombinedMode,
            useDetailed,
            showTheory: useDetailed && resolvedPrimaryComps.hasTheory,
            showMcq: useDetailed && resolvedPrimaryComps.hasMcq,
            showPractical: useDetailed && resolvedPrimaryComps.hasPractical,
            mctMaxMarks,
            mctWeightPercent,
            primaryMaxMarks,
            primaryWeightPercent,
            maxTheory: isSingleMct ? primaryMaxMarks : resolvedPrimaryComps.theoryMarks,
            maxMcq: resolvedPrimaryComps.mcqMarks,
            maxPractical: resolvedPrimaryComps.practicalMarks,
            evaluatedFullMarks,
            evaluatedPassMarks,
            gradingRules: activeGradingRules,
            boardComponentPass: useDetailed && isBoardStandardExam,
        };

        return {
            calcConfig: config,
            mctComponents: resolvedMctComps,
            primaryComponents: resolvedPrimaryComps,
        };
    }, [
        currentSubject,
        primaryConfig,
        mctConfig,
        activePrimaryExam,
        activeMctExam,
        isCombinedMode,
        isSingleMct,
        detailedMarks,
        activeGradingRules,
        classes,
        selectedClass,
        selectedExam,
        boardSettings,
    ]);

    const enteredCount = useMemo(() => {
        let count = 0;
        for (const [sid, entry] of Object.entries(markEntries)) {
            const att = attendanceByStudent[sid];
            if (att === "absent" || att === "expelled") continue;
            if (computeRowResult(entry, calcConfig).hasAnyInput) count++;
        }
        return count;
    }, [markEntries, calcConfig, attendanceByStudent]);

    const academicYearOptions = useMemo(() => {
        const y = getDhakaYearMonth().year;
        const yearSet = new Set<string>();
        for (let i = y + 1; i >= y - 2; i--) yearSet.add(i.toString());
        if (schoolCurrentYear) yearSet.add(schoolCurrentYear);
        if (academicYear && academicYear !== "all") yearSet.add(academicYear);
        const sortedYears = Array.from(yearSet).sort((a, b) => b.localeCompare(a));
        return ["all", ...sortedYears];
    }, [schoolCurrentYear, academicYear]);

    const activeExamIdsForSubjects = useMemo(() => {
        if (pairedTerm.hasPairedTerm && pairedTerm.semesterExam && pairedTerm.mctExam) {
            return [pairedTerm.semesterExam.id, pairedTerm.mctExam.id];
        }
        if (selectedExam) return [selectedExam];
        if (activePrimaryExam?.id) return [activePrimaryExam.id];
        return [];
    }, [pairedTerm, selectedExam, activePrimaryExam]);

    const filteredSubjects = useMemo(
        () => getAvailableSubjects(subjects, activeExamIdsForSubjects, examSubjectConfigs),
        [subjects, activeExamIdsForSubjects, examSubjectConfigs]
    );

    const currentSubjectIndex = useMemo(
        () => filteredSubjects.findIndex((s) => s.id === selectedSubject),
        [filteredSubjects, selectedSubject]
    );
    const nextSubject = useMemo(() => {
        if (currentSubjectIndex >= 0 && currentSubjectIndex + 1 < filteredSubjects.length) {
            return filteredSubjects[currentSubjectIndex + 1];
        }
        return (
            filteredSubjects.find((s) => {
                if (s.id === selectedSubject) return false;
                const c = subjectCompletionById[s.id];
                return c && c.total > 0 && c.entered < c.total;
            }) ?? null
        );
    }, [currentSubjectIndex, filteredSubjects, selectedSubject, subjectCompletionById]);

    // ── Undo/Redo helpers ──
    const resetHistory = useCallback(() => {
        undoStackRef.current = [];
        redoStackRef.current = [];
        setHistoryCounts({ undo: 0, redo: 0 });
    }, []);

    const pushUndoSnapshot = useCallback(() => {
        undoStackRef.current.push({
            entries: cloneEntries(markEntriesRef.current),
            dirtyExams: Array.from(dirtyExamsRef.current),
        });
        if (undoStackRef.current.length > MAX_UNDO_HISTORY) {
            undoStackRef.current.shift();
        }
        redoStackRef.current = [];
        setHistoryCounts({
            undo: undoStackRef.current.length,
            redo: 0,
        });
    }, []);

    // ── Initial master data + grading rules + lightweight student counts ──
    const loadInitialData = useCallback(async () => {
        setLoadError(null);
        try {
            const [classesRes, examsRes, configsRes, gradingRes, schoolRes, countsRes] =
                await Promise.all([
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
                    supabase
                        .from("grading_rules")
                        .select(GRADING_RULE_COLUMNS)
                        .order("marks_category", { ascending: false })
                        .order("min_marks", { ascending: false }),
                    (async () => {
                        const primary = await supabase
                            .from("school_info")
                            .select(
                                "detailed_marks,current_academic_year,board_evaluation_mode,board_evaluation_classes,board_evaluation_exam_scope,board_evaluation_exam_ids"
                            )
                            .limit(1)
                            .maybeSingle();
                        if (!primary.error) return primary;
                        return supabase
                            .from("school_info")
                            .select("detailed_marks,current_academic_year")
                            .limit(1)
                            .maybeSingle();
                    })(),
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
            if (gradingRes.error) {
                console.warn(
                    "[MarksPage] Failed loading custom grading rules, falling back to NCTB defaults:",
                    gradingRes.error.message
                );
            }
            if (schoolRes.error) throw new Error(`School settings: ${schoolRes.error.message}`);
            if (countsRes.error) throw new Error(`Student counts: ${countsRes.error.message}`);

            const classCountMap = new Map<string, number>();
            const sectionCountMap = new Map<string, number>();
            for (const row of countsRes.data ?? []) {
                if (row.class_id) {
                    classCountMap.set(row.class_id, (classCountMap.get(row.class_id) ?? 0) + 1);
                }
                if (row.section_id) {
                    sectionCountMap.set(
                        row.section_id,
                        (sectionCountMap.get(row.section_id) ?? 0) + 1
                    );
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
            let displayClasses = filterDisplayClasses(rawClasses, classCountMap);

            // Scope classes & sections for class_teacher or subject_teacher
            if (userRole === "class_teacher") {
                subjectAssignmentsRef.current = null;
                const { data: userRes } = await supabase.auth.getUser();
                if (userRes.user?.id) {
                    const { data: assignRows } = await supabase
                        .from("class_teacher_assignments")
                        .select("class_id, section_id")
                        .eq("user_id", userRes.user.id);
                    const assigned = (assignRows ?? []) as Array<{
                        class_id: string;
                        section_id: string;
                    }>;
                    teacherAssignmentsRef.current = assigned;
                    const assignedClassIds = new Set(assigned.map((a) => a.class_id));
                    displayClasses = displayClasses.filter((c) => assignedClassIds.has(c.id));
                }
            } else if (userRole === "subject_teacher") {
                teacherAssignmentsRef.current = null;
                const { data: userRes } = await supabase.auth.getUser();
                if (userRes.user?.id) {
                    const dbDyn = supabase as unknown as { from: (t: string) => any }; // eslint-disable-line @typescript-eslint/no-explicit-any
                    const { data: subAssignRows } = await dbDyn
                        .from("subject_teacher_assignments")
                        .select("class_id, subject_id, section_id")
                        .eq("user_id", userRes.user.id);
                    const assignedSubs = (subAssignRows ?? []) as Array<{
                        class_id: string;
                        subject_id: string;
                        section_id: string | null;
                    }>;
                    subjectAssignmentsRef.current = assignedSubs;
                    const assignedClassIds = new Set(assignedSubs.map((a) => a.class_id));
                    displayClasses = displayClasses.filter((c) => assignedClassIds.has(c.id));
                }
            } else {
                teacherAssignmentsRef.current = null;
                subjectAssignmentsRef.current = null;
            }
            const examList = (examsRes.data ?? []) as Exam[];
            const configList = (configsRes.data ?? []) as ExamSubjectConfig[];
            const rulesList = (gradingRes.data ?? []) as GradingRule[];
            const schoolInfo = schoolRes.data as {
                detailed_marks?: boolean;
                current_academic_year?: string;
                board_evaluation_mode?: string | null;
                board_evaluation_classes?: string[] | null;
                board_evaluation_exam_scope?: string | null;
                board_evaluation_exam_ids?: string[] | null;
            } | null;

            setClassCounts(classCountsObj);
            setSectionCounts(sectionCountsObj);
            sectionCountsRef.current = sectionCountsObj;
            setClasses(displayClasses);
            setExams(examList);
            examsRef.current = examList;
            setExamSubjectConfigs(configList);
            examConfigsRef.current = configList;
            setGradingRules(rulesList);

            setDetailedMarks(Boolean(schoolInfo?.detailed_marks));
            setBoardSettings({
                mode: schoolInfo?.board_evaluation_mode ?? null,
                classes: Array.isArray(schoolInfo?.board_evaluation_classes)
                    ? schoolInfo.board_evaluation_classes
                    : null,
                examScope: schoolInfo?.board_evaluation_exam_scope ?? null,
                examIds: Array.isArray(schoolInfo?.board_evaluation_exam_ids)
                    ? schoolInfo.board_evaluation_exam_ids
                    : null,
            });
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
                    const preferredSemester =
                        examList.find((e) => e.exam_type === "semester") ?? examList[0];
                    const nextExamId = preferredSemester?.id ?? "";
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
    }, [supabase, fallbackYear, userRole]);

    useEffect(() => {
        void loadInitialData();
    }, [loadInitialData]);

    // ── Fetch sections + subjects when class changes ──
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

                let sData = (secRes.data ?? []) as Section[];
                let subData = (subRes.data ?? []) as Subject[];
                if (userRole === "class_teacher" && teacherAssignmentsRef.current) {
                    const allowedSecIds = new Set(
                        teacherAssignmentsRef.current
                            .filter((a) => a.class_id === classId)
                            .map((a) => a.section_id)
                    );
                    sData = sData.filter((s) => allowedSecIds.has(s.id));
                } else if (userRole === "subject_teacher" && subjectAssignmentsRef.current) {
                    const classSubAssignments = subjectAssignmentsRef.current.filter(
                        (a) => a.class_id === classId
                    );
                    const allowedSubjectIds = new Set(classSubAssignments.map((a) => a.subject_id));
                    subData = subData.filter((sub) => allowedSubjectIds.has(sub.id));

                    const hasAllSections = classSubAssignments.some((a) => !a.section_id);
                    if (!hasAllSections) {
                        const allowedSecIds = new Set(
                            classSubAssignments
                                .filter((a) => Boolean(a.section_id))
                                .map((a) => a.section_id as string)
                        );
                        sData = sData.filter((s) => allowedSecIds.has(s.id));
                    }
                }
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

                const pair = resolvePairedTermExams(examsRef.current, selectedExamRef.current);
                const examIds = pair.hasPairedTerm
                    ? [pair.semesterExam!.id, pair.mctExam!.id]
                    : [selectedExamRef.current];
                const availableSubs = getAvailableSubjects(
                    subData,
                    examIds,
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
        [supabase, userRole]
    );

    useEffect(() => {
        void loadClassDetails(selectedClass);
    }, [selectedClass, loadClassDetails]);

    // ── Load students + marks for primary exam AND paired MCT exam (if combined) ──
    const loadMarks = useCallback(async () => {
        if (autoSaveTimerRef.current) {
            clearTimeout(autoSaveTimerRef.current);
            autoSaveTimerRef.current = null;
        }
        pendingSaveRef.current = false;

        if (!selectedClass || !selectedSection || !selectedSubject || !activePrimaryExam) {
            setStudents([]);
            setMarkEntries({});
            markEntriesRef.current = {};
            dirtyExamsRef.current = new Set();
            resetHistory();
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

            // Optional subject scoping: if this subject is optional and explicit per-student
            // assignments exist in `student_optional_subjects`, scope the marks sheet to those students.
            if (subjectData?.is_optional && sortedStudents.length > 0) {
                const targetSessionYear =
                    academicYear && academicYear !== "all"
                        ? academicYear
                        : schoolCurrentYear || fallbackYear;
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                const untypedDb = supabase as unknown as { from: (t: string) => any };
                const { data: optRows, error: optErr } = await untypedDb
                    .from("student_optional_subjects")
                    .select("student_id")
                    .eq("subject_id", selectedSubject)
                    .eq("academic_year", targetSessionYear);
                if (!optErr && Array.isArray(optRows) && optRows.length > 0) {
                    const assignedIds = new Set(
                        (optRows as Array<{ student_id: string }>).map((r) => r.student_id)
                    );
                    sortedStudents = sortedStudents.filter((s) =>
                        assignedIds.has(s.id)
                    );
                }
            }

            const examIdsToFetch = activeMctExam
                ? [activePrimaryExam.id, activeMctExam.id]
                : [activePrimaryExam.id];
            const studentIds = sortedStudents.map((s) => s.id);
            const existingMarks: Mark[] = [];
            const CHUNK_SIZE = 200;

            const attPromise = fetch(
                `/api/exams/attendance?exam_id=${encodeURIComponent(activePrimaryExam.id)}&subject_id=${encodeURIComponent(selectedSubject)}&class_id=${encodeURIComponent(selectedClass)}`
            )
                .then((r) => (r.ok ? r.json() : { records: [] }))
                .catch(() => ({ records: [] }));

            for (let i = 0; i < studentIds.length; i += CHUNK_SIZE) {
                const idChunk = studentIds.slice(i, i + CHUNK_SIZE);
                const marksRes = await fetchAllPages<Mark>((from, to) => {
                    let markQuery = supabase
                        .from("marks")
                        .select(MARK_COLUMNS)
                        .eq("subject_id", selectedSubject)
                        .in("exam_id", examIdsToFetch)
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
                    .in("exam_id", examIdsToFetch)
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
                    detectedOtherYears = Array.from(yearSet).sort((a, b) =>
                        b.localeCompare(a)
                    );
                }
            }

            if (marksLoadSeqRef.current !== reqSeq) return;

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

            const primaryByStudent = new Map<string, Mark>();
            const mctByStudent = new Map<string, Mark>();

            for (const m of orderedMarks) {
                if (m.exam_id === activePrimaryExam.id && !primaryByStudent.has(m.student_id)) {
                    primaryByStudent.set(m.student_id, m);
                } else if (
                    activeMctExam &&
                    m.exam_id === activeMctExam.id &&
                    !mctByStudent.has(m.student_id)
                ) {
                    mctByStudent.set(m.student_id, m);
                }
            }

            const entries: Record<string, MarkEntryData> = {};
            for (const student of sortedStudents) {
                const primaryMark = primaryByStudent.get(student.id);
                const mctMark = mctByStudent.get(student.id);
                entries[student.id] = {
                    student_id: student.id,
                    mct: mctMark?.total != null ? String(mctMark.total) : "",
                    mct_existing_id: mctMark?.id,
                    marks: primaryMark?.total != null ? String(primaryMark.total) : "",
                    theory: primaryMark?.theory != null ? String(primaryMark.theory) : "",
                    mcq: primaryMark?.mcq != null ? String(primaryMark.mcq) : "",
                    practical:
                        primaryMark?.practical != null ? String(primaryMark.practical) : "",
                    existing_id: primaryMark?.id,
                };
            }

            const attJson = (await attPromise) as {
                records?: Array<{ student_id: string; status: "present" | "absent" | "expelled" }>;
            };
            const nextAttMap: Record<string, "present" | "absent" | "expelled"> = {};
            for (const rec of attJson.records ?? []) {
                if (rec.student_id && rec.status) {
                    nextAttMap[rec.student_id] = rec.status;
                }
            }

            if (marksLoadSeqRef.current !== reqSeq) return;

            setAttendanceByStudent(nextAttMap);
            attendanceByStudentRef.current = nextAttMap;
            persistedPrimaryIdsRef.current = new Set(primaryByStudent.keys());
            persistedMctIdsRef.current = new Set(mctByStudent.keys());
            primaryEditVerRef.current.clear();
            mctEditVerRef.current.clear();
            markEntriesRef.current = entries;
            dirtyExamsRef.current = new Set();
            dirtyMctStudentIdsRef.current = new Set();
            dirtyPrimaryStudentIdsRef.current = new Set();
            resetHistory();
            setMarkEntries(entries);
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
        activePrimaryExam,
        activeMctExam,
        academicYear,
        subjects,
        schoolCurrentYear,
        fallbackYear,
        supabase,
        resetHistory,
    ]);

    useEffect(() => {
        void loadMarks();
    }, [loadMarks]);

    // ── Lightweight Subject Completion Counts for Subject Dropdown Badges ──
    useEffect(() => {
        if (
            !selectedClass ||
            !selectedSection ||
            !activePrimaryExam?.id ||
            filteredSubjects.length === 0
        ) {
            setSubjectCompletionById({});
            return;
        }
        const seq = ++subjectCompletionSeqRef.current;
        const primaryExamId = activePrimaryExam.id;
        const subjectList = filteredSubjects;

        void (async () => {
            try {
                const secStudentsRes = await fetchAllPages<{ id: string; group_name: string | null }>(
                    (from, to) =>
                        supabase
                            .from("students")
                            .select("id, group_name")
                            .eq("class_id", selectedClass)
                            .eq("section_id", selectedSection)
                            .order("id", { ascending: true })
                            .range(from, to) as unknown as PromiseLike<{
                                data: Array<{ id: string; group_name: string | null }> | null;
                                error: PostgrestError | null;
                            }>
                );
                if (subjectCompletionSeqRef.current !== seq || secStudentsRes.error) return;
                const secStudents = secStudentsRes.data ?? [];
                if (secStudents.length === 0) {
                    setSubjectCompletionById({});
                    return;
                }

                const studentIds = secStudents.map((s) => s.id);
                const subjectIds = subjectList.map((s) => s.id);
                const enteredBySubject = new Map<string, Set<string>>();
                const CHUNK_SIZE = 200;

                for (let i = 0; i < studentIds.length; i += CHUNK_SIZE) {
                    const idChunk = studentIds.slice(i, i + CHUNK_SIZE);
                    const marksRes = await fetchAllPages<{ student_id: string; subject_id: string }>(
                        (from, to) => {
                            let q = supabase
                                .from("marks")
                                .select("student_id, subject_id")
                                .eq("exam_id", primaryExamId)
                                .in("subject_id", subjectIds)
                                .in("student_id", idChunk);
                            if (academicYear && academicYear !== "all") {
                                q = q.eq("academic_year", academicYear);
                            }
                            return q
                                .order("id", { ascending: true })
                                .range(from, to) as unknown as PromiseLike<{
                                    data: Array<{ student_id: string; subject_id: string }> | null;
                                    error: PostgrestError | null;
                                }>;
                        }
                    );
                    if (subjectCompletionSeqRef.current !== seq) return;
                    if (!marksRes.error && marksRes.data) {
                        for (const row of marksRes.data) {
                            if (!row.subject_id || !row.student_id) continue;
                            const set = enteredBySubject.get(row.subject_id) ?? new Set<string>();
                            set.add(row.student_id);
                            enteredBySubject.set(row.subject_id, set);
                        }
                    }
                }

                if (subjectCompletionSeqRef.current !== seq) return;

                const optionalSubjectIds = subjectList
                    .filter((s) => s.is_optional)
                    .map((s) => s.id);
                const optAssignedBySubject = new Map<string, Set<string>>();
                if (optionalSubjectIds.length > 0) {
                    const targetSessionYear =
                        academicYear && academicYear !== "all"
                            ? academicYear
                            : schoolCurrentYear || fallbackYear;
                    // eslint-disable-next-line @typescript-eslint/no-explicit-any
                    const untypedDb = supabase as unknown as { from: (t: string) => any };
                    const optRes = await fetchAllPages<{ student_id: string; subject_id: string }>(
                        (from, to) =>
                            untypedDb
                                .from("student_optional_subjects")
                                .select("student_id, subject_id")
                                .in("subject_id", optionalSubjectIds)
                                .eq("academic_year", targetSessionYear)
                                .order("id", { ascending: true })
                                .range(from, to)
                    );
                    if (subjectCompletionSeqRef.current !== seq) return;
                    if (!optRes.error && optRes.data) {
                        for (const row of optRes.data) {
                            if (!row.subject_id || !row.student_id) continue;
                            const set = optAssignedBySubject.get(row.subject_id) ?? new Set<string>();
                            set.add(row.student_id);
                            optAssignedBySubject.set(row.subject_id, set);
                        }
                    }
                }

                const nextMap: Record<string, { entered: number; total: number }> = {};
                for (const subj of subjectList) {
                    const groupKey =
                        subj.group_name && subj.group_name !== "Common" ? subj.group_name : null;
                    let eligibleStudents = groupKey
                        ? secStudents.filter((st) => st.group_name === groupKey)
                        : secStudents;
                    const optSet = optAssignedBySubject.get(subj.id);
                    if (subj.is_optional && optSet && optSet.size > 0) {
                        const filteredOpt = eligibleStudents.filter((st) => optSet.has(st.id));
                        if (filteredOpt.length > 0) eligibleStudents = filteredOpt;
                    }
                    const eligibleIds = new Set(eligibleStudents.map((st) => st.id));
                    const enteredSet = enteredBySubject.get(subj.id);
                    let entered = 0;
                    if (enteredSet) {
                        enteredSet.forEach((sid) => {
                            if (eligibleIds.has(sid)) entered++;
                        });
                    }
                    nextMap[subj.id] = {
                        entered,
                        total: eligibleStudents.length,
                    };
                }
                setSubjectCompletionById(nextMap);
            } catch {
                // Non-blocking UI badge; ignore transient failures
            }
        })();
    }, [
        selectedClass,
        selectedSection,
        activePrimaryExam?.id,
        academicYear,
        schoolCurrentYear,
        fallbackYear,
        filteredSubjects,
        supabase,
    ]);

    // ── Save marks for MCT and/or Primary (Semester) exam via /api/marks/batch ──
    const handleSave = useCallback(
        async (silent = false): Promise<boolean> => {
            if (!currentSubject || !activePrimaryExam) return false;
            if (isPublishedLocked) {
                if (!silent) {
                    toast.error(
                        "This examination is published and locked. Unlock for recheck before saving."
                    );
                }
                return false;
            }
            if (autoSaveTimerRef.current) {
                clearTimeout(autoSaveTimerRef.current);
                autoSaveTimerRef.current = null;
            }
            if (savingRef.current) {
                if (silent) {
                    pendingSaveRef.current = true;
                    return false;
                }
                // Explicit user save (e.g. Save all / Save & next subject): wait for in-flight auto-save first
                const inFlight = inFlightSavePromiseRef.current;
                if (inFlight) {
                    const prevOk = await inFlight;
                    if (!prevOk) return false;
                    if (dirtyExamsRef.current.size === 0) return true;
                }
            }
            savingRef.current = true;
            const capturedSelectionKey = selectionKeyRef.current;
            if (silent) {
                setAutoSaving(true);
            } else {
                setSaving(true);
            }

            const runSave = async (): Promise<boolean> => {
                try {
                    const saveAcademicYear =
                        academicYear && academicYear !== "all"
                            ? academicYear
                            : resolvedSessionYear || schoolCurrentYear || fallbackYear;

                    const currentEntries = markEntriesRef.current;
                    const dirtySet = new Set(dirtyExamsRef.current);

                    const shouldSaveMct = Boolean(
                        isCombinedMode &&
                        activeMctExam &&
                        (dirtySet.has("mct") || (!silent && dirtySet.size === 0))
                    );
                    const shouldSavePrimary = Boolean(
                        dirtySet.has("primary") || (!silent && dirtySet.size === 0)
                    );

                    const buildMctPayload = () => {
                        const dirtyIds = dirtyMctStudentIdsRef.current;
                        const restrictToDirty = dirtyIds.size > 0;
                        const entries: Array<{
                            student_id: string;
                            theory: number | null;
                            mcq: number | null;
                            practical: number | null;
                            total: number;
                        }> = [];
                        const deletedStudentIds: string[] = [];

                        const sentVersions = new Map<string, number>();

                        for (const [studentId, entry] of Object.entries(currentEntries)) {
                            if (restrictToDirty && !dirtyIds.has(studentId)) continue;
                            sentVersions.set(studentId, mctEditVerRef.current.get(studentId) ?? 0);
                            const mStr = (entry.mct || "").trim();
                            const hasInput = mStr !== "";
                            if (!hasInput) {
                                if (persistedMctIdsRef.current.has(studentId)) {
                                    deletedStudentIds.push(studentId);
                                }
                                continue;
                            }
                            const val = isNaN(parseFloat(mStr))
                                ? 0
                                : roundToTwoDecimals(parseFloat(mStr));

                            let theory: number | null = null;
                            let mcq: number | null = null;
                            let practical: number | null = null;
                            const mctActiveCount =
                                (mctComponents.hasTheory ? 1 : 0) +
                                (mctComponents.hasMcq ? 1 : 0) +
                                (mctComponents.hasPractical ? 1 : 0);
                            if (mctActiveCount === 1) {
                                if (mctComponents.hasTheory) theory = val;
                                else if (mctComponents.hasMcq) mcq = val;
                                else if (mctComponents.hasPractical) practical = val;
                            }

                            entries.push({
                                student_id: studentId,
                                theory,
                                mcq,
                                practical,
                                total: val,
                            });
                        }
                        return { entries, deletedStudentIds, sentVersions };
                    };

                    const buildPrimaryPayload = () => {
                        const dirtyIds = dirtyPrimaryStudentIdsRef.current;
                        const restrictToDirty = dirtyIds.size > 0;
                        const entries: Array<{
                            student_id: string;
                            theory: number | null;
                            mcq: number | null;
                            practical: number | null;
                            total: number;
                        }> = [];
                        const deletedStudentIds: string[] = [];
                        const sentVersions = new Map<string, number>();

                        for (const [studentId, entry] of Object.entries(currentEntries)) {
                            if (restrictToDirty && !dirtyIds.has(studentId)) continue;
                            sentVersions.set(studentId, primaryEditVerRef.current.get(studentId) ?? 0);
                            let theory: number | null = null;
                            let mcq: number | null = null;
                            let practical: number | null = null;
                            let total = 0;
                            let hasInput = false;

                            if (
                                calcConfig.useDetailed &&
                                (calcConfig.showTheory ||
                                    calcConfig.showMcq ||
                                    calcConfig.showPractical)
                            ) {
                                const tStr = calcConfig.showTheory
                                    ? (entry.theory || "").trim()
                                    : "";
                                const mStr = calcConfig.showMcq ? (entry.mcq || "").trim() : "";
                                const pStr = calcConfig.showPractical
                                    ? (entry.practical || "").trim()
                                    : "";

                                theory =
                                    tStr !== ""
                                        ? isNaN(parseFloat(tStr))
                                            ? 0
                                            : roundToTwoDecimals(parseFloat(tStr))
                                        : null;
                                mcq =
                                    mStr !== ""
                                        ? isNaN(parseFloat(mStr))
                                            ? 0
                                            : roundToTwoDecimals(parseFloat(mStr))
                                        : null;
                                practical =
                                    pStr !== ""
                                        ? isNaN(parseFloat(pStr))
                                            ? 0
                                            : roundToTwoDecimals(parseFloat(pStr))
                                        : null;
                                total = roundToTwoDecimals(
                                    (theory ?? 0) + (mcq ?? 0) + (practical ?? 0)
                                );
                                hasInput = tStr !== "" || mStr !== "" || pStr !== "";
                            } else {
                                const mStr = (entry.marks || "").trim();
                                hasInput = mStr !== "";
                                if (hasInput) {
                                    const val = isNaN(parseFloat(mStr))
                                        ? 0
                                        : roundToTwoDecimals(parseFloat(mStr));
                                    total = val;
                                    const primaryActiveCount =
                                        (primaryComponents.hasTheory ? 1 : 0) +
                                        (primaryComponents.hasMcq ? 1 : 0) +
                                        (primaryComponents.hasPractical ? 1 : 0);
                                    if (primaryActiveCount === 1) {
                                        if (primaryComponents.hasTheory) {
                                            theory = val;
                                        } else if (primaryComponents.hasMcq) {
                                            mcq = val;
                                        } else if (primaryComponents.hasPractical) {
                                            practical = val;
                                        }
                                    }
                                }
                            }

                            if (!hasInput) {
                                const hasLegacySimpleMark =
                                    calcConfig.useDetailed && (entry.marks || "").trim() !== "";
                                if (
                                    !hasLegacySimpleMark &&
                                    persistedPrimaryIdsRef.current.has(studentId)
                                ) {
                                    deletedStudentIds.push(studentId);
                                }
                                continue;
                            }

                            entries.push({
                                student_id: studentId,
                                theory,
                                mcq,
                                practical,
                                total,
                            });
                        }
                        return { entries, deletedStudentIds, sentVersions };
                    };

                    const tasks: Array<{
                        role: "mct" | "primary";
                        examId: string;
                        label: string;
                        entries: ReturnType<typeof buildPrimaryPayload>["entries"];
                        deletedStudentIds: string[];
                        sentVersions: Map<string, number>;
                    }> = [];

                    const clearNoOpDirty = (
                        role: "mct" | "primary",
                        sentVersions: Map<string, number>
                    ) => {
                        const verMap =
                            role === "mct" ? mctEditVerRef.current : primaryEditVerRef.current;
                        const dirtyIds =
                            role === "mct"
                                ? dirtyMctStudentIdsRef.current
                                : dirtyPrimaryStudentIdsRef.current;
                        sentVersions.forEach((ver, sid) => {
                            if ((verMap.get(sid) ?? 0) === ver) {
                                dirtyIds.delete(sid);
                            }
                        });
                        if (dirtyIds.size === 0) {
                            dirtyExamsRef.current.delete(role);
                        }
                    };

                    if (shouldSaveMct && activeMctExam) {
                        const mctPayload = buildMctPayload();
                        if (mctPayload.entries.length > 0 || mctPayload.deletedStudentIds.length > 0) {
                            tasks.push({
                                role: "mct",
                                examId: activeMctExam.id,
                                label: activeMctExam.name,
                                entries: mctPayload.entries,
                                deletedStudentIds: mctPayload.deletedStudentIds,
                                sentVersions: mctPayload.sentVersions,
                            });
                        } else {
                            clearNoOpDirty("mct", mctPayload.sentVersions);
                        }
                    }

                    if (shouldSavePrimary) {
                        const primaryPayload = buildPrimaryPayload();
                        if (
                            primaryPayload.entries.length > 0 ||
                            primaryPayload.deletedStudentIds.length > 0
                        ) {
                            tasks.push({
                                role: "primary",
                                examId: activePrimaryExam.id,
                                label: activePrimaryExam.name,
                                entries: primaryPayload.entries,
                                deletedStudentIds: primaryPayload.deletedStudentIds,
                                sentVersions: primaryPayload.sentVersions,
                            });
                        } else {
                            clearNoOpDirty("primary", primaryPayload.sentVersions);
                        }
                    }

                    if (tasks.length === 0) {
                        if (!silent) toast.info("No marks to save");
                        setHasUnsaved(dirtyExamsRef.current.size > 0);
                        return true;
                    }

                    const results = await Promise.allSettled(
                        tasks.map(async (task) => {
                            const res = await fetch("/api/marks/batch", {
                                method: "POST",
                                headers: { "Content-Type": "application/json" },
                                body: JSON.stringify({
                                    subject_id: selectedSubject,
                                    exam_id: task.examId,
                                    academic_year: saveAcademicYear,
                                    entries: task.entries,
                                    deleted_student_ids: task.deletedStudentIds,
                                    allow_published_override: isPublishedUnlocked,
                                }),
                            });

                            const json = (await res.json().catch(() => ({}))) as {
                                count?: number;
                                deletedCount?: number;
                                savedStudentIds?: string[];
                                deletedStudentIds?: string[];
                                error?: string;
                            };

                            if (!res.ok) {
                                throw new Error(
                                    `${task.label}: ${json.error || "Failed to save marks"}`
                                );
                            }

                            return {
                                role: task.role,
                                count:
                                    (json.count ?? task.entries.length) +
                                    (json.deletedCount ?? task.deletedStudentIds.length),
                                savedStudentIds:
                                    json.savedStudentIds ??
                                    task.entries.map((e) => e.student_id),
                                deletedStudentIds:
                                    json.deletedStudentIds ?? task.deletedStudentIds,
                                sentVersions: task.sentVersions,
                            };
                        })
                    );

                    const succeededRoles = new Set<"mct" | "primary">();
                    const errorMessages: string[] = [];
                    let totalSavedRows = 0;

                    const nextRefEntries: Record<string, MarkEntryData> = {
                        ...markEntriesRef.current,
                    };
                    let mutatedEntries = false;

                    for (const r of results) {
                        if (r.status === "fulfilled") {
                            succeededRoles.add(r.value.role);
                            totalSavedRows += r.value.count;
                            if (selectionKeyRef.current === capturedSelectionKey) {
                                for (const sid of r.value.savedStudentIds) {
                                    if (r.value.role === "mct") {
                                        persistedMctIdsRef.current.add(sid);
                                    } else {
                                        persistedPrimaryIdsRef.current.add(sid);
                                    }
                                    const row = nextRefEntries[sid];
                                    if (!row) continue;
                                    if (r.value.role === "mct" && !row.mct_existing_id) {
                                        nextRefEntries[sid] = {
                                            ...row,
                                            mct_existing_id: `persisted:${sid}`,
                                        };
                                        mutatedEntries = true;
                                    } else if (r.value.role === "primary" && !row.existing_id) {
                                        nextRefEntries[sid] = {
                                            ...row,
                                            existing_id: `persisted:${sid}`,
                                        };
                                        mutatedEntries = true;
                                    }
                                }
                                for (const sid of r.value.deletedStudentIds) {
                                    if (r.value.role === "mct") {
                                        persistedMctIdsRef.current.delete(sid);
                                    } else {
                                        persistedPrimaryIdsRef.current.delete(sid);
                                    }
                                    const row = nextRefEntries[sid];
                                    if (!row) continue;
                                    if (r.value.role === "mct" && row.mct_existing_id) {
                                        nextRefEntries[sid] = {
                                            ...row,
                                            mct_existing_id: undefined,
                                        };
                                        mutatedEntries = true;
                                    } else if (r.value.role === "primary" && row.existing_id) {
                                        nextRefEntries[sid] = {
                                            ...row,
                                            existing_id: undefined,
                                        };
                                        mutatedEntries = true;
                                    }
                                }
                                // Only clear dirty flags for students whose edit version did NOT advance during fetch
                                const verMap =
                                    r.value.role === "mct"
                                        ? mctEditVerRef.current
                                        : primaryEditVerRef.current;
                                const dirtyIds =
                                    r.value.role === "mct"
                                        ? dirtyMctStudentIdsRef.current
                                        : dirtyPrimaryStudentIdsRef.current;
                                r.value.sentVersions.forEach((sentVer, sid) => {
                                    if ((verMap.get(sid) ?? 0) === sentVer) {
                                        dirtyIds.delete(sid);
                                    }
                                });
                                if (dirtyIds.size === 0) {
                                    dirtyExamsRef.current.delete(r.value.role);
                                }
                            }
                        } else {
                            errorMessages.push(
                                r.reason instanceof Error
                                    ? r.reason.message
                                    : "Failed to save marks"
                            );
                        }
                    }

                    if (selectionKeyRef.current === capturedSelectionKey) {
                        if (mutatedEntries) {
                            markEntriesRef.current = nextRefEntries;
                            setMarkEntries(nextRefEntries);
                        }
                        const stillDirty = dirtyExamsRef.current.size > 0;
                        setHasUnsaved(stillDirty);
                        if (stillDirty) {
                            pendingSaveRef.current = true;
                        }
                        if (succeededRoles.size > 0) {
                            setHasSavedOnce(true);
                            setLoadedMarksCount((prev) => Math.max(prev, totalSavedRows));
                            if (selectedSubject && students.length > 0) {
                                setSubjectCompletionById((prev) => ({
                                    ...prev,
                                    [selectedSubject]: {
                                        entered: persistedPrimaryIdsRef.current.size,
                                        total: students.length,
                                    },
                                }));
                            }
                        }
                    }

                    if (succeededRoles.size > 0) {
                        await Promise.all([
                            queryClient.invalidateQueries({ queryKey: ["exam-dashboard"] }),
                            queryClient.invalidateQueries({ queryKey: ["marks-grid"] }),
                        ]);
                    }

                    if (errorMessages.length > 0) {
                        const errText = errorMessages.join(" · ");
                        if (selectionKeyRef.current === capturedSelectionKey) {
                            setSaveError(errText);
                            setManualSaveNeeded(true);
                        }
                        toast.error(errText);
                        return false;
                    }

                    if (selectionKeyRef.current === capturedSelectionKey) {
                        setSaveError(null);
                        if (dirtyExamsRef.current.size === 0) {
                            setManualSaveNeeded(false);
                        }
                    }

                    if (!silent) {
                        const unit = totalSavedRows === 1 ? "mark" : "marks";
                        toast.success(
                            tasks.length > 1
                                ? `Saved ${totalSavedRows} ${unit} across MCT & Semester`
                                : `${totalSavedRows} ${unit} saved`
                        );
                    }

                    return true;
                } catch (err: unknown) {
                    console.error("[MarksPage] Save failed:", err);
                    const msg = err instanceof Error ? err.message : "Failed to save marks";
                    if (selectionKeyRef.current === capturedSelectionKey) {
                        setSaveError(msg);
                        setManualSaveNeeded(true);
                    }
                    toast.error(msg);
                    return false;
                } finally {
                    savingRef.current = false;
                    inFlightSavePromiseRef.current = null;
                    if (silent) {
                        setAutoSaving(false);
                    } else {
                        setSaving(false);
                    }
                    if (
                        pendingSaveRef.current &&
                        selectionKeyRef.current === capturedSelectionKey
                    ) {
                        pendingSaveRef.current = false;
                        void handleSaveRef.current(true);
                    } else {
                        pendingSaveRef.current = false;
                    }
                }
            };

            const promise = runSave();
            inFlightSavePromiseRef.current = promise;
            return promise;
        },
        [
            currentSubject,
            activePrimaryExam,
            activeMctExam,
            isCombinedMode,
            calcConfig.useDetailed,
            calcConfig.showTheory,
            calcConfig.showMcq,
            calcConfig.showPractical,
            mctComponents.hasTheory,
            mctComponents.hasMcq,
            mctComponents.hasPractical,
            primaryComponents.hasTheory,
            primaryComponents.hasMcq,
            primaryComponents.hasPractical,
            selectedSubject,
            academicYear,
            resolvedSessionYear,
            schoolCurrentYear,
            fallbackYear,
            queryClient,
            isPublishedLocked,
            isPublishedUnlocked,
            students.length,
        ]
    );

    const handleSaveRef = useRef(handleSave);
    useEffect(() => {
        handleSaveRef.current = handleSave;
    }, [handleSave]);

    const scheduleAutoSave = useCallback(() => {
        setSaveError(null);
        if (autoSaveTimerRef.current) {
            clearTimeout(autoSaveTimerRef.current);
        }
        autoSaveTimerRef.current = setTimeout(() => {
            autoSaveTimerRef.current = null;
            void handleSaveRef.current(true);
        }, 600);
    }, []);

    // ── Cell commit handler ──
    const handleCellCommit = useCallback(
        (studentId: string, field: MarkCellField, value: string) => {
            if (isPublishedLocked) return;
            if (field === "mct" && (!isCombinedMode || calcConfig.mctMaxMarks <= 0)) return;
            const prev = markEntriesRef.current[studentId];
            if (!prev) return;
            if (prev[field] === value) return;

            pushUndoSnapshot();
            const nextEntry = { ...prev, [field]: value };
            markEntriesRef.current[studentId] = nextEntry;
            if (field === "mct") {
                dirtyExamsRef.current.add("mct");
                dirtyMctStudentIdsRef.current.add(studentId);
                mctEditVerRef.current.set(studentId, ++editSeqRef.current);
            } else {
                dirtyExamsRef.current.add("primary");
                dirtyPrimaryStudentIdsRef.current.add(studentId);
                primaryEditVerRef.current.set(studentId, ++editSeqRef.current);
            }
            setMarkEntries((curr) => ({ ...curr, [studentId]: nextEntry }));
            setHasUnsaved(true);
            scheduleAutoSave();
        },
        [isPublishedLocked, isCombinedMode, calcConfig.mctMaxMarks, pushUndoSnapshot, scheduleAutoSave]
    );

    // ── Toggle student exam attendance (present -> absent -> expelled -> present) ──
    const handleToggleAttendance = useCallback(
        async (studentId: string) => {
            if (isPublishedLocked || !activePrimaryExam || !selectedClass || !selectedSubject) return;
            const currentStatus = attendanceByStudent[studentId] ?? "present";
            const nextStatus: "present" | "absent" | "expelled" =
                currentStatus === "present"
                    ? "absent"
                    : currentStatus === "absent"
                        ? "expelled"
                        : "present";

            setAttendanceByStudent((prev) => ({ ...prev, [studentId]: nextStatus }));
            try {
                const res = await fetch("/api/exams/attendance", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        exam_id: activePrimaryExam.id,
                        class_id: selectedClass,
                        subject_id: selectedSubject,
                        allow_published_override: isPublishedUnlocked,
                        records: [{ student_id: studentId, status: nextStatus }],
                    }),
                });
                if (!res.ok) {
                    const json = (await res.json().catch(() => ({}))) as { error?: string };
                    throw new Error(json.error || "Failed to update exam attendance");
                }

                // If marking absent or expelled, clear any entered primary marks for that student cleanly
                if (nextStatus !== "present") {
                    const prevEntry = markEntriesRef.current[studentId];
                    if (
                        prevEntry &&
                        (prevEntry.marks ||
                            prevEntry.theory ||
                            prevEntry.mcq ||
                            prevEntry.practical ||
                            persistedPrimaryIdsRef.current.has(studentId))
                    ) {
                        const clearedEntry: MarkEntryData = {
                            ...prevEntry,
                            marks: "",
                            theory: "",
                            mcq: "",
                            practical: "",
                        };
                        markEntriesRef.current[studentId] = clearedEntry;
                        dirtyExamsRef.current.add("primary");
                        dirtyPrimaryStudentIdsRef.current.add(studentId);
                        primaryEditVerRef.current.set(studentId, ++editSeqRef.current);
                        setMarkEntries((curr) => ({ ...curr, [studentId]: clearedEntry }));
                        setHasUnsaved(true);
                        scheduleAutoSave();
                    }
                }
            } catch (err: unknown) {
                setAttendanceByStudent((prev) => ({ ...prev, [studentId]: currentStatus }));
                toast.error(
                    err instanceof Error ? err.message : "Failed to update exam attendance"
                );
            }
        },
        [
            isPublishedLocked,
            isPublishedUnlocked,
            activePrimaryExam,
            selectedClass,
            selectedSubject,
            attendanceByStudent,
            scheduleAutoSave,
        ]
    );

    // ── Excel Ctrl+D fill-down handler ──
    const handleFillDown = useCallback(
        (targetStudentId: string, sourceStudentId: string, field: MarkCellField) => {
            if (isPublishedLocked) return;
            if (field === "mct" && (!isCombinedMode || calcConfig.mctMaxMarks <= 0)) return;
            const target = markEntriesRef.current[targetStudentId];
            const source = markEntriesRef.current[sourceStudentId];
            if (!target || !source) return;
            const copiedVal = source[field];
            if (target[field] === copiedVal) return;

            pushUndoSnapshot();
            const nextEntry = { ...target, [field]: copiedVal };
            markEntriesRef.current[targetStudentId] = nextEntry;
            if (field === "mct") {
                dirtyExamsRef.current.add("mct");
                dirtyMctStudentIdsRef.current.add(targetStudentId);
                mctEditVerRef.current.set(targetStudentId, ++editSeqRef.current);
            } else {
                dirtyExamsRef.current.add("primary");
                dirtyPrimaryStudentIdsRef.current.add(targetStudentId);
                primaryEditVerRef.current.set(targetStudentId, ++editSeqRef.current);
            }
            setMarkEntries((curr) => ({ ...curr, [targetStudentId]: nextEntry }));
            setHasUnsaved(true);
            scheduleAutoSave();
        },
        [isPublishedLocked, isCombinedMode, calcConfig.mctMaxMarks, pushUndoSnapshot, scheduleAutoSave]
    );

    // ── Undo / Redo handlers ──
    const handleUndo = useCallback(() => {
        if (isPublishedLocked) return;
        const snapshot = undoStackRef.current.pop();
        if (!snapshot) return;

        redoStackRef.current.push({
            entries: cloneEntries(markEntriesRef.current),
            dirtyExams: Array.from(dirtyExamsRef.current),
        });
        const restoredEntries = cloneEntries(snapshot.entries);
        for (const sid of Object.keys(restoredEntries)) {
            const att = attendanceByStudentRef.current[sid];
            if (att === "absent" || att === "expelled") {
                restoredEntries[sid] = {
                    ...restoredEntries[sid],
                    marks: "",
                    theory: "",
                    mcq: "",
                    practical: "",
                };
            }
        }
        markEntriesRef.current = restoredEntries;
        dirtyExamsRef.current = new Set(
            snapshot.dirtyExams.length > 0
                ? snapshot.dirtyExams
                : isCombinedMode
                    ? ["mct", "primary"]
                    : ["primary"]
        );
        const nextVer = ++editSeqRef.current;
        dirtyMctStudentIdsRef.current = new Set(Object.keys(restoredEntries));
        dirtyPrimaryStudentIdsRef.current = new Set(Object.keys(restoredEntries));
        Object.keys(restoredEntries).forEach((sid) => {
            mctEditVerRef.current.set(sid, nextVer);
            primaryEditVerRef.current.set(sid, nextVer);
        });
        setMarkEntries(restoredEntries);
        setHasUnsaved(true);
        setHistoryCounts({
            undo: undoStackRef.current.length,
            redo: redoStackRef.current.length,
        });
        scheduleAutoSave();
    }, [isPublishedLocked, isCombinedMode, scheduleAutoSave]);

    const handleRedo = useCallback(() => {
        if (isPublishedLocked) return;
        const snapshot = redoStackRef.current.pop();
        if (!snapshot) return;

        undoStackRef.current.push({
            entries: cloneEntries(markEntriesRef.current),
            dirtyExams: Array.from(dirtyExamsRef.current),
        });
        const restoredEntries = cloneEntries(snapshot.entries);
        for (const sid of Object.keys(restoredEntries)) {
            const att = attendanceByStudentRef.current[sid];
            if (att === "absent" || att === "expelled") {
                restoredEntries[sid] = {
                    ...restoredEntries[sid],
                    marks: "",
                    theory: "",
                    mcq: "",
                    practical: "",
                };
            }
        }
        markEntriesRef.current = restoredEntries;
        dirtyExamsRef.current = new Set(
            snapshot.dirtyExams.length > 0
                ? snapshot.dirtyExams
                : isCombinedMode
                    ? ["mct", "primary"]
                    : ["primary"]
        );
        const nextVer = ++editSeqRef.current;
        dirtyMctStudentIdsRef.current = new Set(Object.keys(restoredEntries));
        dirtyPrimaryStudentIdsRef.current = new Set(Object.keys(restoredEntries));
        Object.keys(restoredEntries).forEach((sid) => {
            mctEditVerRef.current.set(sid, nextVer);
            primaryEditVerRef.current.set(sid, nextVer);
        });
        setMarkEntries(restoredEntries);
        setHasUnsaved(true);
        setHistoryCounts({
            undo: undoStackRef.current.length,
            redo: redoStackRef.current.length,
        });
        scheduleAutoSave();
    }, [isPublishedLocked, isCombinedMode, scheduleAutoSave]);

    // ── Multi-cell Excel / Google Sheets paste handler (supports MCT + Semester range paste) ──
    const handleGridPaste = useCallback(
        (
            visibleStudentIds: string[],
            startRow: number,
            startCol: number,
            matrix: string[][]
        ) => {
            if (isPublishedLocked || !visibleStudentIds.length || matrix.length === 0) return;
            const editableCols = buildEditableColumns(calcConfig);
            if (editableCols.length === 0) return;

            const nextEntries = cloneEntries(markEntriesRef.current);
            let updatedCells = 0;
            let clampedMaxCells = 0;
            let clampedMinCells = 0;
            const touchedRoles = new Set<"mct" | "primary">();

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
                if (targetRow < 0 || targetRow >= visibleStudentIds.length) break;
                const studentId = visibleStudentIds[targetRow];
                const prevEntry = nextEntries[studentId];
                if (!prevEntry) continue;
                const attStatus = attendanceByStudentRef.current[studentId];
                const isNotPresent = attStatus === "absent" || attStatus === "expelled";

                const rowValues = matrix[r] || [];
                const patched: MarkEntryData = { ...prevEntry };
                let rowChanged = false;

                for (let c = 0; c < rowValues.length; c++) {
                    const targetCol = startCol + c;
                    if (targetCol < 0 || targetCol >= editableCols.length) break;
                    const colDef = editableCols[targetCol];
                    // Never write primary exam marks over an Absent/Expelled student
                    if (isNotPresent && colDef.examRole !== "mct") continue;
                    const clean = normalizePastedCell(rowValues[c] ?? "");
                    if (clean === "") continue;
                    const num = Number(clean);
                    if (!Number.isFinite(num)) continue;
                    let finalNum = num;
                    if (finalNum < 0) {
                        finalNum = 0;
                        clampedMinCells++;
                    } else if (finalNum > colDef.maxMarks) {
                        finalNum = colDef.maxMarks;
                        clampedMaxCells++;
                    }
                    const finalStr = String(finalNum);
                    if (patched[colDef.field] !== finalStr) {
                        patched[colDef.field] = finalStr;
                        rowChanged = true;
                        updatedCells++;
                        touchedRoles.add(colDef.examRole);
                        if (colDef.examRole === "mct") {
                            dirtyMctStudentIdsRef.current.add(studentId);
                            mctEditVerRef.current.set(studentId, ++editSeqRef.current);
                        } else {
                            dirtyPrimaryStudentIdsRef.current.add(studentId);
                            primaryEditVerRef.current.set(studentId, ++editSeqRef.current);
                        }
                    }
                }
                if (rowChanged) {
                    nextEntries[studentId] = patched;
                }
            }

            if (updatedCells === 0) return;

            pushUndoSnapshot();
            markEntriesRef.current = nextEntries;
            touchedRoles.forEach((role) => dirtyExamsRef.current.add(role));
            setMarkEntries(nextEntries);
            setHasUnsaved(true);
            scheduleAutoSave();

            if (clampedMinCells > 0) {
                toast.warning("Minimum mark is 0. Input clamped to 0.", {
                    id: "marks-min-clamp",
                });
            }
            if (clampedMaxCells > 0) {
                toast.success(
                    `Pasted ${updatedCells} mark(s) (${clampedMaxCells} clamped to max)`
                );
            } else {
                toast.success(`Pasted ${updatedCells} mark(s) from spreadsheet`);
            }
        },
        [isPublishedLocked, calcConfig, pushUndoSnapshot, scheduleAutoSave]
    );

    // Cleanup auto-save timer on unmount
    useEffect(() => {
        return () => {
            if (autoSaveTimerRef.current) {
                clearTimeout(autoSaveTimerRef.current);
            }
        };
    }, []);

    // ── Export current Excel sheet as UTF-8 CSV ──
    const handleExportCsv = useCallback(() => {
        if (!students.length || !currentSubject) return;
        const csv = buildMarksSheetCsv({
            students,
            markEntries: markEntriesRef.current,
            config: calcConfig,
            mctLabel: activeMctExam?.name || "MCT",
            primaryLabel: activePrimaryExam?.name || "Semester",
            attendanceByStudent: attendanceByStudentRef.current,
        });
        const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        const safeSub = currentSubject.name.replace(/[^a-zA-Z0-9_-]+/g, "_");
        const safeExam = (
            isCombinedMode
                ? `Term${activePrimaryExam?.term ?? ""}_MCT_Semester`
                : activePrimaryExam?.name || "Exam"
        ).replace(/[^a-zA-Z0-9_-]+/g, "_");
        a.href = url;
        a.download = `marks_${safeSub}_${safeExam}.csv`;
        a.click();
        URL.revokeObjectURL(url);
        toast.success(`Exported ${students.length} student row(s) to CSV`);
    }, [students, currentSubject, calcConfig, activeMctExam, activePrimaryExam, isCombinedMode]);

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

            const headers = rows[0].map((h: string) =>
                h.replace(/^\uFEFF/, "").toLowerCase().trim()
            );
            const rollIdx = headers.findIndex((h) => h === "roll");
            const colFieldByIndex: Array<{ idx: number; field: MarkCellField }> = [];
            headers.forEach((h, idx) => {
                const field = matchImportedMarkColumn(h);
                if (field) colFieldByIndex.push({ idx, field });
            });

            if (rollIdx < 0) {
                if (!silent) toast.error("Sheet must have a 'roll' column");
                return 0;
            }

            const newEntries = cloneEntries(markEntriesRef.current);
            let matched = 0;
            let touchedMct = false;
            let touchedPrimary = false;

            const maxByField: Record<MarkCellField, number> = {
                mct: calcConfig.mctMaxMarks,
                marks: calcConfig.primaryMaxMarks,
                theory: calcConfig.maxTheory,
                mcq: calcConfig.maxMcq,
                practical: calcConfig.maxPractical,
            };

            for (let i = 1; i < rows.length; i++) {
                const row = rows[i];
                const roll = (row[rollIdx] || "").trim();
                const student = students.find((s) => s.roll === roll);
                if (!student || !newEntries[student.id]) continue;
                const attStatus = attendanceByStudentRef.current[student.id];
                const isNotPresent = attStatus === "absent" || attStatus === "expelled";

                let rowUpdated = false;
                for (const { idx, field } of colFieldByIndex) {
                    let targetField: MarkCellField = field;
                    if (field === "mct" && !isCombinedMode) {
                        if (isSingleMct && !calcConfig.useDetailed) {
                            targetField = "marks";
                        } else {
                            continue;
                        }
                    }
                    if (targetField === "marks" && calcConfig.useDetailed) continue;
                    if (
                        (targetField === "theory" && !calcConfig.showTheory) ||
                        (targetField === "mcq" && !calcConfig.showMcq) ||
                        (targetField === "practical" && !calcConfig.showPractical)
                    ) {
                        continue;
                    }
                    if (isNotPresent && targetField !== "mct") continue;
                    const sanitized = sanitizeImportedMarkValue(
                        row[idx] || "",
                        maxByField[targetField]
                    );
                    if (!sanitized.valid) continue;
                    newEntries[student.id][targetField] = sanitized.value;
                    rowUpdated = true;
                    if (targetField === "mct") {
                        touchedMct = true;
                        dirtyMctStudentIdsRef.current.add(student.id);
                        mctEditVerRef.current.set(student.id, ++editSeqRef.current);
                    } else {
                        touchedPrimary = true;
                        dirtyPrimaryStudentIdsRef.current.add(student.id);
                        primaryEditVerRef.current.set(student.id, ++editSeqRef.current);
                    }
                }
                if (rowUpdated) matched++;
            }

            if (matched > 0) {
                pushUndoSnapshot();
                markEntriesRef.current = newEntries;
                if (touchedMct) dirtyExamsRef.current.add("mct");
                if (touchedPrimary) dirtyExamsRef.current.add("primary");
                setMarkEntries(newEntries);
                setHasUnsaved(true);
            }
            return matched;
        },
        [
            students,
            isCombinedMode,
            isSingleMct,
            calcConfig.useDetailed,
            calcConfig.showTheory,
            calcConfig.showMcq,
            calcConfig.showPractical,
            calcConfig.mctMaxMarks,
            calcConfig.primaryMaxMarks,
            calcConfig.maxTheory,
            calcConfig.maxMcq,
            calcConfig.maxPractical,
            pushUndoSnapshot,
        ]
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
                setManualSaveNeeded(true);
                toast.success("Marks imported from Google Sheets");

                const configExamId = activePrimaryExam?.id || selectedExam;
                const delRes = await supabase
                    .from("sheet_configs")
                    .delete()
                    .eq("type", "marks")
                    .eq("class_id", selectedClass)
                    .eq("section_id", selectedSection)
                    .eq("subject_id", selectedSubject)
                    .eq("exam_id", configExamId);
                if (delRes.error) {
                    console.warn(
                        "[MarksPage] Failed clearing old sheet config:",
                        delRes.error.message
                    );
                }

                const insRes = await supabase.from("sheet_configs").insert({
                    type: "marks",
                    class_id: selectedClass,
                    section_id: selectedSection,
                    subject_id: selectedSubject,
                    exam_id: configExamId,
                    sheet_id: sheetsForm.sheetId,
                    sheet_range: sheetsForm.range,
                });
                if (insRes.error) {
                    console.warn(
                        "[MarksPage] Failed saving sheet config:",
                        insRes.error.message
                    );
                }

                setImportDialogOpen(false);
            }
        } catch (err: unknown) {
            toast.error(
                err instanceof Error ? err.message : "Failed to fetch Google Sheets data"
            );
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
        activePrimaryExam,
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
            if (isPublishedLocked) return;
            setSyncStatus("syncing");
            try {
                const matched = await fetchSheetData(sheetsForm.sheetId, sheetsForm.range, true);
                setLastSyncTime(new Date());
                setSyncStatus("idle");
                if (matched > 0) {
                    scheduleAutoSave();
                }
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
        isPublishedLocked,
        scheduleAutoSave,
    ]);

    // Warn before closing/reloading browser tab with unsaved marks
    useEffect(() => {
        if (!hasUnsaved) return;
        const handleBeforeUnload = (e: BeforeUnloadEvent) => {
            e.preventDefault();
            e.returnValue = "";
        };
        window.addEventListener("beforeunload", handleBeforeUnload);
        return () => window.removeEventListener("beforeunload", handleBeforeUnload);
    }, [hasUnsaved]);

    // Reset sync & save error state on selection change
    useEffect(() => {
        setAutoSyncEnabled(false);
        setSheetsForm({ sheetId: "", range: "" });
        setSaveError(null);
        setManualSaveNeeded(false);
    }, [selectedClass, selectedSection, selectedSubject, selectedExam]);

    // Auto-fill sheets form from saved config
    useEffect(() => {
        const configExamId = activePrimaryExam?.id || selectedExam;
        if (!selectedClass || !selectedSection || !selectedSubject || !configExamId || !loaded)
            return;
        (async () => {
            try {
                const { data: config, error: cfgErr } = await supabase
                    .from("sheet_configs")
                    .select(SHEET_CONFIG_COLUMNS)
                    .eq("type", "marks")
                    .eq("class_id", selectedClass)
                    .eq("section_id", selectedSection)
                    .eq("subject_id", selectedSubject)
                    .eq("exam_id", configExamId)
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
                        console.warn(
                            "[MarksPage] Fallback sheet config fetch failed:",
                            anyErr.message
                        );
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
    }, [selectedClass, selectedSection, selectedSubject, activePrimaryExam?.id, selectedExam, loaded]);

    /** Handle import from CSV dialog with digit normalization & max-mark clamping */
    const handleImport = useCallback(
        (updates: Record<string, Partial<MarkEntryData>>) => {
            const newEntries = cloneEntries(markEntriesRef.current);
            let touchedMct = false;
            let touchedPrimary = false;
            let clampedCount = 0;

            const maxByField: Record<MarkCellField, number> = {
                mct: calcConfig.mctMaxMarks,
                marks: calcConfig.primaryMaxMarks,
                theory: calcConfig.maxTheory,
                mcq: calcConfig.maxMcq,
                practical: calcConfig.maxPractical,
            };

            const editableFields: MarkCellField[] = [
                "mct",
                "marks",
                "theory",
                "mcq",
                "practical",
            ];

            for (const [studentId, fields] of Object.entries(updates)) {
                const target = newEntries[studentId];
                if (!target) continue;
                const attStatus = attendanceByStudentRef.current[studentId];
                const isNotPresent = attStatus === "absent" || attStatus === "expelled";

                const patched: MarkEntryData = { ...target };
                for (const field of editableFields) {
                    const rawVal = fields[field];
                    if (rawVal === undefined) continue;
                    if (field === "mct" && !isCombinedMode) continue;
                    if (field === "marks" && calcConfig.useDetailed) continue;
                    if (field === "theory" && !calcConfig.showTheory) continue;
                    if (field === "mcq" && !calcConfig.showMcq) continue;
                    if (field === "practical" && !calcConfig.showPractical) continue;
                    if (isNotPresent && field !== "mct") continue;
                    const sanitized = sanitizeImportedMarkValue(rawVal, maxByField[field]);
                    if (!sanitized.valid) continue;
                    if (sanitized.clampedMax || sanitized.clampedMin) clampedCount++;
                    patched[field] = sanitized.value;
                    if (field === "mct") {
                        touchedMct = true;
                        dirtyMctStudentIdsRef.current.add(studentId);
                        mctEditVerRef.current.set(studentId, ++editSeqRef.current);
                    } else {
                        touchedPrimary = true;
                        dirtyPrimaryStudentIdsRef.current.add(studentId);
                        primaryEditVerRef.current.set(studentId, ++editSeqRef.current);
                    }
                }
                newEntries[studentId] = patched;
            }

            if (!touchedMct && !touchedPrimary) return;

            pushUndoSnapshot();
            markEntriesRef.current = newEntries;
            if (touchedMct) dirtyExamsRef.current.add("mct");
            if (touchedPrimary) dirtyExamsRef.current.add("primary");
            setMarkEntries(newEntries);
            setHasUnsaved(true);
            setManualSaveNeeded(true);
            if (clampedCount > 0) {
                toast.warning(
                    `${clampedCount} imported mark(s) were clamped to the configured maximum/minimum.`
                );
            }
        },
        [
            isCombinedMode,
            calcConfig.useDetailed,
            calcConfig.showTheory,
            calcConfig.showMcq,
            calcConfig.showPractical,
            calcConfig.mctMaxMarks,
            calcConfig.primaryMaxMarks,
            calcConfig.maxTheory,
            calcConfig.maxMcq,
            calcConfig.maxPractical,
            pushUndoSnapshot,
        ]
    );

    /** Toggle auto-sync with config persistence */
    const handleToggleAutoSync = useCallback(async () => {
        const configExamId = activePrimaryExam?.id || selectedExam;
        if (!autoSyncEnabled) {
            if (!sheetsForm.sheetId || !sheetsForm.range) {
                toast.error("Sheet ID and range are required for sync");
                return;
            }
            const delRes = await supabase
                .from("sheet_configs")
                .delete()
                .eq("type", "marks")
                .eq("class_id", selectedClass)
                .eq("section_id", selectedSection)
                .eq("subject_id", selectedSubject)
                .eq("exam_id", configExamId);
            if (delRes.error) {
                toast.error(`Failed updating sync config: ${delRes.error.message}`);
                return;
            }
            const insRes = await supabase.from("sheet_configs").insert({
                type: "marks",
                class_id: selectedClass,
                section_id: selectedSection,
                subject_id: selectedSubject,
                exam_id: configExamId,
                sheet_id: sheetsForm.sheetId,
                sheet_range: sheetsForm.range,
            });
            if (insRes.error) {
                toast.error(`Failed saving sync config: ${insRes.error.message}`);
                return;
            }
            setAutoSyncEnabled(true);
            setImportDialogOpen(false);
            toast.success("Auto-sync started");
        } else {
            setAutoSyncEnabled(false);
            toast.info("Auto-sync stopped");
        }
    }, [
        autoSyncEnabled,
        sheetsForm,
        supabase,
        selectedClass,
        selectedSection,
        selectedSubject,
        selectedExam,
        activePrimaryExam,
    ]);

    /** Flush any pending auto-save before changing filters so edits are never silently lost */
    const flushBeforeSwitch = useCallback(
        async (applySwitch: () => void) => {
            if (!isPublishedLocked && (hasUnsaved || autoSaveTimerRef.current !== null)) {
                const savedOk = await handleSave(true);
                if (!savedOk) return;
            }
            applySwitch();
        },
        [isPublishedLocked, hasUnsaved, handleSave]
    );

    const handleClassChangeSafe = useCallback(
        (nextClassId: string) => {
            if (nextClassId === selectedClass) return;
            void flushBeforeSwitch(() => setSelectedClass(nextClassId));
        },
        [selectedClass, flushBeforeSwitch]
    );

    const handleSectionChangeSafe = useCallback(
        (nextSectionId: string) => {
            if (nextSectionId === selectedSection) return;
            void flushBeforeSwitch(() => setSelectedSection(nextSectionId));
        },
        [selectedSection, flushBeforeSwitch]
    );

    const handleSubjectChangeSafe = useCallback(
        (nextSubjectId: string) => {
            if (nextSubjectId === selectedSubject) return;
            void flushBeforeSwitch(() => setSelectedSubject(nextSubjectId));
        },
        [selectedSubject, flushBeforeSwitch]
    );

    const handleAcademicYearChangeSafe = useCallback(
        (nextYear: string) => {
            if (nextYear === academicYear) return;
            void flushBeforeSwitch(() => setAcademicYear(nextYear));
        },
        [academicYear, flushBeforeSwitch]
    );

    /** Handle exam change — flush pending marks and preserve subject if valid across paired term */
    const handleExamChange = useCallback(
        (nextExamId: string) => {
            if (nextExamId === selectedExam) return;
            void flushBeforeSwitch(() => {
                setSelectedExam(nextExamId);
                selectedExamRef.current = nextExamId;
                const pair = resolvePairedTermExams(exams, nextExamId);
                const examIds = pair.hasPairedTerm
                    ? [pair.semesterExam!.id, pair.mctExam!.id]
                    : [nextExamId];
                const nextSubjects = getAvailableSubjects(subjects, examIds, examSubjectConfigs);
                setSelectedSubject((prevSub) => {
                    if (prevSub && nextSubjects.some((s) => s.id === prevSub)) return prevSub;
                    return nextSubjects[0]?.id ?? "";
                });
            });
        },
        [selectedExam, flushBeforeSwitch, exams, subjects, examSubjectConfigs]
    );

    /** Flush unsaved marks before toggling Combined / Single sheet mode */
    const handleSheetModeChange = useCallback(
        async (nextMode: "combined" | "single") => {
            if (nextMode === sheetMode) return;
            if (hasUnsaved || autoSaveTimerRef.current !== null) {
                const savedOk = await handleSave(false);
                if (!savedOk) return;
            }
            setSheetMode(nextMode);
        },
        [sheetMode, hasUnsaved, handleSave]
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

    const handleToggleAttendanceSync = useCallback(
        (sid: string) => {
            void handleToggleAttendance(sid);
        },
        [handleToggleAttendance]
    );

    const handleSheetModeChangeSync = useCallback(
        (m: "combined" | "single") => {
            void handleSheetModeChange(m);
        },
        [handleSheetModeChange]
    );

    const handleSaveClick = useCallback(() => {
        void handleSave(false);
    }, [handleSave]);

    const handleNextSubjectClick = useCallback(() => {
        void handleNextSubject();
    }, [handleNextSubject]);

    const showManualSaveBar =
        loaded &&
        students.length > 0 &&
        !isPublishedLocked &&
        !saving &&
        !autoSaving &&
        (Boolean(saveError) || (hasUnsaved && manualSaveNeeded));

    // ── Render ──
    return (
        <div className="space-y-5 sm:space-y-6 min-w-0 max-w-full">
            {/* ── Page Header ── */}
            <PageHeader
                icon={PenLine}
                title={ROUTE_TERMINOLOGY["/marks"].title}
                actions={
                    <div className="flex items-center gap-2 flex-wrap">
                        {lastSyncTime && (
                            <span className="text-muted-foreground text-xs font-medium">
                                Synced: {lastSyncTime.toLocaleTimeString()}
                            </span>
                        )}
                        <Button
                            type="button"
                            variant="outline"
                            className="border-border-strong text-foreground"
                            onClick={handleExportCsv}
                            disabled={!loaded || students.length === 0}
                        >
                            <Download size={16} strokeWidth={1.75} className="mr-1.5" />
                            Export CSV
                        </Button>
                        <Button
                            type="button"
                            variant="outline"
                            className="border-border-strong text-foreground"
                            onClick={() => setImportDialogOpen(true)}
                            disabled={!loaded || isPublishedLocked}
                        >
                            <Upload size={16} strokeWidth={1.75} className="mr-1.5" />
                            Import
                        </Button>
                    </div>
                }
            />

            {/* ── Published Exam Lock Banner ── */}
            {isAnyActiveExamPublished && (
                <div
                    role="status"
                    className={`rounded-2xl border px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${isPublishedLocked
                        ? "border-[var(--warning-border)] bg-[var(--warning-bg)] text-[var(--warning-text)]"
                        : "border-primary/30 bg-[var(--accent)]/60 text-foreground"
                        }`}
                >
                    <div className="flex items-start sm:items-center gap-2.5 text-[13.5px]">
                        {isPublishedLocked ? (
                            <Lock className="size-4 shrink-0 mt-0.5 sm:mt-0" strokeWidth={1.75} />
                        ) : (
                            <Unlock className="size-4 shrink-0 text-primary mt-0.5 sm:mt-0" strokeWidth={1.75} />
                        )}
                        <span>
                            {isPublishedLocked ? (
                                <>
                                    <strong>Results published — marks entry is locked.</strong>{" "}
                                    {canUnlockPublished
                                        ? "Unlock for paper recheck if you need to amend marks, then recompute results."
                                        : "Contact an administrator or exam controller to amend published marks."}
                                </>
                            ) : (
                                <>
                                    <strong>Recheck override active.</strong> Edits to this published examination will save immediately. Remember to recompute and re-publish results afterward.
                                </>
                            )}
                        </span>
                    </div>
                    {canUnlockPublished && activeLockKey && (
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => {
                                setUnlockedExamIds((prev) => ({
                                    ...prev,
                                    [activeLockKey]: !prev[activeLockKey],
                                }));
                            }}
                            className="shrink-0 h-9 border-border-strong bg-card text-foreground"
                        >
                            {isPublishedLocked ? (
                                <>
                                    <Unlock className="size-3.5 mr-1.5" />
                                    Unlock for recheck
                                </>
                            ) : (
                                <>
                                    <Lock className="size-3.5 mr-1.5" />
                                    Re-lock sheet
                                </>
                            )}
                        </Button>
                    )}
                </div>
            )}

            {/* ── Error + Retry Banner ── */}
            {loadError && (
                <div
                    role="alert"
                    className="rounded-2xl border border-destructive/30 bg-destructive/5 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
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
                isCombinedMode={isCombinedMode}
                isSingleMct={isSingleMct}
                useDetailed={calcConfig.useDetailed}
                showTheory={calcConfig.showTheory}
                showMcq={calcConfig.showMcq}
                showPractical={calcConfig.showPractical}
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
                    subjectCompletionById={subjectCompletionById}
                    selectedClass={selectedClass}
                    selectedSection={selectedSection}
                    selectedSubject={selectedSubject}
                    selectedExam={selectedExam}
                    academicYear={academicYear}
                    onClassChange={handleClassChangeSafe}
                    onSectionChange={handleSectionChangeSafe}
                    onSubjectChange={handleSubjectChangeSafe}
                    onExamChange={handleExamChange}
                    onAcademicYearChange={handleAcademicYearChangeSafe}
                />
            </div>

            {/* ── Defensive Academic Year Fallback Notice ── */}
            {loaded &&
                !isFetchingMarks &&
                students.length > 0 &&
                academicYear !== "all" &&
                loadedMarksCount === 0 && (
                    <div className="rounded-2xl bg-surface-sunken border border-border px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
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
                                View all sessions
                            </Button>
                        </div>
                    </div>
                )}

            {/* ── Empty states / Loading / Excel Sheet ── */}
            {isFetchingMarks ? (
                <TableSkeleton rows={8} columns={isCombinedMode ? 7 : calcConfig.useDetailed ? 7 : 5} />
            ) : !loaded ? (
                <EmptyState
                    icon={PenLine}
                    title="Select filters above"
                    description="Pick a class, section, exam, and subject to open the marks sheet."
                />
            ) : loaded && students.length === 0 ? (
                <EmptyState
                    icon={AlertCircle}
                    title="No students found"
                    description="No enrolled students match the selected class, section, and subject group."
                />
            ) : (
                loaded &&
                students.length > 0 &&
                currentSubject && (
                    <Card className="bg-card border border-border overflow-hidden min-w-0 max-w-full">
                        <MarksToolbar
                            subjectName={currentSubject.name}
                            examName={activePrimaryExam?.name || ""}
                            hasPairedTerm={hasPairedTermForSubject}
                            sheetMode={sheetMode}
                            onSheetModeChange={handleSheetModeChangeSync}
                            mctExamName={activeMctExam?.name}
                            semesterExamName={activePrimaryExam?.name}
                            mctWeightPercent={calcConfig.mctWeightPercent}
                            primaryWeightPercent={calcConfig.primaryWeightPercent}
                            evaluatedFullMarks={calcConfig.evaluatedFullMarks}
                            evaluatedPassMarks={calcConfig.evaluatedPassMarks}
                            studentCount={students.length}
                            enteredCount={enteredCount}
                            saving={saving}
                            autoSaving={autoSaving}
                            hasErrors={calcConfig.evaluatedFullMarks <= 0}
                            hasUnsaved={hasUnsaved}
                            hasSaved={hasSavedOnce}
                            saveError={Boolean(saveError)}
                            hideSaveButton={showManualSaveBar}
                            hasNextSubject={Boolean(nextSubject)}
                            nextSubjectName={nextSubject?.name}
                            readOnly={isPublishedLocked}
                            onSave={handleSaveClick}
                            onNextSubject={handleNextSubjectClick}
                        />

                        {calcConfig.evaluatedFullMarks <= 0 && (
                            <div
                                role="alert"
                                className="mx-4 sm:mx-5 mt-3 rounded-lg border border-[var(--warning-border)] bg-[var(--warning-bg)] px-3.5 py-2.5 flex items-center gap-2 text-xs text-[var(--warning-text)]"
                            >
                                <AlertCircle className="h-4 w-4 shrink-0" />
                                <span>
                                    Full marks is 0 for {currentSubject.name}. Set full marks in
                                    Examinations &gt; Subjects &amp; marks first.
                                </span>
                            </div>
                        )}

                        <MarksTable
                            key={`${selectedClass}-${selectedSection}-${selectedSubject}-${selectedExam}-${sheetMode}`}
                            students={students}
                            markEntries={markEntries}
                            calcConfig={calcConfig}
                            mctExamLabel={activeMctExam?.name || "MCT"}
                            primaryExamLabel={activePrimaryExam?.name || "Semester"}
                            onCellCommit={handleCellCommit}
                            onGridPaste={handleGridPaste}
                            onFillDown={handleFillDown}
                            canUndo={historyCounts.undo > 0}
                            canRedo={historyCounts.redo > 0}
                            onUndo={handleUndo}
                            onRedo={handleRedo}
                            readOnly={isPublishedLocked}
                            attendanceByStudent={attendanceByStudent}
                            onToggleAttendance={handleToggleAttendanceSync}
                        />
                    </Card>
                )
            )}

            <SaveChangesBar
                show={showManualSaveBar}
                saving={saving || autoSaving}
                label={saveError ? "Marks could not be saved" : "Imported marks ready to save"}
                saveLabel={saveError ? "Retry save" : "Save marks"}
                onSave={handleSaveClick}
            />
        </div>
    );
}
