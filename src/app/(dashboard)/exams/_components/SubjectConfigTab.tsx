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
import { getCachedSubjects, invalidateMasterCache } from "@/lib/cache/master-data-cache";
import { sortClassesByGrade } from "@/lib/class-normalization";
import {
  computeCombinedWeightedMarks,
  DEFAULT_PASS_MARKS_RATIO,
  formatTwoDecimals,
  resolveEffectiveExamComponents,
  roundToTwoDecimals,
  scaleComponentsToFullMarks,
} from "@/lib/academic-calculator";
import { cn, normalizeBengaliDigits } from "@/lib/utils";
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
  ArrowLeftRight,
  Percent,
  Split,
  Wand2,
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
  detailedMarksEnabled?: boolean;
}

interface SubjectEdit {
  full_marks: string;
  pass_marks: string;
  theory_marks: string;
  mcq_marks: string;
  practical_marks: string;
  weight_percent: string;
  pass_is_manual?: boolean;
}

type EditableField =
  | "full_marks"
  | "pass_marks"
  | "theory_marks"
  | "mcq_marks"
  | "practical_marks"
  | "weight_percent";

const EDITABLE_FIELDS: EditableField[] = [
  "full_marks",
  "pass_marks",
  "theory_marks",
  "mcq_marks",
  "practical_marks",
  "weight_percent",
];

interface RowBaseline {
  full: number;
  theory: number;
  mcq: number;
  practical: number;
}

function parseNonNegativeDecimal(raw: string, allowEmptyAsZero = false): number {
  const trimmed = normalizeBengaliDigits(raw).trim();
  if (trimmed === "") return allowEmptyAsZero ? 0 : NaN;
  if (!/^(\d+(\.\d*)?|\.\d+)$/.test(trimmed)) return NaN;
  const num = Number(trimmed);
  if (!Number.isFinite(num) || num < 0) return NaN;
  return roundToTwoDecimals(num);
}

function applyBlurNormalization(
  prev: Record<string, SubjectEdit>,
  subId: string,
  field: EditableField,
  baseline?: RowBaseline,
  pairedCfg?: ExamSubjectConfig | null
): Record<string, SubjectEdit> {
  const current = prev[subId];
  if (!current) return prev;

  if (field === "full_marks") {
    const nextFull = parsePositiveDecimal(current.full_marks);
    if (Number.isNaN(nextFull)) return prev;
    const curWp = parsePositiveDecimal(current.weight_percent);
    const { autoPassMarks } = computeCombinedWeightedMarks({
      ownFullMarks: nextFull,
      ownWeightPercent: Number.isNaN(curWp) ? 100 : curWp,
      pairedFullMarks: pairedCfg ? pairedCfg.full_marks : null,
      pairedWeightPercent: pairedCfg ? pairedCfg.weight_percent : null,
    });

    if (baseline && Math.abs(nextFull - baseline.full) >= 0.005) {
      const scaled = scaleComponentsToFullMarks(nextFull, {
        hasTheory: baseline.theory > 0,
        hasMcq: baseline.mcq > 0,
        hasPractical: baseline.practical > 0,
        theoryMarks: baseline.theory,
        mcqMarks: baseline.mcq,
        practicalMarks: baseline.practical,
      });
      return {
        ...prev,
        [subId]: {
          ...current,
          full_marks: formatTwoDecimals(nextFull),
          pass_marks: current.pass_is_manual
            ? current.pass_marks
            : formatTwoDecimals(autoPassMarks),
          theory_marks: formatTwoDecimals(scaled.theoryMarks),
          mcq_marks: formatTwoDecimals(scaled.mcqMarks),
          practical_marks: formatTwoDecimals(scaled.practicalMarks),
        },
      };
    }

    return {
      ...prev,
      [subId]: {
        ...current,
        full_marks: formatTwoDecimals(nextFull),
        pass_marks: current.pass_is_manual
          ? current.pass_marks
          : formatTwoDecimals(autoPassMarks),
      },
    };
  }

  if (field === "pass_marks") {
    const val = parseNonNegativeDecimal(current.pass_marks, false);
    if (Number.isNaN(val)) return prev;
    const curFm = parsePositiveDecimal(current.full_marks);
    const curWp = parsePositiveDecimal(current.weight_percent);
    const { autoPassMarks } = computeCombinedWeightedMarks({
      ownFullMarks: Number.isNaN(curFm) ? 0 : curFm,
      ownWeightPercent: Number.isNaN(curWp) ? 100 : curWp,
      pairedFullMarks: pairedCfg ? pairedCfg.full_marks : null,
      pairedWeightPercent: pairedCfg ? pairedCfg.weight_percent : null,
    });
    return {
      ...prev,
      [subId]: {
        ...current,
        pass_marks: formatTwoDecimals(val),
        pass_is_manual: Math.abs(val - autoPassMarks) >= 0.01,
      },
    };
  }

  if (field === "weight_percent") {
    const val = parsePositiveDecimal(current.weight_percent);
    if (Number.isNaN(val)) return prev;
    const curFm = parsePositiveDecimal(current.full_marks);
    const { autoPassMarks } = computeCombinedWeightedMarks({
      ownFullMarks: Number.isNaN(curFm) ? 0 : curFm,
      ownWeightPercent: val,
      pairedFullMarks: pairedCfg ? pairedCfg.full_marks : null,
      pairedWeightPercent: pairedCfg ? pairedCfg.weight_percent : null,
    });
    return {
      ...prev,
      [subId]: {
        ...current,
        weight_percent: formatTwoDecimals(val),
        pass_marks: current.pass_is_manual
          ? current.pass_marks
          : formatTwoDecimals(autoPassMarks),
      },
    };
  }

  const compVal = parseNonNegativeDecimal(current[field], true);
  if (Number.isNaN(compVal)) return prev;
  return {
    ...prev,
    [subId]: {
      ...current,
      [field]: formatTwoDecimals(compVal),
    },
  };
}

function parsePositiveDecimal(raw: string): number {
  const num = parseNonNegativeDecimal(raw, false);
  return Number.isFinite(num) && num > 0 ? num : NaN;
}

function buildEditFromConfigOrSubject(
  sub: Subject,
  cfg?: ExamSubjectConfig | null,
  pairedCfg?: ExamSubjectConfig | null
): SubjectEdit {
  const baseFull =
    cfg && Number(cfg.full_marks) > 0
      ? roundToTwoDecimals(Number(cfg.full_marks))
      : Number(sub.full_marks) > 0
        ? roundToTwoDecimals(Number(sub.full_marks))
        : 100;

  const weight =
    cfg && Number(cfg.weight_percent) > 0
      ? roundToTwoDecimals(Number(cfg.weight_percent))
      : 100;

  const { ownWeighted, pairedWeighted, combinedWeighted, autoPassMarks } =
    computeCombinedWeightedMarks({
      ownFullMarks: baseFull,
      ownWeightPercent: weight,
      pairedFullMarks: pairedCfg?.full_marks ?? null,
      pairedWeightPercent: pairedCfg ? pairedCfg.weight_percent : null,
    });

  let passMarks = autoPassMarks;
  let passIsManual = false;
  if (
    cfg?.pass_marks != null &&
    Number.isFinite(Number(cfg.pass_marks)) &&
    Number(cfg.pass_marks) >= 0
  ) {
    const savedPass = roundToTwoDecimals(Number(cfg.pass_marks));
    const uncombinedOwnAuto = roundToTwoDecimals(
      ownWeighted * DEFAULT_PASS_MARKS_RATIO
    );
    const isStaleUncombinedPass =
      pairedWeighted > 0 &&
      ownWeighted > 0 &&
      savedPass < autoPassMarks - 0.01 &&
      (Math.abs(savedPass - uncombinedOwnAuto) <= 0.6 ||
        Math.abs(savedPass - Math.round(uncombinedOwnAuto)) <= 0.05 ||
        Math.abs(savedPass - Math.floor(uncombinedOwnAuto)) <= 0.05);

    if (isStaleUncombinedPass) {
      passMarks = autoPassMarks;
      passIsManual = false;
    } else {
      passMarks = Math.min(combinedWeighted, Math.max(0, savedPass));
      passIsManual = Math.abs(passMarks - autoPassMarks) >= 0.01;
    }
  }

  const components = resolveEffectiveExamComponents({
    subject: sub,
    examConfig: cfg ?? null,
    effectiveFullMarks: baseFull,
  });

  return {
    full_marks: formatTwoDecimals(baseFull),
    pass_marks: formatTwoDecimals(passMarks),
    theory_marks: formatTwoDecimals(components.hasTheory ? components.theoryMarks : 0),
    mcq_marks: formatTwoDecimals(components.hasMcq ? components.mcqMarks : 0),
    practical_marks: formatTwoDecimals(
      components.hasPractical ? components.practicalMarks : 0
    ),
    weight_percent: formatTwoDecimals(weight),
    pass_is_manual: passIsManual,
  };
}

function buildStandardEdit(
  pairedCfg?: ExamSubjectConfig | null,
  defaultFullMarks = 100
): SubjectEdit {
  const { autoPassMarks } = computeCombinedWeightedMarks({
    ownFullMarks: defaultFullMarks,
    ownWeightPercent: 100,
    pairedFullMarks: pairedCfg?.full_marks ?? null,
    pairedWeightPercent: pairedCfg ? pairedCfg.weight_percent : null,
  });
  const fullStr = formatTwoDecimals(defaultFullMarks);
  return {
    full_marks: fullStr,
    pass_marks: formatTwoDecimals(autoPassMarks),
    theory_marks: fullStr,
    mcq_marks: "0.00",
    practical_marks: "0.00",
    weight_percent: "100.00",
    pass_is_manual: false,
  };
}

