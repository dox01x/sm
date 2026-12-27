"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Loader2,
  Printer,
  Sparkles,
  Trophy,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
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
import { cn } from "@/lib/utils";
import { formatDhakaDate } from "@/lib/date-utils";
import {
  formatOrdinal,
  generateClassicCertificateHtml,
  isCertificatePortrait,
  type ClassicCertificateData,
} from "@/lib/print/templates/certificate-classic";
import { StudentCombobox } from "./student-combobox";
import { CertificateLivePreview } from "./certificate-live-preview";
import {
  CERT_META,
  CERT_TYPE_ORDER,
  DEFAULT_DEPARTMENTS,
  MERIT_PRESETS,
  type CertRow,
  type CertType,
  type ClearanceStatus,
  type DirectoryStudent,
  type InstitutionProfile,
  type StudentContextResponse,
  type StudentExamResultSummary,
} from "./types";

interface IssueCertificateStudioProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultType: CertType;
  students: DirectoryStudent[];
  institution: InstitutionProfile | null;
  canIssueRestricted: boolean;
  onIssued: (certificate: CertRow, openPrintAfter: boolean) => void;
}

const CONDUCT_OPTIONS = [
  "Exemplary and commendable",
  "Very good and disciplined",
  "Good and satisfactory",
];

const LEAVING_REASON_OPTIONS = [
  "Guardian's request",
  "Completed programme",
  "Family relocation",
  "Pursuing higher studies",
];

