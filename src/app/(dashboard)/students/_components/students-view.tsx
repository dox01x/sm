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
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ROUTE_TERMINOLOGY } from "@/config/terminology";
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
    FileSpreadsheet,
    AlertCircle,
    Download,
    X,
    Eye,
    Pencil,
} from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { csvRow } from "@/lib/csv";
import { PageHeader } from "@/components/layout/page-header";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { prefetchStudentProfile } from "@/lib/students/prefetch-profile";
import { AddressPicker } from "@/components/common/address-picker";
import { Home, Bus, School, Clock, Building2 } from "lucide-react";
import {
    DropdownMenu,
} from "@/components/ui/dropdown-menu";
import { PrintPreviewModal } from "@/components/print/print-preview-modal";
import { getCachedSchoolInfo } from "@/lib/cache/master-data-cache";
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

const BLOOD_GROUP_OPTIONS = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"] as const;

function inferGenderFromSectionName(sectionName?: string | null): "" | "Male" | "Female" {
    if (!sectionName) return "";
    if (/\b(girls?|female)\b/i.test(sectionName)) return "Female";
    if (/\b(boys?|male)\b/i.test(sectionName)) return "Male";
    return "";
}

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
    guardian_email: "",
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
    classCounts: Record<string, number>;
    sectionCounts: Record<string, number>;
    selectedClassId: string;
    selectedSectionId: string;
    searchQuery: string;
    page: number;
    pageSize: number;
    totalCount: number;
    students: Student[];
    initialProfileStudentId: string | null;
    loadError?: string | null;
}

