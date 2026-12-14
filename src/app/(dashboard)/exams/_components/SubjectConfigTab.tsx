"use client";

import { useState, useEffect, useRef, useMemo } from "react";
import { useDebounce } from "@/lib/hooks/use-debounce";
import type {
  Exam,
  Class,
  Subject,
  ExamSubjectConfig,
} from "@/lib/database.types";
import { SUBJECT_COLUMNS } from "@/lib/supabase/select-columns";
import { getCachedSubjects } from "@/lib/cache/master-data-cache";
import { sortClassesByGrade } from "@/lib/class-normalization";
import { cn } from "@/lib/utils";
import {
  DASH_CARD,
  DASH_SECTION_TITLE,
} from "@/components/dashboard/dashboard-chrome";
import { ExamKpiStrip, type ExamKpiItem } from "./ExamKpiStrip";
import { SaveChangesBar } from "@/components/ui/save-changes-bar";
import { EmptyState } from "@/components/ui/empty-state";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  SlidersHorizontal,
  Save,
  Plus,
  Trash2,
  Search,
  RotateCcw,
  Copy,
  Layers,
  CheckSquare,
  SquareX,
  Calculator,
  ArrowUpDown,
} from "lucide-react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";

interface SubjectConfigTabProps {
  exams: Exam[];
  classes: Class[];
  examConfigs: ExamSubjectConfig[];
  supabase: ReturnType<typeof import("@/lib/supabase/client").createClient>;
  onRefresh: () => void;
  selectedExamId?: string;
  onSelectExam?: (examId: string) => void;
  onDirtyChange?: (dirty: boolean) => void;
}

interface SubjectEdit {
  full_marks: string;
  weight_percent: string;
}

function parsePositiveIntMarks(raw: string): number {
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return NaN;
  const num = Number(trimmed);
  return Number.isSafeInteger(num) && num > 0 ? num : NaN;
}

