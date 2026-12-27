"use client";

import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { createClient } from "@/lib/supabase/client";
import { fetchAllPages } from "@/lib/supabase/fetch-all";
import { getDhakaDateString, formatDhakaDate } from "@/lib/date-utils";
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
import { getCachedSchoolInfo, invalidateMasterCache } from "@/lib/cache/master-data-cache";
import { cn, compareEnglishNames, escapeHtml, sortByEnglishName } from "@/lib/utils";
import { generateDocumentCode } from "@/lib/document-codes";
import {
  DASH_CARD,
  DASH_SECTION_TITLE,
} from "@/components/dashboard/dashboard-chrome";
import { ExamKpiStrip, type ExamKpiItem } from "./ExamKpiStrip";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { DatePicker } from "@/components/ui/date-picker";
import { EmptyState } from "@/components/ui/empty-state";
import { Button } from "@/components/ui/button";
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
  TableFooter,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { TableSkeleton } from "@/components/feedback/table-skeleton";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogClose,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import {
  Plus,
  Pencil,
  Trash2,
  CheckCircle,
  Printer,
  FileText,
  Clock,
  Search,
  X,
  Coins,
  SlidersHorizontal,
  Send,
  UserCheck,
  FileCheck2,
} from "lucide-react";
import { DropdownMenu } from "@/components/ui/dropdown-menu";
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

function createEmptyForm(): PaperDistFormData {
  return {
    class_id: "",
    section_id: "",
    subject_id: "",
    teacher_id: "",
    recheck_teacher_id: "",
    total_copies: "",
    date_given: "",
    date_returned: "",
    date_received_from_hall: getDhakaDateString(),
    notes: "",
  };
}

