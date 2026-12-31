"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  ExternalLink,
  FileText,
  Loader2,
  RefreshCw,
  Search,
  UserCheck,
  UserPlus,
  XCircle,
  Eye,
  Clock,
} from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SURFACE_MASTHEAD_OUTLINE } from "@/components/ui/surface";
import { ROUTE_TERMINOLOGY } from "@/config/terminology";
import { SegmentedControl } from "@/components/ui/segmented-control";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { TableSkeleton } from "@/components/feedback/table-skeleton";
import { createClient } from "@/lib/supabase/client";
import type { Class, Section } from "@/lib/database.types";
import { cn } from "@/lib/utils";

interface AdmissionApplication {
  id: string;
  reference: string;
  status: string;
  notes?: string | null;
  student_name: string;
  student_name_bangla?: string | null;
  date_of_birth?: string | null;
  birth_certificate_no?: string | null;
  gender?: string | null;
  religion?: string | null;
  blood_group?: string | null;
  nationality?: string | null;
  father_name?: string | null;
  father_nid?: string | null;
  mother_name?: string | null;
  mother_nid?: string | null;
  present_address?: string | null;
  permanent_address?: string | null;
  address?: string | null;
  academic_year?: string | null;
  programme?: string | null;
  applying_class?: string | null;
  shift?: string | null;
  academic_group?: string | null;
  application_date?: string | null;
  previous_institution?: string | null;
  guardian_name?: string | null;
  guardian_relation?: string | null;
  guardian_phone?: string | null;
  guardian_email?: string | null;
  secondary_guardian_name?: string | null;
  secondary_guardian_relation?: string | null;
  secondary_guardian_phone?: string | null;
  quotas?: string[] | null;
  other_quota_name?: string | null;
  student_photo_path?: string | null;
  birth_certificate_path?: string | null;
  other_document_path?: string | null;
  message?: string | null;
  created_at: string;
  updated_at?: string | null;
}

type StatusFilter = "all" | "pending" | "reviewed" | "approved" | "admitted" | "rejected";

const STATUS_BADGE_MAP: Record<string, { label: string; className: string }> = {
  new: { label: "New", className: "bg-[var(--accent)] text-[var(--accent-foreground)] border-border" },
  pending: { label: "Pending", className: "bg-[var(--accent)] text-[var(--accent-foreground)] border-border" },
  contacted: { label: "Contacted", className: "bg-surface-sunken text-text-secondary border-border" },
  reviewed: { label: "Reviewed", className: "bg-surface-sunken text-text-secondary border-border" },
  approved: {
    label: "Approved",
    className: "bg-[var(--badge-success-bg)] text-[var(--badge-success-text)] border-[var(--badge-success-border)]",
  },
  admitted: {
    label: "Enrolled",
    className: "bg-primary/10 text-primary border-primary/25",
  },
  rejected: {
    label: "Rejected",
    className: "bg-[var(--danger-bg)] text-[var(--danger-text)] border-[var(--danger-border)]",
  },
  declined: {
    label: "Rejected",
    className: "bg-[var(--danger-bg)] text-[var(--danger-text)] border-[var(--danger-border)]",
  },
};

function normalizeStatusGroup(status: string): StatusFilter {
  const s = (status || "pending").toLowerCase();
  if (s === "new" || s === "pending") return "pending";
  if (s === "reviewed" || s === "contacted") return "reviewed";
  if (s === "approved") return "approved";
  if (s === "admitted") return "admitted";
  if (s === "rejected" || s === "declined") return "rejected";
  return "pending";
}

function matchClassFromApplyingName(applyingClass: string | null | undefined, classes: Class[]): string {
  if (!applyingClass || classes.length === 0) return classes[0]?.id ?? "";
  const needle = applyingClass.trim().toLowerCase();
  const exact = classes.find((c) => c.name.trim().toLowerCase() === needle);
  if (exact) return exact.id;
  const partial = classes.find(
    (c) =>
      c.name.toLowerCase().includes(needle) || needle.includes(c.name.toLowerCase())
  );
  return partial?.id ?? classes[0]?.id ?? "";
}

interface AdmissionsReviewClientProps {
  classes: Class[];
  sections: Section[];
  currentAcademicYear: string;
}

