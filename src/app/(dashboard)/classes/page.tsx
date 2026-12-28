"use client";

import { useEffect, useState, useCallback, useMemo } from "react";
import Link from "next/link";
import type { PostgrestError } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";
import { fetchAllPages } from "@/lib/supabase/fetch-all";
import type { Class, Section } from "@/lib/database.types";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
    DialogFooter,
    DialogClose,
} from "@/components/ui/dialog";
import { Plus, Pencil, Trash2 as Trash, Building2 as Buildings, Layers as Stack, School, Users } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
    getCachedClasses,
    getCachedSections,
    invalidateMasterCache,
} from "@/lib/cache/master-data-cache";
import { suggestNextGradeLevel } from "@/lib/class-normalization";
import { useUserRole } from "@/lib/hooks/use-user-role";
import { canAccessRoute } from "@/lib/rbac";

function formatGradeLevel(numericValue: number | null | undefined): string {
    if (numericValue === null || numericValue === undefined) return "—";
    if (numericValue === -1) return "Pre-Primary (Play)";
    if (numericValue === 0) return "Pre-Primary (Nursery)";
    if (numericValue < -1) return "Pre-Primary";
    return `Grade ${numericValue}`;
}

export default function ClassesPage() {
    const { role } = useUserRole();
    const canViewStudents = canAccessRoute(role, "/students");
    const [classes, setClasses] = useState<(Class & { sections: Section[] })[]>([]);
    const [studentCounts, setStudentCounts] = useState<Record<string, number>>({});
    const [loading, setLoading] = useState(true);
    const [className, setClassName] = useState("");
    const [classNumericValue, setClassNumericValue] = useState(0);
    const [editingClass, setEditingClass] = useState<Class | null>(null);
    const [sectionName, setSectionName] = useState("");
    const [addingSectionTo, setAddingSectionTo] = useState<string | null>(null);
    const [dialogOpen, setDialogOpen] = useState(false);
    const [sectionDialogOpen, setSectionDialogOpen] = useState(false);
    const [saving, setSaving] = useState(false);
    const [confirmState, setConfirmState] = useState<{ open: boolean; title: string; description: string; onConfirm: () => void }>({ open: false, title: "", description: "", onConfirm: () => { } });
    const supabase = useMemo(() => createClient(), []);

    const fetchClasses = useCallback(async () => {
        try {
            const [classList, sectionList, studentRowsRes] = await Promise.all([
                getCachedClasses(),
                getCachedSections(),
                fetchAllPages<{ class_id: string | null }>((from, to) =>
                    supabase
                        .from("students")
                        .select("class_id")
                        .order("id", { ascending: true })
                        .range(from, to) as unknown as PromiseLike<{
                        data: { class_id: string | null }[] | null;
                        error: PostgrestError | null;
                    }>
                ),
            ]);

            const counts: Record<string, number> = {};
            if (!studentRowsRes.error) {
                for (const row of studentRowsRes.data ?? []) {
                    if (row.class_id) {
                        counts[row.class_id] = (counts[row.class_id] ?? 0) + 1;
                    }
                }
            }

            const classesWithSections: (Class & { sections: Section[] })[] = (classList ?? []).map((cls) => ({
                ...cls,
                sections: (sectionList ?? []).filter((s) => s.class_id === cls.id),
            }));

            setClasses(classesWithSections);
            setStudentCounts(counts);
        } catch {
            toast.error("Failed to load classes");
        } finally {
            setLoading(false);
        }
    }, [supabase]);

    useEffect(() => {
        fetchClasses();
    }, [fetchClasses]);

    const handleCreateClass = async () => {
        if (!className.trim()) {
            toast.error("Please enter a class name");
            return;
        }
        if (saving) return;
        setSaving(true);
        try {
            const { error } = await supabase
                .from("classes")
                .insert({ name: className.trim(), numeric_value: classNumericValue });
            if (error) throw error;
            invalidateMasterCache("classes");
            toast.success(`Class "${className.trim()}" created`);
            setClassName("");
            setClassNumericValue(0);
            setDialogOpen(false);
            fetchClasses();
        } catch (err: unknown) {
            toast.error(err instanceof Error ? err.message : "Failed to create class");
        } finally {
            setSaving(false);
        }
    };

    const handleUpdateClass = async () => {
        if (!className.trim()) {
            toast.error("Please enter a class name");
            return;
        }
        if (!editingClass || saving) return;
        setSaving(true);
        try {
            const { error } = await supabase
                .from("classes")
                .update({ name: className.trim(), numeric_value: classNumericValue })
                .eq("id", editingClass.id);
            if (error) throw error;
            invalidateMasterCache("classes");
            toast.success("Class updated");
            setClassName("");
            setClassNumericValue(0);
            setEditingClass(null);
            setDialogOpen(false);
            fetchClasses();
        } catch (err: unknown) {
            toast.error(err instanceof Error ? err.message : "Failed to update class");
        } finally {
            setSaving(false);
        }
    };

    const handleDeleteClass = (cls: Class) => {
        setConfirmState({
            open: true,
            title: `Delete "${cls.name}"?`,
            description: "This will also delete all sections, subjects, and students in this class. This cannot be undone.",
            onConfirm: async () => {
                try {
                    const { error } = await supabase.from("classes").delete().eq("id", cls.id);
                    if (error) throw error;
                    invalidateMasterCache("classes");
                    invalidateMasterCache("sections");
                    toast.success(`Class "${cls.name}" deleted`);
                    fetchClasses();
                } catch (err: unknown) {
                    toast.error(err instanceof Error ? err.message : "Failed to delete class");
                }
                setConfirmState(prev => ({ ...prev, open: false }));
            },
        });
    };

    const handleAddSection = async () => {
        if (!sectionName.trim()) {
            toast.error("Please enter a section name");
            return;
        }
        if (!addingSectionTo || saving) return;
        setSaving(true);
        try {
            const { error } = await supabase
                .from("sections")
                .insert({ class_id: addingSectionTo, name: sectionName.trim() });
            if (error) throw error;
            invalidateMasterCache("sections");
            toast.success(`Section "${sectionName.trim()}" added`);
            setSectionName("");
            setSectionDialogOpen(false);
            setAddingSectionTo(null);
            fetchClasses();
        } catch (err: unknown) {
            toast.error(err instanceof Error ? err.message : "Failed to add section");
        } finally {
            setSaving(false);
        }
    };

    const handleDeleteSection = (section: Section) => {
        setConfirmState({
            open: true,
            title: `Delete section "${section.name}"?`,
            description: "This will remove this section and affect all enrolled students. This cannot be undone.",
            onConfirm: async () => {
                try {
                    const { error } = await supabase.from("sections").delete().eq("id", section.id);
                    if (error) throw error;
                    invalidateMasterCache("sections");
                    toast.success(`Section "${section.name}" deleted`);
                    fetchClasses();
                } catch (err: unknown) {
                    toast.error(err instanceof Error ? err.message : "Failed to delete section");
                }
                setConfirmState(prev => ({ ...prev, open: false }));
            },
        });
    };

    return (<>
        <div className="space-y-6">
            <PageHeader
                icon={School}
                title="Classes & Sections"
                actions={
                    <Button onClick={() => {
                        setEditingClass(null);
                        setClassName("");
                        setClassNumericValue(suggestNextGradeLevel(classes));
                        setDialogOpen(true);
                    }}
                        className="gap-2"
                    >
                        <Plus size={16} strokeWidth={2} />
                        Add Class
                    </Button>
                }
            />

            {/* Class Dialog */}
            <Dialog open={dialogOpen} onOpenChange={(open) => {
                setDialogOpen(open);
                if (!open) { setEditingClass(null); setClassName(""); setClassNumericValue(0); }
                if (open) setTimeout(() => document.getElementById("className")?.focus(), 100);
            }}>
                <DialogContent className="max-w-md">
                    <DialogHeader>
                        <DialogTitle>{editingClass ? "Edit Class" : "Add Class"}</DialogTitle>
                        <DialogDescription className="sr-only">
                            Create or update a class name and numeric grade level.
                        </DialogDescription>
                    </DialogHeader>
                    <form onSubmit={(e) => { e.preventDefault(); if (editingClass) { handleUpdateClass(); } else { handleCreateClass(); } }}>
                        <div className="space-y-4 py-2">
                            <div className="space-y-1.5">
                                <Label htmlFor="className">Class Name *</Label>
                                <Input id="className" placeholder="e.g., Class 10, Grade 5" value={className} onChange={(e) => setClassName(e.target.value)}
                                    required
                                />
                            </div>
                            <div className="space-y-1.5">
                                <Label htmlFor="numericValue">Grade Level</Label>
                                <Input id="numericValue" type="number" min={-5} max={999} placeholder="e.g., 10" value={classNumericValue} onChange={(e) => setClassNumericValue(parseInt(e.target.value, 10) || 0)}
                                />
                            </div>
                        </div>
                        <DialogFooter>
                            <DialogClose asChild>
                                <Button type="button" variant="outline" disabled={saving}>Cancel</Button>
                            </DialogClose>
                            <Button type="submit" disabled={saving}>
                                {saving ? "Saving..." : editingClass ? "Save Changes" : "Add Class"}
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>

            {/* Section Dialog */}
            <Dialog open={sectionDialogOpen} onOpenChange={(open) => {
                setSectionDialogOpen(open);
                if (!open) { setAddingSectionTo(null); setSectionName(""); }
                if (open) setTimeout(() => document.getElementById("sectionName")?.focus(), 100);
            }}>
                <DialogContent className="max-w-md">
                    <DialogHeader>
                        <DialogTitle>Add Section</DialogTitle>
                        <DialogDescription className="sr-only">
                            Add a new section to the selected class.
                        </DialogDescription>
                    </DialogHeader>
                    <form onSubmit={(e) => { e.preventDefault(); handleAddSection(); }}>
                        <div className="space-y-4 py-2">
                            <div className="space-y-1.5">
                                <Label htmlFor="sectionName">Section Name *</Label>
                                <Input id="sectionName" placeholder="e.g., Section A, Lotus, Science" value={sectionName} onChange={(e) => setSectionName(e.target.value)}
                                    required
                                />
                            </div>
                        </div>
                        <DialogFooter>
                            <DialogClose asChild>
                                <Button type="button" variant="outline" disabled={saving}>Cancel</Button>
                            </DialogClose>
                            <Button type="submit" disabled={saving}>
                                {saving ? "Adding..." : "Add Section"}
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>

            {/* Empty State */}
            {!loading && classes.length === 0 && (
                <div className="rounded-2xl border border-border p-10 text-center bg-card shadow-[var(--shadow-card)]">
                    <div className="text-muted-foreground mb-3 flex items-center justify-center">
                        <Buildings className="w-10 h-10" strokeWidth={1.5} />
                    </div>
                    <h2 className="font-semibold text-base text-foreground mb-1">No classes created yet</h2>
                    <p className="text-sm text-muted-foreground max-w-sm mx-auto mb-5 leading-relaxed">
                        Add your institution&apos;s grades or classes to begin registering students.
                    </p>
                    <Button onClick={() => {
                        setEditingClass(null);
                        setClassName("");
                        setClassNumericValue(suggestNextGradeLevel(classes));
                        setDialogOpen(true);
                    }} size="default" className="gap-2">
                        <Plus size={16} /> Add First Class
                    </Button>
                </div>
            )}

            {/* Classes Mobile Cards + Desktop Table */}
            {classes.length > 0 && (
                <div className="rounded-2xl border border-border bg-card shadow-[var(--shadow-card)] overflow-hidden">
                    <div className="md:hidden divide-y divide-border">
                        {classes.map((cls) => (
                            <div key={cls.id} className="p-4 space-y-3">
                                <div className="flex items-start justify-between gap-3">
                                    <div className="min-w-0">
                                        <div className="flex items-center gap-2">
                                            <Buildings size={16} className="text-muted-foreground shrink-0" strokeWidth={1.5} />
                                            {canViewStudents ? (
                                                <Link href={`/students?classId=${cls.id}`} className="text-[15px] font-medium text-foreground hover:text-primary transition-colors truncate">
                                                    {cls.name}
                                                </Link>
                                            ) : (
                                                <span className="text-[15px] font-medium text-foreground truncate">
                                                    {cls.name}
                                                </span>
                                            )}
                                        </div>
                                        <p className="text-[13px] text-muted-foreground mt-0.5 tabular-nums">
                                            {formatGradeLevel(cls.numeric_value)} · {studentCounts[cls.id] ?? 0} students
                                        </p>
                                    </div>
                                    <div className="flex items-center gap-1 shrink-0">
                                        {canViewStudents && (
                                            <Button asChild variant="ghost" size="icon-sm" title="View Class Roster">
                                                <Link href={`/students?classId=${cls.id}`} aria-label={`View ${cls.name} roster`}>
                                                    <Users className="h-4 w-4 text-muted-foreground" strokeWidth={1.75} />
                                                </Link>
                                            </Button>
                                        )}
                                        <Button
                                            variant="ghost"
                                            size="icon-sm"
                                            aria-label={`Edit ${cls.name}`}
                                            onClick={() => {
                                                setEditingClass(cls);
                                                setClassName(cls.name);
                                                setClassNumericValue(cls.numeric_value || 0);
                                                setDialogOpen(true);
                                            }}
                                        >
                                            <Pencil className="h-4 w-4 text-muted-foreground" strokeWidth={1.75} />
                                        </Button>
                                        <Button
                                            variant="ghost"
                                            size="icon-sm"
                                            className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                                            aria-label={`Delete ${cls.name}`}
                                            onClick={() => handleDeleteClass(cls)}
                                        >
                                            <Trash size={16} strokeWidth={1.75} />
                                        </Button>
                                    </div>
                                </div>
                                <div className="flex items-center gap-1.5 flex-wrap">
                                    {cls.sections.map((section) => (
                                        <span
                                            key={section.id}
                                            className="inline-flex min-h-[36px] items-center gap-1.5 px-2.5 rounded-md text-[13px] font-medium bg-surface-sunken text-foreground"
                                        >
                                            <Stack className="h-3.5 w-3.5 text-muted-foreground" strokeWidth={1.75} />
                                            <span>{section.name}</span>
                                            <button
                                                type="button"
                                                className="size-7 rounded hover:bg-destructive/20 hover:text-destructive flex items-center justify-center text-muted-foreground/80 transition-colors cursor-pointer"
                                                aria-label={`Delete section ${section.name}`}
                                                onClick={() => handleDeleteSection(section)}
                                            >
                                                <Trash size={13} strokeWidth={1.75} />
                                            </button>
                                        </span>
                                    ))}
                                    <Button
                                        variant="outline"
                                        size="sm"
                                        className="gap-1 text-primary"
                                        onClick={() => {
                                            setAddingSectionTo(cls.id);
                                            setSectionDialogOpen(true);
                                        }}
                                    >
                                        <Plus size={14} strokeWidth={2} /> Add Section
                                    </Button>
                                </div>
                            </div>
                        ))}
                    </div>
                    <div className="hidden md:block">
                    <Table containerClassName="border-0 rounded-none bg-transparent">
                        <TableHeader>
                            <TableRow className="h-[44px] bg-[var(--surface-sunken)] border-b border-border">
                                <TableHead className="w-44">Class Name</TableHead>
                                <TableHead className="w-44">Grade Level</TableHead>
                                <TableHead>Sections</TableHead>
                                <TableHead className="w-24 text-center">Section Count</TableHead>
                                <TableHead className="w-24 text-center">Students</TableHead>
                                <TableHead className="w-36 text-right">Actions</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {classes.map((cls) => (
                                <TableRow key={cls.id} className="h-[48px] hover:bg-[var(--surface-hover)] transition-colors border-b border-border">
                                    <TableCell className="font-semibold text-foreground">
                                        <div className="flex items-center gap-2">
                                            <Buildings size={16} className="text-muted-foreground shrink-0" strokeWidth={1.5} />
                                            {canViewStudents ? (
                                                <Link href={`/students?classId=${cls.id}`} className="hover:text-primary transition-colors truncate">
                                                    {cls.name}
                                                </Link>
                                            ) : (
                                                <span className="truncate">{cls.name}</span>
                                            )}
                                        </div>
                                    </TableCell>
                                    <TableCell className="text-sm text-muted-foreground whitespace-nowrap">
                                        {formatGradeLevel(cls.numeric_value)}
                                    </TableCell>
                                    <TableCell>
                                        <div className="flex items-center gap-1.5 flex-wrap">
                                            {cls.sections.map((section) => (
                                                <span
                                                    key={section.id}
                                                    className="inline-flex h-7 items-center gap-1.5 px-2.5 rounded-md text-xs font-medium bg-surface-sunken text-foreground group/sec"
                                                >
                                                    <Stack className="h-3 w-3 text-muted-foreground" strokeWidth={1.75} />
                                                    <span>{section.name}</span>
                                                    <button
                                                        type="button"
                                                        className="size-5 rounded hover:bg-destructive/20 hover:text-destructive flex items-center justify-center text-muted-foreground/70 transition-colors ml-0.5 cursor-pointer"
                                                        title={`Delete section ${section.name}`}
                                                        aria-label={`Delete section ${section.name}`}
                                                        onClick={() => handleDeleteSection(section)}
                                                    >
                                                        <Trash size={12} strokeWidth={1.75} />
                                                    </button>
                                                </span>
                                            ))}
                                            <Button variant="ghost" size="xs" className="h-8 sm:h-7 px-2.5 text-xs gap-1 text-primary hover:text-primary-hover hover:bg-primary-soft" onClick={() => {
                                                setAddingSectionTo(cls.id);
                                                setSectionDialogOpen(true);
                                            }}
                                            >
                                                <Plus size={12} strokeWidth={2} /> Add Section
                                            </Button>
                                        </div>
                                    </TableCell>
                                    <TableCell className="text-center font-mono text-xs text-muted-foreground tabular-nums">
                                        {cls.sections.length}
                                    </TableCell>
                                    <TableCell className="text-center font-mono text-xs tabular-nums">
                                        {canViewStudents ? (
                                            <Link
                                                href={`/students?classId=${cls.id}`}
                                                className="font-semibold text-foreground hover:text-primary transition-colors"
                                                title={`View enrolled students in ${cls.name}`}
                                            >
                                                {studentCounts[cls.id] ?? 0}
                                            </Link>
                                        ) : (
                                            <span className="font-semibold text-foreground">
                                                {studentCounts[cls.id] ?? 0}
                                            </span>
                                        )}
                                    </TableCell>
                                    <TableCell className="text-right">
                                        <div className="flex items-center justify-end gap-1">
                                            {canViewStudents && (
                                                <Button asChild variant="ghost" size="icon-xs" title="View Class Roster">
                                                    <Link href={`/students?classId=${cls.id}`} aria-label={`View ${cls.name} roster`}>
                                                        <Users className="h-3.5 w-3.5 text-muted-foreground hover:text-foreground" strokeWidth={1.75} />
                                                    </Link>
                                                </Button>
                                            )}
                                            <Button variant="ghost" size="icon-xs" aria-label={`Edit ${cls.name}`} title="Edit Class" onClick={() => {
                                                setEditingClass(cls);
                                                setClassName(cls.name);
                                                setClassNumericValue(cls.numeric_value || 0);
                                                setDialogOpen(true);
                                            }}
                                            >
                                                <Pencil className="h-3.5 w-3.5 text-muted-foreground hover:text-foreground" strokeWidth={1.75} />
                                            </Button>
                                            <Button variant="ghost" size="icon-xs" className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive" aria-label={`Delete ${cls.name}`} title="Delete Class" onClick={() => handleDeleteClass(cls)}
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

            {loading && (
                <div className="rounded-2xl border border-border bg-card shadow-[var(--shadow-card)] p-6 space-y-3">
                    <div className="h-8 w-48 bg-skeleton animate-pulse rounded-md" />
                    <div className="h-32 w-full bg-skeleton animate-pulse rounded-md" />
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
