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
import {
  prefetchStudentProfile,
  studentProfileCache,
} from "@/lib/students/prefetch-profile";
import {
  getStudentStatusMeta,
  normalizeStudentStatus,
  STUDENT_STATUS_META,
  type StudentStatus,
  type StudentStatusFilter,
} from "@/lib/students/status";
import {
  bulkUpdateStudentStatusAction,
  deleteStudentAction,
  importStudentsFromCsvAction,
  importStudentsFromSheetsAction,
  quickAddStudentAction,
  saveStudentAction,
  transferStudentAction,
  updateStudentStatusAction,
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
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  AlertCircle,
  ChevronDown,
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
  SlidersHorizontal,
  Trash2,
  Upload,
  UserCheck,
  UserMinus,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  getTodayDhakaIso,
  validateAdmissionFile,
} from "@/lib/admission";
import {
  createEmptyStudentForm,
  inferGenderFromSectionName,
  inferProgrammeFromClassName,
  type StudentFormValues,
} from "./student-form-helpers";
import type {
  StudentGenderFilter,
  StudentResidenceFilter,
  StudentsViewProps,
  UrlParamKey,
} from "./types";

const StudentFormDialog = dynamic(
  () => import("./student-form-dialog").then((m) => m.StudentFormDialog),
  { ssr: false }
);
const TransferStudentDialog = dynamic(
  () => import("./student-dialogs").then((m) => m.TransferStudentDialog),
  { ssr: false }
);
const ImportStudentsDialog = dynamic(
  () => import("./student-dialogs").then((m) => m.ImportStudentsDialog),
  { ssr: false }
);
const BulkAdmitCardDialog = dynamic(
  () => import("./student-dialogs").then((m) => m.BulkAdmitCardDialog),
  { ssr: false }
);
const PrintPreviewModal = dynamic(
  () =>
    import("@/components/print/print-preview-modal").then(
      (m) => m.PrintPreviewModal
    ),
  { ssr: false }
);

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
  inactive = false,
}: {
  name: string;
  photoUrl?: string | null;
  inactive?: boolean;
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
        className={cn(
          "size-9 rounded-lg object-cover border border-border shrink-0 bg-card",
          inactive && "opacity-75 grayscale-[30%]"
        )}
      />
    );
  }

  return (
    <span
      aria-hidden="true"
      className={cn(
        "size-9 rounded-lg border flex items-center justify-center font-semibold text-[13.5px] shrink-0 transition-colors duration-150",
        inactive
          ? "bg-secondary text-text-secondary border-border group-hover:border-border-strong"
          : "bg-[var(--accent)] text-[var(--accent-foreground)] border-primary/20 group-hover:bg-primary group-hover:text-primary-foreground group-hover:border-primary"
      )}
    >
      {initial}
    </span>
  );
}

function getResidenceTags(student: Student): string[] {
  const tags: string[] = [];
  if (student.residence_type === "residential") {
    tags.push("Residential");
  } else if (student.residence_type === "day_care") {
    tags.push("Day care");
  }
  if (student.uses_transport && student.residence_type !== "residential") {
    tags.push("Transport");
  }
  return tags;
}

