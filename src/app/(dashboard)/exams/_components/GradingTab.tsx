"use client";

import { useState, useMemo } from "react";
import { useDebounce } from "@/lib/hooks/use-debounce";
import type { GradingRule } from "@/lib/database.types";
import { ALL_DEFAULT_GRADING } from "@/lib/constants/exam-defaults";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogClose, DialogDescription } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Plus, Pencil, Trash2 as Trash, Medal, RotateCcw as ArrowCounterClockwise, AlertTriangle, Search } from "lucide-react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";

interface GradingTabProps {
    gradingRules: GradingRule[];
    loading: boolean;
    supabase: ReturnType<typeof import("@/lib/supabase/client").createClient>;
    onRefresh: () => void;
}

const getGradeBadgeColor = (grade: string) => {
    switch (grade.toUpperCase()) {
        case "A+":
            return "bg-[var(--success-bg)] text-[var(--success-text)] border-[var(--success-border)]";
        case "A":
            return "bg-[var(--primary-tint)] text-[var(--accent-foreground)] border-primary/25";
        case "A-":
            return "bg-[var(--info-bg)] text-[var(--info-text)] border-[var(--info-border)]";
        case "B":
            return "bg-secondary text-secondary-foreground border-border";
        case "C":
            return "bg-[var(--neutral-bg)] text-[var(--neutral-text)] border-[var(--neutral-border)]";
        case "D":
            return "bg-[var(--warning-bg)] text-[var(--warning-text)] border-[var(--warning-border)]";
        case "F":
            return "bg-[var(--danger-bg)] text-[var(--danger-text)] border-[var(--danger-border)] font-semibold";
        default:
            return "bg-muted text-muted-foreground border-border";
    }
};