function evaluateRow(
  edit: SubjectEdit,
  pairedCfg?: ExamSubjectConfig | null,
  showPassMarks = true,
  showDetailedComponents = true
) {
  const fm = parsePositiveDecimal(edit.full_marks);
  const pm = parseNonNegativeDecimal(edit.pass_marks, false);
  const tm = parseNonNegativeDecimal(edit.theory_marks, true);
  const mm = parseNonNegativeDecimal(edit.mcq_marks, true);
  const prm = parseNonNegativeDecimal(edit.practical_marks, true);
  const wp = parsePositiveDecimal(edit.weight_percent);

  const isFmInvalid = Number.isNaN(fm);
  const isTmInvalid = showDetailedComponents && Number.isNaN(tm);
  const isMmInvalid = showDetailedComponents && Number.isNaN(mm);
  const isPrmInvalid = showDetailedComponents && Number.isNaN(prm);
  const isWpInvalid = Number.isNaN(wp) || wp > 100;

  const { ownWeighted, pairedWeighted, combinedWeighted, autoPassMarks } =
    computeCombinedWeightedMarks({
      ownFullMarks: isFmInvalid ? 0 : fm,
      ownWeightPercent: isWpInvalid ? 0 : wp,
      pairedFullMarks: pairedCfg ? pairedCfg.full_marks : null,
      pairedWeightPercent: pairedCfg ? pairedCfg.weight_percent : null,
    });

  const isPmInvalid =
    showPassMarks &&
    (Number.isNaN(pm) ||
      (!isFmInvalid && !isWpInvalid && pm > combinedWeighted + 0.005));

  const componentSum =
    !Number.isNaN(tm) && !Number.isNaN(mm) && !Number.isNaN(prm)
      ? roundToTwoDecimals(tm + mm + prm)
      : NaN;

  const isBreakdownMismatch =
    showDetailedComponents &&
    !isFmInvalid &&
    !Number.isNaN(componentSum) &&
    Math.abs(componentSum - fm) >= 0.005;

  const effectiveContrib = ownWeighted;

  const hasError =
    isFmInvalid ||
    isPmInvalid ||
    isTmInvalid ||
    isMmInvalid ||
    isPrmInvalid ||
    isWpInvalid ||
    isBreakdownMismatch;

  const isPassCustomized =
    showPassMarks &&
    !isPmInvalid &&
    Math.abs(pm - autoPassMarks) >= 0.01;

  return {
    fm,
    pm,
    tm,
    mm,
    prm,
    wp,
    componentSum,
    ownWeighted,
    pairedWeighted,
    combinedWeighted,
    autoPassMarks,
    effectiveContrib,
    isFmInvalid,
    isPmInvalid,
    isTmInvalid,
    isMmInvalid,
    isPrmInvalid,
    isWpInvalid,
    isBreakdownMismatch,
    isPassCustomized,
    hasError,
  };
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
  detailedMarksEnabled = false,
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

  const [allClassesPresetOpen, setAllClassesPresetOpen] = useState(false);
  const [allClassesFullMarks, setAllClassesFullMarks] = useState("100.00");
  const [allClassesWeight, setAllClassesWeight] = useState("100.00");
  const [applyingAllClasses, setApplyingAllClasses] = useState(false);

  const [unsavedNavDialog, setUnsavedNavDialog] = useState<{
    open: boolean;
    pendingAction: (() => void) | null;
    title: string;
    description: string;
  }>({ open: false, pendingAction: null, title: "", description: "" });

  const [bulkMarksDialogOpen, setBulkMarksDialogOpen] = useState(false);
  const [bulkMarksValue, setBulkMarksValue] = useState("100.00");
  const [bulkPassPctDialogOpen, setBulkPassPctDialogOpen] = useState(false);
  const [bulkPassPctValue, setBulkPassPctValue] = useState("33.00");
  const [bulkWeightDialogOpen, setBulkWeightDialogOpen] = useState(false);
  const [bulkWeightValue, setBulkWeightValue] = useState("100.00");
  const [bulkSplitDialogOpen, setBulkSplitDialogOpen] = useState(false);
  const [bulkSplitTheoryPct, setBulkSplitTheoryPct] = useState("70.00");
  const [bulkSplitMcqPct, setBulkSplitMcqPct] = useState("30.00");
  const [bulkSplitPracticalPct, setBulkSplitPracticalPct] = useState("0.00");

  const inputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const fullMarksBaselineRef = useRef<Record<string, RowBaseline>>({});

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

  const activeExam = useMemo(
    () => exams.find((e) => e.id === selectedExamId) ?? null,
    [exams, selectedExamId]
  );
  const isMctExam = activeExam?.exam_type === "mct";
  const showPassMarks = !isMctExam;
  const showDetailedComponents = Boolean(detailedMarksEnabled) && !isMctExam;

  const pairedExam = useMemo(() => {
    if (!activeExam || activeExam.term == null) return null;
    if (activeExam.exam_type === "semester") {
      return (
        exams.find(
          (e) => e.exam_type === "mct" && e.term === activeExam.term
        ) ?? null
      );
    }
    if (activeExam.exam_type === "mct") {
      return (
        exams.find(
          (e) => e.exam_type === "semester" && e.term === activeExam.term
        ) ?? null
      );
    }
    return null;
  }, [exams, activeExam]);

  const pairedConfigBySubjectId = useMemo(() => {
    const map = new Map<string, ExamSubjectConfig>();
    if (!pairedExam) return map;
    for (const cfg of examConfigs) {
      if (cfg.exam_id === pairedExam.id) {
        map.set(cfg.subject_id, cfg);
      }
    }
    return map;
  }, [examConfigs, pairedExam]);

  const activeEditableFields = useMemo(
    () =>
      EDITABLE_FIELDS.filter((f) => {
        if (!showPassMarks && f === "pass_marks") return false;
        if (
          !showDetailedComponents &&
          (f === "theory_marks" ||
            f === "mcq_marks" ||
            f === "practical_marks")
        ) {
          return false;
        }
        return true;
      }),
    [showPassMarks, showDetailedComponents]
  );

  const isDirty = useMemo(() => {
    const editKeys = Object.keys(configEdits);
    const origKeys = Object.keys(originalEdits);
    if (editKeys.length !== origKeys.length) return true;
    for (const key of editKeys) {
      const current = configEdits[key];
      const orig = originalEdits[key];
      if (!orig) return true;
      for (const field of activeEditableFields) {
        if (current[field] !== orig[field]) return true;
      }
    }
    return false;
  }, [configEdits, originalEdits, activeEditableFields]);

  const isDirtyRef = useRef<boolean>(false);

  useEffect(() => {
    isDirtyRef.current = isDirty;
    onDirtyChange?.(isDirty);
    return () => onDirtyChange?.(false);
  }, [isDirty, onDirtyChange]);

  useEffect(() => {
    if (!isDirty) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [isDirty]);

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

  const lastLoadedScopeRef = useRef<string>("");

  // Populate edits when exam, class, subjects or examConfigs change
  useEffect(() => {
    if (!selectedExamId || subjects.length === 0) {
      lastLoadedScopeRef.current = "";
      setConfigEdits({});
      setOriginalEdits({});
      return;
    }

    const scopeKey = `${selectedExamId}::${selectedClassId}::${subjects.map((s) => s.id).join(",")}`;
    // Prevent background cache refresh / cross-tab broadcasts from silently wiping active unsaved edits
    if (lastLoadedScopeRef.current === scopeKey && isDirtyRef.current) {
      return;
    }
    lastLoadedScopeRef.current = scopeKey;

    const selectedExamObj = exams.find((e) => e.id === selectedExamId);
    const subjectIdSet = new Set(subjects.map((s) => s.id));
    // Scope saved-config check to the SELECTED CLASS so saving Class 1 never wipes Classes 2–10!
    const ownClassConfigs = examConfigs.filter(
      (c) => c.exam_id === selectedExamId && subjectIdSet.has(c.subject_id)
    );
    const hasOwnClassConfig = ownClassConfigs.length > 0;

    const edits: Record<string, SubjectEdit> = {};

    if (hasOwnClassConfig) {
      ownClassConfigs.forEach((cfg) => {
        const sub = subjects.find((s) => s.id === cfg.subject_id);
        if (sub) {
          edits[sub.id] = buildEditFromConfigOrSubject(
            sub,
            cfg,
            pairedConfigBySubjectId.get(sub.id) ?? null
          );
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
          if (
            examConfigs.some(
              (c) => c.exam_id === ex.id && subjectIdSet.has(c.subject_id)
            )
          ) {
            fallbackExamId = ex.id;
            break;
          }
        }
      }

      subjects.forEach((sub) => {
        const pairedCfg = pairedConfigBySubjectId.get(sub.id) ?? null;
        if (fallbackExamId) {
          const fallback = examConfigs.find(
            (c) => c.exam_id === fallbackExamId && c.subject_id === sub.id
          );
          if (fallback) {
            edits[sub.id] = buildEditFromConfigOrSubject(
              sub,
              fallback,
              pairedCfg
            );
            return;
          }
        }
        edits[sub.id] = buildEditFromConfigOrSubject(sub, null, pairedCfg);
      });
    }

    setConfigEdits(edits);
    setOriginalEdits(JSON.parse(JSON.stringify(edits)));
  }, [selectedExamId, selectedClassId, subjects, examConfigs, exams, pairedConfigBySubjectId]);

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
          "You have unsaved changes. Switching exams will lose them.",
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
    let combinedContributionSum = 0;
    let weightSum = 0;
    let invalidCount = 0;

    activeSubjects.forEach((s) => {
      const edit = configEdits[s.id];
      if (!edit) return;
      const pairedCfg = pairedConfigBySubjectId.get(s.id) ?? null;
      const row = evaluateRow(
        edit,
        pairedCfg,
        showPassMarks,
        showDetailedComponents
      );
      if (row.hasError) {
        invalidCount++;
      }
      if (!row.isFmInvalid) {
        totalFullMarks += row.fm;
      }
      if (!row.isWpInvalid) {
        weightSum += row.wp;
      }
      if (!row.isFmInvalid && !row.isWpInvalid) {
        weightedContributionSum += row.ownWeighted;
        combinedContributionSum += row.combinedWeighted;
      }
    });

    const avgWeight =
      activeSubjects.length > 0
        ? roundToTwoDecimals(weightSum / activeSubjects.length)
        : 0;

    return {
      totalSubjectsInClass: subjects.length,
      activeCount: activeSubjects.length,
      removedCount: removedSubjects.length,
      totalFullMarks: roundToTwoDecimals(totalFullMarks),
      effectiveContributionTotal: roundToTwoDecimals(weightedContributionSum),
      combinedContributionTotal: roundToTwoDecimals(combinedContributionSum),
      avgWeight,
      invalidCount,
      hasInvalidValues: invalidCount > 0,
    };
  }, [
    subjects,
    activeSubjects,
    removedSubjects,
    configEdits,
    pairedConfigBySubjectId,
    showPassMarks,
    showDetailedComponents,
  ]);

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
        value: formatTwoDecimals(metrics.totalFullMarks),
        primaryFact: "Aggregate exam marks",
      },
      {
        id: "cfg-weight",
        label: "Average weight",
        value: formatTwoDecimals(metrics.avgWeight),
        unit: "%",
        primaryFact: pairedExam
          ? `Term total ${formatTwoDecimals(metrics.combinedContributionTotal)}`
          : `Weighted total ${formatTwoDecimals(metrics.effectiveContributionTotal)}`,
      },
      {
        id: "cfg-status",
        label: "Status",
        value: metrics.hasInvalidValues ? "Check marks" : "Valid",
        badge: metrics.hasInvalidValues
          ? {
            text: `${metrics.invalidCount} issue${metrics.invalidCount === 1 ? "" : "s"}`,
            tone: "danger",
          }
          : isDirty
            ? { text: "Unsaved edits", tone: "warning" }
            : !hasSavedConfigForExam
              ? { text: "Unsaved defaults", tone: "warning" }
              : !hasSavedConfigForClass
                ? { text: "Not set", tone: "neutral" }
                : { text: "Synced", tone: "success" },
        primaryFact: metrics.hasInvalidValues
          ? "Fix highlighted mark totals"
          : isDirty
            ? "Click Save to apply"
            : !hasSavedConfigForExam
              ? "Previewing defaults — save to persist"
              : !hasSavedConfigForClass
                ? "No saved rules for this class yet"
                : "Matches saved exam rules",
      },
    ],
    [metrics, isDirty, hasSavedConfigForExam, hasSavedConfigForClass, pairedExam]
  );

  const updateField = (
    subId: string,
    field: EditableField,
    value: string
  ) => {
    const normalized = normalizeBengaliDigits(value);
    if (normalized !== "" && !/^(\d*(\.\d*)?)$/.test(normalized)) {
      return;
    }
    const pairedCfg = pairedConfigBySubjectId.get(subId) ?? null;
    setConfigEdits((prev) => {
      const current = prev[subId];
      if (!current) return prev;
      const next: SubjectEdit = {
        ...current,
        [field]: normalized,
      };

      if (field === "pass_marks") {
        const parsedPm = parseNonNegativeDecimal(normalized, false);
        const curFm = parsePositiveDecimal(current.full_marks);
        const curWp = parsePositiveDecimal(current.weight_percent);
        if (!Number.isNaN(parsedPm) && !Number.isNaN(curFm) && !Number.isNaN(curWp)) {
          const { autoPassMarks } = computeCombinedWeightedMarks({
            ownFullMarks: curFm,
            ownWeightPercent: curWp,
            pairedFullMarks: pairedCfg?.full_marks ?? null,
            pairedWeightPercent: pairedCfg ? pairedCfg.weight_percent : null,
          });
          next.pass_is_manual = Math.abs(parsedPm - autoPassMarks) >= 0.01;
        } else {
          next.pass_is_manual = true;
        }
      } else if (field === "mcq_marks" || field === "practical_marks") {
        // When the row's components were already balanced against Full marks,
        // auto-adjust Theory to absorb the remainder as MCQ or Practical changes.
        const curFm = parsePositiveDecimal(current.full_marks);
        const prevTm = parseNonNegativeDecimal(current.theory_marks, true);
        const prevMm = parseNonNegativeDecimal(current.mcq_marks, true);
        const prevPrm = parseNonNegativeDecimal(current.practical_marks, true);
        const wasBalanced =
          !Number.isNaN(curFm) &&
          !Number.isNaN(prevTm) &&
          !Number.isNaN(prevMm) &&
          !Number.isNaN(prevPrm) &&
          Math.abs(roundToTwoDecimals(prevTm + prevMm + prevPrm) - curFm) < 0.005;

        if (wasBalanced) {
          const nextMm =
            field === "mcq_marks"
              ? parseNonNegativeDecimal(normalized, true)
              : prevMm;
          const nextPrm =
            field === "practical_marks"
              ? parseNonNegativeDecimal(normalized, true)
              : prevPrm;
          if (!Number.isNaN(nextMm) && !Number.isNaN(nextPrm)) {
            const remainingTheory = roundToTwoDecimals(curFm - nextMm - nextPrm);
            if (remainingTheory >= 0) {
              next.theory_marks = formatTwoDecimals(remainingTheory);
            }
          }
        }
      } else if (
        (field === "full_marks" || field === "weight_percent") &&
        showPassMarks &&
        !current.pass_is_manual
      ) {
        const nextFm = parsePositiveDecimal(
          field === "full_marks" ? normalized : current.full_marks
        );
        const nextWp = parsePositiveDecimal(
          field === "weight_percent" ? normalized : current.weight_percent
        );
        if (!Number.isNaN(nextFm) && !Number.isNaN(nextWp) && nextWp <= 100) {
          const { autoPassMarks } = computeCombinedWeightedMarks({
            ownFullMarks: nextFm,
            ownWeightPercent: nextWp,
            pairedFullMarks: pairedCfg?.full_marks ?? null,
            pairedWeightPercent: pairedCfg ? pairedCfg.weight_percent : null,
          });
          next.pass_marks = formatTwoDecimals(autoPassMarks);
        }
      }

      return {
        ...prev,
        [subId]: next,
      };
    });
  };

  const handleResetRowPassToAuto = (subId: string) => {
    const pairedCfg = pairedConfigBySubjectId.get(subId) ?? null;
    setConfigEdits((prev) => {
      const current = prev[subId];
      if (!current) return prev;
      const fm = parsePositiveDecimal(current.full_marks);
      const wp = parsePositiveDecimal(current.weight_percent);
      if (Number.isNaN(fm) || Number.isNaN(wp)) return prev;
      const { autoPassMarks } = computeCombinedWeightedMarks({
        ownFullMarks: fm,
        ownWeightPercent: wp,
        pairedFullMarks: pairedCfg?.full_marks ?? null,
        pairedWeightPercent: pairedCfg ? pairedCfg.weight_percent : null,
      });
      return {
        ...prev,
        [subId]: {
          ...current,
          pass_marks: formatTwoDecimals(autoPassMarks),
          pass_is_manual: false,
        },
      };
    });
  };

  const handleFullMarksFocus = (subId: string, edit: SubjectEdit) => {
    const fm = parsePositiveDecimal(edit.full_marks);
    const tm = parseNonNegativeDecimal(edit.theory_marks, true);
    const mm = parseNonNegativeDecimal(edit.mcq_marks, true);
    const prm = parseNonNegativeDecimal(edit.practical_marks, true);
    if (!Number.isNaN(fm)) {
      fullMarksBaselineRef.current[subId] = {
        full: fm,
        theory: Number.isNaN(tm) ? fm : tm,
        mcq: Number.isNaN(mm) ? 0 : mm,
        practical: Number.isNaN(prm) ? 0 : prm,
      };
    }
  };

  const handleFieldBlur = (subId: string, field: EditableField) => {
    const baseline =
      field === "full_marks" ? fullMarksBaselineRef.current[subId] : undefined;
    if (field === "full_marks") {
      delete fullMarksBaselineRef.current[subId];
    }
    const pairedCfg = pairedConfigBySubjectId.get(subId) ?? null;
    setConfigEdits((prev) =>
      applyBlurNormalization(prev, subId, field, baseline, pairedCfg)
    );
  };

  const handleMatchBreakdown = (subId: string) => {
    setConfigEdits((prev) => {
      const current = prev[subId];
      if (!current) return prev;
      const fm = parsePositiveDecimal(current.full_marks);
      if (Number.isNaN(fm)) return prev;
      const tm = parseNonNegativeDecimal(current.theory_marks, true);
      const mm = parseNonNegativeDecimal(current.mcq_marks, true);
      const prm = parseNonNegativeDecimal(current.practical_marks, true);
      const safeTm = Number.isNaN(tm) ? 0 : tm;
      const safeMm = Number.isNaN(mm) ? 0 : mm;
      const safePrm = Number.isNaN(prm) ? 0 : prm;

      const scaled = scaleComponentsToFullMarks(fm, {
        hasTheory: safeTm > 0,
        hasMcq: safeMm > 0,
        hasPractical: safePrm > 0,
        theoryMarks: safeTm,
        mcqMarks: safeMm,
        practicalMarks: safePrm,
      });

      return {
        ...prev,
        [subId]: {
          ...current,
          theory_marks: formatTwoDecimals(scaled.theoryMarks),
          mcq_marks: formatTwoDecimals(scaled.mcqMarks),
          practical_marks: formatTwoDecimals(scaled.practicalMarks),
        },
      };
    });
  };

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
      [subject.id]: buildEditFromConfigOrSubject(
        subject,
        null,
        pairedConfigBySubjectId.get(subject.id) ?? null
      ),
    }));
    toast.success(`${subject.name} added to exam`);
  };

  const handleIncludeAllSubjects = () => {
    const edits: Record<string, SubjectEdit> = { ...configEdits };
    subjects.forEach((sub) => {
      if (!edits[sub.id]) {
        edits[sub.id] = buildEditFromConfigOrSubject(
          sub,
          null,
          pairedConfigBySubjectId.get(sub.id) ?? null
        );
      }
    });
    setConfigEdits(edits);
    toast.success("All class subjects included");
  };

  const handleClearAllSubjects = () => {
    setConfigEdits({});
    toast.info("All subjects removed from this exam");
  };

  const handleResetToStandardMarks = () => {
    const standardFull = isMctExam ? 20 : 100;
    const standardFullLabel = formatTwoDecimals(standardFull);
    const edits: Record<string, SubjectEdit> = {};
    subjects.forEach((sub) => {
      edits[sub.id] = buildStandardEdit(
        pairedConfigBySubjectId.get(sub.id) ?? null,
        standardFull
      );
    });
    setConfigEdits(edits);
    toast.success(
      showPassMarks
        ? `Reset all subjects to ${standardFullLabel} full / 100.00% weight with auto 33% pass marks`
        : `Reset all subjects to ${standardFullLabel} full / 100.00% weight`
    );
  };

  const handleDiscardChanges = () => {
    setConfigEdits(JSON.parse(JSON.stringify(originalEdits)));
    toast.info("Unsaved edits discarded");
  };

  const handleApplyBulkMarks = () => {
    const val = parsePositiveDecimal(bulkMarksValue);
    if (Number.isNaN(val) || val <= 0) {
      toast.error("Enter a valid positive number for full marks");
      return;
    }
    const visibleIds = new Set(filteredActiveSubjects.map((s) => s.id));
    setConfigEdits((prev) => {
      const next: Record<string, SubjectEdit> = {};
      Object.entries(prev).forEach(([subId, edit]) => {
        if (!visibleIds.has(subId)) {
          next[subId] = edit;
          return;
        }
        const pairedCfg = pairedConfigBySubjectId.get(subId) ?? null;
        const prevRow = evaluateRow(
          edit,
          pairedCfg,
          showPassMarks,
          showDetailedComponents
        );
        const scaled = scaleComponentsToFullMarks(val, {
          hasTheory: !prevRow.isTmInvalid && prevRow.tm > 0,
          hasMcq: !prevRow.isMmInvalid && prevRow.mm > 0,
          hasPractical: !prevRow.isPrmInvalid && prevRow.prm > 0,
          theoryMarks: prevRow.isTmInvalid ? 0 : prevRow.tm,
          mcqMarks: prevRow.isMmInvalid ? 0 : prevRow.mm,
          practicalMarks: prevRow.isPrmInvalid ? 0 : prevRow.prm,
        });
        const { autoPassMarks } = computeCombinedWeightedMarks({
          ownFullMarks: val,
          ownWeightPercent: prevRow.isWpInvalid ? 100 : prevRow.wp,
          pairedFullMarks: pairedCfg?.full_marks ?? null,
          pairedWeightPercent: pairedCfg ? pairedCfg.weight_percent : null,
        });
        next[subId] = {
          ...edit,
          full_marks: formatTwoDecimals(val),
          pass_marks: edit.pass_is_manual
            ? edit.pass_marks
            : formatTwoDecimals(autoPassMarks),
          theory_marks: formatTwoDecimals(scaled.theoryMarks),
          mcq_marks: formatTwoDecimals(scaled.mcqMarks),
          practical_marks: formatTwoDecimals(scaled.practicalMarks),
        };
      });
      return next;
    });
    setBulkMarksDialogOpen(false);
    toast.success(
      `Set full marks to ${formatTwoDecimals(val)} for ${visibleIds.size} visible subject${visibleIds.size === 1 ? "" : "s"}`
    );
  };

  const handleApplyBulkPassPct = () => {
    const pct = parseNonNegativeDecimal(bulkPassPctValue, false);
    if (Number.isNaN(pct) || pct < 0 || pct > 100) {
      toast.error("Pass percentage must be between 0.00 and 100.00");
      return;
    }
    const visibleIds = new Set(filteredActiveSubjects.map((s) => s.id));
    setConfigEdits((prev) => {
      const next: Record<string, SubjectEdit> = {};
      Object.entries(prev).forEach(([subId, edit]) => {
        if (!visibleIds.has(subId)) {
          next[subId] = edit;
          return;
        }
        const pairedCfg = pairedConfigBySubjectId.get(subId) ?? null;
        const row = evaluateRow(
          edit,
          pairedCfg,
          showPassMarks,
          showDetailedComponents
        );
        const computedPass =
          !row.isFmInvalid && !row.isWpInvalid
            ? roundToTwoDecimals((row.combinedWeighted * pct) / 100)
            : 0;
        next[subId] = {
          ...edit,
          pass_marks: formatTwoDecimals(computedPass),
          pass_is_manual: Math.abs(pct - DEFAULT_PASS_MARKS_RATIO * 100) >= 0.01,
        };
      });
      return next;
    });
    setBulkPassPctDialogOpen(false);
    toast.success(
      `Set pass marks to ${formatTwoDecimals(pct)}% for ${visibleIds.size} visible subject${visibleIds.size === 1 ? "" : "s"}`
    );
  };

  const handleApplyBulkWeight = () => {
    const val = parsePositiveDecimal(bulkWeightValue);
    if (Number.isNaN(val) || val <= 0 || val > 100) {
      toast.error("Weight percentage must be between 0.01 and 100.00");
      return;
    }
    const visibleIds = new Set(filteredActiveSubjects.map((s) => s.id));
    setConfigEdits((prev) => {
      const next: Record<string, SubjectEdit> = {};
      Object.entries(prev).forEach(([subId, edit]) => {
        if (!visibleIds.has(subId)) {
          next[subId] = edit;
          return;
        }
        const pairedCfg = pairedConfigBySubjectId.get(subId) ?? null;
        const fm = parsePositiveDecimal(edit.full_marks);
        const { autoPassMarks } = computeCombinedWeightedMarks({
          ownFullMarks: Number.isNaN(fm) ? 0 : fm,
          ownWeightPercent: val,
          pairedFullMarks: pairedCfg?.full_marks ?? null,
          pairedWeightPercent: pairedCfg ? pairedCfg.weight_percent : null,
        });
        next[subId] = {
          ...edit,
          weight_percent: formatTwoDecimals(val),
          pass_marks: edit.pass_is_manual
            ? edit.pass_marks
            : formatTwoDecimals(autoPassMarks),
        };
      });
      return next;
    });
    setBulkWeightDialogOpen(false);
    toast.success(
      `Set weight to ${formatTwoDecimals(val)}% for ${visibleIds.size} visible subject${visibleIds.size === 1 ? "" : "s"}`
    );
  };

  const handleApplyBulkSplit = () => {
    const tPct = parseNonNegativeDecimal(bulkSplitTheoryPct, true);
    const mPct = parseNonNegativeDecimal(bulkSplitMcqPct, true);
    const pPct = parseNonNegativeDecimal(bulkSplitPracticalPct, true);
    if (Number.isNaN(tPct) || Number.isNaN(mPct) || Number.isNaN(pPct)) {
      toast.error("Component split percentages must be valid non-negative numbers");
      return;
    }
    const pctSum = roundToTwoDecimals(tPct + mPct + pPct);
    if (Math.abs(pctSum - 100) >= 0.01) {
      toast.error(
        `Theory + MCQ + Practical percentages (${formatTwoDecimals(pctSum)}%) must equal 100.00%`
      );
      return;
    }
    const visibleIds = new Set(filteredActiveSubjects.map((s) => s.id));
    setConfigEdits((prev) => {
      const next: Record<string, SubjectEdit> = {};
      Object.entries(prev).forEach(([subId, edit]) => {
        if (!visibleIds.has(subId)) {
          next[subId] = edit;
          return;
        }
        const fm = parsePositiveDecimal(edit.full_marks);
        if (Number.isNaN(fm)) {
          next[subId] = edit;
          return;
        }
        const scaled = scaleComponentsToFullMarks(fm, {
          hasTheory: tPct > 0,
          hasMcq: mPct > 0,
          hasPractical: pPct > 0,
          theoryMarks: tPct,
          mcqMarks: mPct,
          practicalMarks: pPct,
        });
        next[subId] = {
          ...edit,
          theory_marks: formatTwoDecimals(scaled.theoryMarks),
          mcq_marks: formatTwoDecimals(scaled.mcqMarks),
          practical_marks: formatTwoDecimals(scaled.practicalMarks),
        };
      });
      return next;
    });
    setBulkSplitDialogOpen(false);
    toast.success(
      `Applied ${formatTwoDecimals(tPct)} / ${formatTwoDecimals(mPct)} / ${formatTwoDecimals(pPct)}% split to ${visibleIds.size} visible subject${visibleIds.size === 1 ? "" : "s"}`
    );
  };

  const handleApplyPresetToAllClasses = async () => {
    if (!selectedExamId) return;
    const fm = parsePositiveDecimal(allClassesFullMarks);
    const wp = parsePositiveDecimal(allClassesWeight);
    if (Number.isNaN(fm) || fm <= 0) {
      toast.error("Enter a valid positive number for full marks");
      return;
    }
    if (Number.isNaN(wp) || wp <= 0 || wp > 100) {
      toast.error("Weight percentage must be between 0.01 and 100.00");
      return;
    }
    setApplyingAllClasses(true);
    try {
      invalidateMasterCache("subjects");
      const allSchoolSubjects = await getCachedSubjects();
      if (allSchoolSubjects.length === 0) {
        toast.error("No subjects found across classes");
        return;
      }

      const pairedBySubId = new Map<string, ExamSubjectConfig>();
      if (pairedExam) {
        examConfigs
          .filter((c) => c.exam_id === pairedExam.id)
          .forEach((c) => pairedBySubId.set(c.subject_id, c));
      }

      const upserts = allSchoolSubjects.map((sub) => {
        const pairedCfg = pairedBySubId.get(sub.id) ?? null;
        const { autoPassMarks } = computeCombinedWeightedMarks({
          ownFullMarks: fm,
          ownWeightPercent: wp,
          pairedFullMarks: pairedCfg?.full_marks ?? null,
          pairedWeightPercent: pairedCfg ? pairedCfg.weight_percent : null,
        });
        const scaled = scaleComponentsToFullMarks(fm, {
          hasTheory: sub.has_theory ?? true,
          hasMcq: sub.has_mcq ?? false,
          hasPractical: sub.has_practical ?? false,
          theoryMarks: Number(sub.theory_marks ?? fm),
          mcqMarks: Number(sub.mcq_marks ?? 0),
          practicalMarks: Number(sub.practical_marks ?? 0),
        });
        return {
          exam_id: selectedExamId,
          subject_id: sub.id,
          full_marks: fm,
          pass_marks: showPassMarks ? autoPassMarks : roundToTwoDecimals(fm * DEFAULT_PASS_MARKS_RATIO),
          has_theory: scaled.hasTheory,
          has_mcq: scaled.hasMcq,
          has_practical: scaled.hasPractical,
          theory_marks: scaled.theoryMarks,
          mcq_marks: scaled.mcqMarks,
          practical_marks: scaled.practicalMarks,
          weight_percent: wp,
        };
      });

      for (let i = 0; i < upserts.length; i += 200) {
        const chunk = upserts.slice(i, i + 200);
        const { error } = await supabase
          .from("exam_subject_config")
          .upsert(chunk, { onConflict: "exam_id,subject_id" });
        if (error) {
          if (error.code === "42703" || error.code === "PGRST204") {
            toast.error(
              "Database migration required: pass_marks / component columns missing on exam_subject_config."
            );
            return;
          }
          throw error;
        }
      }

      // If applied to an MCT exam, auto-sync paired Semester pass_marks that still match auto-33%
      let syncedSemesterPassCount = 0;
      if (isMctExam && pairedExam) {
        const prevOwnBySubject = new Map(
          examConfigs
            .filter((c) => c.exam_id === selectedExamId)
            .map((c) => [c.subject_id, c])
        );
        const passSyncTasks: PromiseLike<unknown>[] = [];

        for (const sub of allSchoolSubjects) {
          const semCfg = pairedBySubId.get(sub.id);
          if (!semCfg || semCfg.pass_marks == null) continue;
          const prevMct = prevOwnBySubject.get(sub.id) ?? null;

          const { autoPassMarks: oldAutoPass } = computeCombinedWeightedMarks({
            ownFullMarks: Number(semCfg.full_marks),
            ownWeightPercent: Number(semCfg.weight_percent),
            pairedFullMarks: prevMct ? Number(prevMct.full_marks) : null,
            pairedWeightPercent: prevMct ? Number(prevMct.weight_percent) : null,
          });
          const { autoPassMarks: newAutoPass } = computeCombinedWeightedMarks({
            ownFullMarks: Number(semCfg.full_marks),
            ownWeightPercent: Number(semCfg.weight_percent),
            pairedFullMarks: fm,
            pairedWeightPercent: wp,
          });

          const savedSemPass = roundToTwoDecimals(Number(semCfg.pass_marks));
          if (
            Math.abs(savedSemPass - oldAutoPass) <= 0.6 &&
            Math.abs(newAutoPass - savedSemPass) >= 0.01
          ) {
            syncedSemesterPassCount++;
            passSyncTasks.push(
              supabase
                .from("exam_subject_config")
                .update({ pass_marks: newAutoPass })
                .eq("id", semCfg.id)
            );
          }
        }
        for (let i = 0; i < passSyncTasks.length; i += 20) {
          await Promise.all(passSyncTasks.slice(i, i + 20));
        }
      }

      isDirtyRef.current = false;
      setAllClassesPresetOpen(false);
      const syncNote =
        syncedSemesterPassCount > 0 && pairedExam
          ? ` Synced ${syncedSemesterPassCount} paired pass mark(s) on ${pairedExam.name}.`
          : "";
      toast.success(
        `Applied ${formatTwoDecimals(fm)} marks (${formatTwoDecimals(wp)}% weight) across all ${classes.length} classes (${upserts.length} subjects).${syncNote}`
      );
      onRefresh();
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "Failed to apply preset to all classes"
      );
    } finally {
      setApplyingAllClasses(false);
    }
  };

  const handleCopyFromExam = async () => {
    if (!sourceExamId || !selectedClassId || !selectedExamId) return;
    setCopyingConfig(true);
    try {
      const sourceConfigs = examConfigs.filter(
        (c) => c.exam_id === sourceExamId
      );
      if (sourceConfigs.length === 0) {
        toast.error("This exam has no saved subject marks");
        setCopyingConfig(false);
        return;
      }

      const edits: Record<string, SubjectEdit> = {};
      let matchedCount = 0;

      subjects.forEach((sub) => {
        const match = sourceConfigs.find((c) => c.subject_id === sub.id);
        if (match) {
          edits[sub.id] = buildEditFromConfigOrSubject(
            sub,
            match,
            pairedConfigBySubjectId.get(sub.id) ?? null
          );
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
          `Loaded ${matchedCount} subjects from "${sourceExamName}"`
        );
        setCopyDialogOpen(false);
      }
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "Could not copy settings"
      );
    } finally {
      setCopyingConfig(false);
    }
  };

  const handleSave = async (
    isSilent = false,
    editsOverride?: Record<string, SubjectEdit>
  ) => {
    if (saving || loadingSubjects) return;
    if (!selectedExamId || !selectedClassId) {
      toast.error("Please select both an exam and a class");
      return;
    }

    let workingEdits = editsOverride ?? configEdits;
    const pendingBaselineIds = Object.keys(fullMarksBaselineRef.current);
    if (pendingBaselineIds.length > 0) {
      for (const subId of pendingBaselineIds) {
        const baseline = fullMarksBaselineRef.current[subId];
        delete fullMarksBaselineRef.current[subId];
        workingEdits = applyBlurNormalization(
          workingEdits,
          subId,
          "full_marks",
          baseline,
          pairedConfigBySubjectId.get(subId) ?? null
        );
      }
      setConfigEdits(workingEdits);
    }

    const activeIds = Object.keys(workingEdits);
    const normalizedEdits: Record<string, SubjectEdit> = {};

    for (const subId of activeIds) {
      const edit = workingEdits[subId];
      const sub = subjects.find((s) => s.id === subId);
      const subName = sub?.name || "Subject";
      const pairedCfg = pairedConfigBySubjectId.get(subId) ?? null;
      const row = evaluateRow(
        edit,
        pairedCfg,
        showPassMarks,
        showDetailedComponents
      );

      if (row.isFmInvalid) {
        toast.error(`Full marks for "${subName}" must be greater than 0.00.`);
        return;
      }
      if (showPassMarks && row.isPmInvalid) {
        toast.error(
          `Pass marks for "${subName}" must be between 0.00 and ${formatTwoDecimals(row.combinedWeighted)}.`
        );
        return;
      }
      if (
        showDetailedComponents &&
        (row.isTmInvalid || row.isMmInvalid || row.isPrmInvalid)
      ) {
        toast.error(
          `Theory, MCQ, and Practical marks for "${subName}" cannot be negative.`
        );
        return;
      }
      if (showDetailedComponents && row.isBreakdownMismatch) {
        toast.error(
          `Theory + MCQ + Practical (${formatTwoDecimals(row.componentSum)}) must equal full marks (${formatTwoDecimals(row.fm)}) for "${subName}".`
        );
        return;
      }
      if (row.isWpInvalid) {
        toast.error(
          `Weight % for "${subName}" must be between 0.01 and 100.00.`
        );
        return;
      }

      const resolvedPassForSave = showPassMarks
        ? row.pm
        : roundToTwoDecimals(row.fm * DEFAULT_PASS_MARKS_RATIO);

      const hasValidHiddenSplit =
        !Number.isNaN(row.tm) &&
        !Number.isNaN(row.mm) &&
        !Number.isNaN(row.prm) &&
        Math.abs(roundToTwoDecimals(row.tm + row.mm + row.prm) - row.fm) < 0.005;

      const resolvedTm =
        showDetailedComponents || hasValidHiddenSplit ? row.tm : row.fm;
      const resolvedMm =
        showDetailedComponents || hasValidHiddenSplit ? row.mm : 0;
      const resolvedPrm =
        showDetailedComponents || hasValidHiddenSplit ? row.prm : 0;

      normalizedEdits[subId] = {
        full_marks: formatTwoDecimals(row.fm),
        pass_marks: formatTwoDecimals(resolvedPassForSave),
        theory_marks: formatTwoDecimals(resolvedTm),
        mcq_marks: formatTwoDecimals(resolvedMm),
        practical_marks: formatTwoDecimals(resolvedPrm),
        weight_percent: formatTwoDecimals(row.wp),
        pass_is_manual: showPassMarks
          ? Math.abs(resolvedPassForSave - row.autoPassMarks) >= 0.01
          : false,
      };
    }

    setSaving(true);
    try {
      const upserts = activeIds.map((subId) => {
        const norm = normalizedEdits[subId];
        const fm = parsePositiveDecimal(norm.full_marks);
        const pm = parseNonNegativeDecimal(norm.pass_marks, false);
        const tm = parseNonNegativeDecimal(norm.theory_marks, true);
        const mm = parseNonNegativeDecimal(norm.mcq_marks, true);
        const prm = parseNonNegativeDecimal(norm.practical_marks, true);
        const wp = parsePositiveDecimal(norm.weight_percent);
        return {
          exam_id: selectedExamId,
          subject_id: subId,
          full_marks: fm,
          pass_marks: pm,
          has_theory: tm > 0,
          has_mcq: mm > 0,
          has_practical: prm > 0,
          theory_marks: tm,
          mcq_marks: mm,
          practical_marks: prm,
          weight_percent: wp,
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
        if (upsertError) {
          const msg = upsertError.message || "";
          if (
            upsertError.code === "42703" ||
            upsertError.code === "PGRST204" ||
            msg.includes("pass_marks") ||
            msg.includes("theory_marks")
          ) {
            toast.error(
              "Apply migration 20261222000000_exam_subject_config_marks_breakdown.sql in Supabase before saving pass marks and Theory/MCQ/Practical."
            );
            return;
          }
          throw upsertError;
        }
      }

      // If saving an MCT exam, automatically re-sync paired Semester rows whose
      // pass_marks still matched the previous auto-33% (never overwrite custom pass marks).
      let syncedSemesterPassCount = 0;
      if (isMctExam && pairedExam) {
        const prevOwnBySubject = new Map(
          examConfigs
            .filter((c) => c.exam_id === selectedExamId)
            .map((c) => [c.subject_id, c])
        );
        const newOwnBySubject = new Map(
          upserts.map((u) => [u.subject_id, u])
        );
        const passSyncTasks: PromiseLike<unknown>[] = [];

        for (const sub of subjects) {
          const semCfg = pairedConfigBySubjectId.get(sub.id);
          if (!semCfg || semCfg.pass_marks == null) continue;
          const prevMct = prevOwnBySubject.get(sub.id) ?? null;
          const nextMct = newOwnBySubject.get(sub.id) ?? null;

          const { autoPassMarks: oldAutoPass } = computeCombinedWeightedMarks({
            ownFullMarks: Number(semCfg.full_marks),
            ownWeightPercent: Number(semCfg.weight_percent),
            pairedFullMarks: prevMct ? Number(prevMct.full_marks) : null,
            pairedWeightPercent: prevMct ? Number(prevMct.weight_percent) : null,
          });
          const { autoPassMarks: newAutoPass } = computeCombinedWeightedMarks({
            ownFullMarks: Number(semCfg.full_marks),
            ownWeightPercent: Number(semCfg.weight_percent),
            pairedFullMarks: nextMct ? nextMct.full_marks : null,
            pairedWeightPercent: nextMct ? nextMct.weight_percent : null,
          });

          const savedSemPass = roundToTwoDecimals(Number(semCfg.pass_marks));
          if (
            Math.abs(savedSemPass - oldAutoPass) <= 0.6 &&
            Math.abs(newAutoPass - savedSemPass) >= 0.01
          ) {
            syncedSemesterPassCount++;
            passSyncTasks.push(
              supabase
                .from("exam_subject_config")
                .update({ pass_marks: newAutoPass })
                .eq("id", semCfg.id)
            );
          }
        }

        if (passSyncTasks.length > 0) {
          await Promise.all(passSyncTasks);
        }
      }

      setConfigEdits(normalizedEdits);
      setOriginalEdits(JSON.parse(JSON.stringify(normalizedEdits)));
      isDirtyRef.current = false;
      if (syncedSemesterPassCount > 0 && pairedExam) {
        const pairedName = pairedExam.name.replace(/\bSEMESTER\b/g, "Semester");
        toast.success(
          `Subject marks saved. Auto-updated ${syncedSemesterPassCount} pass mark${syncedSemesterPassCount === 1 ? "" : "s"} on ${pairedName}.`
        );
      } else {
        toast.success(isSilent ? "Saved" : "Subject marks saved.");
      }
      onRefresh();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Could not save");
    } finally {
      setSaving(false);
    }
  };

  const handleKeyDown = (
    e: React.KeyboardEvent<HTMLInputElement>,
    subId: string,
    field: EditableField
  ) => {
    if (e.ctrlKey || e.metaKey) {
      return;
    }

    const visibleSubs = filteredActiveSubjects;
    const idx = visibleSubs.findIndex((s) => s.id === subId);
    const colIdx = activeEditableFields.indexOf(field);

    if (e.key === "Enter") {
      e.preventDefault();
      const baseline =
        field === "full_marks" ? fullMarksBaselineRef.current[subId] : undefined;
      if (field === "full_marks") {
        delete fullMarksBaselineRef.current[subId];
      }
      const nextEdits = applyBlurNormalization(
        configEdits,
        subId,
        field,
        baseline,
        pairedConfigBySubjectId.get(subId) ?? null
      );
      setConfigEdits(nextEdits);
      // Excel-style Enter advances to the next row (Shift+Enter moves up) instead of firing a full DB save per cell
      const targetRow = e.shiftKey ? visibleSubs[idx - 1] : visibleSubs[idx + 1];
      if (targetRow) {
        inputRefs.current[`${targetRow.id}-${field}`]?.focus();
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
      return;
    }
    if (
      e.key === "ArrowRight" &&
      e.currentTarget.selectionStart === e.currentTarget.value.length &&
      colIdx >= 0 &&
      colIdx < activeEditableFields.length - 1
    ) {
      e.preventDefault();
      const nextField = activeEditableFields[colIdx + 1];
      inputRefs.current[`${subId}-${nextField}`]?.focus();
      return;
    }
    if (
      e.key === "ArrowLeft" &&
      e.currentTarget.selectionStart === 0 &&
      colIdx > 0
    ) {
      e.preventDefault();
      const prevField = activeEditableFields[colIdx - 1];
      inputRefs.current[`${subId}-${prevField}`]?.focus();
      return;
    }

    const allowedKeys = [
      "Backspace",
      "Delete",
      "Tab",
      "ArrowLeft",
      "ArrowRight",
      "Home",
      "End",
      "Escape",
      ".",
    ];
    if (!allowedKeys.includes(e.key) && !/^[0-9\u09E6-\u09EF]$/.test(e.key)) {
      e.preventDefault();
    }
  };

  const activeClass = sortedClasses.find((c) => c.id === selectedClassId);

  return (
    <div
      className={cn(
        "space-y-5 w-full max-w-full min-w-0",
        isDirty && "pb-20 sm:pb-16"
      )}
    >
      {/* Class Selector & Actions */}
      <div className={cn(DASH_CARD, "p-4")}>
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 flex-wrap min-w-0">
            {!isControlled && (
              <Select value={selectedExamId} onValueChange={handleExamChange}>
                <SelectTrigger
                  aria-label="Select examination"
                  className="w-full sm:w-[220px] h-11 sm:h-10 rounded-lg border-border-strong bg-card font-medium"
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
            <div className="space-y-1 min-w-0">
              <div className="text-[13.5px] text-text-secondary">
                {showDetailedComponents
                  ? "Configuring marks, components & weighting for "
                  : "Configuring marks & weighting for "}
                <span className="font-semibold text-foreground">
                  {activeExam?.name.replace(/\bSEMESTER\b/g, "Semester") ||
                    "selected examination"}
                </span>
              </div>
              {pairedExam && (
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-text-muted">
                  <span>
                    {showPassMarks
                      ? `Paired with ${pairedExam.name.replace(/\bSEMESTER\b/g, "Semester")} — Weighted total combines both exams, and Pass marks auto-calculates at 33% of that sum (editable).`
                      : `Paired with ${pairedExam.name.replace(/\bSEMESTER\b/g, "Semester")} — Weighted total combines both exams. Pass marks are configured on ${pairedExam.name.replace(/\bSEMESTER\b/g, "Semester")}.`}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleExamChange(pairedExam.id)}
                    className="inline-flex items-center gap-1 font-semibold text-[var(--link)] hover:underline underline-offset-2 cursor-pointer shrink-0"
                  >
                    <ArrowLeftRight className="size-3.5" strokeWidth={1.75} />
                    <span>
                      Switch to{" "}
                      {pairedExam.name.replace(/\bSEMESTER\b/g, "Semester")}
                    </span>
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto lg:justify-end shrink-0">
            {sortedClasses.length > 0 && (
              <Select
                value={selectedClassId}
                onValueChange={handleClassChange}
              >
                <SelectTrigger
                  id="subject-config-class-select"
                  aria-label="Select class to configure"
                  className="w-full sm:w-[176px] h-11 sm:h-10 rounded-lg border-border-strong bg-card text-[13.5px] font-medium tabular-nums shrink-0"
                >
                  <SelectValue placeholder="Select class" />
                </SelectTrigger>
                <SelectContent>
                  {sortedClasses.map((cls) => {
                    const count = configuredCountByClass.get(cls.id);
                    return (
                      <SelectItem key={cls.id} value={cls.id}>
                        {typeof count === "number" && count > 0
                          ? `${cls.name} (${count})`
                          : cls.name}
                      </SelectItem>
                    );
                  })}
                </SelectContent>
              </Select>
            )}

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
              <DropdownMenuContent align="end" className="w-64">
                <DropdownMenuLabel>Marks &amp; weight shortcuts</DropdownMenuLabel>
                <DropdownMenuItem
                  onClick={() => {
                    setBulkMarksValue("100.00");
                    setBulkMarksDialogOpen(true);
                  }}
                >
                  <Calculator />
                  <span>Batch set full marks...</span>
                </DropdownMenuItem>
                {showPassMarks && (
                  <DropdownMenuItem
                    onClick={() => {
                      setBulkPassPctValue("33.00");
                      setBulkPassPctDialogOpen(true);
                    }}
                  >
                    <Percent />
                    <span>Batch set pass %...</span>
                  </DropdownMenuItem>
                )}
                {showDetailedComponents && (
                  <DropdownMenuItem
                    onClick={() => {
                      setBulkSplitTheoryPct("70.00");
                      setBulkSplitMcqPct("30.00");
                      setBulkSplitPracticalPct("0.00");
                      setBulkSplitDialogOpen(true);
                    }}
                  >
                    <Split />
                    <span>Batch set component split...</span>
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem
                  onClick={() => {
                    setBulkWeightValue("100.00");
                    setBulkWeightDialogOpen(true);
                  }}
                >
                  <ArrowUpDown />
                  <span>Batch set weight %...</span>
                </DropdownMenuItem>
                <DropdownMenuItem onClick={handleResetToStandardMarks}>
                  <RotateCcw />
                  <span>Reset to standard marks ({isMctExam ? "20.00" : "100.00"})</span>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuLabel>All-class automation</DropdownMenuLabel>
                <DropdownMenuItem
                  onClick={() => {
                    setAllClassesFullMarks(isMctExam ? "20.00" : "100.00");
                    setAllClassesWeight(isMctExam ? "100.00" : pairedExam ? "80.00" : "100.00");
                    setAllClassesPresetOpen(true);
                  }}
                >
                  <Wand2 />
                  <span>Apply preset to all classes...</span>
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
              <span>{saving ? "Saving..." : "Save"}</span>
            </Button>
          </div>
        </div>
      </div>

      {/* Empty State: Missing Selection */}
      {(!selectedExamId || !selectedClassId) && (
        <EmptyState
          icon={SlidersHorizontal}
          title="Select an examination and class"
          description={
            showDetailedComponents
              ? "Choose an examination and class from the dropdowns above to configure full marks, pass marks, theory, MCQ, practical, and result weights."
              : "Choose an examination and class from the dropdowns above to configure full marks, pass marks, and result weights."
          }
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

      {/* Content: Unified KPI Strip + Subject Marks Table */}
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
              aria-label="Subject marks, component breakdown, and weight configuration"
              className={cn(DASH_CARD, "overflow-hidden")}
            >
              <div className="px-5 sm:px-6 py-4 border-b border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 flex-wrap">
                  <h2 className={DASH_SECTION_TITLE}>
                    {activeClass?.name} subjects &amp; marks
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
                <>
                  {/* Mobile stacked editor */}
                  <div className="md:hidden divide-y divide-border">
                    {filteredActiveSubjects.map((sub, idx) => {
                      const edit = configEdits[sub.id];
                      if (!edit) return null;
                      const pairedCfg = pairedConfigBySubjectId.get(sub.id) ?? null;
                      const row = evaluateRow(
                        edit,
                        pairedCfg,
                        showPassMarks,
                        showDetailedComponents
                      );

                      return (
                        <div key={sub.id} className="p-4 space-y-3">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="text-[12.5px] text-text-muted tabular-nums">
                                  {idx + 1}.
                                </span>
                                <span className="font-semibold text-[14.5px] text-foreground truncate">
                                  {sub.name}
                                </span>
                                {sub.is_optional && (
                                  <Badge variant="secondary" className="text-xs">
                                    Optional
                                  </Badge>
                                )}
                              </div>
                              <p className="text-[12.5px] text-text-muted mt-0.5 tabular-nums">
                                {sub.group_name && sub.group_name !== "Common"
                                  ? sub.group_name
                                  : "Common"}{" "}
                                · {pairedExam ? "Weighted total" : "Weighted"}:{" "}
                                <span className="font-semibold text-foreground">
                                  {formatTwoDecimals(row.combinedWeighted)}
                                </span>
                                {pairedExam && row.pairedWeighted > 0 && (
                                  <span className="ml-1">
                                    ({formatTwoDecimals(row.ownWeighted)} +{" "}
                                    {formatTwoDecimals(row.pairedWeighted)})
                                  </span>
                                )}
                              </p>
                            </div>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-sm"
                              className="size-9 text-destructive hover:bg-destructive/10 hover:text-destructive shrink-0"
                              onClick={() => handleRemoveSubject(sub.id)}
                              aria-label={`Exclude ${sub.name} from this exam`}
                            >
                              <Trash2 className="size-4" strokeWidth={1.75} />
                            </Button>
                          </div>

                          <div
                            className={cn(
                              "grid gap-2",
                              !showDetailedComponents && !showPassMarks
                                ? "grid-cols-2"
                                : "grid-cols-3"
                            )}
                          >
                            <div className="space-y-1">
                              <Label htmlFor={`mobile-${sub.id}-full`} className="text-[13px] text-text-muted">
                                Full marks
                              </Label>
                              <Input
                                id={`mobile-${sub.id}-full`}
                                type="text"
                                inputMode="decimal"
                                autoComplete="off"
                                aria-label={`Full marks for ${sub.name}`}
                                value={edit.full_marks}
                                onFocus={(e) => {
                                  handleFullMarksFocus(sub.id, edit);
                                  e.target.select();
                                }}
                                onChange={(e) =>
                                  updateField(sub.id, "full_marks", e.target.value)
                                }
                                onBlur={() =>
                                  handleFieldBlur(sub.id, "full_marks")
                                }
                                onKeyDown={(e) =>
                                  handleKeyDown(e, sub.id, "full_marks")
                                }
                                className={cn(
                                  "h-10 text-center font-semibold rounded-lg border-border-strong bg-background tabular-nums text-sm",
                                  row.isFmInvalid &&
                                  "border-destructive focus-visible:ring-destructive"
                                )}
                              />
                            </div>
                            {showPassMarks && (
                              <div className="space-y-1">
                                <div className="flex items-center justify-between gap-1">
                                  <Label htmlFor={`mobile-${sub.id}-pass`} className="text-[13px] text-text-muted">
                                    Pass marks
                                  </Label>
                                  {row.isPassCustomized && (
                                    <button
                                      type="button"
                                      onClick={() => handleResetRowPassToAuto(sub.id)}
                                      className="text-xs font-medium text-[var(--link)] hover:underline underline-offset-2 cursor-pointer tabular-nums"
                                    >
                                      Auto {formatTwoDecimals(row.autoPassMarks)}
                                    </button>
                                  )}
                                </div>
                                <Input
                                  id={`mobile-${sub.id}-pass`}
                                  type="text"
                                  inputMode="decimal"
                                  autoComplete="off"
                                  aria-label={`Pass marks for ${sub.name}`}
                                  value={edit.pass_marks}
                                  onFocus={(e) => e.target.select()}
                                  onChange={(e) =>
                                    updateField(sub.id, "pass_marks", e.target.value)
                                  }
                                  onBlur={() =>
                                    handleFieldBlur(sub.id, "pass_marks")
                                  }
                                  onKeyDown={(e) =>
                                    handleKeyDown(e, sub.id, "pass_marks")
                                  }
                                  className={cn(
                                    "h-10 text-center font-semibold rounded-lg border-border-strong bg-background tabular-nums text-sm",
                                    row.isPmInvalid &&
                                    "border-destructive focus-visible:ring-destructive"
                                  )}
                                />
                              </div>
                            )}
                            <div className="space-y-1">
                              <Label htmlFor={`mobile-${sub.id}-weight`} className="text-[13px] text-text-muted">
                                Weight %
                              </Label>
                              <Input
                                id={`mobile-${sub.id}-weight`}
                                type="text"
                                inputMode="decimal"
                                autoComplete="off"
                                aria-label={`Weight percentage for ${sub.name}`}
                                value={edit.weight_percent}
                                onFocus={(e) => e.target.select()}
                                onChange={(e) =>
                                  updateField(
                                    sub.id,
                                    "weight_percent",
                                    e.target.value
                                  )
                                }
                                onBlur={() =>
                                  handleFieldBlur(sub.id, "weight_percent")
                                }
                                onKeyDown={(e) =>
                                  handleKeyDown(e, sub.id, "weight_percent")
                                }
                                className={cn(
                                  "h-10 text-center font-semibold rounded-lg border-border-strong bg-background tabular-nums text-sm",
                                  row.isWpInvalid &&
                                  "border-destructive focus-visible:ring-destructive"
                                )}
                              />
                            </div>
                            {showDetailedComponents && (
                              <>
                                <div className="space-y-1">
                                  <Label htmlFor={`mobile-${sub.id}-theory`} className="text-[13px] text-text-muted">
                                    Theory
                                  </Label>
                                  <Input
                                    id={`mobile-${sub.id}-theory`}
                                    type="text"
                                    inputMode="decimal"
                                    autoComplete="off"
                                    aria-label={`Theory marks for ${sub.name}`}
                                    value={edit.theory_marks}
                                    onFocus={(e) => e.target.select()}
                                    onChange={(e) =>
                                      updateField(
                                        sub.id,
                                        "theory_marks",
                                        e.target.value
                                      )
                                    }
                                    onBlur={() =>
                                      handleFieldBlur(sub.id, "theory_marks")
                                    }
                                    onKeyDown={(e) =>
                                      handleKeyDown(e, sub.id, "theory_marks")
                                    }
                                    className={cn(
                                      "h-10 text-center font-medium rounded-lg border-border-strong bg-background tabular-nums text-sm",
                                      (row.isTmInvalid || row.isBreakdownMismatch) &&
                                      "border-destructive focus-visible:ring-destructive"
                                    )}
                                  />
                                </div>
                                <div className="space-y-1">
                                  <Label htmlFor={`mobile-${sub.id}-mcq`} className="text-[13px] text-text-muted">
                                    MCQ
                                  </Label>
                                  <Input
                                    id={`mobile-${sub.id}-mcq`}
                                    type="text"
                                    inputMode="decimal"
                                    autoComplete="off"
                                    aria-label={`MCQ marks for ${sub.name}`}
                                    value={edit.mcq_marks}
                                    onFocus={(e) => e.target.select()}
                                    onChange={(e) =>
                                      updateField(sub.id, "mcq_marks", e.target.value)
                                    }
                                    onBlur={() =>
                                      handleFieldBlur(sub.id, "mcq_marks")
                                    }
                                    onKeyDown={(e) =>
                                      handleKeyDown(e, sub.id, "mcq_marks")
                                    }
                                    className={cn(
                                      "h-10 text-center font-medium rounded-lg border-border-strong bg-background tabular-nums text-sm",
                                      (row.isMmInvalid || row.isBreakdownMismatch) &&
                                      "border-destructive focus-visible:ring-destructive"
                                    )}
                                  />
                                </div>
                                <div className="space-y-1">
                                  <Label htmlFor={`mobile-${sub.id}-practical`} className="text-[13px] text-text-muted">
                                    Practical
                                  </Label>
                                  <Input
                                    id={`mobile-${sub.id}-practical`}
                                    type="text"
                                    inputMode="decimal"
                                    autoComplete="off"
                                    aria-label={`Practical marks for ${sub.name}`}
                                    value={edit.practical_marks}
                                    onFocus={(e) => e.target.select()}
                                    onChange={(e) =>
                                      updateField(
                                        sub.id,
                                        "practical_marks",
                                        e.target.value
                                      )
                                    }
                                    onBlur={() =>
                                      handleFieldBlur(sub.id, "practical_marks")
                                    }
                                    onKeyDown={(e) =>
                                      handleKeyDown(e, sub.id, "practical_marks")
                                    }
                                    className={cn(
                                      "h-10 text-center font-medium rounded-lg border-border-strong bg-background tabular-nums text-sm",
                                      (row.isPrmInvalid || row.isBreakdownMismatch) &&
                                      "border-destructive focus-visible:ring-destructive"
                                    )}
                                  />
                                </div>
                              </>
                            )}
                          </div>

                          {showDetailedComponents && row.isBreakdownMismatch && (
                            <div className="flex items-center justify-between gap-2 text-[12.5px] text-destructive">
                              <span className="tabular-nums">
                                Split total {formatTwoDecimals(row.componentSum)} /{" "}
                                {formatTwoDecimals(row.fm)}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleMatchBreakdown(sub.id)}
                                className="font-semibold underline underline-offset-2 cursor-pointer"
                              >
                                Match full marks
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* Desktop spreadsheet table */}
                  <div className="hidden md:block w-full max-w-full overflow-x-auto thin-scrollbar">
                    <Table variant="plain">
                      <TableHeader>
                        <TableRow className="border-b border-border-strong hover:bg-transparent">
                          <TableHead className="w-11 text-center">#</TableHead>
                          <TableHead className="min-w-[170px]">Subject</TableHead>
                          <TableHead className="text-center w-26">
                            Full marks
                          </TableHead>
                          {showPassMarks && (
                            <TableHead className="text-center w-26">
                              Pass marks
                            </TableHead>
                          )}
                          {showDetailedComponents && (
                            <>
                              <TableHead className="text-center w-24">
                                Theory
                              </TableHead>
                              <TableHead className="text-center w-24">
                                MCQ
                              </TableHead>
                              <TableHead className="text-center w-24">
                                Practical
                              </TableHead>
                            </>
                          )}
                          <TableHead className="text-center w-26">
                            Weight %
                          </TableHead>
                          <TableHead className="text-center w-32">
                            {pairedExam ? "Weighted total" : "Weighted"}
                          </TableHead>
                          <TableHead className="w-14 text-center">
                            Exclude
                          </TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {filteredActiveSubjects.map((sub, idx) => {
                          const edit = configEdits[sub.id];
                          if (!edit) return null;
                          const pairedCfg =
                            pairedConfigBySubjectId.get(sub.id) ?? null;
                          const row = evaluateRow(
                            edit,
                            pairedCfg,
                            showPassMarks,
                            showDetailedComponents
                          );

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
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="font-semibold text-[14px] text-foreground">
                                      {sub.name}
                                    </span>
                                    {sub.is_optional && (
                                      <Badge
                                        variant="secondary"
                                        className="text-xs px-1.5 py-0"
                                      >
                                        Optional
                                      </Badge>
                                    )}
                                  </div>
                                  <div className="flex items-center gap-1.5 text-[12.5px] text-text-muted flex-wrap">
                                    <span>
                                      {sub.group_name &&
                                        sub.group_name !== "Common"
                                        ? sub.group_name
                                        : "Common"}
                                    </span>
                                    {row.isPassCustomized && (
                                      <>
                                        <span aria-hidden="true">·</span>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            handleResetRowPassToAuto(sub.id)
                                          }
                                          className="text-[var(--link)] font-medium hover:underline underline-offset-2 cursor-pointer tabular-nums"
                                          title="Reset pass marks to 33% of weighted total"
                                        >
                                          Auto pass{" "}
                                          {formatTwoDecimals(row.autoPassMarks)}
                                        </button>
                                      </>
                                    )}
                                    {showDetailedComponents &&
                                      row.isBreakdownMismatch && (
                                      <>
                                        <span aria-hidden="true">·</span>
                                        <span className="text-destructive font-medium tabular-nums">
                                          Split{" "}
                                          {formatTwoDecimals(row.componentSum)} /{" "}
                                          {formatTwoDecimals(row.fm)}
                                        </span>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            handleMatchBreakdown(sub.id)
                                          }
                                          className="text-[var(--link)] font-medium hover:underline underline-offset-2 cursor-pointer"
                                        >
                                          Fix
                                        </button>
                                      </>
                                    )}
                                  </div>
                                </div>
                              </TableCell>

                              <TableCell className="p-1.5">
                                <Input
                                  ref={(el) => {
                                    inputRefs.current[`${sub.id}-full_marks`] =
                                      el;
                                  }}
                                  type="text"
                                  inputMode="decimal"
                                  autoComplete="off"
                                  aria-label={`Full marks for ${sub.name}`}
                                  value={edit.full_marks}
                                  onFocus={(e) => {
                                    handleFullMarksFocus(sub.id, edit);
                                    e.target.select();
                                  }}
                                  className={cn(
                                    "h-9 text-center min-w-[78px] font-semibold rounded-lg border-border-strong bg-background tabular-nums text-sm px-2",
                                    row.isFmInvalid &&
                                    "border-destructive focus-visible:ring-destructive"
                                  )}
                                  onChange={(e) =>
                                    updateField(
                                      sub.id,
                                      "full_marks",
                                      e.target.value
                                    )
                                  }
                                  onBlur={() =>
                                    handleFieldBlur(sub.id, "full_marks")
                                  }
                                  onKeyDown={(e) =>
                                    handleKeyDown(e, sub.id, "full_marks")
                                  }
                                />
                              </TableCell>

                              {showPassMarks && (
                                <TableCell className="p-1.5">
                                  <Input
                                    ref={(el) => {
                                      inputRefs.current[`${sub.id}-pass_marks`] =
                                        el;
                                    }}
                                    type="text"
                                    inputMode="decimal"
                                    autoComplete="off"
                                    aria-label={`Pass marks for ${sub.name}`}
                                    value={edit.pass_marks}
                                    onFocus={(e) => e.target.select()}
                                    className={cn(
                                      "h-9 text-center min-w-[78px] font-medium rounded-lg border-border-strong bg-background tabular-nums text-sm px-2",
                                      row.isPmInvalid &&
                                      "border-destructive focus-visible:ring-destructive"
                                    )}
                                    onChange={(e) =>
                                      updateField(
                                        sub.id,
                                        "pass_marks",
                                        e.target.value
                                      )
                                    }
                                    onBlur={() =>
                                      handleFieldBlur(sub.id, "pass_marks")
                                    }
                                    onKeyDown={(e) =>
                                      handleKeyDown(e, sub.id, "pass_marks")
                                    }
                                  />
                                </TableCell>
                              )}

                              {showDetailedComponents && (
                                <>
                                  <TableCell className="p-1.5">
                                    <Input
                                      ref={(el) => {
                                        inputRefs.current[
                                          `${sub.id}-theory_marks`
                                        ] = el;
                                      }}
                                      type="text"
                                      inputMode="decimal"
                                      autoComplete="off"
                                      aria-label={`Theory marks for ${sub.name}`}
                                      value={edit.theory_marks}
                                      onFocus={(e) => e.target.select()}
                                      className={cn(
                                        "h-9 text-center min-w-[72px] rounded-lg border-border-strong bg-background tabular-nums text-sm px-2",
                                        row.tm === 0 && !row.isTmInvalid
                                          ? "text-text-muted"
                                          : "font-medium text-foreground",
                                        (row.isTmInvalid ||
                                          row.isBreakdownMismatch) &&
                                        "border-destructive focus-visible:ring-destructive"
                                      )}
                                      onChange={(e) =>
                                        updateField(
                                          sub.id,
                                          "theory_marks",
                                          e.target.value
                                        )
                                      }
                                      onBlur={() =>
                                        handleFieldBlur(sub.id, "theory_marks")
                                      }
                                      onKeyDown={(e) =>
                                        handleKeyDown(e, sub.id, "theory_marks")
                                      }
                                    />
                                  </TableCell>

                                  <TableCell className="p-1.5">
                                    <Input
                                      ref={(el) => {
                                        inputRefs.current[`${sub.id}-mcq_marks`] =
                                          el;
                                      }}
                                      type="text"
                                      inputMode="decimal"
                                      autoComplete="off"
                                      aria-label={`MCQ marks for ${sub.name}`}
                                      value={edit.mcq_marks}
                                      onFocus={(e) => e.target.select()}
                                      className={cn(
                                        "h-9 text-center min-w-[72px] rounded-lg border-border-strong bg-background tabular-nums text-sm px-2",
                                        row.mm === 0 && !row.isMmInvalid
                                          ? "text-text-muted"
                                          : "font-medium text-foreground",
                                        (row.isMmInvalid ||
                                          row.isBreakdownMismatch) &&
                                        "border-destructive focus-visible:ring-destructive"
                                      )}
                                      onChange={(e) =>
                                        updateField(
                                          sub.id,
                                          "mcq_marks",
                                          e.target.value
                                        )
                                      }
                                      onBlur={() =>
                                        handleFieldBlur(sub.id, "mcq_marks")
                                      }
                                      onKeyDown={(e) =>
                                        handleKeyDown(e, sub.id, "mcq_marks")
                                      }
                                    />
                                  </TableCell>

                                  <TableCell className="p-1.5">
                                    <Input
                                      ref={(el) => {
                                        inputRefs.current[
                                          `${sub.id}-practical_marks`
                                        ] = el;
                                      }}
                                      type="text"
                                      inputMode="decimal"
                                      autoComplete="off"
                                      aria-label={`Practical marks for ${sub.name}`}
                                      value={edit.practical_marks}
                                      onFocus={(e) => e.target.select()}
                                      className={cn(
                                        "h-9 text-center min-w-[72px] rounded-lg border-border-strong bg-background tabular-nums text-sm px-2",
                                        row.prm === 0 && !row.isPrmInvalid
                                          ? "text-text-muted"
                                          : "font-medium text-foreground",
                                        (row.isPrmInvalid ||
                                          row.isBreakdownMismatch) &&
                                        "border-destructive focus-visible:ring-destructive"
                                      )}
                                      onChange={(e) =>
                                        updateField(
                                          sub.id,
                                          "practical_marks",
                                          e.target.value
                                        )
                                      }
                                      onBlur={() =>
                                        handleFieldBlur(sub.id, "practical_marks")
                                      }
                                      onKeyDown={(e) =>
                                        handleKeyDown(e, sub.id, "practical_marks")
                                      }
                                    />
                                  </TableCell>
                                </>
                              )}

                              <TableCell className="p-1.5">
                                <Input
                                  ref={(el) => {
                                    inputRefs.current[
                                      `${sub.id}-weight_percent`
                                    ] = el;
                                  }}
                                  type="text"
                                  inputMode="decimal"
                                  autoComplete="off"
                                  aria-label={`Weight percentage for ${sub.name}`}
                                  value={edit.weight_percent}
                                  onFocus={(e) => e.target.select()}
                                  className={cn(
                                    "h-9 text-center min-w-[78px] font-semibold rounded-lg border-border-strong bg-background tabular-nums text-sm px-2",
                                    row.isWpInvalid &&
                                    "border-destructive focus-visible:ring-destructive"
                                  )}
                                  onChange={(e) =>
                                    updateField(
                                      sub.id,
                                      "weight_percent",
                                      e.target.value
                                    )
                                  }
                                  onBlur={() =>
                                    handleFieldBlur(sub.id, "weight_percent")
                                  }
                                  onKeyDown={(e) =>
                                    handleKeyDown(e, sub.id, "weight_percent")
                                  }
                                />
                              </TableCell>

                              <TableCell className="text-center tabular-nums">
                                <div className="text-[14px] font-semibold text-foreground">
                                  {formatTwoDecimals(row.combinedWeighted)}
                                </div>
                                {pairedExam && row.pairedWeighted > 0 && (
                                  <div className="text-xs text-text-muted">
                                    {formatTwoDecimals(row.ownWeighted)} +{" "}
                                    {formatTwoDecimals(row.pairedWeighted)}
                                  </div>
                                )}
                              </TableCell>

                              <TableCell className="p-1.5 text-center">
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
                </>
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
              {activeClass?.name}. Pass marks and active component splits scale
              proportionally to 2 decimal places.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleApplyBulkMarks();
            }}
          >
            <div className="space-y-4 py-2">
              <div className="space-y-1.5">
                <Label htmlFor="bulk-full-marks-input" className="font-semibold">
                  Full marks value
                </Label>
                <Input
                  id="bulk-full-marks-input"
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  value={bulkMarksValue}
                  onChange={(e) => {
                    const v = normalizeBengaliDigits(e.target.value);
                    if (v === "" || /^(\d*(\.\d*)?)$/.test(v)) {
                      setBulkMarksValue(v);
                    }
                  }}
                  placeholder="100.00"
                  className="h-11 rounded-lg border-border-strong bg-background tabular-nums text-base md:text-sm"
                />
              </div>
              <div className="flex flex-wrap gap-2">
                {[100, 75, 50, 25, 20].map((preset) => (
                  <Button
                    key={preset}
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setBulkMarksValue(formatTwoDecimals(preset))}
                    className="border-border-strong tabular-nums"
                  >
                    {formatTwoDecimals(preset)} marks
                  </Button>
                ))}
              </div>
            </div>
            <DialogFooter className="gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setBulkMarksDialogOpen(false)}
                className="border-border-strong"
              >
                Cancel
              </Button>
              <Button type="submit">Apply to active subjects</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Dialog: Batch Set Pass % */}
      <Dialog
        open={bulkPassPctDialogOpen}
        onOpenChange={setBulkPassPctDialogOpen}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-[17px] font-semibold flex items-center gap-2">
              <Percent className="size-4 text-primary" strokeWidth={1.75} />
              <span>Batch set pass percentage</span>
            </DialogTitle>
            <DialogDescription className="text-[13.5px]">
              Compute pass marks for all active subjects as a percentage of each
              subject&apos;s{" "}
              {pairedExam
                ? "combined term weighted total (MCT + Semester)"
                : "weighted marks"}
              , rounded to 2 decimal places.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleApplyBulkPassPct();
            }}
          >
            <div className="space-y-4 py-2">
              <div className="space-y-1.5">
                <Label htmlFor="bulk-pass-pct-input" className="font-semibold">
                  Pass percentage (%)
                </Label>
                <Input
                  id="bulk-pass-pct-input"
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  value={bulkPassPctValue}
                  onChange={(e) => {
                    const v = normalizeBengaliDigits(e.target.value);
                    if (v === "" || /^(\d*(\.\d*)?)$/.test(v)) {
                      setBulkPassPctValue(v);
                    }
                  }}
                  placeholder="33.00"
                  className="h-11 rounded-lg border-border-strong bg-background tabular-nums text-base md:text-sm"
                />
              </div>
              <div className="flex flex-wrap gap-2">
                {[33, 33.33, 40, 50].map((preset) => (
                  <Button
                    key={preset}
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setBulkPassPctValue(formatTwoDecimals(preset))}
                    className="border-border-strong tabular-nums"
                  >
                    {formatTwoDecimals(preset)}%
                  </Button>
                ))}
              </div>
            </div>
            <DialogFooter className="gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setBulkPassPctDialogOpen(false)}
                className="border-border-strong"
              >
                Cancel
              </Button>
              <Button type="submit">Apply to active subjects</Button>
            </DialogFooter>
          </form>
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
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleApplyBulkWeight();
            }}
          >
            <div className="space-y-4 py-2">
              <div className="space-y-1.5">
                <Label htmlFor="bulk-weight-input" className="font-semibold">
                  Weight percentage (%)
                </Label>
                <Input
                  id="bulk-weight-input"
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  value={bulkWeightValue}
                  onChange={(e) => {
                    const v = normalizeBengaliDigits(e.target.value);
                    if (v === "" || /^(\d*(\.\d*)?)$/.test(v)) {
                      setBulkWeightValue(v);
                    }
                  }}
                  placeholder="100.00"
                  className="h-11 rounded-lg border-border-strong bg-background tabular-nums text-base md:text-sm"
                />
              </div>
              <div className="flex flex-wrap gap-2">
                {[100, 80, 50, 33.33, 20].map((preset) => (
                  <Button
                    key={preset}
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setBulkWeightValue(formatTwoDecimals(preset))}
                    className="border-border-strong tabular-nums"
                  >
                    {formatTwoDecimals(preset)}%
                  </Button>
                ))}
              </div>
            </div>
            <DialogFooter className="gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setBulkWeightDialogOpen(false)}
                className="border-border-strong"
              >
                Cancel
              </Button>
              <Button type="submit">Apply to active subjects</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Dialog: Batch Set Component Split */}
      <Dialog
        open={bulkSplitDialogOpen}
        onOpenChange={setBulkSplitDialogOpen}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-[17px] font-semibold flex items-center gap-2">
              <Split className="size-4 text-primary" strokeWidth={1.75} />
              <span>Batch set component split</span>
            </DialogTitle>
            <DialogDescription className="text-[13.5px]">
              Distribute each active subject&apos;s full marks into Theory, MCQ,
              and Practical percentages (must sum to 100.00%).
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleApplyBulkSplit();
            }}
          >
            <div className="space-y-4 py-2">
              <div className="flex flex-wrap gap-2">
                {[
                  { label: "Theory only (100%)", t: 100, m: 0, p: 0 },
                  { label: "Theory + MCQ (70 / 30)", t: 70, m: 30, p: 0 },
                  { label: "Theory + MCQ + Prac (50 / 25 / 25)", t: 50, m: 25, p: 25 },
                ].map((preset) => (
                  <Button
                    key={preset.label}
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setBulkSplitTheoryPct(formatTwoDecimals(preset.t));
                      setBulkSplitMcqPct(formatTwoDecimals(preset.m));
                      setBulkSplitPracticalPct(formatTwoDecimals(preset.p));
                    }}
                    className="border-border-strong tabular-nums"
                  >
                    {preset.label}
                  </Button>
                ))}
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="bulk-split-theory" className="font-semibold">
                    Theory %
                  </Label>
                  <Input
                    id="bulk-split-theory"
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    value={bulkSplitTheoryPct}
                    onChange={(e) => {
                      const v = normalizeBengaliDigits(e.target.value);
                      if (v === "" || /^(\d*(\.\d*)?)$/.test(v)) {
                        setBulkSplitTheoryPct(v);
                      }
                    }}
                    className="h-11 text-center rounded-lg border-border-strong bg-background tabular-nums text-base md:text-sm"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="bulk-split-mcq" className="font-semibold">
                    MCQ %
                  </Label>
                  <Input
                    id="bulk-split-mcq"
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    value={bulkSplitMcqPct}
                    onChange={(e) => {
                      const v = normalizeBengaliDigits(e.target.value);
                      if (v === "" || /^(\d*(\.\d*)?)$/.test(v)) {
                        setBulkSplitMcqPct(v);
                      }
                    }}
                    className="h-11 text-center rounded-lg border-border-strong bg-background tabular-nums text-base md:text-sm"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="bulk-split-practical" className="font-semibold">
                    Practical %
                  </Label>
                  <Input
                    id="bulk-split-practical"
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    value={bulkSplitPracticalPct}
                    onChange={(e) => {
                      const v = normalizeBengaliDigits(e.target.value);
                      if (v === "" || /^(\d*(\.\d*)?)$/.test(v)) {
                        setBulkSplitPracticalPct(v);
                      }
                    }}
                    className="h-11 text-center rounded-lg border-border-strong bg-background tabular-nums text-base md:text-sm"
                  />
                </div>
              </div>
            </div>
            <DialogFooter className="gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setBulkSplitDialogOpen(false)}
                className="border-border-strong"
              >
                Cancel
              </Button>
              <Button type="submit">Apply to active subjects</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Dialog: Copy from Another Exam */}
      <Dialog open={copyDialogOpen} onOpenChange={setCopyDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-[17px] font-semibold flex items-center gap-2">
              <Copy className="size-4 text-primary" strokeWidth={1.75} />
              <span>Copy from another exam</span>
            </DialogTitle>
            <DialogDescription className="text-[13.5px]">
              Copy subject marks, pass marks, Theory/MCQ/Practical split, and
              weights into{" "}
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

      {/* Dialog: Apply Preset Across All Classes */}
      <Dialog open={allClassesPresetOpen} onOpenChange={setAllClassesPresetOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-[17px] font-semibold">
              Apply marks preset to all classes
            </DialogTitle>
            <DialogDescription className="text-[13.5px]">
              Configure every subject across all {classes.length} classes for this exam in one step. Existing component ratios are scaled automatically.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={() => {
                  setAllClassesFullMarks("20.00");
                  setAllClassesWeight("100.00");
                }}
              >
                MCT (20 @ 100%)
              </Button>
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={() => {
                  setAllClassesFullMarks("25.00");
                  setAllClassesWeight("100.00");
                }}
              >
                MCT (25 @ 100%)
              </Button>
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={() => {
                  setAllClassesFullMarks("100.00");
                  setAllClassesWeight("80.00");
                }}
              >
                Semester (100 @ 80%)
              </Button>
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={() => {
                  setAllClassesFullMarks("100.00");
                  setAllClassesWeight("100.00");
                }}
              >
                Full (100 @ 100%)
              </Button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="all-cls-full" className="text-[13px] font-medium">
                  Full marks
                </Label>
                <Input
                  id="all-cls-full"
                  type="text"
                  inputMode="decimal"
                  value={allClassesFullMarks}
                  onChange={(e) => setAllClassesFullMarks(e.target.value)}
                  className="tabular-nums"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="all-cls-weight" className="text-[13px] font-medium">
                  Weight %
                </Label>
                <Input
                  id="all-cls-weight"
                  type="text"
                  inputMode="decimal"
                  value={allClassesWeight}
                  onChange={(e) => setAllClassesWeight(e.target.value)}
                  className="tabular-nums"
                />
              </div>
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setAllClassesPresetOpen(false)}
              className="border-border-strong"
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={applyingAllClasses}
              onClick={() => void handleApplyPresetToAllClasses()}
            >
              {applyingAllClasses ? "Applying to all classes..." : "Apply to all classes"}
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
        saveLabel="Save"
        resetLabel="Discard"
      />
    </div>
  );
}
