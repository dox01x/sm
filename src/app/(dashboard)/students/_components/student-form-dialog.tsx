"use client";

import { useEffect, useRef, useState, type FormEvent, type RefObject } from "react";
import type { Class, Section, Student } from "@/lib/database.types";
import {
  ADMISSION_BLOOD_GROUPS,
  ADMISSION_GENDERS,
  ADMISSION_PROGRAMMES,
  ADMISSION_QUOTAS,
  ADMISSION_RELIGIONS,
  ADMISSION_SHIFTS,
  getTodayDhakaIso,
} from "@/lib/admission";
import {
  STUDENT_STATUSES,
  STUDENT_STATUS_META,
  type StudentStatus,
} from "@/lib/students/status";
import {
  createEmptyStudentForm,
  inferGenderFromSectionName,
  inferProgrammeFromClassName,
  type StudentFormValues,
} from "./student-form-helpers";
export {
  createEmptyStudentForm,
  inferGenderFromSectionName,
  inferProgrammeFromClassName,
  type StudentFormValues,
};
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DatePicker } from "@/components/ui/date-picker";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Building2,
  Bus,
  Clock,
  FileText,
  Home,
  School,
  Trash2,
  Upload,
} from "lucide-react";

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.round(kb)} KB`;
  return `${(kb / 1024).toFixed(1)} MB`;
}

function RequiredStar() {
  return (
    <span className="ml-0.5 text-[var(--danger-text)]" aria-hidden="true">
      *
    </span>
  );
}

interface AttachmentFieldProps {
  id: string;
  name: string;
  label: string;
  required?: boolean;
  accept: string;
  helperText: string;
  file: File | null;
  previewUrl?: string | null;
  existingLabel?: string | null;
  error?: string;
  onFileChange: (file: File | null) => void;
}

function AttachmentField({
  id,
  name,
  label,
  required = false,
  accept,
  helperText,
  file,
  previewUrl,
  existingLabel,
  error,
  onFileChange,
}: AttachmentFieldProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="font-semibold">
        {label}
        {required ? (
          <RequiredStar />
        ) : (
          <span className="ml-1 font-normal text-text-muted">(optional)</span>
        )}
      </Label>

      <div
        className={cn(
          "rounded-xl border border-dashed bg-background/70 p-3.5 transition-colors focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/20",
          error ? "border-[var(--danger-border)]" : "border-border-strong"
        )}
      >
        <input
          ref={inputRef}
          id={id}
          name={name}
          type="file"
          accept={accept}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-error` : `${id}-hint`}
          onChange={(e) => {
            const chosen = e.target.files?.[0] ?? null;
            onFileChange(chosen);
          }}
          className="sr-only"
        />

        {file ? (
          <div className="flex items-center gap-3.5">
            {previewUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={previewUrl}
                alt="Selected student photograph preview"
                className="size-14 shrink-0 rounded-lg border border-border object-cover bg-card"
              />
            ) : (
              <span className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-[var(--accent)] text-[var(--accent-foreground)]">
                <FileText className="size-5" strokeWidth={1.75} />
              </span>
            )}
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13.5px] font-semibold text-foreground">
                {file.name}
              </p>
              <p className="text-[13px] text-text-muted tabular-nums">
                {formatFileSize(file.size)}
              </p>
              <div className="mt-1.5 flex flex-wrap items-center gap-3">
                <label
                  htmlFor={id}
                  className="inline-flex cursor-pointer items-center text-[13px] font-semibold text-[var(--link)] hover:underline"
                >
                  Change file
                </label>
                <button
                  type="button"
                  onClick={() => {
                    if (inputRef.current) inputRef.current.value = "";
                    onFileChange(null);
                  }}
                  className="inline-flex cursor-pointer items-center gap-1 text-[13px] font-medium text-text-secondary hover:text-[var(--danger-text)]"
                >
                  <Trash2 className="size-3.5" />
                  <span>Remove</span>
                </button>
              </div>
            </div>
          </div>
        ) : (
          <label
            htmlFor={id}
            className="flex cursor-pointer items-center gap-3"
          >
            {previewUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={previewUrl}
                alt="Current student photograph"
                className="size-12 shrink-0 rounded-lg border border-border object-cover bg-card"
              />
            ) : (
              <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-[var(--accent)] text-[var(--accent-foreground)]">
                <Upload className="size-4" strokeWidth={1.75} />
              </span>
            )}
            <span className="min-w-0 flex-1">
              <span className="block text-[13.5px] font-semibold text-foreground">
                {existingLabel || "Choose file"}
              </span>
              <span
                id={`${id}-hint`}
                className="block text-[13px] text-text-muted"
              >
                {helperText}
              </span>
            </span>
          </label>
        )}
      </div>

      {error && (
        <p
          id={`${id}-error`}
          role="alert"
          className="text-[13px] text-[var(--danger-text)] font-medium"
        >
          {error}
        </p>
      )}
    </div>
  );
}

interface StudentFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingStudent: Student | null;
  classes: Class[];
  allSections: Section[];
  selectedClassId: string;
  academicYear: string;
  formClassId: string;
  setFormClassId: (id: string) => void;
  formSectionId: string;
  setFormSectionId: (id: string) => void;
  form: StudentFormValues;
  setForm: React.Dispatch<React.SetStateAction<StudentFormValues>>;
  studentPhoto: File | null;
  setStudentPhoto: (file: File | null) => void;
  birthCertFile: File | null;
  setBirthCertFile: (file: File | null) => void;
  otherDocFile: File | null;
  setOtherDocFile: (file: File | null) => void;
  clientErrors: Record<string, string>;
  clearFieldError: (key: string) => void;
  rollInputRef: RefObject<HTMLInputElement | null>;
  rollManualEditRef: React.MutableRefObject<boolean>;
  getNextSuggestedRoll: (sectionId: string) => string;
  formAction: (payload: FormData) => void;
  onSubmit: (e: FormEvent<HTMLFormElement>) => void;
  savePending: boolean;
}