export function GradingTab({ gradingRules, loading, supabase, onRefresh }: GradingTabProps) {
    const [categoryFilter, setCategoryFilter] = useState<string>("all");
    const [searchQuery, setSearchQuery] = useState<string>("");
    const debouncedSearch = useDebounce(searchQuery, 300);
    const [dialogOpen, setDialogOpen] = useState(false);
    const [editingGrade, setEditingGrade] = useState<GradingRule | null>(null);
    const [form, setForm] = useState({
        marks_category: 100,
        min_marks: 0,
        max_marks: 100,
        grade: "",
        grade_point: 5.0,
    });
    const [formError, setFormError] = useState<string>("");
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

    // Distinct categories in the system
    const availableCategories = useMemo(() => {
        const set = new Set<number>([100, 75, 50, 25]);
        dedupedGradingRules.forEach((r) => set.add(r.marks_category));
        return Array.from(set).sort((a, b) => b - a);
    }, [dedupedGradingRules]);

    // Filtered rules
    const filteredRules = useMemo(() => {
        const q = debouncedSearch.trim().toLowerCase();
        return dedupedGradingRules.filter((r) => {
            const matchesCat =
                categoryFilter === "all" ? true : r.marks_category.toString() === categoryFilter;
            const matchesSearch = q ? r.grade.toLowerCase().includes(q) : true;
            return matchesCat && matchesSearch;
        });
    }, [dedupedGradingRules, categoryFilter, debouncedSearch]);

    // Validation logic
    const validateForm = () => {
        const trimmedGrade = form.grade.trim();
        if (!trimmedGrade) {
            setFormError("Grade name is required (e.g. A+, A, B)");
            return false;
        }
        if (form.min_marks < 0) {
            setFormError("Minimum marks cannot be negative");
            return false;
        }
        if (form.max_marks <= 0) {
            setFormError("Maximum marks must be greater than 0");
            return false;
        }
        if (form.min_marks > form.max_marks) {
            setFormError("Minimum marks cannot exceed Maximum marks");
            return false;
        }
        if (form.grade_point < 0 || form.grade_point > 5.0) {
            setFormError("Grade point must be between 0.00 and 5.00");
            return false;
        }

        // Check range overlap with existing rules in the same category
        const conflictingRule = dedupedGradingRules.find((r) => {
            if (r.id === editingGrade?.id) return false;
            if (r.marks_category !== form.marks_category) return false;
            // Overlap condition: !(max1 < min2 || min1 > max2)
            const overlap = !(form.max_marks < r.min_marks || form.min_marks > r.max_marks);
            return overlap;
        });

        if (conflictingRule) {
            setFormError(
                `Marks range [${form.min_marks} - ${form.max_marks}] overlaps with Grade "${conflictingRule.grade}" [${conflictingRule.min_marks} - ${conflictingRule.max_marks}] in the ${form.marks_category} Marks category.`
            );
            return false;
        }

        setFormError("");
        return true;
    };

    const handleSave = async () => {
        if (!validateForm()) return;
        setSubmitting(true);
        try {
            const payload = {
                marks_category: form.marks_category,
                min_marks: form.min_marks,
                max_marks: form.max_marks,
                grade: form.grade.trim().toUpperCase(),
                grade_point: form.grade_point,
            };

            if (editingGrade) {
                const { error } = await supabase
                    .from("grading_rules")
                    .update(payload)
                    .eq("id", editingGrade.id);
                if (error) throw error;
                toast.success(`Grading rule "${payload.grade}" updated`);
            } else {
                const { error } = await supabase.from("grading_rules").insert(payload);
                if (error) throw error;
                toast.success(`Grading rule "${payload.grade}" added`);
            }

            setForm({ marks_category: 100, min_marks: 0, max_marks: 100, grade: "", grade_point: 5.0 });
            setEditingGrade(null);
            setDialogOpen(false);
            onRefresh();
        } catch (err: unknown) {
            toast.error(err instanceof Error ? err.message : "Failed to save grading rule");
        } finally {
            setSubmitting(false);
        }
    };

    const handleDelete = (rule: GradingRule) => {
        setConfirmState({
            open: true,
            title: `Delete Grade "${rule.grade}" (${rule.marks_category} Marks)?`,
            description: `This will remove the [${rule.min_marks} - ${rule.max_marks}] mark range rule from calculations.`,
            onConfirm: async () => {
                setConfirmLoading(true);
                try {
                    const targetGrade = rule.grade.trim().toUpperCase();
                    const matchingIds = gradingRules
                        .filter(
                            (r) =>
                                r.marks_category === rule.marks_category &&
                                r.grade.trim().toUpperCase() === targetGrade
                        )
                        .map((r) => r.id);
                    const idsToDelete = matchingIds.length > 0 ? matchingIds : [rule.id];
                    const { error } = await supabase.from("grading_rules").delete().in("id", idsToDelete);
                    if (error) throw error;
                    toast.success("Grading rule deleted");
                    setConfirmState((prev) => ({ ...prev, open: false }));
                    onRefresh();
                } catch (err: unknown) {
                    toast.error(err instanceof Error ? err.message : "Failed to delete grading rule");
                } finally {
                    setConfirmLoading(false);
                }
            },
        });
    };

    const handleReset = () => {
        setConfirmState({
            open: true,
            title: "Reset grading rules to Bangladesh defaults?",
            description:
                "All custom grading rules will be replaced with standard 100, 75, 50, and 25-mark NCTB scale rules (A+: 80-100%, A: 70-79%, A-: 60-69%, B: 50-59%, C: 40-49%, D: 33-39%, F: <33%).",
            onConfirm: async () => {
                setConfirmLoading(true);
                try {
                    // Snapshot existing rule IDs first, insert defaults BEFORE deleting old rows
                    // so a network/RLS failure during insert never wipes out existing grading rules.
                    const previousIds = gradingRules.map((r) => r.id);
                    const { error: insertErr } = await supabase.from("grading_rules").insert(ALL_DEFAULT_GRADING);
                    if (insertErr) throw insertErr;

                    if (previousIds.length > 0) {
                        const { error: deleteErr } = await supabase
                            .from("grading_rules")
                            .delete()
                            .in("id", previousIds);
                        if (deleteErr) throw deleteErr;
                    }

                    toast.success("Grading rules reset to NCTB defaults successfully");
                    setConfirmState((prev) => ({ ...prev, open: false }));
                    onRefresh();
                } catch (err: unknown) {
                    toast.error(err instanceof Error ? err.message : "Failed to reset grading rules");
                } finally {
                    setConfirmLoading(false);
                }
            },
        });
    };

    const openAdd = () => {
        const cat = categoryFilter !== "all" ? parseInt(categoryFilter, 10) : 100;
        setEditingGrade(null);
        setForm({
            marks_category: cat,
            min_marks: Math.round(cat * 0.8),
            max_marks: cat,
            grade: "",
            grade_point: 5.0,
        });
        setFormError("");
        setDialogOpen(true);
    };

    const openEdit = (rule: GradingRule) => {
        setEditingGrade(rule);
        setForm({
            marks_category: rule.marks_category,
            min_marks: rule.min_marks,
            max_marks: rule.max_marks,
            grade: rule.grade,
            grade_point: rule.grade_point,
        });
        setFormError("");
        setDialogOpen(true);
    };

    return (
        <div className="space-y-6 w-full max-w-full min-w-0">
            {/* Top Toolbar */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-card p-3 sm:p-4 rounded-lg border border-border">
                <div className="flex items-center gap-2 flex-wrap flex-1">
                    {/* Category Filter */}
                    <div className="w-full sm:w-auto">
                        <Tabs value={categoryFilter} onValueChange={setCategoryFilter}>
                            <TabsList className="bg-muted p-1 rounded-lg h-auto sm:h-9 flex flex-wrap sm:inline-flex w-full sm:w-auto">
                                <TabsTrigger value="all" className="h-10 sm:h-7 px-3 sm:px-2.5 text-xs">
                                    All ({dedupedGradingRules.length})
                                </TabsTrigger>
                                {availableCategories.map((cat) => (
                                    <TabsTrigger key={cat} value={cat.toString()} className="h-10 sm:h-7 px-3 sm:px-2.5 text-xs">
                                        {cat}M
                                    </TabsTrigger>
                                ))}
                            </TabsList>
                        </Tabs>
                    </div>

                    {/* Search */}
                    <div className="relative w-full sm:w-48">
                        <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
                        <Input id="grading-rules-search" name="grading_search" type="search" aria-label="Filter grades" placeholder="Filter grade..." className="pl-8 h-10 sm:h-9 text-xs" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)}
                        />
                    </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto justify-end sm:self-center">
                    <Button variant="outline" size="sm" onClick={handleReset} className="h-10 sm:h-8 flex-1 sm:flex-none">
                        <ArrowCounterClockwise size={14} className="mr-1.5" />
                        Reset Defaults
                    </Button>
                    <Button size="sm" onClick={openAdd} className="h-10 sm:h-8 flex-1 sm:flex-none">
                        <Plus size={15} className="mr-1" />
                        Add Rule
                    </Button>
                </div>
            </div>

            {/* Empty State */}
            {dedupedGradingRules.length === 0 && !loading ? (
                <Card className="bg-transparent rounded-lg border-2 border-dashed border-border shadow-none">
                    <CardContent className="flex flex-col items-center justify-center py-12 text-center space-y-3">
                        <Medal size={32} strokeWidth={1.2} className="text-text-muted" />
                        <h3 className="font-semibold text-base text-foreground">No grading rules defined</h3>
                        <p className="text-xs text-muted-foreground max-w-sm">
                            Click &quot;Reset Defaults&quot; to load standard Bangladesh NCTB grading scales or &quot;Add Rule&quot; to create custom ranges.
                        </p>
                    </CardContent>
                </Card>
            ) : (
                <div className="space-y-4">
                    {availableCategories
                        .filter((cat) => (categoryFilter === "all" ? true : cat.toString() === categoryFilter))
                        .map((cat) => {
                            const catRules = filteredRules
                                .filter((r) => r.marks_category === cat)
                                .sort((a, b) => b.min_marks - a.min_marks);

                            if (catRules.length === 0 && debouncedSearch.trim()) return null;

                            return (
                                <Card key={cat} className="bg-card rounded-lg border-border shadow-none overflow-hidden">
                                    <CardHeader className="py-3 px-4 bg-muted/20 border-b border-border flex flex-row items-center justify-between">
                                        <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-2">
                                            <Medal size={14} className="text-primary" />
                                            <span>{cat} Marks Scale Rules</span>
                                        </CardTitle>
                                        <Badge variant="secondary" className="text-[10px] font-semibold ">
                                            {catRules.length} Tiers
                                        </Badge>
                                    </CardHeader>
                                    <CardContent className="p-0">
                                        <div className="w-full max-w-full overflow-x-auto">
                                            <Table variant="plain">
                                                <TableHeader>
                                                    <TableRow className="bg-muted/30 hover:bg-muted/30">
                                                        <TableHead className=" w-40">Score Range</TableHead>
                                                        <TableHead className="text-center w-28">Letter Grade</TableHead>
                                                        <TableHead className="text-center w-28">Grade Point (GPA)</TableHead>
                                                        <TableHead className="text-center ">Scale Proportion</TableHead>
                                                        <TableHead className="text-right w-24">Actions</TableHead>
                                                    </TableRow>
                                                </TableHeader>
                                                <TableBody>
                                                    {catRules.map((rule) => {
                                                        const pctMin = Math.round((rule.min_marks / cat) * 100);
                                                        const pctMax = Math.round((rule.max_marks / cat) * 100);
                                                        return (
                                                            <TableRow key={rule.id || `${cat}-${rule.grade}-${rule.min_marks}`} className="hover:bg-muted/40 transition-colors">
                                                                <TableCell className="font-bold text-xs">
                                                                    <div className="flex items-center gap-2">
                                                                        <span className="tabular-nums font-semibold text-foreground text-sm">
                                                                            {rule.min_marks} - {rule.max_marks}
                                                                        </span>
                                                                        <span className="text-[10px] text-muted-foreground">
                                                                            ({pctMin}% - {pctMax}%)
                                                                        </span>
                                                                    </div>
                                                                </TableCell>
                                                                <TableCell className="text-center">
                                                                    <Badge variant="outline" className={`text-xs font-semibold px-2 py-0.5 ${getGradeBadgeColor(rule.grade)}`} >
                                                                        {rule.grade}
                                                                    </Badge>
                                                                </TableCell>
                                                                <TableCell className="text-center font-bold text-sm text-foreground tabular-nums">
                                                                    {Number(rule.grade_point).toFixed(2)}
                                                                </TableCell>
                                                                <TableCell className="text-center">
                                                                    <div className="w-full max-w-[160px] mx-auto bg-muted rounded-full h-2 overflow-hidden">
                                                                        <div
                                                                            className="h-full bg-primary/70 rounded-full"
                                                                            style={{
                                                                                width: `${Math.min(
                                                                                    100,
                                                                                    Math.max(5, pctMax - pctMin + 5)
                                                                                )}%`,
                                                                                marginLeft: `${pctMin}%`,
                                                                            }}
                                                                        />
                                                                    </div>
                                                                </TableCell>
                                                                <TableCell className="text-right">
                                                                    <div className="flex justify-end gap-1">
                                                                        <Button
                                                                            type="button"
                                                                            variant="ghost"
                                                                            size="icon"
                                                                            className="h-10 w-10 sm:h-8 sm:w-8 rounded-md text-muted-foreground hover:text-foreground"
                                                                            onClick={() => openEdit(rule)}
                                                                            title="Edit grading rule"
                                                                            aria-label={`Edit grade ${rule.grade} (${rule.marks_category} marks scale)`}
                                                                        >
                                                                            <Pencil size={13} />
                                                                        </Button>
                                                                        <Button
                                                                            type="button"
                                                                            variant="ghost"
                                                                            size="icon"
                                                                            className="h-10 w-10 sm:h-8 sm:w-8 rounded-md text-destructive hover:bg-destructive/10 hover:text-destructive active:bg-destructive/20"
                                                                            onClick={() => handleDelete(rule)}
                                                                            title="Delete grading rule"
                                                                            aria-label={`Delete grade ${rule.grade} (${rule.marks_category} marks scale)`}
                                                                        >
                                                                            <Trash size={13} />
                                                                        </Button>
                                                                    </div>
                                                                </TableCell>
                                                            </TableRow>
                                                        );
                                                    })}
                                                </TableBody>
                                            </Table>
                                        </div>
                                    </CardContent>
                                </Card>
                            );
                        })}
                </div>
            )}

            {/* Dialog: Add / Edit Rule */}
            <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
                <DialogContent className="sm:max-w-md ">
                    <DialogHeader>
                        <DialogTitle className="text-base font-bold flex items-center gap-2">
                            <Medal size={18} className="text-primary" />
                            {editingGrade ? "Edit Grading Rule" : "Add Grading Rule"}
                        </DialogTitle>
                        <DialogDescription className="text-xs">
                            Define mark range boundaries, letter grade, and grade points for GPA calculation.
                        </DialogDescription>
                    </DialogHeader>

                    <form
                        onSubmit={(e) => {
                            e.preventDefault();
                            handleSave();
                        }}
                        className="space-y-4 py-2"
                    >
                        <div className="space-y-1.5">
                            <Label htmlFor="grading-marks-category" className="text-xs font-semibold">Marks Category</Label>
                            <Select
                                value={String(form.marks_category)}
                                onValueChange={(v) => {
                                    const cat = parseInt(v, 10);
                                    setForm({
                                        ...form,
                                        marks_category: cat,
                                        min_marks: form.min_marks > cat ? Math.round(cat * 0.8) : form.min_marks,
                                        max_marks: form.max_marks > cat ? cat : form.max_marks,
                                    });
                                }}
                            >
                                <SelectTrigger id="grading-marks-category" className="h-9 bg-muted/40 font-medium text-xs">
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="100" className="text-xs">100 Full Marks Scale</SelectItem>
                                    <SelectItem value="75" className="text-xs">75 Full Marks Scale</SelectItem>
                                    <SelectItem value="50" className="text-xs">50 Full Marks Scale</SelectItem>
                                    <SelectItem value="25" className="text-xs">25 Full Marks Scale</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                            <div className="space-y-1.5">
                                <Label htmlFor="grading-min-marks" className="text-xs font-semibold">Min Marks</Label>
                                <Input id="grading-min-marks" name="min_marks" type="number" min={0} max={form.marks_category} value={form.min_marks} onChange={(e) => {
                                    setForm({ ...form, min_marks: parseFloat(e.target.value) || 0 });
                                    if (formError) setFormError("");
                                }}
                                    className="h-9 text-xs font-medium"
                                />
                            </div>
                            <div className="space-y-1.5">
                                <Label htmlFor="grading-max-marks" className="text-xs font-semibold">Max Marks</Label>
                                <Input id="grading-max-marks" name="max_marks" type="number" min={0} max={form.marks_category} value={form.max_marks} onChange={(e) => {
                                    setForm({ ...form, max_marks: parseFloat(e.target.value) || 0 });
                                    if (formError) setFormError("");
                                }}
                                    className="h-9 text-xs font-medium"
                                />
                            </div>
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                            <div className="space-y-1.5">
                                <Label htmlFor="grading-letter-grade" className="text-xs font-semibold">Letter Grade</Label>
                                <Input id="grading-letter-grade" name="grade" placeholder="A+, A, A-, B, C, D, F" value={form.grade} onChange={(e) => {
                                    setForm({ ...form, grade: e.target.value.toUpperCase() });
                                    if (formError) setFormError("");
                                }}
                                    className="h-9 text-xs font-semibold uppercase"
                                />
                            </div>
                            <div className="space-y-1.5">
                                <Label htmlFor="grading-grade-point" className="text-xs font-semibold">Grade Point (0.0 - 5.0)</Label>
                                <Input id="grading-grade-point" name="grade_point" type="number" step="0.01" min={0} max={5.0} value={form.grade_point} onChange={(e) => {
                                    setForm({ ...form, grade_point: parseFloat(e.target.value) || 0 });
                                    if (formError) setFormError("");
                                }}
                                    className="h-9 text-xs font-mono font-semibold"
                                />
                            </div>
                        </div>

                        {formError && (
                            <div className="p-3 rounded-md bg-destructive/10 border border-destructive/20 text-destructive text-xs font-semibold flex items-start gap-2">
                                <AlertTriangle size={14} className="shrink-0 mt-0.5" />
                                <span>{formError}</span>
                            </div>
                        )}

                        <DialogFooter className="gap-2 pt-2">
                            <DialogClose asChild>
                                <Button type="button" variant="outline" className="rounded-md text-xs " >
                                    Cancel
                                </Button>
                            </DialogClose>
                            <Button type="submit" disabled={submitting} className="rounded-md text-xs bg-primary text-primary-foreground hover:bg-primary/90" >
                                {submitting ? "Saving..." : editingGrade ? "Update Rule" : "Add Rule"}
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>

            {/* Confirm Dialog */}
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
