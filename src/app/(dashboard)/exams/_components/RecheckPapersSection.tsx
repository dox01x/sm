"use client";

import React, { useState, useMemo, useCallback } from "react";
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
  Filter,
  AlertTriangle,
  List,
  BookOpen,
} from "lucide-react";
import { useDebounce } from "@/lib/hooks/use-debounce";
import { getDhakaDateString, formatDhakaDate } from "@/lib/date-utils";
import { printHtml } from "@/lib/print-utils";
import {
  renderCompactHeader,
  renderDocTitle,
  renderDocFooter,
  renderSignatureBlocks,
  wrapInPrintHtml,
} from "@/lib/print-document-builder";
import { escapeHtml } from "@/lib/utils";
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
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
  onSelectExam: (examId: string) => void;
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
  const [statusFilter, setStatusFilter] = useState<RecheckStatusFilter>("assigned");
  const [selectedClassFilter, setSelectedClassFilter] = useState<string>("all");
  const [selectedTeacherFilter, setSelectedTeacherFilter] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const debouncedSearch = useDebounce(searchQuery, 250);

  // Dialog & mutation state
  const [saving, setSaving] = useState(false);
  const [updatingRowId, setUpdatingRowId] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingDistId, setEditingDistId] = useState<string | null>(null);
  const [lockClassSubject, setLockClassSubject] = useState(false);
  const [form, setForm] = useState<RecheckFormState>(createEmptyRecheckForm);

  // Remove recheck confirmation
  const [removeTarget, setRemoveTarget] = useState<PaperDistributionRecord | null>(null);

  // Fast lookup maps
  const classMap = useMemo(() => new Map(classes.map((c) => [c.id, c])), [classes]);
  const sectionMap = useMemo(() => new Map(sections.map((s) => [s.id, s])), [sections]);
  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);
  const teacherMap = useMemo(() => new Map(teachers.map((t) => [t.id, t])), [teachers]);

  const getClassName = useCallback(
    (classId: string) => classMap.get(classId)?.name || "—",
    [classMap]
  );

  const getClassSectionLabel = useCallback(
    (classId: string, sectionId: string | null) => {
      const cls = classMap.get(classId)?.name || "—";
      const sec = sectionId ? sectionMap.get(sectionId)?.name || "" : "";
      return sec ? `${cls} - ${sec}` : cls;
    },
    [classMap, sectionMap]
  );

  const getSubjectName = useCallback(
    (subjectId: string) => subjectMap.get(subjectId)?.name || "—",
    [subjectMap]
  );

  const getTeacherName = useCallback(
    (teacherId: string | null | undefined) => {
      if (!teacherId) return "—";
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
    if (!clean) return "—";
    return formatDhakaDate(clean);
  }, []);

  // Only saved distributions (exclude virtual rows)
  const savedDistributions = useMemo(
    () => distributions.filter((d) => d.status !== "pending_distribution"),
    [distributions]
  );

  // Recheck KPI stats across the selected exam
  const stats = useMemo(
    () => computeRecheckStats(savedDistributions),
    [savedDistributions]
  );

  // Teacher-wise summaries across assigned recheck records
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

  // Sort distributions by class numeric_value, then section name, then subject name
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

  // Effective teacher filter automatically guards against stale IDs across exam switches or unassigned view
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
      onSelectExam(examId);
    },
    [onSelectExam]
  );

  // Filtered rows for the Subject Register view
  const filteredRegisterRows = useMemo(() => {
    return sortedDistributions.filter((row) => {
      const state = resolveRecheckState(row);

      if (statusFilter === "assigned" && state === "unassigned") return false;
      if (statusFilter === "pending" && state !== "pending") return false;
      if (statusFilter === "returned" && state !== "returned") return false;
      if (statusFilter === "unassigned" && state !== "unassigned") return false;

      if (selectedClassFilter !== "all" && row.class_id !== selectedClassFilter) {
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
        const clsLabel = getClassSectionLabel(row.class_id, row.section_id).toLowerCase();
        const subName = getSubjectName(row.subject_id).toLowerCase();
        const recheckName = row.recheck_teacher_id
          ? getTeacherName(row.recheck_teacher_id).toLowerCase()
          : "";
        const mainName = row.teacher_id ? getTeacherName(row.teacher_id).toLowerCase() : "";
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

  // Filtered teacher summaries for the Teacher Summary view (recalculates items & totals per filter)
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

  // Form derived options
  const formSections = useMemo(
    () => (form.class_id ? sections.filter((s) => s.class_id === form.class_id) : []),
    [sections, form.class_id]
  );

  const formSubjects = useMemo(
    () => (form.class_id ? subjects.filter((s) => s.class_id === form.class_id) : []),
    [subjects, form.class_id]
  );

  // Detect if the form's (class, section, subject) matches an existing saved distribution
  const matchedExistingDist = useMemo(() => {
    if (editingDistId) {
      return savedDistributions.find((d) => d.id === editingDistId) || null;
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
  }, [editingDistId, savedDistributions, form.class_id, form.section_id, form.subject_id]);

  const effectiveMainTeacherId = matchedExistingDist?.teacher_id || form.teacher_id || "";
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

  // Dialog openers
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
      date_recheck_returned: normalizePaperDate(dist.date_recheck_returned) || "",
      notes: dist.notes || "",
    });
    setDialogOpen(true);
  };

  const handleFormFieldChange = (field: keyof RecheckFormState, value: string) => {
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
          next.total_copies = existing.total_copies ? String(existing.total_copies) : "";
          next.recheck_teacher_id = existing.recheck_teacher_id || "";
          next.date_recheck_given =
            normalizePaperDate(existing.date_recheck_given) || getDhakaDateString();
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

  // Save recheck assignment (updates existing distribution or creates one if absent)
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
      toast.error("Please fill all required fields (Class, Subject, Recheck Teacher, and Date Given).");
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
      toast.error("Return date cannot be earlier than the date given for recheck.");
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
        const { error } = await supabase.from("exam_paper_distributions").insert({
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

  // Inline quick action: Mark Given Today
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

  // Inline quick action: Mark Returned Today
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

  // Remove recheck assignment (preserves main distribution)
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

  // Print: Recheck Register (All / Pending / Returned)
  const handlePrintRegister = (scope: "assigned" | "pending" | "returned") => {
    if (!selectedExam) {
      toast.error("Select an exam first.");
      return;
    }

    const rowsToPrint = sortedDistributions.filter((row) => {
      const state = resolveRecheckState(row);
      if (scope === "assigned") return state !== "unassigned";
      if (scope === "pending") return state === "pending";
      return state === "returned";
    });

    if (rowsToPrint.length === 0) {
      toast.warning("No recheck records match the selected print option.");
      return;
    }

    const examName = exams.find((e) => e.id === selectedExam)?.name || "Examination";
    const docTitle =
      scope === "pending"
        ? "PENDING PAPER RECHECK REGISTER"
        : scope === "returned"
        ? "RETURNED PAPER RECHECK REGISTER"
        : "PAPER RECHECK DISTRIBUTION REGISTER";

    const totalCopies = rowsToPrint.reduce((sum, r) => sum + (Number(r.total_copies) || 0), 0);
    const uniqueTeachers = new Set(
      rowsToPrint.map((r) => r.recheck_teacher_id).filter(Boolean)
    ).size;

    const rowsHtml = rowsToPrint
      .map((row, idx) => {
        const state = resolveRecheckState(row);
        const recheckName = getTeacherName(row.recheck_teacher_id);
        const recheckPhone = row.recheck_teacher_id
          ? teacherMap.get(row.recheck_teacher_id)?.phone || ""
          : "";
        const mainName = getTeacherName(row.teacher_id);

        return `
          <tr>
            <td style="text-align:center;font-variant-numeric:tabular-nums;font-weight:700;">${idx + 1}</td>
            <td style="font-weight:700;color:var(--p-ink);">${escapeHtml(getClassSectionLabel(row.class_id, row.section_id))}</td>
            <td>${escapeHtml(getSubjectName(row.subject_id))}</td>
            <td>
              <div style="font-weight:600;">${escapeHtml(recheckName)}</div>
              ${recheckPhone ? `<div style="font-size:7.5pt;color:var(--p-ink-3);font-variant-numeric:tabular-nums;">${escapeHtml(recheckPhone)}</div>` : ""}
            </td>
            <td style="font-size:8.5pt;color:var(--p-ink-2);">${escapeHtml(mainName)}</td>
            <td style="text-align:center;font-weight:700;font-variant-numeric:tabular-nums;">${row.total_copies}</td>
            <td style="text-align:center;font-size:8.5pt;font-variant-numeric:tabular-nums;">${escapeHtml(formatDateDisplay(row.date_recheck_given))}</td>
            <td style="text-align:center;font-size:8.5pt;font-variant-numeric:tabular-nums;">${escapeHtml(formatDateDisplay(row.date_recheck_returned))}</td>
            <td style="text-align:center;font-size:8.5pt;font-weight:600;">${state === "returned" ? "Returned" : "Pending"}</td>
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
    const footerHtml = renderDocFooter({
      docNo: `RECHECK-${selectedExam.substring(0, 8).toUpperCase()}`,
      timestamp: new Date().toLocaleString(),
      website: schoolInfo?.website || undefined,
    });

    const bodyHtml = `
      ${headerHtml}
      ${titleHtml}
      <div class="pd-meta-row">
        <div><strong>EXAMINATION:</strong> ${escapeHtml(examName)}</div>
        <div><strong>TOTAL SUBJECTS:</strong> ${rowsToPrint.length}</div>
        <div><strong>RECHECK TEACHERS:</strong> ${uniqueTeachers}</div>
        <div><strong>TOTAL COPIES:</strong> ${totalCopies}</div>
      </div>
      <table class="pd-table" style="margin-bottom:16px;width:100%;table-layout:fixed;">
        <thead>
          <tr>
            <th style="width:5%;text-align:center;">Sl.</th>
            <th style="width:14%;">Class &amp; Sec</th>
            <th style="width:15%;">Subject</th>
            <th style="width:18%;">Recheck Teacher</th>
            <th style="width:14%;">Main Examiner</th>
            <th style="width:7%;text-align:center;">Copies</th>
            <th style="width:10%;text-align:center;">Date Given</th>
            <th style="width:10%;text-align:center;">Date Returned</th>
            <th style="width:7%;text-align:center;">Status</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml}
          <tr class="pd-total-row">
            <td colspan="5" style="text-align:right;padding-right:10px;font-weight:700;">TOTAL (${rowsToPrint.length} SUBJECTS)</td>
            <td style="text-align:center;font-weight:700;font-variant-numeric:tabular-nums;">${totalCopies}</td>
            <td colspan="3"></td>
          </tr>
        </tbody>
      </table>
      <div style="margin-top:28px;page-break-inside:avoid;">${sigHtml}</div>
      <div style="margin-top:14px;">${footerHtml}</div>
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

  // Print: Teacher-Wise Recheck Summary Sheet
  const handlePrintTeacherSummary = () => {
    if (!selectedExam) {
      toast.error("Select an exam first.");
      return;
    }
    if (allTeacherSummaries.length === 0) {
      toast.warning("No recheck assignments found to summarize.");
      return;
    }

    const examName = exams.find((e) => e.id === selectedExam)?.name || "Examination";
    const rowsHtml = allTeacherSummaries
      .map((teacher, idx) => {
        const subjectListHtml = teacher.items
          .map(
            (i) =>
              `<div><strong>${escapeHtml(i.classLabel)}</strong>: ${escapeHtml(i.subjectName)} (${i.copies}) — ${i.state === "returned" ? "Returned" : "Pending"}</div>`
          )
          .join("");

        return `
          <tr>
            <td style="text-align:center;font-variant-numeric:tabular-nums;font-weight:700;vertical-align:top;">${idx + 1}</td>
            <td style="vertical-align:top;">
              <div style="font-weight:700;">${escapeHtml(teacher.teacherName)}</div>
              ${teacher.designation ? `<div style="font-size:7.5pt;color:var(--p-ink-3);">${escapeHtml(teacher.designation)}</div>` : ""}
            </td>
            <td style="font-size:8pt;line-height:1.45;">${subjectListHtml}</td>
            <td style="text-align:center;font-weight:700;font-variant-numeric:tabular-nums;vertical-align:top;">${teacher.totalSubjects}</td>
            <td style="text-align:center;font-weight:700;font-variant-numeric:tabular-nums;vertical-align:top;">${teacher.totalCopies}</td>
            <td style="text-align:center;font-variant-numeric:tabular-nums;vertical-align:top;">${teacher.pendingSubjects}</td>
            <td style="text-align:center;font-variant-numeric:tabular-nums;vertical-align:top;">${teacher.returnedSubjects}</td>
            <td style="vertical-align:bottom;border-bottom:0.85pt dashed var(--p-table-border, var(--p-hair));"></td>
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
    const footerHtml = renderDocFooter({
      docNo: `RECHECK-SUM-${selectedExam.substring(0, 8).toUpperCase()}`,
      timestamp: new Date().toLocaleString(),
      website: schoolInfo?.website || undefined,
    });

    const bodyHtml = `
      ${headerHtml}
      ${titleHtml}
      <div class="pd-meta-row">
        <div><strong>EXAMINATION:</strong> ${escapeHtml(examName)}</div>
        <div><strong>RECHECK TEACHERS:</strong> ${allTeacherSummaries.length}</div>
        <div><strong>TOTAL SUBJECTS:</strong> ${stats.totalSubjects}</div>
        <div><strong>TOTAL COPIES:</strong> ${stats.totalCopies}</div>
      </div>
      <table class="pd-table" style="margin-bottom:16px;width:100%;table-layout:fixed;">
        <thead>
          <tr>
            <th style="width:5%;text-align:center;">Sl.</th>
            <th style="width:19%;">Recheck Teacher</th>
            <th style="width:34%;">Assigned Classes &amp; Subjects</th>
            <th style="width:8%;text-align:center;">Subjects</th>
            <th style="width:8%;text-align:center;">Copies</th>
            <th style="width:8%;text-align:center;">Pending</th>
            <th style="width:8%;text-align:center;">Returned</th>
            <th style="width:10%;text-align:center;">Signature</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml}
          <tr class="pd-total-row">
            <td colspan="3" style="text-align:right;padding-right:10px;font-weight:700;">GRAND TOTAL</td>
            <td style="text-align:center;font-weight:700;font-variant-numeric:tabular-nums;">${stats.totalSubjects}</td>
            <td style="text-align:center;font-weight:700;font-variant-numeric:tabular-nums;">${stats.totalCopies}</td>
            <td style="text-align:center;font-weight:700;font-variant-numeric:tabular-nums;">${stats.pendingSubjects}</td>
            <td style="text-align:center;font-weight:700;font-variant-numeric:tabular-nums;">${stats.returnedSubjects}</td>
            <td></td>
          </tr>
        </tbody>
      </table>
      <div style="margin-top:28px;page-break-inside:avoid;">${sigHtml}</div>
      <div style="margin-top:14px;">${footerHtml}</div>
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

  // Print: Individual Teacher Recheck Handover Slip
  const handlePrintTeacherSlip = (teacher: RecheckTeacherSummary) => {
    const examName = exams.find((e) => e.id === selectedExam)?.name || "Examination";

    const rowsHtml = teacher.items
      .map(
        (item, idx) => `
        <tr>
          <td style="text-align:center;font-variant-numeric:tabular-nums;font-weight:700;">${idx + 1}</td>
          <td style="font-weight:600;">${escapeHtml(item.classLabel)}</td>
          <td>${escapeHtml(item.subjectName)}</td>
          <td style="font-size:8.5pt;color:var(--p-ink-2);">${escapeHtml(item.mainTeacherName)}</td>
          <td style="text-align:center;font-weight:700;font-variant-numeric:tabular-nums;">${item.copies}</td>
          <td style="text-align:center;font-size:8.5pt;font-variant-numeric:tabular-nums;">${escapeHtml(formatDateDisplay(item.dateGiven))}</td>
          <td style="text-align:center;font-size:8.5pt;font-variant-numeric:tabular-nums;">${escapeHtml(formatDateDisplay(item.dateReturned))}</td>
          <td style="text-align:center;font-size:8.5pt;font-weight:600;">${item.state === "returned" ? "Returned" : "Pending"}</td>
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
    const safeTeacherCode = teacher.teacherName
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 14) || "TEACHER";
    const footerHtml = renderDocFooter({
      docNo: `RECHECK-SLIP-${safeTeacherCode}`,
      timestamp: new Date().toLocaleString(),
      website: schoolInfo?.website || undefined,
    });

    const bodyHtml = `
      ${headerHtml}
      ${titleHtml}
      <div class="pd-meta-row">
        <div><strong>RECHECK TEACHER:</strong> ${escapeHtml(teacher.teacherName)}</div>
        <div><strong>EXAMINATION:</strong> ${escapeHtml(examName)}</div>
        <div><strong>TOTAL SUBJECTS:</strong> ${teacher.totalSubjects}</div>
        <div><strong>TOTAL COPIES:</strong> ${teacher.totalCopies}</div>
      </div>
      <table class="pd-table" style="margin-bottom:16px;width:100%;table-layout:fixed;">
        <thead>
          <tr>
            <th style="width:6%;text-align:center;">Sl.</th>
            <th style="width:16%;">Class &amp; Sec</th>
            <th style="width:18%;">Subject</th>
            <th style="width:17%;">Main Examiner</th>
            <th style="width:9%;text-align:center;">Copies</th>
            <th style="width:12%;text-align:center;">Date Given</th>
            <th style="width:12%;text-align:center;">Date Returned</th>
            <th style="width:10%;text-align:center;">Status</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml}
          <tr class="pd-total-row">
            <td colspan="4" style="text-align:right;padding-right:10px;font-weight:700;">TOTAL (${teacher.totalSubjects} SUBJECTS)</td>
            <td style="text-align:center;font-weight:700;font-variant-numeric:tabular-nums;">${teacher.totalCopies}</td>
            <td colspan="3" style="text-align:center;font-size:8.5pt;">Pending: ${teacher.pendingSubjects} • Returned: ${teacher.returnedSubjects}</td>
          </tr>
        </tbody>
      </table>
      <div style="margin-top:28px;page-break-inside:avoid;">${sigHtml}</div>
      <div style="margin-top:14px;">${footerHtml}</div>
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
      <div className="flex flex-col gap-3 bg-card p-3 sm:p-4 rounded-lg border border-border">
        <div className="flex flex-col lg:flex-row lg:items-center gap-2.5">
          {/* Exam Selector */}
          <Select value={selectedExam} onValueChange={handleExamChange}>
            <SelectTrigger
              aria-label="Select examination for recheck papers"
              className="w-full lg:w-[210px] h-10 sm:h-9 text-xs"
            >
              <SelectValue placeholder="Select Exam" />
            </SelectTrigger>
            <SelectContent>
              {exams.map((e) => (
                <SelectItem key={e.id} value={e.id} className="text-xs">
                  {e.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {selectedExam && (
            <>
              {/* Class & Recheck Teacher Filters — 2-column grid on mobile to halve toolbar height */}
              <div className="grid grid-cols-2 gap-2 lg:contents">
                <Select
                  value={selectedClassFilter}
                  onValueChange={setSelectedClassFilter}
                >
                  <SelectTrigger
                    aria-label="Filter rechecks by class"
                    className="w-full min-w-0 lg:w-[155px] h-10 sm:h-9 text-xs"
                  >
                    <SelectValue placeholder="All Classes" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all" className="text-xs">
                      All Classes
                    </SelectItem>
                    {classes.map((c) => (
                      <SelectItem key={c.id} value={c.id} className="text-xs">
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
                    className="w-full min-w-0 lg:w-[195px] h-10 sm:h-9 text-xs"
                  >
                    <SelectValue placeholder="All Teachers" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all" className="text-xs">
                      All Recheck Teachers
                    </SelectItem>
                    {allTeacherSummaries.map((t) => (
                      <SelectItem key={t.teacherId} value={t.teacherId} className="text-xs">
                        {t.teacherName} ({t.totalSubjects})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Search Input */}
              <div className="relative w-full lg:w-[210px]">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
                <Input
                  id="recheck-papers-search"
                  name="recheck_search"
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  aria-label="Search recheck papers by teacher, class, or subject"
                  placeholder="Search teacher, class, subject..."
                  className="w-full h-10 sm:h-9 pl-8 pr-8 border border-input bg-card hover:bg-accent/40 transition-colors text-xs"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-destructive transition-colors cursor-pointer"
                    aria-label="Clear search"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              {/* Right-aligned primary actions — side-by-side on mobile */}
              <div
                className={`${
                  stats.totalSubjects > 0 ? "grid grid-cols-2" : "flex"
                } sm:flex sm:flex-row items-center gap-2 lg:ml-auto`}
              >
                {stats.totalSubjects > 0 && (
                  <DropdownMenu
                    align="right"
                    className="w-full sm:w-auto"
                    triggerClassName="w-full sm:w-auto justify-center h-10 sm:h-9 px-3 text-xs border-border shadow-none"
                    options={[
                      {
                        label: "Print All Recheck Papers",
                        onClick: () => handlePrintRegister("assigned"),
                        Icon: <FileCheck2 className="h-4 w-4 text-primary" />,
                      },
                      {
                        label: "Print Pending Rechecks",
                        onClick: () => handlePrintRegister("pending"),
                        Icon: <Clock className="h-4 w-4 text-[var(--warning)]" />,
                      },
                      {
                        label: "Print Returned Rechecks",
                        onClick: () => handlePrintRegister("returned"),
                        Icon: <CheckCircle2 className="h-4 w-4 text-[var(--success)]" />,
                      },
                      {
                        label: "Print Teacher-Wise Summary",
                        onClick: handlePrintTeacherSummary,
                        Icon: <Users className="h-4 w-4 text-primary" />,
                      },
                    ]}
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <Printer className="h-3.5 w-3.5 shrink-0" />
                      <span>Print</span>
                    </span>
                  </DropdownMenu>
                )}

                <Button
                  type="button"
                  onClick={handleOpenAssignNew}
                  className="w-full sm:w-auto h-10 sm:h-9 px-3.5 text-xs bg-primary text-primary-foreground hover:bg-primary/90 shadow-none gap-1.5"
                >
                  <Plus className="h-4 w-4 shrink-0" />
                  Assign Recheck
                </Button>
              </div>
            </>
          )}
        </div>

        {/* Quick Status Filter Bar — single swipeable row on mobile */}
        {selectedExam && (
          <div className="flex items-center gap-1.5 pt-2.5 border-t border-border/50 overflow-x-auto pb-1 -mx-1 px-1 sm:mx-0 sm:px-0 sm:pb-0 sm:flex-wrap sm:overflow-visible thin-scrollbar">
            <span className="hidden sm:inline-flex text-[11px] font-semibold text-muted-foreground uppercase tracking-wider mr-1 items-center gap-1 shrink-0">
              <Filter className="h-3 w-3" /> Status:
            </span>
            <Button
              type="button"
              variant={statusFilter === "assigned" ? "default" : "ghost"}
              size="sm"
              onClick={() => setStatusFilter("assigned")}
              className={`h-9 sm:h-8 shrink-0 whitespace-nowrap rounded-lg text-xs px-3 tabular-nums ${
                statusFilter === "assigned"
                  ? "shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              All Rechecks ({stats.totalSubjects})
            </Button>
            <Button
              type="button"
              variant={statusFilter === "pending" ? "outline" : "ghost"}
              size="sm"
              onClick={() => setStatusFilter("pending")}
              className={`h-9 sm:h-8 shrink-0 whitespace-nowrap rounded-lg text-xs px-3 gap-1.5 tabular-nums ${
                statusFilter === "pending"
                  ? "bg-[var(--warning-bg)] text-[var(--warning-text)] border-[var(--warning-border)] hover:bg-[var(--warning-bg)]/80 font-semibold"
                  : "text-[var(--warning-text)] hover:bg-[var(--warning-bg)]"
              }`}
            >
              <Clock className="h-3 w-3 shrink-0" />
              Pending ({stats.pendingSubjects})
            </Button>
            <Button
              type="button"
              variant={statusFilter === "returned" ? "outline" : "ghost"}
              size="sm"
              onClick={() => setStatusFilter("returned")}
              className={`h-9 sm:h-8 shrink-0 whitespace-nowrap rounded-lg text-xs px-3 gap-1.5 tabular-nums ${
                statusFilter === "returned"
                  ? "bg-[var(--success-bg)] text-[var(--success-text)] border-[var(--success-border)] hover:bg-[var(--success-bg)]/80 font-semibold"
                  : "text-[var(--success-text)] hover:bg-[var(--success-bg)]"
              }`}
            >
              <CheckCircle2 className="h-3 w-3 shrink-0" />
              Returned ({stats.returnedSubjects})
            </Button>
            {viewMode === "register" && (
              <Button
                type="button"
                variant={statusFilter === "unassigned" ? "default" : "ghost"}
                size="sm"
                onClick={() => {
                  setSelectedTeacherFilter("all");
                  setStatusFilter("unassigned");
                }}
                className={`h-9 sm:h-8 shrink-0 whitespace-nowrap rounded-lg text-xs px-3 gap-1.5 tabular-nums ${
                  statusFilter === "unassigned"
                    ? "bg-foreground text-background hover:bg-foreground/90"
                    : "text-muted-foreground hover:bg-muted"
                }`}
              >
                Unassigned ({stats.unassignedCount})
              </Button>
            )}
          </div>
        )}
      </div>

      {/* Empty State: No Exam Selected */}
      {!selectedExam ? (
        <div className="flex flex-col items-center justify-center py-16 text-center rounded-lg border border-dashed border-border-strong bg-card">
          <FileCheck2 className="h-11 w-11 text-text-muted mb-3" />
          <p className="text-sm font-medium text-foreground">
            Select an exam to manage recheck paper records
          </p>
          <p className="text-xs text-muted-foreground mt-1 max-w-md">
            Track which teacher received each class and subject for rechecking, handover and return dates, and total subjects assigned.
          </p>
        </div>
      ) : loading ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <Skeleton className="h-24 rounded-lg" />
            <Skeleton className="h-24 rounded-lg" />
            <Skeleton className="h-24 rounded-lg" />
            <Skeleton className="h-24 rounded-lg" />
          </div>
          <Skeleton className="h-72 rounded-lg" />
        </div>
      ) : (
        <>
          {/* Summary KPI Strip */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 sm:gap-3">
            <Card className="shadow-none border-border rounded-lg bg-card">
              <CardContent className="p-3 sm:p-4 text-center">
                <p className="text-[10.5px] sm:text-[11px] uppercase tracking-wide sm:tracking-wider leading-tight text-muted-foreground font-semibold mb-1 inline-flex items-center justify-center gap-1">
                  <BookOpen className="h-3 w-3 shrink-0" /> Recheck Subjects
                </p>
                <p className="kpi-value text-xl sm:text-2xl font-sans text-foreground tabular-nums">
                  {stats.totalSubjects}
                </p>
                <p className="text-[11px] sm:text-xs text-muted-foreground mt-0.5 tabular-nums">
                  {stats.totalCopies.toLocaleString()} total copies
                </p>
              </CardContent>
            </Card>

            <Card className="shadow-none border-border rounded-lg bg-card">
              <CardContent className="p-3 sm:p-4 text-center">
                <p className="text-[10.5px] sm:text-[11px] uppercase tracking-wide sm:tracking-wider leading-tight text-muted-foreground font-semibold mb-1 inline-flex items-center justify-center gap-1">
                  <Users className="h-3 w-3 shrink-0" /> Recheck Teachers
                </p>
                <p className="kpi-value text-xl sm:text-2xl font-sans text-foreground tabular-nums">
                  {stats.teacherCount}
                </p>
                <p className="text-[11px] sm:text-xs text-muted-foreground mt-0.5 tabular-nums">
                  {stats.classesCovered} {stats.classesCovered === 1 ? "class" : "classes"} covered
                </p>
              </CardContent>
            </Card>

            <Card className="shadow-none rounded-lg bg-[var(--warning-bg)] border-[var(--warning-border)]">
              <CardContent className="p-3 sm:p-4 text-center">
                <p className="text-[10.5px] sm:text-[11px] uppercase tracking-wide sm:tracking-wider leading-tight text-[var(--warning-text)] font-semibold mb-1 inline-flex items-center justify-center gap-1">
                  <Clock className="h-3 w-3 shrink-0" /> Pending Return
                </p>
                <p className="kpi-value text-xl sm:text-2xl font-sans text-[var(--warning-text)] tabular-nums">
                  {stats.pendingSubjects}
                </p>
                <p className="text-[11px] sm:text-xs text-[var(--warning-text)] opacity-85 font-medium mt-0.5 tabular-nums">
                  {stats.pendingCopies.toLocaleString()} unreturned copies
                </p>
              </CardContent>
            </Card>

            <Card className="shadow-none rounded-lg bg-[var(--success-bg)] border-[var(--success-border)]">
              <CardContent className="p-3 sm:p-4 text-center">
                <p className="text-[10.5px] sm:text-[11px] uppercase tracking-wide sm:tracking-wider leading-tight text-[var(--success-text)] font-semibold mb-1 inline-flex items-center justify-center gap-1">
                  <CheckCircle2 className="h-3 w-3 shrink-0" /> Returned Papers
                </p>
                <p className="kpi-value text-xl sm:text-2xl font-sans text-[var(--success-text)] tabular-nums">
                  {stats.returnedSubjects}
                </p>
                <p className="text-[11px] sm:text-xs text-[var(--success-text)] opacity-85 font-medium mt-0.5 tabular-nums">
                  {stats.returnedCopies.toLocaleString()} rechecked copies
                </p>
              </CardContent>
            </Card>
          </div>

          {/* Main Ledger / Teacher Summary Card */}
          <Card className="shadow-none border border-border rounded-lg overflow-hidden bg-card">
            <CardHeader className="py-3 px-3.5 sm:px-4 bg-muted/30 border-b border-border flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3 rounded-none">
              <div className="flex items-center gap-2 flex-wrap">
                <CardTitle className="text-sm flex items-center gap-2">
                  <FileCheck2 className="h-4 w-4 text-primary shrink-0" />
                  {viewMode === "register"
                    ? "Recheck Paper Register"
                    : "Teacher-Wise Recheck Summary"}
                </CardTitle>

                {selectedClassFilter !== "all" && (
                  <Badge variant="outline" className="text-xs">
                    Class: {getClassName(selectedClassFilter)}
                  </Badge>
                )}

                {effectiveTeacherFilter !== "all" && (
                  <Badge variant="default" className="text-xs">
                    Teacher: {getTeacherName(effectiveTeacherFilter)}
                  </Badge>
                )}

                {hasActiveFilters && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={handleClearFilters}
                    className="h-8 sm:h-7 text-xs text-muted-foreground hover:text-foreground px-2"
                  >
                    Clear Filters
                  </Button>
                )}
              </div>

              {/* View Mode Switcher — full-width 2-col segmented control on mobile */}
              <div
                role="tablist"
                aria-label="Recheck ledger view"
                className="grid grid-cols-2 w-full sm:w-auto sm:inline-flex items-center gap-1 bg-muted p-1 rounded-lg"
              >
                <Button
                  type="button"
                  role="tab"
                  aria-selected={viewMode === "register"}
                  variant={viewMode === "register" ? "default" : "ghost"}
                  size="sm"
                  onClick={() => setViewMode("register")}
                  className="h-9 sm:h-7 text-xs rounded-md px-2.5 gap-1.5 justify-center"
                >
                  <List className="h-3.5 w-3.5 shrink-0" />
                  Subject Register
                </Button>
                <Button
                  type="button"
                  role="tab"
                  aria-selected={viewMode === "teachers"}
                  variant={viewMode === "teachers" ? "default" : "ghost"}
                  size="sm"
                  onClick={() => {
                    if (statusFilter === "unassigned") setStatusFilter("assigned");
                    setViewMode("teachers");
                  }}
                  className="h-9 sm:h-7 text-xs rounded-md px-2.5 gap-1.5 justify-center tabular-nums"
                >
                  <Users className="h-3.5 w-3.5 shrink-0" />
                  By Teacher ({allTeacherSummaries.length})
                </Button>
              </div>
            </CardHeader>

            <CardContent className="p-0 sm:p-0">
              {/* VIEW 1: SUBJECT REGISTER */}
              {viewMode === "register" && (
                <>
                  {filteredRegisterRows.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-14 px-4 text-center">
                      <FileCheck2 className="h-9 w-9 text-text-muted mb-3" />
                      {stats.totalSubjects === 0 && !hasActiveFilters ? (
                        <>
                          <p className="text-sm font-medium text-foreground">
                            No papers have been assigned for recheck yet
                          </p>
                          <p className="text-xs text-muted-foreground mt-1 max-w-sm">
                            Assign a recheck teacher to any distributed exam subject or log a new recheck entry directly.
                          </p>
                          <div className="flex flex-wrap items-center justify-center gap-2 mt-4">
                            <Button
                              type="button"
                              size="sm"
                              onClick={handleOpenAssignNew}
                              className="h-9 text-xs gap-1.5"
                            >
                              <Plus className="h-3.5 w-3.5" /> Assign Recheck
                            </Button>
                            {stats.unassignedCount > 0 && (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => setStatusFilter("unassigned")}
                                className="h-9 text-xs"
                              >
                                Browse Unassigned Papers ({stats.unassignedCount})
                              </Button>
                            )}
                          </div>
                        </>
                      ) : (
                        <>
                          <p className="text-sm text-muted-foreground">
                            No recheck records match the selected filters
                          </p>
                          <Button
                            type="button"
                            variant="link"
                            size="sm"
                            onClick={handleClearFilters}
                            className="mt-1 text-xs h-9"
                          >
                            Reset Filters
                          </Button>
                        </>
                      )}
                    </div>
                  ) : (
                    <>
                      {/* Desktop Register Table */}
                      <div className="hidden md:block w-full max-w-full overflow-x-auto">
                        <Table
                          variant="plain"
                          className="w-full"
                          containerClassName="w-full max-w-full overflow-x-auto"
                        >
                          <TableHeader>
                            <TableRow className="hover:bg-transparent">
                              <TableHead className="w-9 text-center px-2">#</TableHead>
                              <TableHead className="px-2.5">Class &amp; Section</TableHead>
                              <TableHead className="px-2.5">Subject</TableHead>
                              <TableHead className="px-2.5">Recheck Teacher</TableHead>
                              <TableHead className="text-center w-16 px-2">Copies</TableHead>
                              <TableHead className="px-2.5">Date Given</TableHead>
                              <TableHead className="px-2.5">Date Returned</TableHead>
                              <TableHead className="text-center px-2.5">Status</TableHead>
                              <TableHead className="px-2.5">Remarks</TableHead>
                              <TableHead className="text-center w-[96px] sticky right-0 bg-muted z-20 border-l border-border">
                                Actions
                              </TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {filteredRegisterRows.map((row, idx) => {
                              const state = resolveRecheckState(row);
                              const isAssigned = state !== "unassigned";
                              const givenDate = normalizePaperDate(row.date_recheck_given);
                              const returnedDate = normalizePaperDate(row.date_recheck_returned);
                              const sameAsMain = Boolean(
                                row.teacher_id &&
                                  row.recheck_teacher_id &&
                                  row.teacher_id === row.recheck_teacher_id
                              );
                              const isBusy = updatingRowId === row.id;

                              return (
                                <TableRow
                                  key={row.id}
                                  className="group/row hover:bg-muted/50 transition-colors"
                                >
                                  <TableCell className="text-xs text-center text-muted-foreground tabular-nums px-2">
                                    {idx + 1}
                                  </TableCell>
                                  <TableCell className="text-xs font-semibold text-foreground px-2.5 whitespace-nowrap">
                                    {getClassSectionLabel(row.class_id, row.section_id)}
                                  </TableCell>
                                  <TableCell className="text-xs text-foreground px-2.5">
                                    {getSubjectName(row.subject_id)}
                                  </TableCell>
                                  <TableCell className="text-xs px-2.5">
                                    {isAssigned ? (
                                      <div className="space-y-0.5">
                                        <div className="flex items-center gap-1.5 flex-wrap">
                                          <span className="font-semibold text-foreground">
                                            {getTeacherName(row.recheck_teacher_id)}
                                          </span>
                                          {sameAsMain && (
                                            <Badge
                                              variant="warning"
                                              className="h-5 px-1.5 text-[10px]"
                                              title="Recheck teacher is the same as the main examiner"
                                            >
                                              Same as Main
                                            </Badge>
                                          )}
                                        </div>
                                        <div className="text-[11px] text-muted-foreground">
                                          {getTeacherDesignation(row.recheck_teacher_id)
                                            ? `${getTeacherDesignation(row.recheck_teacher_id)} • `
                                            : ""}
                                          Main: {getTeacherName(row.teacher_id)}
                                        </div>
                                      </div>
                                    ) : (
                                      <div className="space-y-0.5">
                                        <span className="text-muted-foreground">Not Assigned</span>
                                        <div className="text-[11px] text-muted-foreground">
                                          Main: {getTeacherName(row.teacher_id)}
                                        </div>
                                      </div>
                                    )}
                                  </TableCell>
                                  <TableCell className="text-xs text-center tabular-nums font-semibold px-2">
                                    {row.total_copies}
                                  </TableCell>
                                  <TableCell className="text-xs px-2.5 whitespace-nowrap tabular-nums">
                                    {!isAssigned ? (
                                      <span className="text-text-muted">—</span>
                                    ) : givenDate ? (
                                      <span>{formatDateDisplay(givenDate)}</span>
                                    ) : (
                                      <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        disabled={isBusy}
                                        onClick={() => handleMarkRecheckGiven(row)}
                                        className="h-7 rounded-md text-[11px] px-2 border-dashed border-[var(--info-border)] text-[var(--info-text)] hover:bg-[var(--info-bg)] gap-1"
                                        title="Mark recheck papers as given today"
                                      >
                                        <Send className="h-3 w-3" /> Mark Given
                                      </Button>
                                    )}
                                  </TableCell>
                                  <TableCell className="text-xs px-2.5 whitespace-nowrap tabular-nums">
                                    {!isAssigned ? (
                                      <span className="text-text-muted">—</span>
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
                                        onClick={() => handleMarkRecheckReturned(row)}
                                        className="h-7 rounded-md text-[11px] px-2 text-[var(--warning-text)] hover:bg-[var(--warning-bg)] font-medium"
                                      >
                                        Mark Returned
                                      </Button>
                                    )}
                                  </TableCell>
                                  <TableCell className="text-xs text-center px-2.5 whitespace-nowrap">
                                    {state === "returned" ? (
                                      <Badge variant="success" dot className="text-[11px]">
                                        Returned
                                      </Badge>
                                    ) : state === "pending" ? (
                                      <Badge variant="warning" dot className="text-[11px]">
                                        Pending Return
                                      </Badge>
                                    ) : (
                                      <Badge variant="neutral" className="text-[11px]">
                                        Unassigned
                                      </Badge>
                                    )}
                                  </TableCell>
                                  <TableCell
                                    className="text-xs text-muted-foreground max-w-[140px] truncate px-2.5"
                                    title={row.notes || undefined}
                                  >
                                    {row.notes || "—"}
                                  </TableCell>
                                  <TableCell className="text-xs text-center px-1.5 sticky right-0 bg-card group-hover/row:bg-muted/50 transition-colors z-10 border-l border-border/60">
                                    {isAssigned ? (
                                      <div className="flex items-center justify-center gap-1">
                                        <Button
                                          type="button"
                                          variant="ghost"
                                          size="icon"
                                          className="h-8 w-8 text-muted-foreground hover:text-foreground"
                                          onClick={() => handleOpenAssignForRow(row)}
                                          aria-label={`Edit recheck details for ${getClassSectionLabel(row.class_id, row.section_id)} ${getSubjectName(row.subject_id)}`}
                                          title="Edit Recheck"
                                        >
                                          <Pencil className="h-3.5 w-3.5" />
                                        </Button>
                                        <Button
                                          type="button"
                                          variant="ghost"
                                          size="icon"
                                          className="h-8 w-8 text-destructive hover:text-destructive hover:bg-destructive/10"
                                          onClick={() => setRemoveTarget(row)}
                                          aria-label={`Remove recheck assignment for ${getClassSectionLabel(row.class_id, row.section_id)} ${getSubjectName(row.subject_id)}`}
                                          title="Remove Recheck"
                                        >
                                          <Trash2 className="h-3.5 w-3.5" />
                                        </Button>
                                      </div>
                                    ) : (
                                      <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        onClick={() => handleOpenAssignForRow(row)}
                                        className="h-8 text-[11px] px-2.5 hover:bg-primary hover:text-primary-foreground transition-colors"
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
                            <TableRow className="bg-muted/60 font-semibold border-t border-border text-foreground">
                              <TableCell colSpan={4} className="text-xs text-right px-2.5 py-2.5">
                                Showing {filteredRegisterTotals.count}{" "}
                                {filteredRegisterTotals.count === 1 ? "Subject" : "Subjects"}
                              </TableCell>
                              <TableCell className="text-xs text-center tabular-nums px-2 py-2.5">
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
                          const givenDate = normalizePaperDate(row.date_recheck_given);
                          const returnedDate = normalizePaperDate(row.date_recheck_returned);
                          const sameAsMain = Boolean(
                            row.teacher_id &&
                              row.recheck_teacher_id &&
                              row.teacher_id === row.recheck_teacher_id
                          );
                          const recheckDesig = getTeacherDesignation(row.recheck_teacher_id);
                          const isBusy = updatingRowId === row.id;

                          return (
                            <div key={row.id} className="p-3.5 space-y-3">
                              <div className="flex items-start justify-between gap-2">
                                <div className="space-y-0.5 min-w-0">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="text-xs text-muted-foreground tabular-nums">
                                      #{idx + 1}
                                    </span>
                                    <span className="font-semibold text-sm text-foreground">
                                      {getClassSectionLabel(row.class_id, row.section_id)}
                                    </span>
                                  </div>
                                  <div className="text-sm font-semibold text-primary break-words">
                                    {getSubjectName(row.subject_id)}
                                  </div>
                                </div>
                                {state === "returned" ? (
                                  <Badge variant="success" dot className="text-[11px] shrink-0">
                                    Returned
                                  </Badge>
                                ) : state === "pending" ? (
                                  <Badge variant="warning" dot className="text-[11px] shrink-0">
                                    Pending
                                  </Badge>
                                ) : (
                                  <Badge variant="neutral" className="text-[11px] shrink-0">
                                    Unassigned
                                  </Badge>
                                )}
                              </div>

                              <div className="grid grid-cols-2 gap-2.5 text-xs bg-muted/40 p-3 rounded-lg border border-border/50">
                                <div className="min-w-0">
                                  <span className="text-muted-foreground block text-[10px] uppercase tracking-wider font-semibold">
                                    Recheck Teacher
                                  </span>
                                  <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
                                    <span className="font-semibold text-foreground break-words">
                                      {isAssigned ? getTeacherName(row.recheck_teacher_id) : "Not Assigned"}
                                    </span>
                                    {sameAsMain && (
                                      <Badge variant="warning" className="h-5 px-1.5 text-[10px]">
                                        Same as Main
                                      </Badge>
                                    )}
                                  </div>
                                  {isAssigned && recheckDesig && (
                                    <span className="text-[11px] text-muted-foreground block mt-0.5">
                                      {recheckDesig}
                                    </span>
                                  )}
                                </div>
                                <div className="min-w-0">
                                  <span className="text-muted-foreground block text-[10px] uppercase tracking-wider font-semibold">
                                    Copies
                                  </span>
                                  <span className="font-semibold tabular-nums text-foreground block mt-0.5">
                                    {row.total_copies}
                                  </span>
                                </div>
                                <div className="min-w-0">
                                  <span className="text-muted-foreground block text-[10px] uppercase tracking-wider font-semibold">
                                    Date Given
                                  </span>
                                  <span className="tabular-nums text-foreground block mt-0.5">
                                    {formatDateDisplay(givenDate)}
                                  </span>
                                </div>
                                <div className="min-w-0">
                                  <span className="text-muted-foreground block text-[10px] uppercase tracking-wider font-semibold">
                                    Date Returned
                                  </span>
                                  <span
                                    className={`tabular-nums block mt-0.5 ${
                                      returnedDate
                                        ? "text-[var(--success-text)] font-medium"
                                        : "text-foreground"
                                    }`}
                                  >
                                    {formatDateDisplay(returnedDate)}
                                  </span>
                                </div>
                                <div className="col-span-2 pt-1.5 border-t border-border/40 text-[11px] text-muted-foreground">
                                  Main Examiner:{" "}
                                  <span className="text-foreground font-medium">
                                    {getTeacherName(row.teacher_id)}
                                  </span>
                                </div>
                              </div>

                              {row.notes && (
                                <p className="text-xs text-muted-foreground bg-muted/20 px-2.5 py-2 rounded-md break-words">
                                  {row.notes}
                                </p>
                              )}

                              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border/40">
                                {isAssigned ? (
                                  <>
                                    <div className="flex flex-wrap items-center gap-2">
                                      {!givenDate && (
                                        <Button
                                          type="button"
                                          variant="outline"
                                          size="sm"
                                          disabled={isBusy}
                                          onClick={() => handleMarkRecheckGiven(row)}
                                          className="h-10 px-3 text-xs text-[var(--info-text)] border-[var(--info-border)] gap-1.5"
                                        >
                                          <Send className="h-3.5 w-3.5" /> Mark Given
                                        </Button>
                                      )}
                                      {state === "pending" && (
                                        <Button
                                          type="button"
                                          variant="outline"
                                          size="sm"
                                          disabled={isBusy}
                                          onClick={() => handleMarkRecheckReturned(row)}
                                          className="h-10 px-3 text-xs text-[var(--success-text)] border-[var(--success-border)] gap-1.5"
                                        >
                                          <CheckCircle2 className="h-3.5 w-3.5" /> Mark Returned
                                        </Button>
                                      )}
                                    </div>
                                    <div className="flex items-center gap-1 ml-auto">
                                      <Button
                                        type="button"
                                        variant="ghost"
                                        size="sm"
                                        onClick={() => handleOpenAssignForRow(row)}
                                        className="h-10 px-2.5 text-xs gap-1"
                                      >
                                        <Pencil className="h-3.5 w-3.5" /> Edit
                                      </Button>
                                      <Button
                                        type="button"
                                        variant="ghost"
                                        size="sm"
                                        onClick={() => setRemoveTarget(row)}
                                        className="h-10 px-2.5 text-xs text-destructive hover:text-destructive hover:bg-destructive/10 gap-1"
                                      >
                                        <Trash2 className="h-3.5 w-3.5" /> Remove
                                      </Button>
                                    </div>
                                  </>
                                ) : (
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={() => handleOpenAssignForRow(row)}
                                    className="h-10 w-full text-xs hover:bg-primary hover:text-primary-foreground"
                                  >
                                    Assign Recheck Teacher
                                  </Button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                        <div className="p-3.5 bg-muted/60 flex items-center justify-between text-xs font-semibold tabular-nums">
                          <span>
                            Total ({filteredRegisterTotals.count}{" "}
                            {filteredRegisterTotals.count === 1 ? "subject" : "subjects"})
                          </span>
                          <span>{filteredRegisterTotals.totalCopies.toLocaleString()} copies</span>
                        </div>
                      </div>
                    </>
                  )}
                </>
              )}

              {/* VIEW 2: TEACHER-WISE SUMMARY */}
              {viewMode === "teachers" && (
                <>
                  {filteredTeacherSummaries.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-14 px-4 text-center">
                      <Users className="h-9 w-9 text-text-muted mb-3" />
                      <p className="text-sm text-muted-foreground">
                        {allTeacherSummaries.length === 0
                          ? "No recheck teachers assigned for this exam yet"
                          : "No teachers match the selected filters"}
                      </p>
                      {allTeacherSummaries.length === 0 ? (
                        <Button
                          type="button"
                          size="sm"
                          onClick={handleOpenAssignNew}
                          className="mt-3 h-9 text-xs gap-1.5"
                        >
                          <Plus className="h-3.5 w-3.5" /> Assign Recheck
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          variant="link"
                          size="sm"
                          onClick={handleClearFilters}
                          className="mt-1 text-xs h-9"
                        >
                          Reset Filters
                        </Button>
                      )}
                    </div>
                  ) : (
                    <>
                      {/* Desktop Teacher Summary Table */}
                      <div className="hidden md:block w-full max-w-full overflow-x-auto">
                        <Table
                          variant="plain"
                          className="w-full"
                          containerClassName="w-full max-w-full overflow-x-auto"
                        >
                          <TableHeader>
                            <TableRow className="hover:bg-transparent">
                              <TableHead className="w-9 text-center px-2">#</TableHead>
                              <TableHead className="px-2.5 min-w-[170px]">Recheck Teacher</TableHead>
                              <TableHead className="text-center w-24 px-2">Subjects</TableHead>
                              <TableHead className="px-2.5 min-w-[260px]">
                                Classes &amp; Subjects Assigned
                              </TableHead>
                              <TableHead className="text-center w-20 px-2">Copies</TableHead>
                              <TableHead className="text-center w-20 px-2">Pending</TableHead>
                              <TableHead className="text-center w-20 px-2">Returned</TableHead>
                              <TableHead className="text-center w-[150px] px-2">Actions</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {filteredTeacherSummaries.map((teacher, idx) => (
                              <TableRow
                                key={teacher.teacherId}
                                className="hover:bg-muted/40 transition-colors"
                              >
                                <TableCell className="text-xs text-center text-muted-foreground tabular-nums px-2 align-top py-3">
                                  {idx + 1}
                                </TableCell>
                                <TableCell className="text-xs px-2.5 align-top py-3">
                                  <div className="font-semibold text-foreground">
                                    {teacher.teacherName}
                                  </div>
                                  {teacher.designation && (
                                    <div className="text-[11px] text-muted-foreground">
                                      {teacher.designation}
                                    </div>
                                  )}
                                  {teacher.phone && (
                                    <div className="text-[11px] text-muted-foreground tabular-nums mt-0.5">
                                      {teacher.phone}
                                    </div>
                                  )}
                                </TableCell>
                                <TableCell className="text-xs text-center align-top py-3">
                                  <span className="inline-flex items-center justify-center min-w-[2rem] px-2 py-0.5 rounded-md bg-[var(--primary-tint)] text-[var(--accent-foreground)] font-semibold tabular-nums">
                                    {teacher.totalSubjects}
                                  </span>
                                </TableCell>
                                <TableCell className="text-xs px-2.5 align-top py-3">
                                  <div className="flex flex-wrap gap-1.5">
                                    {teacher.items.map((item) => (
                                      <Badge
                                        key={item.distributionId}
                                        variant={item.state === "returned" ? "success" : "warning"}
                                        dot
                                        className="text-[11px] h-auto py-0.5 px-2 whitespace-normal text-left max-w-full leading-snug"
                                      >
                                        {item.classLabel} • {item.subjectName} ({item.copies})
                                      </Badge>
                                    ))}
                                  </div>
                                </TableCell>
                                <TableCell className="text-xs text-center font-semibold tabular-nums px-2 align-top py-3">
                                  {teacher.totalCopies.toLocaleString()}
                                </TableCell>
                                <TableCell className="text-xs text-center tabular-nums px-2 align-top py-3">
                                  <span
                                    className={
                                      teacher.pendingSubjects > 0
                                        ? "font-semibold text-[var(--warning-text)]"
                                        : "text-muted-foreground"
                                    }
                                  >
                                    {teacher.pendingSubjects}
                                  </span>
                                </TableCell>
                                <TableCell className="text-xs text-center tabular-nums px-2 align-top py-3">
                                  <span
                                    className={
                                      teacher.returnedSubjects > 0
                                        ? "font-semibold text-[var(--success-text)]"
                                        : "text-muted-foreground"
                                    }
                                  >
                                    {teacher.returnedSubjects}
                                  </span>
                                </TableCell>
                                <TableCell className="text-xs text-center px-2 align-top py-3">
                                  <div className="flex items-center justify-center gap-1">
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="sm"
                                      onClick={() => {
                                        setSelectedTeacherFilter(teacher.teacherId);
                                        setStatusFilter("assigned");
                                        setViewMode("register");
                                      }}
                                      className="h-8 px-2 text-xs text-foreground hover:bg-muted"
                                    >
                                      Ledger
                                    </Button>
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="sm"
                                      onClick={() => handlePrintTeacherSlip(teacher)}
                                      className="h-8 px-2 text-xs text-primary hover:bg-primary/10 gap-1"
                                      title="Print Recheck Handover Slip"
                                    >
                                      <Printer className="h-3.5 w-3.5" /> Slip
                                    </Button>
                                  </div>
                                </TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                          <TableFooter>
                            <TableRow className="bg-muted/60 font-semibold border-t border-border text-foreground">
                              <TableCell colSpan={2} className="text-xs text-right px-2.5 py-2.5">
                                GRAND TOTAL ({filteredTeacherTotals.teachers}{" "}
                                {filteredTeacherTotals.teachers === 1 ? "Teacher" : "Teachers"})
                              </TableCell>
                              <TableCell className="text-xs text-center tabular-nums px-2 py-2.5">
                                {filteredTeacherTotals.subjects}
                              </TableCell>
                              <TableCell className="text-xs text-muted-foreground px-2.5 py-2.5">
                                All assigned recheck subjects
                              </TableCell>
                              <TableCell className="text-xs text-center tabular-nums px-2 py-2.5">
                                {filteredTeacherTotals.copies.toLocaleString()}
                              </TableCell>
                              <TableCell className="text-xs text-center tabular-nums text-[var(--warning-text)] px-2 py-2.5">
                                {filteredTeacherTotals.pending}
                              </TableCell>
                              <TableCell className="text-xs text-center tabular-nums text-[var(--success-text)] px-2 py-2.5">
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
                          <div key={teacher.teacherId} className="p-3.5 space-y-3">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <span className="text-xs text-muted-foreground tabular-nums">
                                    #{idx + 1}
                                  </span>
                                  <span className="text-sm font-semibold text-foreground break-words">
                                    {teacher.teacherName}
                                  </span>
                                </div>
                                {teacher.designation && (
                                  <div className="text-xs text-muted-foreground mt-0.5">
                                    {teacher.designation}
                                  </div>
                                )}
                              </div>
                              <Badge variant="default" className="text-xs tabular-nums shrink-0">
                                {teacher.totalSubjects}{" "}
                                {teacher.totalSubjects === 1 ? "Subject" : "Subjects"}
                              </Badge>
                            </div>

                            <div className="grid grid-cols-3 gap-2 text-center text-xs bg-muted/40 p-2.5 rounded-lg border border-border/50 tabular-nums">
                              <div>
                                <div className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold">
                                  Copies
                                </div>
                                <div className="font-semibold text-foreground mt-0.5">
                                  {teacher.totalCopies}
                                </div>
                              </div>
                              <div>
                                <div className="text-[10px] uppercase tracking-wider text-[var(--warning-text)] font-semibold">
                                  Pending
                                </div>
                                <div className="font-semibold text-[var(--warning-text)] mt-0.5">
                                  {teacher.pendingSubjects}
                                </div>
                              </div>
                              <div>
                                <div className="text-[10px] uppercase tracking-wider text-[var(--success-text)] font-semibold">
                                  Returned
                                </div>
                                <div className="font-semibold text-[var(--success-text)] mt-0.5">
                                  {teacher.returnedSubjects}
                                </div>
                              </div>
                            </div>

                            <div className="flex flex-wrap gap-1.5">
                              {teacher.items.map((item) => (
                                <Badge
                                  key={item.distributionId}
                                  variant={item.state === "returned" ? "success" : "warning"}
                                  dot
                                  className="text-[11px] h-auto py-1 px-2 whitespace-normal text-left max-w-full leading-snug"
                                >
                                  {item.classLabel} • {item.subjectName} ({item.copies})
                                </Badge>
                              ))}
                            </div>

                            <div className="grid grid-cols-2 gap-2 pt-2 border-t border-border/40">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => {
                                  setSelectedTeacherFilter(teacher.teacherId);
                                  setStatusFilter("assigned");
                                  setViewMode("register");
                                }}
                                className="h-10 w-full px-3 text-xs"
                              >
                                View Ledger
                              </Button>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => handlePrintTeacherSlip(teacher)}
                                className="h-10 w-full px-3 text-xs text-primary border-border gap-1.5"
                              >
                                <Printer className="h-3.5 w-3.5 shrink-0" /> Print Slip
                              </Button>
                            </div>
                          </div>
                        ))}
                        <div className="p-3.5 bg-muted/60 flex flex-wrap items-center justify-between gap-2 text-xs font-semibold tabular-nums">
                          <span>
                            Total: {filteredTeacherTotals.teachers}{" "}
                            {filteredTeacherTotals.teachers === 1 ? "teacher" : "teachers"} •{" "}
                            {filteredTeacherTotals.subjects}{" "}
                            {filteredTeacherTotals.subjects === 1 ? "subject" : "subjects"}
                          </span>
                          <span>
                            {filteredTeacherTotals.copies.toLocaleString()} copies (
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
            </CardContent>
          </Card>
        </>
      )}

      {/* Assign / Edit Recheck Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-lg p-4 sm:p-6">
          <DialogHeader>
            <DialogTitle>
              {editingDistId ? "Edit Recheck Paper Record" : "Assign Paper for Recheck"}
            </DialogTitle>
          </DialogHeader>

          <div className="grid gap-4 py-1 sm:py-2">
            {/* Class, Section, Subject */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1.5 min-w-0">
                <Label htmlFor="recheck-class" className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                  Class *
                </Label>
                <Select
                  name="recheck_class_id"
                  value={form.class_id}
                  onValueChange={(v) => handleFormFieldChange("class_id", v)}
                  disabled={lockClassSubject}
                >
                  <SelectTrigger id="recheck-class" className="h-10">
                    <SelectValue placeholder="Select Class" />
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
                <Label htmlFor="recheck-section" className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                  Section {formSections.length > 0 && "*"}
                </Label>
                <Select
                  name="recheck_section_id"
                  value={form.section_id}
                  onValueChange={(v) => handleFormFieldChange("section_id", v)}
                  disabled={lockClassSubject || !form.class_id || formSections.length === 0}
                >
                  <SelectTrigger id="recheck-section" className="h-10">
                    <SelectValue
                      placeholder={
                        formSections.length === 0 ? "No Sections" : "Select Section"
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
                <Label htmlFor="recheck-subject" className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                  Subject *
                </Label>
                <Select
                  name="recheck_subject_id"
                  value={form.subject_id}
                  onValueChange={(v) => handleFormFieldChange("subject_id", v)}
                  disabled={lockClassSubject || !form.class_id}
                >
                  <SelectTrigger id="recheck-subject" className="h-10">
                    <SelectValue placeholder="Select Subject" />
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

            {/* Existing distribution linkage context */}
            {matchedExistingDist && (
              <div className="rounded-lg border border-[var(--info-border)] bg-[var(--info-bg)] px-3 py-2 text-xs text-[var(--info-text)] flex flex-wrap items-center justify-between gap-2">
                <span>
                  Main Examiner:{" "}
                  <strong>{getTeacherName(matchedExistingDist.teacher_id)}</strong>
                </span>
                <span className="tabular-nums">
                  Main status:{" "}
                  <strong>
                    {matchedExistingDist.status === "returned" ? "Returned" : "Pending"}
                  </strong>
                </span>
              </div>
            )}

            {/* Main examiner selector only when no existing distribution exists */}
            {!matchedExistingDist && form.class_id && form.subject_id && (
              <div className="space-y-1.5">
                <Label htmlFor="recheck-main-examiner" className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                  Main Examiner *
                </Label>
                <Select
                  name="recheck_main_teacher_id"
                  value={form.teacher_id}
                  onValueChange={(v) => handleFormFieldChange("teacher_id", v)}
                >
                  <SelectTrigger id="recheck-main-examiner" className="h-10">
                    <SelectValue placeholder="Select Main Examiner" />
                  </SelectTrigger>
                  <SelectContent>
                    {teachers.map((t) => (
                      <SelectItem key={t.id} value={t.id}>
                        {t.name} — {t.designation}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-[11px] text-muted-foreground">
                  This subject has no distribution record yet; saving will also register its main examiner.
                </p>
              </div>
            )}

            {/* Recheck Teacher & Copies */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2 space-y-1.5">
                <Label htmlFor="recheck-teacher" className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                  Recheck Teacher *
                </Label>
                <Select
                  name="recheck_teacher_id"
                  value={form.recheck_teacher_id}
                  onValueChange={(v) => handleFormFieldChange("recheck_teacher_id", v)}
                >
                  <SelectTrigger id="recheck-teacher" className="h-10">
                    <SelectValue placeholder="Select Recheck Teacher" />
                  </SelectTrigger>
                  <SelectContent>
                    {teachers.map((t) => {
                      const isMain = effectiveMainTeacherId === t.id;
                      return (
                        <SelectItem key={t.id} value={t.id}>
                          {t.name} — {t.designation}
                          {isMain ? " (Main Examiner)" : ""}
                        </SelectItem>
                      );
                    })}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="recheck-copies" className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                  Copies *
                </Label>
                <Input
                  id="recheck-copies"
                  name="recheck_total_copies"
                  type="number"
                  min="1"
                  value={form.total_copies}
                  onChange={(e) => handleFormFieldChange("total_copies", e.target.value)}
                  className="h-10 tabular-nums"
                  placeholder="e.g. 40"
                />
              </div>
            </div>

            {isSameAsMainExaminer && (
              <div className="rounded-lg border border-[var(--warning-border)] bg-[var(--warning-bg)] px-3 py-2 text-xs text-[var(--warning-text)] flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>
                  The selected recheck teacher is the same as the main examiner for this subject.
                </span>
              </div>
            )}

            {/* Date Given & Date Returned */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="recheck-date-given" className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                  Date Given for Recheck *
                </Label>
                <Input
                  id="recheck-date-given"
                  name="date_recheck_given"
                  type="date"
                  value={form.date_recheck_given}
                  onChange={(e) =>
                    handleFormFieldChange("date_recheck_given", e.target.value)
                  }
                  className="h-10 tabular-nums"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="recheck-date-returned" className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                  Date Returned from Recheck
                </Label>
                <Input
                  id="recheck-date-returned"
                  name="date_recheck_returned"
                  type="date"
                  value={form.date_recheck_returned}
                  onChange={(e) =>
                    handleFormFieldChange("date_recheck_returned", e.target.value)
                  }
                  className="h-10 tabular-nums"
                />
                <p className="text-[11px] text-muted-foreground">
                  Leave empty while pending; entering a date marks it Returned.
                </p>
              </div>
            </div>

            {/* Remarks */}
            <div className="space-y-1.5">
              <Label htmlFor="recheck-remarks" className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                Remarks
              </Label>
              <Input
                id="recheck-remarks"
                name="recheck_notes"
                value={form.notes}
                onChange={(e) => handleFormFieldChange("notes", e.target.value)}
                className="h-10"
                placeholder="Any notes about this recheck..."
              />
            </div>
          </div>

          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline" className="h-10 w-full sm:w-auto">
                Cancel
              </Button>
            </DialogClose>
            <Button
              type="button"
              onClick={handleSaveRecheck}
              disabled={saving}
              className="h-10 w-full sm:w-auto"
            >
              {saving ? "Saving..." : editingDistId ? "Update Recheck" : "Save Recheck"}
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
            <DialogTitle className="text-base font-bold text-foreground">
              Remove Recheck Assignment
            </DialogTitle>
          </DialogHeader>
          <div className="py-3">
            <p className="text-sm text-muted-foreground leading-relaxed">
              {removeTarget
                ? `Unassign ${getTeacherName(removeTarget.recheck_teacher_id)} and clear recheck dates for ${getClassSectionLabel(removeTarget.class_id, removeTarget.section_id)} — ${getSubjectName(removeTarget.subject_id)}? The main paper distribution record will remain intact.`
                : ""}
            </p>
          </div>
          <DialogFooter className="pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setRemoveTarget(null)}
              className="h-10 w-full sm:w-auto px-4"
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={handleConfirmRemoveRecheck}
              disabled={saving}
              className="h-10 w-full sm:w-auto px-4"
            >
              {saving ? "Removing..." : "Remove Recheck"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
