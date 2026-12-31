"use client";

import { useState, useMemo } from "react";
import { useDebounce } from "@/lib/hooks/use-debounce";
import type { GradingRule } from "@/lib/database.types";
import { ALL_DEFAULT_GRADING } from "@/lib/constants/exam-defaults";
import { generateGradingScaleTemplate } from "@/lib/exams/exam-automation";
import { cn } from "@/lib/utils";
import {
  DASH_CARD,
  DASH_SECTION_TITLE,
} from "@/components/dashboard/dashboard-chrome";
import { EmptyState } from "@/components/ui/empty-state";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogClose,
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
  Medal,
  RotateCcw,
  AlertTriangle,
  Search,
  Wand2,
} from "lucide-react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";

interface GradingTabProps {
  gradingRules: GradingRule[];
  loading: boolean;
  supabase: ReturnType<typeof import("@/lib/supabase/client").createClient>;
  onRefresh: () => void;
}

const getGradeBadgeVariant = (
  grade: string
): "success" | "default" | "info" | "secondary" | "neutral" | "warning" | "destructive" => {
  switch (grade.toUpperCase()) {
    case "A+":
      return "success";
    case "A":
      return "default";
    case "A-":
      return "info";
    case "B":
      return "secondary";
    case "C":
      return "neutral";
    case "D":
      return "warning";
    case "F":
      return "destructive";
    default:
      return "neutral";
  }
};

function hasFullScaleCoverage(rules: GradingRule[], maxMarks: number): boolean {
  if (rules.length === 0 || maxMarks <= 0) return false;
  for (const r of rules) {
    if (
      !Number.isFinite(r.min_marks) ||
      !Number.isFinite(r.max_marks) ||
      r.min_marks < 0 ||
      r.min_marks > r.max_marks ||
      r.max_marks > maxMarks
    ) {
      return false;
    }
  }
  const sorted = [...rules].sort(
    (a, b) => a.min_marks - b.min_marks || a.max_marks - b.max_marks
  );
  if (sorted[0].min_marks !== 0) return false;

  let coveredUpTo = sorted[0].max_marks;
  for (let i = 1; i < sorted.length; i++) {
    const next = sorted[i];
    if (next.min_marks <= coveredUpTo) {
      return false;
    }
    const bothIntegers =
      Number.isInteger(coveredUpTo) && Number.isInteger(next.min_marks);
    const maxAllowedStart = bothIntegers ? coveredUpTo + 1 : coveredUpTo + 0.01;
    if (next.min_marks > maxAllowedStart) {
      return false;
    }
    coveredUpTo = next.max_marks;
  }
  return Math.abs(coveredUpTo - maxMarks) < 0.001;
}