export function AdmissionsReviewClient({
  classes,
  sections,
  currentAcademicYear,
}: AdmissionsReviewClientProps) {
  const [applications, setApplications] = useState<AdmissionApplication[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");

  // Inspect & review state
  const [selectedApp, setSelectedApp] = useState<AdmissionApplication | null>(null);
  const [reviewNotes, setReviewNotes] = useState("");
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [photoSignedUrl, setPhotoSignedUrl] = useState<string | null>(null);
  const [loadingPhoto, setLoadingPhoto] = useState(false);

  // Document preview state
  const [previewDoc, setPreviewDoc] = useState<{ label: string; url: string; isPdf: boolean } | null>(null);
  const [loadingDoc, setLoadingDoc] = useState(false);

  // Enroll dialog state
  const [enrollTarget, setEnrollTarget] = useState<AdmissionApplication | null>(null);
  const [enrollClassId, setEnrollClassId] = useState("");
  const [enrollSectionId, setEnrollSectionId] = useState("");
  const [enrollRoll, setEnrollRoll] = useState("");
  const [enrollYear, setEnrollYear] = useState(currentAcademicYear);
  const [enrollResidence, setEnrollResidence] = useState<"non_residential" | "residential" | "day_care">("non_residential");
  const [enrollTransport, setEnrollTransport] = useState(false);
  const [enrollNotes, setEnrollNotes] = useState("");
  const [enrolling, setEnrolling] = useState(false);
  const [enrolledStudentLink, setEnrolledStudentLink] = useState<{ id: string; name: string } | null>(null);

  const loadApplications = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admission", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to load admission applications");
      }
      setApplications((json.applications ?? json.data ?? []) as AdmissionApplication[]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load applications");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadApplications();
  }, [loadApplications]);

  // Fetch signed URL for applicant photo when inspecting
  useEffect(() => {
    let active = true;
    setPhotoSignedUrl(null);
    if (!selectedApp?.student_photo_path) return;

    setLoadingPhoto(true);
    fetch(`/api/admission/document?path=${encodeURIComponent(selectedApp.student_photo_path)}`)
      .then((r) => r.json())
      .then((json) => {
        if (active && json.success && json.url) {
          setPhotoSignedUrl(json.url as string);
        }
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setLoadingPhoto(false);
      });

    return () => {
      active = false;
    };
  }, [selectedApp?.student_photo_path]);

  // Compute next roll when class/section changes inside Enroll dialog
  useEffect(() => {
    if (!enrollTarget || !enrollClassId || !enrollSectionId) return;
    let cancelled = false;
    const supabase = createClient();
    supabase
      .from("students")
      .select("roll")
      .eq("class_id", enrollClassId)
      .eq("section_id", enrollSectionId)
      .then(({ data }) => {
        if (cancelled) return;
        const maxRoll = (data ?? []).reduce((max, row) => {
          const n = parseInt(String(row.roll || "").replace(/\D/g, ""), 10);
          return Number.isFinite(n) && n > max ? n : max;
        }, 0);
        setEnrollRoll(String(maxRoll + 1));
      });
    return () => {
      cancelled = true;
    };
  }, [enrollTarget, enrollClassId, enrollSectionId]);

  const counts = useMemo(() => {
    const c = { all: applications.length, pending: 0, reviewed: 0, approved: 0, admitted: 0, rejected: 0 };
    for (const app of applications) {
      const grp = normalizeStatusGroup(app.status);
      c[grp]++;
    }
    return c;
  }, [applications]);

  const filteredApplications = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return applications.filter((app) => {
      if (statusFilter !== "all" && normalizeStatusGroup(app.status) !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        app.student_name.toLowerCase().includes(q) ||
        (app.reference || "").toLowerCase().includes(q) ||
        (app.guardian_phone || "").toLowerCase().includes(q) ||
        (app.father_name || "").toLowerCase().includes(q) ||
        (app.applying_class || "").toLowerCase().includes(q)
      );
    });
  }, [applications, statusFilter, searchQuery]);

  const openInspect = (app: AdmissionApplication) => {
    setSelectedApp(app);
    setReviewNotes(app.notes || "");
  };

  const openEnrollDialog = (app: AdmissionApplication) => {
    const matchedClassId = matchClassFromApplyingName(app.applying_class, classes);
    const classSections = sections.filter((s) => s.class_id === matchedClassId);
    // Prefer section matching gender if named Boys/Girls
    const genderLower = (app.gender || "").toLowerCase();
    const matchedSection =
      classSections.find((s) => {
        const sn = s.name.toLowerCase();
        if (genderLower === "male" && (sn.includes("boy") || sn.includes("male"))) return true;
        if (genderLower === "female" && (sn.includes("girl") || sn.includes("female"))) return true;
        return false;
      }) || classSections[0];

    setEnrollTarget(app);
    setEnrollClassId(matchedClassId);
    setEnrollSectionId(matchedSection?.id ?? "");
    setEnrollRoll("");
    setEnrollYear(app.academic_year || currentAcademicYear);
    setEnrollResidence("non_residential");
    setEnrollTransport(false);
    setEnrollNotes("");
    setEnrolledStudentLink(null);
  };

  const handleStatusUpdate = async (
    app: AdmissionApplication,
    nextStatus: "pending" | "reviewed" | "approved" | "rejected"
  ) => {
    setUpdatingStatus(true);
    try {
      const res = await fetch("/api/admission", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: app.id,
          status: nextStatus,
          notes: reviewNotes.trim() || null,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to update application");
      }
      const updated = (json.application ?? json.data) as AdmissionApplication;
      setApplications((prev) => prev.map((item) => (item.id === app.id ? updated : item)));
      setSelectedApp(updated);
      toast.success(`Application ${app.reference} marked as ${nextStatus}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update status");
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleOpenAttachment = async (path: string, label: string) => {
    setLoadingDoc(true);
    try {
      const res = await fetch(`/api/admission/document?path=${encodeURIComponent(path)}`);
      const json = await res.json();
      if (!res.ok || !json.success || !json.url) {
        throw new Error(json.error || `Could not open ${label}`);
      }
      setPreviewDoc({
        label,
        url: json.url as string,
        isPdf: path.toLowerCase().endsWith(".pdf"),
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : `Failed to load ${label}`);
    } finally {
      setLoadingDoc(false);
    }
  };

  const handleEnrollSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!enrollTarget) return;
    if (!enrollClassId || !enrollSectionId || !enrollRoll.trim()) {
      toast.error("Please select class, section, and roll number");
      return;
    }

    setEnrolling(true);
    try {
      const res = await fetch("/api/admission/enroll", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          application_id: enrollTarget.id,
          class_id: enrollClassId,
          section_id: enrollSectionId,
          roll: enrollRoll.trim(),
          academic_year: enrollYear.trim() || currentAcademicYear,
          residence_type: enrollResidence,
          uses_transport: enrollTransport,
          notes: enrollNotes.trim() || null,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Enrollment failed");
      }
      toast.success(json.message || "Student enrolled successfully");
      setEnrolledStudentLink({ id: json.student.id, name: json.student.name });
      await loadApplications();
      if (selectedApp?.id === enrollTarget.id) {
        setSelectedApp((prev) => (prev ? { ...prev, status: "admitted" } : null));
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Enrollment failed");
    } finally {
      setEnrolling(false);
    }
  };

  const availableEnrollSections = useMemo(
    () => sections.filter((s) => s.class_id === enrollClassId),
    [sections, enrollClassId]
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title={ROUTE_TERMINOLOGY["/students/admissions"].title}
        actions={
          <>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={loadApplications}
              disabled={loading}
              className={SURFACE_MASTHEAD_OUTLINE}
            >
              <RefreshCw className={cn("size-4", loading && "animate-spin")} aria-hidden="true" />
              <span>Refresh</span>
            </Button>
            <Button variant="outline" size="sm" asChild className={SURFACE_MASTHEAD_OUTLINE}>
              <Link href="/admission" target="_blank">
                <ExternalLink className="size-4" aria-hidden="true" />
                <span>Public form</span>
              </Link>
            </Button>
          </>
        }
      />

      {/* Filter & Search Bar */}
      <Card>
        <CardContent className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="overflow-x-auto">
            <SegmentedControl<StatusFilter>
              ariaLabel="Filter applications by status"
              size="sm"
              value={statusFilter}
              onValueChange={setStatusFilter}
              options={[
                { value: "all", label: "All" },
                { value: "pending", label: "Pending", badge: counts.pending > 0 ? counts.pending : undefined },
                { value: "reviewed", label: "Reviewed" },
                { value: "approved", label: "Approved" },
                { value: "admitted", label: "Enrolled" },
                { value: "rejected", label: "Rejected" },
              ]}
            />
          </div>

          <div className="relative w-full lg:w-72">
            <Search className="size-4 text-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search name, reference, phone"
              className="pl-9 h-9"
            />
          </div>
        </CardContent>
      </Card>

      {/* Applications Table */}
      <Card>
        <CardContent className="p-0">
          {loading ? (
            <div className="p-4">
              <TableSkeleton rows={6} columns={6} />
            </div>
          ) : filteredApplications.length === 0 ? (
            <div className="py-14 px-6 text-center">
              <FileText className="size-8 text-text-muted mx-auto mb-3" strokeWidth={1.5} />
              <p className="text-[15px] font-medium text-foreground">No admission applications found</p>
              <p className="text-[13.5px] text-text-secondary mt-1">
                Applications submitted through the public online admission form will appear here for review.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-border bg-surface-sunken/85 text-[13px] font-semibold text-text-muted">
                    <th className="py-3 px-4">Applicant</th>
                    <th className="py-3 px-4">Applying Class</th>
                    <th className="py-3 px-4">Guardian Contact</th>
                    <th className="py-3 px-4">Submitted</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border text-[14px]">
                  {filteredApplications.map((app) => {
                    const badge = STATUS_BADGE_MAP[app.status?.toLowerCase()] || STATUS_BADGE_MAP.pending;
                    const isAdmitted = app.status === "admitted";
                    return (
                      <tr key={app.id} className="hover:bg-muted/30 transition-colors">
                        <td className="py-3 px-4">
                          <div className="font-medium text-foreground">{app.student_name}</div>
                          <div className="text-[12.5px] font-mono text-text-muted tabular-nums">
                            {app.reference}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="text-foreground font-medium">
                            {app.applying_class || "Not specified"}
                          </div>
                          <div className="text-[12.5px] text-text-secondary">
                            {[app.programme, app.shift, app.academic_year].filter(Boolean).join(" · ")}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="text-foreground">{app.father_name || app.guardian_name || "—"}</div>
                          <div className="text-[12.5px] text-text-secondary tabular-nums">
                            {app.guardian_phone || "—"}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-[13px] text-text-secondary tabular-nums whitespace-nowrap">
                          {app.application_date || app.created_at?.slice(0, 10) || "—"}
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={cn(
                              "inline-flex items-center px-2.5 py-0.5 rounded-md text-[12px] font-medium border",
                              badge.className
                            )}
                          >
                            {badge.label}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-2">
                            <Button variant="outline" size="sm" onClick={() => openInspect(app)}>
                              <Eye className="size-3.5 mr-1.5" />
                              Review
                            </Button>
                            {!isAdmitted && app.status !== "rejected" && app.status !== "declined" && (
                              <Button size="sm" onClick={() => openEnrollDialog(app)}>
                                <UserPlus className="size-3.5 mr-1.5" />
                                Enroll
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Application Inspection & Review Dialog */}
      <Dialog open={!!selectedApp} onOpenChange={(open) => !open && setSelectedApp(null)}>
        <DialogContent className="max-w-2xl max-h-[88vh] overflow-y-auto">
          {selectedApp && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2.5 flex-wrap">
                  <span>{selectedApp.student_name}</span>
                  <span className="text-[12.5px] font-mono font-normal text-text-muted">
                    {selectedApp.reference}
                  </span>
                </DialogTitle>
                <DialogDescription>
                  Applying for {selectedApp.applying_class || "Class"} ({selectedApp.programme || "Programme"}) · Session{" "}
                  {selectedApp.academic_year || currentAcademicYear}
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-5 py-2 text-[13.5px]">
                {/* Photo & Core Details */}
                <div className="flex flex-col sm:flex-row gap-4 p-3.5 rounded-xl border border-border bg-muted/25">
                  <div className="w-24 h-28 rounded-lg border border-border bg-card flex items-center justify-center overflow-hidden shrink-0">
                    {loadingPhoto ? (
                      <Loader2 className="size-5 animate-spin text-text-muted" />
                    ) : photoSignedUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={photoSignedUrl}
                        alt={selectedApp.student_name}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <span className="text-xs text-text-muted text-center px-2">No photo</span>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-x-4 gap-y-2 flex-1">
                    <div>
                      <span className="text-text-muted block text-[12px]">Date of birth</span>
                      <span className="font-medium text-foreground tabular-nums">
                        {selectedApp.date_of_birth || "—"}
                      </span>
                    </div>
                    <div>
                      <span className="text-text-muted block text-[12px]">Gender / Blood Group</span>
                      <span className="font-medium text-foreground">
                        {[selectedApp.gender, selectedApp.blood_group].filter(Boolean).join(" · ") || "—"}
                      </span>
                    </div>
                    <div>
                      <span className="text-text-muted block text-[12px]">Birth Certificate No.</span>
                      <span className="font-medium text-foreground tabular-nums">
                        {selectedApp.birth_certificate_no || "—"}
                      </span>
                    </div>
                    <div>
                      <span className="text-text-muted block text-[12px]">Shift / Group</span>
                      <span className="font-medium text-foreground">
                        {[selectedApp.shift, selectedApp.academic_group].filter(Boolean).join(" · ") || "—"}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Guardian & Family Details */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="p-3 rounded-lg border border-border">
                    <p className="text-[12px] font-semibold text-text-secondary mb-1.5">Parents & Guardian</p>
                    <dl className="space-y-1 text-[13px]">
                      <div className="flex justify-between gap-2">
                        <dt className="text-text-muted">Father</dt>
                        <dd className="text-foreground font-medium text-right">{selectedApp.father_name || "—"}</dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-text-muted">Mother</dt>
                        <dd className="text-foreground font-medium text-right">{selectedApp.mother_name || "—"}</dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-text-muted">Phone</dt>
                        <dd className="text-foreground font-medium tabular-nums text-right">
                          {selectedApp.guardian_phone || "—"}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-text-muted">Email</dt>
                        <dd className="text-foreground text-right truncate">
                          {selectedApp.guardian_email || "—"}
                        </dd>
                      </div>
                    </dl>
                  </div>

                  <div className="p-3 rounded-lg border border-border">
                    <p className="text-[12px] font-semibold text-text-secondary mb-1.5">Address & Background</p>
                    <dl className="space-y-1 text-[13px]">
                      <div>
                        <dt className="text-text-muted text-[12px]">Present Address</dt>
                        <dd className="text-foreground">
                          {selectedApp.present_address || selectedApp.address || "—"}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-text-muted text-[12px]">Previous Institution</dt>
                        <dd className="text-foreground">{selectedApp.previous_institution || "None listed"}</dd>
                      </div>
                      {Array.isArray(selectedApp.quotas) && selectedApp.quotas.length > 0 && (
                        <div>
                          <dt className="text-text-muted text-[12px]">Quotas</dt>
                          <dd className="text-foreground">
                            {selectedApp.quotas.join(", ")}
                            {selectedApp.other_quota_name ? ` (${selectedApp.other_quota_name})` : ""}
                          </dd>
                        </div>
                      )}
                    </dl>
                  </div>
                </div>

                {/* Attachments */}
                {(selectedApp.birth_certificate_path || selectedApp.other_document_path) && (
                  <div className="p-3 rounded-lg border border-border">
                    <p className="text-[12px] font-semibold text-text-secondary mb-2">Submitted Documents</p>
                    <div className="flex flex-wrap gap-2">
                      {selectedApp.birth_certificate_path && (
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={loadingDoc}
                          onClick={() =>
                            handleOpenAttachment(selectedApp.birth_certificate_path!, "Birth Certificate")
                          }
                        >
                          <FileText className="size-3.5 mr-1.5" />
                          View Birth Certificate
                        </Button>
                      )}
                      {selectedApp.other_document_path && (
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={loadingDoc}
                          onClick={() =>
                            handleOpenAttachment(selectedApp.other_document_path!, "Supporting Document")
                          }
                        >
                          <FileText className="size-3.5 mr-1.5" />
                          View Supporting Document
                        </Button>
                      )}
                    </div>
                  </div>
                )}

                {selectedApp.message && (
                  <div className="p-3 rounded-lg border border-border bg-muted/20">
                    <p className="text-[12px] font-semibold text-text-secondary mb-1">Applicant Note</p>
                    <p className="text-foreground whitespace-pre-wrap">{selectedApp.message}</p>
                  </div>
                )}

                {/* Internal Review Notes */}
                <div className="space-y-1.5">
                  <Label htmlFor="admission-review-notes">Office Review Notes</Label>
                  <Textarea
                    id="admission-review-notes"
                    rows={3}
                    value={reviewNotes}
                    onChange={(e) => setReviewNotes(e.target.value)}
                    placeholder="Record verification remarks, interview score, or missing documents"
                  />
                </div>
              </div>

              <DialogFooter className="flex-wrap gap-2 sm:justify-between">
                <div className="flex flex-wrap items-center gap-2">
                  {selectedApp.status !== "admitted" && (
                    <>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={updatingStatus}
                        onClick={() => handleStatusUpdate(selectedApp, "reviewed")}
                      >
                        <Clock className="size-3.5" aria-hidden="true" />
                        <span>Mark reviewed</span>
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={updatingStatus}
                        onClick={() => handleStatusUpdate(selectedApp, "approved")}
                        className="text-[var(--badge-success-text)] border-[var(--badge-success-border)] hover:bg-[var(--badge-success-bg)]"
                      >
                        <CheckCircle2 className="size-3.5" aria-hidden="true" />
                        <span>Approve</span>
                      </Button>
                      <Button
                        type="button"
                        variant="danger-secondary"
                        size="sm"
                        disabled={updatingStatus}
                        onClick={() => handleStatusUpdate(selectedApp, "rejected")}
                      >
                        <XCircle className="size-3.5" aria-hidden="true" />
                        <span>Reject</span>
                      </Button>
                    </>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {selectedApp.status !== "admitted" && (
                    <Button
                      size="sm"
                      onClick={() => {
                        const target = selectedApp;
                        setSelectedApp(null);
                        openEnrollDialog(target);
                      }}
                    >
                      <UserPlus className="size-3.5 mr-1.5" />
                      Enroll as Student
                    </Button>
                  )}
                  <Button variant="ghost" size="sm" onClick={() => setSelectedApp(null)}>
                    Close
                  </Button>
                </div>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Attachment Preview Dialog */}
      <Dialog open={!!previewDoc} onOpenChange={(open) => !open && setPreviewDoc(null)}>
        <DialogContent className="max-w-4xl max-h-[90dvh] flex flex-col">
          {previewDoc && (
            <>
              <DialogHeader>
                <DialogTitle>{previewDoc.label}</DialogTitle>
                <DialogDescription>
                  Verified applicant attachment stored in institutional records.
                </DialogDescription>
              </DialogHeader>
              <div className="flex-1 min-h-[420px] rounded-lg border border-border overflow-hidden bg-surface-sunken flex items-center justify-center p-2">
                {previewDoc.isPdf ? (
                  <iframe
                    src={previewDoc.url}
                    title={previewDoc.label}
                    className="w-full h-[68dvh] border-0 rounded bg-white"
                  />
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={previewDoc.url}
                    alt={previewDoc.label}
                    className="max-h-[68dvh] w-auto object-contain rounded"
                  />
                )}
              </div>
              <DialogFooter>
                <Button variant="outline" size="sm" asChild>
                  <a href={previewDoc.url} target="_blank" rel="noopener noreferrer">
                    <ExternalLink className="size-3.5 mr-1.5" />
                    Open original
                  </a>
                </Button>
                <Button size="sm" onClick={() => setPreviewDoc(null)}>
                  Close
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* 1-Click Enroll Dialog */}
      <Dialog open={!!enrollTarget} onOpenChange={(open) => !open && setEnrollTarget(null)}>
        <DialogContent className="max-w-lg">
          {enrollTarget && (
            <>
              <DialogHeader>
                <DialogTitle>Enroll Applicant as Student</DialogTitle>
                <DialogDescription>
                  Create an active student record for {enrollTarget.student_name} ({enrollTarget.reference}).
                </DialogDescription>
              </DialogHeader>

              {enrolledStudentLink ? (
                <div className="py-6 text-center space-y-4">
                  <UserCheck className="size-10 text-emerald-600 dark:text-emerald-400 mx-auto" />
                  <div>
                    <p className="text-[16px] font-semibold text-foreground">
                      {enrolledStudentLink.name} is now enrolled
                    </p>
                    <p className="text-[13.5px] text-text-secondary mt-1">
                      The application status has been updated to Enrolled.
                    </p>
                  </div>
                  <div className="flex items-center justify-center gap-2 pt-2">
                    <Button asChild>
                      <Link href={`/students/${enrolledStudentLink.id}`}>Open Student Profile</Link>
                    </Button>
                    <Button variant="outline" onClick={() => setEnrollTarget(null)}>
                      Back to Admissions
                    </Button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleEnrollSubmit} className="space-y-4 py-1">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="enroll-class">Class</Label>
                      <Select
                        value={enrollClassId || undefined}
                        onValueChange={(cid) => {
                          setEnrollClassId(cid);
                          const firstSec = sections.find((s) => s.class_id === cid);
                          setEnrollSectionId(firstSec?.id ?? "");
                        }}
                      >
                        <SelectTrigger id="enroll-class" aria-label="Class">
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

                    <div className="space-y-1.5">
                      <Label htmlFor="enroll-section">Section</Label>
                      <Select
                        value={enrollSectionId || undefined}
                        onValueChange={setEnrollSectionId}
                        disabled={availableEnrollSections.length === 0}
                      >
                        <SelectTrigger id="enroll-section" aria-label="Section">
                          <SelectValue
                            placeholder={
                              availableEnrollSections.length === 0
                                ? "No sections available"
                                : "Select section"
                            }
                          />
                        </SelectTrigger>
                        <SelectContent>
                          {availableEnrollSections.map((s) => (
                            <SelectItem key={s.id} value={s.id}>
                              {s.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="enroll-roll">Assigned Roll Number</Label>
                      <Input
                        id="enroll-roll"
                        value={enrollRoll}
                        onChange={(e) => setEnrollRoll(e.target.value)}
                        placeholder="e.g. 12"
                        required
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="enroll-year">Academic Year</Label>
                      <Input
                        id="enroll-year"
                        value={enrollYear}
                        onChange={(e) => setEnrollYear(e.target.value)}
                        required
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="enroll-residence">Residence Type</Label>
                      <Select
                        value={enrollResidence}
                        onValueChange={(v) =>
                          setEnrollResidence(
                            v as "non_residential" | "residential" | "day_care"
                          )
                        }
                      >
                        <SelectTrigger id="enroll-residence" aria-label="Residence Type">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="non_residential">Non-Residential</SelectItem>
                          <SelectItem value="residential">Residential (Hostel)</SelectItem>
                          <SelectItem value="day_care">Day Care</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="flex items-end pb-2">
                      <div className="flex items-center gap-2.5">
                        <Checkbox
                          id="enroll-transport"
                          checked={enrollTransport}
                          onCheckedChange={(checked) => setEnrollTransport(checked === true)}
                        />
                        <Label htmlFor="enroll-transport" className="font-normal cursor-pointer">
                          Uses Madrasah Transport
                        </Label>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="enroll-notes">Enrollment Remarks (Optional)</Label>
                    <Input
                      id="enroll-notes"
                      value={enrollNotes}
                      onChange={(e) => setEnrollNotes(e.target.value)}
                      placeholder="Admission test result or special note"
                    />
                  </div>

                  <DialogFooter>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setEnrollTarget(null)}
                      disabled={enrolling}
                    >
                      Cancel
                    </Button>
                    <Button type="submit" disabled={enrolling}>
                      {enrolling && <Loader2 className="size-4 mr-1.5 animate-spin" />}
                      Confirm Enrollment
                    </Button>
                  </DialogFooter>
                </form>
              )}
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