export function SubjectConfigTab({
  exams,
  classes,
  examConfigs,
  supabase,
  onRefresh,
  selectedExamId: controlledExamId,
  onSelectExam,
  onDirtyChange,
}: SubjectConfigTabProps) {
  const isControlled = controlledExamId !== undefined;
  const [internalExamId, setInternalExamId] = useState<string>("");
  const selectedExamId = isControlled ? controlledExamId : internalExamId;

  const sortedClasses = useMemo(() => sortClassesByGrade(classes), [classes]);
  const [selectedClassId, setSelectedClassId] = useState<string>("");
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [loadingSubjects, setLoadingSubjects] = useState(false);
  const [configEdits, setConfigEdits] = useState<Record<string, SubjectEdit>>(
    {}
  );
  const [originalEdits, setOriginalEdits] = useState<
    Record<string, SubjectEdit>
  >({});
  const [saving, setSaving] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const debouncedSearch = useDebounce(searchQuery, 300);
  const [groupFilter, setGroupFilter] = useState<string>("all");

  const [copyDialogOpen, setCopyDialogOpen] = useState(false);
  const [sourceExamId, setSourceExamId] = useState<string>("");
  const [copyingConfig, setCopyingConfig] = useState(false);

  const [unsavedNavDialog, setUnsavedNavDialog] = useState<{
    open: boolean;
    pendingAction: (() => void) | null;
    title: string;
    description: string;
  }>({ open: false, pendingAction: null, title: "", description: "" });

  const [bulkMarksDialogOpen, setBulkMarksDialogOpen] = useState(false);
  const [bulkMarksValue, setBulkMarksValue] = useState("100");
  const [bulkWeightDialogOpen, setBulkWeightDialogOpen] = useState(false);
  const [bulkWeightValue, setBulkWeightValue] = useState("100");

  const inputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  // Track configured subject count per class for the selected exam (for chip badges)
  const [configuredCountByClass, setConfiguredCountByClass] = useState<
    Map<string, number>
  >(new Map());

  useEffect(() => {
    if (!selectedExamId) {
      setConfiguredCountByClass(new Map());
      return;
    }
    const ownConfigs = examConfigs.filter((c) => c.exam_id === selectedExamId);
    if (ownConfigs.length === 0) {
      setConfiguredCountByClass(new Map());
      return;
    }
    const configuredIds = new Set(ownConfigs.map((c) => c.subject_id));
    let cancelled = false;
    void (async () => {
      try {
        const allSubjects = await getCachedSubjects();
        if (cancelled) return;
        const map = new Map<string, number>();
        for (const row of allSubjects) {
          if (configuredIds.has(row.id)) {
            map.set(row.class_id, (map.get(row.class_id) ?? 0) + 1);
          }
        }
        setConfiguredCountByClass(map);
      } catch {
        // Non-critical chip count lookup
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [selectedExamId, examConfigs]);

  const isDirty = useMemo(() => {
    const editKeys = Object.keys(configEdits);
    const origKeys = Object.keys(originalEdits);
    if (editKeys.length !== origKeys.length) return true;
    for (const key of editKeys) {
      const current = configEdits[key];
      const orig = originalEdits[key];
      if (!orig) return true;
      if (
        current.full_marks !== orig.full_marks ||
        current.weight_percent !== orig.weight_percent
      ) {
        return true;
      }
    }
    return false;
  }, [configEdits, originalEdits]);

  useEffect(() => {
    onDirtyChange?.(isDirty);
    return () => onDirtyChange?.(false);
  }, [isDirty, onDirtyChange]);

  // Initial selection fallback
  useEffect(() => {
    if (!isControlled && !internalExamId && exams.length > 0) {
      setInternalExamId(exams[0].id);
    }
    if (!selectedClassId && sortedClasses.length > 0) {
      setSelectedClassId(sortedClasses[0].id);
    }
  }, [isControlled, internalExamId, exams, sortedClasses, selectedClassId]);

  // Reset search & stream filter whenever class changes
  useEffect(() => {
    setGroupFilter("all");
    setSearchQuery("");
  }, [selectedClassId]);

  // Fetch subjects for selected class
  useEffect(() => {
    setSubjects([]);
    setConfigEdits({});
    setOriginalEdits({});
    if (!selectedClassId) {
      setLoadingSubjects(false);
      return;
    }
    let isCancelled = false;
    setLoadingSubjects(true);
    void (async () => {
      try {
        const { data, error } = await supabase
          .from("subjects")
          .select(SUBJECT_COLUMNS)
          .eq("class_id", selectedClassId)
          .order("name");
        if (error) throw error;
        if (!isCancelled) {
          setSubjects(data || []);
        }
      } catch (err: unknown) {
        if (!isCancelled) {
          setSubjects([]);
        }
        toast.error(
          err instanceof Error ? err.message : "Failed to load class subjects"
        );
      } finally {
        if (!isCancelled) setLoadingSubjects(false);
      }
    })();
    return () => {
      isCancelled = true;
    };
  }, [selectedClassId, supabase]);

  // Populate edits when exam, class, subjects or examConfigs change
  useEffect(() => {
    if (!selectedExamId || subjects.length === 0) {
      setConfigEdits({});
      setOriginalEdits({});
      return;
    }

    const selectedExamObj = exams.find((e) => e.id === selectedExamId);
    const ownConfigs = examConfigs.filter((c) => c.exam_id === selectedExamId);
    const hasOwnConfig = ownConfigs.length > 0;

    const edits: Record<string, SubjectEdit> = {};

    if (hasOwnConfig) {
      ownConfigs.forEach((cfg) => {
        const sub = subjects.find((s) => s.id === cfg.subject_id);
        if (sub) {
          edits[sub.id] = {
            full_marks: cfg.full_marks.toString(),
            weight_percent: cfg.weight_percent.toString(),
          };
        }
      });
    } else {
      let fallbackExamId: string | null = null;
      if (selectedExamObj) {
        const sameTypeExams = exams
          .filter(
            (e) =>
              e.exam_type === selectedExamObj.exam_type &&
              e.id !== selectedExamId
          )
          .sort((a, b) => (a.term ?? 0) - (b.term ?? 0));
        for (const ex of sameTypeExams) {
          if (examConfigs.some((c) => c.exam_id === ex.id)) {
            fallbackExamId = ex.id;
            break;
          }
        }
      }

      subjects.forEach((sub) => {
        if (fallbackExamId) {
          const fallback = examConfigs.find(
            (c) => c.exam_id === fallbackExamId && c.subject_id === sub.id
          );
          if (fallback) {
            edits[sub.id] = {
              full_marks: fallback.full_marks.toString(),
              weight_percent: fallback.weight_percent.toString(),
            };
            return;
          }
        }
        edits[sub.id] = {
          full_marks: sub.full_marks.toString(),
          weight_percent: "100",
        };
      });
    }

    setConfigEdits(edits);
    setOriginalEdits(JSON.parse(JSON.stringify(edits)));
  }, [selectedExamId, subjects, examConfigs, exams]);

  const handleExamChange = (newExamId: string) => {
    if (newExamId === selectedExamId) return;
    if (onSelectExam) {
      onSelectExam(newExamId);
      return;
    }
    const apply = () => setInternalExamId(newExamId);
    if (isDirty) {
      setUnsavedNavDialog({
        open: true,
        title: "Unsaved subject changes",
        description:
          "You have unsaved changes in the current examination configuration. Switching examinations without saving will discard your edits.",
        pendingAction: apply,
      });
    } else {
      apply();
    }
  };

  const handleClassChange = (newClassId: string) => {
    if (newClassId === selectedClassId) return;
    if (isDirty) {
      setUnsavedNavDialog({
        open: true,
        title: "Unsaved subject changes",
        description:
          "You have unsaved changes for this class. Switching to another class without saving will discard your edits.",
        pendingAction: () => setSelectedClassId(newClassId),
      });
    } else {
      setSelectedClassId(newClassId);
    }
  };

  const availableGroups = useMemo(() => {
    const groups = new Set<string>();
    subjects.forEach((s) => {
      if (s.group_name && s.group_name.trim()) groups.add(s.group_name.trim());
    });
    return Array.from(groups);
  }, [subjects]);

  const activeSubjects = useMemo(
    () => subjects.filter((s) => Boolean(configEdits[s.id])),
    [subjects, configEdits]
  );

  const removedSubjects = useMemo(
    () => subjects.filter((s) => !configEdits[s.id]),
    [subjects, configEdits]
  );

  const filteredActiveSubjects = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    return activeSubjects.filter((s) => {
      const matchesSearch = q ? s.name.toLowerCase().includes(q) : true;
      const matchesGroup =
        groupFilter === "all"
          ? true
          : groupFilter === "none"
            ? !s.group_name || s.group_name === "Common"
            : s.group_name === groupFilter;
      return matchesSearch && matchesGroup;
    });
  }, [activeSubjects, debouncedSearch, groupFilter]);

  const metrics = useMemo(() => {
    let totalFullMarks = 0;
    let weightedContributionSum = 0;
    let hasInvalidValues = false;

    activeSubjects.forEach((s) => {
      const edit = configEdits[s.id];
      if (edit) {
        const fm = parsePositiveIntMarks(edit.full_marks);
        const wp = parseFloat(edit.weight_percent);
        if (isNaN(fm) || fm <= 0 || isNaN(wp) || wp <= 0 || wp > 100) {
          hasInvalidValues = true;
        } else {
          totalFullMarks += fm;
          weightedContributionSum += (fm * wp) / 100;
        }
      }
    });

    const avgWeight =
      activeSubjects.length > 0
        ? Math.round(
          (activeSubjects.reduce(
            (acc, s) =>
              acc + (parseFloat(configEdits[s.id]?.weight_percent) || 0),
            0
          ) /
            activeSubjects.length) *
          10
        ) / 10
        : 0;

    return {
      totalSubjectsInClass: subjects.length,
      activeCount: activeSubjects.length,
      removedCount: removedSubjects.length,
      totalFullMarks: Math.round(totalFullMarks),
      effectiveContributionTotal:
        Math.round(weightedContributionSum * 100) / 100,
      avgWeight,
      hasInvalidValues,
    };
  }, [subjects, activeSubjects, removedSubjects, configEdits]);

  const hasSavedConfigForExam = useMemo(
    () =>
      Boolean(selectedExamId) &&
      examConfigs.some((c) => c.exam_id === selectedExamId),
    [examConfigs, selectedExamId]
  );

  const hasSavedConfigForClass = useMemo(() => {
    if (!selectedExamId || subjects.length === 0) return false;
    const subjectIds = new Set(subjects.map((s) => s.id));
    return examConfigs.some(
      (c) => c.exam_id === selectedExamId && subjectIds.has(c.subject_id)
    );
  }, [examConfigs, selectedExamId, subjects]);

  const kpiItems: ExamKpiItem[] = useMemo(
    () => [
      {
        id: "cfg-subjects",
        label: "Included subjects",
        value: `${metrics.activeCount} / ${metrics.totalSubjectsInClass}`,
        badge:
          metrics.removedCount > 0
            ? { text: `${metrics.removedCount} excluded`, tone: "warning" }
            : { text: "All included", tone: "accent" },
        primaryFact:
          metrics.removedCount > 0
            ? `${metrics.removedCount} subject${metrics.removedCount === 1 ? "" : "s"} excluded`
            : "All class subjects active",
      },
      {
        id: "cfg-total-marks",
        label: "Total full marks",
        value: metrics.totalFullMarks.toLocaleString(),
        primaryFact: "Aggregate exam marks",
      },
      {
        id: "cfg-weight",
        label: "Average weight",
        value: metrics.avgWeight,
        unit: "%",
        primaryFact: `Effective total ${metrics.effectiveContributionTotal}`,
      },
      {
        id: "cfg-status",
        label: "Configuration status",
        value: metrics.hasInvalidValues ? "Check marks" : "Valid",
        badge: metrics.hasInvalidValues
          ? { text: "Invalid entry", tone: "danger" }
          : isDirty
            ? { text: "Unsaved edits", tone: "warning" }
            : !hasSavedConfigForExam
              ? { text: "Unsaved defaults", tone: "warning" }
              : !hasSavedConfigForClass
                ? { text: "Not configured", tone: "neutral" }
                : { text: "Synced", tone: "success" },
        primaryFact: isDirty
          ? "Click Save configuration to store"
          : !hasSavedConfigForExam
            ? "Previewing defaults — save to persist"
            : !hasSavedConfigForClass
              ? "No saved rules for this class yet"
              : "Matches saved exam rules",
      },
    ],
    [metrics, isDirty, hasSavedConfigForExam, hasSavedConfigForClass]
  );

  const handleRemoveSubject = (subjectId: string) => {
    setConfigEdits((prev) => {
      const next = { ...prev };
      delete next[subjectId];
      return next;
    });
    const sub = subjects.find((s) => s.id === subjectId);
    toast.info(`${sub?.name || "Subject"} excluded from this exam`);
  };

  const handleReAddSubject = (subject: Subject) => {
    setConfigEdits((prev) => ({
      ...prev,
      [subject.id]: {
        full_marks: subject.full_marks.toString(),
        weight_percent: "100",
      },
    }));
    toast.success(`${subject.name} included in exam configuration`);
  };

  const handleIncludeAllSubjects = () => {
    const edits: Record<string, SubjectEdit> = { ...configEdits };
    subjects.forEach((sub) => {
      if (!edits[sub.id]) {
        edits[sub.id] = {
          full_marks: sub.full_marks.toString(),
          weight_percent: "100",
        };
      }
    });
    setConfigEdits(edits);
    toast.success("All class subjects included");
  };

  const handleClearAllSubjects = () => {
    setConfigEdits({});
    toast.info("All subjects excluded from this configuration");
  };

  const handleResetToClassDefaults = () => {
    const edits: Record<string, SubjectEdit> = {};
    subjects.forEach((sub) => {
      edits[sub.id] = {
        full_marks: sub.full_marks.toString(),
        weight_percent: "100",
      };
    });
    setConfigEdits(edits);
    toast.success("Reset all subjects to class default marks (100% weight)");
  };

  const handleDiscardChanges = () => {
    setConfigEdits(JSON.parse(JSON.stringify(originalEdits)));
    toast.info("Unsaved edits discarded");
  };

  const handleApplyBulkMarks = () => {
    const val = parsePositiveIntMarks(bulkMarksValue);
    if (isNaN(val) || val <= 0) {
      toast.error("Please enter a valid positive integer for full marks");
      return;
    }
    setConfigEdits((prev) => {
      const next: Record<string, SubjectEdit> = {};
      Object.entries(prev).forEach(([subId, edit]) => {
        next[subId] = { ...edit, full_marks: val.toString() };
      });
      return next;
    });
    setBulkMarksDialogOpen(false);
    toast.success(`Set full marks to ${val} for all active subjects`);
  };

  const handleApplyBulkWeight = () => {
    const val = parseFloat(bulkWeightValue);
    if (isNaN(val) || val <= 0 || val > 100) {
      toast.error("Weight percentage must be between 0.1 and 100");
      return;
    }
    setConfigEdits((prev) => {
      const next: Record<string, SubjectEdit> = {};
      Object.entries(prev).forEach(([subId, edit]) => {
        next[subId] = { ...edit, weight_percent: val.toString() };
      });
      return next;
    });
    setBulkWeightDialogOpen(false);
    toast.success(`Set weight to ${val}% for all active subjects`);
  };

  const handleCopyFromExam = async () => {
    if (!sourceExamId || !selectedClassId || !selectedExamId) return;
    setCopyingConfig(true);
    try {
      const sourceConfigs = examConfigs.filter(
        (c) => c.exam_id === sourceExamId
      );
      if (sourceConfigs.length === 0) {
        toast.error(
          "The selected source exam has no saved subject configuration"
        );
        setCopyingConfig(false);
        return;
      }

      const edits: Record<string, SubjectEdit> = {};
      let matchedCount = 0;

      subjects.forEach((sub) => {
        const match = sourceConfigs.find((c) => c.subject_id === sub.id);
        if (match) {
          edits[sub.id] = {
            full_marks: match.full_marks.toString(),
            weight_percent: match.weight_percent.toString(),
          };
          matchedCount++;
        }
      });

      if (matchedCount === 0) {
        toast.warning(
          "No matching subjects found in the source exam for this class"
        );
      } else {
        setConfigEdits(edits);
        const sourceExamName =
          exams.find((e) => e.id === sourceExamId)?.name || "Exam";
        toast.success(
          `Loaded configuration for ${matchedCount} subjects from "${sourceExamName}"`
        );
        setCopyDialogOpen(false);
      }
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "Failed to copy configuration"
      );
    } finally {
      setCopyingConfig(false);
    }
  };

  const handleSave = async (isSilent = false) => {
    if (saving || loadingSubjects) return;
    if (!selectedExamId || !selectedClassId) {
      toast.error("Please select both an exam and a class");
      return;
    }

    const activeIds = Object.keys(configEdits);
    for (const subId of activeIds) {
      const edit = configEdits[subId];
      const fm = parsePositiveIntMarks(edit.full_marks);
      const wp = parseFloat(edit.weight_percent);
      const sub = subjects.find((s) => s.id === subId);

      if (isNaN(fm) || fm <= 0) {
        toast.error(
          `Full marks for "${sub?.name || "Subject"}" must be a positive whole number.`
        );
        return;
      }
      if (isNaN(wp) || wp <= 0 || wp > 100) {
        toast.error(
          `Invalid weight % for "${sub?.name || "Subject"}". Must be between 0.1 and 100.`
        );
        return;
      }
    }

    setSaving(true);
    try {
      const upserts = activeIds.map((subId) => {
        const edit = configEdits[subId];
        const sub = subjects.find((s) => s.id === subId);
        const parsedFullMarks = parsePositiveIntMarks(edit.full_marks);
        const parsedWeight = parseFloat(edit.weight_percent);
        return {
          exam_id: selectedExamId,
          subject_id: subId,
          full_marks: Number.isFinite(parsedFullMarks)
            ? parsedFullMarks
            : (sub?.full_marks ?? 0),
          weight_percent: Number.isFinite(parsedWeight) ? parsedWeight : 0,
        };
      });

      const removedIds = subjects
        .filter((s) => !activeIds.includes(s.id))
        .map((s) => s.id);
      if (removedIds.length > 0) {
        const { error: delError } = await supabase
          .from("exam_subject_config")
          .delete()
          .eq("exam_id", selectedExamId)
          .in("subject_id", removedIds);
        if (delError) throw delError;
      }

      if (upserts.length > 0) {
        const { error: upsertError } = await supabase
          .from("exam_subject_config")
          .upsert(upserts, { onConflict: "exam_id,subject_id" });
        if (upsertError) throw upsertError;
      }

      setOriginalEdits(JSON.parse(JSON.stringify(configEdits)));
      toast.success(
        isSilent ? "Configuration saved" : "Subject configuration saved."
      );
      onRefresh();
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "Failed to save configuration"
      );
    } finally {
      setSaving(false);
    }
  };

  const handleKeyDown = (
    e: React.KeyboardEvent<HTMLInputElement>,
    subId: string,
    field: "full_marks" | "weight_percent"
  ) => {
    if (
      ["e", "E", "+", "-"].includes(e.key) ||
      (field === "full_marks" && e.key === ".")
    ) {
      e.preventDefault();
      return;
    }
    const visibleSubs = filteredActiveSubjects;
    const idx = visibleSubs.findIndex((s) => s.id === subId);
    if (e.key === "Enter") {
      e.preventDefault();
      if (!saving && !loadingSubjects) {
        void handleSave(true);
      }
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      const next = visibleSubs[idx + 1];
      if (next) inputRefs.current[`${next.id}-${field}`]?.focus();
      return;
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      const prev = visibleSubs[idx - 1];
      if (prev) inputRefs.current[`${prev.id}-${field}`]?.focus();
    }
  };

  const activeExam = exams.find((e) => e.id === selectedExamId);
  const activeClass = sortedClasses.find((c) => c.id === selectedClassId);

  return (
    <div
      className={cn(
        "space-y-5 w-full max-w-full min-w-0",
        isDirty && "pb-20 sm:pb-16"
      )}
    >
      {/* Class Chip Strip & Actions */}
      <div className={cn(DASH_CARD, "p-4 space-y-3")}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 flex-wrap">
            {!isControlled && (
              <Select value={selectedExamId} onValueChange={handleExamChange}>
                <SelectTrigger
                  aria-label="Select examination"
                  className="w-full sm:w-[220px] h-10 rounded-lg border-border-strong bg-card font-medium"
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
            <div className="text-[13.5px] text-text-secondary">
              Configuring marks &amp; weighting for{" "}
              <span className="font-semibold text-foreground">
                {activeExam?.name.replace(/\bSEMESTER\b/g, "Semester") ||
                  "selected examination"}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto sm:justify-end shrink-0">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="flex-auto sm:flex-none min-w-fit h-11 sm:h-10 px-3 sm:px-3.5 text-[13px] sm:text-[13.5px] rounded-lg border-border-strong bg-card gap-1.5"
                  disabled={
                    loadingSubjects ||
                    !selectedExamId ||
                    !selectedClassId ||
                    subjects.length === 0
                  }
                >
                  <SlidersHorizontal className="size-4" strokeWidth={1.75} />
                  <span>Bulk actions</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-60">
                <DropdownMenuLabel>Marks &amp; weight shortcuts</DropdownMenuLabel>
                <DropdownMenuItem
                  onClick={() => {
                    setBulkMarksValue("100");
                    setBulkMarksDialogOpen(true);
                  }}
                >
                  <Calculator />
                  <span>Batch set full marks...</span>
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => {
                    setBulkWeightValue("100");
                    setBulkWeightDialogOpen(true);
                  }}
                >
                  <ArrowUpDown />
                  <span>Batch set weight %...</span>
                </DropdownMenuItem>
                <DropdownMenuItem onClick={handleResetToClassDefaults}>
                  <RotateCcw />
                  <span>Reset to class defaults</span>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuLabel>Exam copy &amp; scope</DropdownMenuLabel>
                <DropdownMenuItem
                  disabled={exams.length <= 1}
                  onClick={() => {
                    const otherExams = exams.filter(
                      (e) => e.id !== selectedExamId
                    );
                    setSourceExamId(otherExams[0]?.id ?? "");
                    if (otherExams.length > 0) {
                      setCopyDialogOpen(true);
                    }
                  }}
                >
                  <Copy />
                  <span>Copy from another exam...</span>
                </DropdownMenuItem>
                <DropdownMenuItem onClick={handleIncludeAllSubjects}>
                  <CheckSquare />
                  <span>Include all subjects</span>
                </DropdownMenuItem>
                <DropdownMenuItem
                  variant="destructive"
                  onClick={handleClearAllSubjects}
                >
                  <SquareX />
                  <span>Exclude all subjects</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

            <Button
              type="button"
              size="sm"
              onClick={() => void handleSave(false)}
              disabled={
                saving ||
                loadingSubjects ||
                !selectedExamId ||
                !selectedClassId ||
                subjects.length === 0
              }
              className="flex-auto sm:flex-none min-w-fit h-11 sm:h-10 px-3.5 sm:px-4 text-[13px] sm:text-[13.5px] rounded-lg gap-1.5 font-semibold"
            >
              <Save className="size-4" strokeWidth={1.75} />
              <span>{saving ? "Saving..." : "Save configuration"}</span>
            </Button>
          </div>
        </div>

        {/* Fast Horizontal Class Selector */}
        {sortedClasses.length > 0 && (
          <div className="pt-3 border-t border-border">
            <div
              role="radiogroup"
              aria-label="Select class to configure"
              className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 sm:flex-wrap"
            >
              {sortedClasses.map((cls) => {
                const isSelected = cls.id === selectedClassId;
                const count = configuredCountByClass.get(cls.id);
                return (
                  <button
                    key={cls.id}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    onClick={() => handleClassChange(cls.id)}
                    className={cn(
                      "inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-3 min-h-9 text-[13px] font-medium transition-colors cursor-pointer",
                      isSelected
                        ? "border-primary bg-[var(--primary-tint)] text-[var(--link)] font-semibold"
                        : "border-border-strong bg-card text-text-secondary hover:border-[var(--link)] hover:text-[var(--link)] hover:bg-[var(--primary-pale)] dark:hover:bg-[var(--accent)]"
                    )}
                  >
                    <span className="whitespace-nowrap">{cls.name}</span>
                    {typeof count === "number" && count > 0 && (
                      <span
                        className={cn(
                          "rounded-md px-1.5 py-0.5 text-[12px] leading-none tabular-nums",
                          isSelected
                            ? "bg-card/85 text-[var(--link)]"
                            : "bg-muted text-text-muted"
                        )}
                      >
                        {count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Empty State: Missing Selection */}
      {(!selectedExamId || !selectedClassId) && (
        <EmptyState
          icon={SlidersHorizontal}
          title="Select an examination and class"
          description="Choose an examination from the top bar and a class above to adjust subject full marks and result weights."
        />
      )}

      {/* Loading Skeleton */}
      {selectedExamId && selectedClassId && loadingSubjects && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <Skeleton className="h-28 w-full rounded-2xl" />
            <Skeleton className="h-28 w-full rounded-2xl" />
            <Skeleton className="h-28 w-full rounded-2xl" />
            <Skeleton className="h-28 w-full rounded-2xl" />
          </div>
          <Skeleton className="h-72 w-full rounded-2xl" />
        </div>
      )}

      {/* Empty State: No subjects in class */}
      {selectedExamId &&
        selectedClassId &&
        !loadingSubjects &&
        subjects.length === 0 && (
          <EmptyState
            icon={Layers}
            title="No subjects registered"
            description={`${activeClass?.name || "This class"} does not have any registered subjects yet. Add subjects in Academic > Subjects first.`}
          />
        )}

      {/* Content: Unified KPI Strip + Subject Table */}
      {selectedExamId &&
        selectedClassId &&
        !loadingSubjects &&
        subjects.length > 0 && (
        <div className="space-y-5">
          <ExamKpiStrip
            items={kpiItems}
            ariaLabel="Subject configuration summary"
          />

          <section
            aria-label="Subject marks and weight configuration"
            className={cn(DASH_CARD, "overflow-hidden")}
          >
            <div className="px-5 sm:px-6 py-4 border-b border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 flex-wrap">
                <h2 className={DASH_SECTION_TITLE}>
                  {activeClass?.name} subjects
                </h2>
                <Badge variant="neutral" className="tabular-nums">
                  {filteredActiveSubjects.length} of {subjects.length} active
                </Badge>
              </div>

              <div className="flex items-center gap-2 flex-wrap w-full sm:w-auto">
                <div className="relative w-full sm:w-52">
                  <Search
                    className="size-4 absolute left-3 top-1/2 -translate-y-1/2 text-text-muted pointer-events-none"
                    strokeWidth={1.75}
                  />
                  <Input
                    type="search"
                    aria-label="Search subjects"
                    placeholder="Search subject..."
                    className="pl-9 h-10 rounded-lg border-border-strong bg-background text-base md:text-sm"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                  />
                </div>

                {availableGroups.length > 0 && (
                  <Select value={groupFilter} onValueChange={setGroupFilter}>
                    <SelectTrigger
                      aria-label="Filter by stream group"
                      className="h-10 w-full sm:w-[140px] rounded-lg border-border-strong bg-card font-medium"
                    >
                      <SelectValue placeholder="All groups" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All groups</SelectItem>
                      <SelectItem value="none">Common only</SelectItem>
                      {availableGroups.map((g) => (
                        <SelectItem key={g} value={g}>
                          {g}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </div>
            </div>

            {filteredActiveSubjects.length === 0 ? (
              <div className="py-12 px-5 text-center space-y-2.5">
                <SquareX
                  className="size-8 text-text-muted mx-auto"
                  strokeWidth={1.5}
                />
                <p className="text-[14px] text-text-muted">
                  {searchQuery || groupFilter !== "all"
                    ? "No subjects match your search or filter."
                    : "All subjects are currently excluded for this exam."}
                </p>
                {searchQuery || groupFilter !== "all" ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setSearchQuery("");
                      setGroupFilter("all");
                    }}
                    className="border-border-strong"
                  >
                    Clear filters
                  </Button>
                ) : (
                  removedSubjects.length > 0 && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={handleIncludeAllSubjects}
                      className="border-border-strong gap-1.5"
                    >
                      <Plus className="size-3.5" strokeWidth={1.75} />
                      <span>Include all subjects</span>
                    </Button>
                  )
                )}
              </div>
            ) : (
              <div className="w-full max-w-full overflow-x-auto thin-scrollbar">
                <Table variant="plain">
                  <TableHeader>
                    <TableRow className="border-b border-border-strong hover:bg-transparent">
                      <TableHead className="w-12 text-center">#</TableHead>
                      <TableHead>Subject</TableHead>
                      <TableHead className="text-center">Group</TableHead>
                      <TableHead className="text-center">
                        Class default
                      </TableHead>
                      <TableHead className="text-center w-36">
                        Full marks
                      </TableHead>
                      <TableHead className="text-center w-36">
                        Weight %
                      </TableHead>
                      <TableHead className="text-center">
                        Weighted marks
                      </TableHead>
                      <TableHead className="w-16 text-center">Exclude</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredActiveSubjects.map((sub, idx) => {
                      const edit = configEdits[sub.id];
                      if (!edit) return null;
                      const parsedFm = parsePositiveIntMarks(edit.full_marks);
                      const fm = Number.isNaN(parsedFm) ? 0 : parsedFm;
                      const wp = parseFloat(edit.weight_percent);
                      const isFmInvalid = Number.isNaN(parsedFm);
                      const isWpInvalid = isNaN(wp) || wp <= 0 || wp > 100;
                      const effectiveContrib =
                        !isFmInvalid && !isWpInvalid
                          ? Math.round(((fm * wp) / 100) * 100) / 100
                          : 0;
                      const resolvedPassMarks =
                        fm > 0 &&
                          sub.full_marks > 0 &&
                          Math.abs(fm - sub.full_marks) >= 0.01
                          ? Math.round(
                            fm *
                            ((sub.pass_marks || sub.full_marks * 0.33) /
                              sub.full_marks) *
                            100
                          ) / 100
                          : sub.pass_marks;

                      return (
                        <TableRow
                          key={sub.id}
                          className="hover:bg-surface-hover transition-colors"
                        >
                          <TableCell className="text-center text-[13px] text-text-muted tabular-nums">
                            {idx + 1}
                          </TableCell>
                          <TableCell>
                            <div className="space-y-0.5">
                              <span className="font-semibold text-[14px] text-foreground">
                                {sub.name}
                              </span>
                              <div className="flex items-center gap-1.5 text-[13px] text-text-muted tabular-nums">
                                <span>Pass: {resolvedPassMarks}</span>
                                {sub.has_mcq && <span>· MCQ</span>}
                                {sub.has_practical && <span>· Practical</span>}
                              </div>
                            </div>
                          </TableCell>
                          <TableCell className="text-center text-[13.5px]">
                            {sub.group_name && sub.group_name !== "Common" ? (
                              <span className="font-medium text-foreground">
                                {sub.group_name}
                              </span>
                            ) : (
                              <span className="text-text-muted">Common</span>
                            )}
                          </TableCell>
                          <TableCell className="text-center text-[13.5px] text-text-muted tabular-nums">
                            {sub.full_marks}
                          </TableCell>
                          <TableCell className="p-2">
                            <Input
                              ref={(el) => {
                                inputRefs.current[`${sub.id}-full_marks`] = el;
                              }}
                              type="number"
                              min={1}
                              aria-label={`Full marks for ${sub.name}`}
                              value={edit.full_marks}
                              className={cn(
                                "h-10 text-center min-w-[78px] font-semibold rounded-lg border-border-strong bg-background tabular-nums text-base md:text-sm",
                                isFmInvalid &&
                                "border-destructive focus-visible:ring-destructive"
                              )}
                              onChange={(e) =>
                                setConfigEdits((prev) => ({
                                  ...prev,
                                  [sub.id]: {
                                    ...prev[sub.id],
                                    full_marks: e.target.value,
                                  },
                                }))
                              }
                              onKeyDown={(e) =>
                                handleKeyDown(e, sub.id, "full_marks")
                              }
                            />
                          </TableCell>
                          <TableCell className="p-2">
                            <Input
                              ref={(el) => {
                                inputRefs.current[`${sub.id}-weight_percent`] =
                                  el;
                              }}
                              type="number"
                              min={0.1}
                              max={100}
                              step="any"
                              aria-label={`Weight percentage for ${sub.name}`}
                              value={edit.weight_percent}
                              className={cn(
                                "h-10 text-center min-w-[78px] font-semibold rounded-lg border-border-strong bg-background tabular-nums text-base md:text-sm",
                                isWpInvalid &&
                                "border-destructive focus-visible:ring-destructive"
                              )}
                              onChange={(e) =>
                                setConfigEdits((prev) => ({
                                  ...prev,
                                  [sub.id]: {
                                    ...prev[sub.id],
                                    weight_percent: e.target.value,
                                  },
                                }))
                              }
                              onKeyDown={(e) =>
                                handleKeyDown(e, sub.id, "weight_percent")
                              }
                            />
                          </TableCell>
                          <TableCell className="text-center text-[14px] font-semibold text-foreground tabular-nums">
                            {effectiveContrib}
                          </TableCell>
                          <TableCell className="p-2 text-center">
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-sm"
                              className="size-9 text-destructive hover:bg-destructive/10 hover:text-destructive"
                              onClick={() => handleRemoveSubject(sub.id)}
                              aria-label={`Exclude ${sub.name} from this exam`}
                              title={`Exclude ${sub.name} from this exam`}
                            >
                              <Trash2 className="size-4" strokeWidth={1.75} />
                            </Button>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            )}

            {/* Excluded Subjects Restoration Footer */}
            {removedSubjects.length > 0 && (
              <div className="px-5 sm:px-6 py-4 border-t border-border bg-background/50 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[13px] font-semibold text-text-secondary">
                    Excluded subjects ({removedSubjects.length})
                    <span className="font-normal text-text-muted ml-1.5">
                      Click a subject to restore it to this exam
                    </span>
                  </p>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={handleIncludeAllSubjects}
                    className="h-8 text-[var(--link)] hover:bg-[var(--accent)]/40 gap-1"
                  >
                    <Plus className="size-3.5" strokeWidth={1.75} />
                    <span>Restore all</span>
                  </Button>
                </div>
                <div className="grid grid-cols-1 sm:flex sm:flex-wrap gap-2">
                  {removedSubjects.map((sub) => (
                    <Button
                      key={sub.id}
                      type="button"
                      variant="outline"
                      size="sm"
                      className="w-full sm:w-auto justify-between sm:justify-start h-10 sm:h-9 min-h-0 gap-1.5 border-border-strong bg-card text-foreground hover:border-[var(--link)] hover:text-[var(--link)]"
                      onClick={() => handleReAddSubject(sub)}
                    >
                      <span className="inline-flex items-center gap-1.5 min-w-0 truncate">
                        <Plus
                          className="size-3.5 text-primary shrink-0"
                          strokeWidth={1.75}
                        />
                        <span className="truncate">{sub.name}</span>
                      </span>
                      <span className="text-[13px] text-text-muted tabular-nums shrink-0">
                        ({sub.full_marks})
                      </span>
                    </Button>
                  ))}
                </div>
              </div>
            )}
          </section>
        </div>
      )}

      {/* Dialog: Batch Set Full Marks */}
      <Dialog open={bulkMarksDialogOpen} onOpenChange={setBulkMarksDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-[17px] font-semibold flex items-center gap-2">
              <Calculator className="size-4 text-primary" strokeWidth={1.75} />
              <span>Batch set full marks</span>
            </DialogTitle>
            <DialogDescription className="text-[13.5px]">
              Apply a uniform full marks value to all active subjects in{" "}
              {activeClass?.name}.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label htmlFor="bulk-full-marks-input" className="font-semibold">
                Full marks value
              </Label>
              <Input
                id="bulk-full-marks-input"
                type="number"
                min={1}
                value={bulkMarksValue}
                onChange={(e) => setBulkMarksValue(e.target.value)}
                placeholder="100"
                className="h-11 rounded-lg border-border-strong bg-background tabular-nums text-base md:text-sm"
              />
            </div>
            <div className="flex flex-wrap gap-2">
              {[100, 75, 50, 25].map((preset) => (
                <Button
                  key={preset}
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setBulkMarksValue(preset.toString())}
                  className="border-border-strong tabular-nums"
                >
                  {preset} marks
                </Button>
              ))}
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setBulkMarksDialogOpen(false)}
              className="border-border-strong"
            >
              Cancel
            </Button>
            <Button type="button" onClick={handleApplyBulkMarks}>
              Apply to active subjects
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog: Batch Set Weight % */}
      <Dialog
        open={bulkWeightDialogOpen}
        onOpenChange={setBulkWeightDialogOpen}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-[17px] font-semibold flex items-center gap-2">
              <ArrowUpDown className="size-4 text-primary" strokeWidth={1.75} />
              <span>Batch set weight %</span>
            </DialogTitle>
            <DialogDescription className="text-[13.5px]">
              Apply a uniform result contribution weight to all active subjects.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label htmlFor="bulk-weight-input" className="font-semibold">
                Weight percentage (%)
              </Label>
              <Input
                id="bulk-weight-input"
                type="number"
                min={0.1}
                max={100}
                step="any"
                value={bulkWeightValue}
                onChange={(e) => setBulkWeightValue(e.target.value)}
                placeholder="100"
                className="h-11 rounded-lg border-border-strong bg-background tabular-nums text-base md:text-sm"
              />
            </div>
            <div className="flex flex-wrap gap-2">
              {[100, 50, 25, 20].map((preset) => (
                <Button
                  key={preset}
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setBulkWeightValue(preset.toString())}
                  className="border-border-strong tabular-nums"
                >
                  {preset}%
                </Button>
              ))}
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setBulkWeightDialogOpen(false)}
              className="border-border-strong"
            >
              Cancel
            </Button>
            <Button type="button" onClick={handleApplyBulkWeight}>
              Apply to active subjects
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog: Copy from Another Exam */}
      <Dialog open={copyDialogOpen} onOpenChange={setCopyDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-[17px] font-semibold flex items-center gap-2">
              <Copy className="size-4 text-primary" strokeWidth={1.75} />
              <span>Copy configuration from another exam</span>
            </DialogTitle>
            <DialogDescription className="text-[13.5px]">
              Copy subject full marks and weights into{" "}
              <span className="font-semibold text-foreground">
                {activeExam?.name}
              </span>{" "}
              for{" "}
              <span className="font-semibold text-foreground">
                {activeClass?.name}
              </span>
              .
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-1.5">
              <Label htmlFor="copy-source-exam" className="font-semibold">
                Source exam
              </Label>
              <Select value={sourceExamId} onValueChange={setSourceExamId}>
                <SelectTrigger
                  id="copy-source-exam"
                  className="h-11 rounded-lg border-border-strong bg-card font-medium"
                >
                  <SelectValue placeholder="Select source exam" />
                </SelectTrigger>
                <SelectContent>
                  {exams
                    .filter((e) => e.id !== selectedExamId)
                    .map((e) => (
                      <SelectItem key={e.id} value={e.id}>
                        {e.name}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setCopyDialogOpen(false)}
              className="border-border-strong"
            >
              Cancel
            </Button>
            <Button
              type="button"
              onClick={() => void handleCopyFromExam()}
              disabled={copyingConfig || !sourceExamId}
            >
              {copyingConfig ? "Copying..." : "Copy configuration"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Confirmation Dialog: Unsaved Navigation Protection */}
      <ConfirmDialog
        open={unsavedNavDialog.open}
        onOpenChange={(open) =>
          setUnsavedNavDialog((prev) => ({ ...prev, open }))
        }
        title={unsavedNavDialog.title}
        description={unsavedNavDialog.description}
        confirmLabel="Discard and proceed"
        variant="destructive"
        onConfirm={() => {
          if (unsavedNavDialog.pendingAction) {
            unsavedNavDialog.pendingAction();
          }
          setUnsavedNavDialog({
            open: false,
            pendingAction: null,
            title: "",
            description: "",
          });
        }}
      />

      <SaveChangesBar
        show={isDirty}
        saving={saving}
        label="Unsaved subject rules"
        onSave={() => void handleSave(false)}
        onReset={handleDiscardChanges}
        saveLabel="Save configuration"
        resetLabel="Discard"
      />
    </div>
  );
}
