"use client";

import React, { useState, useMemo, useCallback, useEffect } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { toast } from "sonner";
import {
  Plus,
  Pencil,
  Trash2,
  CheckCircle2,
  Clock,
  Printer,
  Search,
  X,
  Send,
  Users,
  FileCheck2,
  AlertTriangle,
  List,
  Wand2,
} from "lucide-react";
import { autoAssignRecheckTeachers } from "@/lib/exams/exam-automation";
import { useDebounce } from "@/lib/hooks/use-debounce";
import { getDhakaDateString, formatDhakaDate } from "@/lib/date-utils";
import { generateDocumentCode } from "@/lib/document-codes";
import { printHtml } from "@/lib/print-utils";
import {
  renderCompactHeader,
  renderDocTitle,
  renderDocFooter,
  renderSignatureBlocks,
  wrapInPrintHtml,
} from "@/lib/print-document-builder";
import { cn, escapeHtml, sortByEnglishName } from "@/lib/utils";
import {
  DASH_CARD,
  DASH_SECTION_TITLE,
} from "@/components/dashboard/dashboard-chrome";
import { ExamKpiStrip, type ExamKpiItem } from "./ExamKpiStrip";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { DatePicker } from "@/components/ui/date-picker";
import { EmptyState } from "@/components/ui/empty-state";
import type { Exam, SchoolInfo } from "@/lib/database.types";
import {
  type PaperClassInfo,
  type PaperSectionInfo,
  type PaperSubjectInfo,
  type PaperTeacherInfo,
  type PaperRoutineInfo,
  type PaperDistributionRecord,
  type RecheckStatusFilter,
  type RecheckTeacherSummary,
  normalizePaperDate,
  resolveRecheckState,
  resolveMarkReturnedDates,
  computeRecheckStats,
  buildRecheckTeacherSummaries,
  filterRecheckTeacherSummaries,
} from "@/lib/exams/paper-recheck";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogClose,
} from "@/components/ui/dialog";
import { DropdownMenu } from "@/components/ui/dropdown-menu";

interface RecheckFormState {
  class_id: string;
  section_id: string;
  subject_id: string;
  teacher_id: string;
  recheck_teacher_id: string;
  total_copies: string;
  date_recheck_given: string;
  date_recheck_returned: string;
  notes: string;
}

function createEmptyRecheckForm(): RecheckFormState {
  return {
    class_id: "",
    section_id: "",
    subject_id: "",
    teacher_id: "",
    recheck_teacher_id: "",
    total_copies: "",
    date_recheck_given: getDhakaDateString(),
    date_recheck_returned: "",
    notes: "",
  };
}

interface RecheckPapersSectionProps {
  exams: Exam[];
  selectedExam: string;
  onSelectExam?: (examId: string) => void;
  showExamSelector?: boolean;
  distributions: PaperDistributionRecord[];
  classes: PaperClassInfo[];
  sections: PaperSectionInfo[];
  subjects: PaperSubjectInfo[];
  teachers: PaperTeacherInfo[];
  routines: PaperRoutineInfo[];
  schoolInfo: SchoolInfo | null;
  loading: boolean;
  supabase: SupabaseClient;
  onRefresh: () => Promise<void>;
}

