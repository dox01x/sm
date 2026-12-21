"use client";

import {
  useActionState,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import type { Student } from "@/lib/database.types";
import { INSTITUTION_DEFAULTS, ROUTE_TERMINOLOGY } from "@/config/terminology";
import { cn, formatInstitutionName } from "@/lib/utils";
import { csvRow } from "@/lib/csv";
import { getCachedSchoolInfo } from "@/lib/cache/master-data-cache";
import { createClient } from "@/lib/supabase/client";
import { prefetchStudentProfile } from "@/lib/students/prefetch-profile";
import {
  deleteStudentAction,
  importStudentsFromCsvAction,
  importStudentsFromSheetsAction,
  quickAddStudentAction,
  saveStudentAction,
  transferStudentAction,
} from "@/features/students/actions";
import { PageHeader } from "@/components/layout/page-header";
import {
  SURFACE_ALERT_DANGER,
  SURFACE_ALERT_SUCCESS,
  SURFACE_MASTHEAD_ICON,
  SURFACE_MASTHEAD_OUTLINE,
  SURFACE_MASTHEAD_PRIMARY,
} from "@/components/ui/surface";
import {
  DASH_CARD,
  DASH_SECTION_TITLE,
} from "@/components/dashboard/dashboard-chrome";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { PrintPreviewModal } from "@/components/print/print-preview-modal";
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Download,
  ExternalLink,
  Eye,
  FileText,
  GraduationCap,
  MoreHorizontal,
  MoveRight,
  Pencil,
  Phone,
  Plus,
  Printer,
  RefreshCw,
  RotateCw,
  School,
  Search,
  Trash2,
  Upload,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  getTodayDhakaIso,
  validateAdmissionFile,
} from "@/lib/admission";
import { StudentKpiStrip } from "./student-kpi-strip";
import {
  StudentFormDialog,
  createEmptyStudentForm,
  inferGenderFromSectionName,
  inferProgrammeFromClassName,
  type StudentFormValues,
} from "./student-form-dialog";
import {
  BulkAdmitCardDialog,
  ImportStudentsDialog,
  TransferStudentDialog,
} from "./student-dialogs";
import type {
  StudentGenderFilter,
  StudentResidenceFilter,
  StudentsViewProps,
  UrlParamKey,
} from "./types";

const StudentProfileSheet = dynamic(
  () =>
    import("@/components/students/student-profile-sheet").then(
      (m) => m.StudentProfileSheet
    ),
  { ssr: false }
);

function StudentAvatar({
  name,
  photoUrl,
}: {
  name: string;
  photoUrl?: string | null;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const initial = (name.trim().charAt(0) || "S").toUpperCase();

  if (photoUrl && !imgFailed) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={photoUrl}
        alt={name}
        onError={() => setImgFailed(true)}
        className="size-9 rounded-lg object-cover border border-border shrink-0 bg-card"
      />
    );
  }

  return (
    <span
      aria-hidden="true"
      className="size-9 rounded-lg bg-[var(--accent)] text-[var(--accent-foreground)] border border-primary/20 group-hover:bg-primary group-hover:text-primary-foreground group-hover:border-primary flex items-center justify-center font-semibold text-[13.5px] shrink-0 transition-colors duration-150"
    >
      {initial}
    </span>
  );
}

function getResidenceShortLabel(student: Student): string | null {
  if (student.residence_type === "residential") return "Residential";
  if (student.residence_type === "day_care") return "Day care";
  if (student.uses_transport) return "Transport";
  return null;
}

