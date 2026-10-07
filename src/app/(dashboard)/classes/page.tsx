"use client";

import { useEffect, useState, useCallback, useMemo } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { CLASS_COLUMNS, SECTION_COLUMNS } from "@/lib/supabase/select-columns";
import type { Class, Section } from "@/lib/database.types";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogFooter,
    DialogClose,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Plus, Pencil, Trash2 as Trash, Building2 as Buildings, Layers as Stack, School, Users } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { toast } from "sonner";
import { ConnectionBanner } from "@/components/connection-banner";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { invalidateMasterCache } from "@/lib/cache/master-data-cache";

export default function ClassesPage() {
    const [classes, setClasses] = useState<(Class & { sections: Section[] })[]>([]);
    const [loading, setLoading] = useState(true);
    const [className, setClassName] = useState("");
    const [classNumericValue, setClassNumericValue] = useState(0);
    const [editingClass, setEditingClass] = useState<Class | null>(null);
    const [sectionName, setSectionName] = useState("");
    const [addingSectionTo, setAddingSectionTo] = useState<string | null>(null);
    const [dialogOpen, setDialogOpen] = useState(false);
    const [sectionDialogOpen, setSectionDialogOpen] = useState(false);
    const [confirmState, setConfirmState] = useState<{ open: boolean; title: string; description: string; onConfirm: () => void }>({ open: false, title: "", description: "", onConfirm: () => {} });
    const supabase = useMemo(() => createClient(), []);

    const fetchClasses = useCallback(async () => {
        try {
            const { data: classData, error: classError } = await supabase
                .from("classes")
                .select(CLASS_COLUMNS)
                .order("numeric_value", { ascending: true });

            if (classError) throw classError;

            const { data: sectionData, error: sectionError } = await supabase
                .from("sections")
                .select(SECTION_COLUMNS)
                .order("name", { ascending: true });

            if (sectionError) throw sectionError;

            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const classesWithSections = (classData as any[] || []).map((cls: any) => ({
                ...cls,
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                sections: (sectionData as any[] || []).filter((s: any) => s.class_id === cls.id),
            }));

            setClasses(classesWithSections);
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
        if (!className.trim()) return;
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
        }
    };

    const handleUpdateClass = async () => {
        if (!editingClass || !className.trim()) return;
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
        if (!addingSectionTo || !sectionName.trim()) return;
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
                subtitle="Configure grade levels, class names, and division sections."
                actions={
                    <Button
                        onClick={() => {
                            setEditingClass(null);
                            setClassName("");
                            setClassNumericValue(classes.length + 1);
                            setDialogOpen(true);
                        }}
                        className="gap-2 font-semibold shadow-xs"
                    >
                        <Plus size={16} strokeWidth={2} />
                        Add New Class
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
                        <DialogTitle>{editingClass ? "Edit Class" : "Create New Class"}</DialogTitle>
                    </DialogHeader>
                    <form onSubmit={(e) => { e.preventDefault(); if (editingClass) { handleUpdateClass(); } else { handleCreateClass(); } }}>
                        <div className="space-y-4 py-2">
                            <div className="space-y-1.5">
                                <Label htmlFor="className">Class Name *</Label>
                                <Input
                                    id="className"
                                    placeholder="e.g., Class 10, Grade 5"
                                    value={className}
                                    onChange={(e) => setClassName(e.target.value)}
                                    required
                                />
                            </div>
                            <div className="space-y-1.5">
                                <Label htmlFor="numericValue">Numeric Value</Label>
                                <Input
                                    id="numericValue"
                                    type="number"
                                    placeholder="e.g., 10"
                                    value={classNumericValue}
                                    onChange={(e) => setClassNumericValue(parseInt(e.target.value) || 0)}
                                />
                            </div>
                        </div>
                        <DialogFooter>
                            <DialogClose asChild>
                                <Button type="button" variant="outline">Cancel</Button>
                            </DialogClose>
                            <Button type="submit">
                                {editingClass ? "Update Class" : "Create Class"}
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
                    </DialogHeader>
                    <form onSubmit={(e) => { e.preventDefault(); handleAddSection(); }}>
                        <div className="space-y-4 py-2">
                            <div className="space-y-1.5">
                                <Label htmlFor="sectionName">Section Name *</Label>
                                <Input
                                    id="sectionName"
                                    placeholder="e.g., Section A, Lotus, Science"
                                    value={sectionName}
                                    onChange={(e) => setSectionName(e.target.value)}
                                    required
                                />
                            </div>
                        </div>
                        <DialogFooter>
                            <DialogClose asChild>
                                <Button type="button" variant="outline">Cancel</Button>
                            </DialogClose>
                            <Button type="submit">Add Section</Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>

            <ConnectionBanner />

            {/* Empty State */}
            {!loading && classes.length === 0 && (
                <div className="rounded-lg border border-dashed border-[var(--border-strong)] p-10 text-center bg-surface">
                    <div className="text-muted-foreground mb-3 flex items-center justify-center">
                        <Buildings className="w-10 h-10" strokeWidth={1.5} />
                    </div>
                    <h3 className="font-semibold text-base text-foreground mb-1">No classes created yet</h3>
                    <p className="text-sm text-muted-foreground max-w-sm mx-auto mb-5 leading-relaxed">
                        Add your institution&apos;s grades or classes to begin registering students.
                    </p>
                    <Button onClick={() => setDialogOpen(true)} size="default" className="gap-2">
                        <Plus size={16} /> Add First Class
                    </Button>
                </div>
            )}

            {/* Classes Table */}
            {classes.length > 0 && (
                <div className="rounded-lg border border-border bg-surface overflow-hidden">
                    <Table containerClassName="border-0 rounded-none bg-transparent">
                        <TableHeader>
                            <TableRow className="h-[44px] bg-[var(--surface-sunken)] border-b border-border">
                                <TableHead className="w-48 font-semibold text-[13px] text-muted-foreground">Class Name</TableHead>
                                <TableHead className="w-28 text-center font-semibold text-[13px] text-muted-foreground">Grade Level</TableHead>
                                <TableHead className="font-semibold text-[13px] text-muted-foreground">Configured Sections</TableHead>
                                <TableHead className="w-24 text-center font-semibold text-[13px] text-muted-foreground">Sections</TableHead>
                                <TableHead className="w-36 text-right font-semibold text-[13px] text-muted-foreground">Actions</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {classes.map((cls) => (
                                <TableRow key={cls.id} className="h-[48px] hover:bg-[var(--surface-hover)] transition-colors border-b border-border">
                                    <TableCell className="font-semibold text-foreground">
                                        <div className="flex items-center gap-2">
                                            <Buildings size={16} className="text-muted-foreground shrink-0" strokeWidth={1.5} />
                                            <Link href={`/classes/${cls.id}`} className="hover:text-primary transition-colors truncate">
                                                {cls.name}
                                            </Link>
                                        </div>
                                    </TableCell>
                                    <TableCell className="text-center font-mono text-sm text-muted-foreground">
                                        {cls.numeric_value ?? "—"}
                                    </TableCell>
                                    <TableCell>
                                        <div className="flex items-center gap-1.5 flex-wrap">
                                            {cls.sections.map((section) => (
                                                <span
                                                    key={section.id}
                                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium bg-muted border border-border text-foreground group/sec"
                                                >
                                                    <Stack className="h-3 w-3 text-muted-foreground" strokeWidth={1.8} />
                                                    <span>{section.name}</span>
                                                    <button
                                                        type="button"
                                                        className="h-3.5 w-3.5 rounded hover:bg-destructive/20 hover:text-destructive flex items-center justify-center text-muted-foreground/60 transition-colors ml-0.5"
                                                        title={`Delete section ${section.name}`}
                                                        onClick={() => handleDeleteSection(section)}
                                                    >
                                                        <Trash size={10} strokeWidth={2} />
                                                    </button>
                                                </span>
                                            ))}
                                            <Button
                                                variant="ghost"
                                                size="xs"
                                                className="h-6 px-2 text-[11px] gap-1 text-primary hover:text-primary-hover hover:bg-primary-soft"
                                                onClick={() => {
                                                    setAddingSectionTo(cls.id);
                                                    setSectionDialogOpen(true);
                                                }}
                                            >
                                                <Plus size={12} strokeWidth={2} /> Add Section
                                            </Button>
                                        </div>
                                    </TableCell>
                                    <TableCell className="text-center font-mono text-xs text-muted-foreground">
                                        {cls.sections.length}
                                    </TableCell>
                                    <TableCell className="text-right">
                                        <div className="flex items-center justify-end gap-1">
                                            <Button asChild variant="ghost" size="icon-xs" title="View Class Roster">
                                                <Link href={`/classes/${cls.id}`}>
                                                    <Users className="h-3.5 w-3.5 text-muted-foreground hover:text-foreground" />
                                                </Link>
                                            </Button>
                                            <Button
                                                variant="ghost"
                                                size="icon-xs"
                                                aria-label={`Edit ${cls.name}`}
                                                title="Edit Class"
                                                onClick={() => {
                                                    setEditingClass(cls);
                                                    setClassName(cls.name);
                                                    setClassNumericValue(cls.numeric_value || 0);
                                                    setDialogOpen(true);
                                                }}
                                            >
                                                <Pencil className="h-3.5 w-3.5 text-muted-foreground hover:text-foreground" strokeWidth={1.8} />
                                            </Button>
                                            <Button
                                                variant="ghost"
                                                size="icon-xs"
                                                className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                                                aria-label={`Delete ${cls.name}`}
                                                title="Delete Class"
                                                onClick={() => handleDeleteClass(cls)}
                                            >
                                                <Trash size={14} strokeWidth={1.8} />
                                            </Button>
                                        </div>
                                    </TableCell>
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>
                </div>
            )}

            {loading && (
                <div className="rounded-lg border border-border bg-card p-6 space-y-3">
                    <div className="h-8 w-48 bg-muted animate-pulse rounded-md" />
                    <div className="h-32 w-full bg-muted/60 animate-pulse rounded-md" />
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
            onConfirm={confirmState.onConfirm}
        />
    </>);
}