export function IssueCertificateStudio({
  open,
  onOpenChange,
  defaultType,
  students,
  institution,
  canIssueRestricted,
  onIssued,
}: IssueCertificateStudioProps) {
  const allowedTypes = useMemo(
    () => (canIssueRestricted ? CERT_TYPE_ORDER : (["MERIT"] as CertType[])),
    [canIssueRestricted]
  );

  const [certType, setCertType] = useState<CertType>(
    allowedTypes.includes(defaultType) ? defaultType : allowedTypes[0]
  );
  const [studentId, setStudentId] = useState("");
  const [contextLoading, setContextLoading] = useState(false);
  const [studentContext, setStudentContext] = useState<StudentContextResponse | null>(null);

  // Automated Merit fields
  const [selectedExamId, setSelectedExamId] = useState<string>("CUSTOM");
  const [meritPosition, setMeritPosition] = useState<string>("");
  const [gpa, setGpa] = useState<string>("");
  const [grade, setGrade] = useState<string>("");

  // Customizable content fields (blank = smart automated defaults)
  const [categoryTitle, setCategoryTitle] = useState("");
  const [highlightTitle, setHighlightTitle] = useState("");
  const [bodyText, setBodyText] = useState("");
  const [badgeLine1, setBadgeLine1] = useState("");
  const [badgeLine2, setBadgeLine2] = useState("");
  const [conduct, setConduct] = useState(CONDUCT_OPTIONS[0]);
  const [reasonForLeaving, setReasonForLeaving] = useState(LEAVING_REASON_OPTIONS[0]);
  const [duesCleared, setDuesCleared] = useState(true);
  const [leftSignatoryName, setLeftSignatoryName] = useState("");
  const [leftSignatoryTitle, setLeftSignatoryTitle] = useState("");
  const [rightSignatoryName, setRightSignatoryName] = useState("");
  const [rightSignatoryTitle, setRightSignatoryTitle] = useState("Principal");
  const [showCustomization, setShowCustomization] = useState(false);
  const [openPrintAfter, setOpenPrintAfter] = useState(true);

  const [checklist, setChecklist] = useState<
    Array<{ department: string; status: ClearanceStatus }>
  >(() => DEFAULT_DEPARTMENTS.map((d) => ({ department: d, status: "cleared" })));
  const [issuing, setIssuing] = useState(false);

  // Reset custom overrides cleanly when switching certificate type so text/badges don't bleed across types
  const handleSelectCertType = (nextType: CertType) => {
    if (nextType === certType) return;
    setCertType(nextType);
    setCategoryTitle("");
    setHighlightTitle("");
    setBodyText("");
    setBadgeLine1("");
    setBadgeLine2("");
    setLeftSignatoryTitle("");
  };

  // Clear student-specific custom wording when switching to another student
  const handleSelectStudent = (nextStudentId: string) => {
    setStudentId(nextStudentId);
    setCategoryTitle("");
    setHighlightTitle("");
    setBodyText("");
    setSelectedExamId("CUSTOM");
    setMeritPosition("");
    setGpa("");
    setGrade("");
  };
  const prevOpenRef = useRef(false);

  // Initialize default type & principal name only on dialog open transition (never mid-edit)
  useEffect(() => {
    const justOpened = open && !prevOpenRef.current;
    prevOpenRef.current = open;
    if (justOpened) {
      setCertType(allowedTypes.includes(defaultType) ? defaultType : allowedTypes[0]);
      if (!rightSignatoryName && institution?.principal_name) {
        setRightSignatoryName(institution.principal_name);
      }
    }
  }, [open, defaultType, allowedTypes, institution?.principal_name, rightSignatoryName]);

  // Keep certType within allowedTypes if permissions narrow
  useEffect(() => {
    if (!allowedTypes.includes(certType)) {
      setCertType(allowedTypes[0]);
    }
  }, [allowedTypes, certType]);

  // Fetch rich automated context whenever a student is selected
  useEffect(() => {
    if (!studentId) {
      setStudentContext(null);
      return;
    }

    let cancelled = false;
    setContextLoading(true);
    void (async () => {
      try {
        const res = await fetch(
          `/api/certificates/student-context?student_id=${encodeURIComponent(studentId)}`
        );
        const json = (await res.json()) as StudentContextResponse & { error?: string };
        if (cancelled) return;
        if (!res.ok || !json.success) {
          toast.error(json.error || "Failed to load student academic context");
          return;
        }
        setStudentContext(json);

        // Auto-sync dues clearance from live finance dues
        const hasPending = Boolean(json.dues?.has_pending_dues);
        setDuesCleared(!hasPending);
        setChecklist(
          DEFAULT_DEPARTMENTS.map((dept) => ({
            department: dept,
            status:
              dept === "Accounts / Fees"
                ? hasPending
                  ? "pending"
                  : "cleared"
                : "cleared",
          }))
        );

        // Auto-pick best passing exam result for Merit Certificate (skip failed exams)
        const firstPassing = json.exam_results.find(
          (r) => r.gpa > 0 && r.grade.trim().toUpperCase() !== "F"
        );
        if (firstPassing) {
          setSelectedExamId(firstPassing.exam_id);
          setMeritPosition(
            firstPassing.merit_position ? String(firstPassing.merit_position) : ""
          );
          setGpa(firstPassing.gpa > 0 ? firstPassing.gpa.toFixed(2) : "");
          setGrade(firstPassing.grade || "");
        } else {
          setSelectedExamId("CUSTOM");
          setMeritPosition("");
          setGpa("");
          setGrade("");
        }
      } catch {
        if (!cancelled) {
          toast.error("Could not load student context");
        }
      } finally {
        if (!cancelled) setContextLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [studentId]);

  const selectedStudentDirectory = useMemo(
    () => students.find((s) => s.id === studentId) ?? null,
    [students, studentId]
  );

  const selectedExamResult: StudentExamResultSummary | null = useMemo(() => {
    if (!studentContext || selectedExamId === "CUSTOM") return null;
    return studentContext.exam_results.find((r) => r.exam_id === selectedExamId) ?? null;
  }, [studentContext, selectedExamId]);

  const handleSelectExam = (examIdValue: string) => {
    setSelectedExamId(examIdValue);
    if (examIdValue === "CUSTOM") {
      setMeritPosition("");
      setGpa("");
      setGrade("");
      return;
    }
    const found = studentContext?.exam_results.find((r) => r.exam_id === examIdValue);
    if (found) {
      setMeritPosition(found.merit_position ? String(found.merit_position) : "");
      setGpa(found.gpa > 0 ? found.gpa.toFixed(2) : "");
      setGrade(found.grade || "");
      setCategoryTitle("");
      setHighlightTitle("");
      setBodyText("");
    }
  };

  const applyMeritPreset = (presetId: string) => {
    const preset = MERIT_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setSelectedExamId("CUSTOM");
    setCategoryTitle(preset.category);
    setHighlightTitle(preset.highlight);
    setBadgeLine1(preset.badgeLine1);
    setBadgeLine2(preset.badgeLine2);
  };

  const duplicateActiveCert = useMemo(() => {
    if (!studentContext) return null;
    return (
      studentContext.existing_certificates.find(
        (c) => c.certificate_type === certType && !c.revoked_at
      ) ?? null
    );
  }, [studentContext, certType]);

  const hasPendingClearance =
    certType === "CLEARANCE" && checklist.some((c) => c.status === "pending");

  // Live preview HTML constructed dynamically from current form state
  const livePreviewHtml = useMemo(() => {
    const stu = studentContext?.student;
    const dir = selectedStudentDirectory;
    const year =
      stu?.academic_year ||
      dir?.academic_year ||
      institution?.current_academic_year ||
      String(new Date().getFullYear());

    const parsedPos = Number.parseInt(meritPosition, 10);
    const parsedGpa = Number.parseFloat(gpa);

    const previewData: ClassicCertificateData = {
      serialNumber: `${certType === "CLEARANCE" ? "CLR" : certType === "MIGRATION" ? "MIG" : certType === "TESTIMONIAL" ? "TEST" : certType === "CHARACTER" ? "CHAR" : certType}-${year}-PREVIEW`,
      certificateType: certType,
      issuedDate: formatDhakaDate(new Date(), {
        day: "2-digit",
        month: "short",
        year: "numeric",
      }),
      student: {
        name: stu?.name || dir?.name || "Student Full Name",
        studentId: stu?.student_id || dir?.student_id || null,
        gender: stu?.gender || dir?.gender || null,
        fatherName: stu?.father_name || dir?.father_name || "Father's Name",
        motherName: stu?.mother_name || dir?.mother_name || "Mother's Name",
        dateOfBirth: stu?.date_of_birth || null,
        address: stu?.address || null,
        roll: stu?.roll || dir?.roll || "01",
        className: stu?.class_name || dir?.class_name || "Class 10",
        sectionName: stu?.section_name || dir?.section_name || null,
        academicYear: year,
      },
      institution: {
        name: institution?.name || "Basurhat Model Madrasah",
        address: institution?.address || "",
        establishedYear: institution?.established_year || "2012",
        principalName: institution?.principal_name || "",
        logoUrl: institution?.logo_url || "",
        eiin: institution?.eiin || "",
      },
      details: {
        categoryTitle: categoryTitle || null,
        highlightTitle: highlightTitle || null,
        bodyText: bodyText || null,
        badgeLine1: badgeLine1 || null,
        badgeLine2: badgeLine2 || null,
        examName: selectedExamResult?.exam_name || null,
        meritPosition: Number.isFinite(parsedPos) && parsedPos > 0 ? parsedPos : null,
        gpa: Number.isFinite(parsedGpa) && parsedGpa > 0 ? parsedGpa : null,
        grade: grade || null,
        conduct,
        reasonForLeaving,
        duesCleared,
        leftSignatoryName: leftSignatoryName || null,
        leftSignatoryTitle: leftSignatoryTitle || null,
        rightSignatoryName: rightSignatoryName || institution?.principal_name || null,
        rightSignatoryTitle: rightSignatoryTitle || "Principal",
      },
      clearanceChecklist: certType === "CLEARANCE" ? checklist : null,
    };

    return generateClassicCertificateHtml(previewData, { previewMode: true });
  }, [
    studentContext,
    selectedStudentDirectory,
    institution,
    certType,
    meritPosition,
    gpa,
    grade,
    categoryTitle,
    highlightTitle,
    bodyText,
    badgeLine1,
    badgeLine2,
    selectedExamResult,
    conduct,
    reasonForLeaving,
    duesCleared,
    leftSignatoryName,
    leftSignatoryTitle,
    rightSignatoryName,
    rightSignatoryTitle,
    checklist,
  ]);

  const resetForm = () => {
    setStudentId("");
    setStudentContext(null);
    setSelectedExamId("CUSTOM");
    setMeritPosition("");
    setGpa("");
    setGrade("");
    setCategoryTitle("");
    setHighlightTitle("");
    setBodyText("");
    setBadgeLine1("");
    setBadgeLine2("");
    setLeftSignatoryName("");
    setLeftSignatoryTitle("");
    setShowCustomization(false);
    setChecklist(DEFAULT_DEPARTMENTS.map((d) => ({ department: d, status: "cleared" })));
  };

  const handleIssue = async () => {
    if (!studentId) {
      toast.error("Please search and select a student first.");
      return;
    }
    if (hasPendingClearance) {
      toast.error("Resolve all Pending departmental clearances before issuing.");
      return;
    }

    const parsedPos = Number.parseInt(meritPosition, 10);
    const parsedGpa = Number.parseFloat(gpa);

    setIssuing(true);
    try {
      const res = await fetch("/api/certificates/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          certificate_type: certType,
          student_id: studentId,
          academic_year:
            studentContext?.student.academic_year ||
            institution?.current_academic_year ||
            String(new Date().getFullYear()),
          remarks: bodyText.trim() || undefined,
          clearance_checklist: certType === "CLEARANCE" ? checklist : undefined,
          details: {
            category_title: categoryTitle.trim() || undefined,
            highlight_title: highlightTitle.trim() || undefined,
            body_text: bodyText.trim() || undefined,
            badge_line_1: badgeLine1.trim() || undefined,
            badge_line_2: badgeLine2.trim() || undefined,
            exam_id: selectedExamResult?.exam_id ?? null,
            exam_name: selectedExamResult?.exam_name || undefined,
            merit_position: Number.isFinite(parsedPos) && parsedPos > 0 ? parsedPos : null,
            gpa: Number.isFinite(parsedGpa) && parsedGpa > 0 ? parsedGpa : null,
            grade: grade.trim() || undefined,
            total_marks: selectedExamResult?.total_marks ?? null,
            total_full_marks: selectedExamResult?.total_full_marks ?? null,
            conduct,
            reason_for_leaving: reasonForLeaving,
            dues_cleared: duesCleared,
            left_signatory_name: leftSignatoryName.trim() || undefined,
            left_signatory_title: leftSignatoryTitle.trim() || undefined,
            right_signatory_name:
              rightSignatoryName.trim() || institution?.principal_name || undefined,
            right_signatory_title: rightSignatoryTitle.trim() || "Principal",
          },
        }),
      });
      const json = (await res.json()) as {
        success?: boolean;
        certificate?: CertRow;
        error?: string;
      };
      if (!res.ok || !json.success || !json.certificate) {
        throw new Error(json.error || "Failed to issue certificate");
      }

      toast.success(
        `${CERT_META[certType].label} issued (${json.certificate.serial_number})`
      );
      const issuedCert = json.certificate;
      resetForm();
      onOpenChange(false);
      onIssued(issuedCert, openPrintAfter);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to issue certificate");
    } finally {
      setIssuing(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[96vw] max-w-6xl sm:max-w-6xl max-h-[92dvh] flex flex-col p-0 gap-0 overflow-hidden">
        <DialogHeader className="px-5 sm:px-6 py-4 border-b border-border bg-card shrink-0">
          <DialogTitle className="text-lg font-semibold flex items-center gap-2">
            <Award className="size-5 text-primary" strokeWidth={1.75} />
            <span>Issue official certificate</span>
          </DialogTitle>
          <DialogDescription className="text-[13.5px]">
            Select a certificate type and student. Academic details, QR verification, and serial numbers populate automatically.
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
          {/* Left Pane: Smart Automated Form */}
          <div className="lg:col-span-5 overflow-y-auto p-5 sm:p-6 space-y-5 border-b lg:border-b-0 lg:border-r border-border bg-card">
            {/* 1. Certificate Type Grid */}
            <div className="space-y-2">
              <Label className="text-[13px] font-semibold text-foreground">
                Certificate type
              </Label>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 gap-2">
                {allowedTypes.map((typeKey) => {
                  const meta = CERT_META[typeKey];
                  const active = certType === typeKey;
                  return (
                    <button
                      key={typeKey}
                      type="button"
                      onClick={() => handleSelectCertType(typeKey)}
                      className={cn(
                        "rounded-lg border px-3 py-2.5 text-left transition-colors",
                        active
                          ? "border-primary bg-[var(--primary-pale)] dark:bg-[var(--accent)] text-foreground ring-1 ring-inset ring-primary/30"
                          : "border-border-strong bg-background hover:border-primary/50 text-text-secondary hover:text-foreground"
                      )}
                    >
                      <div className="text-[13.5px] font-semibold text-foreground flex items-center justify-between gap-1">
                        <span>{meta.shortLabel}</span>
                        {typeKey === "MERIT" && (
                          <Trophy className="size-3.5 text-primary shrink-0" strokeWidth={1.75} />
                        )}
                      </div>
                      <div className="text-[11.5px] text-text-muted mt-0.5 line-clamp-1">
                        {meta.description}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 2. Searchable Student Picker */}
            <div className="space-y-2">
              <Label className="text-[13px] font-semibold text-foreground">
                Select student
              </Label>
              <StudentCombobox
                students={students}
                value={studentId}
                onChange={handleSelectStudent}
              />

              {contextLoading && (
                <div className="flex items-center gap-2 text-xs text-text-muted pt-1">
                  <Loader2 className="size-3.5 animate-spin text-primary" />
                  <span>Loading student profile, exam results, and fee clearance...</span>
                </div>
              )}

              {studentContext && !contextLoading && (
                <div className="rounded-xl border border-border bg-surface-sunken/60 p-3 space-y-2 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-foreground">
                      {studentContext.student.name}
                    </span>
                    <Badge
                      variant={
                        studentContext.dues.has_pending_dues ? "warning" : "success"
                      }
                    >
                      {studentContext.dues.status_label}
                    </Badge>
                  </div>
                  <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-text-secondary">
                    <span className="truncate">
                      Father: {studentContext.student.father_name || "Not recorded"}
                    </span>
                    <span className="truncate">
                      Mother: {studentContext.student.mother_name || "Not recorded"}
                    </span>
                    <span className="tabular-nums">
                      Class: {studentContext.student.class_name || "—"}
                      {studentContext.student.section_name
                        ? ` (${studentContext.student.section_name})`
                        : ""}
                    </span>
                    <span className="tabular-nums">
                      Roll: {studentContext.student.roll || "—"}
                    </span>
                  </div>
                  {duplicateActiveCert && (
                    <div className="flex items-start gap-2 rounded-lg border border-[var(--warning-border)] bg-[var(--warning-bg)] text-[var(--warning-text)] p-2 mt-1">
                      <AlertTriangle className="size-3.5 shrink-0 mt-0.5" />
                      <span>
                        An active {CERT_META[certType].shortLabel} (
                        <strong className="font-mono">
                          {duplicateActiveCert.serial_number}
                        </strong>
                        ) was already issued for this student.
                      </span>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* 3. Type-Specific Automation Controls */}
            {certType === "MERIT" && (
              <div className="space-y-3 rounded-xl border border-border bg-background p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[13px] font-semibold text-foreground flex items-center gap-1.5">
                    <Sparkles className="size-3.5 text-primary" />
                    Merit achievement details
                  </span>
                  {studentContext && studentContext.exam_results.length > 0 && (
                    <span className="text-[11.5px] text-text-muted tabular-nums">
                      {studentContext.exam_results.length} exam record
                      {studentContext.exam_results.length === 1 ? "" : "s"} found
                    </span>
                  )}
                </div>

                {studentContext && studentContext.exam_results.length > 0 && (
                  <div className="space-y-1.5">
                    <Label htmlFor="merit-exam-select" className="text-xs text-text-secondary">
                      Auto-fill from examination result
                    </Label>
                    <Select value={selectedExamId} onValueChange={handleSelectExam}>
                      <SelectTrigger
                        id="merit-exam-select"
                        className="h-9 rounded-lg border-border-strong bg-card text-sm"
                      >
                        <SelectValue placeholder="Choose examination" />
                      </SelectTrigger>
                      <SelectContent>
                        {studentContext.exam_results.map((r) => {
                          const failed =
                            r.gpa <= 0 || r.grade.trim().toUpperCase() === "F";
                          return (
                            <SelectItem key={r.exam_id} value={r.exam_id}>
                              {r.exam_name} — GPA {r.gpa.toFixed(2)} (
                              {failed ? "Failed" : r.grade || "Pass"})
                              {!failed && r.merit_position
                                ? ` · ${formatOrdinal(r.merit_position)} Place`
                                : ""}
                            </SelectItem>
                          );
                        })}
                        <SelectItem value="CUSTOM">
                          Custom / Non-examination merit award
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                )}

                <div className="grid grid-cols-3 gap-2">
                  <div className="space-y-1">
                    <Label htmlFor="merit-rank" className="text-xs text-text-secondary">
                      Merit rank
                    </Label>
                    <Input
                      id="merit-rank"
                      type="number"
                      min={1}
                      value={meritPosition}
                      onChange={(e) => setMeritPosition(e.target.value)}
                      placeholder="e.g. 1"
                      className="h-9 rounded-lg border-border-strong bg-card text-sm tabular-nums"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="merit-gpa" className="text-xs text-text-secondary">
                      GPA
                    </Label>
                    <Input
                      id="merit-gpa"
                      type="number"
                      step="0.01"
                      min={0}
                      max={5}
                      value={gpa}
                      onChange={(e) => setGpa(e.target.value)}
                      placeholder="5.00"
                      className="h-9 rounded-lg border-border-strong bg-card text-sm tabular-nums"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="merit-grade" className="text-xs text-text-secondary">
                      Grade
                    </Label>
                    <Input
                      id="merit-grade"
                      value={grade}
                      onChange={(e) => setGrade(e.target.value)}
                      placeholder="A+"
                      className="h-9 rounded-lg border-border-strong bg-card text-sm"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <span className="text-xs text-text-muted block">Quick award presets</span>
                  <div className="flex flex-wrap gap-1.5">
                    {MERIT_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => applyMeritPreset(preset.id)}
                        className="px-2.5 py-1 rounded-md border border-border-strong bg-card text-xs font-medium text-text-secondary hover:border-primary hover:text-foreground transition-colors"
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {certType === "CLEARANCE" && (
              <div className="space-y-2.5 rounded-xl border border-border bg-background p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[13px] font-semibold text-foreground">
                    Departmental clearance checklist
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setChecklist((prev) =>
                        prev.map((row) => ({ ...row, status: "cleared" }))
                      )
                    }
                    className="text-xs font-medium text-[var(--link)] hover:underline"
                  >
                    Mark all cleared
                  </button>
                </div>
                {checklist.map((item, idx) => (
                  <div
                    key={item.department}
                    className="flex items-center justify-between gap-3"
                  >
                    <span className="text-sm text-foreground">{item.department}</span>
                    <Select
                      value={item.status}
                      onValueChange={(v) =>
                        setChecklist((prev) =>
                          prev.map((row, i) =>
                            i === idx
                              ? { ...row, status: v as ClearanceStatus }
                              : row
                          )
                        )
                      }
                    >
                      <SelectTrigger className="w-40 h-8 rounded-lg border-border-strong bg-card">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="cleared">Cleared</SelectItem>
                        <SelectItem value="pending">Pending</SelectItem>
                        <SelectItem value="not_applicable">Not applicable</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                ))}
                {hasPendingClearance && (
                  <p className="text-xs text-[var(--danger-text)] font-medium pt-1">
                    Issuance is blocked while any department remains Pending.
                  </p>
                )}
              </div>
            )}

            {(certType === "TC" || certType === "MIGRATION") && (
              <div className="space-y-3 rounded-xl border border-border bg-background p-3.5">
                <div className="space-y-1.5">
                  <Label htmlFor="tc-reason" className="text-xs text-text-secondary">
                    Reason for leaving / migration
                  </Label>
                  <Select value={reasonForLeaving} onValueChange={setReasonForLeaving}>
                    <SelectTrigger
                      id="tc-reason"
                      className="h-9 rounded-lg border-border-strong bg-card text-sm"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {LEAVING_REASON_OPTIONS.map((r) => (
                        <SelectItem key={r} value={r}>
                          {r}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <label className="flex items-center gap-2 text-sm text-foreground cursor-pointer">
                  <Checkbox
                    checked={duesCleared}
                    onCheckedChange={(checked) => setDuesCleared(checked === true)}
                  />
                  <span>All institutional fees &amp; dues cleared</span>
                </label>
              </div>
            )}

            {(certType === "TESTIMONIAL" ||
              certType === "CHARACTER" ||
              certType === "TC") && (
              <div className="space-y-1.5">
                <Label htmlFor="cert-conduct" className="text-[13px] font-semibold">
                  Conduct &amp; moral character
                </Label>
                <Select value={conduct} onValueChange={setConduct}>
                  <SelectTrigger
                    id="cert-conduct"
                    className="h-9 rounded-lg border-border-strong bg-background text-sm"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CONDUCT_OPTIONS.map((opt) => (
                      <SelectItem key={opt} value={opt}>
                        {opt}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            {/* 4. Optional Wording & Signatory Customization */}
            <div className="rounded-xl border border-border overflow-hidden">
              <button
                type="button"
                onClick={() => setShowCustomization((v) => !v)}
                className="w-full flex items-center justify-between px-3.5 py-2.5 bg-surface-sunken/50 text-[13px] font-semibold text-foreground hover:bg-surface-sunken transition-colors"
              >
                <span>Customize text, seal &amp; signatories</span>
                {showCustomization ? (
                  <ChevronUp className="size-4 text-text-muted" />
                ) : (
                  <ChevronDown className="size-4 text-text-muted" />
                )}
              </button>

              {showCustomization && (
                <div className="p-3.5 space-y-3 bg-background border-t border-border">
                  <div className="flex items-center justify-between">
                    <span className="text-[11.5px] text-text-muted">
                      Leave any field blank to use automated defaults
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setCategoryTitle("");
                        setHighlightTitle("");
                        setBodyText("");
                        setBadgeLine1("");
                        setBadgeLine2("");
                        setLeftSignatoryName("");
                        setLeftSignatoryTitle("");
                        setRightSignatoryName(institution?.principal_name || "");
                        setRightSignatoryTitle("Principal");
                      }}
                      className="text-xs font-medium text-[var(--link)] hover:underline"
                    >
                      Reset to auto
                    </button>
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="cert-category" className="text-xs text-text-secondary">
                      Category / subtitle line
                    </Label>
                    <Input
                      id="cert-category"
                      value={categoryTitle}
                      onChange={(e) => setCategoryTitle(e.target.value)}
                      placeholder="Auto-generated if left blank"
                      className="h-9 rounded-lg border-border-strong bg-card text-sm"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="cert-highlight" className="text-xs text-text-secondary">
                      Achievement / highlight heading
                    </Label>
                    <Input
                      id="cert-highlight"
                      value={highlightTitle}
                      onChange={(e) => setHighlightTitle(e.target.value)}
                      placeholder="Auto-generated if left blank"
                      className="h-9 rounded-lg border-border-strong bg-card text-sm"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="cert-body" className="text-xs text-text-secondary">
                      Certificate statement paragraph
                    </Label>
                    <Textarea
                      id="cert-body"
                      rows={3}
                      value={bodyText}
                      onChange={(e) => setBodyText(e.target.value)}
                      placeholder="Leave blank to use the automated institutional statement"
                      className="rounded-lg border-border-strong bg-card text-sm"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <Label htmlFor="seal-l1" className="text-xs text-text-secondary">
                        Gold seal line 1
                      </Label>
                      <Input
                        id="seal-l1"
                        value={badgeLine1}
                        onChange={(e) => setBadgeLine1(e.target.value)}
                        placeholder="MERIT"
                        className="h-9 rounded-lg border-border-strong bg-card text-sm"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="seal-l2" className="text-xs text-text-secondary">
                        Gold seal line 2
                      </Label>
                      <Input
                        id="seal-l2"
                        value={badgeLine2}
                        onChange={(e) => setBadgeLine2(e.target.value)}
                        placeholder="EXCELLENCE"
                        className="h-9 rounded-lg border-border-strong bg-card text-sm"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2 pt-1 border-t border-border">
                    <div className="space-y-1">
                      <Label htmlFor="left-sig-name" className="text-xs text-text-secondary">
                        Left signatory name
                      </Label>
                      <Input
                        id="left-sig-name"
                        value={leftSignatoryName}
                        onChange={(e) => setLeftSignatoryName(e.target.value)}
                        placeholder="Optional name"
                        className="h-9 rounded-lg border-border-strong bg-card text-sm"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="left-sig-title" className="text-xs text-text-secondary">
                        Left signatory title
                      </Label>
                      <Input
                        id="left-sig-title"
                        value={leftSignatoryTitle}
                        onChange={(e) => setLeftSignatoryTitle(e.target.value)}
                        placeholder="Controller / Class Teacher"
                        className="h-9 rounded-lg border-border-strong bg-card text-sm"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="right-sig-name" className="text-xs text-text-secondary">
                        Right signatory name
                      </Label>
                      <Input
                        id="right-sig-name"
                        value={rightSignatoryName}
                        onChange={(e) => setRightSignatoryName(e.target.value)}
                        placeholder="Principal's name"
                        className="h-9 rounded-lg border-border-strong bg-card text-sm"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="right-sig-title" className="text-xs text-text-secondary">
                        Right signatory title
                      </Label>
                      <Input
                        id="right-sig-title"
                        value={rightSignatoryTitle}
                        onChange={(e) => setRightSignatoryTitle(e.target.value)}
                        placeholder="Principal"
                        className="h-9 rounded-lg border-border-strong bg-card text-sm"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>

            <label className="flex items-center gap-2.5 text-sm text-foreground cursor-pointer pt-1">
              <Checkbox
                checked={openPrintAfter}
                onCheckedChange={(checked) => setOpenPrintAfter(checked === true)}
              />
              <span>Open print preview immediately after issuing</span>
            </label>
          </div>

          {/* Right Pane: Real-Time Live Preview */}
          <div className="lg:col-span-7 overflow-y-auto p-5 sm:p-6 bg-surface-sunken flex flex-col justify-center gap-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-text-secondary">
                <CheckCircle2 className="size-4 text-[var(--success-text)]" />
                <span>
                  {isCertificatePortrait(certType)
                    ? "Live A4 portrait preview"
                    : "Live A4 landscape preview"}
                </span>
              </div>
              <span className="text-xs text-text-muted">
                Exact print layout · QR code auto-generated on issue
              </span>
            </div>

            <CertificateLivePreview
              html={livePreviewHtml}
              orientation={isCertificatePortrait(certType) ? "portrait" : "landscape"}
              title={`Preview — ${CERT_META[certType].label}`}
            />

            <p className="text-xs text-text-muted text-center">
              Every issued certificate stores an immutable JSON snapshot and registers a public QR verification serial.
            </p>
          </div>
        </div>

        <DialogFooter className="px-5 sm:px-6 py-3.5 border-t border-border bg-card shrink-0">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            className="h-10 rounded-lg border-border-strong"
          >
            Cancel
          </Button>
          <Button
            type="button"
            onClick={handleIssue}
            disabled={issuing || contextLoading || !studentId || hasPendingClearance}
            className="h-10 rounded-lg gap-1.5 font-semibold"
          >
            {issuing ? (
              <>
                <Loader2 className="size-4 animate-spin" />
                <span>Issuing...</span>
              </>
            ) : (
              <>
                <Printer className="size-4" />
                <span>
                  {openPrintAfter
                    ? `Issue & print ${CERT_META[certType].shortLabel}`
                    : `Issue ${CERT_META[certType].shortLabel}`}
                </span>
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