export function StudentsView({
  classes,
  sections,
  allSections,
  classCounts,
  sectionCounts,
  selectedClassId,
  selectedSectionId,
  searchQuery,
  genderFilter,
  residenceFilter,
  page,
  pageSize,
  totalCount,
  students,
  schoolInfo,
  schoolStats,
  scopeStats,
  initialProfileStudentId,
  loadError,
}: StudentsViewProps) {
  const router = useRouter();
  const [isNavigating, startNavigation] = useTransition();
  const [printPreview, setPrintPreview] = useState<{
    open: boolean;
    title: string;
    html: string;
    landscape?: boolean;
  }>({
    open: false,
    title: "",
    html: "",
    landscape: false,
  });

  const selectedClass = useMemo(
    () => classes.find((c) => c.id === selectedClassId) ?? null,
    [classes, selectedClassId]
  );

  const selectedSection = useMemo(
    () =>
      selectedSectionId !== "all"
        ? sections.find((s) => s.id === selectedSectionId) ?? null
        : null,
    [sections, selectedSectionId]
  );

  const selectedSectionLabel = selectedSection?.name ?? "All sections";

  const sectionNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const sec of [...allSections, ...sections]) {
      if (sec.id && sec.name) map.set(sec.id, sec.name);
    }
    return map;
  }, [allSections, sections]);

  const defaultWriteSectionId =
    selectedSectionId && selectedSectionId !== "all"
      ? selectedSectionId
      : sections.find((s) => (sectionCounts[s.id] ?? 0) > 0)?.id ??
        sections[0]?.id ??
        "";

  // ── URL-driven navigation ────────────────────────────────────────────────
  const navigate = useCallback(
    (overrides: Partial<Record<UrlParamKey, string | null>>) => {
      const current: Record<UrlParamKey, string | null> = {
        classId: selectedClassId || null,
        sectionId: selectedSectionId !== "all" ? selectedSectionId : null,
        page: page > 1 ? String(page) : null,
        q: searchQuery || null,
        gender: genderFilter !== "all" ? genderFilter : null,
        residence: residenceFilter !== "all" ? residenceFilter : null,
        studentId: null,
      };
      const next = new URLSearchParams();
      for (const key of Object.keys(current) as UrlParamKey[]) {
        const value =
          overrides[key] !== undefined ? overrides[key] : current[key];
        if (value && value !== "all") {
          next.set(key, value);
        }
      }
      const qs = next.toString();
      startNavigation(() => {
        router.push(`/students${qs ? `?${qs}` : ""}`, { scroll: false });
      });
    },
    [
      router,
      selectedClassId,
      selectedSectionId,
      page,
      searchQuery,
      genderFilter,
      residenceFilter,
    ]
  );

  // ── Profile sheet & Selection ────────────────────────────────────────────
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
  const [admitExamOptions, setAdmitExamOptions] = useState<
    Array<{ id: string; name: string; scheduleCount: number }>
  >([]);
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

  // ── Display metadata ─────────────────────────────────────────────────────
  const displaySchoolName = formatInstitutionName(
    schoolInfo.name,
    INSTITUTION_DEFAULTS.name
  );
  const sessionYear =
    schoolInfo.current_academic_year?.trim() ||
    String(new Date().getFullYear());

  // ── Add / Edit dialog ────────────────────────────────────────────────────
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingStudent, setEditingStudent] = useState<Student | null>(null);
  const [formClassId, setFormClassId] = useState<string>(selectedClassId);
  const [formSectionId, setFormSectionId] = useState<string>(
    defaultWriteSectionId
  );
  const [form, setForm] = useState<StudentFormValues>(() =>
    createEmptyStudentForm(sessionYear)
  );
  const [studentPhoto, setStudentPhoto] = useState<File | null>(null);
  const [birthCertFile, setBirthCertFile] = useState<File | null>(null);
  const [otherDocFile, setOtherDocFile] = useState<File | null>(null);
  const [clientErrors, setClientErrors] = useState<Record<string, string>>({});
  const rollInputRef = useRef<HTMLInputElement>(null);
  const [formState, formAction, savePending] = useActionState(
    saveStudentAction,
    null
  );

  const openStudentProfile = useCallback((studentId: string) => {
    setPrintMenuOpen(false);
    setProfileStudentId(studentId);
    setProfileDialogOpen(true);
  }, []);

  useEffect(() => {
    if (!formState) return;
    if (formState.success) {
      toast.success(formState.message ?? "Saved");
      setForm(createEmptyStudentForm(sessionYear));
      setStudentPhoto(null);
      setBirthCertFile(null);
      setOtherDocFile(null);
      setClientErrors({});
      setEditingStudent(null);
      setDialogOpen(false);
    } else {
      if (formState.errors) {
        setClientErrors(formState.errors);
      }
      toast.error(formState.message ?? "Failed to save student");
    }
  }, [formState, sessionYear]);

  const openCreateDialog = useCallback(() => {
    setPrintMenuOpen(false);
    setClientErrors({});
    rollManualEditRef.current = false;
    const suggestedRoll = getNextSuggestedRoll(defaultWriteSectionId);
    const defaultSectionObj = allSections.find(
      (s) => s.id === defaultWriteSectionId
    );
    const inferredGender = inferGenderFromSectionName(defaultSectionObj?.name);
    const inferredProgramme = inferProgrammeFromClassName(selectedClass?.name);
    setForm({
      ...createEmptyStudentForm(sessionYear, getTodayDhakaIso()),
      roll: suggestedRoll,
      gender: inferredGender,
      programme: inferredProgramme,
    });
    setStudentPhoto(null);
    setBirthCertFile(null);
    setOtherDocFile(null);
    setEditingStudent(null);
    setFormClassId(selectedClassId);
    setFormSectionId(defaultWriteSectionId);
    setDialogOpen(true);
    setTimeout(() => rollInputRef.current?.focus(), 100);
  }, [
    selectedClassId,
    selectedClass?.name,
    defaultWriteSectionId,
    getNextSuggestedRoll,
    allSections,
    sessionYear,
  ]);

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
        toast.info("Create a section for this class before adding a student");
      }
    }
    if (changed) {
      router.replace(`/students${sp.toString() ? `?${sp}` : ""}`, {
        scroll: false,
      });
    }
  }, [initialProfileStudentId, router, defaultWriteSectionId, openCreateDialog]);

  const openEditDialog = useCallback(
    (student: Student) => {
      setPrintMenuOpen(false);
      setClientErrors({});
      setEditingStudent(student);
      setStudentPhoto(null);
      setBirthCertFile(null);
      setOtherDocFile(null);
      const stuClass = classes.find((c) => c.id === student.class_id);
      setFormClassId(student.class_id || selectedClassId);
      setFormSectionId(student.section_id || defaultWriteSectionId);
      setForm({
        roll: student.roll,
        name: student.name,
        student_name_bangla: student.student_name_bangla || "",
        student_id: student.student_id || "",
        gender: student.gender || "",
        date_of_birth: student.date_of_birth || "",
        birth_certificate_no: student.birth_certificate_no || "",
        religion: student.religion || "",
        blood_group: student.blood_group || "",
        nationality: student.nationality || "Bangladeshi",
        father_name: student.father_name || "",
        father_nid: student.father_nid || "",
        mother_name: student.mother_name || "",
        mother_nid: student.mother_nid || "",
        phone: student.phone || "",
        guardian_email: student.guardian_email || "",
        address: student.address || "",
        permanent_address: student.permanent_address || "",
        academic_year: student.academic_year || sessionYear,
        programme:
          student.programme || inferProgrammeFromClassName(stuClass?.name),
        shift: student.shift || "",
        group_name: student.group_name || "None",
        admission_date: student.admission_date || getTodayDhakaIso(),
        previous_institution: student.previous_institution || "",
        secondary_guardian_name: student.secondary_guardian_name || "",
        secondary_guardian_relation: student.secondary_guardian_relation || "",
        secondary_guardian_phone: student.secondary_guardian_phone || "",
        quotas: Array.isArray(student.quotas) ? student.quotas : [],
        other_quota_name: student.other_quota_name || "",
        notes: student.notes || "",
        residence_type: student.residence_type || "non_residential",
        uses_transport: Boolean(student.uses_transport),
        transport_route: student.transport_route || "",
        pickup_point: student.pickup_point || "",
        vehicle_no: student.vehicle_no || "",
        dormitory_info: student.dormitory_info || "",
      });
      setDialogOpen(true);
    },
    [classes, defaultWriteSectionId, selectedClassId, sessionYear]
  );

  // ── Quick-add row ────────────────────────────────────────────────────────
  const quickAddRollRef = useRef<HTMLInputElement>(null);
  const quickAddFormRef = useRef<HTMLFormElement>(null);
  const [quickAdd, setQuickAdd] = useState({ roll: "", name: "" });
  const [quickAddSectionOverride, setQuickAddSectionOverride] =
    useState<string>("");
  const [qaState, qaAction, qaPending] = useActionState(
    quickAddStudentAction,
    null
  );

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

  // ── Transfer dialog ──────────────────────────────────────────────────────
  const [transferDialogOpen, setTransferDialogOpen] = useState(false);
  const [transferStudentRow, setTransferStudentRow] = useState<Student | null>(
    null
  );
  const [transferTargetClass, setTransferTargetClass] = useState("");
  const [transferTargetSection, setTransferTargetSection] = useState("");
  const [transferRoll, setTransferRoll] = useState("");
  const [transferring, setTransferring] = useState(false);

  const transferTargetSections = useMemo(
    () =>
      transferTargetClass
        ? allSections.filter((s) => s.class_id === transferTargetClass)
        : [],
    [allSections, transferTargetClass]
  );

  useEffect(() => {
    if (!transferTargetClass) return;
    setTransferTargetSection((prev) =>
      transferTargetSections.some((s) => s.id === prev)
        ? prev
        : (transferTargetSections[0]?.id ?? "")
    );
  }, [transferTargetClass, transferTargetSections]);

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

  // ── Delete ───────────────────────────────────────────────────────────────
  const [confirmState, setConfirmState] = useState<{
    open: boolean;
    title: string;
    description: string;
    onConfirm: () => void;
  }>({
    open: false,
    title: "",
    description: "",
    onConfirm: () => {
      /* noop */
    },
  });

  const handleDelete = useCallback((student: Student) => {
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
  }, []);

  // ── CSV & Google Sheets import ───────────────────────────────────────────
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
          group_name: ["Science", "Arts", "Commerce"].includes(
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
          setImportDialogOpen(false);
        } else {
          toast.error(res.message ?? "Import failed");
        }
      },
    });
  };

  const runSheetImport = useCallback(
    async (
      sheetId: string,
      range: string,
      persistConfig: boolean
    ): Promise<number> => {
      const res = await fetch("/api/sheets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sheetId, range }),
      });
      if (!res.ok) {
        const errJson = (await res.json().catch(() => ({}))) as {
          error?: string;
        };
        throw new Error(
          errJson.error || `Failed to fetch sheet (${res.status})`
        );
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
      if (!actionRes.success)
        throw new Error(actionRes.message ?? "Database upsert failed");
      return actionRes.imported ?? 0;
    },
    [selectedClassId, defaultWriteSectionId]
  );

  const [importDialogOpen, setImportDialogOpen] = useState(false);
  const [sheetsForm, setSheetsForm] = useState({ sheetId: "", range: "" });
  const [sheetsLoading, setSheetsLoading] = useState(false);

  const handleGoogleSheetsFetch = async () => {
    if (!sheetsForm.sheetId || !sheetsForm.range) {
      toast.error("Sheet ID and range are required");
      return;
    }
    if (!selectedClassId || !defaultWriteSectionId) {
      toast.error("Select a class and section first");
      return;
    }
    setSheetsLoading(true);
    try {
      const count = await runSheetImport(
        sheetsForm.sheetId,
        sheetsForm.range,
        true
      );
      if (count > 0) {
        toast.success(`${count} students imported from Google Sheets`);
        setImportDialogOpen(false);
      } else {
        toast.error("No data rows found");
      }
    } catch (err: unknown) {
      toast.error(
        err instanceof Error
          ? err.message
          : "Failed to fetch Google Sheets data"
      );
    } finally {
      setSheetsLoading(false);
    }
  };

  // Auto-sync state machine
  const [autoSyncEnabled, setAutoSyncEnabled] = useState(false);
  const syncIntervalSec = 7;
  const [lastSyncTime, setLastSyncTime] = useState<Date | null>(null);
  const [syncStatus, setSyncStatus] = useState<"idle" | "syncing" | "error">(
    "idle"
  );
  const [bgSyncing, setBgSyncing] = useState(false);
  const autoSyncRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const syncInFlightRef = useRef(false);

  // Stop auto-sync and clear sheet target whenever class/section filter changes
  // so a sheet linked to Class A is never imported into Class B.
  useEffect(() => {
    setAutoSyncEnabled(false);
    setSheetsForm({ sheetId: "", range: "" });
    setSyncStatus("idle");
  }, [selectedClassId, selectedSectionId]);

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
      if (syncInFlightRef.current) return;
      syncInFlightRef.current = true;
      try {
        setBgSyncing(true);
        await runSheetImport(sheetsForm.sheetId, sheetsForm.range, false);
        setLastSyncTime(new Date());
        setSyncStatus("idle");
      } catch {
        setSyncStatus("error");
      } finally {
        syncInFlightRef.current = false;
        setBgSyncing(false);
      }
    }, syncIntervalSec * 1000);

    return () => {
      if (autoSyncRef.current) {
        clearInterval(autoSyncRef.current);
        autoSyncRef.current = null;
      }
    };
  }, [
    autoSyncEnabled,
    sheetsForm.sheetId,
    sheetsForm.range,
    syncIntervalSec,
    runSheetImport,
  ]);

  // ── Debounced server-side search ─────────────────────────────────────────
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

  // Numeric in-page ordering
  const sortedStudents = useMemo(
    () =>
      [...students].sort((a, b) => {
        const na = Number.parseInt(a.roll, 10);
        const nb = Number.parseInt(b.roll, 10);
        if (!Number.isNaN(na) && !Number.isNaN(nb)) return na - nb;
        return (a.roll || "").localeCompare(b.roll || "", undefined, {
          numeric: true,
        });
      }),
    [students]
  );

  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const rangeStart = totalCount === 0 ? 0 : (page - 1) * pageSize + 1;
  const rangeEnd = Math.min(totalCount, page * pageSize);

  const hasActiveFilters = Boolean(
    searchQuery ||
      genderFilter !== "all" ||
      residenceFilter !== "all" ||
      selectedSectionId !== "all"
  );

  const showSectionColumn =
    selectedSectionId === "all" && sections.length > 1;

  // ── Print & Export handlers ──────────────────────────────────────────────
  const handlePrintRoster = async () => {
    if (!students || students.length === 0) {
      toast.error("No students to print in current view");
      return;
    }
    const [school, { generateStudentRosterHtml }] = await Promise.all([
      getCachedSchoolInfo(),
      import("@/lib/print-document-builder"),
    ]);
    let resolvedSectionName = selectedSection?.name;
    if (!resolvedSectionName) {
      const distinctSectionIds = Array.from(
        new Set(
          sortedStudents
            .map((s) => s.section_id)
            .filter((id): id is string => Boolean(id))
        )
      );
      if (distinctSectionIds.length === 1) {
        resolvedSectionName = sectionNameById.get(distinctSectionIds[0]);
      } else if (distinctSectionIds.length > 1) {
        const distinctNames = Array.from(
          new Set(
            distinctSectionIds
              .map((id) => sectionNameById.get(id))
              .filter((name): name is string => Boolean(name))
          )
        ).sort((a, b) => a.localeCompare(b));
        resolvedSectionName =
          distinctNames.length > 0 ? distinctNames.join(", ") : "All Sections";
      } else if (sections.length === 1) {
        resolvedSectionName = sections[0].name;
      }
    }
    if (!resolvedSectionName) {
      resolvedSectionName = "All Sections";
    }

    const html = generateStudentRosterHtml({
      className: selectedClass?.name || "All Classes",
      sectionName: resolvedSectionName,
      academicYear:
        school?.current_academic_year || String(new Date().getFullYear()),
      students: sortedStudents,
      school,
    });
    setPrintPreview({
      open: true,
      title: `Class Roster — ${selectedClass?.name || "Students"}`,
      html,
      landscape: false,
    });
  };

  const handlePrintBulkIdCards = async (targetStudents?: Student[]) => {
    const list =
      targetStudents && targetStudents.length > 0
        ? targetStudents
        : sortedStudents;
    if (!list || list.length === 0) {
      toast.error("No students to print in current view");
      return;
    }
    const [school, { generateBulkIdCardsHtml }] = await Promise.all([
      getCachedSchoolInfo(),
      import("@/lib/print-document-builder"),
    ]);
    const academicYear =
      school?.current_academic_year || String(new Date().getFullYear());

    const cardsData = list.map((s) => {
      const stuClass =
        classes.find((c) => c.id === s.class_id) || selectedClass;
      const stuSection =
        allSections.find((sec) => sec.id === s.section_id) ||
        sections.find((sec) => sec.id === s.section_id) ||
        selectedSection;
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
      title:
        cardsData.length === 1
          ? `Student ID Card — ${cardsData[0].name}`
          : `Bulk Student ID Cards (${cardsData.length})`,
      html,
      landscape: false,
    });
  };

  const handleExportCsv = (targetStudents?: Student[]) => {
    const list =
      targetStudents && targetStudents.length > 0
        ? targetStudents
        : sortedStudents;
    if (!list || list.length === 0) {
      toast.error("No students to export");
      return;
    }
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
      const stuClass =
        classes.find((c) => c.id === s.class_id) || selectedClass;
      const stuSection =
        allSections.find((sec) => sec.id === s.section_id) ||
        sections.find((sec) => sec.id === s.section_id) ||
        selectedSection;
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
    const blob = new Blob([lines.join("\n")], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `students_${(selectedClass?.name || "roster").replace(/\s+/g, "_")}.csv`;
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
    if (
      selectedIds.size === sortedStudents.length &&
      sortedStudents.length > 0
    ) {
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
    const html = generateAdmissionFormHtml(
      selectedClass ? { seekingClass: selectedClass.name } : null,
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
      const classIds = Array.from(
        new Set(sortedStudents.map((s) => s.class_id).filter(Boolean))
      );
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
        if (row.exam_id)
          countMap.set(row.exam_id, (countMap.get(row.exam_id) || 0) + 1);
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

  const handlePrintBulkAdmitCards = async (chosenExam?: {
    id: string;
    name: string;
  }) => {
    if (!students || students.length === 0) {
      toast.error("No students to print in current view");
      return;
    }
    const supabase = createClient();
    const [school, { data: fallbackExam }, { generateBulkAdmitCardsHtml }] =
      await Promise.all([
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
    const classIds = Array.from(
      new Set(sortedStudents.map((s) => s.class_id).filter(Boolean))
    );

    const scheduleByClass = new Map<
      string,
      Array<{
        date: string;
        day: string;
        subject: string;
        time: string;
        room?: string;
      }>
    >();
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
        const d =
          dObj && !Number.isNaN(dObj.getTime())
            ? dObj.toLocaleDateString("en-GB", {
                day: "2-digit",
                month: "short",
                year: "numeric",
              })
            : "TBA";
        const day =
          dObj && !Number.isNaN(dObj.getTime())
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
      const stuClass =
        classes.find((c) => c.id === s.class_id) || selectedClass;
      const stuSec =
        allSections.find((sec) => sec.id === s.section_id) ||
        sections.find((sec) => sec.id === s.section_id) ||
        selectedSection;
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

  // ── Form validation ──────────────────────────────────────────────────────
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
    const isCreate = !editingStudent;

    if (!form.roll.trim()) {
      nextErrors.roll = "Roll number is required.";
    }
    if (form.name.trim().length < 2) {
      nextErrors.name = "Student name (English) must be at least 2 characters.";
    }

    const phone = form.phone.trim();
    if (isCreate && !phone) {
      nextErrors.phone = "Guardian mobile number is required.";
    } else if (phone) {
      const normalized = phone.replace(/[\s\-().]/g, "");
      const isValidBd =
        /^(\+?880|0)1[3-9]\d{8}$/.test(normalized) ||
        /^0\d{10}$/.test(normalized);
      if (!isValidBd) {
        nextErrors.phone = "Enter a valid Bangladeshi mobile number.";
      }
    }

    const dob = form.date_of_birth.trim();
    if (isCreate && !dob) {
      nextErrors.date_of_birth = "Date of birth is required.";
    } else if (dob) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dob)) {
        nextErrors.date_of_birth = "Enter a valid date of birth.";
      } else {
        const [yStr, mStr, dStr] = dob.split("-");
        const [cy, cm, cd] = getTodayDhakaIso()
          .split("-")
          .map((n) => Number.parseInt(n, 10));
        let age = cy - Number.parseInt(yStr, 10);
        const m = Number.parseInt(mStr, 10);
        const d = Number.parseInt(dStr, 10);
        if (cm < m || (cm === m && cd < d)) age -= 1;
        if (age < 3 || age > 30) {
          nextErrors.date_of_birth =
            "Check the date of birth. Student must be between 3 and 30 years old.";
        }
      }
    }

    const birthCertNo = form.birth_certificate_no.trim();
    if (birthCertNo && !/^[A-Za-z0-9-]+$/.test(birthCertNo)) {
      nextErrors.birth_certificate_no =
        "Enter letters, digits, or hyphens only.";
    }

    if (isCreate) {
      if (!form.academic_year.trim()) {
        nextErrors.academic_year = "Academic session is required.";
      }
      if (!form.programme.trim()) {
        nextErrors.programme = "Select a programme.";
      }
      if (!form.shift.trim()) {
        nextErrors.shift = "Select a shift.";
      }
      if (!form.gender.trim()) {
        nextErrors.gender = "Select a gender.";
      }
      if (!form.religion.trim()) {
        nextErrors.religion = "Select a religion.";
      }
      if (!form.blood_group.trim()) {
        nextErrors.blood_group = "Select a blood group.";
      }
      if (!form.nationality.trim()) {
        nextErrors.nationality = "Nationality is required.";
      }
      if (!form.father_name.trim()) {
        nextErrors.father_name = "Father's name is required.";
      }
      if (form.father_nid.trim().length < 6) {
        nextErrors.father_nid =
          "Father's NID or Passport number must be at least 6 characters.";
      }
      if (!form.mother_name.trim()) {
        nextErrors.mother_name = "Mother's name is required.";
      }
      if (form.mother_nid.trim().length < 6) {
        nextErrors.mother_nid =
          "Mother's NID or Passport number must be at least 6 characters.";
      }
      if (!form.address.trim()) {
        nextErrors.address = "Present address is required.";
      }
      if (!form.permanent_address.trim()) {
        nextErrors.permanent_address = "Permanent address is required.";
      }
    } else {
      if (form.father_nid.trim() && form.father_nid.trim().length < 6) {
        nextErrors.father_nid =
          "Father's NID or Passport number must be at least 6 characters.";
      }
      if (form.mother_nid.trim() && form.mother_nid.trim().length < 6) {
        nextErrors.mother_nid =
          "Mother's NID or Passport number must be at least 6 characters.";
      }
    }

    const secPhone = form.secondary_guardian_phone.trim();
    if (secPhone) {
      const normalized = secPhone.replace(/[\s\-().]/g, "");
      const isValidBd =
        /^(\+?880|0)1[3-9]\d{8}$/.test(normalized) ||
        /^0\d{10}$/.test(normalized);
      if (!isValidBd) {
        nextErrors.secondary_guardian_phone =
          "Enter a valid Bangladeshi mobile number.";
      }
    }

    const email = form.guardian_email.trim();
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      nextErrors.guardian_email = "Enter a valid guardian email address.";
    }

    if (form.quotas.includes("Other") && !form.other_quota_name.trim()) {
      nextErrors.other_quota_name = "Enter the other quota name.";
    }

    const photoErr = validateAdmissionFile(studentPhoto, "photo", isCreate);
    if (photoErr) nextErrors.student_photo = photoErr;

    const birthErr = validateAdmissionFile(birthCertFile, "document", false);
    if (birthErr) nextErrors.birth_certificate_file = birthErr;

    const otherErr = validateAdmissionFile(otherDocFile, "document", false);
    if (otherErr) nextErrors.other_document_file = otherErr;

    if (Object.keys(nextErrors).length > 0) {
      e.preventDefault();
      setClientErrors(nextErrors);
      toast.error("Please correct the highlighted fields.");
      const idByErrorKey: Record<string, string> = {
        roll: "student-roll",
        academic_year: "student-academic-year",
        programme: "student-programme",
        shift: "student-shift",
        name: "student-name",
        phone: "student-phone",
        date_of_birth: "student-dob",
        birth_certificate_no: "student-birth-cert-no",
        religion: "student-religion",
        blood_group: "student-blood-group",
        nationality: "student-nationality",
        father_name: "student-father-name",
        father_nid: "student-father-nid",
        mother_name: "student-mother-name",
        mother_nid: "student-mother-nid",
        address: "student-address",
        permanent_address: "student-permanent-address",
        secondary_guardian_phone: "student-sec-guardian-phone",
        guardian_email: "student-guardian-email",
        other_quota_name: "student-other-quota",
        student_photo: "student-photo-file",
        birth_certificate_file: "student-birth-cert-file",
        other_document_file: "student-other-doc-file",
      };
      const firstKey = Object.keys(nextErrors)[0];
      const targetId = firstKey ? idByErrorKey[firstKey] : undefined;
      if (targetId) {
        const el = document.getElementById(targetId);
        el?.scrollIntoView({ behavior: "smooth", block: "center" });
        el?.focus({ preventScroll: true });
      }
    }
  };

  const handleToggleResidenceFilter = useCallback(
    (target: "residential" | "transport") => {
      const nextValue = residenceFilter === target ? "all" : target;
      navigate({ residence: nextValue, page: null });
    },
    [navigate, residenceFilter]
  );

  const handleClearFilters = useCallback(() => {
    setSearchInput("");
    navigate({
      sectionId: "all",
      q: null,
      gender: null,
      residence: null,
      page: null,
    });
  }, [navigate]);

  return (
    <>
      <div className="space-y-6">
        {/* 1. Editorial Masthead matching /dashboard and /exams */}
        <PageHeader
          className="mb-0"
          title={ROUTE_TERMINOLOGY["/students"].title}
          meta={
            <>
              <span>
                {displaySchoolName} · Session {sessionYear}
              </span>
              {selectedClass && (
                <Badge variant="neutral" className="tabular-nums">
                  {selectedClass.name} · {selectedSectionLabel}
                </Badge>
              )}
              {bgSyncing && (
                <Badge variant="info" dot>
                  Syncing sheet
                </Badge>
              )}
            </>
          }
          actionsClassName="grid grid-cols-2 gap-2.5 sm:flex sm:flex-wrap sm:items-center shrink-0"
          actions={
            <>
              <DropdownMenu open={printMenuOpen} onOpenChange={setPrintMenuOpen}>
                <DropdownMenuTrigger asChild>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className={cn(SURFACE_MASTHEAD_OUTLINE, "w-full sm:w-auto")}
                  >
                    <Printer className="size-4" strokeWidth={1.75} />
                    <span>Print</span>
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  <DropdownMenuItem
                    disabled={!students.length}
                    onSelect={() => void handlePrintRoster()}
                  >
                    <FileText className="size-4" />
                    <span>Class roster register</span>
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    disabled={!students.length}
                    onSelect={() => void handlePrintBulkIdCards()}
                  >
                    <CreditCard className="size-4" />
                    <span>Bulk ID cards (8-up A4)</span>
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    disabled={!students.length}
                    onSelect={() => void openBulkAdmitDialog()}
                  >
                    <GraduationCap className="size-4" />
                    <span>Bulk admit cards (2-up A4)</span>
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    onSelect={() => void handlePrintBlankAdmissionForm()}
                  >
                    <School className="size-4" />
                    <span>Blank admission form</span>
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>

              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  if (!defaultWriteSectionId) {
                    toast.info(
                      "Create a section for this class before importing students"
                    );
                    return;
                  }
                  setImportDialogOpen(true);
                }}
                className={cn(SURFACE_MASTHEAD_OUTLINE, "w-full sm:w-auto")}
              >
                <Upload className="size-4" strokeWidth={1.75} />
                <span>Import</span>
              </Button>

              <div className="col-span-2 flex items-center gap-2 sm:contents">
                <Button
                  type="button"
                  variant="outline"
                  size="icon-sm"
                  onClick={() => startNavigation(() => router.refresh())}
                  disabled={isNavigating}
                  aria-label="Refresh student roster"
                  title="Refresh student roster"
                  className={SURFACE_MASTHEAD_ICON}
                >
                  <RotateCw
                    className={cn(
                      "size-4",
                      isNavigating
                        ? "animate-spin text-primary"
                        : "text-text-secondary"
                    )}
                    strokeWidth={1.75}
                  />
                </Button>

                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    if (!defaultWriteSectionId) {
                      toast.info(
                        "Create a section for this class before adding a student"
                      );
                      return;
                    }
                    openCreateDialog();
                  }}
                  className={cn(SURFACE_MASTHEAD_PRIMARY, "flex-1 sm:flex-initial")}
                >
                  <Plus className="size-4" strokeWidth={1.75} />
                  <span>Add student</span>
                </Button>
              </div>
            </>
          }
        />

        {/* 2. Error & Auto-Sync Alerts */}
        {loadError && (
          <div
            role="alert"
            className={cn(
              SURFACE_ALERT_DANGER,
              "px-5 py-3.5 flex flex-wrap items-center justify-between gap-3"
            )}
          >
            <div className="flex items-center gap-2.5 text-[14px]">
              <AlertCircle className="size-4 shrink-0" strokeWidth={1.75} />
              <span>Failed to load full student directory: {loadError}</span>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => startNavigation(() => router.refresh())}
              className="h-9 rounded-lg border-border-strong bg-card"
            >
              <RefreshCw className="size-3.5" />
              <span>Retry</span>
            </Button>
          </div>
        )}

        {autoSyncEnabled && (
          <div
            className={cn(
              SURFACE_ALERT_SUCCESS,
              "px-5 py-3 flex flex-wrap items-center justify-between gap-3"
            )}
          >
            <div className="flex items-center gap-2.5">
              <span className="size-2 rounded-full bg-primary shrink-0" />
              <p className="text-[13.5px] font-medium tabular-nums">
                Auto-sync active (every {syncIntervalSec}s)
                {syncStatus === "syncing" && " — syncing…"}
                {lastSyncTime &&
                  syncStatus === "idle" &&
                  ` — last sync ${lastSyncTime.toLocaleTimeString()}`}
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setAutoSyncEnabled(false)}
              className="h-9 rounded-lg border-border-strong bg-card"
            >
              Stop sync
            </Button>
          </div>
        )}

        {/* 3. Unified Hairline KPI Strip */}
        <StudentKpiStrip
          schoolStats={schoolStats}
          scopeStats={scopeStats}
          selectedClassName={selectedClass?.name ?? "Class roster"}
          selectedSectionLabel={selectedSectionLabel}
          sectionsCount={sections.length}
          residenceFilter={residenceFilter}
          onToggleResidenceFilter={handleToggleResidenceFilter}
        />

        {/* 4. Unified Roster Card with Class & Section Dropdown Filters */}
        {classes.length === 0 ? (
          <EmptyState
            icon={School}
            title="No classes yet"
            description="Set up academic classes and sections before admitting or importing students."
            action={{
              label: "Manage classes",
              href: "/classes",
              variant: "default",
            }}
          />
        ) : (
          <section
            aria-label={`${selectedClass?.name || "Class"} student roster`}
            id={`students-class-panel-${selectedClassId}`}
            className={cn(
              DASH_CARD,
              "overflow-hidden transition-opacity duration-150",
              isNavigating && "opacity-75"
            )}
          >
            {/* Filter & Control Toolbar */}
            <div className="px-5 sm:px-6 py-4 border-b border-border space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h2 className={DASH_SECTION_TITLE}>
                    {selectedClass?.name || "Class"} roster
                  </h2>
                  <Badge variant="neutral" className="tabular-nums">
                    {totalCount} {totalCount === 1 ? "student" : "students"}
                  </Badge>
                </div>

                <div className="flex items-center gap-2">
                  {hasActiveFilters && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={handleClearFilters}
                      className="h-9 px-2.5 text-[13px] text-[var(--link)] hover:text-primary"
                    >
                      Clear filters
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => handleExportCsv()}
                    disabled={!students.length}
                    className="h-9 rounded-lg border-border-strong bg-card gap-1.5 text-[13px]"
                  >
                    <Download className="size-3.5" strokeWidth={1.75} />
                    <span>Export CSV</span>
                  </Button>
                </div>
              </div>

              <div className="flex flex-col lg:flex-row lg:items-center gap-2.5">
                {/* Class & Section Dropdowns */}
                <div className="grid grid-cols-2 sm:flex sm:items-center gap-2.5 shrink-0">
                  <Select
                    value={selectedClassId}
                    onValueChange={(nextClassId) =>
                      navigate({
                        classId: nextClassId,
                        sectionId: "all",
                        page: null,
                      })
                    }
                  >
                    <SelectTrigger
                      id="students-filter-class"
                      aria-label="Filter by class"
                      className="w-full sm:w-[175px] h-11 sm:h-10 rounded-lg border-border-strong bg-card text-[13.5px] font-medium tabular-nums"
                    >
                      <SelectValue placeholder="Select class" />
                    </SelectTrigger>
                    <SelectContent>
                      {classes.map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          {c.name} ({classCounts[c.id] ?? 0})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>

                  <Select
                    value={selectedSectionId}
                    onValueChange={(v) =>
                      navigate({ sectionId: v, page: null })
                    }
                    disabled={sections.length === 0}
                  >
                    <SelectTrigger
                      id="students-filter-section"
                      aria-label="Filter by section"
                      className="w-full sm:w-[165px] h-11 sm:h-10 rounded-lg border-border-strong bg-card text-[13.5px] font-medium tabular-nums"
                    >
                      <SelectValue placeholder="All sections" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All sections</SelectItem>
                      {sections.map((s) => (
                        <SelectItem key={s.id} value={s.id}>
                          {s.name} ({sectionCounts[s.id] ?? 0})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {/* Search & Attribute Filters */}
                <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 flex-1">
                  <div className="relative flex-1 min-w-0">
                    <Search
                      className="size-4 absolute left-3 top-1/2 -translate-y-1/2 text-text-muted pointer-events-none"
                      strokeWidth={1.75}
                    />
                    <Input
                      id="students-search-input"
                      type="search"
                      aria-label="Search students"
                      placeholder="Search name, roll, ID, or phone..."
                      value={searchInput}
                      onChange={(e) => setSearchInput(e.target.value)}
                      className="pl-9 pr-9 h-11 sm:h-10 rounded-lg border-border-strong bg-background text-base md:text-sm"
                    />
                    {searchInput && (
                      <button
                        type="button"
                        onClick={() => setSearchInput("")}
                        aria-label="Clear search"
                        className="absolute right-2 top-1/2 -translate-y-1/2 size-7 rounded-md flex items-center justify-center text-text-muted hover:text-foreground hover:bg-surface-hover cursor-pointer"
                      >
                        <X className="size-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-2 sm:flex sm:items-center gap-2.5 shrink-0">
                    <Select
                      value={genderFilter}
                      onValueChange={(v) =>
                        navigate({
                          gender: v as StudentGenderFilter,
                          page: null,
                        })
                      }
                    >
                      <SelectTrigger
                        id="students-filter-gender"
                        aria-label="Filter by gender"
                        className="w-full sm:w-[132px] h-11 sm:h-10 rounded-lg border-border-strong bg-card text-[13.5px]"
                      >
                        <SelectValue placeholder="All genders" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All genders</SelectItem>
                        <SelectItem value="male">Male</SelectItem>
                        <SelectItem value="female">Female</SelectItem>
                      </SelectContent>
                    </Select>

                    <Select
                      value={residenceFilter}
                      onValueChange={(v) =>
                        navigate({
                          residence: v as StudentResidenceFilter,
                          page: null,
                        })
                      }
                    >
                      <SelectTrigger
                        id="students-filter-residence"
                        aria-label="Filter by residence or transport"
                        className="w-full sm:w-[158px] h-11 sm:h-10 rounded-lg border-border-strong bg-card text-[13.5px]"
                      >
                        <SelectValue placeholder="All residence" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All residence</SelectItem>
                        <SelectItem value="non_residential">
                          Non-residential
                        </SelectItem>
                        <SelectItem value="residential">Residential</SelectItem>
                        <SelectItem value="day_care">Day care</SelectItem>
                        <SelectItem value="transport">
                          Uses transport
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </div>
            </div>

              {/* Contextual Bulk Selection Bar */}
              {selectedIds.size > 0 && (
                <div className="bg-[var(--primary-tint)] border-b border-primary/20 px-5 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-[13.5px] font-semibold text-[var(--link)]">
                    <span className="inline-flex h-6 px-2 items-center justify-center rounded-md bg-primary text-primary-foreground text-[13px] font-semibold tabular-nums">
                      {selectedIds.size}
                    </span>
                    <span>
                      {selectedIds.size === 1 ? "student" : "students"} selected
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                    <Button
                      type="button"
                      size="sm"
                      className="flex-auto sm:flex-none min-w-fit h-9 gap-1.5 rounded-lg font-semibold"
                      onClick={() =>
                        void handlePrintBulkIdCards(
                          sortedStudents.filter((s) => selectedIds.has(s.id))
                        )
                      }
                    >
                      <CreditCard className="size-3.5" strokeWidth={1.75} />
                      <span>Print selected ID cards</span>
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="flex-auto sm:flex-none min-w-fit h-9 gap-1.5 rounded-lg border-border-strong bg-card"
                      onClick={() =>
                        handleExportCsv(
                          sortedStudents.filter((s) => selectedIds.has(s.id))
                        )
                      }
                    >
                      <Download className="size-3.5" strokeWidth={1.75} />
                      <span>Export selected CSV</span>
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="flex-auto sm:flex-none min-w-fit h-9 gap-1 rounded-lg text-[var(--accent-foreground)]"
                      onClick={() => setSelectedIds(new Set())}
                    >
                      <X className="size-3.5" />
                      <span>Clear</span>
                    </Button>
                  </div>
                </div>
              )}

              {/* Empty State OR Student List */}
              {!isNavigating && students.length === 0 ? (
                <EmptyState
                  icon={hasActiveFilters ? Search : Users}
                  title={
                    hasActiveFilters
                      ? "No students match your current filters"
                      : `No students enrolled in ${selectedClass?.name || "this class"}`
                  }
                  description={
                    hasActiveFilters
                      ? "Try adjusting your search query, section, gender, or residence filter."
                      : "Register the first student using the quick-add bar below, the Add student button, or CSV/Sheets import."
                  }
                  action={
                    hasActiveFilters
                      ? {
                          label: "Clear filters",
                          onClick: handleClearFilters,
                          variant: "outline",
                        }
                      : defaultWriteSectionId
                        ? {
                            label: "Add first student",
                            icon: Plus,
                            onClick: openCreateDialog,
                            variant: "default",
                          }
                        : {
                            label: "Configure sections",
                            href: "/classes",
                            variant: "outline",
                          }
                  }
                  secondaryAction={
                    !hasActiveFilters && defaultWriteSectionId
                      ? {
                          label: "Import CSV",
                          icon: Upload,
                          onClick: () => setImportDialogOpen(true),
                          variant: "outline",
                        }
                      : undefined
                  }
                  className="border-0 rounded-none shadow-none py-14"
                />
              ) : (
                <>
                  {/* Mobile Hairline Roster (< 768px) */}
                  <div className="md:hidden divide-y divide-border">
                    {sortedStudents.map((student) => {
                      const secName = sectionNameById.get(student.section_id);
                      const statusTag = getResidenceShortLabel(student);
                      const groupLabel =
                        student.group_name && student.group_name !== "None"
                          ? student.group_name
                          : null;

                      return (
                        <div
                          key={student.id}
                          className="group flex items-center gap-3 px-4 py-3.5 hover:bg-[var(--primary-pale)]/50 dark:hover:bg-[var(--accent)]/40 transition-colors"
                          onMouseEnter={() => prefetchStudentProfile(student.id)}
                        >
                          <div className="shrink-0 flex items-center">
                            <Checkbox
                              checked={selectedIds.has(student.id)}
                              onCheckedChange={() =>
                                toggleSelectStudent(student.id)
                              }
                              aria-label={`Select ${student.name}`}
                            />
                          </div>

                          <button
                            type="button"
                            onClick={() => openStudentProfile(student.id)}
                            className="flex flex-1 items-center gap-3 min-w-0 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-lg py-0.5"
                          >
                            <StudentAvatar
                              name={student.name}
                              photoUrl={student.photo_url}
                            />
                            <div className="flex-1 min-w-0 space-y-0.5">
                              <p className="font-semibold text-[15px] text-foreground group-hover:text-[var(--link)] transition-colors truncate">
                                {student.name}
                              </p>
                              <p className="text-[13px] text-text-secondary tabular-nums truncate">
                                Roll {student.roll}
                                {secName ? ` · ${secName}` : ""}
                                {student.student_id
                                  ? ` · ${student.student_id}`
                                  : ""}
                              </p>
                              {(student.phone || statusTag || groupLabel) && (
                                <p className="text-[13px] text-text-muted tabular-nums truncate">
                                  {[student.phone, groupLabel, statusTag]
                                    .filter(Boolean)
                                    .join(" · ")}
                                </p>
                              )}
                            </div>
                          </button>

                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon-sm"
                                aria-label={`Actions for ${student.name}`}
                                className="size-10 shrink-0 text-text-secondary hover:text-foreground"
                              >
                                <MoreHorizontal className="size-4" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="w-48">
                              <DropdownMenuItem
                                onSelect={() => openStudentProfile(student.id)}
                              >
                                <Eye className="size-4" />
                                <span>Quick profile</span>
                              </DropdownMenuItem>
                              <DropdownMenuItem asChild>
                                <Link href={`/students/${student.id}`}>
                                  <ExternalLink className="size-4" />
                                  <span>Full student page</span>
                                </Link>
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                onSelect={() => openEditDialog(student)}
                              >
                                <Pencil className="size-4" />
                                <span>Edit record</span>
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                onSelect={() =>
                                  void handlePrintBulkIdCards([student])
                                }
                              >
                                <CreditCard className="size-4" />
                                <span>Print ID card</span>
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                onSelect={() => openTransferDialog(student)}
                              >
                                <MoveRight className="size-4" />
                                <span>Transfer class</span>
                              </DropdownMenuItem>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem
                                variant="destructive"
                                onSelect={() => handleDelete(student)}
                              >
                                <Trash2 className="size-4" />
                                <span>Delete student</span>
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </div>
                      );
                    })}
                  </div>

                  {/* Desktop Roster Table (>= 768px) */}
                  <div className="hidden md:block overflow-x-auto thin-scrollbar">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-border-strong h-11 bg-background/60">
                          <th className="w-12 pl-5 pr-2 text-center">
                            <Checkbox
                              checked={
                                sortedStudents.length > 0 &&
                                selectedIds.size === sortedStudents.length
                              }
                              onCheckedChange={toggleSelectAll}
                              aria-label="Select all students on this page"
                            />
                          </th>
                          <th className="w-20 px-3 text-center text-[13px] font-semibold text-text-muted">
                            Roll
                          </th>
                          <th className="px-4 text-[13px] font-semibold text-text-muted">
                            Student
                          </th>
                          <th className="px-4 text-[13px] font-semibold text-text-muted">
                            Student ID
                          </th>
                          {showSectionColumn && (
                            <th className="px-4 text-[13px] font-semibold text-text-muted">
                              Section
                            </th>
                          )}
                          <th className="px-4 text-[13px] font-semibold text-text-muted">
                            Gender
                          </th>
                          <th className="px-4 text-[13px] font-semibold text-text-muted">
                            Contact
                          </th>
                          <th className="px-4 text-[13px] font-semibold text-text-muted">
                            Group &amp; status
                          </th>
                          <th className="pl-4 pr-5 text-right text-[13px] font-semibold text-text-muted whitespace-nowrap">
                            Actions
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {sortedStudents.map((student) => {
                          const secName = sectionNameById.get(
                            student.section_id
                          );
                          const statusTag = getResidenceShortLabel(student);
                          const groupLabel =
                            student.group_name && student.group_name !== "None"
                              ? student.group_name
                              : "General";
                          const isChecked = selectedIds.has(student.id);

                          return (
                            <tr
                              key={student.id}
                              onMouseEnter={() =>
                                prefetchStudentProfile(student.id)
                              }
                              className={cn(
                                "group h-[58px] transition-colors duration-150 hover:bg-[var(--primary-pale)]/60 dark:hover:bg-[var(--accent)]/40",
                                isChecked && "bg-[var(--accent)]/35"
                              )}
                            >
                              <td className="pl-5 pr-2 text-center">
                                <Checkbox
                                  checked={isChecked}
                                  onCheckedChange={() =>
                                    toggleSelectStudent(student.id)
                                  }
                                  aria-label={`Select ${student.name}`}
                                />
                              </td>

                              <td className="px-3 text-center text-[14px] font-semibold text-text-secondary tabular-nums group-hover:text-[var(--link)] transition-colors">
                                {student.roll}
                              </td>

                              <td className="px-4 max-w-[280px]">
                                <button
                                  type="button"
                                  onClick={() => openStudentProfile(student.id)}
                                  className="flex items-center gap-3 text-left w-full min-w-0 cursor-pointer rounded-md py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                >
                                  <StudentAvatar
                                    name={student.name}
                                    photoUrl={student.photo_url}
                                  />
                                  <div className="min-w-0">
                                    <p className="font-semibold text-[14.5px] text-foreground truncate group-hover:text-[var(--link)] transition-colors">
                                      {student.name}
                                    </p>
                                    {student.father_name && (
                                      <p className="text-[13px] text-text-muted truncate">
                                        {student.father_name}
                                      </p>
                                    )}
                                  </div>
                                </button>
                              </td>

                              <td className="px-4 text-[13.5px] text-text-secondary tabular-nums whitespace-nowrap">
                                {student.student_id || "—"}
                              </td>

                              {showSectionColumn && (
                                <td className="px-4 text-[13.5px] text-text-secondary whitespace-nowrap">
                                  {secName || "—"}
                                </td>
                              )}

                              <td className="px-4 text-[13.5px] text-text-secondary whitespace-nowrap">
                                {student.gender || "—"}
                              </td>

                              <td className="px-4 text-[13.5px] text-text-secondary tabular-nums whitespace-nowrap">
                                {student.phone ? (
                                  <span className="inline-flex items-center gap-1.5">
                                    <Phone
                                      className="size-3.5 text-text-muted shrink-0"
                                      strokeWidth={1.75}
                                    />
                                    <span>{student.phone}</span>
                                  </span>
                                ) : (
                                  "—"
                                )}
                              </td>

                              <td className="px-4 whitespace-nowrap">
                                <div className="inline-flex items-center gap-2">
                                  <span className="text-[13.5px] text-text-secondary">
                                    {groupLabel}
                                  </span>
                                  {statusTag && (
                                    <Badge
                                      variant={
                                        statusTag === "Residential"
                                          ? "default"
                                          : "neutral"
                                      }
                                      className="h-6 px-2"
                                    >
                                      {statusTag}
                                    </Badge>
                                  )}
                                </div>
                              </td>

                              <td className="pl-4 pr-5 text-right whitespace-nowrap">
                                <div className="inline-flex items-center justify-end gap-1">
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="xs"
                                    onClick={() =>
                                      openStudentProfile(student.id)
                                    }
                                    className="gap-1 text-text-secondary hover:text-foreground"
                                  >
                                    <Eye className="size-3.5" />
                                    <span>View</span>
                                  </Button>
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="xs"
                                    onClick={() => openEditDialog(student)}
                                    className="gap-1 text-text-secondary hover:text-foreground"
                                  >
                                    <Pencil className="size-3.5" />
                                    <span>Edit</span>
                                  </Button>
                                  <DropdownMenu>
                                    <DropdownMenuTrigger asChild>
                                      <Button
                                        type="button"
                                        variant="ghost"
                                        size="icon-xs"
                                        aria-label={`More actions for ${student.name}`}
                                        className="text-text-secondary hover:text-foreground"
                                      >
                                        <MoreHorizontal className="size-4" />
                                      </Button>
                                    </DropdownMenuTrigger>
                                    <DropdownMenuContent
                                      align="end"
                                      className="w-48"
                                    >
                                      <DropdownMenuItem asChild>
                                        <Link href={`/students/${student.id}`}>
                                          <ExternalLink className="size-4" />
                                          <span>Full student page</span>
                                        </Link>
                                      </DropdownMenuItem>
                                      <DropdownMenuItem
                                        onSelect={() =>
                                          void handlePrintBulkIdCards([student])
                                        }
                                      >
                                        <CreditCard className="size-4" />
                                        <span>Print ID card</span>
                                      </DropdownMenuItem>
                                      <DropdownMenuItem
                                        onSelect={() =>
                                          openTransferDialog(student)
                                        }
                                      >
                                        <MoveRight className="size-4" />
                                        <span>Transfer class</span>
                                      </DropdownMenuItem>
                                      <DropdownMenuSeparator />
                                      <DropdownMenuItem
                                        variant="destructive"
                                        onSelect={() => handleDelete(student)}
                                      >
                                        <Trash2 className="size-4" />
                                        <span>Delete student</span>
                                      </DropdownMenuItem>
                                    </DropdownMenuContent>
                                  </DropdownMenu>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </>
              )}

              {/* Integrated Quick-Add Footer */}
              {effectiveQuickAddSectionId && (
                <form
                  ref={quickAddFormRef}
                  action={qaAction}
                  className="flex flex-wrap sm:flex-nowrap items-center gap-2.5 px-4 sm:px-6 py-3.5 bg-background/70 border-t border-border"
                >
                  <input
                    type="hidden"
                    name="class_id"
                    value={selectedClassId}
                  />
                  <input
                    type="hidden"
                    name="section_id"
                    value={effectiveQuickAddSectionId}
                  />

                  <span className="text-[13px] font-semibold text-text-muted shrink-0 hidden lg:inline">
                    Quick add
                  </span>

                  {selectedSectionId === "all" && targetQuickAddSectionName && (
                    sections.length > 1 ? (
                      <Select
                        value={effectiveQuickAddSectionId}
                        onValueChange={setQuickAddSectionOverride}
                      >
                        <SelectTrigger
                          aria-label="Target section for quick add"
                          className="w-full sm:w-auto min-w-[152px] h-11 sm:h-10 rounded-lg border-border-strong bg-card text-[13.5px] font-medium shrink-0"
                        >
                          <SelectValue>
                            Section: {targetQuickAddSectionName}
                          </SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          {sections.map((sec) => (
                            <SelectItem key={sec.id} value={sec.id}>
                              Section: {sec.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    ) : (
                      <Badge variant="neutral" className="h-8 px-2.5 shrink-0">
                        Section: {targetQuickAddSectionName}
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
                    onChange={(e) =>
                      setQuickAdd((prev) => ({ ...prev, roll: e.target.value }))
                    }
                    className="w-24 h-11 sm:h-10 rounded-lg border-border-strong bg-card text-center font-semibold tabular-nums text-base md:text-sm shrink-0"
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
                    placeholder={
                      qaPending ? "Adding..." : "Quick add student full name"
                    }
                    value={quickAdd.name}
                    onChange={(e) =>
                      setQuickAdd((prev) => ({ ...prev, name: e.target.value }))
                    }
                    className="flex-1 min-w-[160px] h-11 sm:h-10 rounded-lg border-border-strong bg-card text-base md:text-sm"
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
                    disabled={
                      qaPending ||
                      !quickAdd.roll.trim() ||
                      !quickAdd.name.trim()
                    }
                    className="h-11 sm:h-10 px-4 rounded-lg font-semibold shrink-0"
                  >
                    <Plus className="size-4" strokeWidth={1.75} />
                    <span>{qaPending ? "Adding..." : "Add"}</span>
                  </Button>
                </form>
              )}

              {/* Roster Footer & Pagination */}
              {totalCount > 0 && (
                <div className="px-5 sm:px-6 py-3.5 border-t border-border flex flex-wrap items-center justify-between gap-3 text-[13.5px]">
                  <p className="text-text-muted tabular-nums">
                    Showing {rangeStart}–{rangeEnd} of{" "}
                    {totalCount.toLocaleString()}{" "}
                    {totalCount === 1 ? "student" : "students"}
                    {totalPages > 1 ? ` · Page ${page} of ${totalPages}` : ""}
                  </p>

                  {totalPages > 1 && (
                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={page <= 1 || isNavigating}
                        onClick={() => navigate({ page: String(page - 1) })}
                        className="h-9 rounded-lg border-border-strong bg-card gap-1"
                      >
                        <ChevronLeft className="size-4" />
                        <span>Previous</span>
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={page >= totalPages || isNavigating}
                        onClick={() => navigate({ page: String(page + 1) })}
                        className="h-9 rounded-lg border-border-strong bg-card gap-1"
                      >
                        <span>Next</span>
                        <ChevronRight className="size-4" />
                      </Button>
                    </div>
                  )}
                </div>
              )}
            </section>
        )}
      </div>

      {/* Add / Edit Student Dialog */}
      <StudentFormDialog
        open={dialogOpen}
        onOpenChange={(open) => {
          setDialogOpen(open);
          if (!open) {
            setEditingStudent(null);
            setStudentPhoto(null);
            setBirthCertFile(null);
            setOtherDocFile(null);
            setClientErrors({});
          }
          if (open) setTimeout(() => rollInputRef.current?.focus(), 100);
        }}
        editingStudent={editingStudent}
        classes={classes}
        allSections={allSections}
        selectedClassId={selectedClassId}
        academicYear={sessionYear}
        formClassId={formClassId}
        setFormClassId={setFormClassId}
        formSectionId={formSectionId}
        setFormSectionId={setFormSectionId}
        form={form}
        setForm={setForm}
        studentPhoto={studentPhoto}
        setStudentPhoto={setStudentPhoto}
        birthCertFile={birthCertFile}
        setBirthCertFile={setBirthCertFile}
        otherDocFile={otherDocFile}
        setOtherDocFile={setOtherDocFile}
        clientErrors={clientErrors}
        clearFieldError={clearFieldError}
        rollInputRef={rollInputRef}
        rollManualEditRef={rollManualEditRef}
        getNextSuggestedRoll={getNextSuggestedRoll}
        formAction={formAction}
        onSubmit={handleStudentFormSubmit}
        savePending={savePending}
      />

      {/* Student Profile Drawer */}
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
      <TransferStudentDialog
        open={transferDialogOpen}
        onOpenChange={setTransferDialogOpen}
        student={transferStudentRow}
        classes={classes}
        targetClassId={transferTargetClass}
        onTargetClassChange={setTransferTargetClass}
        targetSectionId={transferTargetSection}
        onTargetSectionChange={setTransferTargetSection}
        targetSections={transferTargetSections}
        roll={transferRoll}
        onRollChange={setTransferRoll}
        transferring={transferring}
        onConfirm={() => void handleTransfer()}
      />

      {/* Import Dialog */}
      <ImportStudentsDialog
        open={importDialogOpen}
        onOpenChange={setImportDialogOpen}
        targetClassName={selectedClass?.name ?? ""}
        targetSectionName={
          sections.find((s) => s.id === defaultWriteSectionId)?.name ?? ""
        }
        onCsvImport={handleCSVImport}
        sheetsForm={sheetsForm}
        setSheetsForm={setSheetsForm}
        sheetsLoading={sheetsLoading}
        onGoogleSheetsFetch={() => void handleGoogleSheetsFetch()}
      />

      {/* Bulk Admit Card Dialog */}
      <BulkAdmitCardDialog
        open={admitExamDialogOpen}
        onOpenChange={setAdmitExamDialogOpen}
        loading={admitExamsLoading}
        options={admitExamOptions}
        selectedExamId={selectedAdmitExamId}
        onSelectedExamChange={setSelectedAdmitExamId}
        studentCount={sortedStudents.length}
        onConfirm={() => {
          const chosen = admitExamOptions.find(
            (e) => e.id === selectedAdmitExamId
          );
          setAdmitExamDialogOpen(false);
          void handlePrintBulkAdmitCards(
            chosen ? { id: chosen.id, name: chosen.name } : undefined
          );
        }}
      />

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
        onOpenChange={(open) =>
          setPrintPreview((prev) => ({ ...prev, open }))
        }
        title={printPreview.title}
        html={printPreview.html}
        landscape={printPreview.landscape}
      />
    </>
  );
}
