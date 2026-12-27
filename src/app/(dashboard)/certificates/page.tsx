"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  Award,
  Ban,
  Copy,
  ExternalLink,
  Plus,
  Printer,
  RefreshCw,
  Search,
  ShieldCheck,
  Trophy,
  X,
} from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { KpiStrip, type KpiStripItem } from "@/components/ui/kpi-strip";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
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
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import {
  SURFACE_CARD,
  SURFACE_MASTHEAD_ICON,
  SURFACE_MASTHEAD_OUTLINE,
  SURFACE_MASTHEAD_PRIMARY,
} from "@/components/ui/surface";
import { PrintPreviewModal } from "@/components/print/print-preview-modal";
import { ROUTE_TERMINOLOGY } from "@/config/terminology";
import { createClient } from "@/lib/supabase/client";
import { fetchAllPages } from "@/lib/supabase/fetch-all";
import { filterDisplayClasses } from "@/lib/class-normalization";
import type { Class } from "@/lib/database.types";
import { useDebounce } from "@/lib/hooks/use-debounce";
import { useUserRole } from "@/lib/hooks/use-user-role";
import { formatDhakaDate } from "@/lib/date-utils";
import { cn } from "@/lib/utils";
import {
  formatOrdinal,
  generateBatchClassicCertificatesHtml,
  generateClassicCertificateHtml,
  isCertificatePortrait,
} from "@/lib/print/templates/certificate-classic";
import { IssueCertificateStudio } from "./_components/issue-certificate-studio";
import { MeritBatchDialog, type MeritExamOption } from "./_components/merit-batch-dialog";
import {
  CERT_META,
  certRowToClassicData,
  type CertCounts,
  type CertRow,
  type CertTabFilter,
  type CertType,
  type DirectoryStudent,
  type InstitutionProfile,
} from "./_components/types";

const INITIAL_COUNTS: CertCounts = {
  ALL: 0,
  MERIT: 0,
  TESTIMONIAL: 0,
  CHARACTER: 0,
  MIGRATION: 0,
  TC: 0,
  CLEARANCE: 0,
  active: 0,
  cancelled: 0,
};

interface RawStudentRow {
  id: string;
  student_id: string | null;
  name: string;
  roll: string | null;
  phone: string | null;
  father_name: string | null;
  mother_name: string | null;
  gender: string | null;
  class_id: string;
  section_id: string | null;
  academic_year?: string | null;
  classes: { name?: string | null } | { name?: string | null }[] | null;
  sections: { name?: string | null } | { name?: string | null }[] | null;
}

