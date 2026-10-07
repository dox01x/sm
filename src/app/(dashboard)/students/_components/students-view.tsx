"use client";

import {
    useCallback,
    useActionState,
    useEffect,
    useRef,
    useState,
    useTransition,
} from "react";
import { useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import type { Class, Section, Student } from "@/lib/database.types";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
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
    GraduationCap,
    Upload,
    RefreshCw,
    Search,
    Phone,
    ChevronLeft,
    ChevronRight,
    Printer,
    FileText,
    CreditCard,
    ChevronDown,
} from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "sonner";
import Papa from "papaparse";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { prefetchStudentProfile } from "@/components/students/student-profile-sheet";
import { AddressPicker } from "@/components/common/address-picker";
import { Home, Bus, School, Clock, Building2 } from "lucide-react";
import {
    DropdownMenu,
    DropdownMenuTrigger,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { printHtml } from "@/lib/print-utils";
import {
    generateStudentRosterHtml,
    generateBulkIdCardsHtml,
    generateAdmissionFormHtml,
} from "@/lib/print-document-builder";
import { createClient } from "@/lib/supabase/client";
import {
    saveStudentAction,
    quickAddStudentAction,
    deleteStudentAction,
    transferStudentAction,
    importStudentsFromCsvAction,
    importStudentsFromSheetsAction,
} from "@/features/students/actions";

const StudentProfileSheet = dynamic(
    () => import("@/components/students/student-profile-sheet").then((m) => m.StudentProfileSheet),
    { ssr: false }
);

const EMPTY_FORM = {
    roll: "",
    name: "",
    group_name: "None",
    student_id: "",
    gender: "",
    father_name: "",
    mother_name: "",
    date_of_birth: "",
    phone: "",
    address: "",
    blood_group: "",
    residence_type: "non_residential",
    uses_transport: false,
    transport_route: "",
    pickup_point: "",
    vehicle_no: "",
    dormitory_info: "",
};

type UrlParamKey = "classId" | "sectionId" | "page" | "q" | "studentId";

export interface StudentsViewProps {
    classes: Class[];
    sections: Section[];
    allSections: Section[];
    selectedClassId: string;
    selectedSectionId: string;
    searchQuery: string;
    page: number;
    pageSize: number;
    totalCount: number;
    students: Student[];
    initialProfileStudentId: string | null;
}

export function StudentsView({
    classes,
    sections,
    allSections,
    selectedClassId,
    selectedSectionId,
    searchQuery,
    page,
    pageSize,
    totalCount,
    students,
    initialProfileStudentId,
}: StudentsViewProps) {
    const router = useRouter();
    const [isNavigating, startNavigation] = useTransition();

    // ── URL-driven selection ───────────────────────────────────────────────
    const navigate = useCallback(
        (overrides: Partial<Record<UrlParamKey, string | null>>) => {
            const current: Record<UrlParamKey, string | null> = {
                classId: selectedClassId,
                sectionId: selectedSectionId,
                page: page > 1 ? String(page) : null,
                q: searchQuery || null,
                studentId: null,
            };
            const next = new URLSearchParams();
            for (const key of Object.keys(current) as UrlParamKey[]) {
                const value = overrides[key] !== undefined ? overrides[key] : current[key];
                if (value) next.set(key, value);
            }
            const qs = next.toString();
            startNavigation(() => {
                router.push(`/students${qs ? `?${qs}` : ""}`, { scroll: false });
            });
        },
        [router, selectedClassId, selectedSectionId, page, searchQuery]
    );

    // ── Profile sheet (deep-link aware) ────────────────────────────────────
    const [profileStudentId, setProfileStudentId] = useState<string | null>(
        initialProfileStudentId
    );
    const [profileDialogOpen, setProfileDialogOpen] = useState(
        Boolean(initialProfileStudentId)
    );

    useEffect(() => {
        if (!initialProfileStudentId) return;
        setProfileDialogOpen(true);
        const sp = new URLSearchParams(window.location.search);
        sp.delete("studentId");
        router.replace(`/students${sp.toString() ? `?${sp}` : ""}`, { scroll: false });
    }, [initialProfileStudentId, router]);

    // ── Add / Edit dialog ──────────────────────────────────────────────────
    const [dialogOpen, setDialogOpen] = useState(false);
    const [editingStudent, setEditingStudent] = useState<Student | null>(null);
    const [form, setForm] = useState({ ...EMPTY_FORM });
    const rollInputRef = useRef<HTMLInputElement>(null);
    const [formState, formAction, savePending] = useActionState(saveStudentAction, null);

    useEffect(() => {
        if (!formState) return;
        if (formState.success) {
            toast.success(formState.message ?? "Saved");
            setForm({ ...EMPTY_FORM });
            setEditingStudent(null);
            setDialogOpen(false);
        } else {
            toast.error(formState.message ?? "Failed to save student");
        }
    }, [formState]);

    const openCreateDialog = useCallback(() => {
        setForm({ ...EMPTY_FORM });
        setEditingStudent(null);
        setDialogOpen(true);
        setTimeout(() => rollInputRef.current?.focus(), 100);
    }, []);

    const openEditDialog = useCallback((student: Student) => {
        setEditingStudent(student);
        setForm({
            roll: student.roll,
            name: student.name,
            group_name: student.group_name || "None",
            student_id: student.student_id || "",
            gender: student.gender || "",
            father_name: student.father_name || "",
            mother_name: student.mother_name || "",
            date_of_birth: student.date_of_birth || "",
            phone: student.phone || "",
            address: student.address || "",
            blood_group: student.blood_group || "",
            residence_type: student.residence_type || "non_residential",
            uses_transport: Boolean(student.uses_transport),
            transport_route: student.transport_route || "",
            pickup_point: student.pickup_point || "",
            vehicle_no: student.vehicle_no || "",
            dormitory_info: student.dormitory_info || "",
        });
        setDialogOpen(true);
    }, []);

    // ── Quick-add row ──────────────────────────────────────────────────────
    const quickAddRollRef = useRef<HTMLInputElement>(null);
    const quickAddFormRef = useRef<HTMLFormElement>(null);
    const [quickAdd, setQuickAdd] = useState({ roll: "", name: "" });
    const [qaState, qaAction, qaPending] = useActionState(quickAddStudentAction, null);

    useEffect(() => {
        if (!qaState) return;
        if (qaState.success) {
            toast.success(qaState.message ?? "Added");
            setQuickAdd({ roll: "", name: "" });
            setTimeout(() => quickAddRollRef.current?.focus(), 100);
        } else {
            toast.error(qaState.message ?? "Failed to add student");
        }
    }, [qaState]);

    // ── Transfer dialog ────────────────────────────────────────────────────
    const [transferDialogOpen, setTransferDialogOpen] = useState(false);
    const [transferStudentRow, setTransferStudentRow] = useState<Student | null>(null);
    const [transferTargetClass, setTransferTargetClass] = useState("");
    const [transferTargetSection, setTransferTargetSection] = useState("");
    const [transferRoll, setTransferRoll] = useState("");
    const [transferring, setTransferring] = useState(false);

    const transferTargetSections = transferTargetClass
        ? allSections.filter((s) => s.class_id === transferTargetClass)
        : [];

    useEffect(() => {
        if (!transferTargetClass) return;
        setTransferTargetSection(transferTargetSections[0]?.id ?? "");
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [transferTargetClass]);

    const openTransferDialog = useCallback((student: Student) => {
        setTransferStudentRow(student);
        setTransferTargetClass(student.class_id);
        setTransferRoll(student.roll);
        setTransferDialogOpen(true);
    }, []);

    const handleTransfer = async () => {
        if (
            !transferStudentRow ||
            !transferTargetClass ||
            !transferTargetSection ||
            !transferRoll.trim()
        ) {
            toast.error("Please fill all fields");
            return;
        }
        setTransferring(true);
        try {
            const res = await transferStudentAction({
                student_id: transferStudentRow.id,
                target_class_id: transferTargetClass,
                target_section_id: transferTargetSection,
                new_roll: transferRoll.trim(),
            });
            if (res.success) {
                toast.success(res.message ?? "Student transferred successfully");
                setTransferDialogOpen(false);
            } else {
                toast.error(res.message ?? "Failed to transfer student");
            }
        } finally {
            setTransferring(false);
        }
    };

    // ── Delete ─────────────────────────────────────────────────────────────
    const [confirmState, setConfirmState] = useState<{
        open: boolean;
        title: string;
        description: string;
        onConfirm: () => void;
    }>({ open: false, title: "", description: "", onConfirm: () => {} });

    const handleDelete = (student: Student) => {
        setConfirmState({
            open: true,
            title: `Delete "${student.name}"?`,
            description: `Roll: ${student.roll}. This student and all associated marks will be permanently removed.`,
            onConfirm: async () => {
                const res = await deleteStudentAction(student.id);
                if (res.success) {
                    toast.success("Student record deleted");
                } else {
                    toast.error(res.message ?? "Failed to delete");
                }
                setConfirmState((prev) => ({ ...prev, open: false }));
            },
        });
    };

    // ── CSV import (parse locally, write via Server Action) ────────────────
    const handleCSVImport = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        e.target.value = "";
        if (!file || !selectedClassId || !selectedSectionId) return;
        Papa.parse<Record<string, string>>(file, {
            header: true,
            skipEmptyLines: true,
            complete: async (results) => {
                const rows = results.data.map((r) => ({
                    roll: String(r.roll ?? r.Roll ?? "").trim(),
                    name: String(r.name ?? r.Name ?? "").trim(),
                    group_name:
                        ["Science", "Arts", "Commerce"].includes(
                            String(r.group ?? r.Group ?? "").trim()
                        )
                            ? String(r.group ?? r.Group).trim()
                            : null,
                }));

                const res = await importStudentsFromCsvAction({
                    class_id: selectedClassId,
                    section_id: selectedSectionId,
                    rows,
                });

                if (res.success) {
                    toast.success(res.message ?? `${res.imported} students imported`);
                } else {
                    toast.error(res.message ?? "Import failed");
                }
            },
        });
    };

    // ── Google Sheets import + auto-sync (writes via Server Action) ────────
    const runSheetImport = useCallback(
        async (sheetId: string, range: string, persistConfig: boolean): Promise<number> => {
            const res = await fetch("/api/sheets", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ sheetId, range }),
            });
            const json = await res.json();
            if (!res.ok) throw new Error(json.error || "Failed to fetch sheet");

            const rows2d: string[][] = json.data || [];
            if (rows2d.length < 2) return 0;

            const headers = rows2d[0].map((h) => h.toLowerCase().trim());
            const rollIdx = headers.findIndex((h) => h === "roll");
            const nameIdx = headers.findIndex((h) => h === "name");
            if (rollIdx < 0 || nameIdx < 0) return 0;

            const grpIdx = headers.findIndex((h) => h === "group");
            const parsedRows = rows2d.slice(1).map((row) => {
                const rawGroup =
                    grpIdx >= 0 ? String(row[grpIdx] ?? "").trim() : "";
                return {
                    roll: String(row[rollIdx] ?? "").trim(),
                    name: String(row[nameIdx] ?? "").trim(),
                    group_name: ["Science", "Arts", "Commerce"].includes(rawGroup)
                        ? rawGroup
                        : null,
                };
            });

            const actionRes = await importStudentsFromSheetsAction({
                class_id: selectedClassId,
                section_id: selectedSectionId,
                sheet_id: sheetId,
                sheet_range: range,
                rows: parsedRows,
                persist_config: persistConfig,
            });
            if (!actionRes.success) throw new Error(actionRes.message ?? "Database upsert failed");
            return actionRes.imported ?? 0;
        },
        [selectedClassId, selectedSectionId]
    );

    const [importDialogOpen, setImportDialogOpen] = useState(false);
    const [sheetsForm, setSheetsForm] = useState({ sheetId: "", range: "" });
    const [sheetsLoading, setSheetsLoading] = useState(false);

    const handleGoogleSheetsFetch = async () => {
        if (!sheetsForm.sheetId || !sheetsForm.range) {
            toast.error("Sheet ID and Range are required");
            return;
        }
        if (!selectedClassId || !selectedSectionId) {
            toast.error("Select class and section first");
            return;
        }
        setSheetsLoading(true);
        try {
            const count = await runSheetImport(sheetsForm.sheetId, sheetsForm.range, true);
            if (count > 0) {
                toast.success(`${count} students imported from Google Sheets`);
                setImportDialogOpen(false);
            } else {
                toast.error("No data rows found");
            }
        } catch (err: unknown) {
            toast.error(err instanceof Error ? err.message : "Failed to fetch Google Sheets data");
        } finally {
            setSheetsLoading(false);
        }
    };

    // Auto-sync state machine (interval → silent re-import)
    const [autoSyncEnabled, setAutoSyncEnabled] = useState(false);
    const syncIntervalSec = 7;
    const [lastSyncTime, setLastSyncTime] = useState<Date | null>(null);
    const [syncStatus, setSyncStatus] = useState<"idle" | "syncing" | "error">("idle");
    const [bgSyncing, setBgSyncing] = useState(false);
    const autoSyncRef = useRef<ReturnType<typeof setInterval> | null>(null);

    useEffect(() => {
        if (autoSyncRef.current) {
            clearInterval(autoSyncRef.current);
            autoSyncRef.current = null;
        }

        if (!autoSyncEnabled || !sheetsForm.sheetId || !sheetsForm.range) {
            setSyncStatus("idle");
            return;
        }

        setSyncStatus("syncing");
        autoSyncRef.current = setInterval(async () => {
            try {
                setBgSyncing(true);
                await runSheetImport(sheetsForm.sheetId, sheetsForm.range, false);
                setLastSyncTime(new Date());
                setSyncStatus("idle");
            } catch {
                setSyncStatus("error");
            } finally {
                setBgSyncing(false);
            }
        }, syncIntervalSec * 1000);

        return () => {
            if (autoSyncRef.current) {
                clearInterval(autoSyncRef.current);
                autoSyncRef.current = null;
            }
        };
    }, [autoSyncEnabled, sheetsForm.sheetId, sheetsForm.range, syncIntervalSec, runSheetImport]);

    // ── Debounced server-side search ───────────────────────────────────────
    const [searchInput, setSearchInput] = useState(searchQuery);
    useEffect(() => {
        setSearchInput(searchQuery);
    }, [searchQuery]);

    useEffect(() => {
        if (searchInput === searchQuery) return;
        const t = setTimeout(() => {
            navigate({ q: searchInput.trim() || null, page: null });
        }, 400);
        return () => clearTimeout(t);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [searchInput]);

    // Numeric in-page ordering (rolls are text; DB orders lexically)
    const sortedStudents = [...students].sort((a, b) => {
        const na = Number.parseInt(a.roll, 10);
        const nb = Number.parseInt(b.roll, 10);
        if (!Number.isNaN(na) && !Number.isNaN(nb)) return na - nb;
        return a.roll.localeCompare(b.roll);
    });

    const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
    const rangeStart = totalCount === 0 ? 0 : (page - 1) * pageSize + 1;
    const rangeEnd = Math.min(totalCount, page * pageSize);

    const handlePrintRoster = async () => {
        if (!students || students.length === 0) {
            toast.error("No students to print in current view");
            return;
        }
        const supabase = createClient();
        const { data: school } = await supabase.from("school_info").select("*").limit(1).maybeSingle();
        const currentClass = classes.find((c) => c.id === selectedClassId);
        const currentSection = sections.find((s) => s.id === selectedSectionId);

        const html = generateStudentRosterHtml({
            className: currentClass?.name || "All Classes",
            sectionName: currentSection?.name || undefined,
            academicYear: String(new Date().getFullYear()),
            students: students,
            school: school,
        });
        printHtml(html);
    };

    const handlePrintBulkIdCards = async () => {
        if (!students || students.length === 0) {
            toast.error("No students to print in current view");
            return;
        }
        const supabase = createClient();
        const { data: school } = await supabase.from("school_info").select("*").limit(1).maybeSingle();
        const currentClass = classes.find((c) => c.id === selectedClassId);
        const currentSection = sections.find((s) => s.id === selectedSectionId);

        const cardsData = students.map((s) => ({
            id: s.id,
            name: s.name,
            roll: s.roll,
            studentId: s.student_id || s.roll,
            className: currentClass?.name || "—",
            sectionName: currentSection?.name || "—",
            bloodGroup: s.blood_group || undefined,
            guardianName: s.father_name || s.mother_name || undefined,
            emergencyPhone: s.phone || undefined,
            address: s.address || undefined,
            academicYear: String(new Date().getFullYear()),
        }));

        const html = generateBulkIdCardsHtml(cardsData, school);
        printHtml(html);
    };

    const handlePrintBlankAdmissionForm = async () => {
        const supabase = createClient();
        const { data: school } = await supabase.from("school_info").select("*").limit(1).maybeSingle();
        const currentClass = classes.find((c) => c.id === selectedClassId);
        const html = generateAdmissionFormHtml(
            currentClass ? { seekingClass: currentClass.name } : null,
            school
        );
        printHtml(html);
    };

    const fieldError = (key: string): string | undefined =>
        formState?.errors?.[key];

    return (
        <>
            <div className="space-y-6">
                <PageHeader
                    icon={GraduationCap}
                    title="Student Directory"
                    subtitle="Manage student enrollments, profiles, records, and transfers."
                    actions={
                        <div className="flex items-center gap-2 flex-wrap">
                            {bgSyncing && (
                                <span className="text-xs text-primary flex items-center font-medium bg-primary/10 px-2.5 py-1 rounded-lg">
                                    <RefreshCw className="h-3 w-3 mr-1.5 animate-spin" strokeWidth={2} /> Syncing
                                </span>
                            )}
                            <DropdownMenu>
                                <DropdownMenuTrigger asChild>
                                    <Button variant="outline" className="gap-2">
                                        <Printer className="h-4 w-4" strokeWidth={1.8} />
                                        Print Documents
                                        <ChevronDown className="h-3.5 w-3.5 opacity-60" />
                                    </Button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="end" className="w-56">
                                    <DropdownMenuItem onClick={handlePrintRoster} disabled={!students.length} className="gap-2 cursor-pointer">
                                        <FileText className="h-4 w-4 text-primary" />
                                        <span>Class Roster Register</span>
                                    </DropdownMenuItem>
                                    <DropdownMenuItem onClick={handlePrintBulkIdCards} disabled={!students.length} className="gap-2 cursor-pointer">
                                        <CreditCard className="h-4 w-4 text-primary" />
                                        <span>Bulk ID Cards (8-up A4)</span>
                                    </DropdownMenuItem>
                                    <DropdownMenuSeparator />
                                    <DropdownMenuItem onClick={handlePrintBlankAdmissionForm} className="gap-2 cursor-pointer">
                                        <School className="h-4 w-4 text-primary" />
                                        <span>Blank Admission Form</span>
                                    </DropdownMenuItem>
                                </DropdownMenuContent>
                            </DropdownMenu>
                            <Button
                                variant="outline"
                                onClick={() => setImportDialogOpen(true)}
                                disabled={!selectedSectionId}
                                className="gap-2"
                            >
                                <Upload className="h-4 w-4" strokeWidth={1.8} /> Import
                            </Button>
                            <Button
                                onClick={openCreateDialog}
                                disabled={!selectedSectionId}
                                className="gap-2 font-semibold shadow-xs"
                            >
                                <Plus size={16} strokeWidth={2} /> Add Student
                            </Button>
                        </div>
                    }
                />

                {/* Filter Funnel & Search Card */}
                <div className="bg-surface rounded-lg border border-border p-4 sm:p-5 flex flex-col md:flex-row items-stretch md:items-end justify-between gap-4">
                    <div className="flex items-end gap-3 flex-1 flex-wrap sm:flex-nowrap">
                        <div className="flex-1 min-w-[140px] space-y-1.5">
                            <Label className="text-xs font-semibold text-muted-foreground">Class</Label>
                            <Select
                                value={selectedClassId}
                                onValueChange={(v) => navigate({ classId: v, sectionId: null, page: null })}
                            >
                                <SelectTrigger className="w-full bg-background border-border text-sm font-medium">
                                    <SelectValue placeholder="Select class" />
                                </SelectTrigger>
                                <SelectContent>
                                    {classes.map((c) => (
                                        <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>

                        <div className="flex-1 min-w-[140px] space-y-1.5">
                            <Label className="text-xs font-semibold text-muted-foreground">Section</Label>
                            <Select
                                value={selectedSectionId}
                                onValueChange={(v) => navigate({ sectionId: v, page: null })}
                            >
                                <SelectTrigger className="w-full bg-background border-border text-sm font-medium">
                                    <SelectValue placeholder="Select section" />
                                </SelectTrigger>
                                <SelectContent>
                                    {sections.map((s) => (
                                        <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                    </div>

                    <div className="flex items-center gap-3 w-full md:w-auto">
                        <div className="relative flex-1 md:w-80">
                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
                            <Input
                                placeholder="Filter by name, roll, or ID..."
                                value={searchInput}
                                onChange={(e) => setSearchInput(e.target.value)}
                                className="pl-9 h-10 bg-background border-border text-sm"
                            />
                        </div>
                        {totalCount > 0 && (
                            <span className="h-10 px-3 bg-[var(--surface-sunken)] border border-border text-foreground font-semibold rounded-md shrink-0 text-xs flex items-center">
                                {rangeStart === rangeEnd
                                    ? `${rangeStart} of ${totalCount}`
                                    : `${rangeStart}–${rangeEnd}`}{" "}
                                / {totalCount} Students
                            </span>
                        )}
                    </div>
                </div>

                {/* Auto-sync indicator bar */}
                {autoSyncEnabled && (
                    <div className="rounded-lg border border-[var(--badge-success-border)] bg-[var(--badge-success-bg)] p-3 px-4 flex items-center justify-between">
                        <div className="flex items-center gap-2.5">
                            <span className="h-2 w-2 rounded-full bg-primary shrink-0" />
                            <p className="text-xs sm:text-sm text-[var(--badge-success-text)] font-medium">
                                Auto-Sync Active (every {syncIntervalSec}s)
                                {syncStatus === "syncing" && " — Syncing…"}
                                {lastSyncTime && syncStatus === "idle" && ` — Last sync: ${lastSyncTime.toLocaleTimeString()}`}
                            </p>
                        </div>
                        <Button variant="secondary" size="sm" onClick={() => setAutoSyncEnabled(false)}>
                            Stop Sync
                        </Button>
                    </div>
                )}

                {/* Add / Edit Student Modal Dialog */}
                <Dialog open={dialogOpen} onOpenChange={(open) => { setDialogOpen(open); if (!open) setEditingStudent(null); if (open) setTimeout(() => rollInputRef.current?.focus(), 100); }}>
                    <DialogContent className="w-[95vw] sm:max-w-2xl md:max-w-3xl lg:max-w-4xl max-h-[92vh] overflow-y-auto rounded-lg p-4 sm:p-6">
                        <DialogHeader>
                            <DialogTitle className="text-lg sm:text-xl font-bold">{editingStudent ? "Edit Student Profile" : "Register New Student"}</DialogTitle>
                        </DialogHeader>
                        <form action={formAction}>
                            <input type="hidden" name="class_id" value={selectedClassId} />
                            <input type="hidden" name="section_id" value={selectedSectionId} />
                            <input type="hidden" name="id" value={editingStudent?.id ?? ""} />
                            <div className="space-y-4 py-2">
                                {/* Basic Info: Roll, ID & Full Name */}
                                <div className="grid gap-3 grid-cols-1 sm:grid-cols-12">
                                    <div className="space-y-1.5 sm:col-span-3">
                                        <Label htmlFor="student-roll">Roll Number *</Label>
                                        <Input
                                            ref={rollInputRef}
                                            id="student-roll"
                                            name="roll"
                                            placeholder="e.g., 01"
                                            value={form.roll}
                                            onChange={(e) => setForm({ ...form, roll: e.target.value })}
                                            required
                                        />
                                        {fieldError("roll") && (
                                            <p className="text-[11px] font-semibold text-destructive">{fieldError("roll")}</p>
                                        )}
                                    </div>
                                    <div className="space-y-1.5 sm:col-span-3">
                                        <Label htmlFor="student-id">Student ID</Label>
                                        <Input
                                            id="student-id"
                                            name="student_id"
                                            placeholder="Auto-generated if empty"
                                            value={form.student_id}
                                            onChange={(e) => setForm({ ...form, student_id: e.target.value })}
                                        />
                                    </div>
                                    <div className="space-y-1.5 sm:col-span-6">
                                        <Label htmlFor="student-name">Student Full Name *</Label>
                                        <Input
                                            id="student-name"
                                            name="name"
                                            placeholder="Enter full legal name"
                                            value={form.name}
                                            onChange={(e) => setForm({ ...form, name: e.target.value })}
                                            required
                                        />
                                        {fieldError("name") && (
                                            <p className="text-[11px] font-semibold text-destructive">{fieldError("name")}</p>
                                        )}
                                    </div>
                                </div>

                                {/* Demographics & Contact */}
                                <div className="grid gap-3 grid-cols-1 sm:grid-cols-2 md:grid-cols-4">
                                    <div className="space-y-1.5">
                                        <Label>Gender</Label>
                                        <Select value={form.gender || "_none"} onValueChange={(v) => setForm({ ...form, gender: v === "_none" ? "" : v })}>
                                            <SelectTrigger><SelectValue placeholder="Select gender" /></SelectTrigger>
                                            <SelectContent>
                                                <SelectItem value="_none">Not specified</SelectItem>
                                                <SelectItem value="Male">Male</SelectItem>
                                                <SelectItem value="Female">Female</SelectItem>
                                            </SelectContent>
                                        </Select>
                                        <input type="hidden" name="gender" value={form.gender} />
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label>Date of Birth</Label>
                                        <Input type="date" name="date_of_birth" value={form.date_of_birth} onChange={(e) => setForm({ ...form, date_of_birth: e.target.value })} />
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label>Contact Phone</Label>
                                        <Input name="phone" placeholder="+880 1XXX XXXXXX" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
                                        {fieldError("phone") && (
                                            <p className="text-[11px] font-semibold text-destructive">{fieldError("phone")}</p>
                                        )}
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label>Blood Group</Label>
                                        <Input name="blood_group" placeholder="e.g., A+, B+, O+" value={form.blood_group} onChange={(e) => setForm({ ...form, blood_group: e.target.value })} />
                                    </div>
                                </div>

                                {/* Parents Info */}
                                <div className="grid gap-3 grid-cols-1 sm:grid-cols-2">
                                    <div className="space-y-1.5">
                                        <Label>Father&apos;s Name</Label>
                                        <Input name="father_name" placeholder="Father's full name" value={form.father_name} onChange={(e) => setForm({ ...form, father_name: e.target.value })} />
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label>Mother&apos;s Name</Label>
                                        <Input name="mother_name" placeholder="Mother's full name" value={form.mother_name} onChange={(e) => setForm({ ...form, mother_name: e.target.value })} />
                                    </div>
                                </div>

                                {/* Residence Type Selection */}
                                <div className="space-y-2 rounded-2xl border border-border/80 bg-muted/20 p-3.5 sm:p-4">
                                    <div className="flex items-center justify-between">
                                        <Label className="text-xs font-bold text-foreground flex items-center gap-1.5">
                                            <Home size={15} className="text-primary" />
                                            Residence Type *
                                        </Label>
                                        <span className="text-[11px] font-medium text-muted-foreground capitalize">
                                            {form.residence_type === "residential"
                                                ? "Residential"
                                                : form.residence_type === "day_care"
                                                ? "Day Care"
                                                : "Non-Residential"}
                                        </span>
                                    </div>
                                    <div className="grid grid-cols-3 gap-2 pt-1">
                                        {[
                                            { value: "non_residential", label: "Non-Residential", icon: School },
                                            { value: "residential", label: "Residential", icon: Building2 },
                                            { value: "day_care", label: "Day Care", icon: Clock },
                                        ].map((opt) => {
                                            const IconComp = opt.icon;
                                            const isSelected = form.residence_type === opt.value;
                                            return (
                                                <button
                                                    key={opt.value}
                                                    type="button"
                                                    onClick={() => setForm({ ...form, residence_type: opt.value })}
                                                    className={`flex flex-col items-center justify-center p-2.5 rounded-xl border transition-all text-center gap-1.5 ${
                                                        isSelected
                                                            ? "bg-primary text-primary-foreground border-primary shadow-xs font-semibold"
                                                            : "bg-background hover:bg-muted/60 text-muted-foreground border-border"
                                                    }`}
                                                >
                                                    <IconComp size={16} />
                                                    <span className="text-xs font-bold leading-tight">{opt.label}</span>
                                                </button>
                                            );
                                        })}
                                    </div>
                                    <input type="hidden" name="residence_type" value={form.residence_type} />

                                    {/* Conditional Transport Details for Non-Residential & Day Care */}
                                    {(form.residence_type === "non_residential" || form.residence_type === "day_care") && (
                                        <div className="mt-3 pt-3 border-t border-border/50 space-y-3">
                                            <div className="flex items-center justify-between">
                                                <div className="flex items-center gap-2">
                                                    <Bus size={15} className="text-amber-500" />
                                                    <div>
                                                        <Label className="text-xs font-semibold text-foreground cursor-pointer">
                                                            Uses School Transport
                                                        </Label>
                                                        <p className="text-[10px] text-muted-foreground">Enable if student uses school bus or van service</p>
                                                    </div>
                                                </div>
                                                <div className="flex items-center gap-1 bg-background p-1 rounded-lg border border-border">
                                                    <button
                                                        type="button"
                                                        onClick={() => setForm({ ...form, uses_transport: true })}
                                                        className={`px-3 py-1 text-xs rounded-md font-semibold transition-all ${
                                                            form.uses_transport
                                                                ? "bg-emerald-600 text-white shadow-xs"
                                                                : "text-muted-foreground hover:text-foreground"
                                                        }`}
                                                    >
                                                        Yes
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => setForm({ ...form, uses_transport: false })}
                                                        className={`px-3 py-1 text-xs rounded-md font-semibold transition-all ${
                                                            !form.uses_transport
                                                                ? "bg-muted text-foreground shadow-xs"
                                                                : "text-muted-foreground hover:text-foreground"
                                                        }`}
                                                    >
                                                        No
                                                    </button>
                                                </div>
                                            </div>
                                            <input type="hidden" name="uses_transport" value={form.uses_transport ? "true" : "false"} />

                                            {form.uses_transport && (
                                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1 animate-in fade-in-50 duration-200">
                                                    <div className="space-y-1">
                                                        <Label className="text-[11px] text-muted-foreground font-medium">Transport Route</Label>
                                                        <Input
                                                            name="transport_route"
                                                            placeholder="e.g. Route 4 (Agrabad - Campus)"
                                                            value={form.transport_route}
                                                            onChange={(e) => setForm({ ...form, transport_route: e.target.value })}
                                                            className="h-8.5 text-xs bg-background"
                                                        />
                                                    </div>
                                                    <div className="space-y-1">
                                                        <Label className="text-[11px] text-muted-foreground font-medium">Pickup Point</Label>
                                                        <Input
                                                            name="pickup_point"
                                                            placeholder="e.g. GEC Circle / Gate 2"
                                                            value={form.pickup_point}
                                                            onChange={(e) => setForm({ ...form, pickup_point: e.target.value })}
                                                            className="h-8.5 text-xs bg-background"
                                                        />
                                                    </div>
                                                    <div className="space-y-1">
                                                        <Label className="text-[11px] text-muted-foreground font-medium">Vehicle / Bus No</Label>
                                                        <Input
                                                            name="vehicle_no"
                                                            placeholder="e.g. Bus-05 / Van-02"
                                                            value={form.vehicle_no}
                                                            onChange={(e) => setForm({ ...form, vehicle_no: e.target.value })}
                                                            className="h-8.5 text-xs bg-background"
                                                        />
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    )}

                                    {/* Conditional Dormitory Details for Residential */}
                                    {form.residence_type === "residential" && (
                                        <div className="mt-3 pt-3 border-t border-border/50 space-y-1.5 animate-in fade-in-50 duration-200">
                                            <Label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                                                <Building2 size={14} className="text-indigo-500" />
                                                Hostel / Dormitory & Room Info
                                            </Label>
                                            <Input
                                                name="dormitory_info"
                                                placeholder="e.g. Hall A, 3rd Floor, Room 302, Seat 2"
                                                value={form.dormitory_info}
                                                onChange={(e) => setForm({ ...form, dormitory_info: e.target.value })}
                                                className="h-8.5 text-xs bg-background"
                                            />
                                        </div>
                                    )}
                                </div>

                                {/* Cascading Address Picker */}
                                <AddressPicker
                                    value={form.address}
                                    onChange={(formatted) => setForm((p) => ({ ...p, address: formatted }))}
                                    name="address"
                                    idPrefix="student-reg"
                                />

                                <div className="space-y-1.5">
                                    <Label>Academic Stream / Group</Label>
                                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                                        {[{ value: "None", label: "General" }, { value: "Science", label: "Science" }, { value: "Arts", label: "Arts" }, { value: "Commerce", label: "Commerce" }].map((opt) => (
                                            <button
                                                key={opt.value}
                                                type="button"
                                                onClick={() => setForm({ ...form, group_name: opt.value })}
                                                className={`px-3 py-2 rounded-md text-xs font-semibold border transition-all text-center ${form.group_name === opt.value ? "bg-primary text-primary-foreground border-primary shadow-xs" : "bg-muted/40 hover:bg-muted text-muted-foreground border-border"}`}
                                            >
                                                {opt.label}
                                            </button>
                                        ))}
                                    </div>
                                    <input type="hidden" name="group_name" value={form.group_name} />
                                </div>
                            </div>

                            <DialogFooter>
                                <DialogClose asChild><Button type="button" variant="outline">Cancel</Button></DialogClose>
                                <Button type="submit" disabled={savePending}>
                                    {savePending ? "Saving..." : editingStudent ? "Update Record" : "Save Student"}
                                </Button>
                            </DialogFooter>
                        </form>
                    </DialogContent>
                </Dialog>

                {/* Student Profile Sheet */}
                <StudentProfileSheet
                    open={profileDialogOpen}
                    onOpenChange={setProfileDialogOpen}
                    studentId={profileStudentId}
                    onStudentUpdated={() => router.refresh()}
                    onRequestEdit={openEditDialog}
                    onRequestTransfer={openTransferDialog}
                    onRequestDelete={handleDelete}
                />

                {/* Transfer Dialog */}
                <Dialog open={transferDialogOpen} onOpenChange={setTransferDialogOpen}>
                    <DialogContent className="max-w-md">
                        <DialogHeader><DialogTitle>Transfer Student</DialogTitle></DialogHeader>
                        <div className="space-y-4 py-2">
                            <div className="p-3 rounded-lg bg-muted/40 border border-border">
                                <p className="text-xs text-muted-foreground">Transferring</p>
                                <p className="font-bold text-base text-foreground mt-0.5">{transferStudentRow?.name}</p>
                                <p className="text-xs text-muted-foreground mt-1">Roll: {transferStudentRow?.roll}</p>
                            </div>
                            <div className="space-y-1.5">
                                <Label>Target Class</Label>
                                <Select value={transferTargetClass} onValueChange={setTransferTargetClass}>
                                    <SelectTrigger><SelectValue placeholder="Select class" /></SelectTrigger>
                                    <SelectContent>
                                        {classes.map((c) => (
                                            <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                            <div className="space-y-1.5">
                                <Label>Target Section</Label>
                                <Select value={transferTargetSection} onValueChange={setTransferTargetSection} disabled={transferTargetSections.length === 0}>
                                    <SelectTrigger><SelectValue placeholder="Select section" /></SelectTrigger>
                                    <SelectContent>
                                        {transferTargetSections.map((s) => (
                                            <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                            <div className="space-y-1.5">
                                <Label>New Roll Number</Label>
                                <Input value={transferRoll} onChange={(e) => setTransferRoll(e.target.value)} placeholder="e.g., 01" />
                            </div>
                        </div>
                        <DialogFooter>
                            <DialogClose asChild><Button variant="outline">Cancel</Button></DialogClose>
                            <Button onClick={handleTransfer} disabled={transferring || !transferTargetClass || !transferTargetSection || !transferRoll.trim()}>
                                {transferring ? "Transferring..." : "Confirm Transfer"}
                            </Button>
                        </DialogFooter>
                    </DialogContent>
                </Dialog>

                {/* Import Dialog */}
                <Dialog open={importDialogOpen} onOpenChange={setImportDialogOpen}>
                    <DialogContent className="max-w-md">
                        <DialogHeader><DialogTitle>Import Students</DialogTitle></DialogHeader>
                        <Tabs defaultValue="csv" className="w-full">
                            <TabsList className="grid w-full grid-cols-2">
                                <TabsTrigger value="csv">CSV File</TabsTrigger>
                                <TabsTrigger value="sheets">Google Sheets</TabsTrigger>
                            </TabsList>

                            <TabsContent value="csv" className="space-y-4 pt-4 min-h-[220px] flex flex-col justify-between">
                                <p className="text-xs text-muted-foreground">
                                    Upload a CSV file with student data. Required headers: <strong className="font-mono bg-muted px-1.5 py-0.5 rounded text-foreground">roll</strong>, <strong className="font-mono bg-muted px-1.5 py-0.5 rounded text-foreground">name</strong>.
                                </p>
                                <div className="border-2 border-dashed border-border rounded-xl p-6 hover:bg-muted/40 transition-colors text-center cursor-pointer">
                                    <label className="flex flex-col items-center cursor-pointer w-full">
                                        <Upload className="h-8 w-8 text-muted-foreground mb-2" />
                                        <span className="font-semibold text-sm text-foreground">Click to upload CSV</span>
                                        <span className="text-xs text-muted-foreground mt-1">.csv spreadsheet files only</span>
                                        <input type="file" accept=".csv" className="hidden" onChange={handleCSVImport} />
                                    </label>
                                </div>
                            </TabsContent>

                            <TabsContent value="sheets" className="space-y-3 pt-4 min-h-[220px]">
                                <div className="space-y-2">
                                    <Input placeholder="Sheet ID or URL (docs.google.com/...)" value={sheetsForm.sheetId} onChange={(e) => {
                                        let val = e.target.value;
                                        const match = val.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
                                        if (match) val = match[1];
                                        setSheetsForm({ ...sheetsForm, sheetId: val });
                                    }} className="h-9" />
                                    <Input placeholder="Range (e.g., Sheet1!A1:C50)" value={sheetsForm.range} onChange={(e) => setSheetsForm({ ...sheetsForm, range: e.target.value })} className="h-9" />
                                </div>
                                <div className="flex justify-end gap-2 pt-3">
                                    <DialogClose asChild><Button variant="outline" size="sm">Cancel</Button></DialogClose>
                                    <Button size="sm" onClick={handleGoogleSheetsFetch} disabled={sheetsLoading}>
                                        {sheetsLoading ? "Importing..." : "Fetch & Import"}
                                    </Button>
                                </div>
                            </TabsContent>
                        </Tabs>
                    </DialogContent>
                </Dialog>

                {/* Empty State */}
                {!isNavigating && students.length === 0 && selectedSectionId && (
                    <div className="rounded-lg border border-dashed border-[var(--border-strong)] p-10 text-center bg-surface">
                        <div className="text-muted-foreground mb-3 flex items-center justify-center">
                            <GraduationCap className="w-10 h-10" strokeWidth={1.5} />
                        </div>
                        <h3 className="font-semibold text-base text-foreground mb-1">
                            {searchQuery ? "No students match your search" : "No students found in this section"}
                        </h3>
                        <p className="text-sm text-muted-foreground max-w-sm mx-auto mb-5 leading-relaxed">
                            {searchQuery
                                ? "Try a different name, roll number, or student ID."
                                : "Add students manually using the quick-add bar or import via CSV/Google Sheets."}
                        </p>
                        {!searchQuery && (
                            <Button onClick={openCreateDialog} size="default" className="gap-2">
                                <Plus size={16} /> Add First Student
                            </Button>
                        )}
                    </div>
                )}

                {/* Student Records List (Mobile Item Cards & Desktop Table) */}
                {students.length > 0 && (
                    <div className={`rounded-lg overflow-hidden border border-border bg-surface transition-opacity ${isNavigating ? "opacity-60 pointer-events-none" : ""}`}>
                        {/* Mobile Item Cards (< 768px) */}
                        <div className="md:hidden divide-y divide-border">
                            {sortedStudents.map((student) => (
                                <div
                                    key={student.id}
                                    className="flex items-center gap-3 p-4 min-h-[72px] hover:bg-[var(--surface-hover)] cursor-pointer active:bg-[var(--primary-tint)] transition-colors"
                                    onMouseEnter={() => prefetchStudentProfile(student.id)}
                                    onClick={() => { setProfileStudentId(student.id); setProfileDialogOpen(true); }}
                                >
                                    <div className="h-10 w-10 rounded-md bg-[var(--primary-tint)] text-primary border border-border flex items-center justify-center font-bold text-sm shrink-0">
                                        {student.name.charAt(0).toUpperCase()}
                                    </div>
                                    <div className="flex-1 min-w-0">
                                        <p className="font-semibold text-base text-foreground truncate">
                                            {student.name}
                                        </p>
                                        <p className="text-sm text-muted-foreground truncate">
                                            Roll {student.roll} {student.student_id ? `· ID: ${student.student_id}` : ""}
                                        </p>
                                    </div>
                                    {student.group_name && student.group_name !== "None" ? (
                                        <span className="inline-flex items-center h-6 px-2 text-xs font-medium rounded bg-[var(--surface-sunken)] border border-border text-foreground shrink-0">
                                            {student.group_name}
                                        </span>
                                    ) : (
                                        <span className="inline-flex items-center h-6 px-2 text-xs font-medium rounded bg-[var(--surface-sunken)] border border-border text-muted-foreground shrink-0">
                                            General
                                        </span>
                                    )}
                                </div>
                            ))}
                        </div>

                        {/* Desktop Table (>= 768px) */}
                        <div className="hidden md:block">
                            <Table containerClassName="border-0 rounded-none bg-transparent">
                                <TableHeader>
                                    <TableRow className="h-[44px] bg-[var(--surface-sunken)] border-b border-border">
                                        <TableHead className="w-20 text-center font-semibold text-[13px] text-muted-foreground">Roll</TableHead>
                                        <TableHead className="font-semibold text-[13px] text-muted-foreground">Student Name</TableHead>
                                        <TableHead className="font-semibold text-[13px] text-muted-foreground">Student ID</TableHead>
                                        <TableHead className="font-semibold text-[13px] text-muted-foreground">Gender</TableHead>
                                        <TableHead className="font-semibold text-[13px] text-muted-foreground">Contact Phone</TableHead>
                                        <TableHead className="font-semibold text-[13px] text-muted-foreground">Stream / Group</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {sortedStudents.map((student) => (
                                        <TableRow
                                            key={student.id}
                                            className="h-[48px] cursor-pointer hover:bg-[var(--surface-hover)] transition-colors group border-b border-border"
                                            onMouseEnter={() => prefetchStudentProfile(student.id)}
                                            onClick={() => { setProfileStudentId(student.id); setProfileDialogOpen(true); }}
                                        >
                                            <TableCell className="text-center font-mono text-sm font-semibold text-muted-foreground">
                                                {student.roll}
                                            </TableCell>
                                            <TableCell>
                                                <div className="flex items-center gap-2.5">
                                                    <div className="h-7 w-7 rounded-md bg-[var(--primary-tint)] text-primary border border-border flex items-center justify-center font-semibold text-xs shrink-0">
                                                        {student.name.charAt(0).toUpperCase()}
                                                    </div>
                                                    <div className="min-w-0">
                                                        <p className="font-semibold text-sm text-foreground truncate group-hover:text-primary transition-colors">
                                                            {student.name}
                                                        </p>
                                                        {student.father_name && (
                                                            <p className="text-xs text-muted-foreground truncate">
                                                                S/D of {student.father_name}
                                                            </p>
                                                        )}
                                                    </div>
                                                </div>
                                            </TableCell>
                                            <TableCell className="font-mono text-sm text-muted-foreground">
                                                {student.student_id || "—"}
                                            </TableCell>
                                            <TableCell className="text-muted-foreground text-sm">
                                                {student.gender || "—"}
                                            </TableCell>
                                            <TableCell className="font-mono text-sm text-muted-foreground">
                                                {student.phone ? (
                                                    <span className="flex items-center gap-1.5">
                                                        <Phone size={13} className="text-muted-foreground" /> {student.phone}
                                                    </span>
                                                ) : "—"}
                                            </TableCell>
                                            <TableCell className="text-sm font-medium text-foreground">
                                                {student.group_name && student.group_name !== "None" ? (
                                                    <span className="inline-flex items-center h-6 px-2 text-xs font-medium rounded bg-[var(--surface-sunken)] border border-border text-foreground">
                                                        {student.group_name}
                                                    </span>
                                                ) : (
                                                    <span className="inline-flex items-center h-6 px-2 text-xs font-medium rounded bg-[var(--surface-sunken)] border border-border text-muted-foreground">
                                                        General
                                                    </span>
                                                )}
                                            </TableCell>
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
                        </div>

                        {/* Quick-Add Row */}
                        <form
                            ref={quickAddFormRef}
                            action={qaAction}
                            className="flex items-center gap-2 p-3 bg-[var(--surface-sunken)] border-t border-border"
                        >
                            <input type="hidden" name="class_id" value={selectedClassId} />
                            <input type="hidden" name="section_id" value={selectedSectionId} />
                            <Input
                                ref={quickAddRollRef}
                                name="roll"
                                placeholder="Roll"
                                value={quickAdd.roll}
                                onChange={(e) => setQuickAdd({ ...quickAdd, roll: e.target.value })}
                                className="w-20 h-10 text-sm text-center font-mono font-bold bg-background"
                                onKeyDown={(e) => {
                                    if (e.key === "Enter") {
                                        e.preventDefault();
                                        document.getElementById("quick-add-name")?.focus();
                                    }
                                }}
                            />
                            <Input
                                id="quick-add-name"
                                name="name"
                                placeholder={qaPending ? "Adding..." : "Student name (Press Enter to add)"}
                                value={quickAdd.name}
                                onChange={(e) => setQuickAdd({ ...quickAdd, name: e.target.value })}
                                className="flex-1 h-10 text-sm bg-background"
                                onKeyDown={(e) => {
                                    if (e.key === "Enter") {
                                        e.preventDefault();
                                        quickAddFormRef.current?.requestSubmit();
                                    }
                                }}
                            />
                            <span className="text-xs text-muted-foreground font-semibold px-2 hidden sm:inline select-none">
                                Press ↵
                            </span>
                        </form>
                    </div>
                )}

                {/* Pagination */}
                {totalCount > 0 && totalPages > 1 && (
                    <div className="flex items-center justify-between">
                        <p className="text-xs text-muted-foreground font-medium">
                            Showing {rangeStart}–{rangeEnd} of {totalCount} students · Page {page} of {totalPages}
                        </p>
                        <div className="flex items-center gap-2">
                            <Button
                                variant="outline"
                                size="sm"
                                disabled={page <= 1 || isNavigating}
                                onClick={() => navigate({ page: String(page - 1) })}
                                className="gap-1"
                            >
                                <ChevronLeft size={14} /> Prev
                            </Button>
                            <Button
                                variant="outline"
                                size="sm"
                                disabled={page >= totalPages || isNavigating}
                                onClick={() => navigate({ page: String(page + 1) })}
                                className="gap-1"
                            >
                                Next <ChevronRight size={14} />
                            </Button>
                        </div>
                    </div>
                )}
            </div>

            <ConfirmDialog
                open={confirmState.open}
                onOpenChange={(open) => setConfirmState((prev) => ({ ...prev, open }))}
                title={confirmState.title}
                description={confirmState.description}
                confirmLabel="Delete"
                variant="destructive"
                onConfirm={confirmState.onConfirm}
            />
        </>
    );
}