export function GradingTab({
  gradingRules,
  loading,
  supabase,
  onRefresh,
}: GradingTabProps) {
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const debouncedSearch = useDebounce(searchQuery, 300);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [scaleDialogOpen, setScaleDialogOpen] = useState(false);
  const [customScaleFullMarks, setCustomScaleFullMarks] = useState("40");
  const [generatingScale, setGeneratingScale] = useState(false);
  const [editingGrade, setEditingGrade] = useState<GradingRule | null>(null);
  const [form, setForm] = useState({
    marks_category: 100,
    min_marks: "0",
    max_marks: "100",
    grade: "",
    grade_point: "5.0",
  });
  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<"grade" | "min_marks" | "max_marks" | "grade_point", string>>
  >({});
  const [submitting, setSubmitting] = useState(false);
  const [confirmLoading, setConfirmLoading] = useState(false);

  const [confirmState, setConfirmState] = useState<{
    open: boolean;
    title: string;
    description: string;
    onConfirm: () => Promise<void> | void;
  }>({ open: false, title: "", description: "", onConfirm: () => { } });

  const dedupedGradingRules = useMemo(() => {
    const seen = new Set<string>();
    return gradingRules.filter((rule) => {
      const key = `${rule.marks_category}::${rule.grade.trim().toUpperCase()}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [gradingRules]);

  const availableCategories = useMemo(() => {
    const set = new Set<number>([100, 75, 50, 25]);
    dedupedGradingRules.forEach((r) => set.add(r.marks_category));
    return Array.from(set).sort((a, b) => b - a);
  }, [dedupedGradingRules]);

  const effectiveCategoryFilter = useMemo(() => {
    if (categoryFilter === "all") return "all";
    const num = Number(categoryFilter);
    return availableCategories.includes(num) ? categoryFilter : "all";
  }, [categoryFilter, availableCategories]);

  const categoryOptions = useMemo(() => {
    const counts = new Map<number, number>();
    for (const rule of dedupedGradingRules) {
      counts.set(
        rule.marks_category,
        (counts.get(rule.marks_category) ?? 0) + 1
      );
    }
    return [
      {
        value: "all",
        label: `All scales (${dedupedGradingRules.length})`,
      },
      ...availableCategories.map((cat) => ({
        value: cat.toString(),
        label: `${cat} marks (${counts.get(cat) ?? 0})`,
      })),
    ];
  }, [availableCategories, dedupedGradingRules]);

  const filteredRules = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    return dedupedGradingRules.filter((r) => {
      const matchesCat =
        effectiveCategoryFilter === "all"
          ? true
          : r.marks_category.toString() === effectiveCategoryFilter;
      const matchesSearch = q ? r.grade.toLowerCase().includes(q) : true;
      return matchesCat && matchesSearch;
    });
  }, [dedupedGradingRules, effectiveCategoryFilter, debouncedSearch]);

  const dialogScaleOptions = useMemo(() => {
    const set = new Set<number>([...availableCategories, 100, 75, 50, 25]);
    if (form.marks_category > 0) set.add(form.marks_category);
    return Array.from(set).sort((a, b) => b - a);
  }, [availableCategories, form.marks_category]);

  const parseFormNumbers = () => {
    const min = Number(form.min_marks.trim());
    const max = Number(form.max_marks.trim());
    const gp = Number(form.grade_point.trim());
    return { min, max, gp };
  };

  const clearFieldError = (
    ...fields: Array<"grade" | "min_marks" | "max_marks" | "grade_point">
  ) => {
    setFieldErrors((prev) => {
      if (!fields.some((f) => prev[f])) return prev;
      const next = { ...prev };
      for (const f of fields) delete next[f];
      return next;
    });
  };

  const validateForm = () => {
    const nextErrors: Partial<
      Record<"grade" | "min_marks" | "max_marks" | "grade_point", string>
    > = {};
    const trimmedGrade = form.grade.trim().toUpperCase();
    const { min, max, gp } = parseFormNumbers();

    const isSameEditingRow = (r: GradingRule) => {
      if (!editingGrade) return false;
      if (editingGrade.id) return r.id === editingGrade.id;
      return (
        r.marks_category === editingGrade.marks_category &&
        r.grade.trim().toUpperCase() === editingGrade.grade.trim().toUpperCase()
      );
    };

    if (!trimmedGrade) {
      nextErrors.grade = "Grade name is required (e.g. A+, A, B).";
    } else {
      const duplicateGrade = dedupedGradingRules.find((r) => {
        if (isSameEditingRow(r)) return false;
        return (
          r.marks_category === form.marks_category &&
          r.grade.trim().toUpperCase() === trimmedGrade
        );
      });
      if (duplicateGrade) {
        nextErrors.grade = `Grade "${trimmedGrade}" already exists in the ${form.marks_category}-mark scale.`;
      }
    }

    if (form.min_marks.trim() === "" || !Number.isFinite(min) || min < 0) {
      nextErrors.min_marks = "Minimum marks must be 0 or greater.";
    }
    if (form.max_marks.trim() === "" || !Number.isFinite(max) || max <= 0) {
      nextErrors.max_marks = "Maximum marks must be greater than 0.";
    } else if (max > form.marks_category) {
      nextErrors.max_marks = `Cannot exceed the ${form.marks_category}-mark scale limit.`;
    }

    if (!nextErrors.min_marks && !nextErrors.max_marks) {
      if (min > max) {
        nextErrors.min_marks = "Minimum marks cannot exceed maximum marks.";
      } else {
        const conflictingRule = dedupedGradingRules.find((r) => {
          if (isSameEditingRow(r)) return false;
          if (r.marks_category !== form.marks_category) return false;
          return !(max < r.min_marks || min > r.max_marks);
        });
        if (conflictingRule) {
          nextErrors.max_marks = `Range ${min}–${max} overlaps with "${conflictingRule.grade}" (${conflictingRule.min_marks}–${conflictingRule.max_marks}).`;
        }
      }
    }

    if (
      form.grade_point.trim() === "" ||
      !Number.isFinite(gp) ||
      gp < 0 ||
      gp > 5.0
    ) {
      nextErrors.grade_point = "Grade point must be between 0.00 and 5.00.";
    }

    setFieldErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleSave = async () => {
    if (!validateForm()) return;
    const { min, max, gp } = parseFormNumbers();
    setSubmitting(true);
    try {
      const payload = {
        marks_category: form.marks_category,
        min_marks: min,
        max_marks: max,
        grade: form.grade.trim().toUpperCase(),
        grade_point: gp,
      };

      if (editingGrade?.id) {
        const { error } = await supabase
          .from("grading_rules")
          .update(payload)
          .eq("id", editingGrade.id);
        if (error) throw error;
        toast.success(`Grading rule "${payload.grade}" updated`);
      } else {
        // Guard against editing/adding on un-persisted fallback defaults: seed sibling defaults first so they don't vanish!
        const hasPersistedRules = dedupedGradingRules.some((r) => Boolean(r.id));
        if (!hasPersistedRules) {
          const seededRows = ALL_DEFAULT_GRADING.filter(
            (d) =>
              !(
                d.marks_category === payload.marks_category &&
                d.grade.toUpperCase() === payload.grade
              )
          );
          const { error: seedErr } = await supabase
            .from("grading_rules")
            .insert([...seededRows, payload]);
          if (seedErr) throw seedErr;
        } else {
          const { error } = await supabase.from("grading_rules").insert(payload);
          if (error) throw error;
        }
        toast.success(
          editingGrade
            ? `Grading rule "${payload.grade}" saved`
            : `Grading rule "${payload.grade}" added`
        );
      }

      setForm({
        marks_category: 100,
        min_marks: "0",
        max_marks: "100",
        grade: "",
        grade_point: "5.0",
      });
      setEditingGrade(null);
      setDialogOpen(false);
      onRefresh();
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "Failed to save grading rule"
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = (rule: GradingRule) => {
    setConfirmState({
      open: true,
      title: `Delete grade "${rule.grade}" (${rule.marks_category} marks)?`,
      description: `This removes the ${rule.min_marks}–${rule.max_marks} mark band from result calculations.`,
      onConfirm: async () => {
        setConfirmLoading(true);
        try {
          const trimmedGrade = rule.grade.trim();
          const targetUpper = trimmedGrade.toUpperCase();
          const { data: dbMatches, error: fetchErr } = await supabase
            .from("grading_rules")
            .select("id, grade")
            .eq("marks_category", rule.marks_category);
          if (fetchErr) throw fetchErr;

          const idsToDelete = (dbMatches || [])
            .filter(
              (r) =>
                Boolean(r.id) &&
                String(r.grade ?? "")
                  .trim()
                  .toUpperCase() === targetUpper
            )
            .map((r) => r.id);

          if (idsToDelete.length > 0) {
            const { error } = await supabase
              .from("grading_rules")
              .delete()
              .in("id", idsToDelete);
            if (error) throw error;
          } else if (rule.id) {
            const { error } = await supabase
              .from("grading_rules")
              .delete()
              .eq("id", rule.id);
            if (error) throw error;
          } else {
            const { error } = await supabase
              .from("grading_rules")
              .delete()
              .eq("marks_category", rule.marks_category)
              .ilike("grade", trimmedGrade);
            if (error) throw error;
          }

          toast.success("Grading rule deleted");
          setConfirmState((prev) => ({ ...prev, open: false }));
          onRefresh();
        } catch (err: unknown) {
          toast.error(
            err instanceof Error ? err.message : "Failed to delete grading rule"
          );
        } finally {
          setConfirmLoading(false);
        }
      },
    });
  };

  const handleReset = () => {
    setConfirmState({
      open: true,
      title: "Reset grading rules to NCTB defaults?",
      description:
        "All custom grading rules will be replaced with standard 100, 75, 50, and 25-mark Bangladesh NCTB scale rules (A+: 80–100%, A: 70–79%, A-: 60–69%, B: 50–59%, C: 40–49%, D: 33–39%, F: <33%).",
      onConfirm: async () => {
        setConfirmLoading(true);
        try {
          const defaultKeySet = new Set(
            ALL_DEFAULT_GRADING.map(
              (d) => `${d.marks_category}::${d.grade.trim().toUpperCase()}`
            )
          );
          const { data: existingRows, error: fetchErr } = await supabase
            .from("grading_rules")
            .select("id, marks_category, grade");
          if (fetchErr) throw fetchErr;

          const staleIds = (existingRows || [])
            .filter(
              (r) =>
                Boolean(r.id) &&
                !defaultKeySet.has(
                  `${r.marks_category}::${String(r.grade ?? "").trim().toUpperCase()}`
                )
            )
            .map((r) => r.id);

          // Upsert default rules cleanly on (marks_category, grade) unique constraint (never hits 23505)
          const { error: upsertErr } = await supabase
            .from("grading_rules")
            .upsert(ALL_DEFAULT_GRADING, { onConflict: "marks_category,grade" });
          if (upsertErr) throw upsertErr;

          if (staleIds.length > 0) {
            const { error: deleteErr } = await supabase
              .from("grading_rules")
              .delete()
              .in("id", staleIds);
            if (deleteErr) throw deleteErr;
          }

          toast.success("Grading rules reset to NCTB defaults");
          setConfirmState((prev) => ({ ...prev, open: false }));
          onRefresh();
        } catch (err: unknown) {
          toast.error(
            err instanceof Error ? err.message : "Failed to reset grading rules"
          );
        } finally {
          setConfirmLoading(false);
        }
      },
    });
  };

  const handleGenerateCustomScale = async () => {
    const full = Number.parseInt(customScaleFullMarks, 10);
    if (!Number.isFinite(full) || full < 10 || full > 500) {
      toast.error("Enter a valid full-marks scale between 10 and 500");
      return;
    }
    const generated = generateGradingScaleTemplate(full);
    if (generated.length === 0) {
      toast.error("Could not generate grading bands for this scale");
      return;
    }
    setGeneratingScale(true);
    try {
      const generatedGradeSet = new Set(
        generated.map((g) => g.grade.trim().toUpperCase())
      );

      // If DB has no persisted rows yet, also seed non-overlapping NCTB defaults so 100/75/50/25 scales don't vanish
      const hasPersistedRules = dedupedGradingRules.some((r) => Boolean(r.id));
      const rowsToUpsert = hasPersistedRules
        ? generated
        : [
          ...ALL_DEFAULT_GRADING.filter((d) => d.marks_category !== full),
          ...generated,
        ];

      const { error: upsertErr } = await supabase
        .from("grading_rules")
        .upsert(rowsToUpsert, { onConflict: "marks_category,grade" });
      if (upsertErr) throw upsertErr;

      // Remove only obsolete grades in this marks_category not present in the generated scale
      const { data: catRows } = await supabase
        .from("grading_rules")
        .select("id, grade")
        .eq("marks_category", full);
      const obsoleteIds = (catRows || [])
        .filter(
          (r) =>
            Boolean(r.id) &&
            !generatedGradeSet.has(String(r.grade ?? "").trim().toUpperCase())
        )
        .map((r) => r.id);
      if (obsoleteIds.length > 0) {
        const { error: cleanErr } = await supabase
          .from("grading_rules")
          .delete()
          .in("id", obsoleteIds);
        if (cleanErr) throw cleanErr;
      }

      toast.success(`Generated ${generated.length}-tier NCTB grading scale for ${full} marks`);
      setScaleDialogOpen(false);
      setCategoryFilter(String(full));
      onRefresh();
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "Failed to generate custom grading scale"
      );
    } finally {
      setGeneratingScale(false);
    }
  };

  const openAdd = () => {
    const cat =
      effectiveCategoryFilter !== "all"
        ? parseInt(effectiveCategoryFilter, 10)
        : 100;
    setEditingGrade(null);
    setForm({
      marks_category: cat,
      min_marks: String(Math.round(cat * 0.8)),
      max_marks: String(cat),
      grade: "",
      grade_point: "5.0",
    });
    setFieldErrors({});
    setDialogOpen(true);
  };

  const openEdit = (rule: GradingRule) => {
    setEditingGrade(rule);
    setForm({
      marks_category: rule.marks_category,
      min_marks: String(rule.min_marks),
      max_marks: String(rule.max_marks),
      grade: rule.grade,
      grade_point: String(rule.grade_point),
    });
    setFieldErrors({});
    setDialogOpen(true);
  };

  const parsedMinNum = Number(form.min_marks);
  const parsedMaxNum = Number(form.max_marks);
  const formMinPct =
    form.marks_category > 0 && Number.isFinite(parsedMinNum)
      ? Math.round((parsedMinNum / form.marks_category) * 100)
      : 0;
  const formMaxPct =
    form.marks_category > 0 && Number.isFinite(parsedMaxNum)
      ? Math.round((parsedMaxNum / form.marks_category) * 100)
      : 0;

  return (
    <div className="space-y-5 w-full max-w-full min-w-0">
      {/* Toolbar */}
      <div
        className={cn(
          DASH_CARD,
          "p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
        )}
      >
        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 flex-1 min-w-0">
          <Select
            value={effectiveCategoryFilter}
            onValueChange={setCategoryFilter}
          >
            <SelectTrigger
              id="grading-scale-filter"
              aria-label="Filter by full marks scale"
              className="w-full sm:w-[172px] h-11 sm:h-10 rounded-lg border-border-strong bg-card text-[13.5px] font-medium tabular-nums shrink-0"
            >
              <SelectValue placeholder="All scales" />
            </SelectTrigger>
            <SelectContent>
              {categoryOptions.map((opt) => (
                <SelectItem key={opt.value} value={opt.value}>
                  {opt.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <div className="relative w-full sm:w-56">
            <Search
              className="size-4 absolute left-3 top-1/2 -translate-y-1/2 text-text-muted pointer-events-none"
              strokeWidth={1.75}
            />
            <Input
              id="grading-rules-search"
              name="grading_search"
              type="search"
              aria-label="Filter letter grades"
              placeholder="Filter grade"
              className="pl-9 h-10 rounded-lg border-border-strong bg-background text-base md:text-sm"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto sm:justify-end shrink-0">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setScaleDialogOpen(true)}
            className="flex-auto sm:flex-none min-w-fit h-10 sm:h-10 px-3 rounded-lg border-border-strong bg-card gap-1.5"
          >
            <Wand2 className="size-4 shrink-0 text-primary" strokeWidth={1.75} />
            <span>Generate scale</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleReset}
            className="flex-auto sm:flex-none min-w-fit h-10 sm:h-10 px-3 rounded-lg border-border-strong bg-card gap-1.5"
          >
            <RotateCcw className="size-4 shrink-0" strokeWidth={1.75} />
            <span>Reset NCTB defaults</span>
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={openAdd}
            className="flex-auto sm:flex-none min-w-fit h-10 sm:h-10 px-4 rounded-lg gap-1.5 font-semibold"
          >
            <Plus className="size-4 shrink-0" strokeWidth={1.75} />
            <span>Add rule</span>
          </Button>
        </div>
      </div>

      {/* Empty State */}
      {dedupedGradingRules.length === 0 && !loading ? (
        <EmptyState
          icon={Medal}
          title="No grading rules defined"
          description="Load the standard Bangladesh NCTB grading scales or add custom mark bands for GPA calculation."
          action={{
            label: "Reset NCTB defaults",
            icon: RotateCcw,
            variant: "default",
            onClick: handleReset,
          }}
          secondaryAction={{
            label: "Add rule",
            icon: Plus,
            onClick: openAdd,
          }}
        />
      ) : filteredRules.length === 0 && debouncedSearch.trim() ? (
        <EmptyState
          icon={Search}
          title="No matching letter grades"
          description={`No grading rules match "${debouncedSearch.trim()}" in this view.`}
          action={{
            label: "Clear search",
            onClick: () => setSearchQuery(""),
          }}
        />
      ) : (
        <div className="space-y-5">
          {availableCategories
            .filter((cat) =>
              effectiveCategoryFilter === "all"
                ? true
                : cat.toString() === effectiveCategoryFilter
            )
            .map((cat) => {
              const allCatRules = dedupedGradingRules
                .filter((r) => r.marks_category === cat)
                .sort((a, b) => b.min_marks - a.min_marks);
              const catRules = filteredRules
                .filter((r) => r.marks_category === cat)
                .sort((a, b) => b.min_marks - a.min_marks);

              if (catRules.length === 0 && debouncedSearch.trim()) return null;

              const completeCoverage = hasFullScaleCoverage(allCatRules, cat);

              return (
                <section
                  key={cat}
                  aria-label={`${cat} marks scale`}
                  className={cn(DASH_CARD, "overflow-hidden")}
                >
                  <div className="px-5 sm:px-6 py-4 border-b border-border flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <h2 className={DASH_SECTION_TITLE}>
                        {cat} marks scale
                      </h2>
                      <Badge variant="neutral" className="tabular-nums">
                        {catRules.length} {catRules.length === 1 ? "tier" : "tiers"}
                      </Badge>
                    </div>

                    {allCatRules.length > 0 && (
                      <Badge
                        variant={completeCoverage ? "success" : "warning"}
                        withIcon
                        className="tabular-nums"
                      >
                        {completeCoverage
                          ? `Complete (0–${cat})`
                          : "Gap in mark range"}
                      </Badge>
                    )}
                  </div>

                  {catRules.length === 0 ? (
                    <div className="py-10 px-5 text-center space-y-2">
                      <p className="text-[14px] text-text-muted">
                        No grading rules set for the {cat}-mark scale yet.
                      </p>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setEditingGrade(null);
                          setForm({
                            marks_category: cat,
                            min_marks: String(Math.round(cat * 0.8)),
                            max_marks: String(cat),
                            grade: "",
                            grade_point: "5.0",
                          });
                          setFieldErrors({});
                          setDialogOpen(true);
                        }}
                        className="border-border-strong gap-1.5"
                      >
                        <Plus className="size-3.5" strokeWidth={1.75} />
                        <span>Add {cat}M rule</span>
                      </Button>
                    </div>
                  ) : (
                    <div className="w-full max-w-full overflow-x-auto thin-scrollbar">
                      <Table variant="plain">
                        <TableHeader>
                          <TableRow className="border-b border-border-strong hover:bg-transparent">
                            <TableHead className="w-44">Marks range</TableHead>
                            <TableHead className="text-center w-28">
                              Letter grade
                            </TableHead>
                            <TableHead className="text-center w-28">
                              Grade point
                            </TableHead>
                            <TableHead className="text-center">
                              Scale span
                            </TableHead>
                            <TableHead className="text-right w-28">
                              Actions
                            </TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {catRules.map((rule) => {
                            const pctMin =
                              cat > 0
                                ? Math.max(
                                  0,
                                  Math.min(
                                    100,
                                    Math.round((rule.min_marks / cat) * 100)
                                  )
                                )
                                : 0;
                            const pctMax =
                              cat > 0
                                ? Math.max(
                                  pctMin,
                                  Math.min(
                                    100,
                                    Math.round((rule.max_marks / cat) * 100)
                                  )
                                )
                                : 0;
                            const spanWidth = Math.max(4, pctMax - pctMin);
                            const clampedLeft = Math.min(96, pctMin);

                            return (
                              <TableRow
                                key={
                                  rule.id ||
                                  `${cat}-${rule.grade}-${rule.min_marks}`
                                }
                                className="hover:bg-surface-hover transition-colors"
                              >
                                <TableCell className="tabular-nums">
                                  <div className="flex items-center gap-2">
                                    <span className="font-semibold text-foreground text-[14px]">
                                      {rule.min_marks} – {rule.max_marks}
                                    </span>
                                    <span className="text-[13px] text-text-muted">
                                      ({pctMin}%–{pctMax}%)
                                    </span>
                                  </div>
                                </TableCell>
                                <TableCell className="text-center">
                                  <Badge
                                    variant={getGradeBadgeVariant(rule.grade)}
                                    className="font-semibold px-2.5"
                                  >
                                    {rule.grade}
                                  </Badge>
                                </TableCell>
                                <TableCell className="text-center font-semibold text-[14px] text-foreground tabular-nums">
                                  {Number(rule.grade_point).toFixed(2)}
                                </TableCell>
                                <TableCell className="text-center">
                                  <div className="w-full max-w-[180px] mx-auto bg-secondary rounded-full h-2 overflow-hidden relative">
                                    <div
                                      className="h-full bg-primary rounded-full"
                                      style={{
                                        width: `${Math.min(
                                          100 - clampedLeft,
                                          spanWidth
                                        )}%`,
                                        marginLeft: `${clampedLeft}%`,
                                      }}
                                    />
                                  </div>
                                </TableCell>
                                <TableCell className="text-right">
                                  <div className="flex justify-end gap-1">
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="icon-sm"
                                      className="size-9 text-text-secondary hover:text-foreground"
                                      onClick={() => openEdit(rule)}
                                      title="Edit grading rule"
                                      aria-label={`Edit grade ${rule.grade} (${rule.marks_category} marks scale)`}
                                    >
                                      <Pencil
                                        className="size-3.5"
                                        strokeWidth={1.75}
                                      />
                                    </Button>
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="icon-sm"
                                      className="size-9 text-text-muted hover:bg-destructive/10 hover:text-destructive"
                                      onClick={() => handleDelete(rule)}
                                      title="Delete grading rule"
                                      aria-label={`Delete grade ${rule.grade} (${rule.marks_category} marks scale)`}
                                    >
                                      <Trash2
                                        className="size-3.5"
                                        strokeWidth={1.75}
                                      />
                                    </Button>
                                  </div>
                                </TableCell>
                              </TableRow>
                            );
                          })}
                        </TableBody>
                      </Table>
                    </div>
                  )}
                </section>
              );
            })}
        </div>
      )}

      {/* Dialog: Add / Edit Rule */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent aria-describedby={undefined} className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-[17px] font-semibold">
              {editingGrade ? "Edit grading rule" : "Add grading rule"}
            </DialogTitle>
          </DialogHeader>

          <form
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              void handleSave();
            }}
            className="space-y-4 py-2"
          >
            <div className="space-y-1.5">
              <Label htmlFor="grading-marks-category" className="font-semibold">
                Marks scale
              </Label>
              <Select
                value={String(form.marks_category)}
                onValueChange={(v) => {
                  const cat = parseInt(v, 10);
                  const curMin = Number(form.min_marks);
                  const curMax = Number(form.max_marks);
                  setForm({
                    ...form,
                    marks_category: cat,
                    min_marks:
                      Number.isFinite(curMin) && curMin > cat
                        ? String(Math.round(cat * 0.8))
                        : form.min_marks,
                    max_marks:
                      Number.isFinite(curMax) && curMax > cat
                        ? String(cat)
                        : form.max_marks,
                  });
                }}
              >
                <SelectTrigger
                  id="grading-marks-category"
                  className="h-11 rounded-lg border-border-strong bg-card font-medium"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {dialogScaleOptions.map((cat) => (
                    <SelectItem key={cat} value={String(cat)}>
                      {cat} full marks scale
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="grading-min-marks" className="font-semibold">
                  Min marks
                </Label>
                <Input
                  id="grading-min-marks"
                  name="min_marks"
                  type="number"
                  step="any"
                  min={0}
                  max={form.marks_category}
                  aria-invalid={Boolean(fieldErrors.min_marks)}
                  aria-describedby={
                    fieldErrors.min_marks ? "grading-min-marks-error" : undefined
                  }
                  value={form.min_marks}
                  onChange={(e) => {
                    setForm({
                      ...form,
                      min_marks: e.target.value,
                    });
                    clearFieldError("min_marks", "max_marks");
                  }}
                  className={cn(
                    "h-11 rounded-lg border-border-strong bg-background font-semibold tabular-nums text-base md:text-sm",
                    fieldErrors.min_marks && "border-destructive"
                  )}
                />
                {fieldErrors.min_marks && (
                  <p
                    id="grading-min-marks-error"
                    role="alert"
                    className="text-[12.5px] font-medium text-[var(--danger-text)]"
                  >
                    {fieldErrors.min_marks}
                  </p>
                )}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="grading-max-marks" className="font-semibold">
                  Max marks
                </Label>
                <Input
                  id="grading-max-marks"
                  name="max_marks"
                  type="number"
                  step="any"
                  min={0}
                  max={form.marks_category}
                  aria-invalid={Boolean(fieldErrors.max_marks)}
                  aria-describedby={
                    fieldErrors.max_marks ? "grading-max-marks-error" : undefined
                  }
                  value={form.max_marks}
                  onChange={(e) => {
                    setForm({
                      ...form,
                      max_marks: e.target.value,
                    });
                    clearFieldError("max_marks", "min_marks");
                  }}
                  className={cn(
                    "h-11 rounded-lg border-border-strong bg-background font-semibold tabular-nums text-base md:text-sm",
                    fieldErrors.max_marks && "border-destructive"
                  )}
                />
                {fieldErrors.max_marks && (
                  <p
                    id="grading-max-marks-error"
                    role="alert"
                    className="text-[12.5px] font-medium text-[var(--danger-text)]"
                  >
                    {fieldErrors.max_marks}
                  </p>
                )}
              </div>
            </div>

            <p className="text-[13px] text-text-muted tabular-nums">
              Percentage equivalent: {formMinPct}% – {formMaxPct}% of{" "}
              {form.marks_category} marks
            </p>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="grading-letter-grade" className="font-semibold">
                  Letter grade
                </Label>
                <Input
                  id="grading-letter-grade"
                  name="grade"
                  placeholder="A+, A, A-, B, C, D, F"
                  aria-invalid={Boolean(fieldErrors.grade)}
                  aria-describedby={
                    fieldErrors.grade ? "grading-letter-grade-error" : undefined
                  }
                  value={form.grade}
                  onChange={(e) => {
                    setForm({ ...form, grade: e.target.value.toUpperCase() });
                    clearFieldError("grade");
                  }}
                  className={cn(
                    "h-11 rounded-lg border-border-strong bg-background font-semibold text-base md:text-sm",
                    fieldErrors.grade && "border-destructive"
                  )}
                />
                {fieldErrors.grade && (
                  <p
                    id="grading-letter-grade-error"
                    role="alert"
                    className="text-[12.5px] font-medium text-[var(--danger-text)]"
                  >
                    {fieldErrors.grade}
                  </p>
                )}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="grading-grade-point" className="font-semibold">
                  Grade point (0.0–5.0)
                </Label>
                <Input
                  id="grading-grade-point"
                  name="grade_point"
                  type="number"
                  step="0.01"
                  min={0}
                  max={5.0}
                  aria-invalid={Boolean(fieldErrors.grade_point)}
                  aria-describedby={
                    fieldErrors.grade_point
                      ? "grading-grade-point-error"
                      : undefined
                  }
                  value={form.grade_point}
                  onChange={(e) => {
                    setForm({
                      ...form,
                      grade_point: e.target.value,
                    });
                    clearFieldError("grade_point");
                  }}
                  className={cn(
                    "h-11 rounded-lg border-border-strong bg-background font-semibold tabular-nums text-base md:text-sm",
                    fieldErrors.grade_point && "border-destructive"
                  )}
                />
                {fieldErrors.grade_point && (
                  <p
                    id="grading-grade-point-error"
                    role="alert"
                    className="text-[12.5px] font-medium text-[var(--danger-text)]"
                  >
                    {fieldErrors.grade_point}
                  </p>
                )}
              </div>
            </div>

            {Object.keys(fieldErrors).length > 1 && (
              <div
                role="alert"
                className="p-3 rounded-lg bg-[var(--danger-bg)] border border-[var(--danger-border)] text-[var(--danger-text)] text-[13px] font-medium flex items-start gap-2"
              >
                <AlertTriangle
                  className="size-4 shrink-0 mt-0.5"
                  strokeWidth={1.75}
                />
                <span>
                  Please fix the {Object.keys(fieldErrors).length} highlighted
                  fields above before saving.
                </span>
              </div>
            )}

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
                  : editingGrade
                    ? "Update rule"
                    : "Add rule"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Generate Custom Full-Marks Scale Dialog */}
      <Dialog open={scaleDialogOpen} onOpenChange={setScaleDialogOpen}>
        <DialogContent aria-describedby={undefined} className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle className="text-[17px] font-semibold">
              Generate custom grading scale
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="flex flex-wrap gap-1.5">
              {["20", "30", "40", "60", "80"].map((preset) => (
                <Button
                  key={preset}
                  type="button"
                  size="xs"
                  variant={customScaleFullMarks === preset ? "default" : "outline"}
                  onClick={() => setCustomScaleFullMarks(preset)}
                >
                  {preset} marks
                </Button>
              ))}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="custom-scale-full-marks" className="text-[13px] font-medium">
                Full marks
              </Label>
              <Input
                id="custom-scale-full-marks"
                type="number"
                min="10"
                max="500"
                value={customScaleFullMarks}
                onChange={(e) => setCustomScaleFullMarks(e.target.value)}
                className="tabular-nums"
              />
            </div>
          </div>
          <DialogFooter className="gap-2">
            <DialogClose asChild>
              <Button type="button" variant="outline" className="border-border-strong">
                Cancel
              </Button>
            </DialogClose>
            <Button
              type="button"
              disabled={generatingScale}
              onClick={() => void handleGenerateCustomScale()}
            >
              {generatingScale ? "Generating..." : "Generate 7 bands"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={confirmState.open}
        onOpenChange={(open) => {
          if (!confirmLoading) setConfirmState((prev) => ({ ...prev, open }));
        }}
        title={confirmState.title}
        description={confirmState.description}
        confirmLabel="Proceed"
        variant="destructive"
        loading={confirmLoading}
        onConfirm={confirmState.onConfirm}
      />
    </div>
  );
}