export function StudentsView({
  classes,
  sections,
  allSections,
  classCounts,
  sectionCounts,
  statusCounts,
  nextRollBySection,
  selectedClassId,
  selectedSectionId,
  statusFilter,
  searchQuery,
  genderFilter,
  residenceFilter,
  page,
  pageSize,
  totalCount,
  students,
  schoolInfo,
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
  const [mountedModals, setMountedModals] = useState({
    form: false,
    profile: false,
    transfer: false,
    import: false,
    admit: false,
    print: false,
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
        status: statusFilter !== "active" ? statusFilter : null,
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
        if (!value) continue;
        if (key === "status") {
          if (value !== "active") next.set(key, value);
          continue;
        }
        if (value !== "all") {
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
      statusFilter,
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
  const [admitTargetStudents, setAdmitTargetStudents] = useState<
    Student[] | null
  >(null);
  const [statusUpdating, setStatusUpdating] = useState(false);
  const [profileRefreshKey, setProfileRefreshKey] = useState(0);

  useEffect(() => {
    setSelectedIds(new Set());
  }, [students]);

  const getNextSuggestedRoll = useCallback(
    (sectionId: string): string => {
      if (sectionId && nextRollBySection[sectionId]) {
        return nextRollBySection[sectionId];
      }
      if (nextRollBySection.all) {
        return nextRollBySection.all;
      }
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
    [nextRollBySection, students]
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
  const editingStudentIdRef = useRef<string | null>(null);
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
    editingStudentIdRef.current = editingStudent?.id ?? null;
  }, [editingStudent]);

  useEffect(() => {
    if (!formState) return;
    if (formState.success) {
      toast.success(formState.message ?? "Saved");
      if (editingStudentIdRef.current) {
        studentProfileCache.delete(editingStudentIdRef.current);
        setProfileRefreshKey((k) => k + 1);
      }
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
      if (initialProfileStudentId) {
        setProfileStudentId(initialProfileStudentId);
        setProfileDialogOpen(true);
      }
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
        status: normalizeStudentStatus(student.status),
        fees_start_month: Number(student.fees_start_month) || 1,
        gender: student.gender || "",
        date_of_birth: student.date_of_birth || "",
        birth_certificate_no: student.birth_certificate_no || "",
        religion: student.religion || "",
        blood_group: student.blood_group || "",
        nationality: student.nationality || "",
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
        admission_date: student.admission_date || "",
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
        studentProfileCache.delete(transferStudentRow.id);
        setProfileRefreshKey((k) => k + 1);
        toast.success(res.message ?? "Student transferred successfully");
        setTransferDialogOpen(false);
      } else {
        toast.error(res.message ?? "Failed to transfer student");
      }
    } finally {
      setTransferring(false);
    }
  };

  // ── Confirm Dialog (Delete & Status Changes) ─────────────────────────────
  const [confirmState, setConfirmState] = useState<{
    open: boolean;
    title: string;
    description: string;
    confirmLabel: string;
    variant: "default" | "destructive";
    onConfirm: () => void | Promise<void>;
  }>({
    open: false,
    title: "",
    description: "",
    confirmLabel: "Confirm",
    variant: "destructive",
    onConfirm: () => {
      /* noop */
    },
  });

  const handleDelete = useCallback(
    (student: Student) => {
      setConfirmState({
        open: true,
        title: `Delete "${student.name}"?`,
        description: `Roll: ${student.roll}. This student and all associated marks will be permanently removed. If the student has left the madrasah, consider marking them Inactive or Transferred instead to keep historical records.`,
        confirmLabel: "Delete permanently",
        variant: "destructive",
        onConfirm: async () => {
          const res = await deleteStudentAction(student.id);
          if (res.success) {
            studentProfileCache.delete(student.id);
            if (profileStudentId === student.id) {
              setProfileDialogOpen(false);
              setProfileStudentId(null);
            }
            toast.success("Student record deleted");
          } else {
            toast.error(res.message ?? "Failed to delete");
          }
          setConfirmState((prev) => ({ ...prev, open: false }));
        },
      });
    },
    [profileStudentId]
  );

  const executeStatusChange = useCallback(
    async (student: Student, nextStatus: StudentStatus) => {
      setStatusUpdating(true);
      try {
        const res = await updateStudentStatusAction({
          student_id: student.id,
          status: nextStatus,
        });
        if (res.success) {
          studentProfileCache.delete(student.id);
          setProfileRefreshKey((k) => k + 1);
          toast.success(
            res.message ??
            `${student.name} marked as ${STUDENT_STATUS_META[nextStatus].label}`
          );
          startNavigation(() => router.refresh());
        } else {
          toast.error(res.message ?? "Failed to update student status");
        }
      } finally {
        setStatusUpdating(false);
      }
    },
    [router]
  );

  const handleRequestStatusChange = useCallback(
    (student: Student, nextStatus: StudentStatus) => {
      const current = normalizeStudentStatus(student.status);
      if (current === nextStatus) return;

      if (nextStatus === "active") {
        void executeStatusChange(student, "active");
        return;
      }

      const meta = STUDENT_STATUS_META[nextStatus];
      setConfirmState({
        open: true,
        title: `Mark "${student.name}" as ${meta.label}?`,
        description: `Roll ${student.roll}. ${meta.description} You can reactivate this student at any time.`,
        confirmLabel: `Mark ${meta.label.toLowerCase()}`,
        variant: nextStatus === "inactive" ? "destructive" : "default",
        onConfirm: async () => {
          await executeStatusChange(student, nextStatus);
          setConfirmState((prev) => ({ ...prev, open: false }));
        },
      });
    },
    [executeStatusChange]
  );

  const handleBulkStatusChange = useCallback(
    (ids: string[], nextStatus: StudentStatus) => {
      if (ids.length === 0) return;
      const meta = STUDENT_STATUS_META[nextStatus];

      const runBulk = async () => {
        setStatusUpdating(true);
        try {
          const res = await bulkUpdateStudentStatusAction({
            student_ids: ids,
            status: nextStatus,
          });
          if (res.success) {
            for (const id of ids) {
              studentProfileCache.delete(id);
            }
            setSelectedIds(new Set());
            toast.success(
              res.message ??
              `${ids.length} student${ids.length === 1 ? "" : "s"} marked as ${meta.label}`
            );
            startNavigation(() => router.refresh());
          } else {
            toast.error(res.message ?? "Failed to update student statuses");
          }
        } finally {
          setStatusUpdating(false);
        }
      };

      if (nextStatus === "active") {
        void runBulk();
        return;
      }

      setConfirmState({
        open: true,
        title: `Mark ${ids.length} student${ids.length === 1 ? "" : "s"} as ${meta.label}?`,
        description: `${meta.description} You can reactivate them individually or in bulk anytime.`,
        confirmLabel: `Mark ${meta.label.toLowerCase()}`,
        variant: nextStatus === "inactive" ? "destructive" : "default",
        onConfirm: async () => {
          await runBulk();
          setConfirmState((prev) => ({ ...prev, open: false }));
        },
      });
    },
    [router]
  );

  // ── CSV & Google Sheets import ───────────────────────────────────────────
  const [importTargetSectionId, setImportTargetSectionId] = useState<string>(
    defaultWriteSectionId
  );
  useEffect(() => {
    setImportTargetSectionId(defaultWriteSectionId);
  }, [defaultWriteSectionId]);

  const effectiveImportSectionId =
    sections.some((s) => s.id === importTargetSectionId)
      ? importTargetSectionId
      : defaultWriteSectionId;

  const handleCSVImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !selectedClassId || !effectiveImportSectionId) return;
    try {
      const Papa = (await import("papaparse")).default;
      Papa.parse<Record<string, string>>(file, {
        header: true,
        skipEmptyLines: true,
        complete: async (results) => {
          try {
            const rows = results.data.map((r) => {
              const rawGroup = String(r.group ?? r.Group ?? r.group_name ?? "").trim();
              return {
                roll: String(r.roll ?? r.Roll ?? "").trim(),
                name: String(r.name ?? r.Name ?? "").trim(),
                group_name: ["Science", "Arts", "Commerce", "Muzabbid"].includes(
                  rawGroup
                )
                  ? rawGroup
                  : null,
                gender: String(r.gender ?? r.Gender ?? "").trim() || null,
                phone: String(r.phone ?? r.Phone ?? r.mobile ?? "").trim() || null,
                father_name:
                  String(r.father_name ?? r.Father ?? r["Father Name"] ?? "").trim() ||
                  null,
                mother_name:
                  String(r.mother_name ?? r.Mother ?? r["Mother Name"] ?? "").trim() ||
                  null,
              };
            });

            const res = await importStudentsFromCsvAction({
              class_id: selectedClassId,
              section_id: effectiveImportSectionId,
              rows,
            });

            if (res.success) {
              toast.success(res.message ?? `${res.imported} students imported`);
              setImportDialogOpen(false);
            } else {
              toast.error(res.message ?? "Import failed");
            }
          } catch (err: unknown) {
            toast.error(
              err instanceof Error ? err.message : "Failed to import CSV students"
            );
          }
        },
        error: (err) => {
          toast.error(err.message || "Failed to parse CSV file");
        },
      });
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "Failed to load CSV parser"
      );
    }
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
        section_id: effectiveImportSectionId,
        sheet_id: sheetId,
        sheet_range: range,
        rows: parsedRows,
        persist_config: persistConfig,
      });
      if (!actionRes.success)
        throw new Error(actionRes.message ?? "Database upsert failed");
      return actionRes.imported ?? 0;
    },
    [selectedClassId, effectiveImportSectionId]
  );

  const [importDialogOpen, setImportDialogOpen] = useState(false);
  const [sheetsForm, setSheetsForm] = useState({ sheetId: "", range: "" });
  const [sheetsLoading, setSheetsLoading] = useState(false);

  const handleGoogleSheetsFetch = async () => {
    if (!sheetsForm.sheetId || !sheetsForm.range) {
      toast.error("Sheet ID and range are required");
      return;
    }
    if (!selectedClassId || !effectiveImportSectionId) {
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
  const suppressSearchSyncRef = useRef(false);

  useEffect(() => {
    setSearchInput(searchQuery);
  }, [searchQuery]);

  useEffect(() => {
    if (suppressSearchSyncRef.current) {
      suppressSearchSyncRef.current = false;
      return;
    }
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
    statusFilter !== "active" ||
    genderFilter !== "all" ||
    residenceFilter !== "all" ||
    selectedSectionId !== "all"
  );

  const selectedStudentsList = useMemo(
    () => sortedStudents.filter((s) => selectedIds.has(s.id)),
    [sortedStudents, selectedIds]
  );

  const selectedActiveIds = useMemo(
    () =>
      selectedStudentsList
        .filter((s) => normalizeStudentStatus(s.status) === "active")
        .map((s) => s.id),
    [selectedStudentsList]
  );

  const selectedNonActiveIds = useMemo(
    () =>
      selectedStudentsList
        .filter((s) => normalizeStudentStatus(s.status) !== "active")
        .map((s) => s.id),
    [selectedStudentsList]
  );

  const showSectionColumn =
    selectedSectionId === "all" && sections.length > 1;

  // ── Print & Export handlers ──────────────────────────────────────────────
  const handlePrintRoster = async () => {
    if (!students || students.length === 0) {
      toast.error("No students to print in current view");
      return;
    }
    try {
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
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "Failed to prepare class roster"
      );
    }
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
    try {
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
          className: stuClass?.name || "",
          sectionName: stuSection?.name || undefined,
          groupName: s.group_name || undefined,
          dateOfBirth: s.date_of_birth || undefined,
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
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "Failed to prepare student ID cards"
      );
    }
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
        "Status",
        "Class",
        "Section",
        "Gender",
        "Father Name",
        "Mother Name",
        "DOB",
        "Phone",
        "Guardian Email",
        "Blood Group",
        "Group",
        "Residence",
        "Transport",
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
      const statusLabel = getStudentStatusMeta(s.status).label;
      lines.push(
        csvRow([
          s.roll,
          s.student_id || "",
          s.name,
          statusLabel,
          stuClass?.name || "",
          stuSection?.name || "",
          s.gender || "",
          s.father_name || "",
          s.mother_name || "",
          s.date_of_birth || "",
          s.phone || "",
          s.guardian_email || "",
          s.blood_group || "",
          s.group_name && s.group_name !== "None" ? s.group_name : "General",
          s.residence_type || "non_residential",
          s.uses_transport ? s.transport_route || "Yes" : "No",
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

  const openBulkAdmitDialog = async (targetStudents?: Student[]) => {
    const list =
      targetStudents && targetStudents.length > 0
        ? targetStudents
        : sortedStudents;
    if (!list || list.length === 0) {
      toast.error("No students to print in current view");
      return;
    }
    setAdmitTargetStudents(
      targetStudents && targetStudents.length > 0 ? targetStudents : null
    );
    setAdmitExamDialogOpen(true);
    setAdmitExamsLoading(true);
    try {
      const supabase = createClient();
      const classIds = Array.from(
        new Set(list.map((s) => s.class_id).filter(Boolean))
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

  const handlePrintBulkAdmitCards = async (
    chosenExam?: {
      id: string;
      name: string;
    },
    targetStudents?: Student[] | null
  ) => {
    const list =
      targetStudents && targetStudents.length > 0
        ? targetStudents
        : sortedStudents;
    if (!list || list.length === 0) {
      toast.error("No students to print in current view");
      return;
    }

    let targetExam = chosenExam || null;
    if (!targetExam) {
      const supabase = createClient();
      const { data: fallbackExam } = await supabase
        .from("exams")
        .select("id, name")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      targetExam = fallbackExam;
    }

    if (!targetExam?.id) {
      toast.error("Select an examination before generating admit cards");
      return;
    }

    try {
      const res = await fetch("/api/exams/admit-cards/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          exam_id: targetExam.id,
          student_ids: list.map((s) => s.id),
          layout: list.length === 1 ? "single" : "bulk",
        }),
      });
      const json = (await res.json()) as {
        success?: boolean;
        error?: string;
        code?: string;
        blocked_students?: Array<{ student_name: string; roll: string }>;
        data?: { html: string; cards_count: number };
      };

      if (!res.ok || !json.success || !json.data?.html) {
        if (json.code === "EXAM_FEE_UNPAID") {
          toast.error(
            json.error ||
            "Some selected students have unpaid exam fees. Open Admit Cards to review clearance or request Super Admin override.",
            {
              action: {
                label: "Open Admit Cards",
                onClick: () => {
                  router.push(`/admit-cards?examId=${encodeURIComponent(targetExam!.id)}`);
                },
              },
            }
          );
        } else {
          toast.error(json.error || "Unable to generate admit cards");
        }
        return;
      }

      setPrintPreview({
        open: true,
        title: `Bulk Admit Cards (${json.data.cards_count})`,
        html: json.data.html,
        landscape: false,
      });
    } catch {
      toast.error("Failed to generate admit cards");
    }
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

    const photoErr = validateAdmissionFile(studentPhoto, "photo", false);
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

  const handleClearSearch = useCallback(() => {
    suppressSearchSyncRef.current = true;
    setSearchInput("");
    navigate({ q: null, page: null });
  }, [navigate]);

  const handleClearFilters = useCallback(() => {
    suppressSearchSyncRef.current = true;
    setSearchInput("");
    navigate({
      sectionId: "all",
      status: "active",
      q: null,
      gender: null,
      residence: null,
      page: null,
    });
  }, [navigate]);

  const statusOptions = useMemo<
    Array<{ value: StudentStatusFilter; label: string; count: number }>
  >(
    () => [
      { value: "active", label: "Active", count: statusCounts.active },
      { value: "inactive", label: "Inactive", count: statusCounts.inactive },
      {
        value: "transferred",
        label: "Transferred",
        count: statusCounts.transferred,
      },
      {
        value: "graduated",
        label: "Graduated",
        count: statusCounts.graduated,
      },
      { value: "all", label: "All statuses", count: statusCounts.all },
    ],
    [statusCounts]
  );

  const handleClearFilterChip = useCallback(
    (key: "status" | "section" | "search" | "gender" | "residence") => {
      if (key === "status") {
        navigate({ status: "active", page: null });
      } else if (key === "section") {
        navigate({ sectionId: "all", page: null });
      } else if (key === "search") {
        handleClearSearch();
      } else if (key === "gender") {
        navigate({ gender: "all", page: null });
      } else if (key === "residence") {
        navigate({ residence: "all", page: null });
      }
    },
    [navigate, handleClearSearch]
  );

  const activeSecondaryFilterCount =
    (statusFilter !== "active" ? 1 : 0) +
    (genderFilter !== "all" ? 1 : 0) +
    (residenceFilter !== "all" ? 1 : 0);

  const activeFilterChips = useMemo(() => {
    const chips: Array<{
      key: "status" | "section" | "search" | "gender" | "residence";
      label: string;
    }> = [];
    if (statusFilter !== "active") {
      chips.push({
        key: "status",
        label:
          statusFilter === "all"
            ? "Status: All statuses"
            : `Status: ${STUDENT_STATUS_META[statusFilter].label}`,
      });
    }
    if (selectedSection) {
      chips.push({
        key: "section",
        label: `Section: ${selectedSection.name}`,
      });
    }
    if (searchQuery) {
      chips.push({
        key: "search",
        label: `Search: "${searchQuery}"`,
      });
    }
    if (genderFilter !== "all") {
      chips.push({
        key: "gender",
        label: `Gender: ${genderFilter === "male" ? "Male" : "Female"}`,
      });
    }
    if (residenceFilter !== "all") {
      const residenceLabels: Record<
        Exclude<StudentResidenceFilter, "all">,
        string
      > = {
        non_residential: "Non-residential",
        residential: "Residential",
        day_care: "Day care",
        transport: "Uses transport",
      };
      chips.push({
        key: "residence",
        label: `Residence: ${residenceLabels[residenceFilter]}`,
      });
    }
    return chips;
  }, [statusFilter, selectedSection, searchQuery, genderFilter, residenceFilter]);

  useEffect(() => {
    if (
      (dialogOpen && !mountedModals.form) ||
      (profileDialogOpen && !mountedModals.profile) ||
      (transferDialogOpen && !mountedModals.transfer) ||
      (importDialogOpen && !mountedModals.import) ||
      (admitExamDialogOpen && !mountedModals.admit) ||
      (printPreview.open && !mountedModals.print)
    ) {
      setMountedModals((prev) => ({
        form: prev.form || dialogOpen,
        profile: prev.profile || profileDialogOpen,
        transfer: prev.transfer || transferDialogOpen,
        import: prev.import || importDialogOpen,
        admit: prev.admit || admitExamDialogOpen,
        print: prev.print || printPreview.open,
      }));
    }
  }, [
    dialogOpen,
    profileDialogOpen,
    transferDialogOpen,
    importDialogOpen,
    admitExamDialogOpen,
    printPreview.open,
    mountedModals,
  ]);

  const showStatusBadgeInRows = statusFilter !== "active";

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

        {/* 3. Unified Roster Card with Class & Section Dropdown Filters */}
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
              "relative overflow-hidden transition-opacity duration-150",
              isNavigating && "opacity-80"
            )}
          >
            {isNavigating && (
              <div
                aria-hidden="true"
                className="absolute inset-x-0 top-0 h-0.5 bg-primary/80 z-10"
              />
            )}

            {/* Filter & Control Toolbar */}
            <div className="px-5 sm:px-6 py-4 border-b border-border space-y-3">
              {/* Row 1: Roster Title + Utilities */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 min-w-0">
                  <h2 className={DASH_SECTION_TITLE}>
                    {selectedClass?.name || "Class"} roster
                  </h2>
                  <span className="text-[13px] font-medium text-text-muted tabular-nums">
                    · {totalCount.toLocaleString()}{" "}
                    {totalCount === 1 ? "student" : "students"}
                  </span>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {hasActiveFilters && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={handleClearFilters}
                      className="h-9 px-2.5 text-[13px] text-[var(--link)] hover:text-primary"
                    >
                      Reset view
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

              {/* Row 2: Search, Class, Section & Secondary Filters Popover */}
              <div className="flex flex-col lg:flex-row lg:items-center gap-2.5">
                <div className="relative flex-1 min-w-0">
                  <Search
                    className="size-4 absolute left-3 top-1/2 -translate-y-1/2 text-text-muted pointer-events-none"
                    strokeWidth={1.75}
                  />
                  <Input
                    id="students-search-input"
                    type="search"
                    aria-label="Search students"
                    placeholder="Search name, roll, ID, father, or phone"
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    className="pl-9 pr-9 h-11 sm:h-10 rounded-lg border-border-strong bg-background text-base md:text-sm"
                  />
                  {searchInput && (
                    <button
                      type="button"
                      onClick={() => setSearchInput("")}
                      aria-label="Clear search"
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 size-8 rounded-md flex items-center justify-center text-text-muted hover:text-foreground hover:bg-surface-hover cursor-pointer focus-visible:outline-2 focus-visible:outline-ring"
                    >
                      <X className="size-3.5" />
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 lg:flex lg:items-center gap-2.5 shrink-0">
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
                      className="w-full lg:w-[172px] h-11 sm:h-10 rounded-lg border-border-strong bg-card text-[13.5px] font-medium tabular-nums"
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
                      className="w-full lg:w-[162px] h-11 sm:h-10 rounded-lg border-border-strong bg-card text-[13.5px] font-medium tabular-nums"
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

                  <Popover>
                    <PopoverTrigger asChild>
                      <Button
                        type="button"
                        variant="outline"
                        aria-label={
                          activeSecondaryFilterCount > 0
                            ? `Filters (${activeSecondaryFilterCount} active)`
                            : "Filters"
                        }
                        className={cn(
                          SURFACE_MASTHEAD_OUTLINE,
                          "w-full lg:w-auto justify-center tabular-nums",
                          activeSecondaryFilterCount > 0 &&
                            "border-primary text-[var(--link)] bg-[var(--primary-pale)]/60 dark:bg-[var(--accent)]/60"
                        )}
                      >
                        <SlidersHorizontal
                          className="size-4 shrink-0"
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                        <span>
                          {activeSecondaryFilterCount > 0
                            ? `Filters (${activeSecondaryFilterCount})`
                            : "Filters"}
                        </span>
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent align="end" className="w-72 space-y-3.5">
                      <div className="flex items-center justify-between gap-2 pb-2 border-b border-border">
                        <span className="text-[13.5px] font-semibold text-foreground">
                          Filter students
                        </span>
                        {activeSecondaryFilterCount > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              navigate({
                                status: "active",
                                gender: "all",
                                residence: "all",
                                page: null,
                              })
                            }
                            className="text-xs font-medium text-[var(--link)] hover:text-primary cursor-pointer focus-visible:outline-2 focus-visible:outline-ring rounded px-1 py-0.5"
                          >
                            Reset
                          </button>
                        )}
                      </div>

                      <div className="space-y-1.5">
                        <label
                          htmlFor="students-filter-status"
                          className="block text-xs font-semibold text-text-secondary"
                        >
                          Enrollment status
                        </label>
                        <Select
                          value={statusFilter}
                          onValueChange={(nextStatus) =>
                            navigate({
                              status: nextStatus as StudentStatusFilter,
                              page: null,
                            })
                          }
                        >
                          <SelectTrigger
                            id="students-filter-status"
                            aria-label="Filter by enrollment status"
                            className="w-full h-11 sm:h-10 rounded-lg border-border-strong bg-card text-[13.5px] font-medium tabular-nums"
                          >
                            <SelectValue placeholder="Active" />
                          </SelectTrigger>
                          <SelectContent>
                            {statusOptions.map((opt) => (
                              <SelectItem key={opt.value} value={opt.value}>
                                {opt.label} ({opt.count})
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="space-y-1.5">
                        <label
                          htmlFor="students-filter-gender"
                          className="block text-xs font-semibold text-text-secondary"
                        >
                          Gender
                        </label>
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
                            className="w-full h-11 sm:h-10 rounded-lg border-border-strong bg-card text-[13.5px]"
                          >
                            <SelectValue placeholder="All genders" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="all">All genders</SelectItem>
                            <SelectItem value="male">Male</SelectItem>
                            <SelectItem value="female">Female</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="space-y-1.5">
                        <label
                          htmlFor="students-filter-residence"
                          className="block text-xs font-semibold text-text-secondary"
                        >
                          Residence &amp; transport
                        </label>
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
                            className="w-full h-11 sm:h-10 rounded-lg border-border-strong bg-card text-[13.5px]"
                          >
                            <SelectValue placeholder="All residence" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="all">All residence</SelectItem>
                            <SelectItem value="non_residential">
                              Non-residential
                            </SelectItem>
                            <SelectItem value="residential">
                              Residential
                            </SelectItem>
                            <SelectItem value="day_care">Day care</SelectItem>
                            <SelectItem value="transport">
                              Uses transport
                            </SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </PopoverContent>
                  </Popover>
                </div>
              </div>

              {/* Active Filter Chips */}
              {activeFilterChips.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  {activeFilterChips.map((chip) => (
                    <button
                      key={chip.key}
                      type="button"
                      onClick={() => handleClearFilterChip(chip.key)}
                      className="inline-flex items-center gap-1.5 h-8 sm:h-7 px-2.5 rounded-md border border-border-strong bg-background text-[13px] font-medium text-foreground hover:border-primary hover:text-[var(--link)] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-ring"
                    >
                      <span>{chip.label}</span>
                      <X className="size-3 text-text-muted" aria-hidden="true" />
                    </button>
                  ))}
                </div>
              )}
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
                    className="flex-auto sm:flex-none min-w-fit min-h-11 sm:min-h-9 gap-1.5 rounded-lg font-semibold"
                    onClick={() =>
                      void handlePrintBulkIdCards(selectedStudentsList)
                    }
                  >
                    <CreditCard className="size-3.5" strokeWidth={1.75} />
                    <span>Print ID cards</span>
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="flex-auto sm:flex-none min-w-fit min-h-11 sm:min-h-9 gap-1.5 rounded-lg border-border-strong bg-card"
                    onClick={() =>
                      void openBulkAdmitDialog(selectedStudentsList)
                    }
                  >
                    <GraduationCap className="size-3.5" strokeWidth={1.75} />
                    <span>Print admit cards</span>
                  </Button>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="flex-auto sm:flex-none min-w-fit min-h-11 sm:min-h-9 gap-1.5 rounded-lg border-border-strong bg-card"
                      >
                        <span>More</span>
                        <ChevronDown className="size-3.5 opacity-75" strokeWidth={1.75} />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-48">
                      {selectedActiveIds.length > 0 && (
                        <DropdownMenuItem
                          disabled={statusUpdating}
                          onSelect={() =>
                            handleBulkStatusChange(selectedActiveIds, "inactive")
                          }
                        >
                          <UserMinus className="size-4" strokeWidth={1.75} />
                          <span>Mark inactive</span>
                        </DropdownMenuItem>
                      )}
                      {selectedNonActiveIds.length > 0 && (
                        <DropdownMenuItem
                          disabled={statusUpdating}
                          onSelect={() =>
                            handleBulkStatusChange(selectedNonActiveIds, "active")
                          }
                        >
                          <UserCheck className="size-4" strokeWidth={1.75} />
                          <span>Reactivate</span>
                        </DropdownMenuItem>
                      )}
                      {(selectedActiveIds.length > 0 ||
                        selectedNonActiveIds.length > 0) && (
                        <DropdownMenuSeparator />
                      )}
                      <DropdownMenuItem
                        onSelect={() => handleExportCsv(selectedStudentsList)}
                      >
                        <Download className="size-4" strokeWidth={1.75} />
                        <span>Export CSV</span>
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="flex-auto sm:flex-none min-w-fit min-h-11 sm:min-h-9 gap-1 rounded-lg text-[var(--accent-foreground)]"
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
                  statusFilter !== "active" &&
                    statusFilter !== "all" &&
                    !searchQuery &&
                    genderFilter === "all" &&
                    residenceFilter === "all"
                    ? `No ${STUDENT_STATUS_META[statusFilter].label.toLowerCase()} students in ${selectedClass?.name || "this class"}`
                    : hasActiveFilters
                      ? "No students match your current filters"
                      : `No active students in ${selectedClass?.name || "this class"}`
                }
                description={
                  statusFilter === "active" &&
                    !hasActiveFilters &&
                    statusCounts.inactive > 0
                    ? `There ${statusCounts.inactive === 1 ? "is" : "are"} ${statusCounts.inactive} inactive student${statusCounts.inactive === 1 ? "" : "s"} in this roster.`
                    : statusFilter !== "active" &&
                      statusFilter !== "all" &&
                      !searchQuery &&
                      genderFilter === "all" &&
                      residenceFilter === "all"
                      ? "Students marked with this status will appear here while keeping their full academic and fee history."
                      : hasActiveFilters
                        ? "Try adjusting your search query, status, section, gender, or residence filter."
                        : "Register the first student using the quick-add bar below, Add student, or CSV/Sheets import."
                }
                action={
                  statusFilter === "active" &&
                    !hasActiveFilters &&
                    statusCounts.inactive > 0
                    ? {
                      label: `View inactive students (${statusCounts.inactive})`,
                      onClick: () =>
                        navigate({ status: "inactive", page: null }),
                      variant: "outline",
                    }
                    : hasActiveFilters
                      ? {
                        label: "Reset to active students",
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
                      label:
                        statusCounts.inactive > 0
                          ? "Add student"
                          : "Import CSV",
                      icon: statusCounts.inactive > 0 ? Plus : Upload,
                      onClick:
                        statusCounts.inactive > 0
                          ? openCreateDialog
                          : () => setImportDialogOpen(true),
                      variant:
                        statusCounts.inactive > 0 ? "default" : "outline",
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
                    const status = normalizeStudentStatus(student.status);
                    const statusMeta = getStudentStatusMeta(status);
                    const isInactive = status !== "active";
                    const residenceTags = getResidenceTags(student);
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
                            inactive={isInactive}
                          />
                          <div className="flex-1 min-w-0 space-y-1">
                            <div className="flex items-center gap-2 min-w-0">
                              <p className="font-semibold text-[15px] text-foreground group-hover:text-[var(--link)] transition-colors truncate">
                                {student.name}
                              </p>
                              {(showStatusBadgeInRows || isInactive) && (
                                <Badge
                                  variant={statusMeta.badgeVariant}
                                  dot
                                  className="h-5 px-2 text-[13px] shrink-0"
                                >
                                  {statusMeta.label}
                                </Badge>
                              )}
                            </div>
                            <p className="text-[13px] text-text-secondary tabular-nums truncate">
                              Roll {student.roll}
                              {secName ? ` · ${secName}` : ""}
                              {student.student_id
                                ? ` · ${student.student_id}`
                                : ""}
                            </p>
                            {(student.phone ||
                              residenceTags.length > 0 ||
                              groupLabel) && (
                                <p className="text-[13px] text-text-muted tabular-nums truncate">
                                  {[student.phone, groupLabel, ...residenceTags]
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
                          <DropdownMenuContent align="end" className="w-52">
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
                            {status !== "active" ? (
                              <DropdownMenuItem
                                disabled={statusUpdating}
                                onSelect={() =>
                                  handleRequestStatusChange(student, "active")
                                }
                              >
                                <UserCheck className="size-4" />
                                <span>Reactivate student</span>
                              </DropdownMenuItem>
                            ) : (
                              <DropdownMenuItem
                                disabled={statusUpdating}
                                onSelect={() =>
                                  handleRequestStatusChange(
                                    student,
                                    "inactive"
                                  )
                                }
                              >
                                <UserMinus className="size-4" />
                                <span>Mark inactive</span>
                              </DropdownMenuItem>
                            )}
                            {status !== "transferred" && (
                              <DropdownMenuItem
                                disabled={statusUpdating}
                                onSelect={() =>
                                  handleRequestStatusChange(
                                    student,
                                    "transferred"
                                  )
                                }
                              >
                                <MoveRight className="size-4" />
                                <span>Mark transferred (TC)</span>
                              </DropdownMenuItem>
                            )}
                            {status !== "graduated" && (
                              <DropdownMenuItem
                                disabled={statusUpdating}
                                onSelect={() =>
                                  handleRequestStatusChange(
                                    student,
                                    "graduated"
                                  )
                                }
                              >
                                <GraduationCap className="size-4" />
                                <span>Mark graduated</span>
                              </DropdownMenuItem>
                            )}
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                              variant="destructive"
                              onSelect={() => handleDelete(student)}
                            >
                              <Trash2 className="size-4" />
                              <span>Delete permanently</span>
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
                          {showStatusBadgeInRows ? "Status & group" : "Group & residence"}
                        </th>
                        <th className="pl-3 pr-5 text-right text-[13px] font-semibold text-text-muted whitespace-nowrap">
                          Actions
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {sortedStudents.map((student) => {
                        const secName = sectionNameById.get(
                          student.section_id
                        );
                        const status = normalizeStudentStatus(student.status);
                        const statusMeta = getStudentStatusMeta(status);
                        const isInactive = status !== "active";
                        const residenceTags = getResidenceTags(student);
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
                              "group h-14 transition-colors duration-150 hover:bg-[var(--primary-pale)]/60 dark:hover:bg-[var(--accent)]/40",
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
                                  inactive={isInactive}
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
                                {(showStatusBadgeInRows || isInactive) && (
                                  <Badge
                                    variant={statusMeta.badgeVariant}
                                    dot
                                    className="h-6 px-2"
                                  >
                                    {statusMeta.label}
                                  </Badge>
                                )}
                                <span className="text-[13.5px] text-text-secondary">
                                  {groupLabel}
                                </span>
                                {residenceTags.length > 0 && (
                                  <span className="text-[12.5px] text-text-muted">
                                    · {residenceTags.join(" · ")}
                                  </span>
                                )}
                              </div>
                            </td>

                            <td className="pl-3 pr-5 text-right whitespace-nowrap">
                              <div className="inline-flex items-center justify-end gap-0.5">
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon-sm"
                                  onClick={() =>
                                    openStudentProfile(student.id)
                                  }
                                  aria-label={`View profile for ${student.name}`}
                                  title="Quick profile"
                                  className="size-8 text-text-secondary hover:text-foreground"
                                >
                                  <Eye className="size-4" strokeWidth={1.75} />
                                </Button>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon-sm"
                                  onClick={() => openEditDialog(student)}
                                  aria-label={`Edit ${student.name}`}
                                  title="Edit record"
                                  className="size-8 text-text-secondary hover:text-foreground"
                                >
                                  <Pencil className="size-3.5" strokeWidth={1.75} />
                                </Button>
                                <DropdownMenu>
                                  <DropdownMenuTrigger asChild>
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="icon-sm"
                                      aria-label={`More actions for ${student.name}`}
                                      title="More actions"
                                      className="size-8 text-text-secondary hover:text-foreground"
                                    >
                                      <MoreHorizontal className="size-4" strokeWidth={1.75} />
                                    </Button>
                                  </DropdownMenuTrigger>
                                  <DropdownMenuContent
                                    align="end"
                                    className="w-52"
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
                                    {status !== "active" ? (
                                      <DropdownMenuItem
                                        disabled={statusUpdating}
                                        onSelect={() =>
                                          handleRequestStatusChange(
                                            student,
                                            "active"
                                          )
                                        }
                                      >
                                        <UserCheck className="size-4" />
                                        <span>Reactivate student</span>
                                      </DropdownMenuItem>
                                    ) : (
                                      <DropdownMenuItem
                                        disabled={statusUpdating}
                                        onSelect={() =>
                                          handleRequestStatusChange(
                                            student,
                                            "inactive"
                                          )
                                        }
                                      >
                                        <UserMinus className="size-4" />
                                        <span>Mark inactive</span>
                                      </DropdownMenuItem>
                                    )}
                                    {status !== "transferred" && (
                                      <DropdownMenuItem
                                        disabled={statusUpdating}
                                        onSelect={() =>
                                          handleRequestStatusChange(
                                            student,
                                            "transferred"
                                          )
                                        }
                                      >
                                        <MoveRight className="size-4" />
                                        <span>Mark transferred (TC)</span>
                                      </DropdownMenuItem>
                                    )}
                                    {status !== "graduated" && (
                                      <DropdownMenuItem
                                        disabled={statusUpdating}
                                        onSelect={() =>
                                          handleRequestStatusChange(
                                            student,
                                            "graduated"
                                          )
                                        }
                                      >
                                        <GraduationCap className="size-4" />
                                        <span>Mark graduated</span>
                                      </DropdownMenuItem>
                                    )}
                                    <DropdownMenuSeparator />
                                    <DropdownMenuItem
                                      variant="destructive"
                                      onSelect={() => handleDelete(student)}
                                    >
                                      <Trash2 className="size-4" />
                                      <span>Delete permanently</span>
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

            {/* Integrated Quick-Add Footer (active/all roster views only) */}
            {effectiveQuickAddSectionId &&
              (statusFilter === "active" || statusFilter === "all") && (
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
                    placeholder={
                      getNextSuggestedRoll(effectiveQuickAddSectionId) || "Roll"
                    }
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

      {/* Add / Edit Student Dialog (lazy-mounted on first open, kept mounted for Radix close cleanup) */}
      {mountedModals.form && (
        <StudentFormDialog
          open={dialogOpen}
          onOpenChange={(open) => {
            if (!open && savePending) return;
            setDialogOpen(open);
            if (!open) {
              setEditingStudent(null);
              setStudentPhoto(null);
              setBirthCertFile(null);
              setOtherDocFile(null);
              setClientErrors({});
            }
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
      )}

      {/* Student Profile Drawer */}
      {mountedModals.profile && (
        <StudentProfileSheet
          open={profileDialogOpen}
          onOpenChange={setProfileDialogOpen}
          studentId={profileStudentId}
          refreshKey={profileRefreshKey}
          onStudentUpdated={() => router.refresh()}
          onRequestEdit={openEditDialog}
          onRequestTransfer={openTransferDialog}
          onRequestStatusChange={handleRequestStatusChange}
          onRequestDelete={handleDelete}
        />
      )}

      {/* Transfer Dialog */}
      {mountedModals.transfer && (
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
      )}

      {/* Import Dialog */}
      {mountedModals.import && (
        <ImportStudentsDialog
          open={importDialogOpen}
          onOpenChange={setImportDialogOpen}
          targetClassName={selectedClass?.name ?? ""}
          targetSectionId={effectiveImportSectionId}
          onTargetSectionChange={setImportTargetSectionId}
          sections={sections}
          onCsvImport={handleCSVImport}
          sheetsForm={sheetsForm}
          setSheetsForm={setSheetsForm}
          sheetsLoading={sheetsLoading}
          onGoogleSheetsFetch={() => void handleGoogleSheetsFetch()}
        />
      )}

      {/* Bulk Admit Card Dialog */}
      {mountedModals.admit && (
        <BulkAdmitCardDialog
          open={admitExamDialogOpen}
          onOpenChange={(open) => {
            setAdmitExamDialogOpen(open);
            if (!open) setAdmitTargetStudents(null);
          }}
          loading={admitExamsLoading}
          options={admitExamOptions}
          selectedExamId={selectedAdmitExamId}
          onSelectedExamChange={setSelectedAdmitExamId}
          studentCount={
            admitTargetStudents ? admitTargetStudents.length : sortedStudents.length
          }
          onConfirm={() => {
            const chosen = admitExamOptions.find(
              (e) => e.id === selectedAdmitExamId
            );
            const targets = admitTargetStudents;
            setAdmitExamDialogOpen(false);
            setAdmitTargetStudents(null);
            void handlePrintBulkAdmitCards(
              chosen ? { id: chosen.id, name: chosen.name } : undefined,
              targets
            );
          }}
        />
      )}

      <ConfirmDialog
        open={confirmState.open}
        onOpenChange={(open) => setConfirmState((prev) => ({ ...prev, open }))}
        title={confirmState.title}
        description={confirmState.description}
        confirmLabel={confirmState.confirmLabel}
        variant={confirmState.variant}
        onConfirm={confirmState.onConfirm}
      />

      {mountedModals.print && (
        <PrintPreviewModal
          open={printPreview.open}
          onOpenChange={(open) =>
            setPrintPreview((prev) => ({ ...prev, open }))
          }
          title={printPreview.title}
          html={printPreview.html}
          landscape={printPreview.landscape}
        />
      )}
    </>
  );
}
