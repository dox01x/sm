"use client";

import { useState, useMemo, useEffect, useRef } from "react";
import { useDebounce } from "@/lib/hooks/use-debounce";
import { fetchAllPages } from "@/lib/supabase/fetch-all";
import type { PostgrestError } from "@supabase/supabase-js";
import type { Exam } from "@/lib/database.types";
import type { ExamTabId } from "../page";
import { cn } from "@/lib/utils";
import {
  DASH_CARD,
  DASH_SECTION_TITLE,
} from "@/components/dashboard/dashboard-chrome";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { EmptyState } from "@/components/ui/empty-state";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogClose,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Plus,
  Pencil,
  Trash2,
  ClipboardList,
  Copy,
  Search,
  Filter,
  AlertTriangle,
  Layers,
  Calendar,
  SlidersHorizontal,
  Wand2,
} from "lucide-react";
import { toast } from "sonner";

interface ExamTermsTabProps {
  exams: Exam[];
  loading: boolean;
  supabase: ReturnType<typeof import("@/lib/supabase/client").createClient>;
  onRefresh: () => void;
  activeExamId?: string;
  onSelectExam?: (examId: string) => void;
  onOpenTabWithExam?: (examId: string, tab: ExamTabId) => void;
  createTrigger?: number;
  onCreateTriggerConsumed?: () => void;
  hideCreateButton?: boolean;
}

const getTypeLabel = (type: string) => {
  switch (type) {
    case "mct":
      return "MCT";
    case "semester":
      return "Semester";
    case "standalone":
      return "Standalone";
    default:
      return type.toUpperCase();
  }
};

const getTypeBadgeVariant = (
  type: string
): "info" | "default" | "warning" | "neutral" => {
  switch (type) {
    case "mct":
      return "info";
    case "semester":
      return "default";
    case "standalone":
      return "warning";
    default:
      return "neutral";
  }
};

function getOrdinalPrefix(term: number): string {
  if (term === 1) return "1st";
  if (term === 2) return "2nd";
  if (term === 3) return "3rd";
  return `${term}th`;
}

