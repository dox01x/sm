"use client";

import dynamic from "next/dynamic";
import { useEffect, useState, useMemo, useCallback, useRef } from "react";
import Link from "next/link";
import type { PostgrestError } from "@supabase/supabase-js";
import { useDebounce } from "@/lib/hooks/use-debounce";
import { useUrlTab } from "@/lib/hooks/use-url-tab";
import { fetchAllPages } from "@/lib/supabase/fetch-all";
import {
  filterDisplayClasses,
  deduplicateGradingRules,
  isBoardEvaluationClass,
  compareStudentRoll,
} from "@/lib/class-normalization";
import { EXAM_SUBJECT_CONFIG_COLUMNS, EXAM_SUBJECT_CONFIG_LEGACY_COLUMNS } from "@/lib/supabase/select-columns";
import { ROUTE_TERMINOLOGY } from "@/config/terminology";
import { Skeleton } from "@/components/ui/skeleton";
import {
  ArrowLeft,
  BarChart2,
  AlertCircle,
  Users,
  BookOpen,
  Printer,
  Download,
  Search,
  Info,
  UserX,
  GraduationCap,
  ChevronDown,
  FileText,
  RotateCw,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { csvRow } from "@/lib/csv";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { VercelTabs } from "@/components/ui/vercel-tabs";
import { SegmentedControl } from "@/components/ui/segmented-control";
import {
  SURFACE_MASTHEAD_ICON,
  SURFACE_MASTHEAD_OUTLINE,
  SURFACE_MASTHEAD_PRIMARY,
  SURFACE_MASTHEAD_SELECT,
} from "@/components/ui/surface";
import { cn } from "@/lib/utils";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { PageHeader } from "@/components/layout/page-header";
import { createClient } from "@/lib/supabase/client";
import { printHtml } from "@/lib/print-utils";
import {
  calculateBoardStandardSemesterSummary,
  calculateSubjectGrade,
  DEFAULT_BOARD_SUBJECT_PAIRS,
  evaluateBoardComponentPass,
  getGradeFromGpa,
  resolveEffectiveExamComponents,
  resolveEffectiveExamSubjectMarks,
  type StudentSubjectCalculation,
  type SubjectPairConfig,
} from "@/lib/academic-calculator";
import type { PrintReportMeta } from "@/lib/results-report-template";
import {
  computeComprehensiveAnalytics,
  computeLongitudinalGrowth,
  type StudentEvaluatedRecord,
  type LongitudinalGrowthAnalytics,
} from "@/features/reports/analytics/results-analytics-engine";

function AnalyticsTabSkeleton() {
  return <Skeleton className="h-80 w-full rounded-lg" />;
}

const GpaDistributionTab = dynamic(
  () => import("./_components/GpaDistributionTab").then((m) => m.GpaDistributionTab),
  { loading: () => <AnalyticsTabSkeleton />, ssr: false }
);
const BorderlineRadarTab = dynamic(
  () => import("./_components/BorderlineRadarTab").then((m) => m.BorderlineRadarTab),
  { loading: () => <AnalyticsTabSkeleton />, ssr: false }
);
const SectionBenchmarkTab = dynamic(
  () => import("./_components/SectionBenchmarkTab").then((m) => m.SectionBenchmarkTab),
  { loading: () => <AnalyticsTabSkeleton />, ssr: false }
);
const ComponentGapTab = dynamic(
  () => import("./_components/ComponentGapTab").then((m) => m.ComponentGapTab),
  { loading: () => <AnalyticsTabSkeleton />, ssr: false }
);
const MeritExcellenceTab = dynamic(
  () => import("./_components/MeritExcellenceTab").then((m) => m.MeritExcellenceTab),
  { loading: () => <AnalyticsTabSkeleton />, ssr: false }
);
const LongitudinalGrowthTab = dynamic(
  () => import("./_components/LongitudinalGrowthTab").then((m) => m.LongitudinalGrowthTab),
  { loading: () => <AnalyticsTabSkeleton />, ssr: false }
);
import {
  getCachedClasses,
  getCachedExams,
  getCachedSections,
  getCachedSchoolInfo,
  getCachedGradingRules,
  getCachedExamConfigs,
} from "@/lib/cache/master-data-cache";
import type { Class, Exam, Section, GradingRule, SchoolInfo, ExamSubjectConfig, Subject, Student, Mark } from "@/lib/database.types";
import { toast } from "sonner";

interface FailedStudentRecord {
  id: string;
  name: string;
  roll: string;
  sectionName: string;
  marksObtained: number;
  fullMarks: number;
  percentage: number;
  grade: string;
  gradePoint: number;
  mctMarks?: number;
  semesterMarks?: number;
}

interface SubjectFailureStat {
  subjectId: string;
  subjectName: string;
  subjectCode: string;
  fullMarks: number;
  isOptional: boolean;
  totalAppeared: number;
  passedCount: number;
  failedCount: number;
  failureRate: number;
  passRate: number;
  averageMarks: number;
  highestMarks: number;
  lowestMarks: number;
  failedStudents: FailedStudentRecord[];
}

interface StudentFailureSummary {
  studentId: string;
  name: string;
  roll: string;
  sectionName: string;
  totalSubjectsAssessed: number;
  passedCount: number;
  failedCount: number;
  failedMandatoryCount: number;
  failedOptionalCount: number;
  failedSubjects: { name: string; isOptional: boolean }[];
  totalMarks: number;
  totalFullMarks: number;
  percentage: number;
  mctTotal?: number;
  semesterTotal?: number;
  status: "PASSED" | "FAILED" | "UNASSESSED";
}

interface ClassFailureOverview {
  totalStudents: number;
  totalAssessed: number;
  totalSubjects: number;
  passedAllCount: number;
  passedAllPercentage: number;
  failedAnyCount: number;
  failedAnyPercentage: number;
  overallPassedCount: number;
  overallPassedPercentage: number;
  overallFailedCount: number;
  overallFailedPercentage: number;
  mostFailedSubject: SubjectFailureStat | null;
  isCombinedEvaluation: boolean;
  mctExamName?: string;
  semesterExamName?: string;
  termNumber?: number | null;
}

interface MarkQueryRow {
  id: string;
  student_id: string;
  subject_id: string;
  exam_id: string;
  academic_year: string;
  theory: number | null;
  mcq: number | null;
  practical: number | null;
  total: number;
}

interface StudentCohortRow {
  id: string;
  name: string;
  roll: string;
  class_id: string;
  section_id: string | null;
  group_name: string | null;
  gender: string;
}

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

export default function ResultsReportsPage() {
  const [classes, setClasses] = useState<Class[]>([]);
  const [sections, setSections] = useState<Section[]>([]);
  const [exams, setExams] = useState<Exam[]>([]);
  const [gradingRules, setGradingRules] = useState<GradingRule[]>([]);
  const [schoolInfo, setSchoolInfo] = useState<SchoolInfo | null>(null);

  const [selectedClass, setSelectedClass] = useState<string>("");
  const [selectedSection, setSelectedSection] = useState<string>("all");
  const [selectedExam, setSelectedExam] = useState<string>("");
  const [selectedAcademicYear, setSelectedAcademicYear] = useState<string>(
    new Date().getFullYear().toString()
  );
  const [analyzedAcademicYear, setAnalyzedAcademicYear] = useState<string>("");
  const [sectionsLoadedForClass, setSectionsLoadedForClass] = useState<string>("");
  const deepLinkRef = useRef<{ examId: string | null; classId: string | null; sectionId: string | null }>({
    examId: null,
    classId: null,
    sectionId: null,
  });
  const lastAutoAnalyzeKeyRef = useRef<string>("");

  const [examSubjectConfigs, setExamSubjectConfigs] = useState<ExamSubjectConfig[]>([]);

  const [loadingMaster, setLoadingMaster] = useState(true);
  const [analyzing, setAnalyzing] = useState(false);
  const [analyzed, setAnalyzed] = useState(false);

  const [subjectStats, setSubjectStats] = useState<SubjectFailureStat[]>([]);
  const [studentFailureList, setStudentFailureList] = useState<StudentFailureSummary[]>([]);
  const [classOverview, setClassOverview] = useState<ClassFailureOverview | null>(null);
  const [activeSubjects, setActiveSubjects] = useState<Subject[]>([]);
  const [allClassSubjects, setAllClassSubjects] = useState<Subject[]>([]);
  const [comprehensiveAnalytics, setComprehensiveAnalytics] = useState<ReturnType<typeof computeComprehensiveAnalytics> | null>(null);
  const [evaluatedStudentsState, setEvaluatedStudentsState] = useState<StudentEvaluatedRecord[]>([]);
  const [comparativeExamId, setComparativeExamId] = useState<string>("");
  const [longitudinalGrowth, setLongitudinalGrowth] = useState<LongitudinalGrowthAnalytics | null>(null);
  const [computingLongitudinal, setComputingLongitudinal] = useState<boolean>(false);

  const [urlTab, setUrlTab] = useUrlTab(
    ["overview", "students", "grades", "benchmarks", "distribution", "radar", "benchmark", "component", "merit", "growth"] as const,
    "overview"
  );
  const [studentsSubView, setStudentsSubView] = useState<"roster" | "radar">("roster");
  const [gradesSubView, setGradesSubView] = useState<"distribution" | "component">("distribution");
  const [benchmarksSubView, setBenchmarksSubView] = useState<"benchmark" | "merit">("benchmark");

  const activeTab: "overview" | "students" | "grades" | "benchmarks" | "growth" =
    urlTab === "radar"
      ? "students"
      : urlTab === "distribution" || urlTab === "component"
        ? "grades"
        : urlTab === "benchmark" || urlTab === "merit"
          ? "benchmarks"
          : urlTab;

  useEffect(() => {
    if (urlTab === "radar") setStudentsSubView("radar");
    else if (urlTab === "distribution") setGradesSubView("distribution");
    else if (urlTab === "component") setGradesSubView("component");
    else if (urlTab === "benchmark") setBenchmarksSubView("benchmark");
    else if (urlTab === "merit") setBenchmarksSubView("merit");
  }, [urlTab]);

  const setActiveTab = useCallback(
    (next: "overview" | "students" | "grades" | "benchmarks" | "growth") => {
      setUrlTab(next);
    },
    [setUrlTab]
  );
  const [subjectSearchQuery, setSubjectSearchQuery] = useState("");
  const [studentSearchQuery, setStudentSearchQuery] = useState("");
  const debouncedSubjectSearch = useDebounce(subjectSearchQuery, 300);
  const debouncedStudentSearch = useDebounce(studentSearchQuery, 300);
  const [studentFilter, setStudentFilter] = useState<"all" | "failed" | "passed">("all");
  const [studentPage, setStudentPage] = useState(1);
  const [inspectingSubject, setInspectingSubject] = useState<SubjectFailureStat | null>(null);

  const supabase = useMemo(() => createClient(), []);

  const selectedExamObj = useMemo(
    () => exams.find((e) => e.id === selectedExam) || null,
    [exams, selectedExam]
  );

  const isSemester = selectedExamObj?.exam_type === "semester";
  const pairedMctExam = useMemo(() => {
    if (!isSemester || !selectedExamObj?.term) return null;
    return (
      exams.find(
        (e) => e.exam_type === "mct" && e.term === selectedExamObj.term
      ) || null
    );
  }, [isSemester, selectedExamObj, exams]);

  const isBoardStandardForExam = useCallback(
    (targetExamId: string): boolean => {
      if (!schoolInfo || schoolInfo.board_evaluation_mode !== "board_standard") return false;
      const currentCls = classes.find((c) => c.id === selectedClass);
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
    if (!selectedExam) return false;
    return isBoardStandardForExam(selectedExam);
  }, [selectedExam, isBoardStandardForExam]);

  const academicYearOptions = useMemo(() => {
    const current = new Date().getFullYear();
    return [
      (current + 1).toString(),
      current.toString(),
      (current - 1).toString(),
      (current - 2).toString(),
    ];
  }, []);

  // Load master dropdown data on mount
  useEffect(() => {
    let cancelled = false;
    async function loadMaster() {
      try {
        setLoadingMaster(true);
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
        if (cancelled) return;
        const classCountMap = new Map<string, number>();
        for (const row of studentCountRes.data ?? []) {
          if (row.class_id) {
            classCountMap.set(row.class_id, (classCountMap.get(row.class_id) ?? 0) + 1);
          }
        }
        const filteredClasses = filterDisplayClasses(cData || [], classCountMap);
        const examRows = eData || [];
        setClasses(filteredClasses);
        setExams(examRows);
        setGradingRules(
          deduplicateGradingRules(
            (gData || []) as unknown as Array<GradingRule & { marks_category: string }>
          ) as unknown as GradingRule[]
        );
        setExamSubjectConfigs(cfgData || []);
        if (sData) {
          setSchoolInfo(sData);
          if (sData.current_academic_year) {
            setSelectedAcademicYear(sData.current_academic_year);
          }
        }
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
          deepLinkRef.current.examId && examRows.some((e) => e.id === deepLinkRef.current.examId)
            ? deepLinkRef.current.examId
            : (examRows[0]?.id ?? "");
        deepLinkRef.current.examId = null;
        if (targetExamId) {
          setSelectedExam((prev) => prev || targetExamId);
        }
      } catch (err) {
        console.error("Failed loading master data:", err);
      } finally {
        if (!cancelled) setLoadingMaster(false);
      }
    }
    loadMaster();
    return () => {
      cancelled = true;
    };
  }, [supabase]);

  // Load sections when class changes
  useEffect(() => {
    if (!selectedClass) {
      setSections([]);
      setSelectedSection("all");
      setSectionsLoadedForClass("");
      return;
    }
    let cancelled = false;
    async function loadSections() {
      try {
        const secData = await getCachedSections(selectedClass);
        if (!cancelled) {
          const secs = secData || [];
          setSections(secs);
          const paramSecId = deepLinkRef.current.sectionId;
          deepLinkRef.current.sectionId = null;
          if (paramSecId && (paramSecId === "all" || secs.some((s) => s.id === paramSecId))) {
            setSelectedSection(paramSecId);
          } else {
            setSelectedSection("all");
          }
          setSectionsLoadedForClass(selectedClass);
        }
      } catch (err) {
        console.error("Failed loading sections:", err);
      }
    }
    loadSections();
    return () => {
      cancelled = true;
    };
  }, [selectedClass]);

  const fetchMarksForCohort = useCallback(
    async (
      examIds: string[],
      studentIds: string[],
      yearFilter: string | null
    ): Promise<MarkQueryRow[]> => {
      if (examIds.length === 0 || studentIds.length === 0) return [];
      const allRows: MarkQueryRow[] = [];
      for (let i = 0; i < studentIds.length; i += STUDENT_CHUNK_SIZE) {
        const idChunk = studentIds.slice(i, i + STUDENT_CHUNK_SIZE);
        const { data, error } = await fetchAllPages<MarkQueryRow>((from, to) => {
          let q = supabase
            .from("marks")
            .select("id, student_id, subject_id, exam_id, academic_year, theory, mcq, practical, total")
            .in("exam_id", examIds)
            .in("student_id", idChunk)
            .order("id", { ascending: true })
            .range(from, to);
          if (yearFilter && yearFilter !== "all") {
            q = q.eq("academic_year", yearFilter);
          }
          return q as unknown as PromiseLike<{
            data: MarkQueryRow[] | null;
            error: PostgrestError | null;
          }>;
        });
        if (error) throw error;
        if (data) allRows.push(...data);
      }
      if (!yearFilter || yearFilter === "all") {
        allRows.sort((a, b) => (b.academic_year || "").localeCompare(a.academic_year || ""));
      }
      return allRows;
    },
    [supabase]
  );

  const analyzeSeqRef = useRef(0);
  const analyzeAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      analyzeAbortRef.current?.abort();
    };
  }, []);

  // Run analytical calculation for selected class & exam
  const handleAnalyze = useCallback(async (silent = false) => {
    if (!selectedClass || !selectedExam) {
      if (!silent) toast.error("Please select both a class and an examination.");
      return;
    }
    analyzeAbortRef.current?.abort();
    const controller = new AbortController();
    analyzeAbortRef.current = controller;
    const reqSeq = ++analyzeSeqRef.current;
    lastAutoAnalyzeKeyRef.current = `${selectedClass}|${selectedSection}|${selectedExam}|${selectedAcademicYear}`;

    const isStale = () => controller.signal.aborted || analyzeSeqRef.current !== reqSeq;

    try {
      setAnalyzing(true);
      setAnalyzed(false);

      // 1. Fetch enrolled students in the selected class/section (paginated)
      const { data: studentsData, error: stErr } = await fetchAllPages<StudentCohortRow>((from, to) => {
        let studentQuery = supabase
          .from("students")
          .select("id, name, roll, class_id, section_id, group_name, gender")
          .eq("class_id", selectedClass)
          .order("id", { ascending: true })
          .range(from, to);

        if (selectedSection && selectedSection !== "all") {
          studentQuery = studentQuery.eq("section_id", selectedSection);
        }

        return studentQuery as unknown as PromiseLike<{
          data: StudentCohortRow[] | null;
          error: PostgrestError | null;
        }>;
      });
      if (stErr) throw stErr;
      if (isStale()) return;

      const students = studentsData || [];
      students.sort((a, b) => compareStudentRoll(a.roll, b.roll));

      if (students.length === 0) {
        toast.info("No students found.");
        setSubjectStats([]);
        setStudentFailureList([]);
        setClassOverview(null);
        setComprehensiveAnalytics(null);
        setEvaluatedStudentsState([]);
        setAnalyzed(true);
        return;
      }

      // 2. Fetch subjects for this class and fresh exam_subject_config rows for target exam(s)
      const isCombined = isSemester && Boolean(pairedMctExam);
      const targetExamIds = isCombined && pairedMctExam ? [selectedExam, pairedMctExam.id] : [selectedExam];

      const [{ data: subjectsData, error: subErr }, { data: freshConfigsData, error: cfgErr }] = await Promise.all([
        supabase
          .from("subjects")
          .select("id, name, full_marks, pass_marks, has_theory, has_mcq, has_practical, theory_marks, mcq_marks, practical_marks, is_optional, class_id, group_name")
          .eq("class_id", selectedClass)
          .order("name"),
        (async () => {
          const primary = await supabase
            .from("exam_subject_config")
            .select(EXAM_SUBJECT_CONFIG_COLUMNS)
            .in("exam_id", targetExamIds);
          if (!primary.error) return primary;
          return supabase
            .from("exam_subject_config")
            .select(EXAM_SUBJECT_CONFIG_LEGACY_COLUMNS)
            .in("exam_id", targetExamIds);
        })(),
      ]);
      if (subErr) throw subErr;
      if (cfgErr) throw cfgErr;
      if (isStale()) return;

      const freshExamConfigs =
        freshConfigsData && freshConfigsData.length > 0
          ? (freshConfigsData as ExamSubjectConfig[])
          : examSubjectConfigs;

      const classSubjects = (subjectsData || []) as Subject[];
      setAllClassSubjects(classSubjects);
      const subjects = getActiveSubjectsForExam(classSubjects, selectedExam, freshExamConfigs);
      setActiveSubjects(subjects);

      if (subjects.length === 0) {
        toast.info("No subjects set for this class.");
        setSubjectStats([]);
        setStudentFailureList([]);
        setClassOverview(null);
        setComprehensiveAnalytics(null);
        setEvaluatedStudentsState([]);
        setAnalyzed(true);
        return;
      }

      const studentIds = students.map((s) => s.id);

      // 3. Fetch marks recorded for these students (paginated, with All Sessions & defensive year fallback)
      let allMarks = await fetchMarksForCohort(
        targetExamIds,
        studentIds,
        selectedAcademicYear === "all" ? null : selectedAcademicYear
      );
      let resolvedYear = selectedAcademicYear === "all" ? "All Sessions" : selectedAcademicYear;

      if (allMarks.length === 0 && selectedAcademicYear && selectedAcademicYear !== "all") {
        const fallbackMarks = await fetchMarksForCohort(targetExamIds, studentIds, null);
        if (fallbackMarks.length > 0) {
          const years = Array.from(
            new Set(fallbackMarks.map((m) => m.academic_year).filter(Boolean))
          ).sort((a, b) => b.localeCompare(a));
          const latestYear = years[0];
          allMarks = latestYear
            ? fallbackMarks.filter((m) => m.academic_year === latestYear)
            : fallbackMarks;
          resolvedYear = latestYear || selectedAcademicYear;
          if (!silent) {
            toast.info(
              `No marks found for ${selectedAcademicYear}; loaded marks from session ${resolvedYear}.`
            );
          }
        }
      } else if (selectedAcademicYear === "all" && allMarks.length > 0) {
        const years = Array.from(
          new Set(allMarks.map((m) => m.academic_year).filter(Boolean))
        ).sort((a, b) => b.localeCompare(a));
        resolvedYear = years.length === 1 ? years[0] : years[0] || "All Sessions";
      }

      if (isStale()) return;
      setAnalyzedAcademicYear(resolvedYear);

      if (allMarks.length === 0) {
        if (!silent) toast.info("No examination marks recorded for this selection yet.");
        setSubjectStats([]);
        setStudentFailureList([]);
        setClassOverview(null);
        setComprehensiveAnalytics(null);
        setEvaluatedStudentsState([]);
        setAnalyzed(true);
        return;
      }

      const semMarks = allMarks.filter((m) => m.exam_id === selectedExam);
      const mctMarks = isCombined && pairedMctExam ? allMarks.filter((m) => m.exam_id === pairedMctExam.id) : [];

      // Identify active candidate students who appeared in this examination session
      const assessedStudents = students.filter((st) => {
        const hasSem = semMarks.some((m) => m.student_id === st.id);
        const hasMct = isCombined && mctMarks.some((m) => m.student_id === st.id);
        return hasSem || hasMct;
      });
      const assessedStudentIds = new Set(assessedStudents.map((s) => s.id));

      // Create lookup maps
      const sectionMap = new Map(sections.map((sec) => [sec.id, sec.name]));

      const useBoardStandard = isBoardStandardForExam(selectedExam);
      const enforceBoardComponentPass = Boolean(
        useBoardStandard &&
        schoolInfo?.detailed_marks &&
        selectedExamObj?.exam_type !== "mct"
      );

      // 4. Calculate stats for each subject
      const calculatedStats: SubjectFailureStat[] = subjects.map((subj) => {
        const mC = isCombined && pairedMctExam
          ? freshExamConfigs.find((c) => c.exam_id === pairedMctExam.id && c.subject_id === subj.id)
          : null;
        const sC = freshExamConfigs.find((c) => c.exam_id === selectedExam && c.subject_id === subj.id);
        const hasMctMarks = isCombined && mctMarks.some((m) => m.subject_id === subj.id);
        const hasMctConfig = Boolean(mC && Number(mC.full_marks ?? 0) > 0);
        const isCombinedSubj = Boolean(isCombined && (hasMctConfig || hasMctMarks));
        const effectiveConfig = resolveEffectiveExamSubjectMarks({
          subject: subj,
          exam: selectedExamObj,
          examConfig: sC,
          pairedMctConfig: mC,
          isCombinedWithMct: isCombinedSubj,
        });
        const fullMarks = effectiveConfig.fullMarks;
        const rawPaperFull =
          sC && Number(sC.full_marks) > 0 ? Number(sC.full_marks) : Number(subj.full_marks || 0);
        const subjComps =
          selectedExamObj?.exam_type !== "mct"
            ? resolveEffectiveExamComponents({
              subject: subj,
              examConfig: sC ?? null,
              effectiveFullMarks: rawPaperFull > 0 ? rawPaperFull : fullMarks,
            })
            : undefined;
        const mctW = mC?.weight_percent ?? 100;
        const semW = effectiveConfig.weightPercent;
        const failedStudents: FailedStudentRecord[] = [];
        let sumMarks = 0;
        let highest = 0;
        let lowest = fullMarks;
        let appearedCount = 0;

        // Evaluate all assessed students for whom this subject is applicable
        assessedStudents.forEach((student) => {
          const studentGroup = student.group_name || "None";
          const isApplicable =
            !subj.group_name || subj.group_name === "Common" || subj.group_name === studentGroup;
          if (!isApplicable) return;

          appearedCount++;

          const sM = semMarks.find((m) => m.student_id === student.id && m.subject_id === subj.id);
          const mM = isCombined ? mctMarks.find((m) => m.student_id === student.id && m.subject_id === subj.id) : undefined;

          let wO = 0;
          let mctO: number | undefined = undefined;
          let semO: number | undefined = undefined;

          if (isCombinedSubj) {
            mctO = Number(mM?.total ?? 0);
            semO = Number(sM?.total ?? 0);
            wO = (mctO * (mctW / 100)) + (semO * (semW / 100));
          } else {
            semO = Number(sM?.total ?? 0);
            wO = semO * (semW / 100);
          }

          wO = Math.round(wO * 100 + 0.0001) / 100;
          sumMarks += wO;
          if (wO > highest) highest = wO;
          if (wO < lowest) lowest = wO;

          const gradeRes = calculateSubjectGrade(wO, fullMarks, gradingRules, effectiveConfig.passMarks);
          const compPass = enforceBoardComponentPass
            ? evaluateBoardComponentPass({
              components: subjComps,
              theoryObtained: sM?.theory,
              mcqObtained: sM?.mcq,
              practicalObtained: sM?.practical,
              enforce: true,
            }).passed
            : true;
          const isSubjectPass = gradeRes.isPass && wO >= effectiveConfig.passMarks && compPass;

          if (!isSubjectPass) {
            failedStudents.push({
              id: student.id,
              name: student.name,
              roll: student.roll,
              sectionName: sectionMap.get(student.section_id || "") || "-",
              marksObtained: wO,
              fullMarks,
              percentage: gradeRes.percentage,
              grade: "F",
              gradePoint: 0,
              mctMarks: isCombined && (hasMctConfig || hasMctMarks) ? mctO : undefined,
              semesterMarks: semO,
            });
          }
        });

        // Sort failed students by Roll ascending
        failedStudents.sort((a, b) => {
          const na = parseInt(a.roll, 10);
          const nb = parseInt(b.roll, 10);
          if (!isNaN(na) && !isNaN(nb)) return na - nb;
          return a.roll.localeCompare(b.roll);
        });

        const failedCount = failedStudents.length;
        const passedCount = appearedCount - failedCount;
        const failureRate = appearedCount > 0 ? (failedCount / appearedCount) * 100 : 0;
        const passRate = appearedCount > 0 ? (passedCount / appearedCount) * 100 : 0;
        const averageMarks = appearedCount > 0 ? sumMarks / appearedCount : 0;

        return {
          subjectId: subj.id,
          subjectName: subj.name,
          subjectCode: "",
          fullMarks,
          isOptional: Boolean(subj.is_optional),
          totalAppeared: appearedCount,
          passedCount,
          failedCount,
          failureRate: Math.round(failureRate * 10) / 10,
          passRate: Math.round(passRate * 10) / 10,
          averageMarks: Math.round(averageMarks * 10) / 10,
          highestMarks: appearedCount > 0 ? highest : 0,
          lowestMarks: appearedCount > 0 ? lowest : 0,
          failedStudents,
        };
      });

      // Filter to only subjects where at least 1 student appeared, then sort descending by failedCount
      const activeStats = calculatedStats
        .filter((s) => s.totalAppeared > 0)
        .sort((a, b) => {
          if (b.failedCount !== a.failedCount) {
            return b.failedCount - a.failedCount;
          }
          return b.failureRate - a.failureRate;
        });

      // 5 & 6. Calculate unified student summaries & deep analytics (Board Standard aware)
      const boardPairs =
        (schoolInfo?.board_subject_pairs as SubjectPairConfig[]) || DEFAULT_BOARD_SUBJECT_PAIRS;

      const evaluatedByStudentId = new Map<string, StudentEvaluatedRecord>();
      const evaluatedRecords: StudentEvaluatedRecord[] = [];
      const studentSummaries: StudentFailureSummary[] = [];

      students.forEach((st) => {
        const secName = sectionMap.get(st.section_id || "") || "-";
        const isAssessed = assessedStudentIds.has(st.id);

        if (!isAssessed) {
          studentSummaries.push({
            studentId: st.id,
            name: st.name,
            roll: st.roll,
            sectionName: secName,
            totalSubjectsAssessed: 0,
            passedCount: 0,
            failedCount: 0,
            failedMandatoryCount: 0,
            failedOptionalCount: 0,
            failedSubjects: [],
            totalMarks: 0,
            totalFullMarks: 0,
            percentage: 0,
            status: "UNASSESSED" as const,
          });
          return;
        }

        const studentGroup = st.group_name || "None";
        const applicableSubjects = subjects.filter(
          (s) => !s.group_name || s.group_name === "Common" || s.group_name === studentGroup
        );

        let totalObt = 0;
        let totalFull = 0;
        let mctSum = 0;
        let semSum = 0;
        let mandatoryGpSum = 0;
        let mandatoryCount = 0;
        let optionalBonusPoints = 0;
        let rawFailedMandatoryCount = 0;
        let rawFailedOptionalCount = 0;
        const rawFailedSubjs: { id: string; name: string; isOptional: boolean }[] = [];
        const studentSubResults: StudentEvaluatedRecord["subjectResults"] = [];
        const subjectCalcs: StudentSubjectCalculation[] = [];

        applicableSubjects.forEach((subj) => {
          const sM = semMarks.find((m) => m.student_id === st.id && m.subject_id === subj.id);
          const mM = isCombined ? mctMarks.find((m) => m.student_id === st.id && m.subject_id === subj.id) : undefined;

          const mC = isCombined && pairedMctExam
            ? freshExamConfigs.find((c) => c.exam_id === pairedMctExam.id && c.subject_id === subj.id)
            : null;
          const sC = freshExamConfigs.find((c) => c.exam_id === selectedExam && c.subject_id === subj.id);
          const hasMctMarks = isCombined && mctMarks.some((m) => m.subject_id === subj.id);
          const hasMctConfig = Boolean(mC && Number(mC.full_marks ?? 0) > 0);
          const isCombinedSubj = Boolean(isCombined && (hasMctConfig || hasMctMarks));
          const effectiveConfig = resolveEffectiveExamSubjectMarks({
            subject: subj,
            exam: selectedExamObj,
            examConfig: sC,
            pairedMctConfig: mC,
            isCombinedWithMct: isCombinedSubj,
          });
          const fullMarks = effectiveConfig.fullMarks;
          const rawPaperFull =
            sC && Number(sC.full_marks) > 0 ? Number(sC.full_marks) : Number(subj.full_marks || 0);
          const subjComps =
            selectedExamObj?.exam_type !== "mct"
              ? resolveEffectiveExamComponents({
                subject: subj,
                examConfig: sC ?? null,
                effectiveFullMarks: rawPaperFull > 0 ? rawPaperFull : fullMarks,
              })
              : undefined;
          totalFull += fullMarks;
          const mctW = mC?.weight_percent ?? 100;
          const semW = effectiveConfig.weightPercent;

          let wO = 0;
          let mctO: number | undefined = undefined;
          let semO = 0;

          if (isCombinedSubj) {
            mctO = Number(mM?.total ?? 0);
            semO = Number(sM?.total ?? 0);
            mctSum += mctO;
            semSum += semO;
            wO = (mctO * (mctW / 100)) + (semO * (semW / 100));
          } else {
            semO = Number(sM?.total ?? 0);
            semSum += semO;
            wO = semO * (semW / 100);
          }

          wO = Math.round(wO * 100 + 0.0001) / 100;
          totalObt += wO;

          const gradeRes = calculateSubjectGrade(wO, fullMarks, gradingRules, effectiveConfig.passMarks);
          const isSubjectPass = gradeRes.isPass && wO >= effectiveConfig.passMarks;
          const finalSubjGrade = isSubjectPass ? gradeRes.grade : "F";
          const finalSubjGp = isSubjectPass ? gradeRes.gradePoint : 0;

          if (!isSubjectPass) {
            rawFailedSubjs.push({ id: subj.id, name: subj.name, isOptional: Boolean(subj.is_optional) });
            if (subj.is_optional) {
              rawFailedOptionalCount++;
            } else {
              rawFailedMandatoryCount++;
            }
          }

          if (subj.is_optional) {
            if (finalSubjGp > 2.0) {
              optionalBonusPoints += finalSubjGp - 2.0;
            }
          } else {
            mandatoryCount++;
            mandatoryGpSum += finalSubjGp;
          }

          studentSubResults.push({
            subjectId: subj.id,
            subjectName: subj.name,
            isOptional: Boolean(subj.is_optional),
            marksObtained: wO,
            fullMarks,
            passMarks: effectiveConfig.passMarks,
            percentage: gradeRes.percentage,
            grade: finalSubjGrade,
            gradePoint: finalSubjGp,
            isPass: isSubjectPass,
            theory: sM?.theory,
            mcq: sM?.mcq,
            practical: sM?.practical,
          });

          subjectCalcs.push({
            subject: subj,
            mark: (sM as unknown as Mark) || null,
            grade: finalSubjGrade,
            gradePoint: finalSubjGp,
            effectiveFullMarks: fullMarks,
            effectivePassMarks: effectiveConfig.passMarks,
            weightedObtained: wO,
            weightedFull: fullMarks,
            mctObtained: mctO,
            semesterObtained: semO,
            componentConfig: subjComps,
          });
        });

        let finalTotalObt = Math.round(totalObt * 100) / 100;
        let finalTotalFull = totalFull;
        let finalPercentage = totalFull > 0 ? Math.round((totalObt / totalFull) * 1000) / 10 : 0;
        let finalGpa = 0;
        let finalGrade = "F";
        let finalIsPassed = rawFailedMandatoryCount === 0;
        let finalFailedMandatoryCount = rawFailedMandatoryCount;
        let finalFailedOptionalCount = rawFailedOptionalCount;
        let finalFailedSubjs = rawFailedSubjs;
        let totalAssessedUnits = applicableSubjects.length;

        if (useBoardStandard) {
          const effectiveApplicableSubjects = applicableSubjects.map((subj, idx) => ({
            ...subj,
            full_marks: subjectCalcs[idx]?.weightedFull ?? subj.full_marks,
          }));
          const boardSummary = calculateBoardStandardSemesterSummary(
            st as unknown as Student,
            subjectCalcs,
            effectiveApplicableSubjects,
            boardPairs,
            gradingRules,
            { enforceComponentPass: Boolean(schoolInfo?.detailed_marks) }
          );

          finalTotalObt = boardSummary.totalMarks;
          finalTotalFull = boardSummary.totalFullMarks;
          finalPercentage = Math.round(boardSummary.percentage * 10) / 10;
          finalGpa = boardSummary.displayGpa;
          finalGrade = boardSummary.grade;
          finalIsPassed = boardSummary.grade !== "F";
          finalFailedMandatoryCount = boardSummary.failedSubjectCount ?? 0;

          const pairedGroups = boardSummary.pairedSubjects ?? [];
          const pairedSubjectIdSet = new Set<string>();
          const boardFailedSubjs: { id: string; name: string; isOptional: boolean }[] = [];
          let boardFailedOpt = 0;

          for (const pair of pairedGroups) {
            pairedSubjectIdSet.add(pair.paper1Subject.id);
            pairedSubjectIdSet.add(pair.paper2Subject.id);
            // Sync combined Board grade & pass status back into studentSubResults for Golden A+ / analytics
            for (const pid of [pair.paper1Subject.id, pair.paper2Subject.id]) {
              const sr = studentSubResults.find((x) => x.subjectId === pid);
              if (sr) {
                sr.grade = pair.grade;
                sr.gradePoint = pair.gradePoint;
                sr.isPass = pair.isPass && pair.grade !== "F";
              }
            }
            if (!pair.isPass || pair.grade === "F") {
              boardFailedSubjs.push({
                id: pair.paper1Subject.id,
                name: `${pair.name} (Combined)`,
                isOptional: Boolean(pair.isOptional),
              });
              if (pair.isOptional) boardFailedOpt++;
            }
          }

          for (const sc of subjectCalcs) {
            if (pairedSubjectIdSet.has(sc.subject.id)) continue;
            if (sc.grade === "F" || sc.gradePoint === 0) {
              const sr = studentSubResults.find((x) => x.subjectId === sc.subject.id);
              if (sr) {
                sr.grade = "F";
                sr.gradePoint = 0;
                sr.isPass = false;
              }
              boardFailedSubjs.push({
                id: sc.subject.id,
                name: sc.subject.name,
                isOptional: Boolean(sc.subject.is_optional),
              });
              if (sc.subject.is_optional) boardFailedOpt++;
            }
          }

          finalFailedOptionalCount = boardFailedOpt;
          finalFailedSubjs = boardFailedSubjs;
          totalAssessedUnits =
            pairedGroups.length +
            subjectCalcs.filter((sc) => !pairedSubjectIdSet.has(sc.subject.id)).length;
        } else {
          if (finalIsPassed && mandatoryCount > 0) {
            finalGpa = Math.min(
              5.0,
              Math.round(((mandatoryGpSum + optionalBonusPoints) / mandatoryCount) * 100 + 0.0001) / 100
            );
          }
          finalGrade = finalIsPassed ? getGradeFromGpa(finalGpa) : "F";
        }

        const evalRecord: StudentEvaluatedRecord = {
          studentId: st.id,
          name: st.name,
          roll: st.roll,
          sectionId: st.section_id || "",
          sectionName: secName,
          gender: (st as { gender?: string }).gender || "Not Specified",
          groupName: studentGroup,
          totalMarks: finalTotalObt,
          totalFullMarks: finalTotalFull,
          percentage: finalPercentage,
          gpa: finalGpa,
          grade: finalGrade,
          isPassed: finalIsPassed,
          failedSubjectCount: finalFailedSubjs.length,
          failedMandatoryCount: finalFailedMandatoryCount,
          failedOptionalCount: finalFailedOptionalCount,
          failedSubjects: finalFailedSubjs,
          subjectResults: studentSubResults,
        };
        evaluatedByStudentId.set(st.id, evalRecord);
        evaluatedRecords.push(evalRecord);

        studentSummaries.push({
          studentId: st.id,
          name: st.name,
          roll: st.roll,
          sectionName: secName,
          totalSubjectsAssessed: totalAssessedUnits,
          passedCount: Math.max(0, totalAssessedUnits - finalFailedSubjs.length),
          failedCount: finalFailedSubjs.length,
          failedMandatoryCount: finalFailedMandatoryCount,
          failedOptionalCount: finalFailedOptionalCount,
          failedSubjects: finalFailedSubjs.map((f) => ({ name: f.name, isOptional: f.isOptional })),
          totalMarks: finalTotalObt,
          totalFullMarks: finalTotalFull,
          percentage: finalPercentage,
          mctTotal: isCombined ? Math.round(mctSum * 100) / 100 : undefined,
          semesterTotal: Math.round(semSum * 100) / 100,
          status: finalIsPassed ? "PASSED" : "FAILED",
        });
      });

      // Sort students: higher failed count first, then by Roll
      studentSummaries.sort((a, b) => {
        if (b.failedCount !== a.failedCount) {
          return b.failedCount - a.failedCount;
        }
        return compareStudentRoll(a.roll, b.roll);
      });

      // Calculate class-level KPIs
      let passedAll = 0;
      let failedAny = 0;
      let overallPassed = 0;
      let overallFailed = 0;

      studentSummaries.forEach((st) => {
        if (st.status === "UNASSESSED") return;
        if (st.failedCount === 0) {
          passedAll += 1;
        } else {
          failedAny += 1;
        }
        if (st.status === "PASSED") {
          overallPassed += 1;
        } else {
          overallFailed += 1;
        }
      });

      const totalAssessed = assessedStudents.length;
      const passedAllPct = totalAssessed > 0 ? (passedAll / totalAssessed) * 100 : 0;
      const failedAnyPct = totalAssessed > 0 ? (failedAny / totalAssessed) * 100 : 0;
      const overallPassedPct = totalAssessed > 0 ? (overallPassed / totalAssessed) * 100 : 0;
      const overallFailedPct = totalAssessed > 0 ? (overallFailed / totalAssessed) * 100 : 0;

      // Reconcile Step 4 subject failure stats with Step 5 Board Standard paired-subject outcomes
      // so students who passed a paired subject jointly (e.g. Bangla 1st 25 + 2nd 60 = 85/200)
      // are never listed as failed remedial candidates.
      const reconciledStats: SubjectFailureStat[] = useBoardStandard
        ? activeStats
          .map((stat) => {
            const updatedFailed = stat.failedStudents.filter((fs) => {
              const evalRec = evaluatedByStudentId.get(fs.id);
              const subRes = evalRec?.subjectResults.find(
                (sr) => sr.subjectId === stat.subjectId
              );
              return subRes ? !subRes.isPass : true;
            });
            const failedCount = updatedFailed.length;
            const passedCount = Math.max(0, stat.totalAppeared - failedCount);
            const failureRate =
              stat.totalAppeared > 0 ? (failedCount / stat.totalAppeared) * 100 : 0;
            const passRate =
              stat.totalAppeared > 0 ? (passedCount / stat.totalAppeared) * 100 : 0;
            return {
              ...stat,
              failedStudents: updatedFailed,
              failedCount,
              passedCount,
              failureRate: Math.round(failureRate * 10) / 10,
              passRate: Math.round(passRate * 10) / 10,
            };
          })
          .sort((a, b) => {
            if (b.failedCount !== a.failedCount) return b.failedCount - a.failedCount;
            return b.failureRate - a.failureRate;
          })
        : activeStats;
      const reconciledMostFailed =
        reconciledStats.find((s) => s.failedCount > 0) || null;

      setClassOverview({
        totalStudents: students.length,
        totalAssessed,
        totalSubjects: reconciledStats.length,
        passedAllCount: passedAll,
        passedAllPercentage: Math.round(passedAllPct * 10) / 10,
        failedAnyCount: failedAny,
        failedAnyPercentage: Math.round(failedAnyPct * 10) / 10,
        overallPassedCount: overallPassed,
        overallPassedPercentage: Math.round(overallPassedPct * 10) / 10,
        overallFailedCount: overallFailed,
        overallFailedPercentage: Math.round(overallFailedPct * 10) / 10,
        mostFailedSubject: reconciledMostFailed,
        isCombinedEvaluation: isCombined,
        mctExamName: pairedMctExam?.name,
        semesterExamName: selectedExamObj?.name,
        termNumber: selectedExamObj?.term,
      });

      if (isStale()) return;

      setSubjectStats(reconciledStats);
      setStudentFailureList(studentSummaries);

      const showComponentGapAnalytics = Boolean(
        schoolInfo?.detailed_marks && selectedExamObj?.exam_type !== "mct"
      );
      const subjectsWithExamComponents = subjects.map((subj) => {
        const sC = freshExamConfigs.find((c) => c.exam_id === selectedExam && c.subject_id === subj.id) ?? null;
        const resolved = resolveEffectiveExamSubjectMarks({
          subject: subj,
          exam: selectedExamObj,
          examConfig: sC,
          isCombinedWithMct: false,
          applyWeight: false,
        });
        const comps = resolveEffectiveExamComponents({
          subject: subj,
          examConfig: sC,
          effectiveFullMarks: resolved.fullMarks,
        });
        return {
          ...subj,
          full_marks: resolved.fullMarks,
          pass_marks: resolved.passMarks,
          has_theory: showComponentGapAnalytics ? comps.hasTheory : false,
          has_mcq: showComponentGapAnalytics ? comps.hasMcq : false,
          has_practical: showComponentGapAnalytics ? comps.hasPractical : false,
          theory_marks: showComponentGapAnalytics ? comps.theoryMarks : 0,
          mcq_marks: showComponentGapAnalytics ? comps.mcqMarks : 0,
          practical_marks: showComponentGapAnalytics ? comps.practicalMarks : 0,
        };
      });
      const comprehensive = computeComprehensiveAnalytics(evaluatedRecords, subjectsWithExamComponents, sections);
      setComprehensiveAnalytics(comprehensive);
      setEvaluatedStudentsState(evaluatedRecords);
      setLongitudinalGrowth(null);
      setAnalyzed(true);
    } catch (err: unknown) {
      if (isStale()) return;
      const msg = err instanceof Error ? err.message : "Failed to analyze results";
      toast.error(msg);
      console.error(err);
    } finally {
      if (!isStale()) {
        setAnalyzing(false);
      }
    }
  }, [
    selectedClass,
    selectedExam,
    selectedSection,
    selectedAcademicYear,
    isSemester,
    pairedMctExam,
    examSubjectConfigs,
    selectedExamObj,
    supabase,
    sections,
    gradingRules,
    fetchMarksForCohort,
    isBoardStandardForExam,
    schoolInfo,
  ]);

  useEffect(() => {
    if (loadingMaster || !selectedClass || !selectedExam) return;
    if (sectionsLoadedForClass !== selectedClass) return;
    const key = `${selectedClass}|${selectedSection}|${selectedExam}|${selectedAcademicYear}`;
    if (lastAutoAnalyzeKeyRef.current === key) return;
    lastAutoAnalyzeKeyRef.current = key;
    void handleAnalyze(true);
  }, [
    loadingMaster,
    selectedClass,
    selectedSection,
    selectedExam,
    selectedAcademicYear,
    sectionsLoadedForClass,
    handleAnalyze,
  ]);

  // Filtered subjects based on debounced search query
  const filteredSubjectStats = useMemo(() => {
    const q = debouncedSubjectSearch.trim().toLowerCase();
    if (!q) return subjectStats;
    return subjectStats.filter((s) => s.subjectName.toLowerCase().includes(q));
  }, [subjectStats, debouncedSubjectSearch]);

  // Filtered students based on filter & debounced search query
  const filteredStudentFailureList = useMemo(() => {
    let list = studentFailureList;

    if (studentFilter === "failed") {
      list = list.filter((s) => s.failedCount > 0);
    } else if (studentFilter === "passed") {
      list = list.filter((s) => s.failedCount === 0 && s.totalSubjectsAssessed > 0);
    }

    const q = debouncedStudentSearch.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (s) =>
          s.name.toLowerCase().includes(q) ||
          s.roll.toLowerCase().includes(q) ||
          s.failedSubjects.some((sub) => sub.name.toLowerCase().includes(q))
      );
    }

    return list;
  }, [studentFailureList, studentFilter, debouncedStudentSearch]);

  const STUDENT_PAGE_SIZE = 50;
  const totalStudentPages = Math.max(1, Math.ceil(filteredStudentFailureList.length / STUDENT_PAGE_SIZE));
  const currentStudentPage = Math.min(studentPage, totalStudentPages);
  const paginatedStudents = useMemo(() => {
    const start = (currentStudentPage - 1) * STUDENT_PAGE_SIZE;
    return filteredStudentFailureList.slice(start, start + STUDENT_PAGE_SIZE);
  }, [filteredStudentFailureList, currentStudentPage]);

  // Export Analytics to CSV
  const handleExportCSV = () => {
    const selectedClassName = classes.find((c) => c.id === selectedClass)?.name || "Class";
    const rawExamName = exams.find((e) => e.id === selectedExam)?.name || "Exam";
    const selectedExamName = rawExamName;

    if (activeTab === "students" && studentsSubView === "roster") {
      if (studentFailureList.length === 0) return;
      const headers = csvRow([
        "Roll",
        "Student Name",
        "Section",
        "Assessed Subjects",
        "Passed Subjects",
        "Failed Subjects Count",
        "Failed Subject List",
        ...(classOverview?.isCombinedEvaluation
          ? [`MCT Marks (${classOverview.mctExamName || "MCT"})`, `Semester Marks (${classOverview.semesterExamName || "Semester"})`]
          : []),
        "Total Obtained Marks",
        "Full Marks",
        "Percentage",
        "Status",
      ]);

      const rows = studentFailureList.map((s) =>
        csvRow([
          s.roll,
          s.name,
          s.sectionName,
          s.totalSubjectsAssessed,
          s.passedCount,
          s.failedCount,
          s.failedSubjects.map((sub) => `${sub.name}${sub.isOptional ? " (Opt)" : ""}`).join("; ") || "None",
          ...(classOverview?.isCombinedEvaluation ? [s.mctTotal ?? 0, s.semesterTotal ?? 0] : []),
          s.totalMarks,
          s.totalFullMarks,
          s.percentage,
          s.status,
        ])
      );

      const csvContent = [headers, ...rows].join("\n");
      const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${selectedClassName}_${selectedExamName}_Student_Failure_Roster.csv`;
      link.click();
      URL.revokeObjectURL(url);
    } else {
      if (subjectStats.length === 0) return;
      const headers = csvRow([
        "Rank",
        "Subject",
        "Full Marks",
        "Appeared",
        "Passed",
        "Failed",
        "Failure Rate (%)",
        "Pass Rate (%)",
        "Average Score",
        "Highest Score",
        "Lowest Score",
      ]);

      const rows = subjectStats.map((s, idx) =>
        csvRow([
          idx + 1,
          s.subjectName,
          s.fullMarks,
          s.totalAppeared,
          s.passedCount,
          s.failedCount,
          s.failureRate,
          s.passRate,
          s.averageMarks,
          s.highestMarks,
          s.lowestMarks,
        ])
      );

      const csvContent = [headers, ...rows].join("\n");
      const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${selectedClassName}_${selectedExamName}_Subject_Failure_Rankings.csv`;
      link.click();
      URL.revokeObjectURL(url);
    }
  };

  // Helper to build PrintReportMeta
  const getPrintMeta = (
    orientation: "landscape" | "portrait" = "landscape",
    filterLabel?: string
  ): PrintReportMeta => {
    const selectedClassName = classes.find((c) => c.id === selectedClass)?.name || "Class";
    const selectedSectionName =
      selectedSection && selectedSection !== "all"
        ? sections.find((s) => s.id === selectedSection)?.name || ""
        : "All Sections";
    const rawExamName = exams.find((e) => e.id === selectedExam)?.name || "Exam";

    return {
      className: selectedClassName,
      sectionName: selectedSectionName,
      examName: rawExamName,
      academicYear:
        analyzedAcademicYear || (selectedAcademicYear === "all" ? "All Sessions" : selectedAcademicYear),
      schoolInfo,
      filterLabel,
      orientation,
    };
  };

  // 1. Print Student Roster (Currently Filtered View)
  const handlePrintCurrentStudentView = async (orientation: "landscape" | "portrait" = "portrait") => {
    if (!classOverview || filteredStudentFailureList.length === 0) {
      toast.error("No student records to print for the active filter.");
      return;
    }

    try {
      let filterLabel = "All Students";
      if (studentFilter === "failed") {
        filterLabel = `Failed in 1+ Subjects (${classOverview.failedAnyCount} of ${studentFailureList.length})`;
      } else if (studentFilter === "passed") {
        filterLabel = `Passed All Subjects (${classOverview.passedAllCount} of ${studentFailureList.length})`;
      }
      if (studentSearchQuery.trim()) {
        filterLabel += ` [Search: "${studentSearchQuery.trim()}"]`;
      }

      const { generateStudentFailureReportHtml } = await import("@/lib/results-report-template");
      const meta = getPrintMeta(orientation, filterLabel);
      const html = generateStudentFailureReportHtml(filteredStudentFailureList, classOverview, meta);
      printHtml(html);
    } catch {
      toast.error("Failed to generate print preview. Please try again.");
    }
  };

  // 2. Print All Students (Complete Roster)
  const handlePrintAllStudents = async (orientation: "landscape" | "portrait" = "portrait") => {
    if (!classOverview || studentFailureList.length === 0) {
      toast.error("No student records available to print.");
      return;
    }
    try {
      const { generateStudentFailureReportHtml } = await import("@/lib/results-report-template");
      const meta = getPrintMeta(orientation, `All Assessed Students (${studentFailureList.length})`);
      const html = generateStudentFailureReportHtml(studentFailureList, classOverview, meta);
      printHtml(html);
    } catch {
      toast.error("Failed to generate print preview. Please try again.");
    }
  };

  // 3. Print Failed Students Only
  const handlePrintFailedStudentsOnly = async (orientation: "landscape" | "portrait" = "portrait") => {
    if (!classOverview) return;
    const failedList = studentFailureList.filter((s) => s.failedCount > 0);
    if (failedList.length === 0) {
      toast.info("No failed students found.");
      return;
    }
    try {
      const { generateStudentFailureReportHtml } = await import("@/lib/results-report-template");
      const meta = getPrintMeta(
        orientation,
        `Failed Students Remedial Roster (${failedList.length} of ${studentFailureList.length})`
      );
      const html = generateStudentFailureReportHtml(failedList, classOverview, meta);
      printHtml(html);
    } catch {
      toast.error("Failed to generate print preview. Please try again.");
    }
  };

  // 4. Print Subject Difficulty Rankings
  const handlePrintSubjectRankings = async (orientation: "landscape" | "portrait" = "portrait") => {
    if (!classOverview || subjectStats.length === 0) {
      toast.error("No subject statistics available to print.");
      return;
    }
    try {
      const { generateSubjectDifficultyReportHtml } = await import("@/lib/results-report-template");
      const meta = getPrintMeta(orientation, "Subject Difficulty Rankings");
      const html = generateSubjectDifficultyReportHtml(subjectStats, classOverview, meta);
      printHtml(html);
    } catch {
      toast.error("Failed to generate print preview. Please try again.");
    }
  };

  // 5. Print Comprehensive Full Analytical Report (Multi-page)
  const handlePrintComprehensiveReport = async (orientation: "landscape" | "portrait" = "portrait") => {
    if (!classOverview || studentFailureList.length === 0) {
      toast.error("Data is not ready to print.");
      return;
    }
    try {
      const { generateComprehensiveAnalyticsReportHtml } = await import("@/lib/results-report-template");
      const meta = getPrintMeta(orientation, `Comprehensive Report (${studentFailureList.length} Students)`);
      const html = generateComprehensiveAnalyticsReportHtml(
        studentFailureList,
        subjectStats,
        classOverview,
        meta
      );
      printHtml(html);
    } catch {
      toast.error("Failed to generate print preview. Please try again.");
    }
  };

  // 6. Print Specific Subject Failed Students (From Modal)
  const handlePrintSubjectInspection = async (subject: SubjectFailureStat) => {
    if (!classOverview || subject.failedStudents.length === 0) {
      toast.info(`No failed students to print for ${subject.subjectName}.`);
      return;
    }
    try {
      const { generateSubjectFailedStudentsHtml } = await import("@/lib/results-report-template");
      const meta = getPrintMeta(
        "portrait",
        `Subject Failed Students: ${subject.failedStudents.length}`
      );
      const html = generateSubjectFailedStudentsHtml(subject, classOverview, meta);
      printHtml(html);
    } catch {
      toast.error("Failed to generate print preview. Please try again.");
    }
  };

  // 7. Print GPA Distribution
  const handlePrintGpaDistribution = async () => {
    if (!classOverview || !comprehensiveAnalytics) return;
    try {
      const { generateGpaDistributionReportHtml } = await import("@/lib/results-report-template");
      const meta = getPrintMeta("portrait", "Grade & GPA Distribution Analysis");
      const html = generateGpaDistributionReportHtml(comprehensiveAnalytics.gpaDistribution, classOverview, meta);
      printHtml(html);
    } catch {
      toast.error("Failed to generate print preview. Please try again.");
    }
  };

  // 8. Print Remedial Coaching Roster
  const handlePrintRemedial = async (
    subjectFilterName: string | null = null,
    typeFilter: "all" | "marginal_pass" | "near_fail" = "all"
  ) => {
    if (!classOverview || !comprehensiveAnalytics) return;

    try {
      const typeTitle =
        typeFilter === "near_fail"
          ? "Near-Fail Remedial Coaching Roster"
          : typeFilter === "marginal_pass"
            ? "Marginal-Pass Student Monitoring Roster"
            : "Remedial & Borderline Intervention Roster";

      const fullTitle = subjectFilterName ? `${typeTitle}: ${subjectFilterName}` : typeTitle;
      const { generateRemedialRosterReportHtml } = await import("@/lib/results-report-template");
      const meta = getPrintMeta("portrait", fullTitle);
      const html = generateRemedialRosterReportHtml(
        comprehensiveAnalytics.borderlineRadar,
        subjectFilterName,
        typeFilter,
        classOverview,
        meta
      );
      printHtml(html);
    } catch {
      toast.error("Failed to generate print preview. Please try again.");
    }
  };

  // 9. Print Compare Sections
  const handlePrintSectionBenchmark = async () => {
    if (!classOverview || !comprehensiveAnalytics) return;
    try {
      const { generateSectionBenchmarkReportHtml } = await import("@/lib/results-report-template");
      const meta = getPrintMeta("landscape", "Cross-Section Academic Comparative Benchmark");
      const html = generateSectionBenchmarkReportHtml(comprehensiveAnalytics.sectionBenchmark, classOverview, meta);
      printHtml(html);
    } catch {
      toast.error("Failed to generate print preview. Please try again.");
    }
  };

  // 10. Print Merit & Excellence Roster
  const handlePrintMeritExcellence = async () => {
    if (!classOverview || !comprehensiveAnalytics) return;
    try {
      const { generateMeritExcellenceReportHtml } = await import("@/lib/results-report-template");
      const meta = getPrintMeta("portrait", "Official Class Merit & Subject Champions Roster");
      const html = generateMeritExcellenceReportHtml(comprehensiveAnalytics.meritExcellence, classOverview, meta);
      printHtml(html);
    } catch {
      toast.error("Failed to generate print preview. Please try again.");
    }
  };

  // 11. Print Longitudinal Growth Roster / Marginal Pass Trajectory
  const handlePrintLongitudinal = async (
    mode: "roster" | "marginal" | "deteriorating" = "roster",
    orientation: "landscape" | "portrait" = "portrait"
  ) => {
    if (!classOverview || !longitudinalGrowth) {
      toast.error("Comparison is not ready yet.");
      return;
    }
    try {
      const tpl = await import("@/lib/results-report-template");
      if (mode === "deteriorating") {
        const count = longitudinalGrowth.chronicFailureAnalytics?.deterioratedCount || 0;
        const meta = getPrintMeta(
          orientation,
          `Persistent Deteriorating Failures (Score Decreased) Report (${count} Cases)`
        );
        const html = tpl.generateDeterioratingFailuresReportHtml(longitudinalGrowth, classOverview, meta, true);
        printHtml(html);
      } else if (mode === "marginal") {
        const count = longitudinalGrowth.marginalPassAnalytics?.totalMarginalCases || 0;
        const meta = getPrintMeta(
          orientation,
          `Low-Pass Subject Progress (${count})`
        );
        const html = tpl.generateMarginalPassReportHtml(longitudinalGrowth, classOverview, meta);
        printHtml(html);
      } else {
        const meta = getPrintMeta(
          orientation,
          `Student Progress List (${longitudinalGrowth.allStudents.length})`
        );
        const html = tpl.generateLongitudinalGrowthReportHtml(longitudinalGrowth, classOverview, meta);
        printHtml(html);
      }
    } catch {
      toast.error("Failed to generate print preview. Please try again.");
    }
  };

  // 11. Compute Longitudinal Growth
  const handleComputeLongitudinal = useCallback(async () => {
    if (!comparativeExamId || evaluatedStudentsState.length === 0) {
      toast.error("Please select a comparative examination first.");
      return;
    }

    try {
      setComputingLongitudinal(true);
      const studentIds = evaluatedStudentsState.map((s) => s.studentId);
      const comparativeExamObj = exams.find((e) => e.id === comparativeExamId);
      const isCompSemester = comparativeExamObj?.exam_type === "semester";
      const compPairedMct =
        isCompSemester && comparativeExamObj?.term
          ? exams.find((e) => e.exam_type === "mct" && e.term === comparativeExamObj.term) || null
          : null;
      const isCompCombined = isCompSemester && Boolean(compPairedMct);
      const targetCompExamIds =
        isCompCombined && compPairedMct ? [comparativeExamId, compPairedMct.id] : [comparativeExamId];

      const yearFilterToUse =
        analyzedAcademicYear && analyzedAcademicYear !== "All Sessions"
          ? analyzedAcademicYear
          : selectedAcademicYear === "all"
            ? null
            : selectedAcademicYear;

      const [{ data: freshCompCfgs, error: compCfgErr }, fetchedCompMarks] = await Promise.all([
        (async () => {
          const primary = await supabase
            .from("exam_subject_config")
            .select(EXAM_SUBJECT_CONFIG_COLUMNS)
            .in("exam_id", targetCompExamIds);
          if (!primary.error) return primary;
          return supabase
            .from("exam_subject_config")
            .select(EXAM_SUBJECT_CONFIG_LEGACY_COLUMNS)
            .in("exam_id", targetCompExamIds);
        })(),
        fetchMarksForCohort(targetCompExamIds, studentIds, yearFilterToUse),
      ]);

      if (compCfgErr) {
        toast.warning("Could not refresh exam mark settings; using loaded values.");
      }

      const compConfigs =
        !compCfgErr && freshCompCfgs && freshCompCfgs.length > 0
          ? (freshCompCfgs as ExamSubjectConfig[])
          : examSubjectConfigs;

      let compMarks = fetchedCompMarks;
      if (compMarks.length === 0 && yearFilterToUse) {
        const fallbackCompMarks = await fetchMarksForCohort(targetCompExamIds, studentIds, null);
        if (fallbackCompMarks.length > 0) {
          const years = Array.from(
            new Set(fallbackCompMarks.map((m) => m.academic_year).filter(Boolean))
          ).sort((a, b) => b.localeCompare(a));
          const latestYear = years[0];
          compMarks = latestYear
            ? fallbackCompMarks.filter((m) => m.academic_year === latestYear)
            : fallbackCompMarks;
        }
      }

      if (compMarks.length === 0) {
        toast.info("No marks recorded for the comparative examination.");
        setLongitudinalGrowth(null);
        return;
      }

      const compSemMarks = compMarks.filter((m) => m.exam_id === comparativeExamId);
      const compMctMarks =
        isCompCombined && compPairedMct ? compMarks.filter((m) => m.exam_id === compPairedMct.id) : [];

      const compBaseSubjects = allClassSubjects.length > 0 ? allClassSubjects : activeSubjects;
      const compActiveSubjects = getActiveSubjectsForExam(compBaseSubjects, comparativeExamId, compConfigs);
      const useCompBoardStandard = isBoardStandardForExam(comparativeExamId);
      const compBoardPairs =
        (schoolInfo?.board_subject_pairs as SubjectPairConfig[]) || DEFAULT_BOARD_SUBJECT_PAIRS;

      const compEvaluated: StudentEvaluatedRecord[] = [];

      evaluatedStudentsState.forEach((st) => {
        const studentGroup = st.groupName || "None";
        const applicableSubjects = compActiveSubjects.filter(
          (s) => !s.group_name || s.group_name === "Common" || s.group_name === studentGroup
        );

        let totalObt = 0;
        let totalFull = 0;
        let mandatoryGpSum = 0;
        let mandatoryCount = 0;
        let optionalBonus = 0;
        let failedMandatoryCount = 0;
        let failedOptionalCount = 0;
        const failedSubjs: { id: string; name: string; isOptional: boolean }[] = [];
        const subResults: StudentEvaluatedRecord["subjectResults"] = [];
        const compSubjectCalcs: StudentSubjectCalculation[] = [];

        const compExamObj = exams.find((e) => e.id === comparativeExamId) || null;
        applicableSubjects.forEach((subj) => {
          const sM = compSemMarks.find((m) => m.student_id === st.studentId && m.subject_id === subj.id);
          const mM = isCompCombined
            ? compMctMarks.find((m) => m.student_id === st.studentId && m.subject_id === subj.id)
            : undefined;

          const mC =
            isCompCombined && compPairedMct
              ? compConfigs.find((c) => c.exam_id === compPairedMct.id && c.subject_id === subj.id)
              : null;
          const sC = compConfigs.find((c) => c.exam_id === comparativeExamId && c.subject_id === subj.id);
          const hasMctMarks = isCompCombined && compMctMarks.some((m) => m.subject_id === subj.id);
          const hasMctConfig = Boolean(mC && Number(mC.full_marks ?? 0) > 0);
          const isCompCombinedSubj = Boolean(isCompCombined && (hasMctConfig || hasMctMarks));
          const effectiveConfig = resolveEffectiveExamSubjectMarks({
            subject: subj,
            exam: compExamObj,
            examConfig: sC,
            pairedMctConfig: mC,
            isCombinedWithMct: isCompCombinedSubj,
          });
          const fullMarks = effectiveConfig.fullMarks;
          const rawCompPaperFull =
            sC && Number(sC.full_marks) > 0 ? Number(sC.full_marks) : Number(subj.full_marks || 0);
          const compSubjComps =
            compExamObj?.exam_type !== "mct"
              ? resolveEffectiveExamComponents({
                subject: subj,
                examConfig: sC ?? null,
                effectiveFullMarks: rawCompPaperFull > 0 ? rawCompPaperFull : fullMarks,
              })
              : undefined;
          totalFull += fullMarks;
          const mctW = mC?.weight_percent ?? 100;
          const semW = effectiveConfig.weightPercent;

          let wO = 0;
          if (isCompCombinedSubj) {
            const mctO = Number(mM?.total ?? 0);
            const semO = Number(sM?.total ?? 0);
            wO = (mctO * (mctW / 100)) + (semO * (semW / 100));
          } else {
            const semO = Number(sM?.total ?? 0);
            wO = semO * (semW / 100);
          }

          wO = Math.round(wO * 100 + 0.0001) / 100;
          totalObt += wO;

          const gradeRes = calculateSubjectGrade(wO, fullMarks, gradingRules, effectiveConfig.passMarks);
          const isSubjectPass = gradeRes.isPass && wO >= effectiveConfig.passMarks;
          const finalSubjGrade = isSubjectPass ? gradeRes.grade : "F";
          const finalSubjGp = isSubjectPass ? gradeRes.gradePoint : 0;

          if (!isSubjectPass) {
            failedSubjs.push({ id: subj.id, name: subj.name, isOptional: Boolean(subj.is_optional) });
            if (subj.is_optional) failedOptionalCount++;
            else failedMandatoryCount++;
          }

          if (subj.is_optional) {
            if (finalSubjGp > 2.0) optionalBonus += finalSubjGp - 2.0;
          } else {
            mandatoryCount++;
            mandatoryGpSum += finalSubjGp;
          }

          subResults.push({
            subjectId: subj.id,
            subjectName: subj.name,
            isOptional: Boolean(subj.is_optional),
            marksObtained: wO,
            fullMarks,
            passMarks: effectiveConfig.passMarks,
            percentage: gradeRes.percentage,
            grade: finalSubjGrade,
            gradePoint: finalSubjGp,
            isPass: isSubjectPass,
            theory: sM?.theory,
            mcq: sM?.mcq,
            practical: sM?.practical,
          });

          compSubjectCalcs.push({
            subject: subj,
            mark: (sM as unknown as Mark) || null,
            grade: finalSubjGrade,
            gradePoint: finalSubjGp,
            effectiveFullMarks: fullMarks,
            effectivePassMarks: effectiveConfig.passMarks,
            weightedObtained: wO,
            weightedFull: fullMarks,
            componentConfig: compSubjComps,
          });
        });

        let gpa = 0;
        let grade = "F";
        let isPassed = failedMandatoryCount === 0;
        let finalTotalObt = Math.round(totalObt * 100) / 100;
        let finalTotalFull = totalFull;
        let finalPct = totalFull > 0 ? Math.round((totalObt / totalFull) * 1000) / 10 : 0;

        if (useCompBoardStandard) {
          const effectiveApplicableSubjects = applicableSubjects.map((subj, idx) => ({
            ...subj,
            full_marks: compSubjectCalcs[idx]?.weightedFull ?? subj.full_marks,
          }));
          const compBoardSummary = calculateBoardStandardSemesterSummary(
            {
              id: st.studentId,
              name: st.name,
              roll: st.roll,
              class_id: selectedClass,
              section_id: st.sectionId || null,
            } as unknown as Student,
            compSubjectCalcs,
            effectiveApplicableSubjects,
            compBoardPairs,
            gradingRules,
            { enforceComponentPass: Boolean(schoolInfo?.detailed_marks) }
          );
          gpa = compBoardSummary.displayGpa;
          grade = compBoardSummary.grade;
          isPassed = compBoardSummary.grade !== "F";
          finalTotalObt = compBoardSummary.totalMarks;
          finalTotalFull = compBoardSummary.totalFullMarks;
          finalPct = Math.round(compBoardSummary.percentage * 10) / 10;
          failedMandatoryCount = compBoardSummary.failedSubjectCount ?? 0;

          // Sync Board Standard paired & separate component-pass results back into subResults & failedSubjs
          const compPaired = compBoardSummary.pairedSubjects ?? [];
          const compPairedIdSet = new Set<string>();
          const compBoardFailed: { id: string; name: string; isOptional: boolean }[] = [];
          let compBoardFailedOpt = 0;

          for (const pair of compPaired) {
            compPairedIdSet.add(pair.paper1Subject.id);
            compPairedIdSet.add(pair.paper2Subject.id);
            for (const pid of [pair.paper1Subject.id, pair.paper2Subject.id]) {
              const sr = subResults.find((x) => x.subjectId === pid);
              if (sr) {
                sr.grade = pair.grade;
                sr.gradePoint = pair.gradePoint;
                sr.isPass = pair.isPass && pair.grade !== "F";
              }
            }
            if (!pair.isPass || pair.grade === "F") {
              compBoardFailed.push({
                id: pair.paper1Subject.id,
                name: `${pair.name} (Combined)`,
                isOptional: Boolean(pair.isOptional),
              });
              if (pair.isOptional) compBoardFailedOpt++;
            }
          }
          for (const sc of compSubjectCalcs) {
            if (compPairedIdSet.has(sc.subject.id)) continue;
            if (sc.grade === "F" || sc.gradePoint === 0) {
              const sr = subResults.find((x) => x.subjectId === sc.subject.id);
              if (sr) {
                sr.grade = "F";
                sr.gradePoint = 0;
                sr.isPass = false;
              }
              compBoardFailed.push({
                id: sc.subject.id,
                name: sc.subject.name,
                isOptional: Boolean(sc.subject.is_optional),
              });
              if (sc.subject.is_optional) compBoardFailedOpt++;
            }
          }
          failedSubjs.length = 0;
          failedSubjs.push(...compBoardFailed);
          failedOptionalCount = compBoardFailedOpt;
        } else {
          if (isPassed && mandatoryCount > 0) {
            gpa = Math.min(5.0, Math.round(((mandatoryGpSum + optionalBonus) / mandatoryCount) * 100 + 0.0001) / 100);
          }
          grade = isPassed ? getGradeFromGpa(gpa) : "F";
        }

        compEvaluated.push({
          studentId: st.studentId,
          name: st.name,
          roll: st.roll,
          sectionId: st.sectionId,
          sectionName: st.sectionName,
          gender: st.gender,
          groupName: st.groupName,
          totalMarks: finalTotalObt,
          totalFullMarks: finalTotalFull,
          percentage: finalPct,
          gpa,
          grade,
          isPassed,
          failedSubjectCount: failedSubjs.length,
          failedMandatoryCount,
          failedOptionalCount,
          failedSubjects: failedSubjs,
          subjectResults: subResults,
        });
      });

      // Determine chronological sequence so earlier exam is Baseline and later exam is Target
      const activeExamIndex = exams.findIndex((e) => e.id === selectedExam);
      const compExamIndex = exams.findIndex((e) => e.id === comparativeExamId);

      let isComparativeEarlier = false;
      if (
        comparativeExamObj?.term != null &&
        selectedExamObj?.term != null &&
        comparativeExamObj.term !== selectedExamObj.term
      ) {
        isComparativeEarlier = comparativeExamObj.term < selectedExamObj.term;
      } else {
        isComparativeEarlier =
          compExamIndex !== -1 && activeExamIndex !== -1 && compExamIndex < activeExamIndex;
      }

      const baselineSet = isComparativeEarlier ? compEvaluated : evaluatedStudentsState;
      const targetSet = isComparativeEarlier ? evaluatedStudentsState : compEvaluated;
      const baselineName = isComparativeEarlier
        ? comparativeExamObj?.name || "Baseline Exam"
        : selectedExamObj?.name || "Active Exam";
      const targetName = isComparativeEarlier
        ? selectedExamObj?.name || "Active Exam"
        : comparativeExamObj?.name || "Comparative Exam";

      const growthResult = computeLongitudinalGrowth(
        baselineSet,
        targetSet,
        baselineName,
        targetName
      );
      setLongitudinalGrowth(growthResult);
      toast.success("Longitudinal growth trajectory computed successfully.");
    } catch (err) {
      console.error("Failed to compute longitudinal growth:", err);
      toast.error("Failed to compute longitudinal comparison.");
    } finally {
      setComputingLongitudinal(false);
    }
  }, [
    comparativeExamId,
    evaluatedStudentsState,
    selectedAcademicYear,
    analyzedAcademicYear,
    activeSubjects,
    allClassSubjects,
    gradingRules,
    examSubjectConfigs,
    exams,
    selectedClass,
    selectedExam,
    selectedExamObj,
    fetchMarksForCohort,
    isBoardStandardForExam,
    schoolInfo,
    supabase,
  ]);

  const isPendingAutoAnalyze =
    loadingMaster ||
    (Boolean(selectedClass) &&
      Boolean(selectedExam) &&
      sectionsLoadedForClass !== selectedClass);

  const resultTabs = useMemo(
    () => [
      { id: "overview", label: "Overview" },
      { id: "students", label: "Students & risk", badge: studentFailureList.length },
      { id: "grades", label: "Grades & components" },
      { id: "benchmarks", label: "Benchmarks" },
      { id: "growth", label: "Growth" },
    ],
    [studentFailureList.length]
  );

  return (
    <div className="space-y-6">
      <PageHeader
        icon={BarChart2}
        title={ROUTE_TERMINOLOGY["/reports/results"].title}
        actions={
          <div className="grid grid-cols-2 sm:flex sm:flex-wrap sm:items-center gap-2 w-full sm:w-auto">
            <Button
              asChild
              variant="outline"
              size="sm"
              className={cn(
                SURFACE_MASTHEAD_OUTLINE,
                "w-full sm:w-auto min-w-0",
                !(analyzed && classOverview) && "col-span-2 sm:col-span-1"
              )}
            >
              <Link href="/reports">
                <ArrowLeft className="w-4 h-4" /> All reports
              </Link>
            </Button>
            {analyzed && classOverview && (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleExportCSV}
                  className={cn(SURFACE_MASTHEAD_OUTLINE, "w-full sm:w-auto min-w-0")}
                >
                  <Download className="w-3.5 h-3.5" /> Export CSV
                </Button>

                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="default"
                      size="sm"
                      className={cn(
                        SURFACE_MASTHEAD_PRIMARY,
                        "col-span-2 sm:col-span-1 w-full sm:w-auto"
                      )}
                    >
                      <Printer className="w-3.5 h-3.5" /> Print A4 report <ChevronDown className="w-3 h-3 opacity-70" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-64 text-xs">
                    <DropdownMenuLabel className="text-[13px] font-semibold text-muted-foreground">
                      Student breakdown (A4)
                    </DropdownMenuLabel>
                    <DropdownMenuItem
                      onClick={() => handlePrintCurrentStudentView("portrait")}
                      className="cursor-pointer font-medium"
                    >
                      <Printer className="w-3.5 h-3.5 mr-2 text-primary" />
                      Print current view (Portrait — recommended)
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={() => handlePrintCurrentStudentView("landscape")}
                      className="cursor-pointer font-medium"
                    >
                      <Printer className="w-3.5 h-3.5 mr-2 text-muted-foreground" />
                      Print current view (Landscape)
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={() => handlePrintFailedStudentsOnly("portrait")}
                      className="cursor-pointer font-medium text-[var(--danger-text)]"
                    >
                      <UserX className="w-3.5 h-3.5 mr-2" />
                      Print failed students only ({classOverview.failedAnyCount})
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={() => handlePrintAllStudents("portrait")}
                      className="cursor-pointer font-medium"
                    >
                      <Users className="w-3.5 h-3.5 mr-2 text-muted-foreground" />
                      Print all students roster ({studentFailureList.length})
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuLabel className="text-[13px] font-semibold text-muted-foreground">
                      Class summary (A4)
                    </DropdownMenuLabel>
                    <DropdownMenuItem
                      onClick={() => handlePrintSubjectRankings("portrait")}
                      className="cursor-pointer font-medium"
                    >
                      <BookOpen className="w-3.5 h-3.5 mr-2 text-muted-foreground" />
                      Print subject difficulty rankings
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={() => handlePrintComprehensiveReport("portrait")}
                      className="cursor-pointer font-semibold text-foreground"
                    >
                      <FileText className="w-3.5 h-3.5 mr-2 text-primary" />
                      Print full report
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </>
            )}
          </div>
        }
      />

      {isCurrentExamBoardStandard && (
        <div className="flex items-center justify-between gap-2.5 p-3 rounded-lg bg-[var(--success-bg)] border border-[var(--success-border)] text-[var(--success-text)] text-xs">
          <div className="flex items-center gap-2.5 min-w-0">
            <GraduationCap className="h-4 w-4 shrink-0 text-[var(--success-text)]" aria-hidden="true" />
            <div>
              <span className="font-semibold">Board standard active (Dakhil):</span>{" "}
              <span>
                Paired subjects are evaluated jointly (full 200 / pass 66). GPAs, grades, and merit ranks reflect Board standard courses.
              </span>
            </div>
          </div>
          <Popover>
            <PopoverTrigger asChild>
              <button
                type="button"
                aria-label="How Dakhil Board Standard 200/66 pairing works"
                className="inline-flex size-8 sm:size-7 shrink-0 items-center justify-center rounded-md text-[var(--success-text)] hover:bg-black/5 dark:hover:bg-white/10 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
              >
                <Info className="size-4" aria-hidden="true" />
              </button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-80 space-y-2 text-xs leading-relaxed">
              <p className="font-semibold text-foreground text-[13px]">
                Dakhil Board Standard (200 / 66)
              </p>
              <ul className="space-y-1.5 text-text-secondary list-disc pl-4">
                <li>
                  <strong className="text-foreground">Paired papers:</strong> 1st and 2nd paper subjects (such as Bangla 1st + 2nd and English 1st + 2nd) are combined into a single 200-mark course.
                </li>
                <li>
                  <strong className="text-foreground">Joint pass rule:</strong> A student passes the paired subject by scoring at least 66 combined marks (33%) across both papers rather than failing on one paper alone.
                </li>
                <li>
                  <strong className="text-foreground">Single GPA entry:</strong> The combined total determines one letter grade and grade point toward final GPA and class merit position.
                </li>
              </ul>
            </PopoverContent>
          </Popover>
        </div>
      )}

      {/* Cohort Selector Card */}
      <div className="bg-card rounded-2xl border border-border p-4 sm:p-5">
        <div className="flex flex-col lg:flex-row lg:items-end gap-3 sm:gap-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 flex-1">
            <div className="space-y-1.5">
              <Label htmlFor="results-report-class" className="text-[13px] text-muted-foreground">
                Class
              </Label>
              <Select
                value={selectedClass}
                onValueChange={(val) => {
                  setSelectedClass(val);
                  setAnalyzedAcademicYear("");
                  setLongitudinalGrowth(null);
                }}
              >
                <SelectTrigger id="results-report-class" className={cn(SURFACE_MASTHEAD_SELECT, "w-full")}>
                  <SelectValue placeholder="Select class" />
                </SelectTrigger>
                <SelectContent>
                  {classes.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="results-report-section" className="text-[13px] text-muted-foreground">
                Section
              </Label>
              <Select
                value={selectedSection}
                onValueChange={(val) => {
                  setSelectedSection(val);
                  setAnalyzedAcademicYear("");
                  setLongitudinalGrowth(null);
                }}
                disabled={!selectedClass}
              >
                <SelectTrigger id="results-report-section" className={cn(SURFACE_MASTHEAD_SELECT, "w-full")}>
                  <SelectValue placeholder="All sections" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All sections</SelectItem>
                  {sections.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="results-report-exam" className="text-[13px] text-muted-foreground">
                Examination
              </Label>
              <Select
                value={selectedExam}
                onValueChange={(val) => {
                  setSelectedExam(val);
                  setAnalyzedAcademicYear("");
                  setLongitudinalGrowth(null);
                }}
              >
                <SelectTrigger id="results-report-exam" className={cn(SURFACE_MASTHEAD_SELECT, "w-full")}>
                  <SelectValue placeholder="Select exam" />
                </SelectTrigger>
                <SelectContent>
                  {exams.map((e) => (
                    <SelectItem key={e.id} value={e.id}>
                      {e.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="results-report-session" className="text-[13px] text-muted-foreground">
                Session
              </Label>
              <Select
                value={selectedAcademicYear}
                onValueChange={(val) => {
                  setSelectedAcademicYear(val);
                  setAnalyzedAcademicYear("");
                  setLongitudinalGrowth(null);
                }}
              >
                <SelectTrigger id="results-report-session" className={cn(SURFACE_MASTHEAD_SELECT, "w-full")}>
                  <SelectValue placeholder="Select year" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All sessions</SelectItem>
                  {academicYearOptions.map((year) => (
                    <SelectItem key={year} value={year}>
                      {year}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            onClick={() => void handleAnalyze(false)}
            disabled={!selectedClass || !selectedExam || analyzing || loadingMaster}
            aria-label="Refresh results analysis"
            title="Refresh results analysis"
            className={cn(SURFACE_MASTHEAD_ICON, "self-end")}
          >
            <RotateCw
              className={cn("size-4", analyzing && "animate-spin text-primary")}
              strokeWidth={1.75}
              aria-hidden="true"
            />
          </Button>
        </div>
      </div>

      {/* Initial Prompt State (only when no class/exam is selected yet) */}
      {!analyzed && !analyzing && !isPendingAutoAnalyze && (
        <div className="rounded-2xl border border-border p-10 text-center bg-card shadow-[var(--shadow-card)]">
          <h2 className="font-semibold text-[16px] text-foreground mb-1">
            Class result analysis
          </h2>
          <p className="text-sm text-muted-foreground max-w-md mx-auto">
            Select a class and examination above to load subject difficulty, student breakdowns, and grade analytics.
          </p>
        </div>
      )}

      {/* Loading Skeleton */}
      {(analyzing || isPendingAutoAnalyze) && (
        <div className="space-y-4">
          <Skeleton className="h-24 rounded-2xl" />
          <Skeleton className="h-64 rounded-2xl" />
        </div>
      )}

      {/* Empty Result State after Analyze */}
      {analyzed && !analyzing && !isPendingAutoAnalyze && !classOverview && (
        <div className="rounded-2xl border border-border p-10 text-center bg-card shadow-[var(--shadow-card)] space-y-1.5">
          <h2 className="font-semibold text-[16px] text-foreground">
            No examination marks recorded
          </h2>
          <p className="text-sm text-muted-foreground max-w-md mx-auto">
            No marks or students were found for this class, exam, and session.
          </p>
        </div>
      )}

      {/* Analyzed Results */}
      {analyzed && !analyzing && !isPendingAutoAnalyze && classOverview && (
        <div className="space-y-6">
          {/* Compact Hairline Result Summary */}
          <div className="rounded-2xl border border-border bg-card overflow-hidden grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 sm:divide-x divide-border">
            <div className="p-4 sm:p-5">
              <p className="text-[13px] font-medium text-text-muted">Assessed</p>
              <p className="kpi-value text-2xl font-mono text-foreground tabular-nums mt-1">
                {classOverview.totalAssessed}
                <span className="text-xs font-sans font-normal text-text-muted ml-1.5">
                  / {classOverview.totalStudents}
                </span>
              </p>
              <p className="text-xs text-text-muted mt-1">{classOverview.totalSubjects} subjects</p>
            </div>

            <div className="p-4 sm:p-5">
              <p className="text-[13px] font-medium text-text-muted">Passed all</p>
              <p className="kpi-value text-2xl font-mono text-[var(--success-text)] tabular-nums mt-1">
                {classOverview.passedAllCount}
                <span className="text-xs font-sans font-medium ml-1.5">
                  ({classOverview.passedAllPercentage}%)
                </span>
              </p>
            </div>

            <div className="p-4 sm:p-5">
              <p className="text-[13px] font-medium text-text-muted">Failed (1+ subject)</p>
              <p className={`kpi-value text-2xl font-mono tabular-nums mt-1 ${classOverview.failedAnyCount > 0 ? "text-[var(--danger-text)]" : "text-foreground"}`}>
                {classOverview.failedAnyCount}
                <span className="text-xs font-sans font-medium ml-1.5">
                  ({classOverview.failedAnyPercentage}%)
                </span>
              </p>
            </div>

            <div className="p-4 sm:p-5">
              <p className="text-[13px] font-medium text-text-muted">Most failed subject</p>
              <p className="text-base font-semibold text-foreground truncate mt-1.5">
                {classOverview.mostFailedSubject?.subjectName || "None"}
              </p>
              <p className="text-xs text-text-muted mt-0.5 tabular-nums">
                {classOverview.mostFailedSubject
                  ? `${classOverview.mostFailedSubject.failedCount} failed (${classOverview.mostFailedSubject.failureRate}%)`
                  : "All passed"}
              </p>
            </div>
          </div>

          {/* Main Analytical Views — 5 Grouped VercelTabs */}
          <div className="space-y-6">
            <VercelTabs
              tabs={resultTabs}
              activeTab={activeTab}
              onTabChange={(v) => setActiveTab(v as typeof activeTab)}
              panelIdPrefix="results-panel"
            />

            {/* TAB 1: OVERVIEW (SUBJECT DIFFICULTY & FAILURE RATES) */}
            {activeTab === "overview" && (
              <div
                role="tabpanel"
                id="results-panel-overview"
                aria-labelledby="tab-overview"
                className="space-y-4"
              >
                <Card className="border-border overflow-hidden">
                  <CardHeader className="py-3.5 px-4 sm:px-5 border-b border-border bg-surface-sunken">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <CardTitle className="text-base font-semibold text-foreground">
                          Subject-wise failure &amp; difficulty rankings
                        </CardTitle>
                      </div>

                      <div className="flex items-center gap-2 w-full sm:w-auto">
                        <div className="w-full sm:w-64">
                          <div className="relative">
                            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                            <Input
                              aria-label="Search subjects"
                              placeholder="Search subject"
                              value={subjectSearchQuery}
                              onChange={(e) => setSubjectSearchQuery(e.target.value)}
                              className="pl-8 h-11 sm:h-10"
                            />
                          </div>
                        </div>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handlePrintSubjectRankings("portrait")}
                          className={cn(SURFACE_MASTHEAD_OUTLINE, "shrink-0")}
                        >
                          <Printer className="w-3.5 h-3.5 text-primary" />
                          Print subject rankings
                        </Button>
                      </div>
                    </div>
                  </CardHeader>

                  <CardContent className="p-0">
                    <div className="overflow-x-auto max-w-full">
                      <Table containerClassName="border-0 rounded-none overflow-x-auto">
                        <TableHeader>
                          <TableRow className="bg-surface-sunken">
                            <TableHead className="w-14 text-center whitespace-nowrap">Rank</TableHead>
                            <TableHead className="min-w-[180px] whitespace-nowrap">Subject details</TableHead>
                            <TableHead className="text-center w-24 whitespace-nowrap">Appeared</TableHead>
                            <TableHead className="text-center w-24 whitespace-nowrap">Passed</TableHead>
                            <TableHead className="text-center w-24 whitespace-nowrap">Failed</TableHead>
                            <TableHead className="min-w-[160px] whitespace-nowrap">Pass vs fail distribution</TableHead>
                            <TableHead className="text-center w-28 whitespace-nowrap">Failure rate</TableHead>
                            <TableHead className="text-center w-24 whitespace-nowrap">Avg score</TableHead>
                            <TableHead className="text-center w-36 whitespace-nowrap sticky right-0 z-10 bg-surface-sunken border-l border-border">Action</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {filteredSubjectStats.length === 0 ? (
                            <TableRow>
                              <TableCell colSpan={9} className="py-8 text-center text-xs text-muted-foreground">
                                No matching subjects found.
                              </TableCell>
                            </TableRow>
                          ) : (
                            filteredSubjectStats.map((stat, idx) => {
                              const isRank1 = idx === 0 && stat.failedCount > 0;
                              return (
                                <TableRow
                                  key={stat.subjectId}
                                  className={`hover:bg-surface-hover transition-colors ${isRank1 ? "bg-[var(--danger-bg)]" : ""
                                    }`}
                                >
                                  <TableCell className="text-center font-semibold">
                                    <span
                                      className={`inline-flex items-center justify-center w-6 h-6 rounded-md text-xs font-mono font-semibold ${isRank1
                                        ? "bg-destructive text-primary-foreground"
                                        : stat.failedCount > 0
                                          ? "bg-[var(--warning-bg)] text-[var(--warning-text)]"
                                          : "bg-surface-sunken text-muted-foreground"
                                        }`}
                                    >
                                      #{idx + 1}
                                    </span>
                                  </TableCell>

                                  <TableCell>
                                    <div className="font-semibold text-foreground text-xs sm:text-sm">
                                      {stat.subjectName}
                                      {stat.isOptional && (
                                        <Badge variant="outline" className="ml-1.5 text-[13px] font-normal py-0">
                                          Optional
                                        </Badge>
                                      )}
                                    </div>
                                    <div className="text-[13px] text-muted-foreground mt-0.5 tabular-nums">
                                      Full marks: {stat.fullMarks}
                                    </div>
                                  </TableCell>

                                  <TableCell className="text-center font-mono font-medium text-xs tabular-nums">
                                    {stat.totalAppeared}
                                  </TableCell>

                                  <TableCell className="text-center font-mono font-semibold text-[var(--success-text)] text-xs tabular-nums">
                                    {stat.passedCount}
                                  </TableCell>

                                  <TableCell className="text-center font-mono font-semibold text-xs tabular-nums">
                                    {stat.failedCount > 0 ? (
                                      <span className="text-[var(--danger-text)]">
                                        {stat.failedCount}
                                      </span>
                                    ) : (
                                      <span className="text-muted-foreground font-normal">0</span>
                                    )}
                                  </TableCell>

                                  <TableCell>
                                    <div className="space-y-1">
                                      <div className="h-2.5 w-full bg-surface-sunken rounded-full overflow-hidden flex">
                                        <div
                                          style={{ width: `${stat.passRate}%` }}
                                          className="bg-[var(--success)] h-full transition-[width] duration-300"
                                          title={`Pass: ${stat.passRate}%`}
                                        />
                                        <div
                                          style={{ width: `${stat.failureRate}%` }}
                                          className="bg-[var(--danger)] h-full transition-[width] duration-300"
                                          title={`Fail: ${stat.failureRate}%`}
                                        />
                                      </div>
                                      <div className="flex justify-between text-[13px] text-muted-foreground font-mono tabular-nums">
                                        <span>{stat.passRate}% pass</span>
                                        <span>{stat.failureRate}% fail</span>
                                      </div>
                                    </div>
                                  </TableCell>

                                  <TableCell className="text-center">
                                    <Badge variant="outline" className={`font-mono tabular-nums text-[13px] ${stat.failureRate >= 25 ? "bg-[var(--danger-bg)] text-[var(--danger-text)] border-[var(--danger-border)]" : stat.failureRate >= 10 ? "bg-[var(--warning-bg)] text-[var(--warning-text)] border-[var(--warning-border)]" : "bg-[var(--success-bg)] text-[var(--success-text)] border-[var(--success-border)]"}`}
                                    >
                                      {stat.failureRate}%
                                    </Badge>
                                  </TableCell>

                                  <TableCell className="text-center font-mono tabular-nums text-xs text-muted-foreground">
                                    {stat.averageMarks}
                                  </TableCell>

                                  <TableCell className="text-center whitespace-nowrap sticky right-0 z-10 bg-card border-l border-border">
                                    {stat.failedCount > 0 ? (
                                      <Button
                                        variant="outline"
                                        size="sm"
                                        onClick={() => setInspectingSubject(stat)}
                                        className="min-h-11 sm:min-h-8 px-2.5 rounded-lg whitespace-nowrap border-[var(--danger-border)] hover:border-[var(--danger)] text-[var(--danger-text)] hover:bg-[var(--danger-bg)]"
                                      >
                                        Failed students ({stat.failedCount})
                                      </Button>
                                    ) : (
                                      <span className="text-[13px] text-[var(--success-text)] font-medium whitespace-nowrap">
                                        Zero failures
                                      </span>
                                    )}
                                  </TableCell>
                                </TableRow>
                              );
                            })
                          )}
                        </TableBody>
                      </Table>
                    </div>
                  </CardContent>
                </Card>
              </div>
            )}

            {/* TAB 2: STUDENTS & RISK (STUDENT BREAKDOWN + BORDERLINE RADAR) */}
            {activeTab === "students" && (
              <div
                role="tabpanel"
                id="results-panel-students"
                aria-labelledby="tab-students"
                className="space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <SegmentedControl
                    ariaLabel="Students and risk view"
                    value={studentsSubView}
                    onValueChange={setStudentsSubView}
                    options={[
                      { value: "roster", label: "Student breakdown", badge: studentFailureList.length },
                      { value: "radar", label: "At-risk radar" },
                    ]}
                  />
                </div>

                {studentsSubView === "roster" ? (
                  <Card className="border-border overflow-hidden">
                    <CardHeader className="py-3.5 px-4 sm:px-5 border-b border-border bg-surface-sunken">
                      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                        <div>
                          <CardTitle className="text-base font-semibold text-foreground flex items-center gap-2">
                            Student-wise exam failure breakdown
                          </CardTitle>
                        </div>

                        <div className="flex items-center gap-2 flex-wrap">
                          <Select
                            value={studentFilter}
                            onValueChange={(v) =>
                              setStudentFilter(v as "all" | "failed" | "passed")
                            }
                          >
                            <SelectTrigger
                              aria-label="Filter students by pass status"
                              size="sm"
                              className={cn(SURFACE_MASTHEAD_SELECT, "w-full sm:w-[176px]")}
                            >
                              <SelectValue placeholder="All students" />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="all">
                                All students ({studentFailureList.length})
                              </SelectItem>
                              <SelectItem value="failed">
                                Failed ({classOverview.failedAnyCount})
                              </SelectItem>
                              <SelectItem value="passed">
                                Passed ({classOverview.passedAllCount})
                              </SelectItem>
                            </SelectContent>
                          </Select>

                          <div className="w-full sm:w-56">
                            <div className="relative">
                              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                              <Input
                                aria-label="Search students by roll, name, or subject"
                                placeholder="Search roll, name, or subject"
                                value={studentSearchQuery}
                                onChange={(e) => setStudentSearchQuery(e.target.value)}
                                className="pl-8 h-11 sm:h-10"
                              />
                            </div>
                          </div>

                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button
                                variant="outline"
                                size="sm"
                                className={cn(SURFACE_MASTHEAD_OUTLINE, "shrink-0")}
                              >
                                <Printer className="w-3.5 h-3.5 text-primary" />
                                Print A4 sheet
                                <ChevronDown className="w-3 h-3 opacity-60" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="w-64 text-xs">
                              <DropdownMenuLabel className="text-[13px] font-semibold text-muted-foreground">
                                Roster print options
                              </DropdownMenuLabel>
                              <DropdownMenuItem
                                onClick={() => handlePrintCurrentStudentView("portrait")}
                                className="cursor-pointer font-medium"
                              >
                                <Printer className="w-3.5 h-3.5 mr-2 text-primary" />
                                Print current view ({filteredStudentFailureList.length}) [Portrait — recommended]
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                onClick={() => handlePrintCurrentStudentView("landscape")}
                                className="cursor-pointer font-medium"
                              >
                                <Printer className="w-3.5 h-3.5 mr-2 text-muted-foreground" />
                                Print current view [Landscape]
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                onClick={() => handlePrintFailedStudentsOnly("portrait")}
                                className="cursor-pointer font-medium text-[var(--danger-text)]"
                              >
                                <UserX className="w-3.5 h-3.5 mr-2" />
                                Print failed students only ({classOverview.failedAnyCount})
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                onClick={() => handlePrintAllStudents("portrait")}
                                className="cursor-pointer font-medium"
                              >
                                <Users className="w-3.5 h-3.5 mr-2 text-muted-foreground" />
                                Print all students ({studentFailureList.length})
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </div>
                      </div>
                    </CardHeader>

                    <CardContent className="p-0">
                      <div className="overflow-x-auto">
                        <Table>
                          <TableHeader>
                            <TableRow className="bg-surface-sunken">
                              <TableHead className="w-14 font-mono text-center">Roll</TableHead>
                              <TableHead className="min-w-[170px]">Student name</TableHead>
                              {(!selectedSection || selectedSection === "all") && (
                                <TableHead className="text-center w-20">Section</TableHead>
                              )}
                              <TableHead className="text-center w-20">Subjects</TableHead>
                              <TableHead className="text-center w-32">Failed count</TableHead>
                              <TableHead className="min-w-[200px]">Failed subject list</TableHead>
                              <TableHead className="text-center w-20">Pct</TableHead>
                              <TableHead className="text-center w-20">Status</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {paginatedStudents.length === 0 ? (
                              <TableRow>
                                <TableCell colSpan={(!selectedSection || selectedSection === "all") ? 8 : 7} className="py-10 text-center text-xs text-muted-foreground">
                                  No students found matching the selected filter or search criteria.
                                </TableCell>
                              </TableRow>
                            ) : (
                              paginatedStudents.map((st) => (
                                <TableRow
                                  key={st.studentId}
                                  className={`hover:bg-surface-hover transition-colors ${st.failedCount > 0 ? "bg-[var(--danger-bg)]" : ""
                                    }`}
                                >
                                  <TableCell className="font-mono text-center font-semibold text-xs tabular-nums">
                                    {st.roll}
                                  </TableCell>

                                  <TableCell>
                                    <Link
                                      href={`/students/${st.studentId}`}
                                      className="font-semibold text-foreground text-xs sm:text-sm hover:text-primary transition-colors"
                                    >
                                      {st.name}
                                    </Link>
                                  </TableCell>

                                  {(!selectedSection || selectedSection === "all") && (
                                    <TableCell className="text-center text-xs text-muted-foreground">
                                      {st.sectionName}
                                    </TableCell>
                                  )}

                                  <TableCell className="text-center font-mono text-xs text-muted-foreground tabular-nums">
                                    {st.totalSubjectsAssessed}
                                  </TableCell>

                                  <TableCell className="text-center">
                                    {st.failedCount > 0 ? (
                                      <Badge variant="destructive" className="py-0.5 px-2 bg-[var(--danger-bg)] text-[var(--danger-text)] border border-[var(--danger-border)]" >
                                        {st.failedCount} {st.failedCount === 1 ? "subject" : "subjects"} failed
                                      </Badge>
                                    ) : (
                                      <Badge variant="secondary" className="font-semibold py-0.5 px-2 bg-[var(--success-bg)] text-[var(--success-text)] border border-[var(--success-border)]" >
                                        0 failed
                                      </Badge>
                                    )}
                                  </TableCell>

                                  <TableCell>
                                    {st.failedCount > 0 ? (
                                      <div className="flex flex-wrap items-center gap-1.5">
                                        {st.failedSubjects.map((sub, i) => (
                                          <span
                                            key={i}
                                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[var(--danger-bg)] font-semibold text-[13px] text-[var(--danger-text)] border border-[var(--danger-border)]"
                                          >
                                            {sub.name}
                                            {sub.isOptional && (
                                              <span className="text-[13px] font-normal text-[var(--danger-text)]">
                                                (Opt)
                                              </span>
                                            )}
                                          </span>
                                        ))}
                                      </div>
                                    ) : (
                                      <span className="text-[13px] text-[var(--success-text)] font-medium">
                                        Passed all assessed subjects
                                      </span>
                                    )}
                                  </TableCell>

                                  <TableCell className="text-center font-mono text-xs font-semibold tabular-nums">
                                    {st.percentage}%
                                  </TableCell>

                                  <TableCell className="text-center">
                                    {st.status === "FAILED" ? (
                                      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[13px] font-semibold bg-[var(--danger-bg)] text-[var(--danger-text)]">
                                        Fail
                                      </span>
                                    ) : st.status === "PASSED" ? (
                                      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[13px] font-semibold bg-[var(--success-bg)] text-[var(--success-text)]">
                                        Pass
                                      </span>
                                    ) : (
                                      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[13px] font-semibold bg-surface-sunken text-muted-foreground">
                                        Unassessed
                                      </span>
                                    )}
                                  </TableCell>
                                </TableRow>
                              ))
                            )}
                          </TableBody>
                        </Table>
                      </div>
                      {totalStudentPages > 1 && (
                        <div className="flex flex-col sm:flex-row items-center justify-between gap-2 px-4 py-3 border-t border-border bg-surface-sunken text-xs text-muted-foreground">
                          <span className="tabular-nums">
                            Showing{" "}
                            <strong className="text-foreground">
                              {(currentStudentPage - 1) * STUDENT_PAGE_SIZE + 1}–
                              {Math.min(currentStudentPage * STUDENT_PAGE_SIZE, filteredStudentFailureList.length)}
                            </strong>{" "}
                            of <strong className="text-foreground">{filteredStudentFailureList.length}</strong> students
                          </span>
                          <div className="flex items-center gap-2">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="px-3"
                              disabled={currentStudentPage <= 1}
                              onClick={() => setStudentPage((p) => Math.max(1, p - 1))}
                            >
                              Previous
                            </Button>
                            <span className="font-mono tabular-nums px-2 text-foreground font-semibold">
                              Page {currentStudentPage} / {totalStudentPages}
                            </span>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="px-3"
                              disabled={currentStudentPage >= totalStudentPages}
                              onClick={() => setStudentPage((p) => Math.min(totalStudentPages, p + 1))}
                            >
                              Next
                            </Button>
                          </div>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                ) : comprehensiveAnalytics ? (
                  <BorderlineRadarTab
                    radar={comprehensiveAnalytics.borderlineRadar}
                    onPrintRemedial={handlePrintRemedial}
                  />
                ) : null}
              </div>
            )}

            {/* TAB 3: GRADES & COMPONENTS (GPA DISTRIBUTION + COMPONENT GAPS) */}
            {activeTab === "grades" && (
              <div
                role="tabpanel"
                id="results-panel-grades"
                aria-labelledby="tab-grades"
                className="space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <SegmentedControl
                    ariaLabel="Grades and components view"
                    value={gradesSubView}
                    onValueChange={setGradesSubView}
                    options={[
                      { value: "distribution", label: "GPA distribution" },
                      { value: "component", label: "Component gaps" },
                    ]}
                  />
                </div>

                {gradesSubView === "distribution" ? (
                  comprehensiveAnalytics ? (
                    <GpaDistributionTab
                      distribution={comprehensiveAnalytics.gpaDistribution}
                      onPrint={handlePrintGpaDistribution}
                    />
                  ) : null
                ) : comprehensiveAnalytics ? (
                  <ComponentGapTab componentGap={comprehensiveAnalytics.componentGap} />
                ) : null}
              </div>
            )}

            {/* TAB 4: BENCHMARKS (SECTION BENCHMARKS + MERIT EXCELLENCE) */}
            {activeTab === "benchmarks" && (
              <div
                role="tabpanel"
                id="results-panel-benchmarks"
                aria-labelledby="tab-benchmarks"
                className="space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <SegmentedControl
                    ariaLabel="Benchmarks and merit view"
                    value={benchmarksSubView}
                    onValueChange={setBenchmarksSubView}
                    options={[
                      { value: "benchmark", label: "Section benchmarks" },
                      { value: "merit", label: "Merit & excellence" },
                    ]}
                  />
                </div>

                {benchmarksSubView === "benchmark" ? (
                  comprehensiveAnalytics ? (
                    <SectionBenchmarkTab
                      benchmark={comprehensiveAnalytics.sectionBenchmark}
                      onPrint={handlePrintSectionBenchmark}
                    />
                  ) : null
                ) : comprehensiveAnalytics ? (
                  <MeritExcellenceTab
                    merit={comprehensiveAnalytics.meritExcellence}
                    onPrint={handlePrintMeritExcellence}
                  />
                ) : null}
              </div>
            )}

            {/* TAB 5: LONGITUDINAL GROWTH */}
            {activeTab === "growth" && (
              <div
                role="tabpanel"
                id="results-panel-growth"
                aria-labelledby="tab-growth"
                className="space-y-4"
              >
                <LongitudinalGrowthTab
                  availableExams={exams}
                  selectedExamId={selectedExam}
                  comparativeExamId={comparativeExamId}
                  onSelectComparativeExam={setComparativeExamId}
                  growth={longitudinalGrowth}
                  loading={computingLongitudinal}
                  onCompute={handleComputeLongitudinal}
                  onPrint={handlePrintLongitudinal}
                />
              </div>
            )}
          </div>
        </div>
      )}

      {/* Inspect Failed Students Dialog Modal */}
      <Dialog
        open={Boolean(inspectingSubject)}
        onOpenChange={(open) => {
          if (!open) setInspectingSubject(null);
        }}
      >
        <DialogContent className="max-w-4xl lg:max-w-5xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <div className="flex items-center justify-between gap-3 flex-wrap pr-8">
              <DialogTitle className="text-base sm:text-lg font-semibold flex items-center gap-2">
                <AlertCircle className="w-5 h-5 text-[var(--danger-text)]" />
                Failed students — {inspectingSubject?.subjectName}
              </DialogTitle>
              {inspectingSubject && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => handlePrintSubjectInspection(inspectingSubject)}
                  className="min-h-11 sm:min-h-8 gap-1.5 px-2.5 rounded-lg border-[var(--danger-border)] text-[var(--danger-text)] hover:bg-[var(--danger-bg)]"
                >
                  <Printer className="w-3.5 h-3.5 text-[var(--danger-text)]" />
                  Print A4 list
                </Button>
              )}
            </div>
            <DialogDescription className="text-xs text-muted-foreground">
              {inspectingSubject?.failedCount} students scored below the passing threshold in this subject (Full marks: {inspectingSubject?.fullMarks}).
              {classOverview?.isCombinedEvaluation && (
                <span className="block mt-0.5 text-[var(--info-text)] font-medium">
                  Reflects Term {selectedExamObj?.term} combined continuous assessment ({classOverview.mctExamName} + {classOverview.semesterExamName}).
                </span>
              )}
            </DialogDescription>
          </DialogHeader>

          <div className="mt-4 border rounded-lg overflow-x-auto border-border">
            <Table className="min-w-[560px]">
              <TableHeader className="bg-surface-sunken">
                <TableRow>
                  <TableHead className="w-16 font-mono text-center">Roll</TableHead>
                  <TableHead>Student name</TableHead>
                  <TableHead className="w-20 text-center">Section</TableHead>
                  {classOverview?.isCombinedEvaluation && (
                    <>
                      <TableHead className="w-24 text-center font-mono">
                        {classOverview.mctExamName || "MCT"}
                      </TableHead>
                      <TableHead className="w-24 text-center font-mono">
                        {classOverview.semesterExamName || "Semester"}
                      </TableHead>
                    </>
                  )}
                  <TableHead className="w-28 text-center">
                    {classOverview?.isCombinedEvaluation ? "Combined total" : "Marks"}
                  </TableHead>
                  <TableHead className="w-20 text-center">Grade</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {inspectingSubject?.failedStudents.map((st) => (
                  <TableRow key={st.id} className="hover:bg-surface-hover">
                    <TableCell className="font-mono text-center font-semibold tabular-nums">
                      {st.roll}
                    </TableCell>
                    <TableCell className="font-medium text-foreground">
                      <Link
                        href={`/students/${st.id}`}
                        className="text-primary hover:opacity-80 transition-opacity"
                      >
                        {st.name}
                      </Link>
                    </TableCell>
                    <TableCell className="text-center text-xs text-muted-foreground">
                      {st.sectionName}
                    </TableCell>
                    {classOverview?.isCombinedEvaluation && (
                      <>
                        <TableCell className="text-center font-mono text-xs text-muted-foreground tabular-nums">
                          {st.mctMarks !== undefined ? st.mctMarks : "—"}
                        </TableCell>
                        <TableCell className="text-center font-mono text-xs text-muted-foreground tabular-nums">
                          {st.semesterMarks !== undefined ? st.semesterMarks : "—"}
                        </TableCell>
                      </>
                    )}
                    <TableCell className="text-center font-mono font-semibold text-[var(--danger-text)] tabular-nums">
                      {st.marksObtained} / {st.fullMarks}
                    </TableCell>
                    <TableCell className="text-center">
                      <Badge variant="destructive" className="font-mono">
                        {st.grade}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          <div className="mt-4 flex justify-between items-center text-xs text-muted-foreground">
            <span className="flex items-center gap-1.5">
              <Info className="w-3.5 h-3.5" />
              Click any student&apos;s name to open their individual profile.
            </span>
            <Button variant="outline" size="sm" onClick={() => setInspectingSubject(null)}

            >
              Close
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

