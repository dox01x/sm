"use client";

import { useEffect, useState, useCallback, useMemo, useRef } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import type { Class, Subject } from "@/lib/database.types";
import {
    getCachedClasses,
    getCachedSubjects,
    invalidateMasterCache,
} from "@/lib/cache/master-data-cache";
import { sortClassesByGrade } from "@/lib/class-normalization";
import { cn } from "@/lib/utils";
import {
    DASH_CARD,
    DASH_SECTION_TITLE,
} from "@/components/dashboard/dashboard-chrome";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/empty-state";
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
import {
    Plus,
    Pencil,
    Trash2,
    BookOpen,
    Layers,
    SlidersHorizontal,
} from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";

const defaultSubject = {
    name: "",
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
    const [confirmState, setConfirmState] = useState<{
        open: boolean;
        title: string;
        description: string;
        onConfirm: () => Promise<void> | void;
    }>({ open: false, title: "", description: "", onConfirm: () => {} });
    const fetchSeqRef = useRef(0);
    const supabase = useMemo(() => createClient(), []);

    const sortedClasses = useMemo(() => sortClassesByGrade(classes), [classes]);
    const activeClass = useMemo(
        () => sortedClasses.find((c) => c.id === selectedClass) || null,
        [sortedClasses, selectedClass]
    );

    const fetchClasses = useCallback(async () => {
        try {
            const classData = await getCachedClasses();
            const list = sortClassesByGrade(classData || []);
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
        const seq = ++fetchSeqRef.current;
        setLoading(true);
        try {
            const data = await getCachedSubjects(selectedClass);
            if (fetchSeqRef.current !== seq) return;
            setSubjects(data || []);
        } catch {
            if (fetchSeqRef.current !== seq) return;
            toast.error("Failed to load subjects");
        } finally {
            if (fetchSeqRef.current === seq) {
                setLoading(false);
            }
        }
    }, [selectedClass]);

    useEffect(() => {
        void fetchClasses();
    }, [fetchClasses]);

    useEffect(() => {
        void fetchSubjects();
    }, [fetchSubjects]);

    const handleSave = async () => {
        if (!selectedClass) {
            toast.error("Please select a class first");
            return;
        }
        const trimmedName = form.name.trim();
        if (!trimmedName) {
            toast.error("Please enter a subject name");
            return;
        }

        if (saving) return;
        setSaving(true);
        try {
            const groupValue =
                form.group_name === "Common" ? null : form.group_name;

            if (editingSubject) {
                const { error } = await supabase
                    .from("subjects")
                    .update({
                        name: trimmedName,
                        is_optional: form.is_optional,
                        group_name: groupValue,
                    })
                    .eq("id", editingSubject.id);
                if (error) throw error;
                invalidateMasterCache("subjects");
                toast.success("Subject updated");
            } else {
                const { error } = await supabase.from("subjects").insert({
                    class_id: selectedClass,
                    name: trimmedName,
                    is_optional: form.is_optional,
                    group_name: groupValue,
                });
                if (error) throw error;
                invalidateMasterCache("subjects");
                toast.success(`Subject "${trimmedName}" added`);
            }

            setForm(defaultSubject);
            setEditingSubject(null);
            setDialogOpen(false);
            void fetchSubjects();
        } catch (err: unknown) {
            toast.error(
                err instanceof Error ? err.message : "Failed to save subject"
            );
        } finally {
            setSaving(false);
        }
    };

    const handleDelete = (subject: Subject) => {
        setConfirmState({
            open: true,
            title: `Delete "${subject.name}"?`,
            description:
                "This removes the subject along with its exam mark configurations and recorded student marks. This action cannot be undone.",
            onConfirm: async () => {
                try {
                    const { error } = await supabase
                        .from("subjects")
                        .delete()
                        .eq("id", subject.id);
                    if (error) throw error;
                    invalidateMasterCache("subjects");
                    invalidateMasterCache("examConfigs");
                    toast.success(`Subject "${subject.name}" deleted`);
                    void fetchSubjects();
                } catch (err: unknown) {
                    toast.error(
                        err instanceof Error
                            ? err.message
                            : "Failed to delete subject"
                    );
                }
                setConfirmState((prev) => ({ ...prev, open: false }));
            },
        });
    };

    const openEdit = (s: Subject) => {
        setEditingSubject(s);
        setForm({
            name: s.name,
            is_optional: s.is_optional || false,
            group_name: s.group_name || "Common",
        });
        setDialogOpen(true);
    };

    return (
        <>
            <div className="space-y-6">
                <PageHeader
                    icon={BookOpen}
                    title="Subjects"
                    actions={
                        <div className="flex flex-wrap items-center gap-2">
                            <Button
                                asChild
                                variant="outline"
                                size="sm"
                                className="h-10 rounded-lg border-border-strong bg-card gap-1.5"
                            >
                                <Link href="/exams?tab=subjectConfig">
                                    <SlidersHorizontal
                                        className="size-4"
                                        strokeWidth={1.75}
                                    />
                                    <span>Configure exam marks</span>
                                </Link>
                            </Button>
                            <Button
                                type="button"
                                size="sm"
                                onClick={() => {
                                    setEditingSubject(null);
                                    setForm(defaultSubject);
                                    setDialogOpen(true);
                                }}
                                disabled={!selectedClass}
                                className="h-10 rounded-lg gap-1.5 font-semibold"
                            >
                                <Plus className="size-4" strokeWidth={2} />
                                <span>Add subject</span>
                            </Button>
                        </div>
                    }
                />

                {/* Class Selector Bar */}
                <div
                    className={cn(
                        DASH_CARD,
                        "p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    )}
                >
                    <div className="flex items-center gap-2.5 min-w-0">
                        <Layers
                            className="size-4 text-text-muted shrink-0"
                            strokeWidth={1.75}
                        />
                        <div className="min-w-0">
                            <span className="text-[13.5px] font-semibold text-foreground">
                                Class syllabus
                            </span>
                            <p className="text-[13px] text-text-muted">
                                Register subjects per class. Set full marks,
                                pass marks, theory, MCQ, practical, and weights
                                in{" "}
                                <Link
                                    href="/exams?tab=subjectConfig"
                                    className="font-medium text-[var(--link)] hover:underline underline-offset-4"
                                >
                                    Examinations → Subjects &amp; marks
                                </Link>
                                .
                            </p>
                        </div>
                    </div>

                    <div className="w-full sm:w-60 shrink-0">
                        <Select
                            value={selectedClass}
                            onValueChange={setSelectedClass}
                            disabled={sortedClasses.length === 0}
                        >
                            <SelectTrigger
                                aria-label="Select class"
                                className="w-full h-10 rounded-lg border-border-strong bg-card text-sm font-medium"
                            >
                                <SelectValue placeholder="Choose class" />
                            </SelectTrigger>
                            <SelectContent>
                                {sortedClasses.map((c) => (
                                    <SelectItem key={c.id} value={c.id}>
                                        {c.name}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>
                </div>

                {/* Add / Edit Subject Modal */}
                <Dialog
                    open={dialogOpen}
                    onOpenChange={(open) => {
                        setDialogOpen(open);
                        if (!open) {
                            setEditingSubject(null);
                            setForm(defaultSubject);
                        }
                        if (open) {
                            setTimeout(
                                () =>
                                    document
                                        .getElementById("subject-name")
                                        ?.focus(),
                                100
                            );
                        }
                    }}
                >
                    <DialogContent className="sm:max-w-md">
                        <DialogHeader>
                            <DialogTitle className="text-[17px] font-semibold">
                                {editingSubject
                                    ? "Edit subject"
                                    : "Add subject"}
                            </DialogTitle>
                            <DialogDescription className="text-[13.5px]">
                                Set the subject name, stream group, and whether
                                it is optional. Exam marks and component splits
                                are configured under Examinations → Subjects
                                &amp; marks.
                            </DialogDescription>
                        </DialogHeader>
                        <form
                            onSubmit={(e) => {
                                e.preventDefault();
                                void handleSave();
                            }}
                        >
                            <div className="space-y-4 py-2">
                                <div className="space-y-1.5">
                                    <Label
                                        htmlFor="subject-class"
                                        className="font-semibold"
                                    >
                                        Class
                                    </Label>
                                    <Select
                                        value={selectedClass}
                                        onValueChange={setSelectedClass}
                                        disabled={Boolean(editingSubject)}
                                    >
                                        <SelectTrigger
                                            id="subject-class"
                                            className="h-10 rounded-lg border-border-strong bg-card"
                                        >
                                            <SelectValue placeholder="Choose class" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            {sortedClasses.map((c) => (
                                                <SelectItem
                                                    key={c.id}
                                                    value={c.id}
                                                >
                                                    {c.name}
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                </div>

                                <div className="space-y-1.5">
                                    <Label
                                        htmlFor="subject-name"
                                        className="font-semibold"
                                    >
                                        Subject name
                                    </Label>
                                    <Input
                                        id="subject-name"
                                        placeholder="e.g., Mathematics, General Science"
                                        value={form.name}
                                        onChange={(e) =>
                                            setForm({
                                                ...form,
                                                name: e.target.value,
                                            })
                                        }
                                        className="h-10 rounded-lg border-border-strong bg-background"
                                        required
                                    />
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                    <div className="space-y-1.5">
                                        <Label
                                            htmlFor="group-name"
                                            className="font-semibold"
                                        >
                                            Stream group
                                        </Label>
                                        <Select
                                            value={form.group_name}
                                            onValueChange={(v) =>
                                                setForm({
                                                    ...form,
                                                    group_name: v,
                                                })
                                            }
                                        >
                                            <SelectTrigger
                                                id="group-name"
                                                className="h-10 rounded-lg border-border-strong bg-card"
                                            >
                                                <SelectValue />
                                            </SelectTrigger>
                                            <SelectContent>
                                                <SelectItem value="Common">
                                                    Common (all groups)
                                                </SelectItem>
                                                <SelectItem value="Science">
                                                    Science
                                                </SelectItem>
                                                <SelectItem value="Arts">
                                                    Arts
                                                </SelectItem>
                                                <SelectItem value="Commerce">
                                                    Commerce
                                                </SelectItem>
                                            </SelectContent>
                                        </Select>
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label
                                            htmlFor="optional-switch"
                                            className="font-semibold"
                                        >
                                            Subject type
                                        </Label>
                                        <div className="flex h-10 items-center justify-between px-3 rounded-lg border border-border-strong bg-card">
                                            <Label
                                                htmlFor="optional-switch"
                                                className="font-medium cursor-pointer text-foreground text-[13.5px]"
                                            >
                                                Optional
                                            </Label>
                                            <Switch
                                                id="optional-switch"
                                                checked={form.is_optional}
                                                onCheckedChange={(c) =>
                                                    setForm({
                                                        ...form,
                                                        is_optional: c,
                                                    })
                                                }
                                            />
                                        </div>
                                    </div>
                                </div>
                            </div>

                            <DialogFooter className="gap-2 pt-2">
                                <DialogClose asChild>
                                    <Button
                                        type="button"
                                        variant="outline"
                                        disabled={saving}
                                        className="border-border-strong"
                                    >
                                        Cancel
                                    </Button>
                                </DialogClose>
                                <Button type="submit" disabled={saving}>
                                    {saving
                                        ? "Saving..."
                                        : editingSubject
                                          ? "Save changes"
                                          : "Add subject"}
                                </Button>
                            </DialogFooter>
                        </form>
                    </DialogContent>
                </Dialog>

                {/* Loading Skeleton */}
                {loading && (
                    <div className={cn(DASH_CARD, "p-5 space-y-3")}>
                        <Skeleton className="h-6 w-48" />
                        <Skeleton className="h-11 w-full rounded-lg" />
                        <Skeleton className="h-11 w-full rounded-lg" />
                        <Skeleton className="h-11 w-full rounded-lg" />
                    </div>
                )}

                {/* Subject Directory (Mobile Cards + Desktop Table) */}
                {!loading && selectedClass && subjects.length > 0 && (
                    <section
                        aria-label="Class subject directory"
                        className={cn(DASH_CARD, "overflow-hidden")}
                    >
                        <div className="px-5 sm:px-6 py-4 border-b border-border flex items-center justify-between gap-3 flex-wrap">
                            <div className="flex items-center gap-2.5 flex-wrap">
                                <h2 className={DASH_SECTION_TITLE}>
                                    {activeClass?.name} subjects
                                </h2>
                                <Badge variant="neutral" className="tabular-nums">
                                    {subjects.length}{" "}
                                    {subjects.length === 1
                                        ? "subject"
                                        : "subjects"}
                                </Badge>
                            </div>
                        </div>

                        {/* Mobile list */}
                        <div className="md:hidden divide-y divide-border">
                            {subjects.map((subject, idx) => (
                                <div
                                    key={subject.id}
                                    className="px-4 py-3.5 flex items-center justify-between gap-3"
                                >
                                    <div className="min-w-0">
                                        <div className="flex items-center gap-2">
                                            <span className="text-[12.5px] text-text-muted tabular-nums">
                                                {idx + 1}.
                                            </span>
                                            <p className="text-[14.5px] font-semibold text-foreground truncate">
                                                {subject.name}
                                            </p>
                                        </div>
                                        <div className="flex items-center gap-2 mt-1 pl-5">
                                            <span className="text-[13px] text-text-muted">
                                                {subject.group_name || "Common"}
                                            </span>
                                            <span
                                                aria-hidden="true"
                                                className="text-text-muted/50"
                                            >
                                                ·
                                            </span>
                                            <Badge
                                                variant={
                                                    subject.is_optional
                                                        ? "secondary"
                                                        : "neutral"
                                                }
                                                className="text-xs"
                                            >
                                                {subject.is_optional
                                                    ? "Optional"
                                                    : "Mandatory"}
                                            </Badge>
                                        </div>
                                    </div>
                                    <div className="flex items-center gap-1 shrink-0">
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            size="icon-sm"
                                            className="size-9 text-text-secondary hover:text-foreground"
                                            onClick={() => openEdit(subject)}
                                            aria-label={`Edit ${subject.name}`}
                                        >
                                            <Pencil
                                                className="size-4"
                                                strokeWidth={1.75}
                                            />
                                        </Button>
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            size="icon-sm"
                                            className="size-9 text-destructive hover:bg-destructive/10 hover:text-destructive"
                                            onClick={() =>
                                                handleDelete(subject)
                                            }
                                            aria-label={`Delete ${subject.name}`}
                                        >
                                            <Trash2
                                                className="size-4"
                                                strokeWidth={1.75}
                                            />
                                        </Button>
                                    </div>
                                </div>
                            ))}
                        </div>

                        {/* Desktop table */}
                        <div className="hidden md:block">
                            <Table variant="plain">
                                <TableHeader>
                                    <TableRow className="border-b border-border-strong hover:bg-transparent">
                                        <TableHead className="w-14 text-center">
                                            #
                                        </TableHead>
                                        <TableHead>Subject name</TableHead>
                                        <TableHead className="w-40 text-center">
                                            Group
                                        </TableHead>
                                        <TableHead className="w-36 text-center">
                                            Type
                                        </TableHead>
                                        <TableHead className="w-28 text-right">
                                            Actions
                                        </TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {subjects.map((subject, idx) => (
                                        <TableRow
                                            key={subject.id}
                                            className="hover:bg-surface-hover transition-colors"
                                        >
                                            <TableCell className="text-center text-[13px] text-text-muted tabular-nums">
                                                {idx + 1}
                                            </TableCell>
                                            <TableCell className="font-semibold text-[14px] text-foreground">
                                                {subject.name}
                                            </TableCell>
                                            <TableCell className="text-center text-[13.5px]">
                                                {subject.group_name &&
                                                subject.group_name !==
                                                    "Common" ? (
                                                    <span className="font-medium text-foreground">
                                                        {subject.group_name}
                                                    </span>
                                                ) : (
                                                    <span className="text-text-muted">
                                                        Common
                                                    </span>
                                                )}
                                            </TableCell>
                                            <TableCell className="text-center">
                                                <Badge
                                                    variant={
                                                        subject.is_optional
                                                            ? "secondary"
                                                            : "neutral"
                                                    }
                                                >
                                                    {subject.is_optional
                                                        ? "Optional"
                                                        : "Mandatory"}
                                                </Badge>
                                            </TableCell>
                                            <TableCell className="text-right">
                                                <div className="flex justify-end gap-1">
                                                    <Button
                                                        type="button"
                                                        variant="ghost"
                                                        size="icon-sm"
                                                        className="size-9 text-text-secondary hover:text-foreground"
                                                        onClick={() =>
                                                            openEdit(subject)
                                                        }
                                                        aria-label={`Edit ${subject.name}`}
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
                                                        className="size-9 text-destructive hover:bg-destructive/10 hover:text-destructive"
                                                        onClick={() =>
                                                            handleDelete(
                                                                subject
                                                            )
                                                        }
                                                        aria-label={`Delete ${subject.name}`}
                                                    >
                                                        <Trash2
                                                            className="size-3.5"
                                                            strokeWidth={1.75}
                                                        />
                                                    </Button>
                                                </div>
                                            </TableCell>
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
                        </div>
                    </section>
                )}

                {/* Empty State when no classes exist */}
                {classes.length === 0 && !loading && (
                    <EmptyState
                        icon={BookOpen}
                        title="No classes created yet"
                        description="Create at least one class before adding subjects."
                        action={{
                            label: "Add first class",
                            icon: Plus,
                            variant: "default",
                            href: "/classes",
                        }}
                    />
                )}

                {/* Empty State when class has no subjects */}
                {selectedClass && subjects.length === 0 && !loading && (
                    <EmptyState
                        icon={BookOpen}
                        title="No subjects registered"
                        description={`Add subjects for ${activeClass?.name || "this class"}. You can then set marks, pass marks, components, and weights under Examinations → Subjects & marks.`}
                        action={{
                            label: "Add first subject",
                            icon: Plus,
                            variant: "default",
                            onClick: () => {
                                setEditingSubject(null);
                                setForm(defaultSubject);
                                setDialogOpen(true);
                            },
                        }}
                    />
                )}
            </div>

            <ConfirmDialog
                open={confirmState.open}
                onOpenChange={(open) =>
                    setConfirmState((prev) => ({ ...prev, open }))
                }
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
        </>
    );
}