function formatBillCurrency(amount: number): string {
  return amount.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function PaperCheckingTab({
  exams,
  selectedExamId: controlledExamId,
  onSelectExam,
  onDirtyChange,
}: {
  exams: Exam[];
  selectedExamId?: string;
  onSelectExam?: (examId: string) => void;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const isExamControlled = controlledExamId !== undefined;
  const [internalExam, setInternalExam] = useState("");
  const selectedExam = isExamControlled ? controlledExamId : internalExam;
  const setSelectedExam = (next: string) => {
    if (onSelectExam) onSelectExam(next);
    else setInternalExam(next);
  };

  const [loadedExamId, setLoadedExamId] = useState("");
  const distReqIdRef = useRef(0);
  const schedReqIdRef = useRef(0);
  const updatingRowIdRef = useRef<string | null>(null);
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
  const [selectedDistIds, setSelectedDistIds] = useState<Set<string>>(new Set());
  const [batchUpdating, setBatchUpdating] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<PaperDistFormData>(createEmptyForm);
  const [isFieldDisabled, setIsFieldDisabled] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [idToDelete, setIdToDelete] = useState<string | null>(null);

  const [schoolInfo, setSchoolInfo] = useState<SchoolInfo | null>(null);
  const [activeSubTab, setActiveSubTab] = useState<
    "distributions" | "recheck" | "remuneration"
  >("distributions");
  const [remunerationStatusFilter, setRemunerationStatusFilter] = useState<
    "all" | "returned"
  >("all");
  const [classRatesModalOpen, setClassRatesModalOpen] =
    useState<boolean>(false);

  useEffect(() => {
    onDirtyChange?.(dialogOpen || classRatesModalOpen);
    return () => {
      onDirtyChange?.(false);
    };
  }, [onDirtyChange, dialogOpen, classRatesModalOpen]);
  const [editingClassRates, setEditingClassRates] = useState<
    Record<string, string>
  >({});
  const [editingClassRecheckRates, setEditingClassRecheckRates] = useState<
    Record<string, string>
  >({});
  const [savingClassRates, setSavingClassRates] = useState<boolean>(false);
  const [includeOralInBill, setIncludeOralInBill] = useState<boolean>(true);
  const [oralSubjectNames, setOralSubjectNames] = useState<string[]>([
    "Noorani Oral",
    "Quran Oral",
  ]);

  useEffect(() => {
    const syncOralPreferences = () => {
      if (typeof window === "undefined") return;
      const savedOralBill = localStorage.getItem("include_oral_in_paper_bill");
      if (savedOralBill !== null) {
        try {
          setIncludeOralInBill(JSON.parse(savedOralBill));
        } catch (err) {
          console.warn(
            "[PaperCheckingTab] Failed to parse include_oral_in_paper_bill:",
            err
          );
        }
      }
      const savedSubs = localStorage.getItem("oral_subject_names");
      if (savedSubs) {
        try {
          const parsed = JSON.parse(savedSubs);
          if (Array.isArray(parsed) && parsed.length > 0)
            setOralSubjectNames(parsed);
        } catch (err) {
          console.warn(
            "[PaperCheckingTab] Failed to parse oral_subject_names:",
            err
          );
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

  const handleFormChange = (
    field: keyof PaperDistFormData,
    value: string
  ) => {
    setForm((prev) => {
      const next = { ...prev, [field]: value };
      if (field === "class_id") {
        next.section_id = "";
        next.subject_id = "";
      }
      if (
        field === "subject_id" ||
        field === "section_id" ||
        field === "class_id"
      ) {
        const classId = next.class_id;
        const sectionId = next.section_id;
        const subjectId = next.subject_id;
        if (classId && subjectId) {
          const match = routines.find(
            (r) =>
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
  const queryClient = useQueryClient();

  useEffect(() => {
    const load = async () => {
      let loadedClasses: ClassInfo[] = [];
      try {
        const { data: primaryClasses, error: classErr } = await supabase
          .from("classes")
          .select(
            "id, name, numeric_value, paper_checking_rate, paper_recheck_rate"
          )
          .order("numeric_value");
        if (!classErr && primaryClasses) {
          loadedClasses = primaryClasses;
        } else {
          const { data: fallbackClasses, error: fbClassErr } = await supabase
            .from("classes")
            .select("id, name, numeric_value")
            .order("numeric_value");
          if (fbClassErr) toast.error("Failed to load classes");
          loadedClasses = (fallbackClasses || []).map((c) => ({
            ...c,
            paper_checking_rate: 0,
            paper_recheck_rate: 0,
          }));
        }
      } catch {
        const { data: fallbackClasses, error: fbClassErr } = await supabase
          .from("classes")
          .select("id, name, numeric_value")
          .order("numeric_value");
        if (fbClassErr) toast.error("Failed to load classes");
        loadedClasses = (fallbackClasses || []).map((c) => ({
          ...c,
          paper_checking_rate: 0,
          paper_recheck_rate: 0,
        }));
      }

      const [subjectRes, teacherRes, sectionRes, routineRes, cachedSchool] =
        await Promise.all([
          fetchAllPages((from, to) =>
            supabase
              .from("subjects")
              .select("id, name, class_id")
              .order("id", { ascending: true })
              .range(from, to)
          ),
          supabase
            .from("teachers")
            .select("id, name, designation, phone, subject_specialty")
            .order("name"),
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

      if (
        subjectRes.error ||
        teacherRes.error ||
        sectionRes.error ||
        routineRes.error
      ) {
        toast.error("Failed to load paper checking metadata");
      }

      setClasses(loadedClasses);
      const initialMap: Record<string, string> = {};
      const initialRecheckMap: Record<string, string> = {};
      loadedClasses.forEach((c) => {
        initialMap[c.id] =
          c.paper_checking_rate !== undefined && c.paper_checking_rate !== null
            ? String(c.paper_checking_rate)
            : "0";
        initialRecheckMap[c.id] =
          c.paper_recheck_rate !== undefined && c.paper_recheck_rate !== null
            ? String(c.paper_recheck_rate)
            : "0";
      });
      setEditingClassRates(initialMap);
      setEditingClassRecheckRates(initialRecheckMap);

      if (subjectRes.data) setSubjects(subjectRes.data);
      if (teacherRes.data) setTeachers(sortByEnglishName(teacherRes.data));
      if (sectionRes.data) setSections(sectionRes.data);
      if (routineRes.data) setRoutines(routineRes.data);
      if (cachedSchool) {
        setSchoolInfo(cachedSchool);
        if (
          cachedSchool.include_oral_in_bill !== undefined &&
          cachedSchool.include_oral_in_bill !== null
        ) {
          const dbOralFlag = Boolean(cachedSchool.include_oral_in_bill);
          setIncludeOralInBill(dbOralFlag);
          if (typeof window !== "undefined") {
            localStorage.setItem(
              "include_oral_in_paper_bill",
              JSON.stringify(dbOralFlag)
            );
          }
        }
        if (
          cachedSchool.oral_subject_names &&
          Array.isArray(cachedSchool.oral_subject_names) &&
          cachedSchool.oral_subject_names.length > 0
        ) {
          setOralSubjectNames(cachedSchool.oral_subject_names);
          if (typeof window !== "undefined") {
            localStorage.setItem(
              "oral_subject_names",
              JSON.stringify(cachedSchool.oral_subject_names)
            );
          }
        }
      }
    };
    void load();
  }, [supabase]);

  const handleSaveClassRatesFromTab = async () => {
    setSavingClassRates(true);
    try {
      const updatePromises = classes.map((c) => {
        const numVal = Math.max(0, parseFloat(editingClassRates[c.id]) || 0);
        const recheckVal = Math.max(
          0,
          parseFloat(editingClassRecheckRates[c.id]) || 0
        );
        return supabase
          .from("classes")
          .update({
            paper_checking_rate: numVal,
            paper_recheck_rate: recheckVal,
          })
          .eq("id", c.id);
      });
      const updateResults = await Promise.all(updatePromises);
      const failedUpdate = updateResults.find((res) => res.error);
      if (failedUpdate?.error) throw failedUpdate.error;
      setClasses((prev) =>
        prev.map((c) => ({
          ...c,
          paper_checking_rate: Math.max(
            0,
            parseFloat(editingClassRates[c.id]) || 0
          ),
          paper_recheck_rate: Math.max(
            0,
            parseFloat(editingClassRecheckRates[c.id]) || 0
          ),
        }))
      );
      invalidateMasterCache("classes");
      setClassRatesModalOpen(false);
      toast.success("Class-wise checking & rechecking rates saved");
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
    classes.forEach((c) => {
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
    toast.info(
      "Applied preset: Main checking (BDT 2/3/4) & Recheck (BDT 1/1.5/2). Click Save to store."
    );
  };

  const openClassRatesModal = useCallback(() => {
    const initialMap: Record<string, string> = {};
    const initialRecheckMap: Record<string, string> = {};
    classes.forEach((c) => {
      initialMap[c.id] =
        c.paper_checking_rate !== undefined && c.paper_checking_rate !== null
          ? String(c.paper_checking_rate)
          : "0";
      initialRecheckMap[c.id] =
        c.paper_recheck_rate !== undefined && c.paper_recheck_rate !== null
          ? String(c.paper_recheck_rate)
          : "0";
    });
    setEditingClassRates(initialMap);
    setEditingClassRecheckRates(initialRecheckMap);
    setClassRatesModalOpen(true);
  }, [classes, setEditingClassRates, setEditingClassRecheckRates, setClassRatesModalOpen]);

  const loadDistributions = useCallback(
    async (examId: string, silent = false) => {
      if (!examId) return;
      const reqId = ++distReqIdRef.current;
      if (!silent) setLoading(true);
      try {
        const { data, error } = await fetchAllPages((from, to) =>
          supabase
            .from("exam_paper_distributions")
            .select(
              "id, exam_id, class_id, section_id, subject_id, teacher_id, recheck_teacher_id, total_copies, date_given, date_returned, date_received_from_hall, date_recheck_given, date_recheck_returned, recheck_status, status, notes"
            )
            .eq("exam_id", examId)
            .order("date_given")
            .order("id", { ascending: true })
            .range(from, to)
        );
        if (reqId !== distReqIdRef.current) return;
        if (error) {
          const { data: fallbackData, error: fbError } = await fetchAllPages(
            (from, to) =>
              supabase
                .from("exam_paper_distributions")
                .select(
                  "id, exam_id, class_id, section_id, subject_id, teacher_id, total_copies, date_given, date_returned, date_received_from_hall, status, notes"
                )
                .eq("exam_id", examId)
                .order("date_given")
                .order("id", { ascending: true })
                .range(from, to)
          );
          if (reqId !== distReqIdRef.current) return;
          if (fbError) {
            setDistributions([]);
            toast.error("Failed to load distributions");
          } else {
            setDistributions(
              (fallbackData || []).map((d) => ({
                ...d,
                recheck_teacher_id: null,
              }))
            );
          }
        } else {
          setDistributions(data || []);
        }
        setLoadedExamId(examId);
      } catch {
        if (reqId === distReqIdRef.current) {
          setDistributions([]);
          setLoadedExamId(examId);
          toast.error("Failed to load distributions");
        }
      } finally {
        if (!silent && reqId === distReqIdRef.current) {
          setLoading(false);
        }
      }
    },
    [supabase]
  );

  const loadSchedules = useCallback(
    async (examId: string) => {
      if (!examId) return;
      const reqId = ++schedReqIdRef.current;
      try {
        const { data, error } = await fetchAllPages((from, to) =>
          supabase
            .from("exam_schedules")
            .select("id, class_id, subject_id, exam_date, start_time, end_time")
            .eq("exam_id", examId)
            .order("id", { ascending: true })
            .range(from, to)
        );
        if (reqId !== schedReqIdRef.current) return;
        if (error) {
          setSchedules([]);
          toast.error("Failed to load exam schedules");
          return;
        }
        setSchedules(data || []);
      } catch {
        if (reqId === schedReqIdRef.current) {
          setSchedules([]);
          toast.error("Failed to load exam schedules");
        }
      }
    },
    [supabase]
  );

  useEffect(() => {
    distReqIdRef.current++;
    schedReqIdRef.current++;
    setDistributions([]);
    setSchedules([]);
    setLoadedExamId("");
    setSelectedStatus("all");
    setSelectedDate("all");
    setSearchQuery("");
    setRemunerationStatusFilter("all");
    setDialogOpen(false);
    setDeleteConfirmOpen(false);
    setEditingId(null);
    setIdToDelete(null);

    if (selectedExam) {
      Promise.resolve().then(() => {
        void loadDistributions(selectedExam);
        void loadSchedules(selectedExam);
      });
    }
  }, [selectedExam, loadDistributions, loadSchedules]);

  const isExamDataLoading =
    Boolean(selectedExam) && (loading || loadedExamId !== selectedExam);

  const availableDates = useMemo(() => {
    const dates = schedules
      .map((s) => s.exam_date)
      .filter((d): d is string => Boolean(d && d.trim()));
    return Array.from(new Set(dates)).sort();
  }, [schedules]);

  useEffect(() => {
    const todayStr = getDhakaDateString();
    const targetDate = availableDates.includes(todayStr) ? todayStr : "all";
    Promise.resolve().then(() => {
      setSelectedDate((prev) => (prev !== targetDate ? targetDate : prev));
    });
  }, [availableDates]);

  const classMap = useMemo(
    () => new Map(classes.map((c) => [c.id, c])),
    [classes]
  );
  const sectionMap = useMemo(
    () => new Map(sections.map((s) => [s.id, s])),
    [sections]
  );
  const sectionsByClassMap = useMemo(() => {
    const map = new Map<string, SectionInfo[]>();
    for (const s of sections) {
      const list = map.get(s.class_id);
      if (list) list.push(s);
      else map.set(s.class_id, [s]);
    }
    return map;
  }, [sections]);
  const subjectMap = useMemo(
    () => new Map(subjects.map((s) => [s.id, s])),
    [subjects]
  );
  const teacherMap = useMemo(
    () => new Map(teachers.map((t) => [t.id, t])),
    [teachers]
  );
  const routineTeacherMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of routines) {
      const key = `${r.class_id}||${r.section_id}||${r.subject_id}`;
      if (!map.has(key) && r.teacher_id) {
        map.set(key, r.teacher_id);
      }
    }
    return map;
  }, [routines]);

  const getRoutineTeacherId = useCallback(
    (classId: string, sectionId: string | null, subjectId: string) => {
      if (sectionId) {
        const exact = routineTeacherMap.get(`${classId}||${sectionId}||${subjectId}`);
        if (exact) return exact;
      }
      // Fallback to class-level subject teacher when sectionId is null or not mapped
      const classFallback = routines.find(
        (r) => r.class_id === classId && r.subject_id === subjectId && r.teacher_id
      );
      return classFallback?.teacher_id || "";
    },
    [routineTeacherMap, routines]
  );

  const getClassName = useCallback(
    (id: string) => classMap.get(id)?.name || "â€”",
    [classMap]
  );
  const getSectionName = useCallback(
    (id: string | null) => {
      if (!id) return "";
      return sectionMap.get(id)?.name || "";
    },
    [sectionMap]
  );
  const getClassNameWithSection = useCallback(
    (dist: Distribution) => {
      const cls = getClassName(dist.class_id);
      const sec = getSectionName(dist.section_id);
      return sec ? `${cls} - ${sec}` : cls;
    },
    [getClassName, getSectionName]
  );
  const getSubjectName = useCallback(
    (id: string) => subjectMap.get(id)?.name || "â€”",
    [subjectMap]
  );
  const getTeacherName = useCallback(
    (id: string) => teacherMap.get(id)?.name || "â€”",
    [teacherMap]
  );
  const getTeacherDesignation = useCallback(
    (id: string) => teacherMap.get(id)?.designation || "â€”",
    [teacherMap]
  );

  const formatDate = useCallback((d: string | null | undefined) => {
    const clean = normalizePaperDate(d);
    if (!clean) return "â€”";
    const formatted = formatDhakaDate(clean);
    return formatted === "-" ? "â€”" : formatted;
  }, []);

  const displayRows = useMemo(() => {
    const selectedScheduleKeys =
      selectedDate === "all"
        ? null
        : new Set(
            schedules
              .filter((s) => s.exam_date === selectedDate)
              .map((s) => `${s.class_id}||${s.subject_id}`)
          );

    const matchedDists = selectedScheduleKeys
      ? distributions.filter((d) =>
          selectedScheduleKeys.has(`${d.class_id}||${d.subject_id}`)
        )
      : distributions;

    const processedDists: Distribution[] = [];
    const distsByClassSubj: { [key: string]: Distribution[] } = {};

    matchedDists.forEach((d) => {
      const key = `${d.class_id}||${d.subject_id}`;
      if (!distsByClassSubj[key]) distsByClassSubj[key] = [];
      distsByClassSubj[key].push(d);
    });

    Object.keys(distsByClassSubj).forEach((key) => {
      const [classId] = key.split("||");
      const classSections = sectionsByClassMap.get(classId) ?? [];
      const list = distsByClassSubj[key];

      if (classSections.length === 0) {
        const d = list.find((x) => !x.section_id);
        if (d) processedDists.push(d);
      } else {
        const unmatched = [...list];
        const matchedSecs = new Set<string>();

        classSections.forEach((sec) => {
          const idx = unmatched.findIndex((x) => x.section_id === sec.id);
          if (idx !== -1) {
            processedDists.push(unmatched[idx]);
            matchedSecs.add(sec.id);
            unmatched.splice(idx, 1);
          }
        });

        classSections.forEach((sec) => {
          if (!matchedSecs.has(sec.id)) {
            const idx = unmatched.findIndex((x) => !x.section_id);
            if (idx !== -1) {
              processedDists.push({
                ...unmatched[idx],
                section_id: sec.id,
              });
              matchedSecs.add(sec.id);
              unmatched.splice(idx, 1);
            }
          }
        });
      }
    });

    const activeSchedules =
      selectedDate === "all"
        ? schedules
        : schedules.filter((s) => s.exam_date === selectedDate);

    const uniqueActive: { [key: string]: ScheduleInfo } = {};
    activeSchedules.forEach((s) => {
      const key = `${s.class_id}||${s.subject_id}`;
      if (!uniqueActive[key]) {
        uniqueActive[key] = s;
      }
    });

    const rows = [...processedDists];
    const existingRowKeys = new Set(
      rows.map(
        (r) => `${r.class_id}||${r.section_id || "none"}||${r.subject_id}`
      )
    );

    Object.values(uniqueActive).forEach((schedule) => {
      const classSections = sectionsByClassMap.get(schedule.class_id) ?? [];
      if (classSections.length === 0) {
        const key = `${schedule.class_id}||none||${schedule.subject_id}`;
        if (!existingRowKeys.has(key)) {
          existingRowKeys.add(key);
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
        classSections.forEach((sec) => {
          const key = `${schedule.class_id}||${sec.id}||${schedule.subject_id}`;
          if (!existingRowKeys.has(key)) {
            existingRowKeys.add(key);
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
  }, [schedules, distributions, sectionsByClassMap, selectedDate, selectedExam]);

  const scheduleStartTimeMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of schedules) {
      const key = `${s.class_id}||${s.subject_id}`;
      if (!map.has(key) && s.start_time) {
        map.set(key, s.start_time);
      }
    }
    return map;
  }, [schedules]);

  const sortedDisplayRows = useMemo(() => {
    return [...displayRows].sort((a, b) => {
      const valA = classMap.get(a.class_id)?.numeric_value ?? 999;
      const valB = classMap.get(b.class_id)?.numeric_value ?? 999;

      if (valA !== valB) return valA - valB;

      const timeA = scheduleStartTimeMap.get(`${a.class_id}||${a.subject_id}`) || "";
      const timeB = scheduleStartTimeMap.get(`${b.class_id}||${b.subject_id}`) || "";
      return timeA.localeCompare(timeB);
    });
  }, [displayRows, classMap, scheduleStartTimeMap]);

  const filteredDisplayRows = useMemo(() => {
    return sortedDisplayRows.filter((d) => {
      if (selectedStatus === "pending" && d.status !== "pending") return false;
      if (selectedStatus === "returned" && d.status !== "returned")
        return false;
      if (
        selectedStatus === "unassigned" &&
        d.status !== "pending_distribution"
      )
        return false;

      if (debouncedSearch.trim()) {
        const query = debouncedSearch.toLowerCase().trim();
        const clsName = getClassNameWithSection(d).toLowerCase();
        const subjName = getSubjectName(d.subject_id).toLowerCase();
        const teacherId =
          d.status === "pending_distribution"
            ? getRoutineTeacherId(d.class_id, d.section_id, d.subject_id)
            : d.teacher_id;
        const tName = teacherId ? getTeacherName(teacherId).toLowerCase() : "";
        const recheckName = d.recheck_teacher_id
          ? getTeacherName(d.recheck_teacher_id).toLowerCase()
          : "";

        if (
          !clsName.includes(query) &&
          !subjName.includes(query) &&
          !tName.includes(query) &&
          !recheckName.includes(query)
        ) {
          return false;
        }
      }

      return true;
    });
  }, [
    sortedDisplayRows,
    selectedStatus,
    debouncedSearch,
    getClassNameWithSection,
    getRoutineTeacherId,
    getTeacherName,
    getSubjectName,
  ]);

  const filteredSections = useMemo(() => {
    if (!form.class_id) return [];
    return sections.filter((s) => s.class_id === form.class_id);
  }, [sections, form.class_id]);

  const filteredSubjects = useMemo(() => {
    if (!form.class_id) return [];
    return subjects.filter((s) => s.class_id === form.class_id);
  }, [subjects, form.class_id]);

  const handleAdd = () => {
    setEditingId(null);
    setForm(createEmptyForm());
    setIsFieldDisabled(false);
    setDialogOpen(true);
  };

  const handleEdit = (dist: Distribution) => {
    setEditingId(dist.id);
    setForm({
      class_id: dist.class_id,
      section_id: dist.section_id || "",
      subject_id: dist.subject_id,
      teacher_id: dist.teacher_id,
      recheck_teacher_id: dist.recheck_teacher_id || "",
      total_copies: String(dist.total_copies),
      date_given: normalizePaperDate(dist.date_given) || "",
      date_returned: normalizePaperDate(dist.date_returned) || "",
      date_received_from_hall:
        normalizePaperDate(dist.date_received_from_hall) || "",
      notes: dist.notes || "",
    });
    setIsFieldDisabled(true);
    setDialogOpen(true);
  };

  const handleAssign = (d: Distribution) => {
    const routineTeacherId = getRoutineTeacherId(
      d.class_id,
      d.section_id,
      d.subject_id
    );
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
      date_received_from_hall: getDhakaDateString(),
      notes: "",
    });
    setIsFieldDisabled(true);
    setDialogOpen(true);
  };

  const handleBulkDistribute = async () => {
    if (!selectedExam) return;
    const todayStr = getDhakaDateString();
    const allUnassigned = displayRows.filter(
      (d) => d.status === "pending_distribution"
    );
    // When viewing "All dates", never blindly distribute future exams (exam_date > today)
    const unassigned =
      selectedDate === "all"
        ? allUnassigned.filter((u) => {
            const sched = schedules.find(
              (s) => s.class_id === u.class_id && s.subject_id === u.subject_id
            );
            return !sched?.exam_date || sched.exam_date <= todayStr;
          })
        : allUnassigned;
    const skippedFutureCount = allUnassigned.length - unassigned.length;

    if (unassigned.length === 0) {
      toast.info(
        skippedFutureCount > 0
          ? `All completed exams are distributed (${skippedFutureCount} future exam paper(s) skipped).`
          : "All scheduled papers are already distributed."
      );
      return;
    }
    if (teachers.length === 0) {
      toast.error("No teachers found to assign papers to.");
      return;
    }

    setSaving(true);
    try {
      const { data: studentRows, error: stdErr } = await fetchAllPages<{
        id: string;
        class_id: string;
        section_id: string | null;
      }>((from, to) =>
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
          countByClassSection.set(
            key,
            (countByClassSection.get(key) ?? 0) + 1
          );
        }
      });

      const loadByTeacher = new Map<string, number>();
      teachers.forEach((t) => loadByTeacher.set(t.id, 0));
      distributions.forEach((d) => {
        loadByTeacher.set(
          d.teacher_id,
          (loadByTeacher.get(d.teacher_id) ?? 0) + Number(d.total_copies || 0)
        );
      });

      let skippedEmptySections = 0;
      const inserts: Array<{
        exam_id: string;
        class_id: string;
        section_id: string | null;
        subject_id: string;
        teacher_id: string;
        total_copies: number;
        date_given: string;
        date_received_from_hall: string;
        status: string;
      }> = [];

      for (const u of unassigned) {
        const copies = u.section_id
          ? (countByClassSection.get(`${u.class_id}:${u.section_id}`) ?? 0)
          : (countByClass.get(u.class_id) ?? 0);
        if (copies <= 0) {
          skippedEmptySections++;
          continue;
        }
        const routineTeacherId = getRoutineTeacherId(
          u.class_id,
          u.section_id,
          u.subject_id
        );
        let chosenTeacherId = routineTeacherId;
        if (!chosenTeacherId) {
          const subjNameLower = getSubjectName(u.subject_id).toLowerCase();
          const candidates = [...teachers].sort((a, b) => {
            const aMatch = (a.subject_specialty || "")
              .toLowerCase()
              .includes(subjNameLower)
              ? 0
              : 1;
            const bMatch = (b.subject_specialty || "")
              .toLowerCase()
              .includes(subjNameLower)
              ? 0
              : 1;
            if (aMatch !== bMatch) return aMatch - bMatch;
            return (
              (loadByTeacher.get(a.id) ?? 0) - (loadByTeacher.get(b.id) ?? 0) ||
              compareEnglishNames(a.name, b.name)
            );
          });
          chosenTeacherId = candidates[0]?.id || teachers[0].id;
        }
        loadByTeacher.set(
          chosenTeacherId,
          (loadByTeacher.get(chosenTeacherId) ?? 0) + copies
        );
        inserts.push({
          exam_id: selectedExam,
          class_id: u.class_id,
          section_id: u.section_id || null,
          subject_id: u.subject_id,
          teacher_id: chosenTeacherId,
          total_copies: copies,
          date_given: todayStr,
          date_received_from_hall: todayStr,
          status: "pending",
        });
      }

      if (inserts.length === 0) {
        toast.info(
          skippedEmptySections > 0
            ? `No papers distributed (${skippedEmptySections} section(s) have 0 enrolled students).`
            : "No eligible papers to distribute."
        );
        return;
      }

      const { error: insErr } = await supabase
        .from("exam_paper_distributions")
        .insert(inserts);
      if (insErr) throw insErr;
      const notes: string[] = [];
      if (skippedFutureCount > 0) notes.push(`${skippedFutureCount} future skipped`);
      if (skippedEmptySections > 0) notes.push(`${skippedEmptySections} empty section(s) skipped`);
      toast.success(
        `Bulk distributed ${inserts.length} completed subject paper(s)` +
          (notes.length > 0 ? ` (${notes.join(", ")}).` : ".")
      );
      await loadDistributions(selectedExam, true);
      void queryClient.invalidateQueries({ queryKey: ["exam-dashboard"] });
    } catch {
      toast.error("Failed to bulk distribute papers");
    } finally {
      setSaving(false);
    }
  };

  const handleSave = async () => {
    if (!selectedExam) {
      toast.error("Please select an examination first");
      return;
    }
    const classHasSections = filteredSections.length > 0;
    if (
      !form.class_id ||
      (classHasSections && !form.section_id) ||
      !form.subject_id ||
      !form.teacher_id ||
      !form.total_copies
    ) {
      toast.error("Please fill all required fields");
      return;
    }

    const totalCopiesNum = Number.parseInt(form.total_copies, 10);
    if (!Number.isFinite(totalCopiesNum) || totalCopiesNum < 1) {
      toast.error("Please enter a valid number of copies (at least 1)");
      return;
    }

    if (
      form.date_returned &&
      form.date_given &&
      form.date_returned < form.date_given
    ) {
      toast.error("Return date cannot be earlier than the date given");
      return;
    }

    setSaving(true);
    try {
      const existingRecord = editingId
        ? distributions.find((d) => d.id === editingId)
        : distributions.find(
            (d) =>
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

      const effectiveDateGiven =
        form.date_given || (form.date_returned ? getDhakaDateString() : "1970-01-01");

      const record = {
        exam_id: selectedExam,
        class_id: form.class_id,
        section_id: form.section_id || null,
        subject_id: form.subject_id,
        teacher_id: form.teacher_id,
        ...recheckFields,
        total_copies: totalCopiesNum,
        date_given: effectiveDateGiven,
        date_returned: form.date_returned || null,
        date_received_from_hall: form.date_received_from_hall || null,
        status: form.date_returned ? "returned" : "pending",
        notes: form.notes || null,
      };

      let saveError: unknown = null;
      if (editingId) {
        const { error } = await supabase
          .from("exam_paper_distributions")
          .update(record)
          .eq("id", editingId);
        saveError = error;
        if (error) toast.error("Failed to update");
        else toast.success("Distribution updated");
      } else {
        const targetSectionId = form.section_id || null;
        const duplicate = distributions.find(
          (d) =>
            d.class_id === form.class_id &&
            d.section_id === targetSectionId &&
            d.subject_id === form.subject_id
        );
        if (duplicate) {
          toast.error(
            "A paper distribution already exists for this class, section, and subject. Use Edit on the existing row to update it."
          );
          return;
        }
        const { error } = await supabase
          .from("exam_paper_distributions")
          .insert(record);
        saveError = error;
        if (error) toast.error("Failed to add distribution");
        else toast.success("Distribution added");
      }
      if (!saveError) {
        setDialogOpen(false);
        void loadDistributions(selectedExam, true);
      }
    } catch (err) {
      console.error("[PaperCheckingTab] Save failed:", err);
      toast.error("Failed to save distribution. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  // Clear stale multi-select IDs whenever exam or active filters change (prevents cross-exam mutation)
  useEffect(() => {
    setSelectedDistIds(new Set());
  }, [selectedExam, selectedDate, selectedStatus, debouncedSearch]);

  const toggleRowSelection = (id: string) => {
    setSelectedDistIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleBatchPaperAction = async (action: "received" | "given" | "returned") => {
    if (selectedDistIds.size === 0 || !selectedExam) return;
    const visibleById = new Map(
      filteredDisplayRows
        .filter((r) => r.status !== "pending_distribution")
        .map((r) => [r.id, r])
    );
    const targetRows = Array.from(selectedDistIds)
      .map((id) => visibleById.get(id))
      .filter((r): r is Distribution => Boolean(r));

    if (targetRows.length === 0) {
      setSelectedDistIds(new Set());
      toast.info("No visible bundles selected.");
      return;
    }

    const todayStr = getDhakaDateString();
    const eligibleRows = targetRows.filter((row) => {
      if (action === "received") return !normalizePaperDate(row.date_received_from_hall);
      if (action === "given") {
        // Never overwrite already-set historical date_given or returned bundles
        return row.status !== "returned" && !normalizePaperDate(row.date_given);
      }
      return row.status !== "returned";
    });

    if (eligibleRows.length === 0) {
      setSelectedDistIds(new Set());
      toast.info("All selected bundles are already in or past that stage.");
      return;
    }

    setBatchUpdating(true);
    try {
      if (action === "received") {
        const { error } = await supabase
          .from("exam_paper_distributions")
          .update({ date_received_from_hall: todayStr })
          .in("id", eligibleRows.map((r) => r.id));
        if (error) throw error;
      } else if (action === "given") {
        const { error } = await supabase
          .from("exam_paper_distributions")
          .update({ date_given: todayStr })
          .in("id", eligibleRows.map((r) => r.id));
        if (error) throw error;
      } else {
        const needGivenBackfillIds = eligibleRows
          .filter((r) => !normalizePaperDate(r.date_given))
          .map((r) => r.id);
        const alreadyGivenIds = eligibleRows
          .filter((r) => Boolean(normalizePaperDate(r.date_given)))
          .map((r) => r.id);
        if (needGivenBackfillIds.length > 0) {
          const { error } = await supabase
            .from("exam_paper_distributions")
            .update({ date_given: todayStr, date_returned: todayStr, status: "returned" })
            .in("id", needGivenBackfillIds);
          if (error) throw error;
        }
        if (alreadyGivenIds.length > 0) {
          const { error } = await supabase
            .from("exam_paper_distributions")
            .update({ date_returned: todayStr, status: "returned" })
            .in("id", alreadyGivenIds);
          if (error) throw error;
        }
      }

      const label =
        action === "received"
          ? "marked received from hall"
          : action === "given"
            ? "marked given to examiner"
            : "marked returned";
      toast.success(`${eligibleRows.length} paper bundle(s) ${label}`);
      setSelectedDistIds(new Set());
      await loadDistributions(selectedExam, true);
      void queryClient.invalidateQueries({ queryKey: ["exam-dashboard"] });
    } catch {
      toast.error("Failed to update selected paper bundles");
    } finally {
      setBatchUpdating(false);
    }
  };

  const handleDelete = async () => {
    if (!idToDelete) return;
    setSaving(true);
    try {
      const { error } = await supabase
        .from("exam_paper_distributions")
        .delete()
        .eq("id", idToDelete);
      if (error) toast.error("Failed to delete");
      else {
        toast.success("Distribution deleted");
        void loadDistributions(selectedExam, true);
      }
    } catch (err) {
      console.error("[PaperCheckingTab] Delete failed:", err);
      toast.error("Failed to delete distribution. Please try again.");
    } finally {
      setSaving(false);
      setDeleteConfirmOpen(false);
      setIdToDelete(null);
    }
  };

  const handleMarkReturned = async (id: string) => {
    if (updatingRowIdRef.current === id) return;
    updatingRowIdRef.current = id;
    try {
      const today = getDhakaDateString();
      const existing = distributions.find((d) => d.id === id);
      const updatePayload: {
        date_returned: string;
        status: string;
        date_given?: string;
      } = { date_returned: today, status: "returned" };
      if (!existing || !normalizePaperDate(existing.date_given)) {
        updatePayload.date_given = today;
      }
      const { error } = await supabase
        .from("exam_paper_distributions")
        .update(updatePayload)
        .eq("id", id);
      if (error) toast.error("Failed to update");
      else {
        toast.success("Marked as returned");
        void loadDistributions(selectedExam, true);
      }
    } catch (err) {
      console.error("[PaperCheckingTab] Mark returned failed:", err);
      toast.error("Failed to update status");
    } finally {
      if (updatingRowIdRef.current === id) updatingRowIdRef.current = null;
    }
  };

  const handleMarkReceivedFromHall = async (id: string) => {
    if (updatingRowIdRef.current === id) return;
    updatingRowIdRef.current = id;
    try {
      const todayStr = getDhakaDateString();
      const { error } = await supabase
        .from("exam_paper_distributions")
        .update({ date_received_from_hall: todayStr })
        .eq("id", id);
      if (error) {
        toast.error("Failed to update receipt date");
      } else {
        toast.success("Papers marked as received from hall");
        void loadDistributions(selectedExam, true);
      }
    } catch (err) {
      console.error("[PaperCheckingTab] Mark received failed:", err);
      toast.error("Failed to update receipt date");
    } finally {
      if (updatingRowIdRef.current === id) updatingRowIdRef.current = null;
    }
  };

  const handleMarkGiven = async (id: string) => {
    if (updatingRowIdRef.current === id) return;
    updatingRowIdRef.current = id;
    try {
      const todayStr = getDhakaDateString();
      const { error } = await supabase
        .from("exam_paper_distributions")
        .update({ date_given: todayStr })
        .eq("id", id);
      if (error) {
        toast.error("Failed to update date");
      } else {
        toast.success("Papers marked as given");
        void loadDistributions(selectedExam, true);
      }
    } catch (err) {
      console.error("[PaperCheckingTab] Mark given failed:", err);
      toast.error("Failed to update date");
    } finally {
      if (updatingRowIdRef.current === id) updatingRowIdRef.current = null;
    }
  };

  const stats = useMemo(() => {
    const actualDists = displayRows.filter(
      (d) => d.status !== "pending_distribution"
    );
    const virtualDists = displayRows.filter(
      (d) => d.status === "pending_distribution"
    );

    const total = actualDists.length;
    const pending = actualDists.filter((d) => d.status === "pending").length;
    const returned = actualDists.filter((d) => d.status === "returned").length;
    const unassigned = virtualDists.length;

    const totalCopies = actualDists.reduce((sum, d) => sum + d.total_copies, 0);
    const pendingCopies = actualDists
      .filter((d) => d.status === "pending")
      .reduce((sum, d) => sum + d.total_copies, 0);
    const returnedCopies = actualDists
      .filter((d) => d.status === "returned")
      .reduce((sum, d) => sum + d.total_copies, 0);

    return {
      total,
      pending,
      returned,
      unassigned,
      totalCopies,
      pendingCopies,
      returnedCopies,
    };
  }, [displayRows]);

  const distributionKpiItems: ExamKpiItem[] = useMemo(
    () => [
      {
        id: "dist-total",
        label: "Assigned bundles",
        value: stats.total.toLocaleString(),
        badge:
          stats.unassigned > 0
            ? { text: `${stats.unassigned} unassigned`, tone: "neutral" }
            : { text: "All assigned", tone: "accent" },
        primaryFact: `${stats.totalCopies.toLocaleString()} total scripts`,
      },
      {
        id: "dist-copies",
        label: "Total scripts",
        value: stats.totalCopies.toLocaleString(),
        primaryFact: "Distributed to examiners",
      },
      {
        id: "dist-pending",
        label: "Pending return",
        value: stats.pending.toLocaleString(),
        badge:
          stats.pending > 0
            ? { text: "Evaluating", tone: "warning" }
            : { text: "Clear", tone: "success" },
        primaryFact: `${stats.pendingCopies.toLocaleString()} unreturned scripts`,
      },
      {
        id: "dist-returned",
        label: "Returned papers",
        value: stats.returned.toLocaleString(),
        badge:
          stats.total > 0 && stats.returned === stats.total
            ? { text: "Complete", tone: "success" }
            : undefined,
        primaryFact: `${stats.returnedCopies.toLocaleString()} checked scripts`,
      },
    ],
    [stats]
  );

  const recheckTabStats = useMemo(
    () => computeRecheckStats(distributions),
    [distributions]
  );

  const teacherRemunerationList = useMemo(() => {
    if (!selectedExam) return [];

    const activeDists = distributions.filter(
      (d) => d.status !== "pending_distribution"
    );

    const map = new Map<
      string,
      {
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
      }
    >();

    activeDists.forEach((d) => {
      const cls = classes.find((c) => c.id === d.class_id);
      const sec = sections.find((s) => s.id === d.section_id);
      const sub = subjects.find((s) => s.id === d.subject_id);

      if (!includeOralInBill) {
        const subName = (sub?.name || "").trim().toLowerCase();
        const isOral =
          oralSubjectNames.length > 0
            ? oralSubjectNames.some(
                (name) => name.trim().toLowerCase() === subName
              )
            : /\b(oral|viva|viva-voce)\b/i.test(subName);
        if (isOral) return;
      }

      const className = cls?.name
        ? `${cls.name}${sec?.name ? ` (${sec.name})` : ""}`
        : "â€”";
      const subjectName = sub?.name || "â€”";
      const copies = Number(d.total_copies) || 0;
      const mainRate = Number(cls?.paper_checking_rate) || 0;
      const mainAmount = copies * mainRate;
      const recheckRate = Number(cls?.paper_recheck_rate) || 0;
      const recheckAmount = copies * recheckRate;

      if (
        d.teacher_id &&
        (remunerationStatusFilter !== "returned" || d.status === "returned")
      ) {
        const teacher = teachers.find((t) => t.id === d.teacher_id);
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

      const recheckState = resolveRecheckState(d);
      if (
        d.recheck_teacher_id &&
        (remunerationStatusFilter !== "returned" || recheckState === "returned")
      ) {
        const recheckTeacher = teachers.find(
          (t) => t.id === d.recheck_teacher_id
        );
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
          dateGiven:
            normalizePaperDate(d.date_recheck_given) ||
            normalizePaperDate(d.date_given) ||
            "",
          dateReturned: normalizePaperDate(d.date_recheck_returned),
        });
        entry.recheckCopies += copies;
        entry.recheckAmount += recheckAmount;
        entry.totalCopies += copies;
        entry.totalAmount += recheckAmount;
      }
    });

    let result = Array.from(map.values())
      .filter((r) => r.items.length > 0)
      .sort((a, b) => compareEnglishNames(a.teacherName, b.teacherName));
    if (debouncedSearch.trim()) {
      const q = debouncedSearch.toLowerCase().trim();
      result = result.filter(
        (r) =>
          r.teacherName.toLowerCase().includes(q) ||
          r.items.some(
            (i) =>
              i.subjectName.toLowerCase().includes(q) ||
              i.className.toLowerCase().includes(q)
          )
      );
    }
    return result;
  }, [
    distributions,
    remunerationStatusFilter,
    teachers,
    classes,
    sections,
    subjects,
    debouncedSearch,
    selectedExam,
    includeOralInBill,
    oralSubjectNames,
  ]);

  const remunerationStats = useMemo(() => {
    const totalTeachers = teacherRemunerationList.length;
    const totalMainCopies = teacherRemunerationList.reduce(
      (acc, t) => acc + t.mainCopies,
      0
    );
    const totalMainAmount = teacherRemunerationList.reduce(
      (acc, t) => acc + t.mainAmount,
      0
    );
    const totalRecheckCopies = teacherRemunerationList.reduce(
      (acc, t) => acc + t.recheckCopies,
      0
    );
    const totalRecheckAmount = teacherRemunerationList.reduce(
      (acc, t) => acc + t.recheckAmount,
      0
    );
    const totalCopies = totalMainCopies + totalRecheckCopies;
    const totalAmount = totalMainAmount + totalRecheckAmount;
    return {
      totalTeachers,
      totalMainCopies,
      totalMainAmount,
      totalRecheckCopies,
      totalRecheckAmount,
      totalCopies,
      totalAmount,
    };
  }, [teacherRemunerationList]);

  const remunerationKpiItems: ExamKpiItem[] = useMemo(
    () => [
      {
        id: "rem-teachers",
        label: "Evaluators & recheckers",
        value: remunerationStats.totalTeachers.toLocaleString(),
        primaryFact: "Teachers included in bill",
      },
      {
        id: "rem-main",
        label: "Main checking total",
        prefix: "BDT",
        value: formatBillCurrency(remunerationStats.totalMainAmount),
        primaryFact: `${remunerationStats.totalMainCopies.toLocaleString()} main scripts`,
      },
      {
        id: "rem-recheck",
        label: "Recheck total",
        prefix: "BDT",
        value: formatBillCurrency(remunerationStats.totalRecheckAmount),
        primaryFact: `${remunerationStats.totalRecheckCopies.toLocaleString()} recheck scripts`,
      },
      {
        id: "rem-grand",
        label: "Total payable bill",
        prefix: "BDT",
        value: formatBillCurrency(remunerationStats.totalAmount),
        badge: {
          text: `${remunerationStats.totalCopies} scripts`,
          tone: "success",
        },
        primaryFact: "Configure rates per class",
        onClick: openClassRatesModal,
      },
    ],
    [remunerationStats, openClassRatesModal]
  );

  const handlePrintRemunerationBill = () => {
    if (!selectedExam) {
      toast.error("Please select an exam first");
      return;
    }

    if (teacherRemunerationList.length === 0) {
      toast.warning(
        "No evaluated paper distributions found for remuneration bill."
      );
      return;
    }

    const examName =
      exams.find((e) => e.id === selectedExam)?.name || "Examination";

    let tableRowsHtml = "";
    let slCount = 0;
    teacherRemunerationList.forEach((teacherData) => {
      slCount++;
      const orderedItems = [
        ...teacherData.items.filter((i) => i.dutyType !== "recheck"),
        ...teacherData.items.filter((i) => i.dutyType === "recheck"),
      ];
      const rowCount = orderedItems.length;
      orderedItems.forEach((item, itemIdx) => {
        const isFirst = itemIdx === 0;
        const isRecheck = item.dutyType === "recheck";
        tableRowsHtml += `
          <tr>
            ${
              isFirst
                ? `<td rowspan="${rowCount}" data-emphasis="true" style="text-align:center;font-family:var(--p-font-sans, 'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif); font-variant-numeric: tabular-nums;vertical-align:middle;">${slCount
                    .toString()
                    .padStart(2, "0")}</td>`
                : ""
            }
            ${
              isFirst
                ? `<td rowspan="${rowCount}" data-emphasis="true" style="vertical-align:middle;color:var(--p-ink);">${escapeHtml(
                    teacherData.teacherName
                  )}</td>`
                : ""
            }
            <td>${escapeHtml(item.className)}</td>
            <td>${
              isRecheck
                ? `<div style="display:flex;align-items:center;justify-content:space-between;gap:4px;"><span>${escapeHtml(
                    item.subjectName
                  )}</span><span data-emphasis="true" style="flex-shrink:0;font-size:7pt;color:var(--p-accent);border:0.5pt solid var(--p-accent);padding:0.5px 3.5px;border-radius:2px;line-height:1.25;">Recheck</span></div>`
                : escapeHtml(item.subjectName)
            }</td>
            <td data-emphasis="true" style="text-align:center;font-family:var(--p-font-sans, 'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif); font-variant-numeric: tabular-nums;">${
              item.copies
            }</td>
            <td${!isRecheck ? ' data-emphasis="true"' : ""} style="text-align:right;font-family:var(--p-font-sans, 'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif); font-variant-numeric: tabular-nums;">${
          !isRecheck ? `${formatBillCurrency(item.mainAmount)}` : `â€”`
        }</td>
            <td${isRecheck ? ' data-emphasis="true"' : ""} style="text-align:right;font-family:var(--p-font-sans, 'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif); font-variant-numeric: tabular-nums;">${
          isRecheck ? `${formatBillCurrency(item.recheckAmount)}` : `â€”`
        }</td>
            <td data-emphasis="true" style="text-align:right;font-family:var(--p-font-sans, 'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif); font-variant-numeric: tabular-nums;color:var(--p-ink);">${formatBillCurrency(
              item.totalAmount
            )}</td>
          </tr>
        `;
      });
      if (rowCount > 1) {
        tableRowsHtml += `
          <tr class="pd-total-row" style="background:var(--p-fill);">
            <td colspan="4" style="text-align:right;font-size:8.5pt;color:var(--p-ink-2);">Subtotal (${escapeHtml(
              teacherData.teacherName
            )}):</td>
            <td data-emphasis="true" style="text-align:center;font-family:var(--p-font-sans, 'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif); font-variant-numeric: tabular-nums;">${
              teacherData.totalCopies
            }</td>
            <td data-emphasis="true" style="text-align:right;font-family:var(--p-font-sans, 'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif); font-variant-numeric: tabular-nums;">${formatBillCurrency(
              teacherData.mainAmount
            )}</td>
            <td data-emphasis="true" style="text-align:right;font-family:var(--p-font-sans, 'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif); font-variant-numeric: tabular-nums;">${formatBillCurrency(
              teacherData.recheckAmount
            )}</td>
            <td data-emphasis="true" style="text-align:right;font-family:var(--p-font-sans, 'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif); font-variant-numeric: tabular-nums;">${formatBillCurrency(
              teacherData.totalAmount
            )}</td>
          </tr>
        `;
      }
    });

    const headerHtml = renderCompactHeader(schoolInfo, { centered: true });
    const titleHtml = renderDocTitle(
      "EXAMINATION SCRIPT EVALUATION REMUNERATION BILL"
    );
    const sigHtml = renderSignatureBlocks([
      { title: "Prepared By" },
      { title: "Exam Controller" },
      { title: "Principal" },
    ]);
    const footerDate = new Date().toLocaleDateString("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      timeZone: "Asia/Dhaka",
    });
    const footerHtml = renderDocFooter({
      docNo: generateDocumentCode("EVB"),
      timestamp: footerDate,
      website: schoolInfo?.website || undefined,
    });

    const bodyHtml = `
      ${headerHtml}
      ${titleHtml}
      <div class="pd-meta-row">
        <div><strong>EXAMINATION:</strong> ${escapeHtml(examName)}</div>
        <div><strong>TOTAL PAYABLE:</strong> BDT ${formatBillCurrency(
          remunerationStats.totalAmount
        )}</div>
        <div><strong>DATE:</strong> ${footerDate}</div>
      </div>
      <div class="pd-words-box" style="margin-bottom: 10px;">
        <strong>Payable in Words:</strong> ${escapeHtml(
          amountInWords(remunerationStats.totalAmount)
        )}
      </div>
      <table class="pd-table" style="margin-bottom: 8px; width: 100%; table-layout: fixed;">
        <thead>
          <tr>
            <th style="width: 5%; text-align: center;">Sl.</th>
            <th style="width: 19%;">Examiner Teacher</th>
            <th style="width: 13%;">Class</th>
            <th style="width: 21%;">Subject</th>
            <th style="width: 9%; text-align: center;">Scripts</th>
            <th style="width: 11%; text-align: right;">Main Amt</th>
            <th style="width: 11%; text-align: right;">Recheck Amt</th>
            <th style="width: 11%; text-align: right;">Total (BDT)</th>
          </tr>
        </thead>
        <tbody>
          ${tableRowsHtml}
          <tr class="pd-total-row">
            <td colspan="4" data-emphasis="true" style="text-align: right; padding-right: 12px;">GRAND TOTAL SUMMARY</td>
            <td data-emphasis="true" style="text-align: center; font-family: var(--p-font-sans, 'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif); font-variant-numeric: tabular-nums;">${remunerationStats.totalCopies}</td>
            <td data-emphasis="true" style="text-align: right; font-family: var(--p-font-sans, 'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif); font-variant-numeric: tabular-nums;">${formatBillCurrency(remunerationStats.totalMainAmount)}</td>
            <td data-emphasis="true" style="text-align: right; font-family: var(--p-font-sans, 'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif); font-variant-numeric: tabular-nums;">${formatBillCurrency(remunerationStats.totalRecheckAmount)}</td>
            <td data-emphasis="true" style="text-align: right; font-family: var(--p-font-sans, 'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif); font-variant-numeric: tabular-nums;">${formatBillCurrency(remunerationStats.totalAmount)}</td>
          </tr>
        </tbody>
      </table>
      ${sigHtml}
      ${footerHtml}
    `;

    const fullHtml = wrapInPrintHtml({
      title: `Remuneration Bill - ${examName}`,
      orientation: "portrait",
      theme: "minimal",
      minimalVariant: "flow",
      school: schoolInfo,
      body: bodyHtml,
      extraCss: `
        .pd-table { font-size: 8.5pt !important; }
        .pd-table th { font-size: 7.5pt !important; padding: 1.5mm 1.5mm !important; }
        .pd-table td { padding: 1.4mm 1.5mm !important; }
        @media print {
          thead { display: table-header-group; }
          tr { page-break-inside: avoid; }
        }
      `,
    });
    printHtml(fullHtml);
  };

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
    const examName =
      exams.find((e) => e.id === selectedExam)?.name || "Examination";

    let itemRows = "";
    const orderedVoucherItems = [
      ...teacherData.items.filter((i) => i.dutyType !== "recheck"),
      ...teacherData.items.filter((i) => i.dutyType === "recheck"),
    ];
    orderedVoucherItems.forEach((item, idx) => {
      const isRecheck = item.dutyType === "recheck";
      itemRows += `
        <tr>
          <td data-emphasis="true" style="text-align:center;font-family:var(--p-font-sans, 'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif); font-variant-numeric: tabular-nums;">${
            idx + 1
          }</td>
          <td data-emphasis="true">${escapeHtml(item.className)}</td>
          <td>${escapeHtml(item.subjectName)}</td>
          <td style="text-align:center;font-size:8.5pt;">${
            isRecheck
              ? '<span data-emphasis="true" style="color:var(--p-accent);">Recheck</span>'
              : "Main Checking"
          }</td>
          <td data-emphasis="true" style="text-align:center;font-family:var(--p-font-sans, 'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif); font-variant-numeric: tabular-nums;">${
            item.copies
          }</td>
          <td style="text-align:right;font-family:var(--p-font-sans, 'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif); font-variant-numeric: tabular-nums;">${formatBillCurrency(
            isRecheck ? item.recheckRate : item.mainRate
          )}</td>
          <td data-emphasis="true" style="text-align:right;font-family:var(--p-font-sans, 'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif); font-variant-numeric: tabular-nums;">${formatBillCurrency(
            item.totalAmount
          )}</td>
        </tr>
      `;
    });

    const headerHtml = renderCompactHeader(schoolInfo, { centered: true });
    const titleHtml = renderDocTitle("EXAMINER REMUNERATION VOUCHER");
    const sigHtml = renderSignatureBlocks([
      { title: "Examiner Signature" },
      { title: "Exam Controller" },
      { title: "Principal" },
    ]);
    const footerDate = new Date().toLocaleDateString("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      timeZone: "Asia/Dhaka",
    });
    const footerHtml = renderDocFooter({
      docNo: generateDocumentCode("EVV"),
      timestamp: footerDate,
      website: schoolInfo?.website || undefined,
    });

    const bodyHtml = `
      ${headerHtml}
      ${titleHtml}
      <div class="pd-meta-row">
        <div><strong>EXAMINER:</strong> ${escapeHtml(
          teacherData.teacherName
        )}</div>
        <div><strong>EXAMINATION:</strong> ${escapeHtml(examName)}</div>
        <div><strong>DATE:</strong> ${footerDate}</div>
      </div>
      <table class="pd-table" style="margin-bottom: 10px; width: 100%; table-layout: fixed;">
        <thead>
          <tr>
            <th style="width: 6%; text-align: center;">Sl.</th>
            <th style="width: 15%;">Class</th>
            <th style="width: 27%;">Subject</th>
            <th style="width: 16%; text-align: center;">Duty Type</th>
            <th style="width: 10%; text-align: center;">Copies</th>
            <th style="width: 12%; text-align: right;">Rate (BDT)</th>
            <th style="width: 14%; text-align: right;">Amount (BDT)</th>
          </tr>
        </thead>
        <tbody>${itemRows}</tbody>
        <tfoot>
          <tr class="pd-total-row">
            <td colspan="4" data-emphasis="true" style="text-align: right; padding-right: 12px;">TOTAL PAYABLE AMOUNT</td>
            <td data-emphasis="true" style="text-align: center; font-family: var(--p-font-sans, 'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif); font-variant-numeric: tabular-nums;">${
              teacherData.totalCopies
            }</td>
            <td style="text-align: right; color: var(--p-ink-2);">â€”</td>
            <td data-emphasis="true" style="text-align: right; font-family: var(--p-font-sans, 'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif); font-variant-numeric: tabular-nums; font-size: 11pt;">${formatBillCurrency(
              teacherData.totalAmount
            )}</td>
          </tr>
        </tfoot>
      </table>
      ${
        teacherData.totalAmount > 0
          ? `<div class="pd-words-box" style="margin-bottom: 8px;"><strong>Payable in Words:</strong> ${escapeHtml(
              amountInWords(teacherData.totalAmount)
            )}</div>`
          : ""
      }
      ${sigHtml}
      ${footerHtml}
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

  const handlePrint = (overrideStatus?: string) => {
    const statusToUse = overrideStatus || selectedStatus;
    const baseRows = overrideStatus ? sortedDisplayRows : filteredDisplayRows;
    const rowsToPrint = baseRows.filter((d) => {
      if (statusToUse === "all") return true;
      if (statusToUse === "pending") return d.status === "pending";
      if (statusToUse === "returned") return d.status === "returned";
      if (statusToUse === "unassigned")
        return d.status === "pending_distribution";
      return true;
    });

    if (rowsToPrint.length === 0) {
      toast.warning(
        "No distribution records match the selected status filter to print."
      );
      return;
    }

    const examName =
      exams.find((e) => e.id === selectedExam)?.name || "Examination";
    const filterTitle =
      statusToUse === "pending"
        ? "Pending Paper Checking List"
        : statusToUse === "returned"
          ? "Returned Paper Checking List"
          : statusToUse === "unassigned"
            ? "Unassigned Exam Paper List"
            : "Paper Checking Distribution List";

    let rowsHtml = "";
    rowsToPrint.forEach((d, idx) => {
      const isVirtual = d.status === "pending_distribution";

      const teacherId = isVirtual
        ? getRoutineTeacherId(d.class_id, d.section_id, d.subject_id)
        : d.teacher_id;
      const teacherName = teacherId ? getTeacherName(teacherId) : "â€”";
      const teacherPhone = teacherId
        ? teachers.find((t) => t.id === teacherId)?.phone || ""
        : "";

      rowsHtml += `<tr>
        <td data-emphasis="true" style="text-align:center;font-family:var(--p-font-sans, 'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif); font-variant-numeric: tabular-nums;">${
          idx + 1
        }</td>
        <td data-emphasis="true" style="color:var(--p-ink);">${escapeHtml(
          getClassNameWithSection(d)
        )}</td>
        <td>${escapeHtml(getSubjectName(d.subject_id))}</td>
        <td>
          <div data-emphasis="true">${escapeHtml(teacherName)}</div>
          ${
            teacherPhone
              ? `<div style="font-size:7.5pt;color:var(--p-ink-3);font-family:var(--p-font-sans, 'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif); font-variant-numeric: tabular-nums;">${escapeHtml(
                  teacherPhone
                )}</div>`
              : ""
          }
        </td>
        <td data-emphasis="true" style="text-align:center;font-family:var(--p-font-sans, 'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif); font-variant-numeric: tabular-nums;">${
          isVirtual ? "0" : d.total_copies
        }</td>
        <td style="text-align:center;font-size:8.5pt;">${
          isVirtual || d.date_given === "1970-01-01"
            ? "â€”"
            : formatDate(d.date_given)
        }</td>
        <td style="text-align:center;font-size:8.5pt;">${
          !isVirtual && d.date_returned ? formatDate(d.date_returned) : "â€”"
        }</td>
      </tr>`;
    });

    const headerHtml = renderCompactHeader(schoolInfo, { centered: true });
    const titleHtml = renderDocTitle(filterTitle.toUpperCase());
    const sigHtml = renderSignatureBlocks([
      { title: "Distribution Custodian" },
      { title: "Exam Controller" },
      { title: "Principal", name: schoolInfo?.principal_name || undefined },
    ]);
    const footerHtml = renderDocFooter({
      docNo: generateDocumentCode("EVD"),
      timestamp: new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Dhaka" }),
      website: schoolInfo?.website || undefined,
    });

    const bodyHtml = `
      ${headerHtml}
      ${titleHtml}
      <div class="pd-meta-row">
        <div><strong>EXAMINATION:</strong> ${escapeHtml(examName)}</div>
        <div><strong>STATUS FILTER:</strong> ${escapeHtml(
          statusToUse.toUpperCase()
        )}</div>
        <div><strong>DATE:</strong> ${escapeHtml(
          formatDate(getDhakaDateString())
        )}</div>
      </div>
      <table class="pd-table" style="margin-bottom: 8px; width: 100%; table-layout: fixed;">
        <thead>
          <tr>
            <th style="width: 6%; text-align: center;">Sl.</th>
            <th style="width: 16%;">Class & Section</th>
            <th style="width: 20%;">Subject</th>
            <th style="width: 24%;">Examiner Teacher</th>
            <th style="width: 10%; text-align: center;">Copies</th>
            <th style="width: 12%; text-align: center;">Date Given</th>
            <th style="width: 12%; text-align: center;">Date Returned</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
      ${sigHtml}
      ${footerHtml}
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
    <div className="space-y-5 w-full max-w-full min-w-0">
      {/* Sub-view Switcher */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="overflow-x-auto no-scrollbar max-w-full">
          <SegmentedControl<"distributions" | "recheck" | "remuneration">
            ariaLabel="Paper checking views"
            value={activeSubTab}
            onValueChange={setActiveSubTab}
            options={[
              {
                value: "distributions",
                label: "Distributions",
                icon: <FileText className="size-4" />,
              },
              {
                value: "recheck",
                label: "Recheck papers",
                badge:
                  selectedExam && recheckTabStats.totalSubjects > 0
                    ? recheckTabStats.totalSubjects
                    : undefined,
                icon: <FileCheck2 className="size-4" />,
              },
              {
                value: "remuneration",
                label: "Pay & bill",
                icon: <Coins className="size-4" />,
              },
            ]}
          />
        </div>
      </div>

      {/* Sub-Tab 1: Paper Distributions */}
      {activeSubTab === "distributions" && (
        <>
          {(selectedExam || !isExamControlled) && (
            <div className={cn(DASH_CARD, "p-4 space-y-3")}>
              <div className="flex flex-col lg:flex-row lg:items-center gap-2.5 flex-wrap">
                {!isExamControlled && (
                  <Select value={selectedExam} onValueChange={setSelectedExam}>
                    <SelectTrigger
                      aria-label="Select examination"
                      className="w-full lg:w-[210px] h-10 rounded-lg border-border-strong bg-card"
                    >
                      <SelectValue placeholder="Select examination" />
                    </SelectTrigger>
                    <SelectContent>
                      {exams.map((e) => (
                        <SelectItem key={e.id} value={e.id}>
                          {e.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}

                {selectedExam && availableDates.length > 0 && (
                  <Select value={selectedDate} onValueChange={setSelectedDate}>
                    <SelectTrigger
                      aria-label="Filter distributions by exam date"
                      className="w-full lg:w-[175px] h-10 rounded-lg border-border-strong bg-card"
                    >
                      <SelectValue placeholder="All exam dates" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All dates</SelectItem>
                      {availableDates.map((date) => (
                        <SelectItem key={date} value={date}>
                          {formatDate(date)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}

                {selectedExam && (
                  <div className="relative w-full lg:w-[230px]">
                  <Search
                    className="size-4 absolute left-3 top-1/2 -translate-y-1/2 text-text-muted pointer-events-none"
                    strokeWidth={1.75}
                  />
                  <Input
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    aria-label="Search paper distributions by teacher or subject"
                    placeholder="Search teacher, subject..."
                    className="w-full pl-9 pr-8 h-10 rounded-lg border-border-strong bg-background text-base md:text-sm"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery("")}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-text-muted hover:text-destructive transition-colors cursor-pointer"
                      aria-label="Clear search"
                    >
                      <X className="size-4" />
                    </button>
                  )}
                </div>
              )}

              {selectedExam && sortedDisplayRows.length > 0 && (
                <Select
                  value={selectedStatus}
                  onValueChange={setSelectedStatus}
                >
                  <SelectTrigger
                    aria-label="Filter distributions by status"
                    className="w-full sm:w-[196px] h-11 sm:h-10 rounded-lg border-border-strong bg-card text-[13.5px] font-medium tabular-nums shrink-0"
                  >
                    <SelectValue placeholder="All statuses" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">
                      All statuses ({sortedDisplayRows.length})
                    </SelectItem>
                    <SelectItem value="pending">
                      Pending ({stats.pending})
                    </SelectItem>
                    <SelectItem value="returned">
                      Returned ({stats.returned})
                    </SelectItem>
                    <SelectItem value="unassigned">
                      Not distributed ({stats.unassigned})
                    </SelectItem>
                  </SelectContent>
                </Select>
              )}

              <div className="w-full lg:w-auto lg:ml-auto flex flex-col sm:flex-row gap-2">
                {selectedExam && sortedDisplayRows.length > 0 && (
                  <DropdownMenu
                    align="end"
                    triggerClassName="w-full sm:w-auto justify-center h-11 sm:h-10 rounded-lg border-border-strong bg-card text-[13.5px]"
                    options={[
                      {
                        label: "Print filtered list",
                        onClick: () => handlePrint(),
                        Icon: <Printer className="size-4" />,
                      },
                      {
                        label: "Print pending list",
                        onClick: () => handlePrint("pending"),
                        Icon: (
                          <Clock className="size-4 text-[var(--warning-text)]" />
                        ),
                      },
                      {
                        label: "Print returned list",
                        onClick: () => handlePrint("returned"),
                        Icon: (
                          <CheckCircle className="size-4 text-[var(--success-text)]" />
                        ),
                      },
                      {
                        label: "Print unassigned list",
                        onClick: () => handlePrint("unassigned"),
                        Icon: <FileText className="size-4 text-text-muted" />,
                      },
                    ]}
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <Printer className="size-4" strokeWidth={1.75} />
                      <span>Print reports</span>
                    </span>
                  </DropdownMenu>
                )}

                {selectedExam && stats.unassigned > 0 && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => void handleBulkDistribute()}
                    disabled={saving}
                    className="w-full sm:w-auto h-11 sm:h-10 rounded-lg border-border-strong bg-card gap-1.5"
                  >
                    <UserCheck className="size-4 text-primary" />
                    <span>Bulk distribute ({stats.unassigned})</span>
                  </Button>
                )}

                {selectedExam && (
                  <Button
                    type="button"
                    onClick={handleAdd}
                    className="w-full sm:w-auto h-11 sm:h-10 px-4 rounded-lg gap-1.5 font-semibold"
                  >
                    <Plus className="size-4" strokeWidth={1.75} />
                    <span>Add distribution</span>
                  </Button>
                )}
              </div>
            </div>
            </div>
          )}

          {!selectedExam && (
            <EmptyState
              icon={FileText}
              title="Select an exam to manage paper checking"
              description="Track answer papers given to teachers and their checking bills."
            />
          )}

          {selectedExam && isExamDataLoading && (
            <div className="space-y-4">
              <Skeleton className="h-32 rounded-2xl" />
              <TableSkeleton rows={6} columns={7} />
            </div>
          )}

          {selectedExam && !isExamDataLoading && (
            <>
              {sortedDisplayRows.length > 0 && (
                <ExamKpiStrip
                  items={distributionKpiItems}
                  ariaLabel="Paper distribution metrics"
                />
              )}

              <section
                aria-label="Paper distributions"
                className={cn(DASH_CARD, "overflow-hidden")}
              >
                <div className="px-5 sm:px-6 py-4 border-b border-border flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className={DASH_SECTION_TITLE}>Paper distributions</h2>
                    {selectedStatus !== "all" && (
                      <Badge variant="neutral">
                        {selectedStatus === "pending"
                          ? "Pending returns"
                          : selectedStatus === "returned"
                            ? "Returned papers"
                            : "Not distributed"}
                      </Badge>
                    )}
                    {selectedDate !== "all" && (
                      <Badge variant="outline" className="tabular-nums">
                        Date: {formatDate(selectedDate)}
                      </Badge>
                    )}
                    {searchQuery && (
                      <Badge variant="outline">
                        Search: &quot;{searchQuery}&quot;
                      </Badge>
                    )}
                  </div>
                  {(selectedStatus !== "all" ||
                    selectedDate !== "all" ||
                    searchQuery) && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setSelectedStatus("all");
                        setSelectedDate("all");
                        setSearchQuery("");
                      }}
                      className="h-8 text-text-muted hover:text-foreground"
                    >
                      Clear filters
                    </Button>
                  )}
                </div>

                {loading ? (
                  <div className="flex justify-center py-12 text-text-muted text-[14px]">
                    Loading...
                  </div>
                ) : filteredDisplayRows.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-12 text-center px-4">
                    <FileText
                      className="size-8 text-text-muted mb-3"
                      strokeWidth={1.5}
                    />
                    <p className="text-text-muted text-[14px]">
                      No records match the selected filter.
                    </p>
                    <Button
                      type="button"
                      variant="link"
                      size="sm"
                      onClick={() => {
                        setSelectedStatus("all");
                        setSelectedDate("all");
                        setSearchQuery("");
                      }}
                      className="mt-1"
                    >
                      Reset filters
                    </Button>
                  </div>
                ) : (
                  <>
                    {/* Batch Multi-Select Action Strip */}
                    {selectedDistIds.size > 0 && (
                      <div className="px-4 sm:px-5 py-2.5 border-b border-border bg-[var(--accent)]/50 flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[13px] font-semibold text-foreground tabular-nums">
                          {selectedDistIds.size} bundle{selectedDistIds.size === 1 ? "" : "s"} selected
                        </span>
                        <div className="flex flex-wrap items-center gap-2">
                          <Button
                            type="button"
                            size="xs"
                            variant="outline"
                            disabled={batchUpdating}
                            onClick={() => void handleBatchPaperAction("received")}
                            className="bg-card border-border-strong"
                          >
                            Mark received
                          </Button>
                          <Button
                            type="button"
                            size="xs"
                            variant="outline"
                            disabled={batchUpdating}
                            onClick={() => void handleBatchPaperAction("given")}
                            className="bg-card border-border-strong"
                          >
                            Mark given
                          </Button>
                          <Button
                            type="button"
                            size="xs"
                            disabled={batchUpdating}
                            onClick={() => void handleBatchPaperAction("returned")}
                          >
                            Mark returned
                          </Button>
                          <Button
                            type="button"
                            size="xs"
                            variant="ghost"
                            disabled={batchUpdating}
                            onClick={() => setSelectedDistIds(new Set())}
                          >
                            Clear
                          </Button>
                        </div>
                      </div>
                    )}

                    {/* Desktop Table */}
                    <div className="hidden md:block w-full max-w-full overflow-x-auto thin-scrollbar">
                      <Table variant="plain" className="w-full">
                        <TableHeader>
                          <TableRow className="border-b border-border-strong hover:bg-transparent">
                            <TableHead className="w-10 text-center px-2">
                              {(() => {
                                const selectableIds = filteredDisplayRows
                                  .filter((r) => r.status !== "pending_distribution")
                                  .map((r) => r.id);
                                const allChecked =
                                  selectableIds.length > 0 &&
                                  selectableIds.every((id) => selectedDistIds.has(id));
                                return (
                                  <Checkbox
                                    aria-label="Select all visible paper bundles"
                                    disabled={selectableIds.length === 0}
                                    checked={allChecked}
                                    onCheckedChange={(checked) => {
                                      if (checked) {
                                        setSelectedDistIds(new Set(selectableIds));
                                      } else {
                                        setSelectedDistIds(new Set());
                                      }
                                    }}
                                  />
                                );
                              })()}
                            </TableHead>
                            <TableHead className="w-10 text-center px-2">
                              #
                            </TableHead>
                            <TableHead className="px-2">
                              Class &amp; sec
                            </TableHead>
                            <TableHead className="px-2">Subject</TableHead>
                            <TableHead className="px-2">
                              Received (hall)
                            </TableHead>
                            <TableHead className="px-2">Examiner</TableHead>
                            <TableHead className="px-2">Rechecker</TableHead>
                            <TableHead className="text-center w-16 px-1">
                              Copies
                            </TableHead>
                            <TableHead className="px-2">Given</TableHead>
                            <TableHead className="px-2">Returned</TableHead>
                            <TableHead className="text-center px-2">
                              Status
                            </TableHead>
                            <TableHead className="px-2">Remarks</TableHead>
                            <TableHead className="text-center w-[90px] sticky right-0 bg-card z-20 border-l border-border">
                              Actions
                            </TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {filteredDisplayRows.map((d, idx) => {
                            const isVirtual =
                              d.status === "pending_distribution";
                            return (
                              <TableRow
                                key={d.id}
                                className="group/row hover:bg-surface-hover transition-colors"
                              >
                                <TableCell className="text-center px-2">
                                  {!isVirtual ? (
                                    <Checkbox
                                      aria-label={`Select ${getSubjectName(d.subject_id)}`}
                                      checked={selectedDistIds.has(d.id)}
                                      onCheckedChange={() => toggleRowSelection(d.id)}
                                    />
                                  ) : null}
                                </TableCell>
                                <TableCell className="text-[13px] text-center text-text-muted tabular-nums px-2">
                                  {idx + 1}
                                </TableCell>
                                <TableCell className="text-[13.5px] font-semibold text-foreground px-2 whitespace-nowrap">
                                  {getClassNameWithSection(d)}
                                </TableCell>
                                <TableCell className="text-[13.5px] px-2">
                                  {getSubjectName(d.subject_id)}
                                </TableCell>
                                <TableCell className="text-[13px] px-2 whitespace-nowrap tabular-nums">
                                  {d.date_received_from_hall ? (
                                    <div className="flex items-center gap-1 text-[var(--success-text)] font-medium">
                                      <CheckCircle className="size-3.5 shrink-0" />
                                      <span>
                                        {formatDate(d.date_received_from_hall)}
                                      </span>
                                    </div>
                                  ) : isVirtual ? (
                                    <span className="text-text-muted">â€”</span>
                                  ) : (
                                    <Button
                                      type="button"
                                      variant="outline"
                                      size="sm"
                                      className="h-7 text-[12.5px] px-2 border-border-strong text-[var(--success-text)] gap-1"
                                      onClick={() =>
                                        void handleMarkReceivedFromHall(d.id)
                                      }
                                      title="Mark as received from hall"
                                    >
                                      <CheckCircle className="size-3" />
                                      <span>Mark received</span>
                                    </Button>
                                  )}
                                </TableCell>
                                <TableCell className="text-[13px] px-2">
                                  {(() => {
                                    const teacherId = isVirtual
                                      ? getRoutineTeacherId(
                                          d.class_id,
                                          d.section_id,
                                          d.subject_id
                                        )
                                      : d.teacher_id;
                                    if (teacherId) {
                                      const desig =
                                        getTeacherDesignation(teacherId);
                                      return (
                                        <div>
                                          <div className="font-semibold text-foreground">
                                            {getTeacherName(teacherId)}
                                          </div>
                                          {desig && desig !== "â€”" && (
                                            <div className="text-[12.5px] text-text-muted">
                                              {desig}
                                            </div>
                                          )}
                                        </div>
                                      );
                                    }
                                    return (
                                      <span className="text-text-muted">â€”</span>
                                    );
                                  })()}
                                </TableCell>
                                <TableCell className="text-[13px] px-2">
                                  {d.recheck_teacher_id ? (
                                    <div>
                                      <div className="font-semibold text-[var(--link)]">
                                        {getTeacherName(d.recheck_teacher_id)}
                                      </div>
                                      {(() => {
                                        const desig = getTeacherDesignation(
                                          d.recheck_teacher_id
                                        );
                                        return desig && desig !== "â€”" ? (
                                          <div className="text-[12.5px] text-text-muted">
                                            {desig}
                                          </div>
                                        ) : null;
                                      })()}
                                    </div>
                                  ) : (
                                    <span className="text-text-muted">â€”</span>
                                  )}
                                </TableCell>
                                <TableCell className="text-[13.5px] text-center tabular-nums font-semibold px-1">
                                  {isVirtual ? (
                                    <span className="text-text-muted">â€”</span>
                                  ) : (
                                    d.total_copies
                                  )}
                                </TableCell>
                                <TableCell className="text-[13px] px-2 whitespace-nowrap tabular-nums">
                                  {!isVirtual &&
                                  d.date_given &&
                                  d.date_given !== "1970-01-01" ? (
                                    formatDate(d.date_given)
                                  ) : isVirtual ? (
                                    <span className="text-text-muted">â€”</span>
                                  ) : (
                                    <Button
                                      type="button"
                                      variant="outline"
                                      size="sm"
                                      className="h-7 text-[12.5px] px-2 border-border-strong text-[var(--info-text)] gap-1"
                                      onClick={() => void handleMarkGiven(d.id)}
                                      title="Mark as given to teacher"
                                    >
                                      <Send className="size-3" />
                                      <span>Mark given</span>
                                    </Button>
                                  )}
                                </TableCell>
                                <TableCell className="text-[13px] px-2 whitespace-nowrap tabular-nums">
                                  {!isVirtual && d.date_returned ? (
                                    <span className="text-[var(--success-text)] font-medium">
                                      {formatDate(d.date_returned)}
                                    </span>
                                  ) : isVirtual ? (
                                    <span className="text-text-muted">â€”</span>
                                  ) : (
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="sm"
                                      className="h-7 text-[12.5px] text-[var(--warning-text)] hover:bg-[var(--warning-bg)] px-2 font-medium"
                                      onClick={() =>
                                        void handleMarkReturned(d.id)
                                      }
                                    >
                                      Mark returned
                                    </Button>
                                  )}
                                </TableCell>
                                <TableCell className="text-center px-2 whitespace-nowrap">
                                  {isVirtual ? (
                                    <Badge variant="neutral">
                                      Not distributed
                                    </Badge>
                                  ) : d.status === "returned" ? (
                                    <Badge variant="success" dot>
                                      Returned
                                    </Badge>
                                  ) : (
                                    <Badge variant="warning" dot>
                                      Pending
                                    </Badge>
                                  )}
                                </TableCell>
                                <TableCell className="text-[13px] text-text-muted max-w-[110px] truncate px-2">
                                  {d.notes || "â€”"}
                                </TableCell>
                                <TableCell className="text-center px-1 sticky right-0 bg-card group-hover/row:bg-[var(--primary-pale)] dark:group-hover/row:bg-[var(--accent)] transition-colors z-10 border-l border-border">
                                  {!isVirtual ? (
                                    <div className="flex items-center justify-center gap-1">
                                      <Button
                                        type="button"
                                        variant="ghost"
                                        size="icon-sm"
                                        className="size-8 text-text-secondary hover:text-foreground"
                                        onClick={() => handleEdit(d)}
                                        aria-label={`Edit distribution for ${getClassNameWithSection(
                                          d
                                        )} ${getSubjectName(d.subject_id)}`}
                                        title="Edit distribution"
                                      >
                                        <Pencil className="size-3.5" />
                                      </Button>
                                      <Button
                                        type="button"
                                        variant="ghost"
                                        size="icon-sm"
                                        className="size-8 text-destructive hover:text-destructive hover:bg-destructive/10"
                                        onClick={() => triggerDelete(d.id)}
                                        aria-label={`Delete distribution for ${getClassNameWithSection(
                                          d
                                        )} ${getSubjectName(d.subject_id)}`}
                                        title="Delete distribution"
                                      >
                                        <Trash2 className="size-3.5" />
                                      </Button>
                                    </div>
                                  ) : (
                                    <Button
                                      type="button"
                                      variant="outline"
                                      size="sm"
                                      className="h-8 text-[12.5px] px-2.5 border-border-strong"
                                      onClick={() => handleAssign(d)}
                                    >
                                      Assign
                                    </Button>
                                  )}
                                </TableCell>
                              </TableRow>
                            );
                          })}
                        </TableBody>
                      </Table>
                    </div>

                    {/* Mobile Card List */}
                    <div className="md:hidden divide-y divide-border">
                      {filteredDisplayRows.map((d, idx) => {
                        const isVirtual = d.status === "pending_distribution";
                        return (
                          <div key={d.id} className="p-4 space-y-3">
                            <div className="flex items-start justify-between gap-2">
                              <div className="space-y-0.5">
                                <div className="flex items-center gap-2">
                                  <span className="text-[13px] text-text-muted tabular-nums">
                                    #{idx + 1}
                                  </span>
                                  <span className="font-semibold text-[14.5px] text-foreground">
                                    {getClassNameWithSection(d)}
                                  </span>
                                </div>
                                <div className="text-[14px] font-semibold text-[var(--link)]">
                                  {getSubjectName(d.subject_id)}
                                </div>
                              </div>
                              {isVirtual ? (
                                <Badge variant="neutral">Not distributed</Badge>
                              ) : d.status === "returned" ? (
                                <Badge variant="success" dot>
                                  Returned
                                </Badge>
                              ) : (
                                <Badge variant="warning" dot>
                                  Pending
                                </Badge>
                              )}
                            </div>

                            <div className="grid grid-cols-2 gap-2 text-[13px] bg-background border border-border p-3 rounded-xl">
                              <div>
                                <span className="text-text-muted block text-[13px] font-semibold">
                                  Examiner
                                </span>
                                <span className="font-semibold text-foreground">
                                  {(() => {
                                    const teacherId = isVirtual
                                      ? getRoutineTeacherId(
                                          d.class_id,
                                          d.section_id,
                                          d.subject_id
                                        )
                                      : d.teacher_id;
                                    return teacherId
                                      ? getTeacherName(teacherId)
                                      : "â€”";
                                  })()}
                                </span>
                              </div>
                              <div>
                                <span className="text-text-muted block text-[13px] font-semibold">
                                  Rechecker
                                </span>
                                <span className="font-semibold text-[var(--link)]">
                                  {d.recheck_teacher_id
                                    ? getTeacherName(d.recheck_teacher_id)
                                    : "â€”"}
                                </span>
                              </div>
                              <div>
                                <span className="text-text-muted block text-[13px] font-semibold">
                                  Copies
                                </span>
                                <span className="font-semibold tabular-nums text-foreground">
                                  {isVirtual ? "â€”" : d.total_copies}
                                </span>
                              </div>
                              <div>
                                <span className="text-text-muted block text-[13px] font-semibold">
                                  Status
                                </span>
                                <span>
                                  {isVirtual
                                    ? "â€”"
                                    : d.status === "returned"
                                      ? "Returned"
                                      : "Pending"}
                                </span>
                              </div>
                              <div>
                                <span className="text-text-muted block text-[13px] font-semibold">
                                  Hall received
                                </span>
                                <span className="tabular-nums text-foreground">
                                  {!isVirtual && d.date_received_from_hall
                                    ? formatDate(d.date_received_from_hall)
                                    : "â€”"}
                                </span>
                              </div>
                              <div>
                                <span className="text-text-muted block text-[13px] font-semibold">
                                  Given / Returned
                                </span>
                                <span className="tabular-nums text-foreground">
                                  {isVirtual
                                    ? "â€”"
                                    : `${
                                        normalizePaperDate(d.date_given)
                                          ? formatDate(d.date_given)
                                          : "â€”"
                                      } / ${
                                        normalizePaperDate(d.date_returned)
                                          ? formatDate(d.date_returned)
                                          : "â€”"
                                      }`}
                                </span>
                              </div>
                            </div>

                            {d.notes && (
                              <div className="text-[13px] text-text-muted bg-background border border-border p-2.5 rounded-lg">
                                <span className="font-semibold text-[13px] text-text-muted block mb-0.5">
                                  Remarks
                                </span>
                                {d.notes}
                              </div>
                            )}

                            <div className="pt-2 border-t border-border space-y-2">
                              {!isVirtual ? (
                                <>
                                  {(!d.date_received_from_hall ||
                                    !normalizePaperDate(d.date_given) ||
                                    d.status === "pending") && (
                                    <div className="flex flex-wrap items-center gap-2">
                                      {!d.date_received_from_hall && (
                                        <Button
                                          type="button"
                                          variant="outline"
                                          size="sm"
                                          className="flex-auto min-w-fit h-10 min-h-0 px-3 border-border-strong text-[var(--success-text)] font-medium"
                                          onClick={() =>
                                            void handleMarkReceivedFromHall(d.id)
                                          }
                                        >
                                          <CheckCircle className="size-3.5 mr-1" />{" "}
                                          Received
                                        </Button>
                                      )}
                                      {!normalizePaperDate(d.date_given) && (
                                        <Button
                                          type="button"
                                          variant="outline"
                                          size="sm"
                                          className="flex-auto min-w-fit h-10 min-h-0 px-3 border-border-strong text-[var(--info-text)] font-medium"
                                          onClick={() => void handleMarkGiven(d.id)}
                                        >
                                          <Send className="size-3.5 mr-1" /> Given
                                        </Button>
                                      )}
                                      {d.status === "pending" && (
                                        <Button
                                          type="button"
                                          variant="outline"
                                          size="sm"
                                          className="flex-auto min-w-fit h-10 min-h-0 px-3 border-border-strong text-[var(--success-text)] font-medium"
                                          onClick={() =>
                                            void handleMarkReturned(d.id)
                                          }
                                        >
                                          <CheckCircle className="size-3.5 mr-1" />{" "}
                                          Return
                                        </Button>
                                      )}
                                    </div>
                                  )}
                                  <div className="grid grid-cols-2 gap-2">
                                    <Button
                                      type="button"
                                      variant="outline"
                                      size="sm"
                                      className="w-full h-10 min-h-0 px-3 border-border-strong"
                                      onClick={() => handleEdit(d)}
                                    >
                                      <Pencil className="size-3.5 mr-1" /> Edit
                                    </Button>
                                    <Button
                                      type="button"
                                      variant="outline"
                                      size="sm"
                                      className="w-full h-10 min-h-0 px-3 border-border-strong text-destructive hover:text-destructive hover:bg-destructive/10"
                                      onClick={() => triggerDelete(d.id)}
                                    >
                                      <Trash2 className="size-3.5 mr-1" /> Delete
                                    </Button>
                                  </div>
                                </>
                              ) : (
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  className="w-full h-10 min-h-0 border-border-strong"
                                  onClick={() => handleAssign(d)}
                                >
                                  Assign distribution
                                </Button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </>
                )}
              </section>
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
          showExamSelector={!isExamControlled}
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
          <div
            className={cn(
              DASH_CARD,
              "p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 flex-wrap"
            )}
          >
            <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 flex-wrap">
              {!isExamControlled && (
                <Select value={selectedExam} onValueChange={setSelectedExam}>
                  <SelectTrigger className="w-full sm:w-[220px] h-10 rounded-lg border-border-strong bg-card">
                    <SelectValue placeholder="Select examination" />
                  </SelectTrigger>
                  <SelectContent>
                    {exams.map((e) => (
                      <SelectItem key={e.id} value={e.id}>
                        {e.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}

              {selectedExam && (
                <div className="relative w-full sm:w-[240px]">
                  <Search
                    className="size-4 absolute left-3 top-1/2 -translate-y-1/2 text-text-muted pointer-events-none"
                    strokeWidth={1.75}
                  />
                  <Input
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    aria-label="Search checking remuneration by teacher or subject"
                    placeholder="Search teacher, subject..."
                    className="w-full pl-9 pr-8 h-10 rounded-lg border-border-strong bg-background text-base md:text-sm"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery("")}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-text-muted hover:text-destructive transition-colors cursor-pointer"
                      aria-label="Clear search"
                    >
                      <X className="size-4" />
                    </button>
                  )}
                </div>
              )}

              {selectedExam && (
                <Select
                  value={remunerationStatusFilter}
                  onValueChange={(v) =>
                    setRemunerationStatusFilter(v as "all" | "returned")
                  }
                >
                  <SelectTrigger
                    aria-label="Filter bill by script status"
                    className="w-full sm:w-[164px] h-11 sm:h-10 rounded-lg border-border-strong bg-card text-[13.5px] font-medium shrink-0"
                  >
                    <SelectValue placeholder="All assigned" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All assigned</SelectItem>
                    <SelectItem value="returned">Returned only</SelectItem>
                  </SelectContent>
                </Select>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto sm:justify-end shrink-0">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={openClassRatesModal}
                className="flex-auto sm:flex-none min-w-fit h-11 sm:h-10 px-3 rounded-lg border-border-strong bg-card gap-1.5"
              >
                <SlidersHorizontal className="size-4" strokeWidth={1.75} />
                <span>Class rates</span>
              </Button>

              {selectedExam &&
                !isExamDataLoading &&
                teacherRemunerationList.length > 0 && (
                  <Button
                    type="button"
                    onClick={handlePrintRemunerationBill}
                    size="sm"
                    className="flex-auto sm:flex-none min-w-fit h-11 sm:h-10 px-4 rounded-lg gap-1.5 font-semibold"
                  >
                    <Printer className="size-4" strokeWidth={1.75} />
                    <span>Print bill</span>
                  </Button>
                )}
            </div>
          </div>

          {!selectedExam ? (
            <EmptyState
              icon={Coins}
              title="Pick an exam to see bills"
              description="Check per-paper rates, paper counts, and print teacher pay bills."
            />
          ) : isExamDataLoading ? (
            <div className="space-y-4">
              <Skeleton className="h-32 rounded-2xl" />
              <TableSkeleton rows={6} columns={8} />
            </div>
          ) : (
            <>
              <ExamKpiStrip
                items={remunerationKpiItems}
                ariaLabel="Paper checking remuneration summary"
              />

              <section
                aria-label="Teacher checking bill"
                className={cn(DASH_CARD, "overflow-hidden")}
              >
                <div className="px-5 sm:px-6 py-4 border-b border-border flex flex-wrap items-center justify-between gap-2">
                  <h2 className={DASH_SECTION_TITLE}>
                    Teacher checking bill
                  </h2>
                  <Badge variant="neutral" className="tabular-nums">
                    {teacherRemunerationList.length}{" "}
                    {teacherRemunerationList.length === 1
                      ? "teacher"
                      : "teachers"}
                  </Badge>
                </div>

                {teacherRemunerationList.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-14 text-center px-4">
                    <Coins
                      className="size-9 text-text-muted mb-3"
                      strokeWidth={1.5}
                    />
                    <p className="text-text-muted text-[14px]">
                      No paper checking distributions found for this exam.
                    </p>
                  </div>
                ) : (
                  <>
                    {/* Mobile Remuneration Card List */}
                    <div className="md:hidden divide-y divide-border">
                      {teacherRemunerationList.map((teacherData, tIdx) => (
                        <div
                          key={teacherData.teacherId}
                          className="p-4 space-y-3"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <span className="text-[13px] font-semibold text-text-muted tabular-nums mr-1.5">
                                #{(tIdx + 1).toString().padStart(2, "0")}
                              </span>
                              <span className="text-[14.5px] font-semibold text-foreground">
                                {teacherData.teacherName}
                              </span>
                            </div>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() =>
                                handlePrintTeacherVoucher(teacherData)
                              }
                              className="px-3 text-[var(--link)] border-border-strong shrink-0 gap-1.5"
                              title="Print individual teacher bill slip"
                            >
                              <Printer className="size-3.5" /> Slip
                            </Button>
                          </div>
                          <div className="space-y-1.5">
                            {teacherData.items.map((item) => {
                              const isRecheck = item.dutyType === "recheck";
                              return (
                                <div
                                  key={item.distId}
                                  className="flex items-center justify-between gap-2 text-[13px] bg-background border border-border rounded-xl px-3 py-2"
                                >
                                  <div className="min-w-0">
                                    <div className="font-semibold text-foreground truncate">
                                      {item.className} Â· {item.subjectName}
                                    </div>
                                    <div className="flex items-center gap-1.5 mt-0.5 text-[12.5px] text-text-muted tabular-nums">
                                      <Badge
                                        variant={
                                          isRecheck ? "default" : "success"
                                        }
                                        className="h-5 px-1.5"
                                      >
                                        {isRecheck ? "Recheck" : "Main"}
                                      </Badge>
                                      <span>
                                        {item.copies} copies @ BDT{" "}
                                        {formatBillCurrency(
                                          isRecheck
                                            ? item.recheckRate
                                            : item.mainRate
                                        )}
                                      </span>
                                    </div>
                                  </div>
                                  <div className="font-semibold text-foreground tabular-nums whitespace-nowrap">
                                    BDT {formatBillCurrency(item.totalAmount)}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                          <div className="flex items-center justify-between pt-1 text-[13px]">
                            <span className="text-text-muted font-medium tabular-nums">
                              Total ({teacherData.totalCopies} copies)
                            </span>
                            <span className="font-semibold text-[var(--link)] tabular-nums">
                              BDT {formatBillCurrency(teacherData.totalAmount)}
                            </span>
                          </div>
                        </div>
                      ))}
                      <div className="p-4 bg-background flex items-center justify-between text-[13.5px] font-semibold tabular-nums">
                        <span>
                          Grand total ({remunerationStats.totalCopies} copies)
                        </span>
                        <span className="text-[var(--success-text)]">
                          BDT {formatBillCurrency(remunerationStats.totalAmount)}
                        </span>
                      </div>
                    </div>

                    {/* Desktop Remuneration Table */}
                    <div className="hidden md:block w-full max-w-full overflow-x-auto thin-scrollbar">
                      <Table variant="plain" className="w-full min-w-[880px]">
                        <TableHeader>
                          <TableRow className="border-b border-border-strong hover:bg-transparent">
                            <TableHead className="w-10 text-center px-1.5">
                              Sl.
                            </TableHead>
                            <TableHead className="px-2 min-w-[130px]">
                              Teacher name
                            </TableHead>
                            <TableHead className="px-2 min-w-[100px]">
                              Class &amp; sec
                            </TableHead>
                            <TableHead className="px-2 min-w-[110px]">
                              Subject
                            </TableHead>
                            <TableHead className="text-center px-1.5 w-20">
                              Duty
                            </TableHead>
                            <TableHead className="text-center px-1.5 w-16">
                              Copies
                            </TableHead>
                            <TableHead className="text-center px-1.5">
                              Main rate
                            </TableHead>
                            <TableHead className="text-right px-2">
                              Main amt
                            </TableHead>
                            <TableHead className="text-center px-1.5">
                              Recheck rate
                            </TableHead>
                            <TableHead className="text-right px-2">
                              Recheck amt
                            </TableHead>
                            <TableHead className="text-right px-2.5">
                              Total amount
                            </TableHead>
                            <TableHead className="text-center w-20 px-1">
                              Slip
                            </TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {teacherRemunerationList.map((teacherData, tIdx) => {
                            const rowCount = teacherData.items.length;
                            return (
                              <React.Fragment key={teacherData.teacherId}>
                                {teacherData.items.map((item, itemIdx) => {
                                  const isFirst = itemIdx === 0;
                                  const isRecheck =
                                    item.dutyType === "recheck";
                                  return (
                                    <TableRow
                                      key={item.distId}
                                      className="hover:bg-surface-hover"
                                    >
                                      {isFirst && (
                                        <TableCell
                                          rowSpan={rowCount}
                                          className="text-[13px] text-center tabular-nums text-text-muted align-middle border-r border-border font-semibold px-1.5 py-2.5"
                                        >
                                          {(tIdx + 1)
                                            .toString()
                                            .padStart(2, "0")}
                                        </TableCell>
                                      )}
                                      {isFirst && (
                                        <TableCell
                                          rowSpan={rowCount}
                                          className="text-[13.5px] font-semibold text-foreground align-middle border-r border-border px-2 py-2.5"
                                        >
                                          {teacherData.teacherName}
                                        </TableCell>
                                      )}
                                      <TableCell className="text-[13px] font-medium px-2 py-2.5">
                                        {item.className}
                                      </TableCell>
                                      <TableCell className="text-[13px] px-2 py-2.5">
                                        {item.subjectName}
                                      </TableCell>
                                      <TableCell className="text-center px-1.5 py-2.5">
                                        <Badge
                                          variant={
                                            isRecheck ? "default" : "success"
                                          }
                                        >
                                          {isRecheck ? "Recheck" : "Main"}
                                        </Badge>
                                      </TableCell>
                                      <TableCell className="text-[13px] text-center tabular-nums font-semibold px-1.5 py-2.5">
                                        {item.copies}
                                      </TableCell>
                                      <TableCell className="text-[13px] text-center tabular-nums text-text-muted px-1.5 py-2.5">
                                        {!isRecheck
                                          ? `BDT ${formatBillCurrency(
                                              item.mainRate
                                            )}`
                                          : "â€”"}
                                      </TableCell>
                                      <TableCell className="text-[13px] text-right tabular-nums font-semibold text-foreground px-2 py-2.5">
                                        {!isRecheck
                                          ? `BDT ${formatBillCurrency(
                                              item.mainAmount
                                            )}`
                                          : "â€”"}
                                      </TableCell>
                                      <TableCell className="text-[13px] text-center tabular-nums text-text-muted px-1.5 py-2.5">
                                        {isRecheck
                                          ? `BDT ${formatBillCurrency(
                                              item.recheckRate
                                            )}`
                                          : "â€”"}
                                      </TableCell>
                                      <TableCell className="text-[13px] text-right tabular-nums font-semibold text-[var(--link)] px-2 py-2.5">
                                        {isRecheck
                                          ? `BDT ${formatBillCurrency(
                                              item.recheckAmount
                                            )}`
                                          : "â€”"}
                                      </TableCell>
                                      <TableCell className="text-[13.5px] text-right tabular-nums font-semibold text-foreground px-2.5 py-2.5 whitespace-nowrap">
                                        BDT{" "}
                                        {formatBillCurrency(item.totalAmount)}
                                      </TableCell>
                                      {isFirst && (
                                        <TableCell
                                          rowSpan={rowCount}
                                          className="text-center align-middle border-l border-border px-1.5 py-2.5"
                                        >
                                          <Button
                                            type="button"
                                            variant="ghost"
                                            size="sm"
                                            onClick={() =>
                                              handlePrintTeacherVoucher(
                                                teacherData
                                              )
                                            }
                                            className="h-8 px-2 text-[var(--link)] gap-1"
                                            title="Print individual teacher bill slip"
                                          >
                                            <Printer className="size-3.5" />
                                            <span>Slip</span>
                                          </Button>
                                        </TableCell>
                                      )}
                                    </TableRow>
                                  );
                                })}
                              </React.Fragment>
                            );
                          })}
                        </TableBody>
                        <TableFooter>
                          <TableRow className="border-t border-border-strong font-semibold">
                            <TableCell
                              colSpan={5}
                              className="text-[13px] text-right px-2 py-2.5"
                            >
                              Grand total
                            </TableCell>
                            <TableCell className="text-[13px] text-center tabular-nums px-1.5 py-2.5">
                              {remunerationStats.totalCopies}
                            </TableCell>
                            <TableCell className="text-[13px] text-center text-text-muted px-1.5 py-2.5">
                              Class-wise
                            </TableCell>
                            <TableCell className="text-[13px] text-right tabular-nums px-2 py-2.5">
                              BDT{" "}
                              {formatBillCurrency(
                                remunerationStats.totalMainAmount
                              )}
                            </TableCell>
                            <TableCell className="text-[13px] text-center text-text-muted px-1.5 py-2.5">
                              Class-wise
                            </TableCell>
                            <TableCell className="text-[13px] text-right tabular-nums text-[var(--link)] px-2 py-2.5">
                              BDT{" "}
                              {formatBillCurrency(
                                remunerationStats.totalRecheckAmount
                              )}
                            </TableCell>
                            <TableCell className="text-[13.5px] text-right tabular-nums text-[var(--success-text)] px-2.5 py-2.5 whitespace-nowrap">
                              BDT{" "}
                              {formatBillCurrency(
                                remunerationStats.totalAmount
                              )}
                            </TableCell>
                            <TableCell className="border-l border-border px-1 py-2.5" />
                          </TableRow>
                        </TableFooter>
                      </Table>
                    </div>
                  </>
                )}
              </section>
            </>
          )}
        </>
      )}

      {/* Class Rates Configuration Modal */}
      <Dialog open={classRatesModalOpen} onOpenChange={setClassRatesModalOpen}>
        <DialogContent className="sm:max-w-2xl p-6 border-border">
          <DialogHeader>
            <div className="flex items-center justify-between gap-2 flex-wrap pr-6">
              <DialogTitle className="text-[17px] font-semibold text-foreground flex items-center gap-2">
                <SlidersHorizontal
                  className="size-4 text-primary"
                  strokeWidth={1.75}
                />
                <span>Class-wise checking &amp; recheck rates (BDT)</span>
              </DialogTitle>
              <DialogDescription className="sr-only">
                Configure per-paper checking and recheck rates in BDT for each class.
              </DialogDescription>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleApplyPresetInTab}
                className="px-3 border-border-strong text-[var(--link)]"
              >
                Apply standard preset
              </Button>
            </div>
          </DialogHeader>
          <div className="py-3 space-y-3">
            <p className="text-[13.5px] text-text-muted">
              Set checking and rechecking pay per paper for each class.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[340px] overflow-y-auto pr-1 thin-scrollbar">
              {classes.map((cls) => (
                <div
                  key={cls.id}
                  className="p-3.5 rounded-xl border border-border bg-background space-y-2"
                >
                  <p className="text-[13.5px] font-semibold text-foreground">
                    {cls.name}
                  </p>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="space-y-1">
                      <Label
                        htmlFor={`main-rate-${cls.id}`}
                        className="text-[12.5px] font-medium text-text-muted block"
                      >
                        Main checking
                      </Label>
                      <div className="relative">
                        <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-text-muted font-semibold text-xs">
                          BDT
                        </span>
                        <Input
                          id={`main-rate-${cls.id}`}
                          type="number"
                          min="0"
                          step="0.5"
                          value={editingClassRates[cls.id] ?? "0"}
                          onChange={(e) =>
                            setEditingClassRates((prev) => ({
                              ...prev,
                              [cls.id]: e.target.value,
                            }))
                          }
                          className="pl-11 h-10 rounded-lg border-border-strong bg-card tabular-nums font-semibold text-right text-base md:text-sm"
                        />
                      </div>
                    </div>
                    <div className="space-y-1">
                      <Label
                        htmlFor={`recheck-rate-${cls.id}`}
                        className="text-[12.5px] font-medium text-[var(--link)] block"
                      >
                        Recheck
                      </Label>
                      <div className="relative">
                        <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-text-muted font-semibold text-xs">
                          BDT
                        </span>
                        <Input
                          id={`recheck-rate-${cls.id}`}
                          type="number"
                          min="0"
                          step="0.5"
                          value={editingClassRecheckRates[cls.id] ?? "0"}
                          onChange={(e) =>
                            setEditingClassRecheckRates((prev) => ({
                              ...prev,
                              [cls.id]: e.target.value,
                            }))
                          }
                          className="pl-11 h-10 rounded-lg border-border-strong bg-card tabular-nums font-semibold text-right text-[var(--link)] text-base md:text-sm"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
          <DialogFooter className="pt-2 gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setClassRatesModalOpen(false)}
              className="px-4 border-border-strong"
            >
              Cancel
            </Button>
            <Button
              type="button"
              onClick={() => void handleSaveClassRatesFromTab()}
              disabled={savingClassRates}
              className="px-4"
            >
              {savingClassRates ? "Saving..." : "Save class rates"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Add/Edit Distribution Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="text-[17px] font-semibold">
              {editingId ? "Edit distribution" : "Add paper distribution"}
            </DialogTitle>
            <DialogDescription className="sr-only">
              Assign or update exam paper distribution details for checking.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-2">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="dist-class" className="font-semibold">
                  Class *
                </Label>
                <Select
                  value={form.class_id}
                  onValueChange={(v) => handleFormChange("class_id", v)}
                  disabled={isFieldDisabled}
                >
                  <SelectTrigger
                    id="dist-class"
                    className="h-11 rounded-lg border-border-strong bg-card"
                  >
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
                <Label htmlFor="dist-section" className="font-semibold">
                  Section {filteredSections.length > 0 && "*"}
                </Label>
                <Select
                  value={form.section_id}
                  onValueChange={(v) => handleFormChange("section_id", v)}
                  disabled={
                    isFieldDisabled ||
                    !form.class_id ||
                    filteredSections.length === 0
                  }
                >
                  <SelectTrigger
                    id="dist-section"
                    className="h-11 rounded-lg border-border-strong bg-card"
                  >
                    <SelectValue
                      placeholder={
                        filteredSections.length === 0
                          ? "No sections"
                          : "Select section"
                      }
                    />
                  </SelectTrigger>
                  <SelectContent>
                    {filteredSections.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="dist-subject" className="font-semibold">
                  Subject *
                </Label>
                <Select
                  value={form.subject_id}
                  onValueChange={(v) => handleFormChange("subject_id", v)}
                  disabled={isFieldDisabled || !form.class_id}
                >
                  <SelectTrigger
                    id="dist-subject"
                    className="h-11 rounded-lg border-border-strong bg-card"
                  >
                    <SelectValue placeholder="Select subject" />
                  </SelectTrigger>
                  <SelectContent>
                    {filteredSubjects.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="dist-examiner" className="font-semibold">
                  Examiner teacher *
                </Label>
                <Select
                  value={form.teacher_id}
                  onValueChange={(v) => handleFormChange("teacher_id", v)}
                >
                  <SelectTrigger
                    id="dist-examiner"
                    className="h-11 rounded-lg border-border-strong bg-card"
                  >
                    <SelectValue placeholder="Select examiner" />
                  </SelectTrigger>
                  <SelectContent>
                    {teachers.map((t) => (
                      <SelectItem key={t.id} value={t.id}>
                        {t.name} â€” {t.designation}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label htmlFor="dist-rechecker" className="font-semibold">
                    Recheck teacher
                  </Label>
                  <span className="text-[13px] text-text-muted">(Optional)</span>
                </div>
                <Select
                  value={form.recheck_teacher_id || "_none"}
                  onValueChange={(v) =>
                    handleFormChange(
                      "recheck_teacher_id",
                      v === "_none" ? "" : v
                    )
                  }
                >
                  <SelectTrigger
                    id="dist-rechecker"
                    className="h-11 rounded-lg border-border-strong bg-card"
                  >
                    <SelectValue placeholder="Select rechecker" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="_none">None (no rechecker)</SelectItem>
                    {teachers.map((t) => (
                      <SelectItem key={t.id} value={t.id}>
                        {t.name} â€” {t.designation}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="dist-copies" className="font-semibold">
                  Copies *
                </Label>
                <Input
                  id="dist-copies"
                  type="number"
                  min="1"
                  value={form.total_copies}
                  onChange={(e) =>
                    handleFormChange("total_copies", e.target.value)
                  }
                  placeholder="e.g. 40"
                  className="h-11 rounded-lg border-border-strong bg-background tabular-nums text-base md:text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="dist-received-date" className="font-semibold">
                  Received from hall
                </Label>
                <DatePicker
                  id="dist-received-date"
                  value={form.date_received_from_hall}
                  onChange={(val) =>
                    handleFormChange("date_received_from_hall", val)
                  }
                  placeholder="Select hall receipt date"
                  className="h-11 border-border-strong bg-background"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="dist-given-date" className="font-semibold">
                  Date given
                </Label>
                <DatePicker
                  id="dist-given-date"
                  value={form.date_given}
                  onChange={(val) => handleFormChange("date_given", val)}
                  placeholder="Select handover date"
                  className="h-11 border-border-strong bg-background"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="dist-returned-date" className="font-semibold">
                  Date returned
                </Label>
                <DatePicker
                  id="dist-returned-date"
                  value={form.date_returned}
                  onChange={(val) => handleFormChange("date_returned", val)}
                  min={form.date_given || undefined}
                  placeholder="Leave empty if pending"
                  className="h-11 border-border-strong bg-background"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="dist-remarks" className="font-semibold">
                Remarks
              </Label>
              <Input
                id="dist-remarks"
                value={form.notes}
                onChange={(e) => handleFormChange("notes", e.target.value)}
                placeholder="Any notes..."
                className="h-11 rounded-lg border-border-strong bg-background text-base md:text-sm"
              />
            </div>
          </div>
          <DialogFooter className="gap-2 pt-2">
            <DialogClose asChild>
              <Button
                type="button"
                variant="outline"
                className="border-border-strong"
              >
                Cancel
              </Button>
            </DialogClose>
            <Button
              type="button"
              onClick={() => void handleSave()}
              disabled={saving}
            >
              {saving ? "Saving..." : editingId ? "Update" : "Add"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <Dialog open={deleteConfirmOpen} onOpenChange={setDeleteConfirmOpen}>
        <DialogContent className="sm:max-w-[400px] p-6 border-border">
          <DialogHeader>
            <DialogTitle className="text-[17px] font-semibold text-foreground">
              Confirm delete
            </DialogTitle>
            <DialogDescription className="sr-only">
              Confirm deletion of the selected paper distribution record.
            </DialogDescription>
          </DialogHeader>
          <div className="py-3">
            <p className="text-[14px] text-text-muted leading-relaxed">
              Are you sure you want to delete this paper distribution? This
              action cannot be undone.
            </p>
          </div>
          <DialogFooter className="pt-2 gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setDeleteConfirmOpen(false);
                setIdToDelete(null);
              }}
              className="px-4 border-border-strong"
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => void handleDelete()}
              disabled={saving}
              className="px-4"
            >
              {saving ? "Deleting..." : "Delete"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