export function RecheckPapersSection({
  exams,
  selectedExam,
  onSelectExam,
  showExamSelector = false,
  distributions,
  classes,
  sections,
  subjects,
  teachers,
  routines,
  schoolInfo,
  loading,
  supabase,
  onRefresh,
}: RecheckPapersSectionProps) {
  const [viewMode, setViewMode] = useState<"register" | "teachers">("register");
  const [statusFilter, setStatusFilter] =
    useState<RecheckStatusFilter>("assigned");
  const [selectedClassFilter, setSelectedClassFilter] = useState<string>("all");
  const [selectedTeacherFilter, setSelectedTeacherFilter] =
    useState<string>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const debouncedSearch = useDebounce(searchQuery, 250);

  const [saving, setSaving] = useState(false);
  const [updatingRowId, setUpdatingRowId] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingDistId, setEditingDistId] = useState<string | null>(null);
  const [lockClassSubject, setLockClassSubject] = useState(false);
  const [form, setForm] = useState<RecheckFormState>(createEmptyRecheckForm);
  const [removeTarget, setRemoveTarget] =
    useState<PaperDistributionRecord | null>(null);

  useEffect(() => {
    setSelectedClassFilter("all");
    setSelectedTeacherFilter("all");
    setSearchQuery("");
    setStatusFilter("assigned");
    setDialogOpen(false);
    setEditingDistId(null);
    setRemoveTarget(null);
    setForm(createEmptyRecheckForm());
  }, [selectedExam]);

  const classMap = useMemo(
    () => new Map(classes.map((c) => [c.id, c])),
    [classes]
  );
  const sectionMap = useMemo(
    () => new Map(sections.map((s) => [s.id, s])),
    [sections]
  );
  const subjectMap = useMemo(
    () => new Map(subjects.map((s) => [s.id, s])),
    [subjects]
  );
  const teacherMap = useMemo(
    () => new Map(teachers.map((t) => [t.id, t])),
    [teachers]
  );

  const sortedTeachers = useMemo(
    () => sortByEnglishName(teachers),
    [teachers]
  );

  const getClassName = useCallback(
    (classId: string) => classMap.get(classId)?.name || "â€”",
    [classMap]
  );

  const getClassSectionLabel = useCallback(
    (classId: string, sectionId: string | null) => {
      const cls = classMap.get(classId)?.name || "â€”";
      const sec = sectionId ? sectionMap.get(sectionId)?.name || "" : "";
      return sec ? `${cls} - ${sec}` : cls;
    },
    [classMap, sectionMap]
  );

  const getSubjectName = useCallback(
    (subjectId: string) => subjectMap.get(subjectId)?.name || "â€”",
    [subjectMap]
  );

  const getTeacherName = useCallback(
    (teacherId: string | null | undefined) => {
      if (!teacherId) return "â€”";
      return teacherMap.get(teacherId)?.name || "Unknown Teacher";
    },
    [teacherMap]
  );

  const getTeacherDesignation = useCallback(
    (teacherId: string | null | undefined) => {
      if (!teacherId) return "";
      return teacherMap.get(teacherId)?.designation || "";
    },
    [teacherMap]
  );

  const getRoutineTeacherId = useCallback(
    (classId: string, sectionId: string | null, subjectId: string) => {
      const match = routines.find(
        (r) =>
          r.class_id === classId &&
          (sectionId ? r.section_id === sectionId : true) &&
          r.subject_id === subjectId
      );
      return match?.teacher_id || "";
    },
    [routines]
  );

  const formatDateDisplay = useCallback((d: string | null | undefined) => {
    const clean = normalizePaperDate(d);
    if (!clean) return "â€”";
    return formatDhakaDate(clean);
  }, []);

  const savedDistributions = useMemo(
    () => distributions.filter((d) => d.status !== "pending_distribution"),
    [distributions]
  );

  const stats = useMemo(
    () => computeRecheckStats(savedDistributions),
    [savedDistributions]
  );

  const kpiItems: ExamKpiItem[] = useMemo(
    () => [
      {
        id: "recheck-subjects",
        label: "Recheck subjects",
        value: stats.totalSubjects.toLocaleString(),
        primaryFact: `${stats.totalCopies.toLocaleString()} total copies`,
      },
      {
        id: "recheck-teachers",
        label: "Recheck teachers",
        value: stats.teacherCount.toLocaleString(),
        primaryFact: `${stats.classesCovered} ${
          stats.classesCovered === 1 ? "class" : "classes"
        } covered`,
      },
      {
        id: "recheck-pending",
        label: "Pending return",
        value: stats.pendingSubjects.toLocaleString(),
        badge:
          stats.pendingSubjects > 0
            ? { text: "In progress", tone: "warning" }
            : { text: "Clear", tone: "success" },
        primaryFact: `${stats.pendingCopies.toLocaleString()} unreturned copies`,
      },
      {
        id: "recheck-returned",
        label: "Returned papers",
        value: stats.returnedSubjects.toLocaleString(),
        badge:
          stats.totalSubjects > 0 &&
          stats.returnedSubjects === stats.totalSubjects
            ? { text: "Complete", tone: "success" }
            : undefined,
        primaryFact: `${stats.returnedCopies.toLocaleString()} rechecked copies`,
      },
    ],
    [stats]
  );

  const allTeacherSummaries = useMemo(
    () =>
      buildRecheckTeacherSummaries(savedDistributions, {
        classes,
        sections,
        subjects,
        teachers,
      }),
    [savedDistributions, classes, sections, subjects, teachers]
  );

  const sortedDistributions = useMemo(() => {
    return [...savedDistributions].sort((a, b) => {
      const valA = classMap.get(a.class_id)?.numeric_value ?? 999;
      const valB = classMap.get(b.class_id)?.numeric_value ?? 999;
      if (valA !== valB) return valA - valB;

      const secA = a.section_id ? sectionMap.get(a.section_id)?.name || "" : "";
      const secB = b.section_id ? sectionMap.get(b.section_id)?.name || "" : "";
      if (secA !== secB) return secA.localeCompare(secB);

      const subA = subjectMap.get(a.subject_id)?.name || "";
      const subB = subjectMap.get(b.subject_id)?.name || "";
      return subA.localeCompare(subB);
    });
  }, [savedDistributions, classMap, sectionMap, subjectMap]);

  const effectiveTeacherFilter = useMemo(() => {
    if (selectedTeacherFilter === "all" || statusFilter === "unassigned") {
      return "all";
    }
    const stillExists = allTeacherSummaries.some(
      (t) => t.teacherId === selectedTeacherFilter
    );
    return stillExists ? selectedTeacherFilter : "all";
  }, [selectedTeacherFilter, statusFilter, allTeacherSummaries]);

  const handleExamChange = useCallback(
    (examId: string) => {
      setSelectedClassFilter("all");
      setSelectedTeacherFilter("all");
      setSearchQuery("");
      setStatusFilter("assigned");
      onSelectExam?.(examId);
    },
    [onSelectExam]
  );

  const filteredRegisterRows = useMemo(() => {
    return sortedDistributions.filter((row) => {
      const state = resolveRecheckState(row);

      if (statusFilter === "assigned" && state === "unassigned") return false;
      if (statusFilter === "pending" && state !== "pending") return false;
      if (statusFilter === "returned" && state !== "returned") return false;
      if (statusFilter === "unassigned" && state !== "unassigned") return false;

      if (
        selectedClassFilter !== "all" &&
        row.class_id !== selectedClassFilter
      ) {
        return false;
      }

      if (
        effectiveTeacherFilter !== "all" &&
        row.recheck_teacher_id !== effectiveTeacherFilter
      ) {
        return false;
      }

      if (debouncedSearch.trim()) {
        const q = debouncedSearch.toLowerCase().trim();
        const clsLabel = getClassSectionLabel(
          row.class_id,
          row.section_id
        ).toLowerCase();
        const subName = getSubjectName(row.subject_id).toLowerCase();
        const recheckName = row.recheck_teacher_id
          ? getTeacherName(row.recheck_teacher_id).toLowerCase()
          : "";
        const mainName = row.teacher_id
          ? getTeacherName(row.teacher_id).toLowerCase()
          : "";
        const notes = (row.notes || "").toLowerCase();

        if (
          !clsLabel.includes(q) &&
          !subName.includes(q) &&
          !recheckName.includes(q) &&
          !mainName.includes(q) &&
          !notes.includes(q)
        ) {
          return false;
        }
      }

      return true;
    });
  }, [
    sortedDistributions,
    statusFilter,
    selectedClassFilter,
    effectiveTeacherFilter,
    debouncedSearch,
    getClassSectionLabel,
    getSubjectName,
    getTeacherName,
  ]);

  const filteredTeacherSummaries = useMemo(
    () =>
      filterRecheckTeacherSummaries(allTeacherSummaries, {
        teacherId: effectiveTeacherFilter,
        classId: selectedClassFilter,
        statusFilter,
        searchQuery: debouncedSearch,
      }),
    [
      allTeacherSummaries,
      effectiveTeacherFilter,
      selectedClassFilter,
      statusFilter,
      debouncedSearch,
    ]
  );

  const filteredRegisterTotals = useMemo(() => {
    const totalCopies = filteredRegisterRows.reduce(
      (sum, row) => sum + (Number(row.total_copies) || 0),
      0
    );
    return { count: filteredRegisterRows.length, totalCopies };
  }, [filteredRegisterRows]);

  const filteredTeacherTotals = useMemo(() => {
    return filteredTeacherSummaries.reduce(
      (acc, t) => ({
        teachers: acc.teachers + 1,
        subjects: acc.subjects + t.totalSubjects,
        copies: acc.copies + t.totalCopies,
        pending: acc.pending + t.pendingSubjects,
        returned: acc.returned + t.returnedSubjects,
      }),
      { teachers: 0, subjects: 0, copies: 0, pending: 0, returned: 0 }
    );
  }, [filteredTeacherSummaries]);

  const formSections = useMemo(
    () =>
      form.class_id
        ? sections.filter((s) => s.class_id === form.class_id)
        : [],
    [sections, form.class_id]
  );

  const formSubjects = useMemo(
    () =>
      form.class_id
        ? subjects.filter((s) => s.class_id === form.class_id)
        : [],
    [subjects, form.class_id]
  );

  const matchedExistingDist = useMemo(() => {
    if (editingDistId) {
      return (
        savedDistributions.find((d) => d.id === editingDistId) || null
      );
    }
    if (!form.class_id || !form.subject_id) return null;
    const targetSection = form.section_id || null;
    return (
      savedDistributions.find(
        (d) =>
          d.class_id === form.class_id &&
          (d.section_id || null) === targetSection &&
          d.subject_id === form.subject_id
      ) || null
    );
  }, [
    editingDistId,
    savedDistributions,
    form.class_id,
    form.section_id,
    form.subject_id,
  ]);

  const effectiveMainTeacherId =
    matchedExistingDist?.teacher_id || form.teacher_id || "";
  const isSameAsMainExaminer = Boolean(
    form.recheck_teacher_id &&
      effectiveMainTeacherId &&
      form.recheck_teacher_id === effectiveMainTeacherId
  );

  const hasActiveFilters =
    selectedClassFilter !== "all" ||
    effectiveTeacherFilter !== "all" ||
    searchQuery.trim() !== "" ||
    statusFilter !== "assigned";

  const handleClearFilters = () => {
    setSelectedClassFilter("all");
    setSelectedTeacherFilter("all");
    setSearchQuery("");
    setStatusFilter("assigned");
  };

  const handleOpenAssignNew = () => {
    setEditingDistId(null);
    setLockClassSubject(false);
    setForm(createEmptyRecheckForm());
    setDialogOpen(true);
  };

  const handleOpenAssignForRow = (dist: PaperDistributionRecord) => {
    setEditingDistId(dist.id);
    setLockClassSubject(true);
    setForm({
      class_id: dist.class_id,
      section_id: dist.section_id || "",
      subject_id: dist.subject_id,
      teacher_id: dist.teacher_id || "",
      recheck_teacher_id: dist.recheck_teacher_id || "",
      total_copies: dist.total_copies ? String(dist.total_copies) : "",
      date_recheck_given:
        normalizePaperDate(dist.date_recheck_given) || getDhakaDateString(),
      date_recheck_returned:
        normalizePaperDate(dist.date_recheck_returned) || "",
      notes: dist.notes || "",
    });
    setDialogOpen(true);
  };

  const handleFormFieldChange = (
    field: keyof RecheckFormState,
    value: string
  ) => {
    setForm((prev) => {
      const next = { ...prev, [field]: value };

      if (field === "class_id") {
        next.section_id = "";
        next.subject_id = "";
        next.teacher_id = "";
        next.recheck_teacher_id = "";
        next.total_copies = "";
        next.date_recheck_given = getDhakaDateString();
        next.date_recheck_returned = "";
        next.notes = "";
      }

      if (field === "section_id" || field === "subject_id") {
        const targetSec = next.section_id || null;
        const existing =
          next.class_id && next.subject_id
            ? savedDistributions.find(
                (d) =>
                  d.class_id === next.class_id &&
                  (d.section_id || null) === targetSec &&
                  d.subject_id === next.subject_id
              )
            : undefined;

        if (existing) {
          next.teacher_id = existing.teacher_id || "";
          next.total_copies = existing.total_copies
            ? String(existing.total_copies)
            : "";
          next.recheck_teacher_id = existing.recheck_teacher_id || "";
          next.date_recheck_given =
            normalizePaperDate(existing.date_recheck_given) ||
            getDhakaDateString();
          next.date_recheck_returned =
            normalizePaperDate(existing.date_recheck_returned) || "";
          next.notes = existing.notes || "";
        } else {
          const routineTeacher =
            next.class_id && next.subject_id
              ? getRoutineTeacherId(next.class_id, targetSec, next.subject_id)
              : "";
          next.teacher_id = routineTeacher;
          next.total_copies = "";
          next.recheck_teacher_id = "";
          next.date_recheck_given = getDhakaDateString();
          next.date_recheck_returned = "";
          next.notes = "";
        }
      }

      return next;
    });
  };

  const handleSaveRecheck = async () => {
    if (!selectedExam) {
      toast.error("Select an exam first.");
      return;
    }

    const classHasSections = formSections.length > 0;
    if (
      !form.class_id ||
      (classHasSections && !form.section_id) ||
      !form.subject_id ||
      !form.recheck_teacher_id ||
      !form.date_recheck_given
    ) {
      toast.error(
        "Please fill all required fields (Class, Subject, Recheck teacher, and Date given)."
      );
      return;
    }

    const copiesNum = Number.parseInt(form.total_copies, 10);
    if (!Number.isFinite(copiesNum) || copiesNum < 1) {
      toast.error("Enter a valid number of paper copies (at least 1).");
      return;
    }

    if (
      form.date_recheck_returned &&
      form.date_recheck_given &&
      form.date_recheck_returned < form.date_recheck_given
    ) {
      toast.error(
        "Return date cannot be earlier than the date given for recheck."
      );
      return;
    }

    const resolvedStatus = form.date_recheck_returned ? "returned" : "pending";
    const targetDist = matchedExistingDist;

    if (!targetDist && !form.teacher_id) {
      toast.error("Select the main examiner for this new paper record.");
      return;
    }

    setSaving(true);
    try {
      if (targetDist) {
        const { error } = await supabase
          .from("exam_paper_distributions")
          .update({
            recheck_teacher_id: form.recheck_teacher_id,
            total_copies: copiesNum,
            date_recheck_given: form.date_recheck_given,
            date_recheck_returned: form.date_recheck_returned || null,
            recheck_status: resolvedStatus,
            notes: form.notes.trim() || null,
          })
          .eq("id", targetDist.id);

        if (error) throw error;
        toast.success(
          editingDistId ? "Recheck record updated." : "Recheck teacher assigned."
        );
      } else {
        const { error } = await supabase
          .from("exam_paper_distributions")
          .insert({
            exam_id: selectedExam,
            class_id: form.class_id,
            section_id: form.section_id || null,
            subject_id: form.subject_id,
            teacher_id: form.teacher_id,
            recheck_teacher_id: form.recheck_teacher_id,
            total_copies: copiesNum,
            date_given: "1970-01-01",
            date_returned: null,
            date_received_from_hall: null,
            date_recheck_given: form.date_recheck_given,
            date_recheck_returned: form.date_recheck_returned || null,
            status: "pending",
            recheck_status: resolvedStatus,
            notes: form.notes.trim() || null,
          });

        if (error) throw error;
        toast.success("Recheck paper record created.");
      }

      setDialogOpen(false);
      await onRefresh();
    } catch (err) {
      console.error("[RecheckPapersSection] Save failed:", err);
      toast.error("Failed to save recheck record. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  const handleMarkRecheckGiven = async (dist: PaperDistributionRecord) => {
    const today = getDhakaDateString();
    setUpdatingRowId(dist.id);
    try {
      const { error } = await supabase
        .from("exam_paper_distributions")
        .update({
          date_recheck_given: today,
          recheck_status: normalizePaperDate(dist.date_recheck_returned)
            ? "returned"
            : "pending",
        })
        .eq("id", dist.id);

      if (error) throw error;
      toast.success("Marked as given for recheck.");
      await onRefresh();
    } catch {
      toast.error("Failed to update recheck handover date.");
    } finally {
      setUpdatingRowId(null);
    }
  };

  const handleMarkRecheckReturned = async (dist: PaperDistributionRecord) => {
    const today = getDhakaDateString();
    const safeDates = resolveMarkReturnedDates(dist.date_recheck_given, today);
    setUpdatingRowId(dist.id);
    try {
      const { error } = await supabase
        .from("exam_paper_distributions")
        .update({
          date_recheck_given: safeDates.date_recheck_given,
          date_recheck_returned: safeDates.date_recheck_returned,
          recheck_status: "returned",
        })
        .eq("id", dist.id);

      if (error) throw error;
      toast.success("Recheck marked as returned.");
      await onRefresh();
    } catch {
      toast.error("Failed to mark recheck as returned.");
    } finally {
      setUpdatingRowId(null);
    }
  };

  const handleConfirmRemoveRecheck = async () => {
    if (!removeTarget) return;
    setSaving(true);
    try {
      const { error } = await supabase
        .from("exam_paper_distributions")
        .update({
          recheck_teacher_id: null,
          date_recheck_given: null,
          date_recheck_returned: null,
          recheck_status: null,
        })
        .eq("id", removeTarget.id);

      if (error) throw error;
      toast.success("Recheck assignment removed.");
      setRemoveTarget(null);
      await onRefresh();
    } catch {
      toast.error("Failed to remove recheck assignment.");
    } finally {
      setSaving(false);
    }
  };

  const handleAutoAssignRecheckers = async () => {
    if (!selectedExam) return;
    if (teachers.length < 2) {
      toast.error("At least 2 teachers are needed so recheckers differ from main examiners.");
      return;
    }

    const plan = autoAssignRecheckTeachers({
      distributions: savedDistributions.map((d) => ({
        id: d.id,
        teacher_id: d.teacher_id,
        subjectName: getSubjectName(d.subject_id),
        total_copies: Number(d.total_copies) || 0,
        recheck_teacher_id: d.recheck_teacher_id,
      })),
      teachers: teachers.map((t) => ({
        id: t.id,
        name: t.name,
        subject_specialty: t.subject_specialty,
      })),
    });

    if (plan.assignments.length === 0) {
      toast.info("All distributed papers already have recheck teachers assigned.");
      return;
    }

    setSaving(true);
    try {
      const todayStr = getDhakaDateString();
      const distById = new Map(savedDistributions.map((d) => [d.id, d]));
      const CHUNK_SIZE = 10;
      for (let i = 0; i < plan.assignments.length; i += CHUNK_SIZE) {
        const chunk = plan.assignments.slice(i, i + CHUNK_SIZE);
        const updates = await Promise.all(
          chunk.map((item) => {
            const dist = distById.get(item.distributionId);
            const mainReturned = dist?.status === "returned";
            return supabase
              .from("exam_paper_distributions")
              .update({
                recheck_teacher_id: item.recheckTeacherId,
                // Only stamp handout date if main examiner has already returned the scripts
                date_recheck_given: mainReturned ? todayStr : null,
                recheck_status: "pending",
              })
              .eq("id", item.distributionId);
          })
        );
        const firstErr = updates.find((u) => u.error)?.error;
        if (firstErr) throw firstErr;
      }

      toast.success(
        `Auto-assigned independent recheckers for ${plan.assignments.length} paper bundle(s).`
      );
    } catch {
      toast.error("Failed to auto-assign recheck teachers.");
    } finally {
      await onRefresh();
      setSaving(false);
    }
  };

  const handlePrintRegister = (scope: "assigned" | "pending" | "returned") => {
    if (!selectedExam) {
      toast.error("Select an exam first.");
      return;
    }

    // Respect active class, teacher, and search filters when printing the register
    const rowsToPrint = sortedDistributions.filter((row) => {
      const state = resolveRecheckState(row);
      if (scope === "assigned" && state === "unassigned") return false;
      if (scope === "pending" && state !== "pending") return false;
      if (scope === "returned" && state !== "returned") return false;
      if (selectedClassFilter !== "all" && row.class_id !== selectedClassFilter) return false;
      if (effectiveTeacherFilter !== "all" && row.recheck_teacher_id !== effectiveTeacherFilter) {
        return false;
      }
      if (debouncedSearch.trim()) {
        const q = debouncedSearch.trim().toLowerCase();
        const hay = `${getClassSectionLabel(row.class_id, row.section_id)} ${getSubjectName(row.subject_id)} ${getTeacherName(row.recheck_teacher_id)} ${getTeacherName(row.teacher_id)}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (rowsToPrint.length === 0) {
      toast.warning("No recheck records match the selected print option.");
      return;
    }

    const examName =
      exams.find((e) => e.id === selectedExam)?.name || "Examination";
    const docTitle =
      scope === "pending"
        ? "PENDING PAPER RECHECK REGISTER"
        : scope === "returned"
          ? "RETURNED PAPER RECHECK REGISTER"
          : "PAPER RECHECK DISTRIBUTION REGISTER";

    const totalCopies = rowsToPrint.reduce(
      (sum, r) => sum + (Number(r.total_copies) || 0),
      0
    );
    const statusFilterLabel =
      scope === "pending"
        ? "PENDING"
        : scope === "returned"
          ? "RETURNED"
          : "ASSIGNED";

    const rowsHtml = rowsToPrint
      .map((row, idx) => {
        const recheckName = getTeacherName(row.recheck_teacher_id);
        const recheckPhone = row.recheck_teacher_id
          ? teacherMap.get(row.recheck_teacher_id)?.phone || ""
          : "";

        return `
          <tr>
            <td data-emphasis="true" style="text-align:center;font-variant-numeric:tabular-nums;">${
              idx + 1
            }</td>
            <td data-emphasis="true" style="color:var(--p-ink);">${escapeHtml(
              getClassSectionLabel(row.class_id, row.section_id)
            )}</td>
            <td>${escapeHtml(getSubjectName(row.subject_id))}</td>
            <td>
              <div data-emphasis="true">${escapeHtml(recheckName)}</div>
              ${
                recheckPhone
                  ? `<div style="font-size:7.5pt;color:var(--p-ink-3);font-variant-numeric:tabular-nums;">${escapeHtml(
                      recheckPhone
                    )}</div>`
                  : ""
              }
            </td>
            <td data-emphasis="true" style="text-align:center;font-variant-numeric:tabular-nums;">${
              row.total_copies
            }</td>
            <td style="text-align:center;font-size:8.5pt;white-space:nowrap;font-variant-numeric:tabular-nums;">${escapeHtml(
              formatDateDisplay(row.date_recheck_given)
            )}</td>
            <td style="text-align:center;font-size:8.5pt;white-space:nowrap;font-variant-numeric:tabular-nums;">${escapeHtml(
              formatDateDisplay(row.date_recheck_returned)
            )}</td>
          </tr>
        `;
      })
      .join("");

    const headerHtml = renderCompactHeader(schoolInfo, { centered: true });
    const titleHtml = renderDocTitle(docTitle);
    const sigHtml = renderSignatureBlocks([
      { title: "Recheck Custodian" },
      { title: "Exam Controller" },
      { title: "Principal", name: schoolInfo?.principal_name || undefined },
    ]);
    const footerDate = new Date().toLocaleDateString("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      timeZone: "Asia/Dhaka",
    });
    const footerHtml = renderDocFooter({
      docNo: generateDocumentCode("RCH"),
      timestamp: footerDate,
      website: schoolInfo?.website || undefined,
    });

    const bodyHtml = `
      ${headerHtml}
      ${titleHtml}
      <div class="pd-meta-row">
        <div><strong>EXAMINATION:</strong> ${escapeHtml(examName)}</div>
        <div><strong>STATUS FILTER:</strong> ${statusFilterLabel}</div>
        <div><strong>DATE:</strong> ${footerDate}</div>
      </div>
      <table class="pd-table" style="margin-bottom:8px;width:100%;table-layout:fixed;">
        <thead>
          <tr>
            <th style="width:6%;text-align:center;">Sl.</th>
            <th style="width:16%;">Class &amp; Sec</th>
            <th style="width:19%;">Subject</th>
            <th style="width:23%;">Recheck Teacher</th>
            <th style="width:10%;text-align:center;">Copies</th>
            <th style="width:13%;text-align:center;">Date Given</th>
            <th style="width:13%;text-align:center;">Date Returned</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml}
          <tr class="pd-total-row">
            <td colspan="4" data-emphasis="true" style="text-align:right;padding-right:10px;">TOTAL COPIES</td>
            <td data-emphasis="true" style="text-align:center;font-variant-numeric:tabular-nums;">${totalCopies}</td>
            <td colspan="2"></td>
          </tr>
        </tbody>
      </table>
      ${sigHtml}
      ${footerHtml}
    `;

    printHtml(
      wrapInPrintHtml({
        title: `${docTitle} - ${examName}`,
        orientation: "portrait",
        theme: "minimal",
        minimalVariant: "flow",
        school: schoolInfo,
        body: bodyHtml,
      })
    );
  };

  const handlePrintTeacherSummary = () => {
    if (!selectedExam) {
      toast.error("Select an exam first.");
      return;
    }
    if (filteredTeacherSummaries.length === 0) {
      toast.warning("No recheck assignments match the current filters.");
      return;
    }

    const examName =
      exams.find((e) => e.id === selectedExam)?.name || "Examination";
    const rowsHtml = filteredTeacherSummaries
      .map((teacher, idx) => {
        const subjectListHtml = teacher.items
          .map(
            (i) =>
              `<div><strong>${escapeHtml(i.classLabel)}</strong>: ${escapeHtml(
                i.subjectName
              )} (${i.copies}) â€” ${
                i.state === "returned" ? "Returned" : "Pending"
              }</div>`
          )
          .join("");

        return `
          <tr>
            <td data-emphasis="true" style="text-align:center;font-variant-numeric:tabular-nums;vertical-align:top;">${
              idx + 1
            }</td>
            <td style="vertical-align:top;">
              <div data-emphasis="true">${escapeHtml(
                teacher.teacherName
              )}</div>
              ${
                teacher.designation
                  ? `<div style="font-size:7.5pt;color:var(--p-ink-3);">${escapeHtml(
                      teacher.designation
                    )}</div>`
                  : ""
              }
            </td>
            <td style="font-size:8pt;line-height:1.45;">${subjectListHtml}</td>
            <td data-emphasis="true" style="text-align:center;font-variant-numeric:tabular-nums;vertical-align:top;">${
              teacher.totalSubjects
            }</td>
            <td data-emphasis="true" style="text-align:center;font-variant-numeric:tabular-nums;vertical-align:top;">${
              teacher.totalCopies
            }</td>
            <td style="vertical-align:bottom;"></td>
          </tr>
        `;
      })
      .join("");

    const headerHtml = renderCompactHeader(schoolInfo, { centered: true });
    const titleHtml = renderDocTitle("TEACHER-WISE PAPER RECHECK SUMMARY");
    const sigHtml = renderSignatureBlocks([
      { title: "Recheck Custodian" },
      { title: "Exam Controller" },
      { title: "Principal", name: schoolInfo?.principal_name || undefined },
    ]);
    const footerDate = new Date().toLocaleDateString("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      timeZone: "Asia/Dhaka",
    });
    const footerHtml = renderDocFooter({
      docNo: generateDocumentCode("RCS"),
      timestamp: footerDate,
      website: schoolInfo?.website || undefined,
    });

    const bodyHtml = `
      ${headerHtml}
      ${titleHtml}
      <div class="pd-meta-row">
        <div><strong>EXAMINATION:</strong> ${escapeHtml(examName)}</div>
        <div><strong>TOTAL COPIES:</strong> ${filteredTeacherTotals.copies}</div>
        <div><strong>DATE:</strong> ${footerDate}</div>
      </div>
      <table class="pd-table" style="margin-bottom:8px;width:100%;table-layout:fixed;">
        <thead>
          <tr>
            <th style="width:5%;text-align:center;">Sl.</th>
            <th style="width:21%;">Recheck Teacher</th>
            <th style="width:37%;">Assigned Classes &amp; Subjects</th>
            <th style="width:10%;text-align:center;">Subjects</th>
            <th style="width:9%;text-align:center;">Copies</th>
            <th style="width:18%;text-align:center;">Signature</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml}
          <tr class="pd-total-row">
            <td colspan="3" data-emphasis="true" style="text-align:right;padding-right:10px;">GRAND TOTAL</td>
            <td data-emphasis="true" style="text-align:center;font-variant-numeric:tabular-nums;">${filteredTeacherTotals.subjects}</td>
            <td data-emphasis="true" style="text-align:center;font-variant-numeric:tabular-nums;">${filteredTeacherTotals.copies}</td>
            <td></td>
          </tr>
        </tbody>
      </table>
      ${sigHtml}
      ${footerHtml}
    `;

    printHtml(
      wrapInPrintHtml({
        title: `Teacher-Wise Recheck Summary - ${examName}`,
        orientation: "portrait",
        theme: "minimal",
        minimalVariant: "flow",
        school: schoolInfo,
        body: bodyHtml,
      })
    );
  };

  const handlePrintTeacherSlip = (teacher: RecheckTeacherSummary) => {
    const examName =
      exams.find((e) => e.id === selectedExam)?.name || "Examination";

    const rowsHtml = teacher.items
      .map(
        (item, idx) => `
        <tr>
          <td data-emphasis="true" style="text-align:center;font-variant-numeric:tabular-nums;">${
            idx + 1
          }</td>
          <td data-emphasis="true">${escapeHtml(item.classLabel)}</td>
          <td>${escapeHtml(item.subjectName)}</td>
          <td style="font-size:8.5pt;color:var(--p-ink-2);">${escapeHtml(
            item.mainTeacherName
          )}</td>
          <td data-emphasis="true" style="text-align:center;font-variant-numeric:tabular-nums;">${
            item.copies
          }</td>
          <td style="text-align:center;font-size:8.5pt;font-variant-numeric:tabular-nums;">${escapeHtml(
            formatDateDisplay(item.dateGiven)
          )}</td>
          <td style="text-align:center;font-size:8.5pt;font-variant-numeric:tabular-nums;">${escapeHtml(
            formatDateDisplay(item.dateReturned)
          )}</td>
          <td data-emphasis="true" style="text-align:center;font-size:8.5pt;">${
            item.state === "returned" ? "Returned" : "Pending"
          }</td>
        </tr>
      `
      )
      .join("");

    const headerHtml = renderCompactHeader(schoolInfo, { centered: true });
    const titleHtml = renderDocTitle("PAPER RECHECK HANDOVER & RETURN SLIP");
    const sigHtml = renderSignatureBlocks([
      { title: "Recheck Teacher Signature" },
      { title: "Exam Controller" },
      { title: "Principal", name: schoolInfo?.principal_name || undefined },
    ]);
    const footerDate = new Date().toLocaleDateString("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      timeZone: "Asia/Dhaka",
    });
    const footerHtml = renderDocFooter({
      docNo: generateDocumentCode("RSL"),
      timestamp: footerDate,
      website: schoolInfo?.website || undefined,
    });

    const bodyHtml = `
      ${headerHtml}
      ${titleHtml}
      <div class="pd-meta-row">
        <div><strong>RECHECK TEACHER:</strong> ${escapeHtml(
          teacher.teacherName
        )}</div>
        <div><strong>EXAMINATION:</strong> ${escapeHtml(examName)}</div>
        <div><strong>DATE:</strong> ${footerDate}</div>
      </div>
      <table class="pd-table" style="margin-bottom:8px;width:100%;table-layout:fixed;">
        <thead>
          <tr>
            <th style="width:5%;text-align:center;">Sl.</th>
            <th style="width:14%;">Class &amp; Sec</th>
            <th style="width:18%;">Subject</th>
            <th style="width:18%;">Main Examiner</th>
            <th style="width:9%;text-align:center;">Copies</th>
            <th style="width:12%;text-align:center;">Date Given</th>
            <th style="width:12%;text-align:center;">Date Returned</th>
            <th style="width:12%;text-align:center;">Status</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml}
          <tr class="pd-total-row">
            <td colspan="4" data-emphasis="true" style="text-align:right;padding-right:10px;">TOTAL (${
              teacher.totalSubjects
            } SUBJECTS)</td>
            <td data-emphasis="true" style="text-align:center;font-variant-numeric:tabular-nums;">${
              teacher.totalCopies
            }</td>
            <td colspan="3" style="text-align:center;font-size:8.5pt;">Pending: ${
              teacher.pendingSubjects
            } â€¢ Returned: ${teacher.returnedSubjects}</td>
          </tr>
        </tbody>
      </table>
      ${sigHtml}
      ${footerHtml}
    `;

    printHtml(
      wrapInPrintHtml({
        title: `Recheck Slip - ${teacher.teacherName}`,
        orientation: "portrait",
        theme: "minimal",
        minimalVariant: "flow",
        school: schoolInfo,
        body: bodyHtml,
      })
    );
  };

  return (
    <div className="space-y-5 w-full max-w-full min-w-0">
      {/* Toolbar & Filters */}
      {(selectedExam || showExamSelector) && (
        <div className={cn(DASH_CARD, "p-4 space-y-3")}>
        <div className="flex flex-col lg:flex-row lg:items-center gap-2.5 flex-wrap">
          {showExamSelector && (
            <Select value={selectedExam} onValueChange={handleExamChange}>
              <SelectTrigger
                aria-label="Select examination for recheck papers"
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

          {selectedExam && (
            <>
              <div className="grid grid-cols-2 gap-2 lg:contents">
                <Select
                  value={selectedClassFilter}
                  onValueChange={setSelectedClassFilter}
                >
                  <SelectTrigger
                    aria-label="Filter rechecks by class"
                    className="w-full min-w-0 lg:w-[155px] h-10 rounded-lg border-border-strong bg-card"
                  >
                    <SelectValue placeholder="All classes" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All classes</SelectItem>
                    {classes.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                <Select
                  value={effectiveTeacherFilter}
                  onValueChange={(v) => {
                    if (v !== "all" && statusFilter === "unassigned") {
                      setStatusFilter("assigned");
                    }
                    setSelectedTeacherFilter(v);
                  }}
                >
                  <SelectTrigger
                    aria-label="Filter by recheck teacher"
                    className="w-full min-w-0 lg:w-[200px] h-10 rounded-lg border-border-strong bg-card"
                  >
                    <SelectValue placeholder="All recheck teachers" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All recheck teachers</SelectItem>
                    {allTeacherSummaries.map((t) => (
                      <SelectItem key={t.teacherId} value={t.teacherId}>
                        {t.teacherName} ({t.totalSubjects})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="relative w-full lg:w-[220px]">
                <Search
                  className="size-4 absolute left-3 top-1/2 -translate-y-1/2 text-text-muted pointer-events-none"
                  strokeWidth={1.75}
                />
                <Input
                  id="recheck-papers-search"
                  name="recheck_search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  aria-label="Search recheck papers by teacher, class, or subject"
                  placeholder="Search teacher, class, subject..."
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

              <Select
                value={statusFilter}
                onValueChange={(v) => {
                  const next = v as "assigned" | "pending" | "returned" | "unassigned";
                  if (next === "unassigned") {
                    setSelectedTeacherFilter("all");
                  }
                  setStatusFilter(next);
                }}
              >
                <SelectTrigger
                  aria-label="Filter rechecks by status"
                  className="w-full sm:w-[186px] h-11 sm:h-10 rounded-lg border-border-strong bg-card text-[13.5px] font-medium tabular-nums shrink-0"
                >
                  <SelectValue placeholder="All rechecks" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="assigned">
                    All rechecks ({stats.totalSubjects})
                  </SelectItem>
                  <SelectItem value="pending">
                    Pending ({stats.pendingSubjects})
                  </SelectItem>
                  <SelectItem value="returned">
                    Returned ({stats.returnedSubjects})
                  </SelectItem>
                  {viewMode === "register" && (
                    <SelectItem value="unassigned">
                      Unassigned ({stats.unassignedCount})
                    </SelectItem>
                  )}
                </SelectContent>
              </Select>

              <div
                className={cn(
                  stats.totalSubjects > 0 ? "grid grid-cols-2" : "flex",
                  "sm:flex sm:flex-row items-center gap-2 lg:ml-auto"
                )}
              >
                {stats.totalSubjects > 0 && (
                  <DropdownMenu
                    align="right"
                    className="w-full sm:w-auto"
                    triggerClassName="w-full sm:w-auto justify-center h-10 rounded-lg border-border-strong bg-card px-3 text-[13.5px]"
                    options={[
                      {
                        label: "Print all recheck papers",
                        onClick: () => handlePrintRegister("assigned"),
                        Icon: <FileCheck2 className="size-4 text-primary" />,
                      },
                      {
                        label: "Print pending rechecks",
                        onClick: () => handlePrintRegister("pending"),
                        Icon: (
                          <Clock className="size-4 text-[var(--warning-text)]" />
                        ),
                      },
                      {
                        label: "Print returned rechecks",
                        onClick: () => handlePrintRegister("returned"),
                        Icon: (
                          <CheckCircle2 className="size-4 text-[var(--success-text)]" />
                        ),
                      },
                      {
                        label: "Print teacher-wise summary",
                        onClick: handlePrintTeacherSummary,
                        Icon: <Users className="size-4 text-primary" />,
                      },
                    ]}
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <Printer className="size-4 shrink-0" strokeWidth={1.75} />
                      <span>Print</span>
                    </span>
                  </DropdownMenu>
                )}

                {stats.unassignedCount > 0 && (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={saving}
                    onClick={() => void handleAutoAssignRecheckers()}
                    className="w-full sm:w-auto h-10 px-3.5 rounded-lg border-primary/40 bg-[var(--primary-tint)] text-[var(--accent-foreground)] hover:bg-[var(--primary-tint)]/80 gap-1.5 font-semibold"
                  >
                    <Wand2 className="size-4 shrink-0" strokeWidth={1.75} />
                    <span>Auto-assign ({stats.unassignedCount})</span>
                  </Button>
                )}

                <Button
                  type="button"
                  onClick={handleOpenAssignNew}
                  className="w-full sm:w-auto h-10 px-4 rounded-lg gap-1.5 font-semibold"
                >
                  <Plus className="size-4 shrink-0" strokeWidth={1.75} />
                  <span>Assign recheck</span>
                </Button>
              </div>
            </>
          )}
        </div>
        </div>
      )}

      {!selectedExam ? (
        <EmptyState
          icon={FileCheck2}
          title="Select an exam to manage recheck records"
          description="Track which teacher received each class and subject for rechecking, handover dates, and return status."
        />
      ) : loading ? (
        <div className="space-y-4">
          <Skeleton className="h-32 rounded-2xl" />
          <Skeleton className="h-72 rounded-2xl" />
        </div>
      ) : (
        <>
          <ExamKpiStrip items={kpiItems} ariaLabel="Recheck papers summary" />

          <section
            aria-label={
              viewMode === "register"
                ? "Recheck paper register"
                : "Teacher-wise recheck summary"
            }
            className={cn(DASH_CARD, "overflow-hidden")}
          >
            <div className="px-5 sm:px-6 py-4 border-b border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className={DASH_SECTION_TITLE}>
                  {viewMode === "register"
                    ? "Recheck paper register"
                    : "Teacher-wise recheck summary"}
                </h2>

                {selectedClassFilter !== "all" && (
                  <Badge variant="outline">
                    Class: {getClassName(selectedClassFilter)}
                  </Badge>
                )}

                {effectiveTeacherFilter !== "all" && (
                  <Badge variant="default">
                    Teacher: {getTeacherName(effectiveTeacherFilter)}
                  </Badge>
                )}

                {hasActiveFilters && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={handleClearFilters}
                    className="h-8 text-text-muted hover:text-foreground px-2"
                  >
                    Clear filters
                  </Button>
                )}
              </div>

              <SegmentedControl<"register" | "teachers">
                ariaLabel="Recheck ledger view"
                size="sm"
                value={viewMode}
                onValueChange={(next) => {
                  if (next === "teachers" && statusFilter === "unassigned") {
                    setStatusFilter("assigned");
                  }
                  setViewMode(next);
                }}
                options={[
                  {
                    value: "register",
                    label: "Subject register",
                    icon: <List className="size-3.5" />,
                  },
                  {
                    value: "teachers",
                    label: "By teacher",
                    badge: allTeacherSummaries.length,
                    icon: <Users className="size-3.5" />,
                  },
                ]}
              />
            </div>

            {viewMode === "register" && (
              <>
                {filteredRegisterRows.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-14 px-4 text-center">
                    <FileCheck2
                      className="size-9 text-text-muted mb-3"
                      strokeWidth={1.5}
                    />
                    {stats.totalSubjects === 0 && !hasActiveFilters ? (
                      <>
                        <p className="text-[14.5px] font-medium text-foreground">
                          No papers have been assigned for recheck yet
                        </p>
                        <p className="text-[13.5px] text-text-muted mt-1 max-w-sm">
                          Assign a recheck teacher to any distributed exam
                          subject or log a new recheck entry directly.
                        </p>
                        <div className="flex flex-wrap items-center justify-center gap-2 mt-4">
                          <Button
                            type="button"
                            size="sm"
                            onClick={handleOpenAssignNew}
                            className="gap-1.5"
                          >
                            <Plus className="size-4" />
                            <span>Assign recheck</span>
                          </Button>
                          {stats.unassignedCount > 0 && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => setStatusFilter("unassigned")}
                              className="border-border-strong"
                            >
                              Browse unassigned ({stats.unassignedCount})
                            </Button>
                          )}
                        </div>
                      </>
                    ) : (
                      <>
                        <p className="text-[14px] text-text-muted">
                          No recheck records match the selected filters.
                        </p>
                        <Button
                          type="button"
                          variant="link"
                          size="sm"
                          onClick={handleClearFilters}
                          className="mt-1"
                        >
                          Reset filters
                        </Button>
                      </>
                    )}
                  </div>
                ) : (
                  <>
                    {/* Desktop Register Table */}
                    <div className="hidden md:block w-full max-w-full overflow-x-auto thin-scrollbar">
                      <Table variant="plain" className="w-full">
                        <TableHeader>
                          <TableRow className="border-b border-border-strong hover:bg-transparent">
                            <TableHead className="w-10 text-center px-2">
                              #
                            </TableHead>
                            <TableHead className="px-2.5">
                              Class &amp; section
                            </TableHead>
                            <TableHead className="px-2.5">Subject</TableHead>
                            <TableHead className="px-2.5">
                              Recheck teacher
                            </TableHead>
                            <TableHead className="text-center w-16 px-2">
                              Copies
                            </TableHead>
                            <TableHead className="px-2.5">Date given</TableHead>
                            <TableHead className="px-2.5">
                              Date returned
                            </TableHead>
                            <TableHead className="text-center px-2.5">
                              Status
                            </TableHead>
                            <TableHead className="px-2.5">Remarks</TableHead>
                            <TableHead className="text-center w-[96px] sticky right-0 bg-card z-20 border-l border-border">
                              Actions
                            </TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {filteredRegisterRows.map((row, idx) => {
                            const state = resolveRecheckState(row);
                            const isAssigned = state !== "unassigned";
                            const givenDate = normalizePaperDate(
                              row.date_recheck_given
                            );
                            const returnedDate = normalizePaperDate(
                              row.date_recheck_returned
                            );
                            const sameAsMain = Boolean(
                              row.teacher_id &&
                                row.recheck_teacher_id &&
                                row.teacher_id === row.recheck_teacher_id
                            );
                            const isBusy = updatingRowId === row.id;

                            return (
                              <TableRow
                                key={row.id}
                                className="group/row hover:bg-surface-hover transition-colors"
                              >
                                <TableCell className="text-[13px] text-center text-text-muted tabular-nums px-2">
                                  {idx + 1}
                                </TableCell>
                                <TableCell className="text-[13.5px] font-semibold text-foreground px-2.5 whitespace-nowrap">
                                  {getClassSectionLabel(
                                    row.class_id,
                                    row.section_id
                                  )}
                                </TableCell>
                                <TableCell className="text-[13.5px] text-foreground px-2.5">
                                  {getSubjectName(row.subject_id)}
                                </TableCell>
                                <TableCell className="text-[13px] px-2.5">
                                  {isAssigned ? (
                                    <div className="space-y-0.5">
                                      <div className="flex items-center gap-1.5 flex-wrap">
                                        <span className="font-semibold text-foreground">
                                          {getTeacherName(
                                            row.recheck_teacher_id
                                          )}
                                        </span>
                                        {sameAsMain && (
                                          <Badge
                                            variant="warning"
                                            className="h-5 px-1.5"
                                            title="Recheck teacher is the same as the main examiner"
                                          >
                                            Same as main
                                          </Badge>
                                        )}
                                      </div>
                                      <div className="text-[12.5px] text-text-muted">
                                        {getTeacherDesignation(
                                          row.recheck_teacher_id
                                        )
                                          ? `${getTeacherDesignation(
                                              row.recheck_teacher_id
                                            )} Â· `
                                          : ""}
                                        Main: {getTeacherName(row.teacher_id)}
                                      </div>
                                    </div>
                                  ) : (
                                    <div className="space-y-0.5">
                                      <span className="text-text-muted">
                                        Not assigned
                                      </span>
                                      <div className="text-[12.5px] text-text-muted">
                                        Main: {getTeacherName(row.teacher_id)}
                                      </div>
                                    </div>
                                  )}
                                </TableCell>
                                <TableCell className="text-[13.5px] text-center tabular-nums font-semibold px-2">
                                  {row.total_copies}
                                </TableCell>
                                <TableCell className="text-[13px] px-2.5 whitespace-nowrap tabular-nums">
                                  {!isAssigned ? (
                                    <span className="text-text-muted">â€”</span>
                                  ) : givenDate ? (
                                    <span>{formatDateDisplay(givenDate)}</span>
                                  ) : (
                                    <Button
                                      type="button"
                                      variant="outline"
                                      size="sm"
                                      disabled={isBusy}
                                      onClick={() =>
                                        void handleMarkRecheckGiven(row)
                                      }
                                      className="h-7 text-[12.5px] px-2 border-border-strong text-[var(--info-text)] gap-1"
                                      title="Mark recheck papers as given today"
                                    >
                                      <Send className="size-3" /> Mark given
                                    </Button>
                                  )}
                                </TableCell>
                                <TableCell className="text-[13px] px-2.5 whitespace-nowrap tabular-nums">
                                  {!isAssigned ? (
                                    <span className="text-text-muted">â€”</span>
                                  ) : returnedDate ? (
                                    <span className="text-[var(--success-text)] font-medium">
                                      {formatDateDisplay(returnedDate)}
                                    </span>
                                  ) : (
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="sm"
                                      disabled={isBusy}
                                      onClick={() =>
                                        void handleMarkRecheckReturned(row)
                                      }
                                      className="h-7 text-[12.5px] px-2 text-[var(--warning-text)] hover:bg-[var(--warning-bg)] font-medium"
                                    >
                                      Mark returned
                                    </Button>
                                  )}
                                </TableCell>
                                <TableCell className="text-center px-2.5 whitespace-nowrap">
                                  {state === "returned" ? (
                                    <Badge variant="success" dot>
                                      Returned
                                    </Badge>
                                  ) : state === "pending" ? (
                                    <Badge variant="warning" dot>
                                      Pending
                                    </Badge>
                                  ) : (
                                    <Badge variant="neutral">Unassigned</Badge>
                                  )}
                                </TableCell>
                                <TableCell
                                  className="text-[13px] text-text-muted max-w-[140px] truncate px-2.5"
                                  title={row.notes || undefined}
                                >
                                  {row.notes || "â€”"}
                                </TableCell>
                                <TableCell className="text-center px-1.5 sticky right-0 bg-card group-hover/row:bg-[var(--primary-pale)] dark:group-hover/row:bg-[var(--accent)] transition-colors z-10 border-l border-border">
                                  {isAssigned ? (
                                    <div className="flex items-center justify-center gap-1">
                                      <Button
                                        type="button"
                                        variant="ghost"
                                        size="icon-sm"
                                        className="size-8 text-text-secondary hover:text-foreground"
                                        onClick={() =>
                                          handleOpenAssignForRow(row)
                                        }
                                        aria-label={`Edit recheck details for ${getClassSectionLabel(
                                          row.class_id,
                                          row.section_id
                                        )} ${getSubjectName(row.subject_id)}`}
                                        title="Edit recheck"
                                      >
                                        <Pencil className="size-3.5" />
                                      </Button>
                                      <Button
                                        type="button"
                                        variant="ghost"
                                        size="icon-sm"
                                        className="size-8 text-destructive hover:text-destructive hover:bg-destructive/10"
                                        onClick={() => setRemoveTarget(row)}
                                        aria-label={`Remove recheck assignment for ${getClassSectionLabel(
                                          row.class_id,
                                          row.section_id
                                        )} ${getSubjectName(row.subject_id)}`}
                                        title="Remove recheck"
                                      >
                                        <Trash2 className="size-3.5" />
                                      </Button>
                                    </div>
                                  ) : (
                                    <Button
                                      type="button"
                                      variant="outline"
                                      size="sm"
                                      onClick={() => handleOpenAssignForRow(row)}
                                      className="h-8 text-[12.5px] px-2.5 border-border-strong"
                                    >
                                      Assign
                                    </Button>
                                  )}
                                </TableCell>
                              </TableRow>
                            );
                          })}
                        </TableBody>
                        <TableFooter>
                          <TableRow className="border-t border-border-strong font-semibold text-foreground">
                            <TableCell
                              colSpan={4}
                              className="text-[13px] text-right px-2.5 py-2.5"
                            >
                              Showing {filteredRegisterTotals.count}{" "}
                              {filteredRegisterTotals.count === 1
                                ? "subject"
                                : "subjects"}
                            </TableCell>
                            <TableCell className="text-[13px] text-center tabular-nums px-2 py-2.5">
                              {filteredRegisterTotals.totalCopies.toLocaleString()}
                            </TableCell>
                            <TableCell colSpan={5} className="px-2.5 py-2.5" />
                          </TableRow>
                        </TableFooter>
                      </Table>
                    </div>

                    {/* Mobile Card View */}
                    <div className="md:hidden divide-y divide-border">
                      {filteredRegisterRows.map((row, idx) => {
                        const state = resolveRecheckState(row);
                        const isAssigned = state !== "unassigned";
                        const givenDate = normalizePaperDate(
                          row.date_recheck_given
                        );
                        const returnedDate = normalizePaperDate(
                          row.date_recheck_returned
                        );
                        const sameAsMain = Boolean(
                          row.teacher_id &&
                            row.recheck_teacher_id &&
                            row.teacher_id === row.recheck_teacher_id
                        );
                        const recheckDesig = getTeacherDesignation(
                          row.recheck_teacher_id
                        );
                        const isBusy = updatingRowId === row.id;

                        return (
                          <div key={row.id} className="p-4 space-y-3">
                            <div className="flex items-start justify-between gap-2">
                              <div className="space-y-0.5 min-w-0">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="text-[13px] text-text-muted tabular-nums">
                                    #{idx + 1}
                                  </span>
                                  <span className="font-semibold text-[14.5px] text-foreground">
                                    {getClassSectionLabel(
                                      row.class_id,
                                      row.section_id
                                    )}
                                  </span>
                                </div>
                                <div className="text-[14px] font-semibold text-[var(--link)] break-words">
                                  {getSubjectName(row.subject_id)}
                                </div>
                              </div>
                              {state === "returned" ? (
                                <Badge variant="success" dot>
                                  Returned
                                </Badge>
                              ) : state === "pending" ? (
                                <Badge variant="warning" dot>
                                  Pending
                                </Badge>
                              ) : (
                                <Badge variant="neutral">Unassigned</Badge>
                              )}
                            </div>

                            <div className="grid grid-cols-2 gap-2.5 text-[13px] bg-background border border-border p-3 rounded-xl">
                              <div className="min-w-0">
                                <span className="text-text-muted block text-[13px] font-semibold">
                                  Recheck teacher
                                </span>
                                <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
                                  <span className="font-semibold text-foreground break-words">
                                    {isAssigned
                                      ? getTeacherName(row.recheck_teacher_id)
                                      : "Not assigned"}
                                  </span>
                                  {sameAsMain && (
                                    <Badge
                                      variant="warning"
                                      className="h-5 px-1.5"
                                    >
                                      Same as main
                                    </Badge>
                                  )}
                                </div>
                                {isAssigned && recheckDesig && (
                                  <span className="text-[13px] text-text-muted block mt-0.5">
                                    {recheckDesig}
                                  </span>
                                )}
                              </div>
                              <div className="min-w-0">
                                <span className="text-text-muted block text-[13px] font-semibold">
                                  Copies
                                </span>
                                <span className="font-semibold tabular-nums text-foreground block mt-0.5">
                                  {row.total_copies}
                                </span>
                              </div>
                              <div className="min-w-0">
                                <span className="text-text-muted block text-[13px] font-semibold">
                                  Date given
                                </span>
                                <span className="tabular-nums text-foreground block mt-0.5">
                                  {formatDateDisplay(givenDate)}
                                </span>
                              </div>
                              <div className="min-w-0">
                                <span className="text-text-muted block text-[13px] font-semibold">
                                  Date returned
                                </span>
                                <span
                                  className={cn(
                                    "tabular-nums block mt-0.5",
                                    returnedDate
                                      ? "text-[var(--success-text)] font-medium"
                                      : "text-foreground"
                                  )}
                                >
                                  {formatDateDisplay(returnedDate)}
                                </span>
                              </div>
                              <div className="col-span-2 pt-1.5 border-t border-border text-[12.5px] text-text-muted">
                                Main examiner:{" "}
                                <span className="text-foreground font-medium">
                                  {getTeacherName(row.teacher_id)}
                                </span>
                              </div>
                            </div>

                            {row.notes && (
                              <p className="text-[13px] text-text-muted bg-background border border-border px-3 py-2 rounded-lg break-words">
                                {row.notes}
                              </p>
                            )}

                            <div className="pt-2 border-t border-border space-y-2">
                              {isAssigned ? (
                                <>
                                  {(!givenDate || state === "pending") && (
                                    <div
                                      className={cn(
                                        "grid gap-2",
                                        !givenDate && state === "pending"
                                          ? "grid-cols-2"
                                          : "grid-cols-1"
                                      )}
                                    >
                                      {!givenDate && (
                                        <Button
                                          type="button"
                                          variant="outline"
                                          size="sm"
                                          disabled={isBusy}
                                          onClick={() =>
                                            void handleMarkRecheckGiven(row)
                                          }
                                          className="w-full min-w-0 h-10 min-h-0 px-2.5 border-border-strong text-[var(--info-text)] gap-1.5"
                                        >
                                          <Send className="size-3.5 shrink-0" />
                                          <span>Mark given</span>
                                        </Button>
                                      )}
                                      {state === "pending" && (
                                        <Button
                                          type="button"
                                          variant="outline"
                                          size="sm"
                                          disabled={isBusy}
                                          onClick={() =>
                                            void handleMarkRecheckReturned(row)
                                          }
                                          className="w-full min-w-0 h-10 min-h-0 px-2.5 border-border-strong text-[var(--success-text)] gap-1.5"
                                        >
                                          <CheckCircle2 className="size-3.5 shrink-0" />
                                          <span>Mark returned</span>
                                        </Button>
                                      )}
                                    </div>
                                  )}
                                  <div className="grid grid-cols-2 gap-2">
                                    <Button
                                      type="button"
                                      variant="outline"
                                      size="sm"
                                      onClick={() =>
                                        handleOpenAssignForRow(row)
                                      }
                                      className="w-full h-10 min-h-0 px-2.5 border-border-strong gap-1"
                                    >
                                      <Pencil className="size-3.5" /> Edit
                                    </Button>
                                    <Button
                                      type="button"
                                      variant="outline"
                                      size="sm"
                                      onClick={() => setRemoveTarget(row)}
                                      className="w-full h-10 min-h-0 px-2.5 border-border-strong text-destructive hover:text-destructive hover:bg-destructive/10 gap-1"
                                    >
                                      <Trash2 className="size-3.5" /> Remove
                                    </Button>
                                  </div>
                                </>
                              ) : (
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  onClick={() => handleOpenAssignForRow(row)}
                                  className="w-full h-10 min-h-0 border-border-strong"
                                >
                                  Assign recheck teacher
                                </Button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                      <div className="p-4 bg-background flex items-center justify-between text-[13px] font-semibold tabular-nums">
                        <span>
                          Total ({filteredRegisterTotals.count}{" "}
                          {filteredRegisterTotals.count === 1
                            ? "subject"
                            : "subjects"}
                          )
                        </span>
                        <span>
                          {filteredRegisterTotals.totalCopies.toLocaleString()}{" "}
                          copies
                        </span>
                      </div>
                    </div>
                  </>
                )}
              </>
            )}

            {viewMode === "teachers" && (
              <>
                {filteredTeacherSummaries.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-14 px-4 text-center">
                    <Users className="size-9 text-text-muted mb-3" />
                    <p className="text-[14px] text-text-muted">
                      {allTeacherSummaries.length === 0
                        ? "No recheck teachers assigned for this exam yet."
                        : "No teachers match the selected filters."}
                    </p>
                    {allTeacherSummaries.length === 0 ? (
                      <Button
                        type="button"
                        size="sm"
                        onClick={handleOpenAssignNew}
                        className="mt-3 gap-1.5"
                      >
                        <Plus className="size-4" />
                        <span>Assign recheck</span>
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        variant="link"
                        size="sm"
                        onClick={handleClearFilters}
                        className="mt-1"
                      >
                        Reset filters
                      </Button>
                    )}
                  </div>
                ) : (
                  <>
                    {/* Desktop Teacher Summary Table */}
                    <div className="hidden md:block w-full max-w-full overflow-x-auto thin-scrollbar">
                      <Table variant="plain" className="w-full">
                        <TableHeader>
                          <TableRow className="border-b border-border-strong hover:bg-transparent">
                            <TableHead className="w-10 text-center px-2">
                              #
                            </TableHead>
                            <TableHead className="px-2.5 min-w-[170px]">
                              Recheck teacher
                            </TableHead>
                            <TableHead className="text-center w-24 px-2">
                              Subjects
                            </TableHead>
                            <TableHead className="px-2.5 min-w-[260px]">
                              Classes &amp; subjects assigned
                            </TableHead>
                            <TableHead className="text-center w-20 px-2">
                              Copies
                            </TableHead>
                            <TableHead className="text-center w-20 px-2">
                              Pending
                            </TableHead>
                            <TableHead className="text-center w-20 px-2">
                              Returned
                            </TableHead>
                            <TableHead className="text-center w-[150px] px-2">
                              Actions
                            </TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {filteredTeacherSummaries.map((teacher, idx) => (
                            <TableRow
                              key={teacher.teacherId}
                              className="hover:bg-surface-hover transition-colors"
                            >
                              <TableCell className="text-[13px] text-center text-text-muted tabular-nums px-2 align-top py-3">
                                {idx + 1}
                              </TableCell>
                              <TableCell className="text-[13.5px] px-2.5 align-top py-3">
                                <div className="font-semibold text-foreground">
                                  {teacher.teacherName}
                                </div>
                                {teacher.designation && (
                                  <div className="text-[12.5px] text-text-muted">
                                    {teacher.designation}
                                  </div>
                                )}
                                {teacher.phone && (
                                  <div className="text-[12.5px] text-text-muted tabular-nums mt-0.5">
                                    {teacher.phone}
                                  </div>
                                )}
                              </TableCell>
                              <TableCell className="text-center align-top py-3">
                                <Badge variant="default" className="tabular-nums">
                                  {teacher.totalSubjects}
                                </Badge>
                              </TableCell>
                              <TableCell className="px-2.5 align-top py-3">
                                <div className="flex flex-wrap gap-1.5">
                                  {teacher.items.map((item) => (
                                    <Badge
                                      key={item.distributionId}
                                      variant={
                                        item.state === "returned"
                                          ? "success"
                                          : "warning"
                                      }
                                      dot
                                      className="h-auto py-0.5 px-2 whitespace-normal text-left max-w-full leading-snug"
                                    >
                                      {item.classLabel} Â· {item.subjectName} (
                                      {item.copies})
                                    </Badge>
                                  ))}
                                </div>
                              </TableCell>
                              <TableCell className="text-[13.5px] text-center font-semibold tabular-nums px-2 align-top py-3">
                                {teacher.totalCopies.toLocaleString()}
                              </TableCell>
                              <TableCell className="text-[13.5px] text-center tabular-nums px-2 align-top py-3">
                                <span
                                  className={
                                    teacher.pendingSubjects > 0
                                      ? "font-semibold text-[var(--warning-text)]"
                                      : "text-text-muted"
                                  }
                                >
                                  {teacher.pendingSubjects}
                                </span>
                              </TableCell>
                              <TableCell className="text-[13.5px] text-center tabular-nums px-2 align-top py-3">
                                <span
                                  className={
                                    teacher.returnedSubjects > 0
                                      ? "font-semibold text-[var(--success-text)]"
                                      : "text-text-muted"
                                  }
                                >
                                  {teacher.returnedSubjects}
                                </span>
                              </TableCell>
                              <TableCell className="text-center px-2 align-top py-3">
                                <div className="flex items-center justify-center gap-1">
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => {
                                      setSelectedTeacherFilter(
                                        teacher.teacherId
                                      );
                                      setStatusFilter("assigned");
                                      setViewMode("register");
                                    }}
                                    className="h-8 px-2 text-foreground"
                                  >
                                    Ledger
                                  </Button>
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    onClick={() =>
                                      handlePrintTeacherSlip(teacher)
                                    }
                                    className="h-8 px-2 text-[var(--link)] gap-1"
                                    title="Print recheck handover slip"
                                  >
                                    <Printer className="size-3.5" /> Slip
                                  </Button>
                                </div>
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                        <TableFooter>
                          <TableRow className="border-t border-border-strong font-semibold text-foreground">
                            <TableCell
                              colSpan={2}
                              className="text-[13px] text-right px-2.5 py-2.5"
                            >
                              Grand total ({filteredTeacherTotals.teachers}{" "}
                              {filteredTeacherTotals.teachers === 1
                                ? "teacher"
                                : "teachers"}
                              )
                            </TableCell>
                            <TableCell className="text-[13px] text-center tabular-nums px-2 py-2.5">
                              {filteredTeacherTotals.subjects}
                            </TableCell>
                            <TableCell className="text-[13px] text-text-muted px-2.5 py-2.5">
                              All assigned recheck subjects
                            </TableCell>
                            <TableCell className="text-[13px] text-center tabular-nums px-2 py-2.5">
                              {filteredTeacherTotals.copies.toLocaleString()}
                            </TableCell>
                            <TableCell className="text-[13px] text-center tabular-nums text-[var(--warning-text)] px-2 py-2.5">
                              {filteredTeacherTotals.pending}
                            </TableCell>
                            <TableCell className="text-[13px] text-center tabular-nums text-[var(--success-text)] px-2 py-2.5">
                              {filteredTeacherTotals.returned}
                            </TableCell>
                            <TableCell className="px-2 py-2.5" />
                          </TableRow>
                        </TableFooter>
                      </Table>
                    </div>

                    {/* Mobile Teacher Summary Cards */}
                    <div className="md:hidden divide-y divide-border">
                      {filteredTeacherSummaries.map((teacher, idx) => (
                        <div key={teacher.teacherId} className="p-4 space-y-3">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="text-[13px] text-text-muted tabular-nums">
                                  #{idx + 1}
                                </span>
                                <span className="text-[14.5px] font-semibold text-foreground break-words">
                                  {teacher.teacherName}
                                </span>
                              </div>
                              {teacher.designation && (
                                <div className="text-[13px] text-text-muted mt-0.5">
                                  {teacher.designation}
                                </div>
                              )}
                            </div>
                            <Badge variant="default" className="tabular-nums shrink-0">
                              {teacher.totalSubjects}{" "}
                              {teacher.totalSubjects === 1
                                ? "subject"
                                : "subjects"}
                            </Badge>
                          </div>

                          <div className="grid grid-cols-3 gap-2 text-center text-[13px] bg-background border border-border p-2.5 rounded-xl tabular-nums">
                            <div>
                              <div className="text-[13px] text-text-muted font-semibold">
                                Copies
                              </div>
                              <div className="font-semibold text-foreground mt-0.5">
                                {teacher.totalCopies}
                              </div>
                            </div>
                            <div>
                              <div className="text-[13px] text-[var(--warning-text)] font-semibold">
                                Pending
                              </div>
                              <div className="font-semibold text-[var(--warning-text)] mt-0.5">
                                {teacher.pendingSubjects}
                              </div>
                            </div>
                            <div>
                              <div className="text-[13px] text-[var(--success-text)] font-semibold">
                                Returned
                              </div>
                              <div className="font-semibold text-[var(--success-text)] mt-0.5">
                                {teacher.returnedSubjects}
                              </div>
                            </div>
                          </div>

                          <div className="space-y-1.5">
                            {teacher.items.map((item) => (
                              <Badge
                                key={item.distributionId}
                                variant={
                                  item.state === "returned"
                                    ? "success"
                                    : "warning"
                                }
                                dot
                                className="flex w-full min-w-0 justify-between h-auto min-h-7 py-1 px-2.5 text-left leading-snug"
                              >
                                <span className="truncate flex-1">
                                  {item.classLabel} Â· {item.subjectName}
                                </span>
                                <span className="shrink-0 font-semibold tabular-nums">
                                  {item.copies}
                                </span>
                              </Badge>
                            ))}
                          </div>

                          <div className="grid grid-cols-2 gap-2 pt-1">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => {
                                setSelectedTeacherFilter(teacher.teacherId);
                                setStatusFilter("assigned");
                                setViewMode("register");
                              }}
                              className="w-full px-3 border-border-strong"
                            >
                              View ledger
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => handlePrintTeacherSlip(teacher)}
                              className="w-full px-3 border-border-strong text-[var(--link)] gap-1.5"
                            >
                              <Printer className="size-3.5 shrink-0" />
                              <span>Print slip</span>
                            </Button>
                          </div>
                        </div>
                      ))}
                      <div className="p-4 bg-background flex flex-wrap items-center justify-between gap-2 text-[13px] font-semibold tabular-nums">
                        <span>
                          Total: {filteredTeacherTotals.teachers}{" "}
                          {filteredTeacherTotals.teachers === 1
                            ? "teacher"
                            : "teachers"}{" "}
                          Â· {filteredTeacherTotals.subjects}{" "}
                          {filteredTeacherTotals.subjects === 1
                            ? "subject"
                            : "subjects"}
                        </span>
                        <span>
                          {filteredTeacherTotals.copies.toLocaleString()} copies
                          (
                          <span className="text-[var(--warning-text)]">
                            {filteredTeacherTotals.pending} pending
                          </span>
                          {" / "}
                          <span className="text-[var(--success-text)]">
                            {filteredTeacherTotals.returned} returned
                          </span>
                          )
                        </span>
                      </div>
                    </div>
                  </>
                )}
              </>
            )}
          </section>
        </>
      )}

      {/* Assign / Edit Recheck Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-lg p-5 sm:p-6">
          <DialogHeader>
            <DialogTitle className="text-[17px] font-semibold">
              {editingDistId
                ? "Edit recheck paper record"
                : "Assign paper for recheck"}
            </DialogTitle>
            <DialogDescription className="sr-only">
              Assign a teacher and dates for exam paper rechecking.
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-4 py-1 sm:py-2">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1.5 min-w-0">
                <Label htmlFor="recheck-class" className="font-semibold">
                  Class *
                </Label>
                <Select
                  name="recheck_class_id"
                  value={form.class_id}
                  onValueChange={(v) => handleFormFieldChange("class_id", v)}
                  disabled={lockClassSubject}
                >
                  <SelectTrigger
                    id="recheck-class"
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
                <Label htmlFor="recheck-section" className="font-semibold">
                  Section {formSections.length > 0 && "*"}
                </Label>
                <Select
                  name="recheck_section_id"
                  value={form.section_id}
                  onValueChange={(v) => handleFormFieldChange("section_id", v)}
                  disabled={
                    lockClassSubject ||
                    !form.class_id ||
                    formSections.length === 0
                  }
                >
                  <SelectTrigger
                    id="recheck-section"
                    className="h-11 rounded-lg border-border-strong bg-card"
                  >
                    <SelectValue
                      placeholder={
                        formSections.length === 0
                          ? "No sections"
                          : "Select section"
                      }
                    />
                  </SelectTrigger>
                  <SelectContent>
                    {formSections.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="recheck-subject" className="font-semibold">
                  Subject *
                </Label>
                <Select
                  name="recheck_subject_id"
                  value={form.subject_id}
                  onValueChange={(v) => handleFormFieldChange("subject_id", v)}
                  disabled={lockClassSubject || !form.class_id}
                >
                  <SelectTrigger
                    id="recheck-subject"
                    className="h-11 rounded-lg border-border-strong bg-card"
                  >
                    <SelectValue placeholder="Select subject" />
                  </SelectTrigger>
                  <SelectContent>
                    {formSubjects.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {matchedExistingDist && (
              <div className="rounded-xl border border-[var(--info-border)] bg-[var(--info-bg)] px-3.5 py-2.5 text-[13px] text-[var(--info-text)] flex flex-wrap items-center justify-between gap-2">
                <span>
                  Main examiner:{" "}
                  <strong>
                    {getTeacherName(matchedExistingDist.teacher_id)}
                  </strong>
                </span>
                <span>
                  Main status:{" "}
                  <strong>
                    {matchedExistingDist.status === "returned"
                      ? "Returned"
                      : "Pending"}
                  </strong>
                </span>
              </div>
            )}

            {!matchedExistingDist && form.class_id && form.subject_id && (
              <div className="space-y-1.5">
                <Label
                  htmlFor="recheck-main-examiner"
                  className="font-semibold"
                >
                  Main examiner *
                </Label>
                <Select
                  name="recheck_main_teacher_id"
                  value={form.teacher_id}
                  onValueChange={(v) => handleFormFieldChange("teacher_id", v)}
                >
                  <SelectTrigger
                    id="recheck-main-examiner"
                    className="h-11 rounded-lg border-border-strong bg-card"
                  >
                    <SelectValue placeholder="Select main examiner" />
                  </SelectTrigger>
                  <SelectContent>
                    {sortedTeachers.map((t) => (
                      <SelectItem key={t.id} value={t.id}>
                        {t.name} â€” {t.designation}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-[12.5px] text-text-muted">
                  This subject has no distribution record yet; saving will also
                  register its main examiner.
                </p>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2 space-y-1.5">
                <Label htmlFor="recheck-teacher" className="font-semibold">
                  Recheck teacher *
                </Label>
                <Select
                  name="recheck_teacher_id"
                  value={form.recheck_teacher_id}
                  onValueChange={(v) =>
                    handleFormFieldChange("recheck_teacher_id", v)
                  }
                >
                  <SelectTrigger
                    id="recheck-teacher"
                    className="h-11 rounded-lg border-border-strong bg-card"
                  >
                    <SelectValue placeholder="Select recheck teacher" />
                  </SelectTrigger>
                  <SelectContent>
                    {sortedTeachers.map((t) => {
                      const isMain = effectiveMainTeacherId === t.id;
                      return (
                        <SelectItem key={t.id} value={t.id}>
                          {t.name} â€” {t.designation}
                          {isMain ? " (Main examiner)" : ""}
                        </SelectItem>
                      );
                    })}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="recheck-copies" className="font-semibold">
                  Copies *
                </Label>
                <Input
                  id="recheck-copies"
                  name="recheck_total_copies"
                  type="number"
                  min="1"
                  value={form.total_copies}
                  onChange={(e) =>
                    handleFormFieldChange("total_copies", e.target.value)
                  }
                  className="h-11 rounded-lg border-border-strong bg-background tabular-nums text-base md:text-sm"
                  placeholder="e.g. 40"
                />
              </div>
            </div>

            {isSameAsMainExaminer && (
              <div className="rounded-xl border border-[var(--warning-border)] bg-[var(--warning-bg)] px-3.5 py-2.5 text-[13px] text-[var(--warning-text)] flex items-center gap-2">
                <AlertTriangle className="size-4 shrink-0" />
                <span>
                  The selected recheck teacher is the same as the main examiner
                  for this subject.
                </span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="recheck-date-given" className="font-semibold">
                  Date given for recheck *
                </Label>
                <DatePicker
                  id="recheck-date-given"
                  name="date_recheck_given"
                  value={form.date_recheck_given}
                  onChange={(val) =>
                    handleFormFieldChange("date_recheck_given", val)
                  }
                  required
                  className="h-11 border-border-strong bg-background"
                />
              </div>

              <div className="space-y-1.5">
                <Label
                  htmlFor="recheck-date-returned"
                  className="font-semibold"
                >
                  Date returned from recheck
                </Label>
                <DatePicker
                  id="recheck-date-returned"
                  name="date_recheck_returned"
                  value={form.date_recheck_returned}
                  onChange={(val) =>
                    handleFormFieldChange("date_recheck_returned", val)
                  }
                  min={form.date_recheck_given || undefined}
                  placeholder="Leave empty while pending"
                  className="h-11 border-border-strong bg-background"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="recheck-remarks" className="font-semibold">
                Remarks
              </Label>
              <Input
                id="recheck-remarks"
                name="recheck_notes"
                value={form.notes}
                onChange={(e) => handleFormFieldChange("notes", e.target.value)}
                placeholder="Any notes about this recheck..."
                className="h-11 rounded-lg border-border-strong bg-background text-base md:text-sm"
              />
            </div>
          </div>

          <DialogFooter className="gap-2 pt-2">
            <DialogClose asChild>
              <Button
                type="button"
                variant="outline"
                className="w-full sm:w-auto border-border-strong"
              >
                Cancel
              </Button>
            </DialogClose>
            <Button
              type="button"
              onClick={() => void handleSaveRecheck()}
              disabled={saving}
              className="w-full sm:w-auto"
            >
              {saving
                ? "Saving..."
                : editingDistId
                  ? "Update recheck"
                  : "Save recheck"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Remove Recheck Confirmation Dialog */}
      <Dialog
        open={Boolean(removeTarget)}
        onOpenChange={(open) => {
          if (!open) setRemoveTarget(null);
        }}
      >
        <DialogContent className="sm:max-w-[420px] p-6 border-border">
          <DialogHeader>
            <DialogTitle className="text-[17px] font-semibold text-foreground">
              Remove recheck assignment
            </DialogTitle>
            <DialogDescription className="sr-only">
              Confirm removal of the assigned recheck teacher and dates.
            </DialogDescription>
          </DialogHeader>
          <div className="py-3">
            <p className="text-[14px] text-text-muted leading-relaxed">
              {removeTarget
                ? `Unassign ${getTeacherName(
                    removeTarget.recheck_teacher_id
                  )} and clear recheck dates for ${getClassSectionLabel(
                    removeTarget.class_id,
                    removeTarget.section_id
                  )} â€” ${getSubjectName(
                    removeTarget.subject_id
                  )}? The main paper distribution record will remain intact.`
                : ""}
            </p>
          </div>
          <DialogFooter className="pt-2 gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setRemoveTarget(null)}
              className="w-full sm:w-auto px-4 border-border-strong"
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => void handleConfirmRemoveRecheck()}
              disabled={saving}
              className="w-full sm:w-auto px-4"
            >
              {saving ? "Removing..." : "Remove recheck"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