export function StudentsView({
    classes,
    sections,
    allSections,
    sectionCounts,
    selectedClassId,
    selectedSectionId,
    searchQuery,
    page,
    pageSize,
    totalCount,
    students,
    initialProfileStudentId,
    loadError,
}: StudentsViewProps) {
    const router = useRouter();
    const [isNavigating, startNavigation] = useTransition();
    const [printPreview, setPrintPreview] = useState<{ open: boolean; title: string; html: string; landscape?: boolean }>({
        open: false,
        title: "",
        html: "",
        landscape: false,
    });

    const defaultWriteSectionId =
        selectedSectionId && selectedSectionId !== "all"
            ? selectedSectionId
            : (sections.find((s) => (sectionCounts[s.id] ?? 0) > 0)?.id ?? sections[0]?.id ?? "");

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

    // ── Profile sheet & Deep Links ─────────────────────────────────────────
    const [profileStudentId, setProfileStudentId] = useState<string | null>(
        initialProfileStudentId
    );
    const [profileDialogOpen, setProfileDialogOpen] = useState(
        Boolean(initialProfileStudentId)
    );
    const [printMenuOpen, setPrintMenuOpen] = useState(false);
    const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
    const rollManualEditRef = useRef(false);
    const [admitExamDialogOpen, setAdmitExamDialogOpen] = useState(false);
    const [admitExamsLoading, setAdmitExamsLoading] = useState(false);
    const [admitExamOptions, setAdmitExamOptions] = useState<Array<{ id: string; name: string; scheduleCount: number }>>([]);
    const [selectedAdmitExamId, setSelectedAdmitExamId] = useState<string>("");

    useEffect(() => {
        setSelectedIds(new Set());
    }, [students]);

    const getNextSuggestedRoll = useCallback(
        (sectionId: string): string => {
            const scope =
                sectionId && sectionId !== "all"
                    ? students.filter((s) => s.section_id === sectionId)
                    : students;
            const nums = scope
                .map((s) => Number.parseInt(s.roll, 10))
                .filter((n) => Number.isFinite(n) && n > 0);
            const nextNum = nums.length > 0 ? Math.max(...nums) + 1 : 1;
            return String(nextNum).padStart(2, "0");
        },
        [students]
    );

    // ── Add / Edit dialog ──────────────────────────────────────────────────
    const [dialogOpen, setDialogOpen] = useState(false);
    const [editingStudent, setEditingStudent] = useState<Student | null>(null);
    const [formClassId, setFormClassId] = useState<string>(selectedClassId);
    const [formSectionId, setFormSectionId] = useState<string>(defaultWriteSectionId);
    const modalSections = allSections.filter((s) => s.class_id === formClassId);
    const [form, setForm] = useState({ ...EMPTY_FORM });
    const [clientErrors, setClientErrors] = useState<Record<string, string>>({});
    const rollInputRef = useRef<HTMLInputElement>(null);
    const [formState, formAction, savePending] = useActionState(saveStudentAction, null);

    const openStudentProfile = useCallback((studentId: string) => {
        setPrintMenuOpen(false);
        setProfileStudentId(studentId);
        setProfileDialogOpen(true);
    }, []);

    useEffect(() => {
        if (!formState) return;
        if (formState.success) {
            toast.success(formState.message ?? "Saved");
            setForm({ ...EMPTY_FORM });
            setClientErrors({});
            setEditingStudent(null);
            setDialogOpen(false);
        } else {
            if (formState.errors) {
                setClientErrors(formState.errors);
            }
            toast.error(formState.message ?? "Failed to save student");
        }
    }, [formState]);

    const openCreateDialog = useCallback(() => {
        setPrintMenuOpen(false);
        setClientErrors({});
        rollManualEditRef.current = false;
        const suggestedRoll = getNextSuggestedRoll(defaultWriteSectionId);
        const defaultSectionObj = allSections.find((s) => s.id === defaultWriteSectionId);
        const inferredGender = inferGenderFromSectionName(defaultSectionObj?.name);
        setForm({ ...EMPTY_FORM, roll: suggestedRoll, gender: inferredGender });
        setEditingStudent(null);
        setFormClassId(selectedClassId);
        setFormSectionId(defaultWriteSectionId);
        setDialogOpen(true);
        setTimeout(() => rollInputRef.current?.focus(), 100);
    }, [selectedClassId, defaultWriteSectionId, getNextSuggestedRoll, allSections]);

    useEffect(() => {
        const sp = new URLSearchParams(window.location.search);
        let changed = false;
        if (sp.has("studentId")) {
            setProfileDialogOpen(true);
            sp.delete("studentId");
            changed = true;
        }
        if (sp.get("action") === "new") {
            sp.delete("action");
            changed = true;
            if (defaultWriteSectionId) {
                openCreateDialog();
            } else {
                toast.info("Create a Section for this class before adding a student");
            }
        }
        if (changed) {
            router.replace(`/students${sp.toString() ? `?${sp}` : ""}`, { scroll: false });
        }
    }, [initialProfileStudentId, router, defaultWriteSectionId, openCreateDialog]);

    const openEditDialog = useCallback((student: Student) => {
        setPrintMenuOpen(false);
        setClientErrors({});
        setEditingStudent(student);
        setFormClassId(student.class_id || selectedClassId);
        setFormSectionId(student.section_id || defaultWriteSectionId);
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
            guardian_email: student.guardian_email || "",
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
    }, [defaultWriteSectionId, selectedClassId]);

    // ── Quick-add row ──────────────────────────────────────────────────────
    const quickAddRollRef = useRef<HTMLInputElement>(null);
    const quickAddFormRef = useRef<HTMLFormElement>(null);
    const [quickAdd, setQuickAdd] = useState({ roll: "", name: "" });
    const [quickAddSectionOverride, setQuickAddSectionOverride] = useState<string>("");
    const [qaState, qaAction, qaPending] = useActionState(quickAddStudentAction, null);

    const effectiveQuickAddSectionId =
        selectedSectionId && selectedSectionId !== "all"
            ? selectedSectionId
            : sections.some((s) => s.id === quickAddSectionOverride)
              ? quickAddSectionOverride
              : defaultWriteSectionId;
    const targetQuickAddSectionName =
        sections.find((s) => s.id === effectiveQuickAddSectionId)?.name ?? "";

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
        setTransferTargetSection((prev) =>
            transferTargetSections.some((s) => s.id === prev)
                ? prev
                : (transferTargetSections[0]?.id ?? "")
        );
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [transferTargetClass]);

    const openTransferDialog = useCallback((student: Student) => {
        setTransferStudentRow(student);
        setTransferTargetClass(student.class_id);
        setTransferTargetSection(student.section_id || "");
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
    }>({ open: false, title: "", description: "", onConfirm: () => { } });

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
    const handleCSVImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        e.target.value = "";
        if (!file || !selectedClassId || !defaultWriteSectionId) return;
        const Papa = (await import("papaparse")).default;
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
                    section_id: defaultWriteSectionId,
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
            if (!res.ok) {
                const errJson = (await res.json().catch(() => ({}))) as { error?: string };
                throw new Error(errJson.error || `Failed to fetch sheet (${res.status})`);
            }
            const json = await res.json();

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
                section_id: defaultWriteSectionId,
                sheet_id: sheetId,
                sheet_range: range,
                rows: parsedRows,
                persist_config: persistConfig,
            });
            if (!actionRes.success) throw new Error(actionRes.message ?? "Database upsert failed");
            return actionRes.imported ?? 0;
        },
        [selectedClassId, defaultWriteSectionId]
    );

    const [importDialogOpen, setImportDialogOpen] = useState(false);
    const [sheetsForm, setSheetsForm] = useState({ sheetId: "", range: "" });
    const [sheetsLoading, setSheetsLoading] = useState(false);

    const handleGoogleSheetsFetch = async () => {
        if (!sheetsForm.sheetId || !sheetsForm.range) {
            toast.error("Sheet ID and Range are required");
            return;
        }
        if (!selectedClassId || !defaultWriteSectionId) {
            toast.error("Select a Class and Section first");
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
        const trimmed = searchInput.trim();
        if (!trimmed && searchQuery) {
            navigate({ q: null, page: null });
            return;
        }
        const t = setTimeout(() => {
            navigate({ q: trimmed || null, page: null });
        }, 400);
        return () => clearTimeout(t);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [searchInput]);

    // Numeric in-page ordering (rolls are text; DB orders lexically)
    const sortedStudents = [...students].sort((a, b) => {
        const na = Number.parseInt(a.roll, 10);
        const nb = Number.parseInt(b.roll, 10);
        if (!Number.isNaN(na) && !Number.isNaN(nb)) return na - nb;
        return (a.roll || "").localeCompare(b.roll || "", undefined, { numeric: true });
    });

    const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
    const rangeStart = totalCount === 0 ? 0 : (page - 1) * pageSize + 1;
    const rangeEnd = Math.min(totalCount, page * pageSize);

    const handlePrintRoster = async () => {
        if (!students || students.length === 0) {
            toast.error("No students to print in current view");
            return;
        }
        const [school, { generateStudentRosterHtml }] = await Promise.all([
            getCachedSchoolInfo(),
            import("@/lib/print-document-builder"),
        ]);
        const currentClass = classes.find((c) => c.id === selectedClassId);
        const currentSection = sections.find((s) => s.id === selectedSectionId);
        const sectionLookup = new Map<string, string>();
        for (const sec of [...allSections, ...sections]) {
            if (sec.id && sec.name) sectionLookup.set(sec.id, sec.name);
        }

        let resolvedSectionName = currentSection?.name;
        if (!resolvedSectionName) {
            const distinctSectionIds = Array.from(
                new Set(sortedStudents.map((s) => s.section_id).filter((id): id is string => Boolean(id)))
            );
            if (distinctSectionIds.length === 1) {
                resolvedSectionName = sectionLookup.get(distinctSectionIds[0]);
            } else if (distinctSectionIds.length > 1) {
                const distinctNames = Array.from(
                    new Set(
                        distinctSectionIds
                            .map((id) => sectionLookup.get(id))
                            .filter((name): name is string => Boolean(name))
                    )
                ).sort((a, b) => a.localeCompare(b));
                resolvedSectionName = distinctNames.length > 0 ? distinctNames.join(", ") : "All Sections";
            } else if (sections.length === 1) {
                resolvedSectionName = sections[0].name;
            }
        }
        if (!resolvedSectionName) {
            resolvedSectionName = "All Sections";
        }

        const html = generateStudentRosterHtml({
            className: currentClass?.name || "All Classes",
            sectionName: resolvedSectionName,
            academicYear: school?.current_academic_year || String(new Date().getFullYear()),
            students: sortedStudents,
            school: school,
        });
        setPrintPreview({
            open: true,
            title: `Class Roster — ${currentClass?.name || "Students"}`,
            html,
            landscape: false,
        });
    };

    const handlePrintBulkIdCards = async (targetStudents?: Student[]) => {
        const list = targetStudents && targetStudents.length > 0 ? targetStudents : sortedStudents;
        if (!list || list.length === 0) {
            toast.error("No students to print in current view");
            return;
        }
        const [school, { generateBulkIdCardsHtml }] = await Promise.all([
            getCachedSchoolInfo(),
            import("@/lib/print-document-builder"),
        ]);
        const currentClass = classes.find((c) => c.id === selectedClassId);
        const currentSection = sections.find((s) => s.id === selectedSectionId);
        const academicYear = school?.current_academic_year || String(new Date().getFullYear());

        const cardsData = list.map((s) => {
            const stuClass = classes.find((c) => c.id === s.class_id) || currentClass;
            const stuSection =
                allSections.find((sec) => sec.id === s.section_id) ||
                sections.find((sec) => sec.id === s.section_id) ||
                currentSection;
            return {
                id: s.id,
                name: s.name,
                roll: s.roll,
                studentId: s.student_id || undefined,
                className: stuClass?.name || "—",
                sectionName: stuSection?.name || "—",
                bloodGroup: s.blood_group || undefined,
                photoUrl: s.photo_url || undefined,
                guardianName: s.father_name || s.mother_name || undefined,
                emergencyPhone: s.phone || undefined,
                address: s.address || undefined,
                academicYear,
            };
        });

        const html = generateBulkIdCardsHtml(cardsData, school);
        setPrintPreview({
            open: true,
            title: `Bulk Student ID Cards (${cardsData.length})`,
            html,
            landscape: false,
        });
    };

    const handleExportCsv = (targetStudents?: Student[]) => {
        const list = targetStudents && targetStudents.length > 0 ? targetStudents : sortedStudents;
        if (!list || list.length === 0) {
            toast.error("No students to export");
            return;
        }
        const currentClass = classes.find((c) => c.id === selectedClassId);
        const currentSection = sections.find((s) => s.id === selectedSectionId);
        const lines = [
            csvRow([
                "Roll",
                "Student ID",
                "Name",
                "Class",
                "Section",
                "Gender",
                "Father Name",
                "Mother Name",
                "DOB",
                "Phone",
                "Blood Group",
                "Group",
                "Residence",
                "Address",
            ]),
        ];
        for (const s of list) {
            const stuClass = classes.find((c) => c.id === s.class_id) || currentClass;
            const stuSection =
                allSections.find((sec) => sec.id === s.section_id) ||
                sections.find((sec) => sec.id === s.section_id) ||
                currentSection;
            lines.push(
                csvRow([
                    s.roll,
                    s.student_id || "",
                    s.name,
                    stuClass?.name || "",
                    stuSection?.name || "",
                    s.gender || "",
                    s.father_name || "",
                    s.mother_name || "",
                    s.date_of_birth || "",
                    s.phone || "",
                    s.blood_group || "",
                    s.group_name && s.group_name !== "None" ? s.group_name : "General",
                    s.residence_type || "",
                    s.address || "",
                ])
            );
        }
        const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `students_${(currentClass?.name || "roster").replace(/\s+/g, "_")}.csv`;
        a.click();
        URL.revokeObjectURL(url);
        toast.success(`Exported ${list.length} student record(s) to CSV`);
    };

    const toggleSelectStudent = (id: string) => {
        setSelectedIds((prev) => {
            const next = new Set(prev);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            return next;
        });
    };

    const toggleSelectAll = () => {
        if (selectedIds.size === sortedStudents.length && sortedStudents.length > 0) {
            setSelectedIds(new Set());
        } else {
            setSelectedIds(new Set(sortedStudents.map((s) => s.id)));
        }
    };

    const handlePrintBlankAdmissionForm = async () => {
        const [school, { generateAdmissionFormHtml }] = await Promise.all([
            getCachedSchoolInfo(),
            import("@/lib/print-document-builder"),
        ]);
        const currentClass = classes.find((c) => c.id === selectedClassId);
        const html = generateAdmissionFormHtml(
            currentClass ? { seekingClass: currentClass.name } : null,
            school
        );
        setPrintPreview({
            open: true,
            title: "Blank Admission Form",
            html,
            landscape: false,
        });
    };

    const openBulkAdmitDialog = async () => {
        if (!students || students.length === 0) {
            toast.error("No students to print in current view");
            return;
        }
        setAdmitExamDialogOpen(true);
        setAdmitExamsLoading(true);
        try {
            const supabase = createClient();
            const classIds = Array.from(new Set(sortedStudents.map((s) => s.class_id).filter(Boolean)));
            const [{ data: examsData }, { data: schedData }] = await Promise.all([
                supabase
                    .from("exams")
                    .select("id, name, created_at")
                    .order("created_at", { ascending: false }),
                classIds.length > 0
                    ? supabase
                        .from("exam_schedules")
                        .select("exam_id")
                        .in("class_id", classIds)
                    : Promise.resolve({ data: [] as Array<{ exam_id: string }> }),
            ]);
            const countMap = new Map<string, number>();
            for (const row of schedData || []) {
                if (row.exam_id) countMap.set(row.exam_id, (countMap.get(row.exam_id) || 0) + 1);
            }
            const opts = (examsData || []).map((ex) => ({
                id: ex.id,
                name: ex.name,
                scheduleCount: countMap.get(ex.id) || 0,
            }));
            setAdmitExamOptions(opts);
            const preferred = opts.find((o) => o.scheduleCount > 0) || opts[0];
            setSelectedAdmitExamId(preferred?.id || "");
        } catch (err) {
            console.error("[StudentsView] Failed to load exams for admit cards:", err);
            toast.error("Failed to load exam list");
        } finally {
            setAdmitExamsLoading(false);
        }
    };

    const handlePrintBulkAdmitCards = async (chosenExam?: { id: string; name: string }) => {
        if (!students || students.length === 0) {
            toast.error("No students to print in current view");
            return;
        }
        const supabase = createClient();
        const [school, { data: fallbackExam }, { generateBulkAdmitCardsHtml }] = await Promise.all([
            getCachedSchoolInfo(),
            chosenExam
                ? Promise.resolve({ data: chosenExam })
                : supabase
                    .from("exams")
                    .select("id, name")
                    .order("created_at", { ascending: false })
                    .limit(1)
                    .maybeSingle(),
            import("@/lib/print-document-builder"),
        ]);
        const targetExam = chosenExam || fallbackExam;

        const currentClass = classes.find((c) => c.id === selectedClassId);
        const currentSection = sections.find((s) => s.id === selectedSectionId);
        const classIds = Array.from(
            new Set(sortedStudents.map((s) => s.class_id).filter(Boolean))
        );

        const scheduleByClass = new Map<string, Array<{ date: string; day: string; subject: string; time: string; room?: string }>>();
        if (targetExam && classIds.length > 0) {
            const { data: schedRows } = await supabase
                .from("exam_schedules")
                .select("class_id, exam_date, start_time, end_time, subjects(name), rooms(name)")
                .eq("exam_id", targetExam.id)
                .in("class_id", classIds)
                .order("exam_date")
                .order("start_time");

            (schedRows || []).forEach((row) => {
                const subObj = row.subjects as unknown as { name?: string } | null;
                const roomObj = row.rooms as unknown as { name?: string } | null;
                const dObj = row.exam_date ? new Date(row.exam_date) : null;
                const d = dObj && !Number.isNaN(dObj.getTime())
                    ? dObj.toLocaleDateString("en-GB", {
                        day: "2-digit",
                        month: "short",
                        year: "numeric",
                    })
                    : "TBA";
                const day = dObj && !Number.isNaN(dObj.getTime())
                    ? dObj.toLocaleDateString("en-US", { weekday: "short" })
                    : "";
                const start = row.start_time ? String(row.start_time).slice(0, 5) : "";
                const end = row.end_time ? String(row.end_time).slice(0, 5) : "";
                const list = scheduleByClass.get(row.class_id) || [];
                list.push({
                    date: d,
                    day,
                    subject: subObj?.name || "Subject",
                    time: start && end ? `${start} - ${end}` : start || "TBA",
                    room: roomObj?.name || undefined,
                });
                scheduleByClass.set(row.class_id, list);
            });
        }

        const academicYear =
            school?.current_academic_year || String(new Date().getFullYear());

        const cardsData = sortedStudents.map((s) => {
            const stuClass = classes.find((c) => c.id === s.class_id) || currentClass;
            const stuSec =
                allSections.find((sec) => sec.id === s.section_id) ||
                sections.find((sec) => sec.id === s.section_id) ||
                currentSection;
            return {
                examName: targetExam?.name || "Upcoming Examination",
                academicYear,
                studentName: s.name,
                fatherName: s.father_name || undefined,
                className: stuClass?.name || "—",
                sectionName: stuSec?.name || undefined,
                roll: s.roll,
                studentId: s.student_id || undefined,
                studentPhotoUrl: s.photo_url || undefined,
                schedule: scheduleByClass.get(s.class_id) || [],
            };
        });

        const html = generateBulkAdmitCardsHtml(cardsData, school);
        setPrintPreview({
            open: true,
            title: `Bulk Admit Cards (${cardsData.length})`,
            html,
            landscape: false,
        });
    };

    const fieldError = (key: string): string | undefined => clientErrors[key];

    const clearFieldError = (key: string) => {
        setClientErrors((prev) => {
            if (!prev[key]) return prev;
            const next = { ...prev };
            delete next[key];
            return next;
        });
    };

    const handleStudentFormSubmit = (e: React.FormEvent<HTMLFormElement>) => {
        const nextErrors: Record<string, string> = {};
        if (!form.roll.trim()) {
            nextErrors.roll = "Roll number is required.";
        }
        if (form.name.trim().length < 2) {
            nextErrors.name = "Student full name must be at least 2 characters.";
        }
        const phone = form.phone.trim();
        if (phone) {
            const normalized = phone.replace(/[\s\-().]/g, "");
            const isValidBd =
                /^(\+?880|0)1[3-9]\d{8}$/.test(normalized) ||
                /^0\d{10}$/.test(normalized);
            if (!isValidBd) {
                nextErrors.phone = "Enter a valid Bangladeshi phone number.";
            }
        }
        const email = form.guardian_email.trim();
        if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            nextErrors.guardian_email = "Enter a valid guardian email address.";
        }
        if (Object.keys(nextErrors).length > 0) {
            e.preventDefault();
            setClientErrors(nextErrors);
            toast.error("Please correct the highlighted fields.");
        }
    };

    return (
        <>
            <div className="space-y-6">
                <PageHeader
                    icon={GraduationCap}
                    title={ROUTE_TERMINOLOGY["/students"].title}
                    actions={
                        <div className="flex items-center gap-2 flex-wrap">
                            {bgSyncing && (
                                <span className="text-xs text-primary flex items-center font-medium bg-primary/10 px-2.5 py-1 rounded-lg">
                                    <RefreshCw className="h-3 w-3 mr-1.5 animate-spin" strokeWidth={2} /> Syncing
                                </span>
                            )}
                            <DropdownMenu
                                open={printMenuOpen}
                                onOpenChange={setPrintMenuOpen}
                                align="end"
                                triggerClassName="gap-2"
                                options={[
                                    {
                                        label: "Class Roster Register",
                                        onClick: handlePrintRoster,
                                        Icon: <FileText className="h-4 w-4" />,
                                        disabled: !students.length,
                                    },
                                    {
                                        label: "Bulk ID Cards (8-up A4)",
                                        onClick: () => void handlePrintBulkIdCards(),
                                        Icon: <CreditCard className="h-4 w-4" />,
                                        disabled: !students.length,
                                    },
                                    {
                                        label: "Bulk Admit Cards (2-up A4)",
                                        onClick: () => void openBulkAdmitDialog(),
                                        Icon: <GraduationCap className="h-4 w-4" />,
                                        disabled: !students.length,
                                    },
                                    {
                                        label: "Blank Admission Form",
                                        onClick: handlePrintBlankAdmissionForm,
                                        Icon: <School className="h-4 w-4" />,
                                    },
                                ]}
                            >
                                <Printer className="h-4 w-4" strokeWidth={1.75} />
                                <span>Print Documents</span>
                            </DropdownMenu>
                            <Button
                                variant="outline"
                                onClick={() => handleExportCsv()}
                                disabled={!students.length}
                                className="gap-2"
                            >
                                <Download className="h-4 w-4" strokeWidth={1.75} /> Export CSV
                            </Button>
                            <Button
                                variant="outline"
                                onClick={() => {
                                    if (!defaultWriteSectionId) {
                                        toast.info("Create a Section for this class before importing students");
                                        return;
                                    }
                                    setImportDialogOpen(true);
                                }}
                                className="gap-2"
                            >
                                <Upload className="h-4 w-4" strokeWidth={1.75} /> Import
                            </Button>
                            <Button
                                onClick={() => {
                                    if (!defaultWriteSectionId) {
                                        toast.info("Create a Section for this class before adding a student");
                                        return;
                                    }
                                    openCreateDialog();
                                }}
                                className="gap-2"
                            >
                                <Plus size={16} strokeWidth={1.75} /> Add Student
                            </Button>
                        </div>
                    }
                />

                {loadError && (
                    <div className="rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5 text-sm text-destructive">
                            <AlertCircle className="h-4 w-4 shrink-0" />
                            <span>Failed to load full student directory: {loadError}</span>
                        </div>
                        <Button variant="outline" size="sm" onClick={() => router.refresh()}>
                            Retry
                        </Button>
                    </div>
                )}

                {/* Filter Funnel & Search Card */}
                <div className="bg-card rounded-xl border border-border p-4 sm:p-5 flex flex-col md:flex-row items-stretch md:items-end justify-between gap-4">
                    <div className="flex items-end gap-3 flex-1 flex-wrap sm:flex-nowrap">
                        <div className="flex-1 min-w-[140px] space-y-1.5">
                            <Label htmlFor="students-filter-class" className="text-xs font-semibold text-muted-foreground">Class</Label>
                            <Select
                                value={selectedClassId}
                                onValueChange={(v) => navigate({ classId: v, sectionId: "all", page: null })}
                            >
                                <SelectTrigger id="students-filter-class" className="w-full h-10 text-sm font-medium">
                                    <SelectValue placeholder="Select class" />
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

                        <div className="flex-1 min-w-[140px] space-y-1.5">
                            <Label htmlFor="students-filter-section" className="text-xs font-semibold text-muted-foreground">Section</Label>
                            <Select
                                value={selectedSectionId}
                                onValueChange={(v) => navigate({ sectionId: v, page: null })}
                            >
                                <SelectTrigger id="students-filter-section" className="w-full h-10 text-sm font-medium">
                                    <SelectValue placeholder="Select section" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="all">
                                        All Sections
                                    </SelectItem>
                                    {sections.map((s) => (
                                        <SelectItem key={s.id} value={s.id}>
                                            {s.name}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                    </div>

                    <div className="flex items-center gap-3 w-full md:w-auto">
                        <div className="relative flex-1 md:w-80">
                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
                            <Input aria-label="Search students" placeholder="Filter by name, roll, or ID..." value={searchInput} onChange={(e) => setSearchInput(e.target.value)}
                                className="pl-9 h-10 text-sm"
                            />
                        </div>
                        {selectedClassId && (
                            <span className="h-10 px-3 bg-[var(--surface-sunken)] border border-border text-foreground font-semibold rounded-lg shrink-0 text-xs flex items-center tabular-nums">
                                {totalCount} {totalCount === 1 ? "Student" : "Students"}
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
                <Dialog
                    open={dialogOpen}
                    onOpenChange={(open) => {
                        setDialogOpen(open);
                        if (!open) {
                            setEditingStudent(null);
                            setClientErrors({});
                        }
                        if (open) setTimeout(() => rollInputRef.current?.focus(), 100);
                    }}
                >
                    <DialogContent className="w-[95vw] sm:max-w-2xl md:max-w-3xl lg:max-w-4xl max-h-[92vh] flex flex-col overflow-hidden p-0 gap-0">
                        <DialogHeader className="shrink-0 px-4 sm:px-6 py-4 border-b border-border bg-card pr-12">
                            <DialogTitle className="text-lg sm:text-xl font-bold">{editingStudent ? "Edit Student Profile" : "Register New Student"}</DialogTitle>
                        </DialogHeader>
                        <form noValidate action={formAction} onSubmit={handleStudentFormSubmit} className="flex flex-col flex-1 min-h-0">
                            <input type="hidden" name="class_id" value={formClassId} />
                            <input type="hidden" name="section_id" value={formSectionId} />
                            <input type="hidden" name="id" value={editingStudent?.id ?? ""} />
                            <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 space-y-4">
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                    <div className="space-y-1.5">
                                        <Label htmlFor="student-modal-class">Class *</Label>
                                        <Select
                                            value={formClassId}
                                            onValueChange={(nextClassId) => {
                                                setFormClassId(nextClassId);
                                                const nextSections = allSections.filter((s) => s.class_id === nextClassId);
                                                const nextSec = nextSections[0];
                                                const nextSecId = nextSec?.id ?? "";
                                                setFormSectionId(nextSecId);
                                                if (!editingStudent) {
                                                    const inferred = inferGenderFromSectionName(nextSec?.name);
                                                    if (inferred) {
                                                        setForm((prev) => ({ ...prev, gender: inferred }));
                                                    }
                                                }
                                            }}
                                        >
                                            <SelectTrigger id="student-modal-class" className="h-10">
                                                <SelectValue placeholder="Select class" />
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
                                    {modalSections.length > 0 ? (
                                        <div className="space-y-1.5">
                                            <Label htmlFor="student-modal-section">Section *</Label>
                                            <Select
                                                value={formSectionId}
                                                onValueChange={(v) => {
                                                    setFormSectionId(v);
                                                    const chosenSection = modalSections.find((s) => s.id === v);
                                                    const inferred = inferGenderFromSectionName(chosenSection?.name);
                                                    setForm((prev) => ({
                                                        ...prev,
                                                        roll:
                                                            !editingStudent && !rollManualEditRef.current && formClassId === selectedClassId
                                                                ? getNextSuggestedRoll(v)
                                                                : prev.roll,
                                                        gender:
                                                            (!editingStudent || !prev.gender) && inferred
                                                                ? inferred
                                                                : prev.gender,
                                                    }));
                                                }}
                                            >
                                                <SelectTrigger id="student-modal-section" className="h-10">
                                                    <SelectValue placeholder="Select section" />
                                                </SelectTrigger>
                                                <SelectContent>
                                                    {modalSections.map((s) => (
                                                        <SelectItem key={s.id} value={s.id}>
                                                            {s.name}
                                                        </SelectItem>
                                                    ))}
                                                </SelectContent>
                                            </Select>
                                        </div>
                                    ) : (
                                        <div className="space-y-1.5">
                                            <Label>Section *</Label>
                                            <div className="h-10 px-3 rounded-md border border-destructive/40 bg-destructive/5 flex items-center text-xs text-destructive">
                                                No sections configured for this class
                                            </div>
                                        </div>
                                    )}
                                </div>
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
                                            aria-invalid={Boolean(fieldError("roll"))}
                                            aria-describedby={fieldError("roll") ? "student-roll-error" : undefined}
                                            className={fieldError("roll") ? "border-[var(--danger-border)] focus-visible:ring-[var(--danger)]" : undefined}
                                            onChange={(e) => {
                                                rollManualEditRef.current = true;
                                                clearFieldError("roll");
                                                setForm({ ...form, roll: e.target.value });
                                            }}
                                        />
                                        {fieldError("roll") && (
                                            <p id="student-roll-error" role="alert" className="text-xs text-[var(--danger-text)]">{fieldError("roll")}</p>
                                        )}
                                    </div>
                                    <div className="space-y-1.5 sm:col-span-3">
                                        <Label htmlFor="student-id">Student ID</Label>
                                        <Input id="student-id" name="student_id" placeholder="Auto-generated if empty" value={form.student_id} onChange={(e) => setForm({ ...form, student_id: e.target.value })}
                                        />
                                    </div>
                                    <div className="space-y-1.5 sm:col-span-6">
                                        <Label htmlFor="student-name">Student Full Name *</Label>
                                        <Input
                                            id="student-name"
                                            name="name"
                                            placeholder="Enter full legal name"
                                            value={form.name}
                                            aria-invalid={Boolean(fieldError("name"))}
                                            aria-describedby={fieldError("name") ? "student-name-error" : undefined}
                                            className={fieldError("name") ? "border-[var(--danger-border)] focus-visible:ring-[var(--danger)]" : undefined}
                                            onChange={(e) => {
                                                clearFieldError("name");
                                                setForm({ ...form, name: e.target.value });
                                            }}
                                        />
                                        {fieldError("name") && (
                                            <p id="student-name-error" role="alert" className="text-xs text-[var(--danger-text)]">{fieldError("name")}</p>
                                        )}
                                    </div>
                                </div>

                                {/* Demographics & Contact */}
                                <div className="grid gap-3 grid-cols-1 sm:grid-cols-2 md:grid-cols-4">
                                    <div className="space-y-1.5">
                                        <Label htmlFor="student-gender">Gender</Label>
                                        <Select value={form.gender || "_none"} onValueChange={(v) => setForm({ ...form, gender: v === "_none" ? "" : v })}>
                                            <SelectTrigger id="student-gender"><SelectValue placeholder="Select gender" /></SelectTrigger>
                                            <SelectContent>
                                                <SelectItem value="_none">Not specified</SelectItem>
                                                <SelectItem value="Male">Male</SelectItem>
                                                <SelectItem value="Female">Female</SelectItem>
                                            </SelectContent>
                                        </Select>
                                        <input type="hidden" name="gender" value={form.gender} />
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label htmlFor="student-dob">Date of Birth</Label>
                                        <Input id="student-dob" type="date" name="date_of_birth" value={form.date_of_birth} onChange={(e) => setForm({ ...form, date_of_birth: e.target.value })} />
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label htmlFor="student-phone">Contact Phone</Label>
                                        <Input
                                            id="student-phone"
                                            name="phone"
                                            placeholder="+880 1XXX XXXXXX"
                                            value={form.phone}
                                            aria-invalid={Boolean(fieldError("phone"))}
                                            aria-describedby={fieldError("phone") ? "student-phone-error" : undefined}
                                            className={fieldError("phone") ? "border-[var(--danger-border)] focus-visible:ring-[var(--danger)]" : undefined}
                                            onChange={(e) => {
                                                clearFieldError("phone");
                                                setForm({ ...form, phone: e.target.value });
                                            }}
                                        />
                                        {fieldError("phone") && (
                                            <p id="student-phone-error" role="alert" className="text-xs text-[var(--danger-text)]">{fieldError("phone")}</p>
                                        )}
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label htmlFor="student-guardian-email">Guardian Email (Portal OTP)</Label>
                                        <Input
                                            id="student-guardian-email"
                                            type="email"
                                            name="guardian_email"
                                            placeholder="guardian@email.com"
                                            value={form.guardian_email}
                                            aria-invalid={Boolean(fieldError("guardian_email"))}
                                            aria-describedby={fieldError("guardian_email") ? "student-email-error" : undefined}
                                            className={fieldError("guardian_email") ? "border-[var(--danger-border)] focus-visible:ring-[var(--danger)]" : undefined}
                                            onChange={(e) => {
                                                clearFieldError("guardian_email");
                                                setForm({ ...form, guardian_email: e.target.value });
                                            }}
                                        />
                                        {fieldError("guardian_email") && (
                                            <p id="student-email-error" role="alert" className="text-xs text-[var(--danger-text)]">{fieldError("guardian_email")}</p>
                                        )}
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label htmlFor="student-blood-group">Blood Group</Label>
                                        <Select
                                            value={form.blood_group || "_none"}
                                            onValueChange={(v) => setForm({ ...form, blood_group: v === "_none" ? "" : v })}
                                        >
                                            <SelectTrigger id="student-blood-group">
                                                <SelectValue placeholder="Select blood group" />
                                            </SelectTrigger>
                                            <SelectContent>
                                                <SelectItem value="_none">Not specified</SelectItem>
                                                {BLOOD_GROUP_OPTIONS.map((bg) => (
                                                    <SelectItem key={bg} value={bg}>
                                                        {bg}
                                                    </SelectItem>
                                                ))}
                                            </SelectContent>
                                        </Select>
                                        <input type="hidden" name="blood_group" value={form.blood_group} />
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
                                <div className="space-y-2 rounded-lg border border-border/80 bg-muted/20 p-3.5 sm:p-4">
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
                                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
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
                                                    className={`flex items-center justify-center gap-1.5 min-h-[40px] h-10 sm:h-[38px] px-2.5 sm:px-3 rounded-[var(--r-md)] border transition-colors text-xs font-semibold cursor-pointer ${isSelected
                                                        ? "bg-[var(--primary-tint)] text-primary border-primary/30"
                                                        : "bg-card hover:bg-surface-sunken text-text-secondary border-border"
                                                        }`}
                                                >
                                                    <IconComp size={15} />
                                                    <span className="leading-tight">{opt.label}</span>
                                                </button>
                                            );
                                        })}
                                    </div>
                                    <input type="hidden" name="residence_type" value={form.residence_type} />

                                    {/* Conditional Transport Details for Non-Residential & Day Care */}
                                    {(form.residence_type === "non_residential" || form.residence_type === "day_care") && (
                                        <div className="mt-3 pt-3 border-t border-border/50 space-y-3">
                                            <div className="flex flex-wrap items-center justify-between gap-2">
                                                <div className="flex items-center gap-2">
                                                    <Bus size={15} className="text-amber-500" />
                                                    <div>
                                                        <Label className="text-xs font-semibold text-foreground cursor-pointer">
                                                            Uses School Transport
                                                        </Label>
                                                        <p className="text-[10px] text-muted-foreground">Enable if student uses school bus or van service</p>
                                                    </div>
                                                </div>
                                                <div className="flex items-center gap-1 bg-surface-sunken p-1 rounded-[var(--r-md)] border border-border">
                                                    <button
                                                        type="button"
                                                        onClick={() => setForm({ ...form, uses_transport: true })}
                                                        className={`h-10 sm:h-7 px-3.5 sm:px-3 text-xs rounded-[var(--r-sm)] font-semibold transition-colors cursor-pointer ${form.uses_transport
                                                            ? "bg-[var(--primary-tint)] text-primary border border-primary/30"
                                                            : "text-text-secondary hover:text-foreground border border-transparent"
                                                            }`}
                                                    >
                                                        Yes
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => setForm({ ...form, uses_transport: false })}
                                                        className={`h-10 sm:h-7 px-3.5 sm:px-3 text-xs rounded-[var(--r-sm)] font-semibold transition-colors cursor-pointer ${!form.uses_transport
                                                            ? "bg-card text-foreground border border-border"
                                                            : "text-text-secondary hover:text-foreground border border-transparent"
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
                                                        <Label htmlFor="student-transport-route" className="text-[11px] text-muted-foreground font-medium">Transport Route</Label>
                                                        <Input id="student-transport-route" name="transport_route" placeholder="e.g. Route 1 (Basurhat Bazar - Campus)" value={form.transport_route} onChange={(e) => setForm({ ...form, transport_route: e.target.value })}
                                                            className="h-8.5 text-xs"
                                                        />
                                                    </div>
                                                    <div className="space-y-1">
                                                        <Label htmlFor="student-pickup-point" className="text-[11px] text-muted-foreground font-medium">Pickup Point</Label>
                                                        <Input id="student-pickup-point" name="pickup_point" placeholder="Main Gate" value={form.pickup_point} onChange={(e) => setForm({ ...form, pickup_point: e.target.value })}
                                                            className="h-8.5 text-xs"
                                                        />
                                                    </div>
                                                    <div className="space-y-1">
                                                        <Label htmlFor="student-vehicle-no" className="text-[11px] text-muted-foreground font-medium">Vehicle No</Label>
                                                        <Input id="student-vehicle-no" name="vehicle_no" placeholder="Bus-05" value={form.vehicle_no} onChange={(e) => setForm({ ...form, vehicle_no: e.target.value })}
                                                            className="h-8.5 text-xs"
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
                                                <Building2 size={14} className="text-primary" />
                                                Hostel Info
                                            </Label>
                                            <Input name="dormitory_info" placeholder="e.g. Hall A, 3rd Floor, Room 302, Seat 2" value={form.dormitory_info} onChange={(e) => setForm({ ...form, dormitory_info: e.target.value })}
                                                className="h-8.5 text-xs"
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
                                    <Label>Academic Group</Label>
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

                            <DialogFooter className="shrink-0 px-4 sm:px-6 py-3.5 border-t border-border bg-card">
                                <DialogClose asChild><Button type="button" variant="outline">Cancel</Button></DialogClose>
                                <Button type="submit" disabled={savePending || !formClassId || !formSectionId}>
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
                        <Tabs defaultValue="csv" className="w-full space-y-4">
                            <TabsList className="w-full justify-start border-b border-border">
                                <TabsTrigger value="csv" className="gap-2">
                                    <Upload className="h-4 w-4" strokeWidth={1.5} />
                                    CSV File
                                </TabsTrigger>
                                <TabsTrigger value="sheets" className="gap-2">
                                    <FileSpreadsheet className="h-4 w-4" strokeWidth={1.5} />
                                    Google Sheets
                                </TabsTrigger>
                            </TabsList>

                            <TabsContent value="csv" className="space-y-4 pt-4 min-h-[220px] flex flex-col justify-between">
                                <p className="text-xs text-muted-foreground">
                                    Upload a CSV file with student data. Required headers: <strong className="font-mono bg-muted px-1.5 py-0.5 rounded text-foreground">roll</strong>, <strong className="font-mono bg-muted px-1.5 py-0.5 rounded text-foreground">name</strong>.
                                </p>
                                <div className="border-2 border-dashed border-border rounded-lg p-6 hover:bg-muted/40 transition-colors text-center cursor-pointer">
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
                    <div className="rounded-lg border border-dashed border-[var(--border-strong)] p-10 text-center bg-card">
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

                {/* Bulk Selection Action Bar */}
                {selectedIds.size > 0 && (
                    <div className="rounded-lg border border-primary/30 bg-[var(--primary-tint)] px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-foreground">
                            <span className="inline-flex h-6 px-2 items-center justify-center rounded-md bg-primary text-primary-foreground font-mono text-xs tabular-nums">
                                {selectedIds.size}
                            </span>
                            <span>student(s) selected</span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                            <Button
                                type="button"
                                size="sm"
                                variant="default"
                                className="h-8 text-xs gap-1.5"
                                onClick={() =>
                                    void handlePrintBulkIdCards(
                                        sortedStudents.filter((s) => selectedIds.has(s.id))
                                    )
                                }
                            >
                                <CreditCard className="h-3.5 w-3.5" />
                                Print Selected ID Cards
                            </Button>
                            <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="h-8 text-xs gap-1.5 bg-background"
                                onClick={() =>
                                    handleExportCsv(
                                        sortedStudents.filter((s) => selectedIds.has(s.id))
                                    )
                                }
                            >
                                <Download className="h-3.5 w-3.5" />
                                Export Selected CSV
                            </Button>
                            <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                className="h-8 text-xs gap-1"
                                onClick={() => setSelectedIds(new Set())}
                            >
                                <X className="h-3.5 w-3.5" />
                                Clear
                            </Button>
                        </div>
                    </div>
                )}

                {/* Student Records List (Mobile Item Cards & Desktop Table) */}
                {students.length > 0 && (
                    <div className={`rounded-lg overflow-hidden border border-border bg-card transition-opacity ${isNavigating ? "opacity-60 pointer-events-none" : ""}`}>
                        {/* Mobile Item Cards (< 768px) */}
                        <div className="md:hidden divide-y divide-border">
                            {sortedStudents.map((student) => (
                                <div
                                    key={student.id}
                                    className="group flex items-center gap-3 p-4 min-h-[72px] hover:bg-[var(--surface-hover)] transition-colors duration-150"
                                    onMouseEnter={() => prefetchStudentProfile(student.id)}
                                >
                                    <div className="shrink-0 flex items-center">
                                        <Checkbox
                                            checked={selectedIds.has(student.id)}
                                            onCheckedChange={() => toggleSelectStudent(student.id)}
                                            aria-label={`Select ${student.name}`}
                                        />
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => openStudentProfile(student.id)}
                                        className="flex flex-1 items-center gap-3 min-w-0 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-md"
                                    >
                                        <div className="h-10 w-10 rounded-md bg-[var(--primary-tint)] text-primary border border-border group-hover:bg-primary group-hover:text-primary-foreground group-hover:border-primary flex items-center justify-center font-bold text-sm shrink-0 transition-colors duration-150">
                                            {student.name.charAt(0).toUpperCase()}
                                        </div>
                                        <div className="flex-1 min-w-0">
                                            <p className="font-semibold text-base text-foreground group-hover:text-primary transition-colors truncate">
                                                {student.name}
                                            </p>
                                            <p className="text-sm text-muted-foreground truncate">
                                                Roll {student.roll} {student.student_id ? `· ID: ${student.student_id}` : ""}
                                            </p>
                                        </div>
                                        {student.group_name && student.group_name !== "None" ? (
                                            <span className="text-xs text-muted-foreground shrink-0">
                                                {student.group_name}
                                            </span>
                                        ) : (
                                            <span className="text-xs text-muted-foreground shrink-0">
                                                General
                                            </span>
                                        )}
                                    </button>
                                </div>
                            ))}
                        </div>

                        {/* Desktop Table (>= 768px) */}
                        <div className="hidden md:block">
                            <Table containerClassName="border-0 rounded-none bg-transparent">
                                <TableHeader>
                                    <TableRow className="h-[44px] bg-[var(--surface-sunken)] border-b border-border">
                                        <TableHead className="w-10 text-center">
                                            <Checkbox
                                                checked={
                                                    sortedStudents.length > 0 &&
                                                    selectedIds.size === sortedStudents.length
                                                }
                                                onCheckedChange={toggleSelectAll}
                                                aria-label="Select all students"
                                            />
                                        </TableHead>
                                        <TableHead className="w-20 text-center ">Roll</TableHead>
                                        <TableHead>Student Name</TableHead>
                                        <TableHead>Student ID</TableHead>
                                        <TableHead>Gender</TableHead>
                                        <TableHead>Contact Phone</TableHead>
                                        <TableHead>Group</TableHead>
                                        <TableHead className="text-center whitespace-nowrap w-36">Actions</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {sortedStudents.map((student) => (
                                        <TableRow
                                            key={student.id}
                                            className="h-[50px] hover:bg-[var(--surface-hover)] transition-colors duration-150 group border-b border-border"
                                            onMouseEnter={() => prefetchStudentProfile(student.id)}
                                        >
                                            <TableCell className="text-center">
                                                <Checkbox
                                                    checked={selectedIds.has(student.id)}
                                                    onCheckedChange={() => toggleSelectStudent(student.id)}
                                                    aria-label={`Select ${student.name}`}
                                                />
                                            </TableCell>
                                            <TableCell className="relative text-center font-mono text-sm font-semibold text-muted-foreground group-hover:text-primary transition-colors before:absolute before:inset-y-0 before:left-0 before:w-[3px] before:bg-primary before:opacity-0 group-hover:before:opacity-100 before:transition-opacity">
                                                {student.roll}
                                            </TableCell>
                                            <TableCell>
                                                <button
                                                    type="button"
                                                    onClick={() => openStudentProfile(student.id)}
                                                    className="flex items-center gap-2.5 text-left w-full min-w-0 cursor-pointer rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                                >
                                                    <div className="h-7 w-7 rounded-md bg-[var(--primary-tint)] text-primary border border-border group-hover:bg-primary group-hover:text-primary-foreground group-hover:border-primary flex items-center justify-center font-semibold text-xs shrink-0 transition-colors duration-150">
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
                                                </button>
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
                                            <TableCell className="text-sm text-muted-foreground">
                                                {student.group_name && student.group_name !== "None" ? student.group_name : "General"}
                                            </TableCell>
                                            <TableCell className="text-center whitespace-nowrap">
                                                <div className="inline-flex items-center justify-center gap-1">
                                                    <Button
                                                        type="button"
                                                        variant="ghost"
                                                        size="xs"
                                                        className="gap-1 text-muted-foreground hover:text-foreground"
                                                        onClick={() => openStudentProfile(student.id)}
                                                    >
                                                        <Eye className="h-3.5 w-3.5" />
                                                        <span>View</span>
                                                    </Button>
                                                    <Button
                                                        type="button"
                                                        variant="ghost"
                                                        size="xs"
                                                        className="gap-1 text-muted-foreground hover:text-foreground"
                                                        onClick={() => openEditDialog(student)}
                                                    >
                                                        <Pencil className="h-3.5 w-3.5" />
                                                        <span>Edit</span>
                                                    </Button>
                                                </div>
                                            </TableCell>
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
                        </div>

                        {/* Quick-Add Row */}
                        {effectiveQuickAddSectionId && (
                            <form
                                ref={quickAddFormRef}
                                action={qaAction}
                                className="flex flex-wrap sm:flex-nowrap items-center gap-2 p-3 bg-[var(--surface-sunken)] border-t border-border"
                            >
                                <input type="hidden" name="class_id" value={selectedClassId} />
                                <input type="hidden" name="section_id" value={effectiveQuickAddSectionId} />
                                {selectedSectionId === "all" && targetQuickAddSectionName && (
                                    sections.length > 1 ? (
                                        <Select
                                            value={effectiveQuickAddSectionId}
                                            onValueChange={setQuickAddSectionOverride}
                                        >
                                            <SelectTrigger
                                                aria-label="Target section for quick add"
                                                className="h-10 w-auto min-w-[148px] text-xs font-medium bg-card shrink-0"
                                            >
                                                <SelectValue>
                                                    Adding to: {targetQuickAddSectionName}
                                                </SelectValue>
                                            </SelectTrigger>
                                            <SelectContent>
                                                {sections.map((sec) => (
                                                    <SelectItem key={sec.id} value={sec.id}>
                                                        Adding to: {sec.name}
                                                    </SelectItem>
                                                ))}
                                            </SelectContent>
                                        </Select>
                                    ) : (
                                        <Badge variant="secondary" className="h-7 px-2.5 text-xs shrink-0">
                                            Adding to: {targetQuickAddSectionName}
                                        </Badge>
                                    )
                                )}
                                <Input
                                    ref={quickAddRollRef}
                                    id="quick-add-roll"
                                    name="roll"
                                    aria-label="Roll number"
                                    placeholder="Roll"
                                    value={quickAdd.roll}
                                    onChange={(e) => setQuickAdd({ ...quickAdd, roll: e.target.value })}
                                    className="w-20 h-10 text-sm text-center font-mono font-bold shrink-0"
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
                                    aria-label="Student full name"
                                    placeholder={qaPending ? "Adding..." : "Student full name"}
                                    value={quickAdd.name}
                                    onChange={(e) => setQuickAdd({ ...quickAdd, name: e.target.value })}
                                    className="flex-1 min-w-[160px] h-10 text-sm"
                                    onKeyDown={(e) => {
                                        if (e.key === "Enter") {
                                            e.preventDefault();
                                            quickAddFormRef.current?.requestSubmit();
                                        }
                                    }}
                                />
                                <Button
                                    type="submit"
                                    size="sm"
                                    disabled={qaPending || !quickAdd.roll.trim() || !quickAdd.name.trim()}
                                    className="h-10 px-3.5 shrink-0"
                                >
                                    {qaPending ? "Adding..." : "Add"}
                                </Button>
                            </form>
                        )}
                    </div>
                )}

                {/* Pagination */}
                {totalCount > 0 && totalPages > 1 && (
                    <div className="flex items-center justify-between">
                        <p className="text-xs text-muted-foreground font-medium">
                            Showing {rangeStart}–{rangeEnd} of {totalCount} students · Page {page} of {totalPages}
                        </p>
                        <div className="flex items-center gap-2">
                            <Button variant="outline" size="sm" disabled={page <= 1 || isNavigating} onClick={() => navigate({ page: String(page - 1) })}
                                className="gap-1"
                            >
                                <ChevronLeft size={14} /> Prev
                            </Button>
                            <Button variant="outline" size="sm" disabled={page >= totalPages || isNavigating}
                                onClick={() => navigate({ page: String(page + 1) })}
                                className="gap-1"
                            >
                                Next <ChevronRight size={14} />
                            </Button>
                        </div>
                    </div>
                )}
            </div>

            <Dialog open={admitExamDialogOpen} onOpenChange={setAdmitExamDialogOpen}>
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>Print Bulk Admit Cards</DialogTitle>
                    </DialogHeader>
                    <div className="space-y-4 py-2">
                        <div className="space-y-1.5">
                            <Label>Select Examination</Label>
                            {admitExamsLoading ? (
                                <div className="h-9 px-3 rounded-md border border-border bg-muted/40 flex items-center text-xs text-muted-foreground">
                                    Loading examinations...
                                </div>
                            ) : admitExamOptions.length === 0 ? (
                                <div className="p-3 rounded-md border border-border bg-muted/40 text-xs text-muted-foreground">
                                    No examinations found. Admit cards will print with a blank schedule.
                                </div>
                            ) : (
                                <Select value={selectedAdmitExamId} onValueChange={setSelectedAdmitExamId}>
                                    <SelectTrigger>
                                        <SelectValue placeholder="Choose examination" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {admitExamOptions.map((ex) => (
                                            <SelectItem key={ex.id} value={ex.id}>
                                                {ex.name} ({ex.scheduleCount > 0 ? `${ex.scheduleCount} slots` : "No schedule"})
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            )}
                            <p className="text-xs text-muted-foreground">
                                Prints 2-up A4 admit cards for the {sortedStudents.length} student(s) currently listed.
                            </p>
                        </div>
                    </div>
                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={() => setAdmitExamDialogOpen(false)}>
                            Cancel
                        </Button>
                        <Button
                            type="button"
                            disabled={admitExamsLoading}
                            onClick={() => {
                                const chosen = admitExamOptions.find((e) => e.id === selectedAdmitExamId);
                                setAdmitExamDialogOpen(false);
                                void handlePrintBulkAdmitCards(chosen ? { id: chosen.id, name: chosen.name } : undefined);
                            }}
                            className="gap-1.5"
                        >
                            <Printer className="h-4 w-4" /> Print Admit Cards
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <ConfirmDialog
                open={confirmState.open}
                onOpenChange={(open) => setConfirmState((prev) => ({ ...prev, open }))}
                title={confirmState.title}
                description={confirmState.description}
                confirmLabel="Delete"
                variant="destructive"
                onConfirm={confirmState.onConfirm}
            />

            <PrintPreviewModal
                open={printPreview.open}
                onOpenChange={(open) => setPrintPreview((prev) => ({ ...prev, open }))}
                title={printPreview.title}
                html={printPreview.html}
                landscape={printPreview.landscape}
            />
        </>
    );
}