export function ExamTermsTab({
  exams,
  loading,
  supabase,
  onRefresh,
  activeExamId,
  onSelectExam,
  onOpenTabWithExam,
  createTrigger = 0,
  onCreateTriggerConsumed,
  hideCreateButton = false,
}: ExamTermsTabProps) {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingExam, setEditingExam] = useState<Exam | null>(null);
  const [form, setForm] = useState({ name: "", exam_type: "semester", term: 1 });
  const [nameError, setNameError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const [searchQuery, setSearchQuery] = useState("");
  const debouncedSearch = useDebounce(searchQuery, 300);
  const [typeFilter, setTypeFilter] = useState("all");
  const [termFilter, setTermFilter] = useState("all");

  const [cloneDialogOpen, setCloneDialogOpen] = useState(false);
  const [sourceExamToClone, setSourceExamToClone] = useState<Exam | null>(null);
  const [cloneForm, setCloneForm] = useState({
    name: "",
    exam_type: "semester",
    term: 1,
    copySubjectConfig: true,
  });
  const [cloning, setCloning] = useState(false);
  const [seriesDialogOpen, setSeriesDialogOpen] = useState(false);
  const [generatingSeries, setGeneratingSeries] = useState(false);
  const [seriesIncludeMct, setSeriesIncludeMct] = useState(true);
  const [seriesTermCount, setSeriesTermCount] = useState<"2" | "3">("3");

  const [examStats, setExamStats] = useState<
    Record<
      string,
      { subjectConfigsCount: number; marksCount: number; schedulesCount: number }
    >
  >({});

  const deleteCheckIdRef = useRef(0);
  const [deleteModalState, setDeleteModalState] = useState<{
    open: boolean;
    exam: Exam | null;
    checking: boolean;
    deleting: boolean;
    checkError: boolean;
    marksCount: number;
    resultsCount: number;
    schedulesCount: number;
    seatPlansCount: number;
    dutiesCount: number;
    paperDistCount: number;
    subjectConfigsCount: number;
  }>({
    open: false,
    exam: null,
    checking: false,
    deleting: false,
    checkError: false,
    marksCount: 0,
    resultsCount: 0,
    schedulesCount: 0,
    seatPlansCount: 0,
    dutiesCount: 0,
    paperDistCount: 0,
    subjectConfigsCount: 0,
  });

  // Allow Masthead "New exam" button to open the create modal once cleanly
  useEffect(() => {
    if (createTrigger > 0) {
      setForm({ name: "", exam_type: "semester", term: 1 });
      setNameError("");
      setEditingExam(null);
      setDialogOpen(true);
      onCreateTriggerConsumed?.();
    }
  }, [createTrigger, onCreateTriggerConsumed]);

  useEffect(() => {
    if (exams.length === 0) return;
    let isCancelled = false;

    void (async () => {
      try {
        const [cfgRes, schedRes] = await Promise.all([
          fetchAllPages<{ exam_id: string }>((from, to) =>
            supabase
              .from("exam_subject_config")
              .select("exam_id")
              .order("exam_id", { ascending: true })
              .order("id", { ascending: true })
              .range(from, to) as unknown as PromiseLike<{
                data: { exam_id: string }[] | null;
                error: PostgrestError | null;
              }>
          ),
          fetchAllPages<{ exam_id: string }>((from, to) =>
            supabase
              .from("exam_schedules")
              .select("exam_id")
              .order("exam_id", { ascending: true })
              .order("id", { ascending: true })
              .range(from, to) as unknown as PromiseLike<{
                data: { exam_id: string }[] | null;
                error: PostgrestError | null;
              }>
          ),
        ]);

        const stats: Record<
          string,
          {
            subjectConfigsCount: number;
            marksCount: number;
            schedulesCount: number;
          }
        > = {};

        exams.forEach((e) => {
          stats[e.id] = {
            subjectConfigsCount: 0,
            marksCount: 0,
            schedulesCount: 0,
          };
        });

        (cfgRes.data || []).forEach((row: { exam_id: string }) => {
          if (stats[row.exam_id]) {
            stats[row.exam_id].subjectConfigsCount++;
          }
        });

        (schedRes.data || []).forEach((row: { exam_id: string }) => {
          if (stats[row.exam_id]) {
            stats[row.exam_id].schedulesCount++;
          }
        });

        if (!isCancelled) {
          setExamStats(stats);
        }
      } catch {
        // Non-critical background stats
      }
    })();

    return () => {
      isCancelled = true;
    };
  }, [exams, supabase]);

  const filteredExams = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    return exams.filter((e) => {
      const matchesSearch = q ? e.name.toLowerCase().includes(q) : true;
      const matchesType =
        typeFilter === "all" ? true : e.exam_type === typeFilter;
      const matchesTerm =
        termFilter === "all"
          ? true
          : termFilter === "standalone"
            ? e.exam_type === "standalone"
            : e.term?.toString() === termFilter;

      return matchesSearch && matchesType && matchesTerm;
    });
  }, [exams, debouncedSearch, typeFilter, termFilter]);

  const termGroups = useMemo(() => {
    return [1, 2, 3]
      .map((term) => {
        const mcts = filteredExams.filter(
          (e) => e.exam_type === "mct" && e.term === term
        );
        const semesters = filteredExams.filter(
          (e) => e.exam_type === "semester" && e.term === term
        );
        const others = filteredExams.filter(
          (e) =>
            e.term === term &&
            e.exam_type !== "mct" &&
            e.exam_type !== "semester" &&
            e.exam_type !== "standalone"
        );
        return {
          term,
          list: [...mcts, ...semesters, ...others],
        };
      })
      .filter((g) => g.list.length > 0);
  }, [filteredExams]);

  const standaloneExams = useMemo(
    () => filteredExams.filter((e) => e.exam_type === "standalone"),
    [filteredExams]
  );

  const ungroupedExams = useMemo(
    () =>
      filteredExams.filter(
        (e) =>
          e.exam_type !== "standalone" && (!e.term || ![1, 2, 3].includes(e.term))
      ),
    [filteredExams]
  );

  const validateForm = () => {
    const trimmed = form.name.trim();
    if (!trimmed) {
      setNameError("Exam name is required.");
      return false;
    }
    if (trimmed.length < 2) {
      setNameError("Exam name must be at least 2 characters.");
      return false;
    }
    const duplicate = exams.find(
      (e) =>
        e.name.toLowerCase() === trimmed.toLowerCase() &&
        e.id !== editingExam?.id
    );
    if (duplicate) {
      setNameError(`An exam named "${duplicate.name}" already exists.`);
      return false;
    }
    setNameError("");
    return true;
  };

  const handleSave = async () => {
    if (!validateForm()) return;
    setSubmitting(true);
    try {
      const isStandalone = form.exam_type === "standalone";
      const payload = {
        id: editingExam?.id ?? null,
        name: form.name.trim(),
        exam_type: form.exam_type,
        term: isStandalone ? null : form.term,
      };

      const res = await fetch("/api/exams", {
        method: editingExam ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as { success?: boolean; error?: string };
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to save exam");
      }
      toast.success(
        editingExam
          ? `Exam "${form.name.trim()}" updated`
          : `Exam "${form.name.trim()}" created`
      );

      setForm({ name: "", exam_type: "semester", term: 1 });
      setEditingExam(null);
      setDialogOpen(false);
      onRefresh();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to save exam");
    } finally {
      setSubmitting(false);
    }
  };

  const initiateDelete = async (exam: Exam) => {
    const reqId = ++deleteCheckIdRef.current;
    setDeleteModalState({
      open: true,
      exam,
      checking: true,
      deleting: false,
      checkError: false,
      marksCount: 0,
      resultsCount: 0,
      schedulesCount: 0,
      seatPlansCount: 0,
      dutiesCount: 0,
      paperDistCount: 0,
      subjectConfigsCount: 0,
    });

    try {
      const [marksRes, resultsRes, schedRes, seatRes, dutyRes, paperRes, cfgRes] =
        await Promise.all([
          supabase
            .from("marks")
            .select("id", { count: "exact", head: true })
            .eq("exam_id", exam.id),
          supabase
            .from("results")
            .select("id", { count: "exact", head: true })
            .eq("exam_id", exam.id),
          supabase
            .from("exam_schedules")
            .select("id", { count: "exact", head: true })
            .eq("exam_id", exam.id),
          supabase
            .from("exam_seat_plans")
            .select("id", { count: "exact", head: true })
            .eq("exam_id", exam.id),
          supabase
            .from("exam_duties")
            .select("id", { count: "exact", head: true })
            .eq("exam_id", exam.id),
          supabase
            .from("exam_paper_distributions")
            .select("id", { count: "exact", head: true })
            .eq("exam_id", exam.id),
          supabase
            .from("exam_subject_config")
            .select("id", { count: "exact", head: true })
            .eq("exam_id", exam.id),
        ]);

      if (reqId !== deleteCheckIdRef.current) return;

      const hasQueryError = Boolean(
        marksRes.error ||
        resultsRes.error ||
        schedRes.error ||
        seatRes.error ||
        dutyRes.error ||
        paperRes.error ||
        cfgRes.error
      );

      setDeleteModalState((prev) => ({
        ...prev,
        checking: false,
        checkError: hasQueryError,
        marksCount: marksRes.count || 0,
        resultsCount: resultsRes.count || 0,
        schedulesCount: schedRes.count || 0,
        seatPlansCount: seatRes.count || 0,
        dutiesCount: dutyRes.count || 0,
        paperDistCount: paperRes.count || 0,
        subjectConfigsCount: cfgRes.count || 0,
      }));
    } catch {
      if (reqId !== deleteCheckIdRef.current) return;
      setDeleteModalState((prev) => ({
        ...prev,
        checking: false,
        checkError: true,
      }));
    }
  };

  const executeDelete = async () => {
    const exam = deleteModalState.exam;
    if (!exam) return;

    setDeleteModalState((prev) => ({ ...prev, deleting: true }));
    try {
      const res = await fetch(`/api/exams?id=${encodeURIComponent(exam.id)}`, {
        method: "DELETE",
      });
      const json = (await res.json()) as { success?: boolean; error?: string };
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to delete exam");
      }
      toast.success(`Exam "${exam.name}" deleted`);
      setDeleteModalState((prev) => ({
        ...prev,
        open: false,
        exam: null,
        deleting: false,
      }));
      onRefresh();
    } catch (err: unknown) {
      setDeleteModalState((prev) => ({ ...prev, deleting: false }));
      toast.error(err instanceof Error ? err.message : "Failed to delete exam");
    }
  };

  const openCreatePreset = (
    exam_type: "mct" | "semester" | "standalone" = "semester",
    term = 1,
    suggestedName = ""
  ) => {
    setEditingExam(null);
    setForm({
      name: suggestedName,
      exam_type,
      term,
    });
    setNameError("");
    setDialogOpen(true);
  };

  const openEdit = (exam: Exam) => {
    setEditingExam(exam);
    setForm({
      name: exam.name,
      exam_type: exam.exam_type,
      term: exam.term ?? 1,
    });
    setNameError("");
    setDialogOpen(true);
  };

  const openClone = (exam: Exam) => {
    setSourceExamToClone(exam);
    const nextTerm = exam.term ? (exam.term === 3 ? 1 : exam.term + 1) : 1;
    setCloneForm({
      name: `Copy of ${exam.name}`,
      exam_type: exam.exam_type,
      term: exam.exam_type === "standalone" ? 1 : nextTerm,
      copySubjectConfig: true,
    });
    setCloneDialogOpen(true);
  };

  const handleCloneSave = async () => {
    if (!sourceExamToClone || !cloneForm.name.trim()) {
      toast.error("Exam name is required");
      return;
    }

    const trimmed = cloneForm.name.trim();
    const duplicate = exams.find(
      (e) => e.name.toLowerCase() === trimmed.toLowerCase()
    );
    if (duplicate) {
      toast.error(`An exam named "${duplicate.name}" already exists`);
      return;
    }

    setCloning(true);
    try {
      const isStandalone = cloneForm.exam_type === "standalone";
      const res = await fetch("/api/exams", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: trimmed,
          exam_type: cloneForm.exam_type,
          term: isStandalone ? null : cloneForm.term,
          clone_from_exam_id: sourceExamToClone.id,
          copy_subject_config: cloneForm.copySubjectConfig,
        }),
      });
      const json = (await res.json()) as { success?: boolean; error?: string };
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to duplicate exam");
      }

      toast.success(`Exam duplicated as "${trimmed}"`);
      setCloneDialogOpen(false);
      setSourceExamToClone(null);
      onRefresh();
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "Failed to duplicate exam"
      );
    } finally {
      setCloning(false);
    }
  };

  const handleGenerateSessionSeries = async () => {
    setGeneratingSeries(true);
    try {
      const terms = seriesTermCount === "2" ? [1, 2] : [1, 2, 3];
      const existingNames = new Set(exams.map((e) => e.name.trim().toLowerCase()));
      const existingKeys = new Set(
        exams
          .filter((e) => e.term != null)
          .map((e) => `${e.exam_type}::${e.term}`)
      );

      const toCreate: Array<{ name: string; exam_type: "mct" | "semester"; term: number }> = [];
      for (const term of terms) {
        const prefix = getOrdinalPrefix(term);
        if (seriesIncludeMct) {
          const mctName =
            seriesTermCount === "2"
              ? term === 1
                ? "Half-Yearly MCT"
                : "Annual MCT"
              : `${prefix} Term MCT`;
          if (!existingNames.has(mctName.toLowerCase()) && !existingKeys.has(`mct::${term}`)) {
            toCreate.push({ name: mctName, exam_type: "mct", term });
          }
        }
        const semName =
          seriesTermCount === "2"
            ? term === 1
              ? "Half-Yearly Exam"
              : "Annual Exam"
            : `${prefix} Semester Exam`;
        if (!existingNames.has(semName.toLowerCase()) && !existingKeys.has(`semester::${term}`)) {
          toCreate.push({ name: semName, exam_type: "semester", term });
        }
      }

      if (toCreate.length === 0) {
        toast.info("All selected term exams already exist.");
        setSeriesDialogOpen(false);
        return;
      }

      let createdCount = 0;
      const failedNames: string[] = [];
      for (const item of toCreate) {
        const res = await fetch("/api/exams", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(item),
        });
        if (res.ok) {
          createdCount++;
        } else {
          failedNames.push(item.name);
        }
      }

      if (createdCount === 0) {
        toast.error(
          failedNames.length > 0
            ? `Could not create exam series (${failedNames.join(", ")})`
            : "Could not create exam series"
        );
        return;
      }
      if (failedNames.length > 0) {
        toast.warning(
          `Created ${createdCount} exam(s), but ${failedNames.length} failed (${failedNames.join(", ")}).`
        );
      } else {
        toast.success(
          `Generated ${createdCount} exam term${createdCount === 1 ? "" : "s"} for the session`
        );
      }
      setSeriesDialogOpen(false);
      onRefresh();
    } catch {
      toast.error("Failed to generate exam series");
    } finally {
      setGeneratingSeries(false);
    }
  };

  const renderExamRow = (exam: Exam) => {
    const stats = examStats[exam.id];
    const isActive = Boolean(activeExamId && exam.id === activeExamId);
    const displayName = exam.name.replace(/\bSEMESTER\b/g, "Semester");

    return (
      <div
        key={exam.id}
        className={cn(
          "group flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 sm:px-6 py-4 transition-colors hover:bg-[var(--primary-pale)] dark:hover:bg-[var(--accent)]",
          isActive &&
            "bg-[var(--accent)]/40 hover:bg-[var(--accent)]/65 dark:hover:bg-[var(--accent)]"
        )}
      >
        <div className="min-w-0 space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            {onSelectExam ? (
              <button
                type="button"
                onClick={() => onSelectExam(exam.id)}
                className="text-left text-[15px] font-semibold text-foreground group-hover:text-[var(--link)] hover:text-[var(--link)] transition-colors cursor-pointer"
              >
                {displayName}
              </button>
            ) : (
              <span className="text-[15px] font-semibold text-foreground">
                {displayName}
              </span>
            )}
            <Badge variant={getTypeBadgeVariant(exam.exam_type)}>
              {getTypeLabel(exam.exam_type)}
            </Badge>
            {isActive && (
              <Badge variant="default" dot>
                Active
              </Badge>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-text-muted tabular-nums">
            {exam.term && <span>Term {exam.term}</span>}
            <span className="inline-flex items-center gap-1">
              <Layers className="size-3.5" strokeWidth={1.75} />
              {stats?.subjectConfigsCount
                ? `${stats.subjectConfigsCount} subjects configured`
                : "Default class subjects"}
            </span>
            <span className="inline-flex items-center gap-1">
              <Calendar className="size-3.5" strokeWidth={1.75} />
              {stats?.schedulesCount
                ? `${stats.schedulesCount} papers scheduled`
                : "No schedule yet"}
            </span>
          </div>
        </div>

        <div className="flex items-center justify-between sm:justify-end gap-1.5 w-full sm:w-auto pt-2.5 sm:pt-0 border-t sm:border-t-0 border-border shrink-0">
          {onOpenTabWithExam && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onOpenTabWithExam(exam.id, "subjectConfig")}
              className="flex-1 sm:flex-none h-11 sm:h-9 rounded-lg border-border-strong bg-card gap-1.5 text-[13px]"
            >
              <SlidersHorizontal className="size-3.5" strokeWidth={1.75} />
              <span>Subjects</span>
            </Button>
          )}
          <div className="flex items-center gap-1 shrink-0">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-11 sm:h-9 px-2.5 gap-1.5 text-text-secondary hover:text-foreground"
              onClick={() => openClone(exam)}
              title="Duplicate this exam configuration"
              aria-label={`Duplicate ${exam.name}`}
            >
              <Copy className="size-3.5" strokeWidth={1.75} />
              <span className="hidden md:inline">Duplicate</span>
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="size-11 sm:size-9 text-text-secondary hover:text-foreground"
              onClick={() => openEdit(exam)}
              title="Edit exam"
              aria-label={`Edit ${exam.name}`}
            >
              <Pencil className="size-3.5" strokeWidth={1.75} />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="size-11 sm:size-9 text-destructive hover:bg-destructive/10 hover:text-destructive"
              onClick={() => void initiateDelete(exam)}
              title="Delete exam"
              aria-label={`Delete ${exam.name}`}
            >
              <Trash2 className="size-3.5" strokeWidth={1.75} />
            </Button>
          </div>
        </div>
      </div>
    );
  };

  const hasActiveDangerInDeletion =
    deleteModalState.marksCount > 0 ||
    deleteModalState.resultsCount > 0 ||
    deleteModalState.schedulesCount > 0 ||
    deleteModalState.seatPlansCount > 0 ||
    deleteModalState.dutiesCount > 0 ||
    deleteModalState.paperDistCount > 0 ||
    deleteModalState.subjectConfigsCount > 0;

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div
        className={cn(
          DASH_CARD,
          "p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        )}
      >
        <div className="flex items-center gap-2.5 flex-wrap flex-1">
          <div className="relative w-full sm:w-60">
            <Search
              className="size-4 absolute left-3 top-1/2 -translate-y-1/2 text-text-muted pointer-events-none"
              strokeWidth={1.75}
            />
            <Input
              id="exam-terms-search"
              name="exam_search"
              type="search"
              aria-label="Search examinations"
              placeholder="Search examinations..."
              className="pl-9 h-11 sm:h-10 rounded-lg border-border-strong bg-background text-base md:text-sm"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>

          <Select
            name="exam_type_filter"
            value={typeFilter}
            onValueChange={setTypeFilter}
          >
            <SelectTrigger
              id="exam-terms-type-filter"
              aria-label="Filter by exam type"
              className="w-full sm:w-[148px] h-11 sm:h-10 rounded-lg border-border-strong bg-card text-[13.5px]"
            >
              <SelectValue placeholder="Exam type" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All types</SelectItem>
              <SelectItem value="semester">Semester</SelectItem>
              <SelectItem value="mct">MCT</SelectItem>
              <SelectItem value="standalone">Standalone</SelectItem>
            </SelectContent>
          </Select>

          <Select
            name="exam_term_filter"
            value={termFilter}
            onValueChange={setTermFilter}
          >
            <SelectTrigger
              id="exam-terms-term-filter"
              aria-label="Filter by academic term"
              className="w-full sm:w-[142px] h-11 sm:h-10 rounded-lg border-border-strong bg-card text-[13.5px]"
            >
              <SelectValue placeholder="All terms" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All terms</SelectItem>
              <SelectItem value="1">Term 1</SelectItem>
              <SelectItem value="2">Term 2</SelectItem>
              <SelectItem value="3">Term 3</SelectItem>
              <SelectItem value="standalone">Standalone</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setSeriesDialogOpen(true)}
            className="h-11 sm:h-10 px-3.5 rounded-lg border-border-strong bg-card gap-1.5 flex-1 sm:flex-none"
          >
            <Wand2 className="size-4 text-primary" strokeWidth={1.75} />
            <span>Generate year series</span>
          </Button>
          {!hideCreateButton && (
            <Button
              type="button"
              size="sm"
              onClick={() => openCreatePreset("semester", 1, "")}
              className="h-11 sm:h-10 px-4 rounded-lg gap-1.5 flex-1 sm:flex-none font-semibold"
            >
              <Plus className="size-4" strokeWidth={1.75} />
              <span>Add exam</span>
            </Button>
          )}
        </div>
      </div>

      {/* Empty States */}
      {exams.length === 0 && !loading ? (
        <EmptyState
          icon={ClipboardList}
          title="No exams yet"
          description="Add academic term series such as MCT assessments, Semester examinations, or standalone tests."
          action={{
            label: "Add first exam",
            icon: Plus,
            variant: "default",
            onClick: () => openCreatePreset("semester", 1, "1st Semester Exam"),
          }}
        />
      ) : filteredExams.length === 0 ? (
        <EmptyState
          icon={Filter}
          title="No matching examinations"
          description="No examinations match your current search or filter selection."
          action={{
            label: "Clear filters",
            onClick: () => {
              setSearchQuery("");
              setTypeFilter("all");
              setTermFilter("all");
            },
          }}
        />
      ) : (
        <div className="space-y-5">
          {termGroups.map(({ term, list }) => {
            const ord = getOrdinalPrefix(term);
            const hasMctInTerm = exams.some(
              (e) => e.term === term && e.exam_type === "mct"
            );
            const hasSemesterInTerm = exams.some(
              (e) => e.term === term && e.exam_type === "semester"
            );
            const showQuickAdd =
              (!hasMctInTerm || !hasSemesterInTerm) &&
              typeFilter === "all" &&
              !debouncedSearch.trim();

            return (
              <section
                key={term}
                aria-label={`Term ${term} examination series`}
                className={cn(DASH_CARD, "overflow-hidden")}
              >
                <div className="px-5 sm:px-6 py-4 border-b border-border flex items-center justify-between gap-2">
                  <h2 className={DASH_SECTION_TITLE}>
                    Term {term} examination series
                  </h2>
                  <Badge variant="neutral" className="tabular-nums">
                    {list.length} {list.length === 1 ? "exam" : "exams"}
                  </Badge>
                </div>

                <div className="divide-y divide-border">
                  {list.map((exam) => renderExamRow(exam))}
                </div>

                {showQuickAdd && (
                  <div className="px-5 sm:px-6 py-3 border-t border-border bg-background/50 flex flex-col sm:flex-row sm:items-center gap-2">
                    <span className="text-[13px] text-text-muted shrink-0">
                      Quick add missing slot:
                    </span>
                    <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                      {!hasMctInTerm && (
                        <Button
                          type="button"
                          variant="outline"
                          size="xs"
                          onClick={() =>
                            openCreatePreset("mct", term, `${ord} MCT`)
                          }
                          className="flex-auto sm:flex-none min-w-fit h-9 sm:h-8 min-h-0 rounded-lg border-border-strong bg-card gap-1 text-[13px]"
                        >
                          <Plus className="size-3.5" strokeWidth={1.75} />
                          <span>Add {ord} MCT</span>
                        </Button>
                      )}
                      {!hasSemesterInTerm && (
                        <Button
                          type="button"
                          variant="outline"
                          size="xs"
                          onClick={() =>
                            openCreatePreset(
                              "semester",
                              term,
                              `${ord} Semester Exam`
                            )
                          }
                          className="flex-auto sm:flex-none min-w-fit h-9 sm:h-8 min-h-0 rounded-lg border-border-strong bg-card gap-1 text-[13px]"
                        >
                          <Plus className="size-3.5" strokeWidth={1.75} />
                          <span>Add {ord} Semester</span>
                        </Button>
                      )}
                    </div>
                  </div>
                )}
              </section>
            );
          })}

          {standaloneExams.length > 0 && (
            <section
              aria-label="Standalone examinations"
              className={cn(DASH_CARD, "overflow-hidden")}
            >
              <div className="px-5 sm:px-6 py-4 border-b border-border flex items-center justify-between gap-2">
                <h2 className={DASH_SECTION_TITLE}>
                  Standalone &amp; custom exams
                </h2>
                <Badge variant="neutral" className="tabular-nums">
                  {standaloneExams.length}{" "}
                  {standaloneExams.length === 1 ? "exam" : "exams"}
                </Badge>
              </div>
              <div className="divide-y divide-border">
                {standaloneExams.map((exam) => renderExamRow(exam))}
              </div>
            </section>
          )}

          {ungroupedExams.length > 0 && (
            <section
              aria-label="Other examinations"
              className={cn(DASH_CARD, "overflow-hidden")}
            >
              <div className="px-5 sm:px-6 py-4 border-b border-border flex items-center justify-between gap-2">
                <h2 className={DASH_SECTION_TITLE}>Other examinations</h2>
                <Badge variant="neutral" className="tabular-nums">
                  {ungroupedExams.length}{" "}
                  {ungroupedExams.length === 1 ? "exam" : "exams"}
                </Badge>
              </div>
              <div className="divide-y divide-border">
                {ungroupedExams.map((exam) => renderExamRow(exam))}
              </div>
            </section>
          )}
        </div>
      )}

      {/* Dialog: Create / Edit Exam */}
      <Dialog
        open={dialogOpen}
        onOpenChange={(o) => {
          setDialogOpen(o);
          if (!o) {
            setEditingExam(null);
            setNameError("");
          }
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-[17px] font-semibold">
              {editingExam ? "Edit examination" : "Create new examination"}
            </DialogTitle>
            <DialogDescription className="text-[13.5px]">
              Define the examination title, assessment type, and academic term.
            </DialogDescription>
          </DialogHeader>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSave();
            }}
            className="space-y-4 py-2"
          >
            <div className="space-y-1.5">
              <Label htmlFor="exam-name-input" className="font-semibold">
                Exam name *
              </Label>
              <Input
                id="exam-name-input"
                name="exam_name"
                placeholder='e.g., "1st Semester Exam", "1st MCT", "Pre-Test"'
                value={form.name}
                onChange={(e) => {
                  setForm({ ...form, name: e.target.value });
                  if (nameError) setNameError("");
                }}
                aria-invalid={Boolean(nameError)}
                className={cn(
                  "h-11 rounded-lg border-border-strong bg-background text-base md:text-sm",
                  nameError && "border-destructive focus-visible:ring-destructive"
                )}
              />
              {nameError && (
                <p
                  role="alert"
                  className="text-[13px] text-[var(--danger-text)] font-medium"
                >
                  {nameError}
                </p>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="exam-type-select" className="font-semibold">
                  Exam type
                </Label>
                <Select
                  name="exam_type"
                  value={form.exam_type}
                  onValueChange={(v) => setForm({ ...form, exam_type: v })}
                >
                  <SelectTrigger
                    id="exam-type-select"
                    className="h-11 rounded-lg border-border-strong bg-card font-medium"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="semester">Semester</SelectItem>
                    <SelectItem value="mct">MCT</SelectItem>
                    <SelectItem value="standalone">Standalone</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {form.exam_type !== "standalone" ? (
                <div className="space-y-1.5">
                  <Label htmlFor="exam-term-select" className="font-semibold">
                    Academic term
                  </Label>
                  <Select
                    name="exam_term"
                    value={(form.term || 1).toString()}
                    onValueChange={(v) =>
                      setForm({ ...form, term: parseInt(v, 10) })
                    }
                  >
                    <SelectTrigger
                      id="exam-term-select"
                      className="h-11 rounded-lg border-border-strong bg-card font-medium"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="1">1st Term</SelectItem>
                      <SelectItem value="2">2nd Term</SelectItem>
                      <SelectItem value="3">3rd Term</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <p className="text-[13.5px] font-semibold text-text-secondary leading-none pt-1">
                    Scope
                  </p>
                  <div className="h-11 rounded-lg border border-border bg-background flex items-center px-3 text-[13.5px] text-text-muted font-medium">
                    Independent exam
                  </div>
                </div>
              )}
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
              <Button type="submit" disabled={submitting}>
                {submitting
                  ? "Saving..."
                  : editingExam
                    ? "Update exam"
                    : "Create exam"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Dialog: Duplicate / Clone Exam */}
      <Dialog open={cloneDialogOpen} onOpenChange={setCloneDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-[17px] font-semibold flex items-center gap-2">
              <Copy className="size-4 text-primary" strokeWidth={1.75} />
              <span>Duplicate examination</span>
            </DialogTitle>
            <DialogDescription className="text-[13.5px]">
              Clone settings from{" "}
              <span className="font-semibold text-foreground">
                {sourceExamToClone?.name}
              </span>{" "}
              into a new examination.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label htmlFor="clone-exam-name-input" className="font-semibold">
                New exam name *
              </Label>
              <Input
                id="clone-exam-name-input"
                name="clone_exam_name"
                placeholder='e.g., "2nd MCT", "2nd Semester Exam"'
                value={cloneForm.name}
                onChange={(e) =>
                  setCloneForm({ ...cloneForm, name: e.target.value })
                }
                className="h-11 rounded-lg border-border-strong bg-background text-base md:text-sm font-medium"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label
                  htmlFor="clone-exam-type-select"
                  className="font-semibold"
                >
                  Exam type
                </Label>
                <Select
                  name="clone_exam_type"
                  value={cloneForm.exam_type}
                  onValueChange={(v) =>
                    setCloneForm({ ...cloneForm, exam_type: v })
                  }
                >
                  <SelectTrigger
                    id="clone-exam-type-select"
                    className="h-11 rounded-lg border-border-strong bg-card font-medium"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="semester">Semester</SelectItem>
                    <SelectItem value="mct">MCT</SelectItem>
                    <SelectItem value="standalone">Standalone</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {cloneForm.exam_type !== "standalone" && (
                <div className="space-y-1.5">
                  <Label
                    htmlFor="clone-exam-term-select"
                    className="font-semibold"
                  >
                    Target term
                  </Label>
                  <Select
                    name="clone_exam_term"
                    value={cloneForm.term.toString()}
                    onValueChange={(v) =>
                      setCloneForm({ ...cloneForm, term: parseInt(v, 10) })
                    }
                  >
                    <SelectTrigger
                      id="clone-exam-term-select"
                      className="h-11 rounded-lg border-border-strong bg-card font-medium"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="1">1st Term</SelectItem>
                      <SelectItem value="2">2nd Term</SelectItem>
                      <SelectItem value="3">3rd Term</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              )}
            </div>

            <div className="flex items-start gap-2.5 p-3.5 rounded-xl border border-border bg-background">
              <Checkbox
                id="clone-subjects-check"
                checked={cloneForm.copySubjectConfig}
                onCheckedChange={(c) =>
                  setCloneForm({
                    ...cloneForm,
                    copySubjectConfig: Boolean(c),
                  })
                }
                className="mt-0.5"
              />
              <div className="space-y-0.5">
                <label
                  htmlFor="clone-subjects-check"
                  className="text-[13.5px] font-semibold leading-none cursor-pointer text-foreground"
                >
                  Copy subject marks
                </label>
                <p className="text-[13px] text-text-muted leading-snug">
                  Duplicates subject full marks and weights to the new exam
                  without copying student marks or results.
                </p>
              </div>
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setCloneDialogOpen(false)}
              className="border-border-strong"
            >
              Cancel
            </Button>
            <Button
              type="button"
              onClick={() => void handleCloneSave()}
              disabled={cloning || !cloneForm.name.trim()}
            >
              {cloning ? "Duplicating..." : "Create duplicated exam"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog: Generate Full Academic Session Exam Series */}
      <Dialog open={seriesDialogOpen} onOpenChange={setSeriesDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-[17px] font-semibold">
              Generate academic year exam series
            </DialogTitle>
            <DialogDescription className="text-[13.5px]">
              Create standard term examinations in one click. Any existing term exams are skipped automatically.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label htmlFor="series-term-count" className="text-[13px] font-medium">
                Number of terms
              </Label>
              <Select
                value={seriesTermCount}
                onValueChange={(v) => setSeriesTermCount(v as "2" | "3")}
              >
                <SelectTrigger id="series-term-count">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="3">3 Terms (1st, 2nd &amp; 3rd Semester)</SelectItem>
                  <SelectItem value="2">2 Terms (Half-Yearly &amp; Annual)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <label className="flex items-center gap-2.5 text-[13.5px] text-foreground cursor-pointer">
              <Checkbox
                checked={seriesIncludeMct}
                onCheckedChange={(v) => setSeriesIncludeMct(Boolean(v))}
              />
              <span>Include paired Monthly Class Tests (MCT) for each term</span>
            </label>
          </div>
          <DialogFooter className="gap-2">
            <DialogClose asChild>
              <Button type="button" variant="outline" className="border-border-strong">
                Cancel
              </Button>
            </DialogClose>
            <Button
              type="button"
              disabled={generatingSeries}
              onClick={() => void handleGenerateSessionSeries()}
            >
              {generatingSeries ? "Generating..." : "Generate series"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog: Pre-flight Deletion Warning */}
      <Dialog
        open={deleteModalState.open}
        onOpenChange={(open) => {
          if (!open && !deleteModalState.deleting) {
            setDeleteModalState((prev) => ({ ...prev, open: false, exam: null }));
          }
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-[17px] font-semibold flex items-center gap-2 text-[var(--danger-text)]">
              <AlertTriangle className="size-4.5" strokeWidth={1.75} />
              <span>Delete &quot;{deleteModalState.exam?.name}&quot;?</span>
            </DialogTitle>
            <DialogDescription className="text-[13.5px]">
              Review linked academic records before permanently deleting this
              examination.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2">
            {deleteModalState.checking ? (
              <div className="py-6 text-center text-[13.5px] text-text-muted">
                Checking linked marks, results, and schedules...
              </div>
            ) : deleteModalState.checkError ? (
              <div className="p-4 rounded-xl bg-[var(--warning-bg)] border border-[var(--warning-border)] space-y-1.5 text-[13.5px]">
                <p className="font-semibold text-[var(--warning-text)] flex items-center gap-1.5">
                  <AlertTriangle className="size-4" strokeWidth={1.75} />
                  <span>Check incomplete</span>
                </p>
                <p className="text-text-secondary">
                  Could not verify all linked marks, results, or schedules.
                  Deleting this exam may still remove associated records.
                </p>
              </div>
            ) : hasActiveDangerInDeletion ? (
              <div className="p-4 rounded-xl bg-[var(--danger-bg)] border border-[var(--danger-border)] space-y-2 text-[13.5px]">
                <p className="font-semibold text-[var(--danger-text)] flex items-center gap-1.5">
                  <AlertTriangle className="size-4" strokeWidth={1.75} />
                  <span>Linked academic data found</span>
                </p>
                <div className="space-y-1 text-text-secondary tabular-nums">
                  {deleteModalState.marksCount > 0 && (
                    <p>
                      ·{" "}
                      <strong className="text-foreground">
                        {deleteModalState.marksCount}
                      </strong>{" "}
                      student mark records
                    </p>
                  )}
                  {deleteModalState.resultsCount > 0 && (
                    <p>
                      ·{" "}
                      <strong className="text-foreground">
                        {deleteModalState.resultsCount}
                      </strong>{" "}
                      calculated term results
                    </p>
                  )}
                  {deleteModalState.schedulesCount > 0 && (
                    <p>
                      ·{" "}
                      <strong className="text-foreground">
                        {deleteModalState.schedulesCount}
                      </strong>{" "}
                      scheduled exam papers
                    </p>
                  )}
                  {deleteModalState.seatPlansCount > 0 && (
                    <p>
                      ·{" "}
                      <strong className="text-foreground">
                        {deleteModalState.seatPlansCount}
                      </strong>{" "}
                      seat allocation entries
                    </p>
                  )}
                  {deleteModalState.dutiesCount > 0 && (
                    <p>
                      ·{" "}
                      <strong className="text-foreground">
                        {deleteModalState.dutiesCount}
                      </strong>{" "}
                      room duty records
                    </p>
                  )}
                  {deleteModalState.paperDistCount > 0 && (
                    <p>
                      ·{" "}
                      <strong className="text-foreground">
                        {deleteModalState.paperDistCount}
                      </strong>{" "}
                      paper checking &amp; remuneration records
                    </p>
                  )}
                  {deleteModalState.subjectConfigsCount > 0 && (
                    <p>
                      ·{" "}
                      <strong className="text-foreground">
                        {deleteModalState.subjectConfigsCount}
                      </strong>{" "}
                      subject marks configurations
                    </p>
                  )}
                </div>
                <p className="text-[13px] text-[var(--danger-text)] font-medium pt-1">
                  Deleting this exam will permanently erase all linked records
                  listed above.
                </p>
              </div>
            ) : (
              <p className="text-[13.5px] text-text-muted">
                No student marks, results, or schedules are linked to this exam.
                It is safe to delete.
              </p>
            )}
          </div>

          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={deleteModalState.deleting}
              onClick={() =>
                setDeleteModalState((prev) => ({
                  ...prev,
                  open: false,
                  exam: null,
                }))
              }
              className="border-border-strong"
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={deleteModalState.checking || deleteModalState.deleting}
              onClick={() => void executeDelete()}
            >
              {deleteModalState.deleting ? "Deleting..." : "Confirm delete"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
