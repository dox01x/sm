"use client";

import { useEffect, useState, useCallback, useMemo } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import type { Class, Subject } from "@/lib/database.types";
import { getCachedClasses, getCachedSubjects, invalidateMasterCache } from "@/lib/cache/master-data-cache";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
    Dialog,
    DialogContent,
    DialogDescription,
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
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@/components/ui/table";
import { Plus, Pencil, Trash2 as Trash, BookOpen, Layers } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";

const defaultSubject = {
    name: "",
    full_marks: 100,
    pass_marks: 33,
    has_theory: true,
    has_mcq: false,
    has_practical: false,
    theory_marks: 100,
    mcq_marks: 0,
    practical_marks: 0,
    is_optional: false,
    group_name: "Common",
};

export default function SubjectsPage() {
    const [classes, setClasses] = useState<Class[]>([]);
    const [subjects, setSubjects] = useState<Subject[]>([]);
    const [selectedClass, setSelectedClass] = useState<string>("");
    const [loading, setLoading] = useState(true);
    const [dialogOpen, setDialogOpen] = useState(false);
    const [editingSubject, setEditingSubject] = useState<Subject | null>(null);
    const [form, setForm] = useState(defaultSubject);
    const [saving, setSaving] = useState(false);
    const [confirmState, setConfirmState] = useState<{ open: boolean; title: string; description: string; onConfirm: () => void }>({ open: false, title: "", description: "", onConfirm: () => { } });
    const supabase = useMemo(() => createClient(), []);

    const fetchClasses = useCallback(async () => {
        try {
            const classData = await getCachedClasses();
            const list = classData || [];
            setClasses(list);
            if (list.length > 0) {
                setSelectedClass((prev) => prev || list[0].id);
            } else {
                setLoading(false);
            }
        } catch {
            setLoading(false);
            toast.error("Failed to load classes");
        }
    }, []);

    const fetchSubjects = useCallback(async () => {
        if (!selectedClass) return;
        setLoading(true);
        try {
            const data = await getCachedSubjects(selectedClass);
            setSubjects(data || []);
        } catch {
            toast.error("Failed to load subjects");
        } finally {
            setLoading(false);
        }
    }, [selectedClass]);

    useEffect(() => {
        fetchClasses();
    }, [fetchClasses]);

    useEffect(() => {
        fetchSubjects();
    }, [fetchSubjects]);

    const handleSave = async () => {
        if (!selectedClass) {
            toast.error("Please select a class first");
            return;
        }
        if (!form.name.trim()) {
            toast.error("Please enter a subject name");
            return;
        }
        if (form.full_marks <= 0) {
            toast.error("Full marks must be greater than zero");
            return;
        }
        if (form.pass_marks < 0 || form.pass_marks > form.full_marks) {
            toast.error("Pass marks cannot exceed full marks");
            return;
        }
        if (
            (form.has_theory && form.theory_marks < 0) ||
            (form.has_mcq && form.mcq_marks < 0) ||
            (form.has_practical && form.practical_marks < 0)
        ) {
            toast.error("Component marks cannot be negative");
            return;
        }

        // Validate mark totals
        const totalParts =
            (form.has_theory ? form.theory_marks : 0) +
            (form.has_mcq ? form.mcq_marks : 0) +
            (form.has_practical ? form.practical_marks : 0);

        if (totalParts !== form.full_marks) {
            toast.error(
                `Mark breakdown sum (${totalParts}) must equal full marks (${form.full_marks})`
            );
            return;
        }

        if (saving) return;
        setSaving(true);
        try {
            const payload = {
                class_id: selectedClass,
                name: form.name.trim(),
                full_marks: form.full_marks,
                pass_marks: form.pass_marks,
                has_theory: form.has_theory,
                has_mcq: form.has_mcq,
                has_practical: form.has_practical,
                theory_marks: form.has_theory ? form.theory_marks : 0,
                mcq_marks: form.has_mcq ? form.mcq_marks : 0,
                practical_marks: form.has_practical ? form.practical_marks : 0,
                is_optional: form.is_optional,
                group_name: form.group_name === "Common" ? null : form.group_name,
            };

            if (editingSubject) {
                const { error } = await supabase
                    .from("subjects")
                    .update(payload)
                    .eq("id", editingSubject.id);
                if (error) throw error;
                invalidateMasterCache("subjects");
                toast.success("Subject updated");
            } else {
                const { error } = await supabase.from("subjects").insert(payload);
                if (error) throw error;
                invalidateMasterCache("subjects");
                toast.success(`Subject "${form.name.trim()}" created`);
            }

            setForm(defaultSubject);
            setEditingSubject(null);
            setDialogOpen(false);
            fetchSubjects();
        } catch (err: unknown) {
            toast.error(err instanceof Error ? err.message : "Failed to save subject");
        } finally {
            setSaving(false);
        }
    };

    const handleDelete = (subject: Subject) => {
        setConfirmState({
            open: true,
            title: `Delete "${subject.name}"?`,
            description: "This will remove this subject and all associated student marks. This cannot be undone.",
            onConfirm: async () => {
                try {
                    const { error } = await supabase.from("subjects").delete().eq("id", subject.id);
                    if (error) throw error;
                    invalidateMasterCache("subjects");
                    toast.success(`Subject "${subject.name}" deleted`);
                    fetchSubjects();
                } catch (err: unknown) {
                    toast.error(err instanceof Error ? err.message : "Failed to delete subject");
                }
                setConfirmState(prev => ({ ...prev, open: false }));
            },
        });
    };

    const openEdit = (s: Subject) => {
        setEditingSubject(s);
        setForm({
            name: s.name,
            full_marks: s.full_marks,
            pass_marks: s.pass_marks,
            has_theory: s.has_theory,
            has_mcq: s.has_mcq,
            has_practical: s.has_practical,
            theory_marks: s.theory_marks,
            mcq_marks: s.mcq_marks,
            practical_marks: s.practical_marks,
            is_optional: s.is_optional || false,
            group_name: s.group_name || "Common",
        });
        setDialogOpen(true);
    };

    const totalCalculated =
        (form.has_theory ? form.theory_marks : 0) +
        (form.has_mcq ? form.mcq_marks : 0) +
        (form.has_practical ? form.practical_marks : 0);

    return (<>
        <div className="space-y-6">
            <PageHeader
                icon={BookOpen}
                title="Subjects"
                actions={
                    <Button onClick={() => {
                        setEditingSubject(null);
                        setForm(defaultSubject);
                        setDialogOpen(true);
                    }}
                        disabled={!selectedClass}
                        className="gap-2"
                    >
                        <Plus size={16} strokeWidth={2} />
                        Add Subject
                    </Button>
                }
            />

            {/* Class Funnel Selector */}
            <div className="bg-card rounded-xl border border-border p-4 sm:p-5 flex items-center justify-between gap-4 flex-wrap">
                <div className="flex items-center gap-2.5 min-w-0">
                    <Layers size={18} className="text-muted-foreground shrink-0" strokeWidth={1.5} />
                    <span className="text-xs font-semibold text-muted-foreground">Class</span>
                </div>

                <div className="w-full sm:w-64">
                    <Select value={selectedClass} onValueChange={setSelectedClass}>
                        <SelectTrigger className="w-full text-sm">
                            <SelectValue placeholder="Choose class" />
                        </SelectTrigger>
                        <SelectContent>
                            {classes.map((c) => (
                                <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                </div>
            </div>

            {/* Subject Modal Dialog */}
            <Dialog open={dialogOpen} onOpenChange={(open) => {
                setDialogOpen(open);
                if (!open) { setEditingSubject(null); setForm(defaultSubject); }
                if (open) setTimeout(() => document.getElementById("subject-name")?.focus(), 100);
            }}>
                <DialogContent className="max-w-lg">
                    <DialogHeader>
                        <DialogTitle>{editingSubject ? "Edit Subject" : "Add Subject"}</DialogTitle>
                        <DialogDescription className="sr-only">
                            Configure subject details, marks distribution, and class assignment.
                        </DialogDescription>
                    </DialogHeader>
                    <form onSubmit={(e) => { e.preventDefault(); handleSave(); }}>
                        <div className="space-y-4 py-2">
                            <div className="space-y-1.5">
                                <Label htmlFor="subject-class">Class</Label>
                                <Select
                                    value={selectedClass}
                                    onValueChange={setSelectedClass}
                                    disabled={Boolean(editingSubject)}
                                >
                                    <SelectTrigger id="subject-class">
                                        <SelectValue placeholder="Choose class" />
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
                                <Label htmlFor="subject-name">Subject Name *</Label>
                                <Input id="subject-name" placeholder="e.g., Mathematics, General Science" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })}
                                    required
                                />
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div className="space-y-1.5">
                                    <Label htmlFor="group-name">Group</Label>
                                    <Select value={form.group_name} onValueChange={(v) => setForm({ ...form, group_name: v })}>
                                        <SelectTrigger id="group-name">
                                            <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="Common">Common (All Groups)</SelectItem>
                                            <SelectItem value="Science">Science</SelectItem>
                                            <SelectItem value="Arts">Arts</SelectItem>
                                            <SelectItem value="Commerce">Commerce</SelectItem>
                                        </SelectContent>
                                    </Select>
                                </div>
                                <div className="space-y-1.5">
                                    <Label htmlFor="optional-switch">Subject Type</Label>
                                    <div className="flex h-[44px] items-center justify-between px-3 rounded-[var(--r-md)] border border-border-strong bg-card">
                                        <Label htmlFor="optional-switch" className="font-medium cursor-pointer text-foreground">
                                            Optional Subject
                                        </Label>
                                        <Switch
                                            id="optional-switch"
                                            checked={form.is_optional}
                                            onCheckedChange={(c) => setForm({ ...form, is_optional: c })}
                                        />
                                    </div>
                                </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div className="space-y-1.5">
                                    <Label htmlFor="full-marks">Full Marks *</Label>
                                    <Input id="full-marks" type="number" value={form.full_marks} onChange={(e) => setForm({ ...form, full_marks: parseInt(e.target.value) || 0 })}
                                        required
                                    />
                                </div>
                                <div className="space-y-1.5">
                                    <Label htmlFor="pass-marks">Pass Marks *</Label>
                                    <Input id="pass-marks" type="number" value={form.pass_marks} onChange={(e) => setForm({ ...form, pass_marks: parseInt(e.target.value) || 0 })}
                                        required
                                    />
                                </div>
                            </div>

                            {/* Mark Breakdown */}
                            <div className="space-y-3 pt-2">
                                <div className="flex items-center justify-between">
                                    <Label className="font-semibold text-foreground">Mark Breakdown</Label>
                                    <span
                                        className={`tabular-nums text-xs font-semibold ${totalCalculated === form.full_marks ?"text-[var(--success-text)]" :"text-destructive"}`}
                                    >
                                        Total: {totalCalculated} / {form.full_marks}
                                    </span>
                                </div>

                                <div className="space-y-2 rounded-lg p-3 bg-surface-sunken">
                                    <div className="flex items-center justify-between p-2 rounded-xl bg-card border border-border">
                                        <div className="flex items-center gap-2.5">
                                            <Switch
                                                checked={form.has_theory}
                                                onCheckedChange={(c) => setForm({ ...form, has_theory: c })}
                                            />
                                            <span className="text-xs font-medium text-foreground">Theory Written</span>
                                        </div>
                                        {form.has_theory && (
                                            <Input type="number" className="w-20 h-8 text-center text-xs font-semibold" value={form.theory_marks} onChange={(e) => setForm({ ...form, theory_marks: parseInt(e.target.value) || 0 })}
                                            />
                                        )}
                                    </div>

                                    <div className="flex items-center justify-between p-2 rounded-xl bg-card border border-border">
                                        <div className="flex items-center gap-2.5">
                                            <Switch
                                                checked={form.has_mcq}
                                                onCheckedChange={(c) => setForm({ ...form, has_mcq: c })}
                                            />
                                            <span className="text-xs font-medium text-foreground">MCQ (Objective)</span>
                                        </div>
                                        {form.has_mcq && (
                                            <Input type="number" className="w-20 h-8 text-center text-xs font-semibold" value={form.mcq_marks} onChange={(e) => setForm({ ...form, mcq_marks: parseInt(e.target.value) || 0 })}
                                            />
                                        )}
                                    </div>

                                    <div className="flex items-center justify-between p-2 rounded-xl bg-card border border-border">
                                        <div className="flex items-center gap-2.5">
                                            <Switch
                                                checked={form.has_practical}
                                                onCheckedChange={(c) => setForm({ ...form, has_practical: c })}
                                            />
                                            <span className="text-xs font-medium text-foreground">Practical</span>
                                        </div>
                                        {form.has_practical && (
                                            <Input type="number" className="w-20 h-8 text-center text-xs font-semibold" value={form.practical_marks} onChange={(e) => setForm({ ...form, practical_marks: parseInt(e.target.value) || 0 })}
                                            />
                                        )}
                                    </div>
                                </div>
                            </div>
                        </div>

                        <DialogFooter>
                            <DialogClose asChild>
                                <Button type="button" variant="outline" disabled={saving}>Cancel</Button>
                            </DialogClose>
                            <Button type="submit" disabled={saving}>
                                {saving ? "Saving..." : editingSubject ? "Save Changes" : "Add Subject"}
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>

            {/* Subject Mobile Cards + Desktop Table */}
            {selectedClass && subjects.length > 0 && (
                <div className="rounded-xl border border-border bg-card overflow-hidden">
                    <div className="md:hidden divide-y divide-border">
                        {subjects.map((subject) => (
                            <div key={subject.id} className="p-4 space-y-2.5">
                                <div className="flex items-start justify-between gap-3">
                                    <div className="min-w-0">
                                        <p className="text-[15px] font-medium text-foreground truncate">
                                            {subject.name}
                                        </p>
                                        <p className="text-[13px] text-muted-foreground mt-0.5">
                                            {subject.group_name || "Common"}
                                            {subject.is_optional ? " · Optional" : ""}
                                        </p>
                                    </div>
                                    <div className="flex items-center gap-1 shrink-0">
                                        <Button
                                            variant="ghost"
                                            size="icon-sm"
                                            onClick={() => openEdit(subject)}
                                            aria-label={`Edit ${subject.name}`}
                                        >
                                            <Pencil className="size-4 text-muted-foreground" strokeWidth={1.75} />
                                        </Button>
                                        <Button
                                            variant="ghost"
                                            size="icon-sm"
                                            className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                                            onClick={() => handleDelete(subject)}
                                            aria-label={`Delete ${subject.name}`}
                                        >
                                            <Trash size={16} strokeWidth={1.75} />
                                        </Button>
                                    </div>
                                </div>
                                <div className="grid grid-cols-3 gap-2 pt-2 border-t border-border text-[13px] tabular-nums">
                                    <div>
                                        <span className="text-muted-foreground block">Full</span>
                                        <span className="font-medium text-foreground">{subject.full_marks}</span>
                                    </div>
                                    <div>
                                        <span className="text-muted-foreground block">Pass</span>
                                        <span className="font-medium text-foreground">{subject.pass_marks}</span>
                                    </div>
                                    <div>
                                        <span className="text-muted-foreground block">Split</span>
                                        <span className="font-medium text-foreground">
                                            {[
                                                subject.has_theory ? `T:${subject.theory_marks}` : null,
                                                subject.has_mcq ? `M:${subject.mcq_marks}` : null,
                                                subject.has_practical ? `P:${subject.practical_marks}` : null,
                                            ].filter(Boolean).join(" ") || "—"}
                                        </span>
                                    </div>
                                </div>
                            </div>
                        ))}
                    </div>
                    <div className="hidden md:block">
                    <Table containerClassName="border-0 rounded-none bg-transparent">
                        <TableHeader>
                            <TableRow className="h-[44px] bg-[var(--surface-sunken)] border-b border-border">
                                <TableHead>Subject Name</TableHead>
                                <TableHead className="text-center">Full Marks</TableHead>
                                <TableHead className="text-center">Pass Marks</TableHead>
                                <TableHead className="text-center">Theory</TableHead>
                                <TableHead className="text-center">MCQ</TableHead>
                                <TableHead className="text-center">Practical</TableHead>
                                <TableHead className="text-right">Actions</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {subjects.map((subject) => (
                                <TableRow key={subject.id} className="h-[48px] hover:bg-[var(--surface-hover)] border-b border-border transition-colors">
                                    <TableCell className="font-semibold text-foreground">
                                        <div className="flex items-center gap-2 flex-wrap">
                                            <span>{subject.name}</span>
                                            {subject.group_name && (
                                                <span className="text-xs font-medium text-muted-foreground">
                                                    ({subject.group_name})
                                                </span>
                                            )}
                                            {subject.is_optional && (
                                                <span className="text-xs text-muted-foreground font-normal">
                                                    • Optional
                                                </span>
                                            )}
                                        </div>
                                    </TableCell>
                                    <TableCell className="text-center font-semibold text-foreground tabular-nums">
                                        {subject.full_marks}
                                    </TableCell>
                                    <TableCell className="text-center font-medium text-muted-foreground tabular-nums">
                                        {subject.pass_marks}
                                    </TableCell>
                                    <TableCell className="text-center">
                                        {subject.has_theory ? (
                                            <span className="font-semibold tabular-nums text-foreground">
                                                {subject.theory_marks}
                                            </span>
                                        ) : (
                                            <span className="text-muted-foreground/40">—</span>
                                        )}
                                    </TableCell>
                                    <TableCell className="text-center">
                                        {subject.has_mcq ? (
                                            <span className="font-semibold tabular-nums text-foreground">
                                                {subject.mcq_marks}
                                            </span>
                                        ) : (
                                            <span className="text-muted-foreground/40">—</span>
                                        )}
                                    </TableCell>
                                    <TableCell className="text-center">
                                        {subject.has_practical ? (
                                            <span className="font-semibold tabular-nums text-foreground">
                                                {subject.practical_marks}
                                            </span>
                                        ) : (
                                            <span className="text-muted-foreground/40">—</span>
                                        )}
                                    </TableCell>
                                    <TableCell className="text-right">
                                        <div className="flex justify-end gap-1">
                                            <Button variant="ghost" size="icon-xs" onClick={() => openEdit(subject)}
                                                aria-label={`Edit ${subject.name}`}
                                            >
                                                <Pencil className="h-3.5 w-3.5 text-muted-foreground hover:text-foreground" strokeWidth={1.75} />
                                            </Button>
                                            <Button variant="ghost" size="icon-xs" className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive" onClick={() => handleDelete(subject)}
                                                aria-label={`Delete ${subject.name}`}
                                            >
                                                <Trash size={14} strokeWidth={1.75} />
                                            </Button>
                                        </div>
                                    </TableCell>
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>
                    </div>
                </div>
            )}

            {/* Empty State when no classes exist */}
            {classes.length === 0 && !loading && (
                <div className="rounded-xl border border-border p-10 text-center bg-card shadow-[var(--shadow-card)]">
                    <div className="text-muted-foreground mb-3 flex items-center justify-center">
                        <BookOpen className="w-10 h-10" strokeWidth={1.5} />
                    </div>
                    <h2 className="font-semibold text-base text-foreground mb-1">No classes created yet</h2>
                    <p className="text-sm text-muted-foreground max-w-sm mx-auto mb-5 leading-relaxed">
                        To configure subjects, you need to create at least one class first.
                    </p>
                    <Button asChild size="default" className="gap-2">
                        <Link href="/classes">
                            <Plus size={16} /> Add First Class
                        </Link>
                    </Button>
                </div>
            )}

            {/* Empty State */}
            {selectedClass && subjects.length === 0 && !loading && (
                <div className="rounded-xl border border-border p-10 text-center bg-card shadow-[var(--shadow-card)]">
                    <div className="text-muted-foreground mb-3 flex items-center justify-center">
                        <BookOpen className="w-10 h-10" strokeWidth={1.5} />
                    </div>
                    <h2 className="font-semibold text-base text-foreground mb-1">No subjects found</h2>
                    <p className="text-sm text-muted-foreground max-w-sm mx-auto mb-5 leading-relaxed">
                        Add subjects and set their marks for this class.
                    </p>
                    <Button onClick={() => setDialogOpen(true)} size="default" className="gap-2">
                        <Plus size={16} /> Add First Subject
                    </Button>
                </div>
            )}
        </div>

        <ConfirmDialog
            open={confirmState.open}
            onOpenChange={(open) => setConfirmState(prev => ({ ...prev, open }))}
            title={confirmState.title}
            description={confirmState.description}
            confirmLabel="Delete"
            variant="destructive"
            loading={saving}
            onConfirm={async () => {
                if (saving) return;
                setSaving(true);
                try {
                    await confirmState.onConfirm();
                } finally {
                    setSaving(false);
                }
            }}
        />
    </>);
}