export default function CertificatesPage() {
  const supabase = useMemo(() => createClient(), []);
  const { role } = useUserRole();
  // Layout already enforces super_admin | admin | exam_controller; avoid flickering off admin types while role hydrates
  const canIssueRestricted = role !== "exam_controller";

  // Register filters
  const [activeTab, setActiveTab] = useState<CertTabFilter>("ALL");
  const [searchInput, setSearchInput] = useState("");
  const debouncedSearch = useDebounce(searchInput, 250);
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "cancelled">("all");
  const [classFilter, setClassFilter] = useState<string>("ALL");

  // Register data
  const [rows, setRows] = useState<CertRow[]>([]);
  const [counts, setCounts] = useState<CertCounts>(INITIAL_COUNTS);
  const [loading, setLoading] = useState(true);
  const [selectedCertIds, setSelectedCertIds] = useState<Set<string>>(() => new Set());

  // Master data for automated issuance
  const [students, setStudents] = useState<DirectoryStudent[]>([]);
  const [classes, setClasses] = useState<Array<{ id: string; name: string }>>([]);
  const [sections, setSections] = useState<Array<{ id: string; name: string; class_id: string }>>([]);
  const [exams, setExams] = useState<MeritExamOption[]>([]);
  const [institution, setInstitution] = useState<InstitutionProfile | null>(null);

  // Modals
  const [issueOpen, setIssueOpen] = useState(false);
  const [meritBatchOpen, setMeritBatchOpen] = useState(false);
  const [cancelTarget, setCancelTarget] = useState<CertRow | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelling, setCancelling] = useState(false);

  // In-app Print Preview Modal
  const [printPreview, setPrintPreview] = useState<{
    open: boolean;
    title: string;
    html: string;
    landscape: boolean;
  }>({
    open: false,
    title: "",
    html: "",
    landscape: true,
  });

  const loadCertificates = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        type: activeTab,
        status: statusFilter,
      });
      if (classFilter && classFilter !== "ALL") {
        params.set("class_name", classFilter);
      }
      if (debouncedSearch.trim()) {
        params.set("q", debouncedSearch.trim());
      }

      const res = await fetch(`/api/certificates/register?${params.toString()}`);
      const json = (await res.json()) as {
        success?: boolean;
        certificates?: CertRow[];
        counts?: CertCounts;
        error?: string;
      };
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to load certificates");
      }
      setRows(json.certificates ?? []);
      if (json.counts) setCounts(json.counts);
      setSelectedCertIds(new Set());
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load certificates");
    } finally {
      setLoading(false);
    }
  }, [activeTab, statusFilter, classFilter, debouncedSearch]);

  useEffect(() => {
    void loadCertificates();
  }, [loadCertificates]);

  // Load full student directory, classes, sections, exams, and school info once
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const [studentsRes, classesRes, sectionsRes, examsRes, schoolRes] = await Promise.all([
        fetchAllPages<RawStudentRow>((from, to) =>
          supabase
            .from("students")
            .select(
              "id, student_id, name, roll, phone, father_name, mother_name, gender, class_id, section_id, academic_year, classes(name), sections(name)"
            )
            .order("name", { ascending: true })
            .range(from, to)
        ),
        supabase.from("classes").select("id, name, numeric_value, created_at").order("numeric_value", { ascending: true }),
        supabase.from("sections").select("id, name, class_id").order("name"),
        supabase.from("exams").select("id, name, exam_type, term").order("created_at", { ascending: true }),
        supabase
          .from("school_info")
          .select(
            "name, address, established_year, principal_name, logo_url, eiin, current_academic_year"
          )
          .limit(1)
          .maybeSingle(),
      ]);

      if (cancelled) return;

      const mappedStudents: DirectoryStudent[] = (studentsRes.data ?? []).map((s) => {
        const clsRel = Array.isArray(s.classes) ? s.classes[0] : s.classes;
        const secRel = Array.isArray(s.sections) ? s.sections[0] : s.sections;
        return {
          id: s.id,
          student_id: s.student_id,
          name: s.name,
          roll: s.roll || "",
          phone: s.phone,
          father_name: s.father_name,
          mother_name: s.mother_name,
          gender: s.gender,
          class_id: s.class_id,
          class_name: clsRel?.name || "",
          section_id: s.section_id,
          section_name: secRel?.name || "",
          academic_year: s.academic_year ?? null,
        };
      });

      setStudents(mappedStudents);

      const classCountMap = new Map<string, number>();
      for (const s of mappedStudents) {
        if (s.class_id) {
          classCountMap.set(s.class_id, (classCountMap.get(s.class_id) ?? 0) + 1);
        }
      }
      const cleanClasses = filterDisplayClasses(
        ((classesRes.data ?? []) as unknown as Class[]),
        classCountMap
      );
      setClasses(cleanClasses.map((c) => ({ id: c.id, name: c.name })));
      setSections(
        (sectionsRes.data as Array<{ id: string; name: string; class_id: string }>) ?? []
      );
      setExams((examsRes.data as MeritExamOption[]) ?? []);

      if (schoolRes.data) {
        const sc = schoolRes.data as Record<string, unknown>;
        setInstitution({
          name: String(sc.name || "Basurhat Model Madrasah"),
          address: String(sc.address || ""),
          established_year: String(sc.established_year || "2012"),
          principal_name: String(sc.principal_name || ""),
          logo_url: String(sc.logo_url || ""),
          eiin: String(sc.eiin || ""),
          current_academic_year: String(
            sc.current_academic_year || new Date().getFullYear()
          ),
        });
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [supabase]);

  const classFilterOptions = useMemo(() => {
    const ordered: string[] = [];
    const seen = new Set<string>();
    for (const cls of classes) {
      if (cls.name && !seen.has(cls.name)) {
        seen.add(cls.name);
        ordered.push(cls.name);
      }
    }
    const extra: string[] = [];
    for (const r of rows) {
      if (r.class_name && !seen.has(r.class_name)) {
        seen.add(r.class_name);
        extra.push(r.class_name);
      }
    }
    extra.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    return [...ordered, ...extra];
  }, [classes, rows]);

  const typeOptions = useMemo<Array<{ value: CertTabFilter; label: string }>>(
    () => [
      { value: "ALL", label: `All types (${counts.ALL})` },
      { value: "MERIT", label: `Merit (${counts.MERIT})` },
      { value: "TESTIMONIAL", label: `Testimonial (${counts.TESTIMONIAL})` },
      { value: "CHARACTER", label: `Character (${counts.CHARACTER})` },
      { value: "TC", label: `Transfer (${counts.TC})` },
      { value: "MIGRATION", label: `Migration (${counts.MIGRATION})` },
      { value: "CLEARANCE", label: `Clearance (${counts.CLEARANCE})` },
    ],
    [counts]
  );

  const kpiItems: KpiStripItem[] = useMemo(() => {
    const officialOther =
      counts.TESTIMONIAL +
      counts.CHARACTER +
      counts.TC +
      counts.MIGRATION +
      counts.CLEARANCE;
    return [
      {
        id: "kpi-total",
        label: "Total issued",
        value: counts.ALL,
        badge: {
          text: `${counts.active} active`,
          tone: counts.active > 0 ? "success" : "neutral",
        },
        primaryFact: "All certificate registers",
        active: activeTab === "ALL" && statusFilter === "all",
        onClick: () => {
          setActiveTab("ALL");
          setStatusFilter("all");
        },
      },
      {
        id: "kpi-merit",
        label: "Merit certificates",
        value: counts.MERIT,
        badge: {
          text: "Honour & rank",
          tone: counts.MERIT > 0 ? "warning" : "neutral",
        },
        primaryFact: "Academic & special awards",
        active: activeTab === "MERIT",
        onClick: () => {
          setActiveTab("MERIT");
          setStatusFilter("all");
        },
      },
      {
        id: "kpi-official",
        label: "Academic & transfer",
        value: officialOther,
        badge: {
          text: "5 registers",
          tone: "accent",
        },
        primaryFact: `TC ${counts.TC} · Testimonial ${counts.TESTIMONIAL}`,
        active: activeTab === "TESTIMONIAL" || activeTab === "TC",
        onClick: () => {
          setActiveTab("TESTIMONIAL");
          setStatusFilter("all");
        },
      },
      {
        id: "kpi-cancelled",
        label: "Cancelled",
        value: counts.cancelled,
        badge: {
          text: counts.cancelled > 0 ? "Audit archive" : "None",
          tone: counts.cancelled > 0 ? "danger" : "neutral",
        },
        primaryFact: "Revoked serial records",
        active: statusFilter === "cancelled",
        onClick: () => {
          setActiveTab("ALL");
          setStatusFilter((prev) => (prev === "cancelled" ? "all" : "cancelled"));
        },
      },
    ];
  }, [counts, activeTab, statusFilter]);

  const openSinglePrintPreview = useCallback(
    (cert: CertRow) => {
      const classicData = certRowToClassicData(cert, institution);
      const html = generateClassicCertificateHtml(classicData);
      setPrintPreview({
        open: true,
        title: `${CERT_META[cert.certificate_type].label} — ${cert.student_name} (${cert.serial_number})`,
        html,
        landscape: !isCertificatePortrait(cert.certificate_type),
      });
    },
    [institution]
  );

  const openBatchPrintPreview = useCallback(
    (certs: CertRow[], heading = "Certificates Batch Print") => {
      if (certs.length === 0) return;
      if (certs.length === 1) {
        openSinglePrintPreview(certs[0]);
        return;
      }
      const items = certs.map((c) => certRowToClassicData(c, institution));
      const allPortrait = certs.every((c) => isCertificatePortrait(c.certificate_type));
      const html = generateBatchClassicCertificatesHtml(items, heading);
      setPrintPreview({
        open: true,
        title: `${heading} (${certs.length})`,
        html,
        landscape: !allPortrait,
      });
    },
    [institution, openSinglePrintPreview]
  );

  const handleCopySerial = async (serial: string) => {
    try {
      await navigator.clipboard.writeText(serial);
      toast.success(`Copied ${serial}`);
    } catch {
      toast.error("Could not copy serial number");
    }
  };

  const handleCancel = async () => {
    if (!cancelTarget || cancelReason.trim().length < 3) {
      toast.error("Provide a cancellation reason (at least 3 characters).");
      return;
    }
    setCancelling(true);
    try {
      const res = await fetch("/api/certificates/cancel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: cancelTarget.id, reason: cancelReason.trim() }),
      });
      const json = (await res.json()) as { success?: boolean; error?: string };
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to cancel certificate");
      }
      toast.success(`Certificate ${cancelTarget.serial_number} cancelled`);
      setCancelTarget(null);
      setCancelReason("");
      await loadCertificates();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Cancel failed");
    } finally {
      setCancelling(false);
    }
  };

  const allSelected =
    rows.length > 0 && rows.every((row) => selectedCertIds.has(row.id));

  const toggleAllRows = (checked: boolean) => {
    if (checked) {
      setSelectedCertIds(new Set(rows.map((r) => r.id)));
    } else {
      setSelectedCertIds(new Set());
    }
  };

  const toggleRow = (id: string) => {
    setSelectedCertIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectedRows = useMemo(
    () => rows.filter((r) => selectedCertIds.has(r.id)),
    [rows, selectedCertIds]
  );

  const hasActiveFilters =
    Boolean(searchInput.trim()) ||
    activeTab !== "ALL" ||
    statusFilter !== "all" ||
    classFilter !== "ALL";

  const defaultStudioType: CertType =
    activeTab === "ALL" ? "MERIT" : activeTab;

  return (
    <div className="space-y-6">
      <PageHeader
        icon={Award}
        title={ROUTE_TERMINOLOGY["/certificates"].title}
        subtitle="Issue, search, preview, and verify official institutional certificates."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setMeritBatchOpen(true)}
              className={SURFACE_MASTHEAD_OUTLINE}
            >
              <Trophy className="size-4 text-primary" strokeWidth={1.75} />
              <span>Auto-issue merit</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="icon"
              onClick={() => void loadCertificates()}
              disabled={loading}
              aria-label="Refresh certificate register"
              className={SURFACE_MASTHEAD_ICON}
            >
              <RefreshCw
                className={cn("size-4", loading && "animate-spin")}
                strokeWidth={1.75}
              />
            </Button>
            <Button
              type="button"
              onClick={() => setIssueOpen(true)}
              className={SURFACE_MASTHEAD_PRIMARY}
            >
              <Plus className="size-4" strokeWidth={2} />
              <span>Issue certificate</span>
            </Button>
          </div>
        }
      />

      <KpiStrip
        items={kpiItems}
        columns={4}
        ariaLabel="Certificate issuance summary"
      />

      {/* Searchable & Filterable Register Card */}
      <div className={cn(SURFACE_CARD, "overflow-hidden")}>
        {/* Filter Toolbar */}
        <div className="p-4 sm:px-5 border-b border-border flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search
              className="size-4 text-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              strokeWidth={1.75}
            />
            <Input
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search by serial, student name, roll, ID, or class"
              className="h-10 pl-9 pr-8 rounded-lg border-border-strong bg-background text-sm"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => setSearchInput("")}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded text-text-muted hover:text-foreground"
              >
                <X className="size-3.5" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={activeTab}
              onValueChange={(v) => setActiveTab(v as CertTabFilter)}
            >
              <SelectTrigger
                aria-label="Filter by certificate type"
                className="h-11 sm:h-10 w-full sm:w-[168px] rounded-lg border-border-strong bg-card text-[13.5px]"
              >
                <SelectValue placeholder="All types" />
              </SelectTrigger>
              <SelectContent>
                {typeOptions.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={classFilter} onValueChange={setClassFilter}>
              <SelectTrigger
                aria-label="Filter by class"
                className="h-11 sm:h-10 w-full sm:w-[160px] rounded-lg border-border-strong bg-card text-[13.5px]"
              >
                <SelectValue placeholder="All classes" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All classes</SelectItem>
                {classFilterOptions.map((clsName) => (
                  <SelectItem key={clsName} value={clsName}>
                    {clsName}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select
              value={statusFilter}
              onValueChange={(v) =>
                setStatusFilter(v as "all" | "active" | "cancelled")
              }
            >
              <SelectTrigger
                aria-label="Filter by certificate status"
                className="h-11 sm:h-10 w-full sm:w-[148px] rounded-lg border-border-strong bg-card text-[13.5px]"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All statuses</SelectItem>
                <SelectItem value="active">Active only</SelectItem>
                <SelectItem value="cancelled">Cancelled only</SelectItem>
              </SelectContent>
            </Select>

            {hasActiveFilters && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  setSearchInput("");
                  setActiveTab("ALL");
                  setClassFilter("ALL");
                  setStatusFilter("all");
                }}
                className="h-10 px-3 text-text-secondary hover:text-foreground"
              >
                Reset
              </Button>
            )}
          </div>
        </div>

        {/* Batch Print Selection Bar */}
        {selectedRows.length > 0 && (
          <div className="px-4 sm:px-5 py-2.5 bg-[var(--primary-pale)] dark:bg-[var(--accent)] border-b border-border flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-medium text-foreground tabular-nums">
              {selectedRows.length} certificate{selectedRows.length === 1 ? "" : "s"}{" "}
              selected
            </span>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="sm"
                onClick={() =>
                  openBatchPrintPreview(selectedRows, "Selected Certificates")
                }
                className="h-8 gap-1.5"
              >
                <Printer className="size-3.5" />
                <span>Print selected ({selectedRows.length})</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setSelectedCertIds(new Set())}
                className="h-8 bg-card"
              >
                Clear
              </Button>
            </div>
          </div>
        )}

        {/* Table / Loading / Empty State */}
        {loading ? (
          <div className="p-5 space-y-3">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-12 w-full rounded-lg" />
            ))}
          </div>
        ) : rows.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={activeTab === "MERIT" ? Trophy : Award}
              title={
                hasActiveFilters
                  ? activeTab !== "ALL" &&
                    !searchInput.trim() &&
                    classFilter === "ALL" &&
                    statusFilter === "all"
                    ? `No ${CERT_META[activeTab].label.toLowerCase()} records yet`
                    : "No matching certificates found"
                  : "No certificates issued yet"
              }
              description={
                hasActiveFilters
                  ? "Try clearing your search query or adjusting the type, class, and status filters."
                  : "Issue a certificate to create a permanent snapshot and QR-verifiable serial number."
              }
              action={
                hasActiveFilters
                  ? {
                      label: "Clear filters",
                      variant: "outline",
                      onClick: () => {
                        setSearchInput("");
                        setActiveTab("ALL");
                        setClassFilter("ALL");
                        setStatusFilter("all");
                      },
                    }
                  : {
                      label: "Issue certificate",
                      icon: Plus,
                      onClick: () => setIssueOpen(true),
                    }
              }
              secondaryAction={
                activeTab === "MERIT" &&
                !searchInput.trim() &&
                classFilter === "ALL" &&
                statusFilter === "all"
                  ? {
                      label: "Auto-issue from exam results",
                      icon: Trophy,
                      variant: "outline",
                      onClick: () => setMeritBatchOpen(true),
                    }
                  : undefined
              }
            />
          </div>
        ) : (
          <Table containerClassName="border-0 rounded-none shadow-none bg-transparent">
            <TableHeader>
              <TableRow>
                <TableHead className="w-10">
                  <Checkbox
                    checked={allSelected}
                    onCheckedChange={(checked) => toggleAllRows(checked === true)}
                    aria-label="Select all visible certificates"
                  />
                </TableHead>
                <TableHead>Serial</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Student</TableHead>
                <TableHead>Class &amp; session</TableHead>
                <TableHead>Issued</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((c) => {
                const meta = CERT_META[c.certificate_type] ?? CERT_META.TESTIMONIAL;
                const details = c.snapshot?.details;
                const meritNote =
                  c.certificate_type === "MERIT" && details
                    ? [
                        details.merit_position
                          ? `${formatOrdinal(details.merit_position)} Place`
                          : null,
                        details.gpa ? `GPA ${Number(details.gpa).toFixed(2)}` : null,
                        details.exam_name || null,
                      ]
                        .filter(Boolean)
                        .join(" · ")
                    : null;

                return (
                  <TableRow key={c.id}>
                    <TableCell>
                      <Checkbox
                        checked={selectedCertIds.has(c.id)}
                        onCheckedChange={() => toggleRow(c.id)}
                        aria-label={`Select certificate ${c.serial_number}`}
                      />
                    </TableCell>
                    <TableCell>
                      <div className="inline-flex items-center gap-1.5">
                        <span className="font-mono text-xs font-semibold tabular-nums text-foreground">
                          {c.serial_number}
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleCopySerial(c.serial_number)}
                          aria-label={`Copy serial ${c.serial_number}`}
                          title="Copy serial number"
                          className="p-1 rounded text-text-muted hover:text-foreground hover:bg-surface-sunken transition-colors"
                        >
                          <Copy className="size-3.5" strokeWidth={1.75} />
                        </button>
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant={
                          meta.badgeTone === "warning"
                            ? "warning"
                            : meta.badgeTone === "success"
                              ? "success"
                              : meta.badgeTone === "neutral"
                                ? "neutral"
                                : "secondary"
                        }
                      >
                        {meta.shortLabel}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <div className="font-medium text-foreground">{c.student_name}</div>
                      {meritNote ? (
                        <div className="text-xs text-text-muted tabular-nums mt-0.5">
                          {meritNote}
                        </div>
                      ) : c.snapshot?.student?.father_name ? (
                        <div className="text-xs text-text-muted mt-0.5">
                          S/O · D/O {c.snapshot.student.father_name}
                        </div>
                      ) : null}
                    </TableCell>
                    <TableCell className="text-sm text-text-secondary tabular-nums">
                      <div>
                        {c.class_name || "—"}
                        {c.student_roll ? ` · Roll ${c.student_roll}` : ""}
                      </div>
                      {c.academic_year && (
                        <div className="text-xs text-text-muted">
                          Session {c.academic_year}
                        </div>
                      )}
                    </TableCell>
                    <TableCell className="text-xs text-text-secondary tabular-nums whitespace-nowrap">
                      {formatDhakaDate(new Date(c.issued_at), {
                        day: "2-digit",
                        month: "short",
                        year: "numeric",
                      })}
                    </TableCell>
                    <TableCell>
                      {c.revoked_at ? (
                        <Badge
                          variant="destructive"
                          title={c.revoke_reason || "Cancelled"}
                        >
                          Cancelled
                        </Badge>
                      ) : (
                        <Badge variant="success" className="gap-1">
                          <ShieldCheck className="size-3.5" /> Active
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => openSinglePrintPreview(c)}
                          className="gap-1 h-8 rounded-lg border-border-strong"
                        >
                          <Printer className="size-3.5" /> Print
                        </Button>
                        <Button
                          asChild
                          variant="outline"
                          size="sm"
                          className="gap-1 h-8 rounded-lg border-border-strong"
                        >
                          <a
                            href={`/verify/${encodeURIComponent(c.serial_number)}`}
                            target="_blank"
                            rel="noreferrer"
                          >
                            <ExternalLink className="size-3.5" /> Verify
                          </a>
                        </Button>
                        {!c.revoked_at && canIssueRestricted && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              setCancelTarget(c);
                              setCancelReason("");
                            }}
                            className="gap-1 h-8 rounded-lg text-[var(--danger-text)] border-[var(--danger-border)] hover:bg-[var(--danger-bg)]"
                          >
                            <Ban className="size-3.5" /> Cancel
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}

        {!loading && rows.length > 0 && (
          <div className="px-4 sm:px-5 py-3 border-t border-border bg-surface-sunken/40 flex items-center justify-between text-xs text-text-muted tabular-nums">
            <span>
              Showing {rows.length} certificate{rows.length === 1 ? "" : "s"}
            </span>
            <span>All issued serials are publicly verifiable via QR code</span>
          </div>
        )}
      </div>

      {/* Issue Certificate Studio Modal (Split Form + Live Preview) */}
      <IssueCertificateStudio
        open={issueOpen}
        onOpenChange={setIssueOpen}
        defaultType={defaultStudioType}
        students={students}
        institution={institution}
        canIssueRestricted={canIssueRestricted}
        onIssued={(cert, openPrint) => {
          void loadCertificates();
          if (openPrint) {
            openSinglePrintPreview(cert);
          }
        }}
      />

      {/* Automated Merit Batch Modal */}
      <MeritBatchDialog
        open={meritBatchOpen}
        onOpenChange={setMeritBatchOpen}
        exams={exams}
        classes={classes}
        sections={sections}
        institution={institution}
        onBatchIssued={(certs) => {
          void loadCertificates();
          if (certs.length > 0) {
            openBatchPrintPreview(certs, "Merit Certificates");
          }
        }}
      />

      {/* Cancel-Only Audit Modal */}
      <Dialog
        open={Boolean(cancelTarget)}
        onOpenChange={(o) => !o && setCancelTarget(null)}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              Cancel certificate {cancelTarget?.serial_number}
            </DialogTitle>
            <DialogDescription>
              Issued certificates are never deleted. Provide a reason to mark this certificate as Cancelled on the public verification page.
            </DialogDescription>
          </DialogHeader>
          <Textarea
            rows={3}
            value={cancelReason}
            onChange={(e) => setCancelReason(e.target.value)}
            placeholder="Mandatory cancellation reason"
            className="rounded-lg border-border-strong bg-background"
          />
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setCancelTarget(null)}
              className="rounded-lg border-border-strong"
            >
              Keep active
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={cancelling || cancelReason.trim().length < 3}
              onClick={handleCancel}
              className="rounded-lg"
            >
              {cancelling ? "Cancelling..." : "Confirm cancel"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* In-App Print Preview Modal */}
      <PrintPreviewModal
        open={printPreview.open}
        onOpenChange={(open) => setPrintPreview((prev) => ({ ...prev, open }))}
        title={printPreview.title}
        html={printPreview.html}
        landscape={printPreview.landscape}
      />
    </div>
  );
}