export function StudentFormDialog({
  open,
  onOpenChange,
  editingStudent,
  classes,
  allSections,
  selectedClassId,
  academicYear,
  formClassId,
  setFormClassId,
  formSectionId,
  setFormSectionId,
  form,
  setForm,
  studentPhoto,
  setStudentPhoto,
  birthCertFile,
  setBirthCertFile,
  otherDocFile,
  setOtherDocFile,
  clientErrors,
  clearFieldError,
  rollInputRef,
  rollManualEditRef,
  getNextSuggestedRoll,
  formAction,
  onSubmit,
  savePending,
}: StudentFormDialogProps) {
  const modalSections = allSections.filter((s) => s.class_id === formClassId);
  const fieldError = (key: string): string | undefined => clientErrors[key];
  const todayDhaka = getTodayDhakaIso();

  const [sameAsPresent, setSameAsPresent] = useState(false);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setSameAsPresent(false);
      return;
    }
    if (
      editingStudent &&
      form.address.trim() &&
      form.permanent_address.trim() === form.address.trim()
    ) {
      setSameAsPresent(true);
    }
  }, [open, editingStudent, form.address, form.permanent_address]);

  useEffect(() => {
    if (!studentPhoto) {
      setPhotoPreviewUrl(editingStudent?.photo_url || null);
      return;
    }
    const url = URL.createObjectURL(studentPhoto);
    setPhotoPreviewUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [studentPhoto, editingStudent?.photo_url]);

  const sessionOptions = Array.from(
    new Set([
      academicYear,
      /^\d{4}$/.test(academicYear)
        ? String(Number.parseInt(academicYear, 10) + 1)
        : String(Number.parseInt(todayDhaka.slice(0, 4), 10) + 1),
      ...(form.academic_year ? [form.academic_year] : []),
    ])
  ).filter(Boolean);

  const isCreateMode = !editingStudent;
  const req = isCreateMode;
  const hasOtherQuota = form.quotas.includes("Other");

  const inputClass =
    "h-11 sm:h-10 rounded-lg border-border-strong bg-background text-base md:text-sm";
  const textareaClass =
    "w-full min-w-0 rounded-lg border border-border-strong bg-background px-3.5 py-2.5 text-base md:text-sm text-foreground placeholder:text-text-muted outline-none focus:border-primary focus-visible:ring-2 focus-visible:ring-primary/20 disabled:cursor-not-allowed disabled:opacity-50 read-only:bg-surface-sunken";
  const selectTriggerClass =
    "w-full h-11 sm:h-10 rounded-lg border-border-strong bg-background text-[14px]";

  const toggleSameAddress = (checked: boolean) => {
    setSameAsPresent(checked);
    if (checked) {
      clearFieldError("permanent_address");
      setForm((prev) => ({
        ...prev,
        permanent_address: prev.address,
      }));
    }
  };

  const toggleQuota = (quota: string, checked: boolean) => {
    setForm((prev) => {
      const exists = prev.quotas.includes(quota);
      const nextQuotas = checked
        ? exists
          ? prev.quotas
          : [...prev.quotas, quota]
        : prev.quotas.filter((q) => q !== quota);
      return {
        ...prev,
        quotas: nextQuotas,
        other_quota_name:
          quota === "Other" && !checked ? "" : prev.other_quota_name,
      };
    });
    if (quota === "Other" && !checked) {
      clearFieldError("other_quota_name");
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        onOpenAutoFocus={(e) => {
          if (!editingStudent && rollInputRef.current) {
            e.preventDefault();
            rollInputRef.current.focus();
          }
        }}
        className="w-[95vw] sm:max-w-2xl md:max-w-3xl lg:max-w-4xl max-h-[92vh] flex flex-col overflow-hidden p-0 gap-0"
      >
        <DialogHeader className="shrink-0 px-5 sm:px-6 py-4 border-b border-border bg-card pr-12">
          <DialogTitle className="text-[18px] font-semibold text-foreground">
            {editingStudent ? "Edit student profile" : "Register new student"}
          </DialogTitle>
          <DialogDescription className="text-[13.5px] text-text-muted">
            {editingStudent
              ? "Update placement, personal, guardian, residence, quota, and document records."
              : "Complete all admission details, placement, guardian contacts, and attachments."}
          </DialogDescription>
        </DialogHeader>

        <form
          noValidate
          action={formAction}
          onSubmit={onSubmit}
          className="flex flex-col flex-1 min-h-0"
        >
          <input type="hidden" name="class_id" value={formClassId} />
          <input type="hidden" name="section_id" value={formSectionId} />
          <input type="hidden" name="id" value={editingStudent?.id ?? ""} />
          {form.quotas.map((q) => (
            <input key={q} type="hidden" name="quotas" value={q} />
          ))}

          <div className="flex-1 overflow-y-auto thin-scrollbar px-5 sm:px-6 py-5 space-y-7">
            {/* 1. Placement & Academic Information */}
            <section className="space-y-4">
              <h3 className="text-[13px] font-semibold text-text-muted pb-2 border-b border-border">
                Placement &amp; academic information
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                <div className="space-y-1.5">
                  <Label htmlFor="student-modal-class" className="font-semibold">
                    Class
                    <RequiredStar />
                  </Label>
                  <Select
                    value={formClassId}
                    onValueChange={(nextClassId) => {
                      setFormClassId(nextClassId);
                      const chosenClass = classes.find(
                        (c) => c.id === nextClassId
                      );
                      const nextSections = allSections.filter(
                        (s) => s.class_id === nextClassId
                      );
                      const nextSec = nextSections[0];
                      const nextSecId = nextSec?.id ?? "";
                      setFormSectionId(nextSecId);
                      const inferredProg = inferProgrammeFromClassName(
                        chosenClass?.name
                      );
                      setForm((prev) => ({
                        ...prev,
                        programme: inferredProg || prev.programme,
                        gender:
                          !editingStudent &&
                          inferGenderFromSectionName(nextSec?.name)
                            ? inferGenderFromSectionName(nextSec?.name)
                            : prev.gender,
                      }));
                    }}
                  >
                    <SelectTrigger
                      id="student-modal-class"
                      className={selectTriggerClass}
                    >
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
                    <Label
                      htmlFor="student-modal-section"
                      className="font-semibold"
                    >
                      Section
                      <RequiredStar />
                    </Label>
                    <Select
                      value={formSectionId}
                      onValueChange={(v) => {
                        setFormSectionId(v);
                        const chosenSection = modalSections.find(
                          (s) => s.id === v
                        );
                        const inferred = inferGenderFromSectionName(
                          chosenSection?.name
                        );
                        setForm((prev) => ({
                          ...prev,
                          roll:
                            !editingStudent &&
                            !rollManualEditRef.current &&
                            formClassId === selectedClassId
                              ? getNextSuggestedRoll(v)
                              : prev.roll,
                          gender:
                            (!editingStudent || !prev.gender) && inferred
                              ? inferred
                              : prev.gender,
                        }));
                      }}
                    >
                      <SelectTrigger
                        id="student-modal-section"
                        className={selectTriggerClass}
                      >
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
                    <Label className="font-semibold">
                      Section
                      <RequiredStar />
                    </Label>
                    <div className="h-11 sm:h-10 px-3 rounded-lg border border-[var(--danger-border)] bg-[var(--danger-bg)] flex items-center text-[13px] text-[var(--danger-text)]">
                      No sections yet
                    </div>
                  </div>
                )}

                <div className="space-y-1.5">
                  <Label htmlFor="student-roll" className="font-semibold">
                    Roll number
                    <RequiredStar />
                  </Label>
                  <Input
                    ref={rollInputRef}
                    id="student-roll"
                    name="roll"
                    placeholder="e.g., 01"
                    value={form.roll}
                    aria-invalid={Boolean(fieldError("roll"))}
                    aria-describedby={
                      fieldError("roll") ? "student-roll-error" : undefined
                    }
                    className={cn(
                      inputClass,
                      "tabular-nums font-medium",
                      fieldError("roll") &&
                        "border-[var(--danger-border)] focus-visible:ring-[var(--danger)]"
                    )}
                    onChange={(e) => {
                      rollManualEditRef.current = true;
                      clearFieldError("roll");
                      setForm((prev) => ({ ...prev, roll: e.target.value }));
                    }}
                  />
                  {fieldError("roll") && (
                    <p
                      id="student-roll-error"
                      role="alert"
                      className="text-[13px] text-[var(--danger-text)] font-medium"
                    >
                      {fieldError("roll")}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="student-id" className="font-semibold">
                    Student ID
                  </Label>
                  <Input
                    id="student-id"
                    name="student_id"
                    placeholder="Auto-generated if blank"
                    value={form.student_id}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        student_id: e.target.value,
                      }))
                    }
                    className={cn(inputClass, "tabular-nums")}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                <div className="space-y-1.5">
                  <Label
                    htmlFor="student-academic-year"
                    className="font-semibold"
                  >
                    Academic session
                    {req && <RequiredStar />}
                  </Label>
                  <Select
                    value={form.academic_year || "_none"}
                    onValueChange={(v) => {
                      clearFieldError("academic_year");
                      setForm((prev) => ({
                        ...prev,
                        academic_year: v === "_none" ? "" : v,
                      }));
                    }}
                  >
                    <SelectTrigger
                      id="student-academic-year"
                      aria-invalid={Boolean(fieldError("academic_year"))}
                      className={cn(
                        selectTriggerClass,
                        "tabular-nums",
                        fieldError("academic_year") &&
                          "border-[var(--danger-border)]"
                      )}
                    >
                      <SelectValue placeholder="Select session" />
                    </SelectTrigger>
                    <SelectContent>
                      {sessionOptions.map((y) => (
                        <SelectItem key={y} value={y}>
                          {y}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <input
                    type="hidden"
                    name="academic_year"
                    value={form.academic_year}
                  />
                  {fieldError("academic_year") && (
                    <p
                      role="alert"
                      className="text-[13px] text-[var(--danger-text)] font-medium"
                    >
                      {fieldError("academic_year")}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="student-programme" className="font-semibold">
                    Programme
                    {req && <RequiredStar />}
                  </Label>
                  <Select
                    value={form.programme || "_none"}
                    onValueChange={(v) => {
                      clearFieldError("programme");
                      setForm((prev) => ({
                        ...prev,
                        programme: v === "_none" ? "" : v,
                      }));
                    }}
                  >
                    <SelectTrigger
                      id="student-programme"
                      aria-invalid={Boolean(fieldError("programme"))}
                      className={cn(
                        selectTriggerClass,
                        fieldError("programme") &&
                          "border-[var(--danger-border)]"
                      )}
                    >
                      <SelectValue placeholder="Select programme" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="_none">Select programme</SelectItem>
                      {ADMISSION_PROGRAMMES.map((p) => (
                        <SelectItem key={p} value={p}>
                          {p}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <input type="hidden" name="programme" value={form.programme} />
                  {fieldError("programme") && (
                    <p
                      role="alert"
                      className="text-[13px] text-[var(--danger-text)] font-medium"
                    >
                      {fieldError("programme")}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="student-shift" className="font-semibold">
                    Shift
                    {req && <RequiredStar />}
                  </Label>
                  <Select
                    value={form.shift || "_none"}
                    onValueChange={(v) => {
                      clearFieldError("shift");
                      setForm((prev) => ({
                        ...prev,
                        shift: v === "_none" ? "" : v,
                      }));
                    }}
                  >
                    <SelectTrigger
                      id="student-shift"
                      aria-invalid={Boolean(fieldError("shift"))}
                      className={cn(
                        selectTriggerClass,
                        fieldError("shift") && "border-[var(--danger-border)]"
                      )}
                    >
                      <SelectValue placeholder="Select shift" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="_none">Select shift</SelectItem>
                      {ADMISSION_SHIFTS.map((s) => (
                        <SelectItem key={s} value={s}>
                          {s}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <input type="hidden" name="shift" value={form.shift} />
                  {fieldError("shift") && (
                    <p
                      role="alert"
                      className="text-[13px] text-[var(--danger-text)] font-medium"
                    >
                      {fieldError("shift")}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label
                    htmlFor="student-admission-date"
                    className="font-semibold"
                  >
                    Admission date
                  </Label>
                  <DatePicker
                    id="student-admission-date"
                    name="admission_date"
                    value={form.admission_date}
                    onChange={(nextValue) => {
                      clearFieldError("admission_date");
                      setForm((prev) => ({
                        ...prev,
                        admission_date: nextValue,
                      }));
                    }}
                    placeholder="Select admission date"
                    className="h-11 sm:h-10 rounded-lg border-border-strong bg-background"
                  />
                  {fieldError("admission_date") && (
                    <p
                      role="alert"
                      className="text-[13px] text-[var(--danger-text)] font-medium"
                    >
                      {fieldError("admission_date")}
                    </p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                <div className="space-y-1.5">
                  <Label htmlFor="student-status" className="font-semibold">
                    Enrollment status
                  </Label>
                  <Select
                    value={form.status}
                    onValueChange={(v) =>
                      setForm((prev) => ({
                        ...prev,
                        status: v as StudentStatus,
                      }))
                    }
                  >
                    <SelectTrigger
                      id="student-status"
                      className={selectTriggerClass}
                    >
                      <SelectValue placeholder="Active" />
                    </SelectTrigger>
                    <SelectContent>
                      {STUDENT_STATUSES.map((st) => (
                        <SelectItem key={st} value={st}>
                          {STUDENT_STATUS_META[st].label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <input type="hidden" name="status" value={form.status} />
                </div>

                <div className="space-y-1.5">
                  <Label
                    htmlFor="student-fees-start-month"
                    className="font-semibold"
                  >
                    Fee billing start month
                  </Label>
                  <Select
                    value={String(form.fees_start_month || 1)}
                    onValueChange={(v) =>
                      setForm((prev) => ({
                        ...prev,
                        fees_start_month: Number.parseInt(v, 10) || 1,
                      }))
                    }
                  >
                    <SelectTrigger
                      id="student-fees-start-month"
                      className={selectTriggerClass}
                    >
                      <SelectValue placeholder="January" />
                    </SelectTrigger>
                    <SelectContent>
                      {[
                        "January",
                        "February",
                        "March",
                        "April",
                        "May",
                        "June",
                        "July",
                        "August",
                        "September",
                        "October",
                        "November",
                        "December",
                      ].map((monthName, idx) => (
                        <SelectItem key={monthName} value={String(idx + 1)}>
                          {monthName}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <input
                    type="hidden"
                    name="fees_start_month"
                    value={String(form.fees_start_month || 1)}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="font-semibold">Academic group</Label>
                  <Select
                    value={form.group_name || "None"}
                    onValueChange={(v) =>
                      setForm((prev) => ({ ...prev, group_name: v }))
                    }
                  >
                    <SelectTrigger
                      id="student-group"
                      className={selectTriggerClass}
                    >
                      <SelectValue placeholder="General" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="None">General</SelectItem>
                      <SelectItem value="Science">Science</SelectItem>
                      <SelectItem value="Muzabbid">Muzabbid</SelectItem>
                      <SelectItem value="Arts">Arts</SelectItem>
                      <SelectItem value="Commerce">Commerce</SelectItem>
                    </SelectContent>
                  </Select>
                  <input
                    type="hidden"
                    name="group_name"
                    value={form.group_name}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label
                    htmlFor="student-previous-institution"
                    className="font-semibold"
                  >
                    Previous school{" "}
                    <span className="font-normal text-text-muted">
                      (optional)
                    </span>
                  </Label>
                  <Input
                    id="student-previous-institution"
                    name="previous_institution"
                    placeholder="Previous institution name"
                    value={form.previous_institution}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        previous_institution: e.target.value,
                      }))
                    }
                    className={inputClass}
                  />
                </div>
              </div>

              {form.status !== "active" && (
                <p className="rounded-lg border border-border bg-background/70 px-3.5 py-2.5 text-[13px] text-text-secondary">
                  <span className="font-semibold text-foreground">
                    {STUDENT_STATUS_META[form.status].label}:
                  </span>{" "}
                  {STUDENT_STATUS_META[form.status].description}
                </p>
              )}
            </section>

            {/* 2. Student Information */}
            <section className="space-y-4">
              <h3 className="text-[13px] font-semibold text-text-muted pb-2 border-b border-border">
                Student information
              </h3>

              <div className="grid gap-3.5 grid-cols-1 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="student-name" className="font-semibold">
                    Student name (English)
                    <RequiredStar />
                  </Label>
                  <Input
                    id="student-name"
                    name="name"
                    placeholder="Enter full legal name in English"
                    value={form.name}
                    aria-invalid={Boolean(fieldError("name"))}
                    aria-describedby={
                      fieldError("name") ? "student-name-error" : undefined
                    }
                    className={cn(
                      inputClass,
                      fieldError("name") &&
                        "border-[var(--danger-border)] focus-visible:ring-[var(--danger)]"
                    )}
                    onChange={(e) => {
                      clearFieldError("name");
                      setForm((prev) => ({ ...prev, name: e.target.value }));
                    }}
                  />
                  {fieldError("name") && (
                    <p
                      id="student-name-error"
                      role="alert"
                      className="text-[13px] text-[var(--danger-text)] font-medium"
                    >
                      {fieldError("name")}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label
                    htmlFor="student-name-bangla"
                    className="font-semibold"
                  >
                    Student name (Bangla){" "}
                    <span className="font-normal text-text-muted">
                      (optional)
                    </span>
                  </Label>
                  <Input
                    id="student-name-bangla"
                    name="student_name_bangla"
                    placeholder="Optional name in Bangla script"
                    value={form.student_name_bangla}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        student_name_bangla: e.target.value,
                      }))
                    }
                    className={inputClass}
                  />
                </div>
              </div>

              <div className="grid gap-3.5 grid-cols-1 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <Label htmlFor="student-phone" className="font-semibold">
                    Guardian mobile number
                    {req && <RequiredStar />}
                  </Label>
                  <Input
                    id="student-phone"
                    name="phone"
                    type="tel"
                    inputMode="tel"
                    placeholder="Enter 11-digit mobile number"
                    value={form.phone}
                    aria-invalid={Boolean(fieldError("phone"))}
                    aria-describedby={
                      fieldError("phone") ? "student-phone-error" : undefined
                    }
                    className={cn(
                      inputClass,
                      "tabular-nums",
                      fieldError("phone") &&
                        "border-[var(--danger-border)] focus-visible:ring-[var(--danger)]"
                    )}
                    onChange={(e) => {
                      clearFieldError("phone");
                      setForm((prev) => ({ ...prev, phone: e.target.value }));
                    }}
                  />
                  {fieldError("phone") && (
                    <p
                      id="student-phone-error"
                      role="alert"
                      className="text-[13px] text-[var(--danger-text)] font-medium"
                    >
                      {fieldError("phone")}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="student-dob" className="font-semibold">
                    Date of birth
                    {req && <RequiredStar />}
                  </Label>
                  <DatePicker
                    id="student-dob"
                    name="date_of_birth"
                    value={form.date_of_birth}
                    max={todayDhaka}
                    onChange={(nextValue) => {
                      clearFieldError("date_of_birth");
                      setForm((prev) => ({
                        ...prev,
                        date_of_birth: nextValue,
                      }));
                    }}
                    placeholder="Select date of birth"
                    aria-invalid={Boolean(fieldError("date_of_birth"))}
                    className="h-11 sm:h-10 rounded-lg border-border-strong bg-background"
                  />
                  {fieldError("date_of_birth") && (
                    <p
                      role="alert"
                      className="text-[13px] text-[var(--danger-text)] font-medium"
                    >
                      {fieldError("date_of_birth")}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label
                    htmlFor="student-birth-cert-no"
                    className="font-semibold"
                  >
                    Birth registration no.{" "}
                    <span className="font-normal text-text-muted">
                      (optional)
                    </span>
                  </Label>
                  <Input
                    id="student-birth-cert-no"
                    name="birth_certificate_no"
                    placeholder="17-digit birth registration no."
                    value={form.birth_certificate_no}
                    aria-invalid={Boolean(fieldError("birth_certificate_no"))}
                    onChange={(e) => {
                      clearFieldError("birth_certificate_no");
                      setForm((prev) => ({
                        ...prev,
                        birth_certificate_no: e.target.value,
                      }));
                    }}
                    className={cn(
                      inputClass,
                      "tabular-nums",
                      fieldError("birth_certificate_no") &&
                        "border-[var(--danger-border)]"
                    )}
                  />
                  {fieldError("birth_certificate_no") && (
                    <p
                      role="alert"
                      className="text-[13px] text-[var(--danger-text)] font-medium"
                    >
                      {fieldError("birth_certificate_no")}
                    </p>
                  )}
                </div>
              </div>

              <div className="grid gap-3.5 grid-cols-1 sm:grid-cols-2 lg:grid-cols-4">
                <div className="space-y-1.5">
                  <Label className="font-semibold">
                    Gender
                    {req && <RequiredStar />}
                  </Label>
                  <div
                    role="radiogroup"
                    aria-label="Gender"
                    className="grid grid-cols-2 gap-2"
                  >
                    {ADMISSION_GENDERS.map((g) => {
                      const isSelected = form.gender === g;
                      return (
                        <button
                          key={g}
                          type="button"
                          onClick={() => {
                            clearFieldError("gender");
                            setForm((prev) => ({ ...prev, gender: g }));
                          }}
                          aria-pressed={isSelected}
                          className={cn(
                            "h-11 sm:h-10 rounded-lg border text-[13.5px] font-medium transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                            isSelected
                              ? "bg-[var(--accent)] text-[var(--accent-foreground)] border-primary font-semibold"
                              : "bg-background hover:bg-[var(--primary-pale)] dark:hover:bg-[var(--accent)]/60 text-text-secondary border-border-strong"
                          )}
                        >
                          {g}
                        </button>
                      );
                    })}
                  </div>
                  <input type="hidden" name="gender" value={form.gender} />
                  {fieldError("gender") && (
                    <p
                      role="alert"
                      className="text-[13px] text-[var(--danger-text)] font-medium"
                    >
                      {fieldError("gender")}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="student-religion" className="font-semibold">
                    Religion
                    {req && <RequiredStar />}
                  </Label>
                  <Select
                    value={form.religion || "_none"}
                    onValueChange={(v) => {
                      clearFieldError("religion");
                      setForm((prev) => ({
                        ...prev,
                        religion: v === "_none" ? "" : v,
                      }));
                    }}
                  >
                    <SelectTrigger
                      id="student-religion"
                      aria-invalid={Boolean(fieldError("religion"))}
                      className={cn(
                        selectTriggerClass,
                        fieldError("religion") &&
                          "border-[var(--danger-border)]"
                      )}
                    >
                      <SelectValue placeholder="Select religion" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="_none">Select religion</SelectItem>
                      {ADMISSION_RELIGIONS.map((r) => (
                        <SelectItem key={r} value={r}>
                          {r}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <input type="hidden" name="religion" value={form.religion} />
                  {fieldError("religion") && (
                    <p
                      role="alert"
                      className="text-[13px] text-[var(--danger-text)] font-medium"
                    >
                      {fieldError("religion")}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label
                    htmlFor="student-blood-group"
                    className="font-semibold"
                  >
                    Blood group
                    {req && <RequiredStar />}
                  </Label>
                  <Select
                    value={form.blood_group || "_none"}
                    onValueChange={(v) => {
                      clearFieldError("blood_group");
                      setForm((prev) => ({
                        ...prev,
                        blood_group: v === "_none" ? "" : v,
                      }));
                    }}
                  >
                    <SelectTrigger
                      id="student-blood-group"
                      aria-invalid={Boolean(fieldError("blood_group"))}
                      className={cn(
                        selectTriggerClass,
                        fieldError("blood_group") &&
                          "border-[var(--danger-border)]"
                      )}
                    >
                      <SelectValue placeholder="Select blood group" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="_none">Not specified</SelectItem>
                      {ADMISSION_BLOOD_GROUPS.map((bg) => (
                        <SelectItem key={bg} value={bg}>
                          {bg}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <input
                    type="hidden"
                    name="blood_group"
                    value={form.blood_group}
                  />
                  {fieldError("blood_group") && (
                    <p
                      role="alert"
                      className="text-[13px] text-[var(--danger-text)] font-medium"
                    >
                      {fieldError("blood_group")}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label
                    htmlFor="student-nationality"
                    className="font-semibold"
                  >
                    Nationality
                    {req && <RequiredStar />}
                  </Label>
                  <Input
                    id="student-nationality"
                    name="nationality"
                    placeholder="Bangladeshi"
                    value={form.nationality}
                    aria-invalid={Boolean(fieldError("nationality"))}
                    onChange={(e) => {
                      clearFieldError("nationality");
                      setForm((prev) => ({
                        ...prev,
                        nationality: e.target.value,
                      }));
                    }}
                    className={cn(
                      inputClass,
                      fieldError("nationality") &&
                        "border-[var(--danger-border)]"
                    )}
                  />
                  {fieldError("nationality") && (
                    <p
                      role="alert"
                      className="text-[13px] text-[var(--danger-text)] font-medium"
                    >
                      {fieldError("nationality")}
                    </p>
                  )}
                </div>
              </div>
            </section>

            {/* 3. Parents & Address */}
            <section className="space-y-4">
              <h3 className="text-[13px] font-semibold text-text-muted pb-2 border-b border-border">
                Parents &amp; address
              </h3>

              <div className="grid gap-3.5 grid-cols-1 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label
                    htmlFor="student-father-name"
                    className="font-semibold"
                  >
                    Father&apos;s name (English)
                    {req && <RequiredStar />}
                  </Label>
                  <Input
                    id="student-father-name"
                    name="father_name"
                    placeholder="Enter father's full name"
                    value={form.father_name}
                    aria-invalid={Boolean(fieldError("father_name"))}
                    onChange={(e) => {
                      clearFieldError("father_name");
                      setForm((prev) => ({
                        ...prev,
                        father_name: e.target.value,
                      }));
                    }}
                    className={cn(
                      inputClass,
                      fieldError("father_name") &&
                        "border-[var(--danger-border)]"
                    )}
                  />
                  {fieldError("father_name") && (
                    <p
                      role="alert"
                      className="text-[13px] text-[var(--danger-text)] font-medium"
                    >
                      {fieldError("father_name")}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label
                    htmlFor="student-father-nid"
                    className="font-semibold"
                  >
                    Father&apos;s NID or Passport number
                    {req && <RequiredStar />}
                  </Label>
                  <Input
                    id="student-father-nid"
                    name="father_nid"
                    placeholder="Enter NID or Passport number"
                    value={form.father_nid}
                    aria-invalid={Boolean(fieldError("father_nid"))}
                    onChange={(e) => {
                      clearFieldError("father_nid");
                      setForm((prev) => ({
                        ...prev,
                        father_nid: e.target.value,
                      }));
                    }}
                    className={cn(
                      inputClass,
                      "tabular-nums",
                      fieldError("father_nid") &&
                        "border-[var(--danger-border)]"
                    )}
                  />
                  {fieldError("father_nid") && (
                    <p
                      role="alert"
                      className="text-[13px] text-[var(--danger-text)] font-medium"
                    >
                      {fieldError("father_nid")}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label
                    htmlFor="student-mother-name"
                    className="font-semibold"
                  >
                    Mother&apos;s name (English)
                    {req && <RequiredStar />}
                  </Label>
                  <Input
                    id="student-mother-name"
                    name="mother_name"
                    placeholder="Enter mother's full name"
                    value={form.mother_name}
                    aria-invalid={Boolean(fieldError("mother_name"))}
                    onChange={(e) => {
                      clearFieldError("mother_name");
                      setForm((prev) => ({
                        ...prev,
                        mother_name: e.target.value,
                      }));
                    }}
                    className={cn(
                      inputClass,
                      fieldError("mother_name") &&
                        "border-[var(--danger-border)]"
                    )}
                  />
                  {fieldError("mother_name") && (
                    <p
                      role="alert"
                      className="text-[13px] text-[var(--danger-text)] font-medium"
                    >
                      {fieldError("mother_name")}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label
                    htmlFor="student-mother-nid"
                    className="font-semibold"
                  >
                    Mother&apos;s NID or Passport number
                    {req && <RequiredStar />}
                  </Label>
                  <Input
                    id="student-mother-nid"
                    name="mother_nid"
                    placeholder="Enter NID or Passport number"
                    value={form.mother_nid}
                    aria-invalid={Boolean(fieldError("mother_nid"))}
                    onChange={(e) => {
                      clearFieldError("mother_nid");
                      setForm((prev) => ({
                        ...prev,
                        mother_nid: e.target.value,
                      }));
                    }}
                    className={cn(
                      inputClass,
                      "tabular-nums",
                      fieldError("mother_nid") &&
                        "border-[var(--danger-border)]"
                    )}
                  />
                  {fieldError("mother_nid") && (
                    <p
                      role="alert"
                      className="text-[13px] text-[var(--danger-text)] font-medium"
                    >
                      {fieldError("mother_nid")}
                    </p>
                  )}
                </div>
              </div>

              <div className="grid gap-3.5 grid-cols-1 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="student-address" className="font-semibold">
                    Present address
                    {req && <RequiredStar />}
                  </Label>
                  <textarea
                    id="student-address"
                    name="address"
                    rows={2}
                    placeholder="House or village, post office, upazila, district"
                    value={form.address}
                    aria-invalid={Boolean(fieldError("address"))}
                    onChange={(e) => {
                      const val = e.target.value;
                      clearFieldError("address");
                      if (sameAsPresent) clearFieldError("permanent_address");
                      setForm((prev) => ({
                        ...prev,
                        address: val,
                        permanent_address: sameAsPresent
                          ? val
                          : prev.permanent_address,
                      }));
                    }}
                    className={cn(
                      textareaClass,
                      fieldError("address") && "border-[var(--danger-border)]"
                    )}
                  />
                  {fieldError("address") && (
                    <p
                      role="alert"
                      className="text-[13px] text-[var(--danger-text)] font-medium"
                    >
                      {fieldError("address")}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Label
                      htmlFor="student-permanent-address"
                      className="font-semibold"
                    >
                      Permanent address
                      {req && <RequiredStar />}
                    </Label>
                    <div className="flex items-center gap-2">
                      <Checkbox
                        id="student-same-address"
                        checked={sameAsPresent}
                        onCheckedChange={(checked) =>
                          toggleSameAddress(checked === true)
                        }
                      />
                      <label
                        htmlFor="student-same-address"
                        className="cursor-pointer text-[13px] font-medium text-text-secondary select-none"
                      >
                        Same as present
                      </label>
                    </div>
                  </div>
                  <textarea
                    id="student-permanent-address"
                    name="permanent_address"
                    rows={2}
                    readOnly={sameAsPresent}
                    placeholder="Village, union or ward, upazila, district"
                    value={form.permanent_address}
                    aria-invalid={Boolean(fieldError("permanent_address"))}
                    onChange={(e) => {
                      clearFieldError("permanent_address");
                      setForm((prev) => ({
                        ...prev,
                        permanent_address: e.target.value,
                      }));
                    }}
                    className={cn(
                      textareaClass,
                      fieldError("permanent_address") &&
                        "border-[var(--danger-border)]"
                    )}
                  />
                  {fieldError("permanent_address") && (
                    <p
                      role="alert"
                      className="text-[13px] text-[var(--danger-text)] font-medium"
                    >
                      {fieldError("permanent_address")}
                    </p>
                  )}
                </div>
              </div>
            </section>

            {/* 4. Local or Secondary Guardian (optional) */}
            <section className="space-y-4">
              <h3 className="text-[13px] font-semibold text-text-muted pb-2 border-b border-border">
                Local or secondary guardian{" "}
                <span className="font-normal">(optional)</span>
              </h3>

              <div className="grid gap-3.5 grid-cols-1 sm:grid-cols-2 lg:grid-cols-4">
                <div className="space-y-1.5">
                  <Label
                    htmlFor="student-sec-guardian-name"
                    className="font-semibold"
                  >
                    Guardian name
                  </Label>
                  <Input
                    id="student-sec-guardian-name"
                    name="secondary_guardian_name"
                    placeholder="Enter guardian name"
                    value={form.secondary_guardian_name}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        secondary_guardian_name: e.target.value,
                      }))
                    }
                    className={inputClass}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label
                    htmlFor="student-sec-guardian-rel"
                    className="font-semibold"
                  >
                    Relationship
                  </Label>
                  <Input
                    id="student-sec-guardian-rel"
                    name="secondary_guardian_relation"
                    placeholder="e.g., Uncle, Elder brother"
                    value={form.secondary_guardian_relation}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        secondary_guardian_relation: e.target.value,
                      }))
                    }
                    className={inputClass}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label
                    htmlFor="student-sec-guardian-phone"
                    className="font-semibold"
                  >
                    Mobile number
                  </Label>
                  <Input
                    id="student-sec-guardian-phone"
                    name="secondary_guardian_phone"
                    type="tel"
                    inputMode="tel"
                    placeholder="Enter 11-digit mobile number"
                    value={form.secondary_guardian_phone}
                    aria-invalid={Boolean(
                      fieldError("secondary_guardian_phone")
                    )}
                    onChange={(e) => {
                      clearFieldError("secondary_guardian_phone");
                      setForm((prev) => ({
                        ...prev,
                        secondary_guardian_phone: e.target.value,
                      }));
                    }}
                    className={cn(
                      inputClass,
                      "tabular-nums",
                      fieldError("secondary_guardian_phone") &&
                        "border-[var(--danger-border)]"
                    )}
                  />
                  {fieldError("secondary_guardian_phone") && (
                    <p
                      role="alert"
                      className="text-[13px] text-[var(--danger-text)] font-medium"
                    >
                      {fieldError("secondary_guardian_phone")}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label
                    htmlFor="student-guardian-email"
                    className="font-semibold"
                  >
                    Guardian email (Portal OTP)
                  </Label>
                  <Input
                    id="student-guardian-email"
                    type="email"
                    name="guardian_email"
                    placeholder="Enter guardian email address"
                    value={form.guardian_email}
                    aria-invalid={Boolean(fieldError("guardian_email"))}
                    aria-describedby={
                      fieldError("guardian_email")
                        ? "student-email-error"
                        : undefined
                    }
                    className={cn(
                      inputClass,
                      fieldError("guardian_email") &&
                        "border-[var(--danger-border)] focus-visible:ring-[var(--danger)]"
                    )}
                    onChange={(e) => {
                      clearFieldError("guardian_email");
                      setForm((prev) => ({
                        ...prev,
                        guardian_email: e.target.value,
                      }));
                    }}
                  />
                  {fieldError("guardian_email") && (
                    <p
                      id="student-email-error"
                      role="alert"
                      className="text-[13px] text-[var(--danger-text)] font-medium"
                    >
                      {fieldError("guardian_email")}
                    </p>
                  )}
                </div>
              </div>
            </section>

            {/* 5. Residence & Transport */}
            <section className="space-y-3 rounded-xl border border-border bg-background/60 p-4">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-border">
                <h3 className="text-[13px] font-semibold text-text-muted flex items-center gap-1.5">
                  <Home className="size-4 text-primary" strokeWidth={1.75} />
                  <span>
                    Residence &amp; transport
                    <RequiredStar />
                  </span>
                </h3>
                <span className="text-[13px] font-medium text-text-muted">
                  {form.residence_type === "residential"
                    ? "Residential"
                    : form.residence_type === "day_care"
                      ? "Day care"
                      : "Non-residential"}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {[
                  {
                    value: "non_residential",
                    label: "Non-residential",
                    icon: School,
                  },
                  {
                    value: "residential",
                    label: "Residential",
                    icon: Building2,
                  },
                  { value: "day_care", label: "Day care", icon: Clock },
                ].map((opt) => {
                  const IconComp = opt.icon;
                  const isSelected = form.residence_type === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() =>
                        setForm((prev) => ({
                          ...prev,
                          residence_type: opt.value,
                          ...(opt.value === "residential"
                            ? {
                                uses_transport: false,
                                transport_route: "",
                                pickup_point: "",
                                vehicle_no: "",
                              }
                            : { dormitory_info: "" }),
                        }))
                      }
                      aria-pressed={isSelected}
                      className={cn(
                        "flex items-center justify-center gap-2 min-h-10 px-3 rounded-lg border transition-colors text-[13.5px] font-medium cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                        isSelected
                          ? "bg-[var(--accent)] text-[var(--accent-foreground)] border-primary font-semibold"
                          : "bg-card hover:bg-[var(--primary-pale)] dark:hover:bg-[var(--accent)]/60 text-text-secondary border-border-strong"
                      )}
                    >
                      <IconComp className="size-4 shrink-0" strokeWidth={1.75} />
                      <span className="leading-tight">{opt.label}</span>
                    </button>
                  );
                })}
              </div>
              <input
                type="hidden"
                name="residence_type"
                value={form.residence_type}
              />
              <input
                type="hidden"
                name="uses_transport"
                value={
                  form.residence_type === "residential"
                    ? "false"
                    : form.uses_transport
                      ? "true"
                      : "false"
                }
              />

              {(form.residence_type === "non_residential" ||
                form.residence_type === "day_care") && (
                <div className="mt-3 pt-3 border-t border-border space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Bus
                        className="size-4 text-[var(--warning-text)] shrink-0"
                        strokeWidth={1.75}
                      />
                      <div>
                        <p className="text-[14px] font-semibold text-foreground">
                          Uses school transport
                        </p>
                        <p className="text-[13px] text-text-muted">
                          Enable if student uses school bus or van service
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 rounded-lg border border-border-strong bg-card p-1">
                      <button
                        type="button"
                        onClick={() =>
                          setForm((prev) => ({ ...prev, uses_transport: true }))
                        }
                        aria-pressed={form.uses_transport}
                        className={cn(
                          "h-9 sm:h-7 px-3.5 text-[13px] rounded-md font-medium transition-colors cursor-pointer",
                          form.uses_transport
                            ? "bg-[var(--accent)] text-[var(--accent-foreground)] font-semibold"
                            : "text-text-secondary hover:text-foreground"
                        )}
                      >
                        Yes
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setForm((prev) => ({
                            ...prev,
                            uses_transport: false,
                          }))
                        }
                        aria-pressed={!form.uses_transport}
                        className={cn(
                          "h-9 sm:h-7 px-3.5 text-[13px] rounded-md font-medium transition-colors cursor-pointer",
                          !form.uses_transport
                            ? "bg-secondary text-secondary-foreground font-semibold"
                            : "text-text-secondary hover:text-foreground"
                        )}
                      >
                        No
                      </button>
                    </div>
                  </div>

                  {form.uses_transport && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                      <div className="space-y-1.5">
                        <Label
                          htmlFor="student-transport-route"
                          className="text-[13px] text-text-secondary font-medium"
                        >
                          Transport route
                        </Label>
                        <Input
                          id="student-transport-route"
                          name="transport_route"
                          placeholder="e.g., Route 1 (Basurhat - Campus)"
                          value={form.transport_route}
                          onChange={(e) =>
                            setForm((prev) => ({
                              ...prev,
                              transport_route: e.target.value,
                            }))
                          }
                          className={inputClass}
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label
                          htmlFor="student-pickup-point"
                          className="text-[13px] text-text-secondary font-medium"
                        >
                          Pickup point
                        </Label>
                        <Input
                          id="student-pickup-point"
                          name="pickup_point"
                          placeholder="e.g., Main Gate"
                          value={form.pickup_point}
                          onChange={(e) =>
                            setForm((prev) => ({
                              ...prev,
                              pickup_point: e.target.value,
                            }))
                          }
                          className={inputClass}
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label
                          htmlFor="student-vehicle-no"
                          className="text-[13px] text-text-secondary font-medium"
                        >
                          Vehicle no.
                        </Label>
                        <Input
                          id="student-vehicle-no"
                          name="vehicle_no"
                          placeholder="e.g., Bus-05"
                          value={form.vehicle_no}
                          onChange={(e) =>
                            setForm((prev) => ({
                              ...prev,
                              vehicle_no: e.target.value,
                            }))
                          }
                          className={inputClass}
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}

              {form.residence_type === "residential" && (
                <div className="mt-3 pt-3 border-t border-border space-y-1.5">
                  <Label
                    htmlFor="student-dormitory-info"
                    className="font-semibold text-foreground flex items-center gap-1.5"
                  >
                    <Building2
                      className="size-4 text-primary"
                      strokeWidth={1.75}
                    />
                    Hostel details
                  </Label>
                  <Input
                    id="student-dormitory-info"
                    name="dormitory_info"
                    placeholder="e.g., Hall A, Room 302, Seat 2"
                    value={form.dormitory_info}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        dormitory_info: e.target.value,
                      }))
                    }
                    className={inputClass}
                  />
                </div>
              )}
            </section>

            {/* 6. Quota Information */}
            <section className="space-y-3">
              <h3 className="text-[13px] font-semibold text-text-muted pb-2 border-b border-border">
                Quota information <span className="font-normal">(optional)</span>
              </h3>

              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                {ADMISSION_QUOTAS.map((quota) => {
                  const quotaId = `student-quota-${quota.toLowerCase().replace(/\s+/g, "-")}`;
                  const checked = form.quotas.includes(quota);
                  return (
                    <label
                      key={quota}
                      htmlFor={quotaId}
                      className={cn(
                        "flex min-h-11 cursor-pointer items-center gap-2.5 rounded-lg border px-3 text-[13.5px] font-medium transition-colors select-none",
                        checked
                          ? "border-primary bg-[var(--accent)] text-[var(--accent-foreground)] font-semibold"
                          : "border-border-strong bg-background text-foreground hover:border-[var(--link)]"
                      )}
                    >
                      <Checkbox
                        id={quotaId}
                        checked={checked}
                        onCheckedChange={(state) =>
                          toggleQuota(quota, state === true)
                        }
                      />
                      <span>{quota}</span>
                    </label>
                  );
                })}
              </div>

              {hasOtherQuota && (
                <div className="max-w-md space-y-1.5 pt-1">
                  <Label
                    htmlFor="student-other-quota"
                    className="font-semibold"
                  >
                    Other quota name
                    <RequiredStar />
                  </Label>
                  <Input
                    id="student-other-quota"
                    name="other_quota_name"
                    placeholder="Specify quota category"
                    value={form.other_quota_name}
                    aria-invalid={Boolean(fieldError("other_quota_name"))}
                    onChange={(e) => {
                      clearFieldError("other_quota_name");
                      setForm((prev) => ({
                        ...prev,
                        other_quota_name: e.target.value,
                      }));
                    }}
                    className={cn(
                      inputClass,
                      fieldError("other_quota_name") &&
                        "border-[var(--danger-border)]"
                    )}
                  />
                  {fieldError("other_quota_name") && (
                    <p
                      role="alert"
                      className="text-[13px] text-[var(--danger-text)] font-medium"
                    >
                      {fieldError("other_quota_name")}
                    </p>
                  )}
                </div>
              )}
            </section>

            {/* 7. Attached Files & Notes */}
            <section className="space-y-4">
              <h3 className="text-[13px] font-semibold text-text-muted pb-2 border-b border-border">
                Attached files &amp; notes
              </h3>

              <AttachmentField
                id="student-photo-file"
                name="student_photo"
                label="Student photograph"
                required={false}
                accept="image/jpeg,image/png,image/webp"
                helperText="JPG, PNG, or WebP image up to 2 MB."
                file={studentPhoto}
                previewUrl={photoPreviewUrl}
                existingLabel={
                  editingStudent?.photo_url
                    ? "Replace current photograph"
                    : undefined
                }
                error={fieldError("student_photo")}
                onFileChange={(f) => {
                  clearFieldError("student_photo");
                  setStudentPhoto(f);
                }}
              />

              <div className="grid gap-3.5 sm:grid-cols-2">
                <AttachmentField
                  id="student-birth-cert-file"
                  name="birth_certificate_file"
                  label="Birth registration or NID copy"
                  accept="image/jpeg,image/png,image/webp,application/pdf"
                  helperText="JPG, PNG, WebP, or PDF up to 5 MB."
                  file={birthCertFile}
                  existingLabel={
                    editingStudent?.birth_certificate_path
                      ? "Document on file — replace"
                      : undefined
                  }
                  error={fieldError("birth_certificate_file")}
                  onFileChange={(f) => {
                    clearFieldError("birth_certificate_file");
                    setBirthCertFile(f);
                  }}
                />

                <AttachmentField
                  id="student-other-doc-file"
                  name="other_document_file"
                  label="Other document"
                  accept="image/jpeg,image/png,image/webp,application/pdf"
                  helperText="Transfer certificate or marksheet, up to 5 MB."
                  file={otherDocFile}
                  existingLabel={
                    editingStudent?.other_document_path
                      ? "Document on file — replace"
                      : undefined
                  }
                  error={fieldError("other_document_file")}
                  onFileChange={(f) => {
                    clearFieldError("other_document_file");
                    setOtherDocFile(f);
                  }}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="student-notes" className="font-semibold">
                  Notes{" "}
                  <span className="font-normal text-text-muted">
                    (optional)
                  </span>
                </Label>
                <textarea
                  id="student-notes"
                  name="notes"
                  rows={2}
                  placeholder="Residential seat note, health details, or office remarks"
                  value={form.notes}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, notes: e.target.value }))
                  }
                  className={textareaClass}
                />
              </div>
            </section>
          </div>

          <DialogFooter className="shrink-0 px-5 sm:px-6 py-4 border-t border-border bg-card">
            <DialogClose asChild>
              <Button
                type="button"
                variant="outline"
                className="h-11 sm:h-10 rounded-lg border-border-strong"
              >
                Cancel
              </Button>
            </DialogClose>
            <Button
              type="submit"
              disabled={savePending || !formClassId || !formSectionId}
              className="h-11 sm:h-10 rounded-lg font-semibold"
            >
              {savePending
                ? "Saving..."
                : editingStudent
                  ? "Update record"
                  : "Save student"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
