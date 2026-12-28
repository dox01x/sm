"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  CheckCircle2,
  Clock,
  CreditCard,
  Lock,
  Printer,
  RotateCw,
  Search,
  Send,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import type { Class, Exam, SchoolInfo, Section } from "@/lib/database.types";
import {
  getCachedClasses,
  getCachedExams,
  getCachedSchoolInfo,
} from "@/lib/cache/master-data-cache";
import { useUserRole } from "@/lib/hooks/use-user-role";
import { formatDhakaDate } from "@/lib/date-utils";
import { formatTaka } from "@/lib/finance-utils";
import { cn, formatInstitutionName } from "@/lib/utils";
import { INSTITUTION_DEFAULTS, ROUTE_TERMINOLOGY } from "@/config/terminology";
import { PageHeader } from "@/components/layout/page-header";
import {
  SURFACE_MASTHEAD_ICON,
  SURFACE_MASTHEAD_PRIMARY,
  SURFACE_MASTHEAD_SELECT,
} from "@/components/ui/surface";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/empty-state";
import { VercelTabs, type Tab } from "@/components/ui/vercel-tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { PrintPreviewModal } from "@/components/print/print-preview-modal";
import type { AdmitCardEligibilityResult } from "@/lib/exams/admit-card-eligibility";

interface EligibleStudentRow {
  id: string;
  student_id: string | null;
  name: string;
  roll: string;
  class_id: string;
  class_name: string;
  section_id: string | null;
  section_name: string | null;
  father_name: string | null;
  mother_name: string | null;
  photo_url: string | null;
  schedule_count: number;
  eligibility: AdmitCardEligibilityResult | null;
}

interface EligibilitySummary {
  total: number;
  paid: number;
  override_approved: number;
  pending_override: number;
  blocked: number;
}

interface OverrideListItem {
  id: string;
  student_id: string;
  exam_id: string;
  academic_year: string;
  status: "pending" | "approved" | "rejected";
  reason: string;
  requested_by: string | null;
  requested_by_name: string | null;
  requested_at: string;
  reviewed_by: string | null;
  reviewed_by_name: string | null;
  reviewed_at: string | null;
  review_note: string | null;
  student_name: string;
  student_roll: string;
  student_code: string | null;
  class_name: string;
  section_name: string | null;
  exam_name: string;
}

type StatusFilter = "all" | "eligible" | "blocked" | "pending";
type OverrideFilter = "pending" | "approved" | "rejected" | "all";

export function AdmitCardsWorkspace() {
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const { role } = useUserRole();
  const supabase = useMemo(() => createClient(), []);

  const initialExamParam = searchParams.get("examId") || "";
  const initialViewParam = searchParams.get("view") === "overrides" ? "overrides" : "students";

  const [activeTab, setActiveTab] = useState<"students" | "overrides">(initialViewParam);
  const [exams, setExams] = useState<Exam[]>([]);
  const [classes, setClasses] = useState<Class[]>([]);
  const [sections, setSections] = useState<Section[]>([]);
  const [schoolInfo, setSchoolInfo] = useState<SchoolInfo | null>(null);

  const [selectedExamId, setSelectedExamId] = useState<string>(initialExamParam);
  const [selectedClassId, setSelectedClassId] = useState<string>("all");
  const [selectedSectionId, setSelectedSectionId] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");

  const [bootLoading, setBootLoading] = useState(true);
  const [listLoading, setListLoading] = useState(false);
  const [students, setStudents] = useState<EligibleStudentRow[]>([]);
  const [summary, setSummary] = useState<EligibilitySummary>({
    total: 0,
    paid: 0,
    override_approved: 0,
    pending_override: 0,
    blocked: 0,
  });
  const [selectedStudentIds, setSelectedStudentIds] = useState<Set<string>>(new Set());

  const [overrides, setOverrides] = useState<OverrideListItem[]>([]);
  const [overridesLoading, setOverridesLoading] = useState(false);
  const [overrideFilter, setOverrideFilter] = useState<OverrideFilter>("pending");
  const [overrideExamScope, setOverrideExamScope] = useState<"all" | "selected">("all");
  const [overrideTableMissing, setOverrideTableMissing] = useState(false);

  const [generatingId, setGeneratingId] = useState<string | null>(null);
  const [bulkGenerating, setBulkGenerating] = useState(false);

  // Cashier override request modal
  const [requestDialog, setRequestDialog] = useState<{
    open: boolean;
    student: EligibleStudentRow | null;
    reason: string;
    submitting: boolean;
  }>({ open: false, student: null, reason: "", submitting: false });

  // Super Admin review modal
  const [reviewDialog, setReviewDialog] = useState<{
    open: boolean;
    requestId: string;
    studentName: string;
    examName: string;
    reason: string;
    action: "approve" | "reject";
    reviewNote: string;
    submitting: boolean;
  }>({
    open: false,
    requestId: "",
    studentName: "",
    examName: "",
    reason: "",
    action: "approve",
    reviewNote: "",
    submitting: false,
  });

  const [printPreview, setPrintPreview] = useState<{
    open: boolean;
    title: string;
    html: string;
  }>({ open: false, title: "", html: "" });

  const isSuperAdmin = role === "super_admin";
  // Only non-super-admin staff (primarily Cashier/Accountant) request permission from Super Admin.
  // Super Admin directly approves/grants overrides instead of sending requests to themselves.
  const canRequestOverride =
    role === "accountant" ||
    role === "admin" ||
    role === "exam_controller";
  const canCollectFee =
    role === "accountant" || role === "admin" || role === "super_admin";
  const canViewOverridesTab =
    role === "super_admin" ||
    role === "admin" ||
    role === "accountant" ||
    role === "exam_controller";

  // Sync URL query params when navigating from header notification bell or deep links
  useEffect(() => {
    const viewParam = searchParams.get("view");
    if (viewParam === "overrides" && canViewOverridesTab) {
      setActiveTab("overrides");
    }
    const examParam = searchParams.get("examId");
    if (examParam && exams.some((ex) => ex.id === examParam)) {
      setSelectedExamId(examParam);
    }
  }, [searchParams, canViewOverridesTab, exams]);

  // Load master exams, classes, sections, school info
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const [examData, classData, school, secRes] = await Promise.all([
          getCachedExams(),
          getCachedClasses(),
          getCachedSchoolInfo(),
          supabase.from("sections").select("id, class_id, name, created_at").order("name"),
        ]);
        if (cancelled) return;
        setExams(examData);
        setClasses(classData);
        setSchoolInfo(school);
        setSections((secRes.data || []) as Section[]);
        if (examData.length > 0) {
          const validInitial = examData.some((ex) => ex.id === initialExamParam);
          setSelectedExamId(validInitial ? initialExamParam : examData[0].id);
        }
      } catch {
        if (!cancelled) toast.error("Failed to load examination metadata");
      } finally {
        if (!cancelled) setBootLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filteredSections = useMemo(() => {
    if (selectedClassId === "all") return [];
    return sections.filter((sec) => sec.class_id === selectedClassId);
  }, [sections, selectedClassId]);

  const loadEligibility = useCallback(async () => {
    if (!selectedExamId) {
      setStudents([]);
      return;
    }
    setListLoading(true);
    try {
      const params = new URLSearchParams({ exam_id: selectedExamId });
      if (selectedClassId !== "all") params.set("class_id", selectedClassId);
      if (selectedSectionId !== "all") params.set("section_id", selectedSectionId);
      const res = await fetch(`/api/exams/admit-cards/eligibility?${params.toString()}`);
      const json = (await res.json()) as {
        success?: boolean;
        error?: string;
        data?: {
          students: EligibleStudentRow[];
          summary: EligibilitySummary;
          override_table_missing?: boolean;
        };
      };
      if (!res.ok || !json.success || !json.data) {
        toast.error(json.error || "Could not load admit card clearance status");
        return;
      }
      setStudents(json.data.students);
      setSummary(json.data.summary);
      setOverrideTableMissing(Boolean(json.data.override_table_missing));
      setSelectedStudentIds(new Set());
    } catch {
      toast.error("Could not load admit card clearance status");
    } finally {
      setListLoading(false);
    }
  }, [selectedExamId, selectedClassId, selectedSectionId]);

  const loadOverrides = useCallback(async () => {
    if (!canViewOverridesTab) return;
    setOverridesLoading(true);
    try {
      const res = await fetch("/api/exams/admit-cards/overrides");
      const json = (await res.json()) as {
        success?: boolean;
        error?: string;
        data?: OverrideListItem[];
        override_table_missing?: boolean;
      };
      if (!res.ok || !json.success) {
        toast.error(json.error || "Could not load override requests");
        return;
      }
      setOverrides(json.data || []);
      if (json.override_table_missing) setOverrideTableMissing(true);
    } catch {
      toast.error("Could not load override requests");
    } finally {
      setOverridesLoading(false);
    }
  }, [canViewOverridesTab]);

  useEffect(() => {
    if (!bootLoading && selectedExamId) {
      void loadEligibility();
    }
  }, [bootLoading, selectedExamId, loadEligibility]);

  useEffect(() => {
    if (!bootLoading && canViewOverridesTab) {
      void loadOverrides();
    }
  }, [bootLoading, canViewOverridesTab, loadOverrides]);

  const handleRefresh = useCallback(async () => {
    await Promise.all([loadEligibility(), loadOverrides()]);
  }, [loadEligibility, loadOverrides]);

  const visibleStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return students.filter((s) => {
      const eligible = Boolean(s.eligibility?.eligible);
      const pending = s.eligibility?.overrideStatus === "pending";
      if (statusFilter === "eligible" && !eligible) return false;
      if (statusFilter === "blocked" && eligible) return false;
      if (statusFilter === "pending" && !pending) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        String(s.roll || "").toLowerCase().includes(q) ||
        String(s.student_id || "").toLowerCase().includes(q) ||
        s.class_name.toLowerCase().includes(q)
      );
    });
  }, [students, statusFilter, searchQuery]);

  const eligibleVisibleStudents = useMemo(
    () => visibleStudents.filter((s) => Boolean(s.eligibility?.eligible)),
    [visibleStudents]
  );

  const pendingOverrideCount = useMemo(
    () => overrides.filter((o) => o.status === "pending").length,
    [overrides]
  );

  const visibleOverrides = useMemo(() => {
    return overrides.filter((o) => {
      if (overrideFilter !== "all" && o.status !== overrideFilter) return false;
      if (overrideExamScope === "selected" && selectedExamId && o.exam_id !== selectedExamId) {
        return false;
      }
      return true;
    });
  }, [overrides, overrideFilter, overrideExamScope, selectedExamId]);

  const activeExam = useMemo(
    () => exams.find((e) => e.id === selectedExamId) || null,
    [exams, selectedExamId]
  );

  const toggleSelectAllEligible = (checked: boolean) => {
    if (checked) {
      setSelectedStudentIds(new Set(eligibleVisibleStudents.map((s) => s.id)));
    } else {
      setSelectedStudentIds(new Set());
    }
  };

  const toggleStudentSelection = (id: string, checked: boolean) => {
    setSelectedStudentIds((prev) => {
      const next = new Set(prev);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  };

  const handleGenerateAdmitCards = async (
    studentIds: string[],
    layout: "single" | "bulk",
    titleLabel: string,
    examIdOverride?: string
  ) => {
    const targetExamId = examIdOverride || selectedExamId;
    if (!targetExamId || studentIds.length === 0) return;

    if (studentIds.length > 250) {
      toast.error(
        `You selected ${studentIds.length} students. Please filter by class or select up to 250 students per print batch.`
      );
      return;
    }

    if (layout === "single" && studentIds.length === 1) {
      setGeneratingId(studentIds[0]);
    } else {
      setBulkGenerating(true);
    }

    try {
      const res = await fetch("/api/exams/admit-cards/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          exam_id: targetExamId,
          student_ids: studentIds,
          layout,
        }),
      });
      const json = (await res.json()) as {
        success?: boolean;
        error?: string;
        code?: string;
        data?: { html: string; cards_count: number; exam_name: string };
      };
      if (!res.ok || !json.success || !json.data?.html) {
        toast.error(json.error || "Unable to generate admit card");
        return;
      }
      setPrintPreview({
        open: true,
        title: titleLabel,
        html: json.data.html,
      });
    } catch {
      toast.error("Network error while generating admit card");
    } finally {
      setGeneratingId(null);
      setBulkGenerating(false);
    }
  };

  const handleSubmitOverrideRequest = async () => {
    if (!requestDialog.student || !selectedExamId) return;
    const trimmed = requestDialog.reason.trim();
    if (trimmed.length < 3) {
      toast.error(
        isSuperAdmin
          ? "Please enter a short approval note (at least 3 characters)."
          : "Please enter a short reason for Super Admin review."
      );
      return;
    }

    setRequestDialog((prev) => ({ ...prev, submitting: true }));
    try {
      const res = await fetch("/api/exams/admit-cards/overrides", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          student_id: requestDialog.student.id,
          exam_id: selectedExamId,
          reason: trimmed,
          ...(isSuperAdmin ? { direct_approve: true } : {}),
        }),
      });
      const json = (await res.json()) as { success?: boolean; error?: string; message?: string };
      if (!res.ok || !json.success) {
        toast.error(
          json.error ||
            (isSuperAdmin
              ? "Failed to approve override"
              : "Failed to send override request")
        );
        setRequestDialog((prev) => ({ ...prev, submitting: false }));
        return;
      }
      toast.success(
        json.message ||
          (isSuperAdmin
            ? "Override approved and admit card unlocked"
            : "Permission request sent to Super Admin")
      );
      setRequestDialog({ open: false, student: null, reason: "", submitting: false });
      void queryClient.invalidateQueries({ queryKey: ["header", "notification-alerts"] });
      await handleRefresh();
    } catch {
      toast.error(
        isSuperAdmin
          ? "Failed to approve override"
          : "Failed to send override request"
      );
      setRequestDialog((prev) => ({ ...prev, submitting: false }));
    }
  };

  const handleSubmitReview = async () => {
    if (!reviewDialog.requestId) return;
    setReviewDialog((prev) => ({ ...prev, submitting: true }));
    try {
      const res = await fetch(
        `/api/exams/admit-cards/overrides/${encodeURIComponent(reviewDialog.requestId)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: reviewDialog.action,
            review_note: reviewDialog.reviewNote.trim() || null,
          }),
        }
      );
      const json = (await res.json()) as { success?: boolean; error?: string; message?: string };
      if (!res.ok || !json.success) {
        toast.error(json.error || "Failed to update override request");
        setReviewDialog((prev) => ({ ...prev, submitting: false }));
        return;
      }
      toast.success(
        json.message ||
          (reviewDialog.action === "approve"
            ? "Override approved"
            : "Override rejected")
      );
      setReviewDialog((prev) => ({ ...prev, open: false, submitting: false }));
      void queryClient.invalidateQueries({ queryKey: ["header", "notification-alerts"] });
      await handleRefresh();
    } catch {
      toast.error("Failed to submit decision");
      setReviewDialog((prev) => ({ ...prev, submitting: false }));
    }
  };

  const tabs: Tab[] = useMemo(() => {
    const base: Tab[] = [
      {
        id: "students",
        label: "Students & clearance",
        badge: summary.total > 0 ? summary.total : undefined,
        icon: <CreditCard className="size-4" strokeWidth={1.75} />,
      },
    ];
    if (canViewOverridesTab) {
      base.push({
        id: "overrides",
        label: isSuperAdmin ? "Override approvals" : "Override requests",
        badge: pendingOverrideCount > 0 ? pendingOverrideCount : undefined,
        icon: <ShieldCheck className="size-4" strokeWidth={1.75} />,
      });
    }
    return base;
  }, [summary.total, canViewOverridesTab, isSuperAdmin, pendingOverrideCount]);

  const bulkTargetIds =
    selectedStudentIds.size > 0
      ? Array.from(selectedStudentIds)
      : eligibleVisibleStudents.map((s) => s.id);

  const displaySchoolName = formatInstitutionName(
    schoolInfo?.name,
    INSTITUTION_DEFAULTS.name
  );
  const sessionYear =
    schoolInfo?.current_academic_year?.trim() || String(new Date().getFullYear());

  const renderEligibilityBadge = (row: EligibleStudentRow) => {
    const elig = row.eligibility;
    if (!elig) {
      return <Badge variant="neutral">Unchecked</Badge>;
    }
    if (elig.isFeePaid) {
      return (
        <div className="flex flex-col gap-0.5">
          <Badge variant="success" className="w-fit gap-1">
            <CheckCircle2 className="size-3.5" aria-hidden="true" />
            <span>Fee paid</span>
          </Badge>
          <span className="text-xs text-text-muted tabular-nums">
            {formatTaka(elig.paidAmount)}
            {elig.receiptNumber ? ` · ${elig.receiptNumber}` : ""}
          </span>
        </div>
      );
    }
    if (elig.overrideStatus === "approved") {
      return (
        <div className="flex flex-col gap-0.5">
          <Badge variant="warning" className="w-fit gap-1">
            <ShieldCheck className="size-3.5" aria-hidden="true" />
            <span>Override approved</span>
          </Badge>
          <span className="text-xs text-text-muted">
            By {elig.overrideRequest?.reviewed_by_name || "Super Admin"}
          </span>
        </div>
      );
    }
    if (elig.overrideStatus === "pending") {
      return (
        <div className="flex flex-col gap-0.5">
          <Badge variant="warning" className="w-fit gap-1">
            <Clock className="size-3.5" aria-hidden="true" />
            <span>Pending approval</span>
          </Badge>
          <span className="text-xs text-text-muted line-clamp-1">
            Requested by {elig.overrideRequest?.requested_by_name || "Cashier"}
          </span>
        </div>
      );
    }
    if (elig.overrideStatus === "rejected") {
      return (
        <div className="flex flex-col gap-0.5">
          <Badge variant="destructive" className="w-fit gap-1">
            <XCircle className="size-3.5" aria-hidden="true" />
            <span>Override rejected</span>
          </Badge>
          <span className="text-xs text-text-muted line-clamp-1">
            {elig.overrideRequest?.review_note || "Exam fee required"}
          </span>
        </div>
      );
    }
    return (
      <div className="flex flex-col gap-0.5">
        <Badge variant="destructive" className="w-fit gap-1">
          <Lock className="size-3.5" aria-hidden="true" />
          <span>Fee unpaid</span>
        </Badge>
        <span className="text-xs text-text-muted tabular-nums">
          {elig.requiredAmount > 0
            ? `Due: ${formatTaka(elig.remainingAmount)}`
            : "No payment recorded"}
        </span>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <PageHeader
        className="mb-0"
        title={ROUTE_TERMINOLOGY["/admit-cards"].title}
        meta={
          <>
            <span>
              {displaySchoolName} · Session {sessionYear}
            </span>
            {activeExam && (
              <Badge variant="neutral">{activeExam.name}</Badge>
            )}
          </>
        }
        actionsClassName="grid grid-cols-2 gap-2.5 sm:flex sm:flex-wrap sm:items-center shrink-0"
        actions={
          <>
            <div className="col-span-2 flex items-center gap-2 sm:contents">
              <Select
                value={selectedExamId}
                onValueChange={(val) => setSelectedExamId(val)}
                disabled={exams.length === 0}
              >
                <SelectTrigger
                  aria-label="Select examination"
                  className={cn(
                    SURFACE_MASTHEAD_SELECT,
                    "flex-1 min-w-0 sm:flex-initial sm:w-[230px]"
                  )}
                >
                  <SelectValue
                    placeholder={
                      exams.length === 0 ? "No examinations found" : "Select examination"
                    }
                  />
                </SelectTrigger>
                <SelectContent>
                  {exams.map((ex) => (
                    <SelectItem key={ex.id} value={ex.id}>
                      {ex.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Button
                type="button"
                variant="outline"
                size="icon-sm"
                onClick={() => void handleRefresh()}
                disabled={listLoading || overridesLoading}
                aria-label="Refresh admit card clearance"
                title="Refresh admit card clearance"
                className={SURFACE_MASTHEAD_ICON}
              >
                <RotateCw
                  className={cn(
                    "size-4",
                    listLoading || overridesLoading
                      ? "animate-spin text-primary"
                      : "text-text-secondary"
                  )}
                  strokeWidth={1.75}
                />
              </Button>
            </div>

            <Button
              type="button"
              disabled={bulkGenerating || bulkTargetIds.length === 0}
              onClick={() =>
                void handleGenerateAdmitCards(
                  bulkTargetIds,
                  bulkTargetIds.length === 1 ? "single" : "bulk",
                  `Admit Cards (${bulkTargetIds.length}) — ${activeExam?.name || "Examination"}`
                )
              }
              className={cn(SURFACE_MASTHEAD_PRIMARY, "col-span-2 sm:col-span-1 gap-1.5")}
            >
              <Printer className="size-4" strokeWidth={1.75} />
              <span>
                {bulkGenerating
                  ? "Generating..."
                  : selectedStudentIds.size > 0
                    ? `Print selected (${selectedStudentIds.size})`
                    : `Print cleared (${eligibleVisibleStudents.length})`}
              </span>
            </Button>
          </>
        }
      />

      {overrideTableMissing && (
        <div
          role="alert"
          className="rounded-2xl border border-[var(--warning-border)] bg-[var(--warning-bg)] px-4 py-3 text-[13.5px] text-[var(--warning-text)]"
        >
          Database migration{" "}
          <code className="font-mono text-[12.5px]">
            20261227000004_admit_card_fee_gating_and_overrides.sql
          </code>{" "}
          must be applied before Super Admin override requests can be saved. Exam fee gating remains active.
        </div>
      )}

      {/* Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl border border-border bg-card px-4 py-3.5 shadow-[var(--shadow-card)]">
          <div className="text-[13px] text-text-muted">Exam fee paid</div>
          <div className="kpi-value mt-1 text-2xl font-semibold text-[var(--success-text)] tabular-nums">
            {summary.paid}
          </div>
          <div className="text-[12.5px] text-text-secondary mt-0.5">
            Cleared automatically
          </div>
        </div>
        <div className="rounded-2xl border border-border bg-card px-4 py-3.5 shadow-[var(--shadow-card)]">
          <div className="text-[13px] text-text-muted">Super Admin overrides</div>
          <div className="kpi-value mt-1 text-2xl font-semibold text-primary tabular-nums">
            {summary.override_approved}
          </div>
          <div className="text-[12.5px] text-text-secondary mt-0.5">
            Unlocked for this exam
          </div>
        </div>
        <div className="rounded-2xl border border-border bg-card px-4 py-3.5 shadow-[var(--shadow-card)]">
          <div className="text-[13px] text-text-muted">Blocked (unpaid)</div>
          <div className="kpi-value mt-1 text-2xl font-semibold text-[var(--danger-text)] tabular-nums">
            {summary.blocked}
          </div>
          <div className="text-[12.5px] text-text-secondary mt-0.5">
            Requires payment or override
          </div>
        </div>
        <div className="rounded-2xl border border-border bg-card px-4 py-3.5 shadow-[var(--shadow-card)]">
          <div className="text-[13px] text-text-muted">Pending requests</div>
          <div className="kpi-value mt-1 text-2xl font-semibold text-[var(--warning-text)] tabular-nums">
            {pendingOverrideCount}
          </div>
          <div className="text-[12.5px] text-text-secondary mt-0.5">
            Awaiting Super Admin review
          </div>
        </div>
      </div>

      <VercelTabs
        tabs={tabs}
        activeTab={activeTab}
        onTabChange={(id) => setActiveTab(id as "students" | "overrides")}
        panelIdPrefix="admit-cards-panel"
      />

      {activeTab === "students" ? (
        <section className="rounded-2xl border border-border bg-card overflow-hidden">
          {/* Filter Bar */}
          <div className="p-4 border-b border-border flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 flex-1">
              <div className="relative">
                <Search
                  className="size-4 text-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <Input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search name, roll, or ID..."
                  className="pl-9 h-10"
                />
              </div>

              <Select
                value={selectedClassId}
                onValueChange={(val) => {
                  setSelectedClassId(val);
                  setSelectedSectionId("all");
                }}
              >
                <SelectTrigger aria-label="Filter by class" className="h-10">
                  <SelectValue placeholder="All classes" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All classes</SelectItem>
                  {classes.map((cls) => (
                    <SelectItem key={cls.id} value={cls.id}>
                      {cls.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <div className="flex gap-2">
                {selectedClassId !== "all" && filteredSections.length > 0 && (
                  <Select
                    value={selectedSectionId}
                    onValueChange={setSelectedSectionId}
                  >
                    <SelectTrigger aria-label="Filter by section" className="h-10 flex-1">
                      <SelectValue placeholder="All sections" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All sections</SelectItem>
                      {filteredSections.map((sec) => (
                        <SelectItem key={sec.id} value={sec.id}>
                          {sec.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}

                <Select
                  value={statusFilter}
                  onValueChange={(val) => setStatusFilter(val as StatusFilter)}
                >
                  <SelectTrigger aria-label="Filter by clearance status" className="h-10 flex-1">
                    <SelectValue placeholder="All statuses" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All statuses</SelectItem>
                    <SelectItem value="eligible">Cleared only</SelectItem>
                    <SelectItem value="blocked">Blocked (unpaid)</SelectItem>
                    <SelectItem value="pending">Pending approval</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>

          {bootLoading || listLoading ? (
            <div className="p-6 space-y-3">
              <Skeleton className="h-12 w-full rounded-lg" />
              <Skeleton className="h-12 w-full rounded-lg" />
              <Skeleton className="h-12 w-full rounded-lg" />
            </div>
          ) : !selectedExamId ? (
            <div className="p-8">
              <EmptyState
                compact
                icons={[CreditCard]}
                title="No examination selected"
                description="Create or select an examination term to manage admit cards and fee clearance."
              />
            </div>
          ) : visibleStudents.length === 0 ? (
            <div className="p-8">
              <EmptyState
                compact
                icons={[CreditCard]}
                title="No matching students"
                description="Try clearing your search or status filter."
              />
            </div>
          ) : (
            <>
              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left text-[13.5px]">
                  <thead className="bg-surface-sunken/70 border-b border-border text-[12.5px] font-medium text-text-muted">
                    <tr>
                      <th className="w-10 px-4 py-3">
                        <Checkbox
                          aria-label="Select all cleared students"
                          checked={
                            eligibleVisibleStudents.length > 0 &&
                            eligibleVisibleStudents.every((s) =>
                              selectedStudentIds.has(s.id)
                            )
                          }
                          disabled={eligibleVisibleStudents.length === 0}
                          onCheckedChange={(checked) =>
                            toggleSelectAllEligible(Boolean(checked))
                          }
                        />
                      </th>
                      <th className="px-4 py-3">Student</th>
                      <th className="px-4 py-3">Class &amp; Section</th>
                      <th className="px-4 py-3">Exam Fee Status</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {visibleStudents.map((row) => {
                      const elig = row.eligibility;
                      const isEligible = Boolean(elig?.eligible);
                      const isPending = elig?.overrideStatus === "pending";
                      const isRejected = elig?.overrideStatus === "rejected";
                      const isBusy = generatingId === row.id;

                      return (
                        <tr key={row.id} className="hover:bg-surface-hover/50">
                          <td className="px-4 py-3">
                            <Checkbox
                              aria-label={`Select ${row.name}`}
                              checked={selectedStudentIds.has(row.id)}
                              disabled={!isEligible}
                              onCheckedChange={(checked) =>
                                toggleStudentSelection(row.id, Boolean(checked))
                              }
                            />
                          </td>
                          <td className="px-4 py-3">
                            <div className="font-semibold text-foreground">
                              {row.name}
                            </div>
                            <div className="text-xs text-text-muted tabular-nums">
                              Roll {row.roll}
                              {row.student_id ? ` · ID ${row.student_id}` : ""}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-text-secondary">
                            <span>{row.class_name}</span>
                            {row.section_name ? ` (${row.section_name})` : ""}
                            <div className="text-xs text-text-muted tabular-nums">
                              {row.schedule_count > 0
                                ? `${row.schedule_count} exam slot${row.schedule_count === 1 ? "" : "s"}`
                                : "No routine slots yet"}
                            </div>
                          </td>
                          <td className="px-4 py-3">{renderEligibilityBadge(row)}</td>
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex items-center justify-end gap-2">
                              {isEligible ? (
                                <Button
                                  type="button"
                                  size="sm"
                                  disabled={isBusy}
                                  onClick={() =>
                                    void handleGenerateAdmitCards(
                                      [row.id],
                                      "single",
                                      `Admit Card — ${row.name}`
                                    )
                                  }
                                  className="h-9 gap-1.5"
                                >
                                  <Printer className="size-3.5" strokeWidth={1.75} />
                                  <span>{isBusy ? "Loading..." : "Preview & print"}</span>
                                </Button>
                              ) : (
                                <>
                                  {isPending && isSuperAdmin && elig?.overrideRequest && (
                                    <>
                                      <Button
                                        type="button"
                                        size="sm"
                                        onClick={() =>
                                          setReviewDialog({
                                            open: true,
                                            requestId: elig.overrideRequest!.id,
                                            studentName: row.name,
                                            examName: activeExam?.name || "Examination",
                                            reason: elig.overrideRequest!.reason,
                                            action: "approve",
                                            reviewNote: "",
                                            submitting: false,
                                          })
                                        }
                                        className="h-9 gap-1"
                                      >
                                        <CheckCircle2 className="size-3.5" />
                                        <span>Approve</span>
                                      </Button>
                                      <Button
                                        type="button"
                                        size="sm"
                                        variant="outline"
                                        onClick={() =>
                                          setReviewDialog({
                                            open: true,
                                            requestId: elig.overrideRequest!.id,
                                            studentName: row.name,
                                            examName: activeExam?.name || "Examination",
                                            reason: elig.overrideRequest!.reason,
                                            action: "reject",
                                            reviewNote: "",
                                            submitting: false,
                                          })
                                        }
                                        className="h-9 gap-1 text-[var(--danger-text)] border-[var(--danger-border)] hover:bg-[var(--danger-bg)]"
                                      >
                                        <XCircle className="size-3.5" />
                                        <span>Reject</span>
                                      </Button>
                                    </>
                                  )}

                                  {!isPending && isSuperAdmin && (
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="outline"
                                      onClick={() =>
                                        setRequestDialog({
                                          open: true,
                                          student: row,
                                          reason: "",
                                          submitting: false,
                                        })
                                      }
                                      className="h-9 gap-1.5"
                                    >
                                      <ShieldCheck className="size-3.5" strokeWidth={1.75} />
                                      <span>Approve override</span>
                                    </Button>
                                  )}

                                  {!isPending && canRequestOverride && (
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="outline"
                                      onClick={() =>
                                        setRequestDialog({
                                          open: true,
                                          student: row,
                                          reason: "",
                                          submitting: false,
                                        })
                                      }
                                      className="h-9 gap-1.5"
                                    >
                                      <Send className="size-3.5" strokeWidth={1.75} />
                                      <span>
                                        {isRejected
                                          ? "Re-request override"
                                          : "Request override"}
                                      </span>
                                    </Button>
                                  )}

                                  {canCollectFee && (
                                    <Button
                                      asChild
                                      size="sm"
                                      variant="ghost"
                                      className="h-9 text-text-secondary hover:text-foreground"
                                    >
                                      <Link
                                        href={`/finance/tuition/collect?studentId=${encodeURIComponent(row.id)}`}
                                      >
                                        Collect fee
                                      </Link>
                                    </Button>
                                  )}
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile Card List */}
              <div className="md:hidden divide-y divide-border">
                {visibleStudents.map((row) => {
                  const elig = row.eligibility;
                  const isEligible = Boolean(elig?.eligible);
                  const isPending = elig?.overrideStatus === "pending";
                  const isRejected = elig?.overrideStatus === "rejected";
                  const isBusy = generatingId === row.id;

                  return (
                    <div key={row.id} className="p-4 space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="font-semibold text-[15px] text-foreground truncate">
                            {row.name}
                          </div>
                          <div className="text-[13px] text-text-muted tabular-nums">
                            {row.class_name}
                            {row.section_name ? ` (${row.section_name})` : ""} · Roll{" "}
                            {row.roll}
                          </div>
                        </div>
                        {renderEligibilityBadge(row)}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {isEligible ? (
                          <Button
                            type="button"
                            size="sm"
                            disabled={isBusy}
                            onClick={() =>
                              void handleGenerateAdmitCards(
                                [row.id],
                                "single",
                                `Admit Card — ${row.name}`
                              )
                            }
                            className="h-10 flex-1 gap-1.5"
                          >
                            <Printer className="size-4" />
                            <span>{isBusy ? "Loading..." : "Preview & print"}</span>
                          </Button>
                        ) : (
                          <>
                            {isPending && isSuperAdmin && elig?.overrideRequest && (
                              <>
                                <Button
                                  type="button"
                                  size="sm"
                                  onClick={() =>
                                    setReviewDialog({
                                      open: true,
                                      requestId: elig.overrideRequest!.id,
                                      studentName: row.name,
                                      examName: activeExam?.name || "Examination",
                                      reason: elig.overrideRequest!.reason,
                                      action: "approve",
                                      reviewNote: "",
                                      submitting: false,
                                    })
                                  }
                                  className="h-10 flex-1 gap-1.5"
                                >
                                  <CheckCircle2 className="size-4" />
                                  <span>Approve</span>
                                </Button>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  onClick={() =>
                                    setReviewDialog({
                                      open: true,
                                      requestId: elig.overrideRequest!.id,
                                      studentName: row.name,
                                      examName: activeExam?.name || "Examination",
                                      reason: elig.overrideRequest!.reason,
                                      action: "reject",
                                      reviewNote: "",
                                      submitting: false,
                                    })
                                  }
                                  className="h-10 flex-1 gap-1.5 text-[var(--danger-text)] border-[var(--danger-border)]"
                                >
                                  <XCircle className="size-4" />
                                  <span>Reject</span>
                                </Button>
                              </>
                            )}
                            {!isPending && isSuperAdmin && (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() =>
                                  setRequestDialog({
                                    open: true,
                                    student: row,
                                    reason: "",
                                    submitting: false,
                                  })
                                }
                                className="h-10 flex-1 gap-1.5"
                              >
                                <ShieldCheck className="size-4" />
                                <span>Approve override</span>
                              </Button>
                            )}
                            {!isPending && canRequestOverride && (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() =>
                                  setRequestDialog({
                                    open: true,
                                    student: row,
                                    reason: "",
                                    submitting: false,
                                  })
                                }
                                className="h-10 flex-1 gap-1.5"
                              >
                                <Send className="size-4" />
                                <span>
                                  {isRejected ? "Re-request override" : "Request override"}
                                </span>
                              </Button>
                            )}
                            {canCollectFee && (
                              <Button
                                asChild
                                size="sm"
                                variant="ghost"
                                className="h-10"
                              >
                                <Link
                                  href={`/finance/tuition/collect?studentId=${encodeURIComponent(row.id)}`}
                                >
                                  Collect fee
                                </Link>
                              </Button>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </section>
      ) : (
        <section className="rounded-2xl border border-border bg-card overflow-hidden">
          <div className="p-4 border-b border-border flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-[16px] font-semibold text-foreground">
                {isSuperAdmin
                  ? "Super Admin override queue"
                  : "Submitted fee override requests"}
              </h2>
              <p className="text-[13px] text-text-muted mt-0.5">
                Approvals unlock admit card generation strictly for the approved student and examination.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Select
                value={overrideExamScope}
                onValueChange={(v) => setOverrideExamScope(v as "all" | "selected")}
              >
                <SelectTrigger aria-label="Filter overrides by exam" className="w-[175px] h-10">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All examinations</SelectItem>
                  <SelectItem value="selected">Selected exam only</SelectItem>
                </SelectContent>
              </Select>
              <Select
                value={overrideFilter}
                onValueChange={(v) => setOverrideFilter(v as OverrideFilter)}
              >
                <SelectTrigger aria-label="Filter override requests" className="w-[170px] h-10">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="pending">Pending ({pendingOverrideCount})</SelectItem>
                  <SelectItem value="approved">Approved</SelectItem>
                  <SelectItem value="rejected">Rejected</SelectItem>
                  <SelectItem value="all">All requests</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          {overridesLoading ? (
            <div className="p-6 space-y-3">
              <Skeleton className="h-16 w-full rounded-lg" />
              <Skeleton className="h-16 w-full rounded-lg" />
            </div>
          ) : visibleOverrides.length === 0 ? (
            <div className="p-8">
              <EmptyState
                compact
                icons={[ShieldCheck]}
                title={
                  overrideFilter === "pending"
                    ? "No pending override requests"
                    : "No override requests found"
                }
                description="Cashier requests for unpaid exam fees appear here for Super Admin decision."
              />
            </div>
          ) : (
            <div className="divide-y divide-border">
              {visibleOverrides.map((req) => (
                <div
                  key={req.id}
                  className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-[15px] text-foreground">
                        {req.student_name}
                      </span>
                      <span className="text-[13px] text-text-muted tabular-nums">
                        Roll {req.student_roll} · {req.class_name}
                        {req.section_name ? ` (${req.section_name})` : ""}
                      </span>
                      <Badge
                        variant={
                          req.status === "approved"
                            ? "success"
                            : req.status === "rejected"
                              ? "destructive"
                              : "warning"
                        }
                      >
                        {req.status === "approved"
                          ? "Approved"
                          : req.status === "rejected"
                            ? "Rejected"
                            : "Pending"}
                      </Badge>
                    </div>
                    <div className="text-[13.5px] text-foreground">
                      <span className="text-text-muted">Exam:</span>{" "}
                      <strong className="font-medium">{req.exam_name}</strong>
                    </div>
                    <p className="text-[13.5px] text-text-secondary">
                      <span className="text-text-muted">Reason:</span> {req.reason}
                    </p>
                    <div className="text-[12.5px] text-text-muted">
                      Requested by{" "}
                      <strong className="font-medium text-text-secondary">
                        {req.requested_by_name || "Cashier"}
                      </strong>{" "}
                      on{" "}
                      {formatDhakaDate(req.requested_at, {
                        day: "2-digit",
                        month: "short",
                        year: "numeric",
                      })}
                      {req.reviewed_at && (
                        <>
                          {" · "}
                          {req.status === "approved" ? "Approved" : "Rejected"} by{" "}
                          <strong className="font-medium text-text-secondary">
                            {req.reviewed_by_name || "Super Admin"}
                          </strong>
                          {req.review_note ? ` — "${req.review_note}"` : ""}
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {req.status === "pending" && isSuperAdmin && (
                      <>
                        <Button
                          type="button"
                          size="sm"
                          onClick={() =>
                            setReviewDialog({
                              open: true,
                              requestId: req.id,
                              studentName: req.student_name,
                              examName: req.exam_name,
                              reason: req.reason,
                              action: "approve",
                              reviewNote: "",
                              submitting: false,
                            })
                          }
                          className="h-9 gap-1.5"
                        >
                          <CheckCircle2 className="size-3.5" />
                          <span>Approve</span>
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            setReviewDialog({
                              open: true,
                              requestId: req.id,
                              studentName: req.student_name,
                              examName: req.exam_name,
                              reason: req.reason,
                              action: "reject",
                              reviewNote: "",
                              submitting: false,
                            })
                          }
                          className="h-9 gap-1.5 text-[var(--danger-text)] border-[var(--danger-border)] hover:bg-[var(--danger-bg)]"
                        >
                          <XCircle className="size-3.5" />
                          <span>Reject</span>
                        </Button>
                      </>
                    )}
                    {req.status === "approved" && (
                      <Button
                        type="button"
                        size="sm"
                        disabled={generatingId === req.student_id}
                        onClick={() =>
                          void handleGenerateAdmitCards(
                            [req.student_id],
                            "single",
                            `Admit Card — ${req.student_name}`,
                            req.exam_id
                          )
                        }
                        className="h-9 gap-1.5"
                      >
                        <Printer className="size-3.5" />
                        <span>
                          {generatingId === req.student_id
                            ? "Loading..."
                            : "Preview & print"}
                        </span>
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Request / Direct Super Admin Override Dialog */}
      <Dialog
        open={requestDialog.open}
        onOpenChange={(open) =>
          !requestDialog.submitting &&
          setRequestDialog((prev) => ({ ...prev, open }))
        }
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {isSuperAdmin
                ? "Approve admit card override"
                : "Request Super Admin override"}
            </DialogTitle>
            <DialogDescription>
              {isSuperAdmin ? (
                <>
                  Directly unlock the admit card for{" "}
                  <strong className="text-foreground">
                    {requestDialog.student?.name}
                  </strong>{" "}
                  (Roll {requestDialog.student?.roll}) strictly for{" "}
                  <strong className="text-foreground">
                    {activeExam?.name || "this examination"}
                  </strong>
                  .
                </>
              ) : (
                <>
                  Send a permission request to Super Admin to unlock the admit card for{" "}
                  <strong className="text-foreground">
                    {requestDialog.student?.name}
                  </strong>{" "}
                  (Roll {requestDialog.student?.roll}) for{" "}
                  <strong className="text-foreground">
                    {activeExam?.name || "this examination"}
                  </strong>
                  .
                </>
              )}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-2 py-1">
            <Label htmlFor="override-request-reason">
              {isSuperAdmin
                ? "Approval reason (logged for audit)"
                : "Reason for permission request"}
            </Label>
            <Textarea
              id="override-request-reason"
              rows={3}
              value={requestDialog.reason}
              onChange={(e) =>
                setRequestDialog((prev) => ({ ...prev, reason: e.target.value }))
              }
              placeholder={
                isSuperAdmin
                  ? "e.g., Guardian granted payment extension until Thursday."
                  : "e.g., Guardian requested 3 days extension and committed to pay before the second paper."
              }
            />
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={requestDialog.submitting}
              onClick={() =>
                setRequestDialog((prev) => ({ ...prev, open: false }))
              }
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={requestDialog.submitting || requestDialog.reason.trim().length < 3}
              onClick={() => void handleSubmitOverrideRequest()}
              className="gap-1.5"
            >
              {isSuperAdmin ? (
                <ShieldCheck className="size-4" />
              ) : (
                <Send className="size-4" />
              )}
              <span>
                {requestDialog.submitting
                  ? isSuperAdmin
                    ? "Approving..."
                    : "Sending..."
                  : isSuperAdmin
                    ? "Approve & unlock"
                    : "Send to Super Admin"}
              </span>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Super Admin Approve / Reject Dialog */}
      <Dialog
        open={reviewDialog.open}
        onOpenChange={(open) =>
          !reviewDialog.submitting &&
          setReviewDialog((prev) => ({ ...prev, open }))
        }
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {reviewDialog.action === "approve"
                ? "Approve admit card override"
                : "Reject override request"}
            </DialogTitle>
            <DialogDescription>
              {reviewDialog.action === "approve"
                ? `Unlock admit card generation for ${reviewDialog.studentName} strictly for ${reviewDialog.examName}.`
                : `Keep admit card blocked for ${reviewDialog.studentName} until the ${reviewDialog.examName} fee is paid.`}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-1">
            <div className="rounded-lg border border-border bg-surface-sunken/60 p-3 text-[13px]">
              <div className="font-medium text-text-muted mb-1">Cashier note</div>
              <p className="text-foreground">{reviewDialog.reason}</p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="override-review-note">
                Review note (optional)
              </Label>
              <Textarea
                id="override-review-note"
                rows={2}
                value={reviewDialog.reviewNote}
                onChange={(e) =>
                  setReviewDialog((prev) => ({
                    ...prev,
                    reviewNote: e.target.value,
                  }))
                }
                placeholder={
                  reviewDialog.action === "approve"
                    ? "e.g., Approved; collect fee by Thursday."
                    : "e.g., Please collect at least the exam fee first."
                }
              />
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={reviewDialog.submitting}
              onClick={() =>
                setReviewDialog((prev) => ({ ...prev, open: false }))
              }
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant={reviewDialog.action === "reject" ? "destructive" : "default"}
              disabled={reviewDialog.submitting}
              onClick={() => void handleSubmitReview()}
            >
              {reviewDialog.submitting
                ? "Saving..."
                : reviewDialog.action === "approve"
                  ? "Confirm approval"
                  : "Confirm rejection"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Responsive Print Preview Modal */}
      <PrintPreviewModal
        open={printPreview.open}
        onOpenChange={(open) => setPrintPreview((prev) => ({ ...prev, open }))}
        title={printPreview.title}
        html={printPreview.html}
        landscape={false}
      />
    </div>
  );
}
