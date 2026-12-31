"use client";

import * as React from "react";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  Copy,
  FileText,
  Printer,
  RotateCcw,
  Trash2,
  Upload,
} from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { DatePicker } from "@/components/ui/date-picker";
import { SURFACE_ALERT_DANGER } from "@/components/ui/surface";
import {
  TurnstileWidget,
  isTurnstileClientEnabled,
} from "@/components/security/turnstile-widget";
import {
  ADMISSION_BLOOD_GROUPS,
  ADMISSION_GENDERS,
  ADMISSION_GROUPS,
  ADMISSION_PROGRAMMES,
  ADMISSION_QUOTAS,
  ADMISSION_RELIGIONS,
  ADMISSION_SHIFTS,
  PROGRAMME_CLASSES,
  admissionSchema,
  collectCrossFieldErrors,
  getTodayDhakaIso,
  isGroupSelectable,
  validateAdmissionFile,
  type AdmissionProgramme,
} from "@/lib/admission";
import { printHtml } from "@/lib/print-utils";
import { cn, escapeHtml } from "@/lib/utils";
import { GW_CARD } from "./gateway-chrome";

const FIELD =
  "mt-2 h-12 w-full scroll-mt-28 rounded-lg border border-border-strong bg-background px-3.5 text-[16px] text-foreground placeholder:text-text-muted focus-visible:border-[var(--gw-link)] aria-[invalid=true]:border-[var(--danger-text)] disabled:cursor-not-allowed disabled:opacity-60 read-only:bg-muted/50";
const LABEL = "block text-[14px] font-semibold";
const HINT = "mt-1.5 text-[13.5px] text-text-secondary";
const ERR = "mt-1.5 text-[13.5px] font-medium text-[var(--danger-text)]";
const CHECKBOX_CLS =
  "data-[state=checked]:border-[var(--gw-btn-bg)] data-[state=checked]:bg-[var(--gw-btn-bg)] data-[state=checked]:text-[var(--gw-btn-fg)]";

type TextFieldKey =
  | "student_name"
  | "student_name_bangla"
  | "guardian_phone"
  | "date_of_birth"
  | "birth_certificate_no"
  | "gender"
  | "religion"
  | "blood_group"
  | "nationality"
  | "father_name"
  | "father_nid"
  | "mother_name"
  | "mother_nid"
  | "present_address"
  | "permanent_address"
  | "academic_year"
  | "programme"
  | "applying_class"
  | "shift"
  | "academic_group"
  | "application_date"
  | "previous_institution"
  | "secondary_guardian_name"
  | "secondary_guardian_relation"
  | "secondary_guardian_phone"
  | "guardian_email"
  | "other_quota_name"
  | "message"
  | "website";

type FormValues = Record<TextFieldKey, string> & {
  quotas: string[];
};

function createInitialValues(
  academicYear: string,
  todayDhaka: string,
  initialProgramme = ""
): FormValues {
  return {
    student_name: "",
    student_name_bangla: "",
    guardian_phone: "",
    date_of_birth: "",
    birth_certificate_no: "",
    gender: "",
    religion: "",
    blood_group: "",
    nationality: "Bangladeshi",
    father_name: "",
    father_nid: "",
    mother_name: "",
    mother_nid: "",
    present_address: "",
    permanent_address: "",
    academic_year: academicYear,
    programme: initialProgramme,
    applying_class: "",
    shift: "",
    academic_group: "General",
    application_date: todayDhaka,
    previous_institution: "",
    secondary_guardian_name: "",
    secondary_guardian_relation: "",
    secondary_guardian_phone: "",
    guardian_email: "",
    quotas: [],
    other_quota_name: "",
    message: "",
    website: "",
  };
}

const FIELD_ORDER = [
  "student_name",
  "student_name_bangla",
  "guardian_phone",
  "date_of_birth",
  "birth_certificate_no",
  "gender",
  "religion",
  "blood_group",
  "nationality",
  "father_name",
  "father_nid",
  "mother_name",
  "mother_nid",
  "present_address",
  "permanent_address",
  "academic_year",
  "programme",
  "applying_class",
  "shift",
  "academic_group",
  "previous_institution",
  "secondary_guardian_name",
  "secondary_guardian_relation",
  "secondary_guardian_phone",
  "guardian_email",
  "other_quota_name",
  "student_photo",
  "birth_certificate_file",
  "other_document_file",
  "message",
] as const;

const ADMISSION_DRAFT_STORAGE_KEY = "bmm_admission_draft_v1";

const ADMISSION_STEPS = [
  { id: "student-parents", title: "Student & parents", shortTitle: "Student" },
  { id: "academic-shift", title: "Academic & shift", shortTitle: "Academic" },
  { id: "guardian-quotas", title: "Guardian & quotas", shortTitle: "Optional" },
  { id: "documents-review", title: "Documents & review", shortTitle: "Review" },
] as const;

const STEP_FIELDS: readonly (readonly string[])[] = [
  [
    "student_name",
    "student_name_bangla",
    "guardian_phone",
    "date_of_birth",
    "birth_certificate_no",
    "gender",
    "religion",
    "blood_group",
    "nationality",
    "father_name",
    "father_nid",
    "mother_name",
    "mother_nid",
    "present_address",
    "permanent_address",
  ],
  [
    "academic_year",
    "programme",
    "applying_class",
    "shift",
    "academic_group",
    "application_date",
    "previous_institution",
  ],
  [
    "secondary_guardian_name",
    "secondary_guardian_relation",
    "secondary_guardian_phone",
    "guardian_email",
    "quotas",
    "other_quota_name",
  ],
  [
    "student_photo",
    "birth_certificate_file",
    "other_document_file",
    "message",
  ],
];

const FIELD_LABELS: Record<string, string> = {
  student_name: "Student name (English)",
  student_name_bangla: "Student name (Bangla)",
  guardian_phone: "Guardian mobile number",
  date_of_birth: "Date of birth",
  birth_certificate_no: "Birth registration number",
  gender: "Gender",
  religion: "Religion",
  blood_group: "Blood group",
  nationality: "Nationality",
  father_name: "Father's name",
  father_nid: "Father's NID or Passport number",
  mother_name: "Mother's name",
  mother_nid: "Mother's NID or Passport number",
  present_address: "Present address",
  permanent_address: "Permanent address",
  academic_year: "Academic session",
  programme: "Programme",
  applying_class: "Class applying for",
  shift: "Shift",
  academic_group: "Group",
  application_date: "Application date",
  previous_institution: "Previous school or madrasah",
  secondary_guardian_name: "Secondary guardian name",
  secondary_guardian_relation: "Relationship",
  secondary_guardian_phone: "Secondary guardian mobile",
  guardian_email: "Email address",
  other_quota_name: "Other quota name",
  student_photo: "Student photograph",
  birth_certificate_file: "Birth registration or NID copy",
  other_document_file: "Other document",
  message: "Notes for the office",
};

function getStepForField(field: string): number {
  const idx = STEP_FIELDS.findIndex((fields) => fields.includes(field));
  return idx >= 0 ? idx : 0;
}

interface StoredDraft {
  values?: Partial<FormValues>;
  sameAsPresent?: boolean;
  currentStep?: number;
  maxVisitedStep?: number;
}

interface SubmittedSummary {
  reference: string;
  studentName: string;
  guardianPhone: string;
  academicYear: string;
  programme: string;
  applyingClass: string;
  shift: string;
  academicGroup: string;
  fatherName: string;
  motherName: string;
  applicationDate: string;
}

function isFormValuesDirty(
  values: FormValues,
  baseline: FormValues,
  hasFiles: boolean
): boolean {
  if (hasFiles || values.quotas.length > 0) return true;
  const ignore = new Set<TextFieldKey>([
    "academic_year",
    "application_date",
    "website",
  ]);
  for (const key of Object.keys(baseline) as Array<keyof FormValues>) {
    if (key === "quotas" || ignore.has(key)) continue;
    if (values[key] !== baseline[key]) return true;
  }
  return false;
}

function buildConfirmationPrintHtml(
  schoolName: string,
  summary: SubmittedSummary
): string {
  const rows: Array<[string, string]> = [
    ["Reference number", summary.reference],
    ["Application date", summary.applicationDate],
    ["Academic session", summary.academicYear],
    ["Student name", summary.studentName],
    ["Programme", summary.programme],
    ["Class applying for", summary.applyingClass],
    ["Shift", summary.shift],
    ["Group", summary.academicGroup],
    ["Father's name", summary.fatherName],
    ["Mother's name", summary.motherName],
    ["Guardian mobile", summary.guardianPhone],
  ];

  const tableRows = rows
    .filter(([, val]) => Boolean(val))
    .map(
      ([label, value]) => `
        <tr>
          <th style="text-align:left;padding:8px 12px;border-bottom:1px solid #d1d5db;color:#475569;font-size:13px;width:38%;">${escapeHtml(label)}</th>
          <td style="padding:8px 12px;border-bottom:1px solid #d1d5db;color:#1e293b;font-size:14px;font-weight:600;">${escapeHtml(value)}</td>
        </tr>`
    )
    .join("");

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>Admission Confirmation - ${escapeHtml(summary.reference)}</title>
    <style>
      @page { size: A4 portrait; margin: 16mm; }
      body { margin: 0; padding: 24px; color: #1e293b; background: #ffffff; }
      .sheet { max-width: 680px; margin: 0 auto; border: 1px solid #d1d5db; border-radius: 12px; padding: 28px; }
      .school { font-size: 20px; font-weight: 700; margin: 0; }
      .subtitle { font-size: 14px; color: #475569; margin: 6px 0 0; }
      .ref-box { margin: 20px 0; padding: 14px 16px; background: #f8fafc; border: 1px solid #8592a6; border-radius: 8px; }
      .ref-label { font-size: 12px; color: #475569; margin: 0 0 4px; }
      .ref-value { font-size: 20px; font-weight: 700; letter-spacing: 0.04em; margin: 0; }
      table { width: 100%; border-collapse: collapse; margin-top: 12px; }
      .note { margin-top: 20px; font-size: 13px; line-height: 1.6; color: #475569; }
    </style>
  </head>
  <body>
    <div class="sheet">
      <h1 class="school">${escapeHtml(schoolName || "Online Admission")}</h1>
      <p class="subtitle">Online admission application confirmation</p>
      <div class="ref-box">
        <p class="ref-label">Application reference number</p>
        <p class="ref-value">${escapeHtml(summary.reference)}</p>
      </div>
      <table>
        <tbody>${tableRows}</tbody>
      </table>
      <p class="note">
        Please keep this confirmation slip for your records. Submitting this online form does not
        confirm a seat; the campus office will contact the guardian mobile number with the
        admission test date and fee details.
      </p>
    </div>
  </body>
</html>`;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.round(kb)} KB`;
  return `${(kb / 1024).toFixed(1)} MB`;
}

function RequiredMark() {
  return (
    <span className="ml-0.5 text-[var(--danger-text)]" aria-hidden="true">
      *
    </span>
  );
}

interface FileAttachmentCardProps {
  id: string;
  name: string;
  label: string;
  required?: boolean;
  accept: string;
  helperText: string;
  file: File | null;
  previewUrl?: string | null;
  error?: string;
  disabled?: boolean;
  onFileChange: (file: File | null) => void;
}

function FileAttachmentCard({
  id,
  name,
  label,
  required = false,
  accept,
  helperText,
  file,
  previewUrl,
  error,
  disabled,
  onFileChange,
}: FileAttachmentCardProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <div>
      <label htmlFor={id} className={LABEL}>
        {label}
        {required ? (
          <RequiredMark />
        ) : (
          <span className="ml-1 font-normal text-text-secondary">(optional)</span>
        )}
      </label>

      <div
        className={cn(
          "mt-2 rounded-xl border border-dashed bg-background p-4 transition-colors focus-within:border-[var(--gw-link)] focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[var(--gw-link)]",
          error ? "border-[var(--danger-text)]" : "border-border-strong"
        )}
      >
        <input
          ref={inputRef}
          id={id}
          name={name}
          type="file"
          accept={accept}
          disabled={disabled}
          aria-invalid={error ? "true" : undefined}
          aria-describedby={error ? `${id}-error` : `${id}-hint`}
          onChange={(e) => {
            const chosen = e.target.files?.[0] ?? null;
            onFileChange(chosen);
          }}
          className="sr-only"
        />

        {file ? (
          <div className="flex items-center gap-4">
            {previewUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={previewUrl}
                alt="Selected student photograph preview"
                className="size-16 shrink-0 rounded-lg border border-border object-cover"
              />
            ) : (
              <span className="flex size-12 shrink-0 items-center justify-center rounded-lg bg-[var(--gw-tint)] text-[var(--gw-link)]">
                <FileText className="size-5" aria-hidden="true" />
              </span>
            )}
            <div className="min-w-0 flex-1">
              <p className="truncate text-[14.5px] font-semibold text-foreground">{file.name}</p>
              <p className="mt-0.5 text-[13px] tabular-nums text-text-secondary">
                {formatFileSize(file.size)}
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-3">
                <label
                  htmlFor={id}
                  className="inline-flex min-h-9 cursor-pointer items-center text-[13.5px] font-semibold text-[var(--gw-link)] hover:underline"
                >
                  Change file
                </label>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => {
                    if (inputRef.current) inputRef.current.value = "";
                    onFileChange(null);
                  }}
                  className="inline-flex min-h-9 cursor-pointer items-center gap-1 text-[13.5px] font-medium text-text-secondary hover:text-[var(--danger-text)] disabled:opacity-50"
                >
                  <Trash2 className="size-3.5" aria-hidden="true" />
                  <span>Remove</span>
                </button>
              </div>
            </div>
          </div>
        ) : (
          <label
            htmlFor={id}
            className="flex min-h-14 cursor-pointer items-center justify-between gap-4"
          >
            <span className="flex items-center gap-3.5">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-[var(--gw-tint)] text-[var(--gw-link)]">
                <Upload className="size-4.5" aria-hidden="true" />
              </span>
              <span>
                <span className="block text-[14.5px] font-semibold text-foreground">
                  Choose file
                </span>
                <span id={`${id}-hint`} className="mt-0.5 block text-[13px] text-text-secondary">
                  {helperText}
                </span>
              </span>
            </span>
          </label>
        )}
      </div>

      {error && (
        <p id={`${id}-error`} role="alert" className={ERR}>
          {error}
        </p>
      )}
    </div>
  );
}

interface AdmissionFormProps {
  schoolName: string;
  academicYear: string;
  initialProgramme?: AdmissionProgramme;
  primaryButtonClass: string;
  secondaryButtonClass: string;
}

export function AdmissionForm({
  schoolName,
  academicYear,
  initialProgramme,
  primaryButtonClass,
  secondaryButtonClass,
}: AdmissionFormProps) {
  const formRef = useRef<HTMLFormElement>(null);
  const statusRef = useRef<HTMLDivElement>(null);
  const errorSummaryRef = useRef<HTMLDivElement>(null);
  const pendingFocusFieldRef = useRef<string | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const draftHydratedRef = useRef(false);
  const todayDhaka = getTodayDhakaIso();

  const baselineValues = useMemo(
    () => createInitialValues(academicYear, todayDhaka, initialProgramme ?? ""),
    [academicYear, todayDhaka, initialProgramme]
  );

  const [values, setValues] = useState<FormValues>(() => baselineValues);
  const [sameAsPresent, setSameAsPresent] = useState(false);
  const [currentStep, setCurrentStep] = useState(0);
  const [maxVisitedStep, setMaxVisitedStep] = useState(0);
  const [draftRestored, setDraftRestored] = useState(false);

  const [studentPhoto, setStudentPhoto] = useState<File | null>(null);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);
  const [birthCertFile, setBirthCertFile] = useState<File | null>(null);
  const [otherDocFile, setOtherDocFile] = useState<File | null>(null);

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [reference, setReference] = useState<string | null>(null);
  const [submittedSummary, setSubmittedSummary] = useState<SubmittedSummary | null>(null);
  const [copiedReference, setCopiedReference] = useState(false);

  const turnstileEnabled = isTurnstileClientEnabled();
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [turnstileReset, setTurnstileReset] = useState(0);

  const sessionOptions = Array.from(
    new Set([
      academicYear,
      /^\d{4}$/.test(academicYear)
        ? String(Number.parseInt(academicYear, 10) + 1)
        : String(Number.parseInt(todayDhaka.slice(0, 4), 10) + 1),
    ])
  );

  const isDirty = useMemo(
    () =>
      isFormValuesDirty(
        values,
        baselineValues,
        Boolean(studentPhoto || birthCertFile || otherDocFile)
      ),
    [values, baselineValues, studentPhoto, birthCertFile, otherDocFile]
  );

  useEffect(() => {
    try {
      const raw = window.sessionStorage.getItem(ADMISSION_DRAFT_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as StoredDraft;
        if (parsed && typeof parsed === "object" && parsed.values) {
          const base = createInitialValues(
            academicYear,
            getTodayDhakaIso(),
            initialProgramme ?? ""
          );
          const merged: FormValues = { ...base };
          for (const key of Object.keys(base) as Array<keyof FormValues>) {
            if (key === "quotas") {
              if (Array.isArray(parsed.values.quotas)) {
                merged.quotas = parsed.values.quotas.filter(
                  (q): q is string => typeof q === "string"
                );
              }
            } else if (key !== "website" && key !== "application_date") {
              const candidate = parsed.values[key];
              if (typeof candidate === "string") {
                merged[key] = candidate;
              }
            }
          }
          if (!merged.programme && initialProgramme) {
            merged.programme = initialProgramme;
          }
          if (isFormValuesDirty(merged, base, false)) {
            setValues(merged);
            setSameAsPresent(Boolean(parsed.sameAsPresent));
            const restoredStep =
              typeof parsed.currentStep === "number"
                ? Math.min(Math.max(0, Math.floor(parsed.currentStep)), ADMISSION_STEPS.length - 1)
                : 0;
            const restoredMax =
              typeof parsed.maxVisitedStep === "number"
                ? Math.min(
                    Math.max(restoredStep, Math.floor(parsed.maxVisitedStep)),
                    ADMISSION_STEPS.length - 1
                  )
                : restoredStep;
            setCurrentStep(restoredStep);
            setMaxVisitedStep(restoredMax);
            setDraftRestored(true);
          }
        }
      }
    } catch {
      // Ignore storage read/parse errors
    } finally {
      draftHydratedRef.current = true;
    }
  }, [academicYear, initialProgramme]);

  useEffect(() => {
    if (!draftHydratedRef.current || reference) return;
    try {
      if (!isDirty) {
        window.sessionStorage.removeItem(ADMISSION_DRAFT_STORAGE_KEY);
        return;
      }
      const {
        website: _ignoredHoneypot,
        father_nid: _omitFatherNid,
        mother_nid: _omitMotherNid,
        birth_certificate_no: _omitBirthCertNo,
        ...safeValues
      } = values;
      const payload: StoredDraft = {
        values: {
          ...safeValues,
          father_nid: "",
          mother_nid: "",
          birth_certificate_no: "",
        },
        sameAsPresent,
        currentStep,
        maxVisitedStep,
      };
      window.sessionStorage.setItem(
        ADMISSION_DRAFT_STORAGE_KEY,
        JSON.stringify(payload)
      );
    } catch {
      // Ignore storage quota / privacy mode errors
    }
  }, [values, sameAsPresent, currentStep, maxVisitedStep, isDirty, reference]);

  useEffect(() => {
    if (!isDirty || reference) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
    };
  }, [isDirty, reference]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!studentPhoto) {
      setPhotoPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(studentPhoto);
    setPhotoPreviewUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [studentPhoto]);

  useEffect(() => {
    if (!reference || !statusRef.current) return;
    statusRef.current.focus({ preventScroll: true });
    const reduceMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    statusRef.current.scrollIntoView({
      behavior: reduceMotion ? "auto" : "smooth",
      block: "nearest",
    });
  }, [reference]);

  const classOptions =
    values.programme && values.programme in PROGRAMME_CLASSES
      ? PROGRAMME_CLASSES[values.programme as AdmissionProgramme]
      : [];
  const groupEnabled = isGroupSelectable(values.programme, values.applying_class);
  const hasOtherQuota = values.quotas.includes("Other");

  const scrollFormTop = () => {
    if (!formRef.current) return;
    const reduceMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    formRef.current.scrollIntoView({
      behavior: reduceMotion ? "auto" : "smooth",
      block: "start",
    });
  };

  const clearErrors = (...keys: string[]) => {
    setErrors((prev) => {
      const hasAny = keys.some((k) => Boolean(prev[k]));
      if (!hasAny) return prev;
      const next = { ...prev };
      for (const k of keys) delete next[k];
      return next;
    });
  };

  const handleClearDraft = () => {
    try {
      window.sessionStorage.removeItem(ADMISSION_DRAFT_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
    setValues(createInitialValues(academicYear, getTodayDhakaIso(), initialProgramme ?? ""));
    setSameAsPresent(false);
    setStudentPhoto(null);
    setBirthCertFile(null);
    setOtherDocFile(null);
    setErrors({});
    setFormError(null);
    setCurrentStep(0);
    setMaxVisitedStep(0);
    setDraftRestored(false);
  };

  const setField =
    (key: TextFieldKey) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
      const value = e.target.value;
      setValues((prev) => {
        const next = { ...prev, [key]: value };
        if (key === "programme") {
          next.applying_class = "";
          next.academic_group = "General";
        } else if (key === "applying_class") {
          if (!isGroupSelectable(next.programme, value)) {
            next.academic_group = "General";
          }
        } else if (key === "present_address" && sameAsPresent) {
          next.permanent_address = value;
        }
        return next;
      });

      if (key === "programme") {
        clearErrors("programme", "applying_class", "academic_group");
      } else if (key === "present_address" && sameAsPresent) {
        clearErrors("present_address", "permanent_address");
      } else {
        clearErrors(key);
      }
    };

  const toggleSameAddress = (checked: boolean) => {
    setSameAsPresent(checked);
    if (checked) {
      setValues((prev) => ({
        ...prev,
        permanent_address: prev.present_address,
      }));
      clearErrors("permanent_address");
    }
  };

  const toggleQuota = (quota: string, checked: boolean) => {
    setValues((prev) => {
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
      clearErrors("other_quota_name");
    }
  };

  const focusFieldNow = (name: string) => {
    const el = formRef.current?.elements.namedItem(name);
    let target: HTMLElement | null = null;
    if (el instanceof HTMLInputElement && el.type === "hidden") {
      target = document.getElementById(`adm-${name}`);
    } else if (el && "focus" in el && typeof (el as HTMLElement).focus === "function") {
      target = el as HTMLElement;
    } else if (el instanceof RadioNodeList && el[0] instanceof HTMLElement) {
      target = el[0];
    } else {
      target = document.getElementById(`adm-${name}`);
    }
    if (!target) return;
    const reduceMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    target.focus({ preventScroll: true });
    target.scrollIntoView({
      behavior: reduceMotion ? "auto" : "smooth",
      block: "center",
    });
  };

  const focusField = (name: string) => {
    const targetStep = getStepForField(name);
    if (targetStep !== currentStep) {
      pendingFocusFieldRef.current = name;
      setCurrentStep(targetStep);
      setMaxVisitedStep((prev) => Math.max(prev, targetStep));
      return;
    }
    focusFieldNow(name);
  };

  useEffect(() => {
    if (!pendingFocusFieldRef.current) return;
    const fieldName = pendingFocusFieldRef.current;
    pendingFocusFieldRef.current = null;
    const rafId = window.requestAnimationFrame(() => {
      focusFieldNow(fieldName);
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [currentStep]);

  const focusErrorSummary = () => {
    window.requestAnimationFrame(() => {
      if (!errorSummaryRef.current) return;
      const reduceMotion =
        typeof window !== "undefined" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      errorSummaryRef.current.focus({ preventScroll: true });
      errorSummaryRef.current.scrollIntoView({
        behavior: reduceMotion ? "auto" : "smooth",
        block: "nearest",
      });
    });
  };

  const validateAllFields = () => {
    const effectiveGroup = isGroupSelectable(values.programme, values.applying_class)
      ? values.academic_group
      : "General";

    const parsed = admissionSchema.safeParse({
      ...values,
      academic_group: effectiveGroup,
      turnstile_token: turnstileToken,
    });

    const fieldErrors: Record<string, string> = {};
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? "form");
        if (!fieldErrors[key]) fieldErrors[key] = issue.message;
      }
    }

    for (const [k, msg] of Object.entries(collectCrossFieldErrors(values))) {
      if (!fieldErrors[k]) fieldErrors[k] = msg;
    }

    const photoErr = validateAdmissionFile(studentPhoto, "photo", true);
    if (photoErr) fieldErrors.student_photo = photoErr;

    const birthCertErr = validateAdmissionFile(birthCertFile, "document", false);
    if (birthCertErr) fieldErrors.birth_certificate_file = birthCertErr;

    const otherDocErr = validateAdmissionFile(otherDocFile, "document", false);
    if (otherDocErr) fieldErrors.other_document_file = otherDocErr;

    return { effectiveGroup, fieldErrors };
  };

  const handleNextStep = () => {
    setFormError(null);
    const { fieldErrors } = validateAllFields();
    const stepKeys = STEP_FIELDS[currentStep] ?? [];
    const stepErrors: Record<string, string> = {};
    for (const key of stepKeys) {
      if (fieldErrors[key]) stepErrors[key] = fieldErrors[key];
    }

    if (Object.keys(stepErrors).length > 0) {
      setErrors(stepErrors);
      focusErrorSummary();
      return;
    }

    setErrors({});
    const nextStep = Math.min(currentStep + 1, ADMISSION_STEPS.length - 1);
    setCurrentStep(nextStep);
    setMaxVisitedStep((prev) => Math.max(prev, nextStep));
    scrollFormTop();
  };

  const handlePreviousStep = () => {
    setFormError(null);
    setCurrentStep((prev) => Math.max(0, prev - 1));
    scrollFormTop();
  };

  const handleJumpToStep = (stepIndex: number) => {
    if (submitting || stepIndex === currentStep) return;
    if (stepIndex > maxVisitedStep) return;
    setFormError(null);
    setCurrentStep(stepIndex);
    scrollFormTop();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (currentStep < ADMISSION_STEPS.length - 1) {
      handleNextStep();
      return;
    }

    setFormError(null);
    const { effectiveGroup, fieldErrors } = validateAllFields();

    if (Object.keys(fieldErrors).length > 0) {
      setErrors(fieldErrors);
      const first = FIELD_ORDER.find((k) => fieldErrors[k]);
      if (first) {
        const errStep = getStepForField(first);
        if (errStep !== currentStep) {
          setCurrentStep(errStep);
          setMaxVisitedStep((prev) => Math.max(prev, errStep));
        }
      }
      focusErrorSummary();
      return;
    }

    if (turnstileEnabled && !turnstileToken) {
      setFormError("Please complete the security check before submitting.");
      return;
    }

    setErrors({});
    setSubmitting(true);
    try {
      const formData = new FormData();
      const scalarKeys: TextFieldKey[] = [
        "student_name",
        "student_name_bangla",
        "guardian_phone",
        "date_of_birth",
        "birth_certificate_no",
        "gender",
        "religion",
        "blood_group",
        "nationality",
        "father_name",
        "father_nid",
        "mother_name",
        "mother_nid",
        "present_address",
        "permanent_address",
        "academic_year",
        "programme",
        "applying_class",
        "shift",
        "application_date",
        "previous_institution",
        "secondary_guardian_name",
        "secondary_guardian_relation",
        "secondary_guardian_phone",
        "guardian_email",
        "other_quota_name",
        "message",
        "website",
      ];
      for (const k of scalarKeys) {
        formData.append(k, values[k]);
      }
      formData.append("academic_group", effectiveGroup);
      for (const q of values.quotas) {
        formData.append("quotas", q);
      }
      if (turnstileToken) {
        formData.append("turnstile_token", turnstileToken);
      }
      if (studentPhoto) {
        formData.append("student_photo", studentPhoto);
      }
      if (birthCertFile) {
        formData.append("birth_certificate_file", birthCertFile);
      }
      if (otherDocFile) {
        formData.append("other_document_file", otherDocFile);
      }

      const res = await fetch("/api/admission", {
        method: "POST",
        body: formData,
      });
      const body = (await res.json().catch(() => ({}))) as {
        reference?: string;
        error?: string;
        fields?: Record<string, string>;
      };

      if (res.ok && body.reference) {
        try {
          window.sessionStorage.removeItem(ADMISSION_DRAFT_STORAGE_KEY);
        } catch {
          // Ignore storage errors
        }
        setSubmittedSummary({
          reference: body.reference,
          studentName: values.student_name.trim(),
          guardianPhone: values.guardian_phone.trim(),
          academicYear: values.academic_year || academicYear,
          programme: values.programme,
          applyingClass: values.applying_class,
          shift: values.shift,
          academicGroup: effectiveGroup,
          fatherName: values.father_name.trim(),
          motherName: values.mother_name.trim(),
          applicationDate: values.application_date,
        });
        setReference(body.reference);
        setCopiedReference(false);
        setDraftRestored(false);
        setCurrentStep(0);
        setMaxVisitedStep(0);
        setValues(createInitialValues(academicYear, getTodayDhakaIso()));
        setSameAsPresent(false);
        setStudentPhoto(null);
        setBirthCertFile(null);
        setOtherDocFile(null);
        return;
      }

      if (body.fields) {
        setErrors(body.fields);
        const first = FIELD_ORDER.find((k) => body.fields?.[k]);
        if (first) {
          const errStep = getStepForField(first);
          if (errStep !== currentStep) {
            setCurrentStep(errStep);
            setMaxVisitedStep((prev) => Math.max(prev, errStep));
          }
        }
        focusErrorSummary();
      }
      setFormError(body.error || "Something went wrong. Please try again.");
      setTurnstileReset((n) => n + 1);
      setTurnstileToken(null);
    } catch {
      setFormError("The connection failed. Check your internet and try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyReference = async () => {
    if (!reference) return;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(reference);
      } else {
        const temp = document.createElement("textarea");
        temp.value = reference;
        temp.setAttribute("readonly", "");
        temp.style.position = "fixed";
        temp.style.opacity = "0";
        document.body.appendChild(temp);
        temp.select();
        document.execCommand("copy");
        document.body.removeChild(temp);
      }
      setCopiedReference(true);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedReference(false);
      }, 2500);
    } catch {
      // Ignore clipboard failures in restricted contexts
    }
  };

  const handlePrintConfirmation = () => {
    if (!reference) return;
    const summary: SubmittedSummary = submittedSummary ?? {
      reference,
      studentName: "",
      guardianPhone: "",
      academicYear,
      programme: "",
      applyingClass: "",
      shift: "",
      academicGroup: "",
      fatherName: "",
      motherName: "",
      applicationDate: todayDhaka,
    };
    printHtml(buildConfirmationPrintHtml(schoolName, summary), {
      title: `Admission Confirmation - ${reference}`,
    });
  };

  const orderedErrorEntries = useMemo(() => {
    const entries: Array<[string, string]> = [];
    const seen = new Set<string>();
    for (const key of FIELD_ORDER) {
      if (errors[key]) {
        entries.push([key, errors[key]]);
        seen.add(key);
      }
    }
    for (const [key, msg] of Object.entries(errors)) {
      if (!seen.has(key) && msg) {
        entries.push([key, msg]);
      }
    }
    return entries;
  }, [errors]);

  const fieldProps = (name: TextFieldKey) => {
    const describedBy = errors[name]
      ? `adm-${name}-error`
      : name === "guardian_phone"
        ? "adm-guardian_phone-hint"
        : name === "shift"
          ? "adm-shift-hint"
          : undefined;
    return {
      id: `adm-${name}`,
      name,
      value: values[name],
      onChange: setField(name),
      "aria-invalid": errors[name] ? (true as const) : undefined,
      "aria-describedby": describedBy,
      disabled: submitting,
    };
  };

  const error = (name: string) =>
    errors[name] ? (
      <p id={`adm-${name}-error`} role="alert" className={ERR}>
        {errors[name]}
      </p>
    ) : null;

  if (reference) {
    return (
      <div
        ref={statusRef}
        tabIndex={-1}
        role="status"
        className={cn(GW_CARD, "scroll-mt-24 p-8 outline-none sm:p-10")}
      >
        <span className="flex size-12 items-center justify-center rounded-full bg-[var(--gw-tint)] text-[var(--gw-link)]">
          <Check className="size-6" strokeWidth={2.25} aria-hidden="true" />
        </span>
        <h2 className="gw-display mt-6 text-[28px] leading-tight">Application recorded</h2>
        <p className="mt-3 max-w-[56ch] text-[16.5px] leading-[1.65] text-text-secondary">
          Your admission application for the {submittedSummary?.academicYear || academicYear}{" "}
          session has been recorded{schoolName ? ` at ${schoolName}` : ""}. Our office will
          call the guardian&rsquo;s mobile number with the admission test date and fee details.
          Please note down this reference number.
        </p>

        <div className="mt-6 flex flex-wrap items-center gap-3">
          <p className="inline-block rounded-lg border border-border-strong bg-background px-4 py-3 font-mono text-xl font-semibold tracking-wide tabular-nums">
            {reference}
          </p>
          <button
            type="button"
            onClick={() => void handleCopyReference()}
            className={cn(secondaryButtonClass, "min-h-12 cursor-pointer px-4")}
          >
            {copiedReference ? (
              <>
                <Check className="size-4 text-[var(--success-text)]" aria-hidden="true" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="size-4" aria-hidden="true" />
                <span>Copy reference</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={handlePrintConfirmation}
            className={cn(secondaryButtonClass, "min-h-12 cursor-pointer px-4")}
          >
            <Printer className="size-4" aria-hidden="true" />
            <span>Print confirmation</span>
          </button>
        </div>

        <span className="sr-only" aria-live="polite">
          {copiedReference ? `Reference number ${reference} copied to clipboard.` : ""}
        </span>

        {submittedSummary && (
          <dl className="mt-6 grid gap-x-6 gap-y-3 border-t border-border pt-6 text-[14.5px] sm:grid-cols-2">
            <div>
              <dt className="text-[13px] font-medium text-text-secondary">Student name</dt>
              <dd className="mt-0.5 font-semibold text-foreground">
                {submittedSummary.studentName}
              </dd>
            </div>
            <div>
              <dt className="text-[13px] font-medium text-text-secondary">Guardian mobile</dt>
              <dd className="mt-0.5 font-semibold text-foreground tabular-nums">
                {submittedSummary.guardianPhone}
              </dd>
            </div>
            <div>
              <dt className="text-[13px] font-medium text-text-secondary">Programme and class</dt>
              <dd className="mt-0.5 font-semibold text-foreground">
                {submittedSummary.programme} — {submittedSummary.applyingClass}
              </dd>
            </div>
            <div>
              <dt className="text-[13px] font-medium text-text-secondary">Shift</dt>
              <dd className="mt-0.5 font-semibold text-foreground">
                {submittedSummary.shift}
              </dd>
            </div>
          </dl>
        )}

        <div className="mt-8 border-t border-border pt-6">
          <button
            type="button"
            onClick={() => {
              setReference(null);
              setSubmittedSummary(null);
              setCopiedReference(false);
              setTurnstileReset((n) => n + 1);
              setTurnstileToken(null);
            }}
            className={cn(primaryButtonClass, "cursor-pointer")}
          >
            Submit another application
          </button>
        </div>
      </div>
    );
  }

  const progressPercent = Math.round(((currentStep + 1) / ADMISSION_STEPS.length) * 100);
  const effectiveGroupDisplay = groupEnabled ? values.academic_group : "General";

  return (
    <form
      ref={formRef}
      onSubmit={handleSubmit}
      noValidate
      aria-describedby={formError ? "adm-form-error" : undefined}
      className={cn(GW_CARD, "scroll-mt-24 p-6 sm:p-9")}
    >
      {/* Top Progress Indicator (Goal-Gradient Effect) */}
      <div className="mb-7 border-b border-border pb-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="text-[13.5px] font-semibold text-[var(--gw-link)] tabular-nums">
            Step {currentStep + 1} of {ADMISSION_STEPS.length}
          </p>
          <p className="text-[13px] font-medium text-text-secondary tabular-nums">
            {progressPercent}% complete
          </p>
        </div>

        <div
          role="progressbar"
          aria-label="Admission form progress"
          aria-valuemin={1}
          aria-valuemax={ADMISSION_STEPS.length}
          aria-valuenow={currentStep + 1}
          className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-secondary"
        >
          <div
            className="h-full rounded-full bg-[var(--gw-link)] transition-[width] duration-200 motion-reduce:transition-none"
            style={{ width: `${progressPercent}%` }}
          />
        </div>

        <ol className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {ADMISSION_STEPS.map((step, index) => {
            const isCurrent = index === currentStep;
            const isCompleted = index < currentStep;
            const isReachable = index <= maxVisitedStep && !submitting;
            return (
              <li key={step.id}>
                <button
                  type="button"
                  disabled={!isReachable}
                  aria-current={isCurrent ? "step" : undefined}
                  onClick={() => handleJumpToStep(index)}
                  className={cn(
                    "flex min-h-11 w-full items-center gap-2 rounded-lg border px-3 py-2 text-left text-[13.5px] font-semibold transition-colors motion-reduce:transition-none",
                    isCurrent
                      ? "border-[var(--gw-link)] bg-[var(--gw-tint)] text-[var(--gw-link)]"
                      : isReachable
                        ? "cursor-pointer border-border bg-background text-foreground hover:border-[var(--gw-link)] hover:text-[var(--gw-link)]"
                        : "cursor-not-allowed border-border bg-background/60 text-text-muted opacity-70"
                  )}
                >
                  <span
                    className={cn(
                      "flex size-5 shrink-0 items-center justify-center rounded-full text-[12px] tabular-nums",
                      isCurrent
                        ? "bg-[var(--gw-btn-bg)] text-[var(--gw-btn-fg)]"
                        : isCompleted
                          ? "bg-[var(--gw-tint)] text-[var(--gw-link)]"
                          : "bg-secondary text-text-secondary"
                    )}
                    aria-hidden="true"
                  >
                    {isCompleted ? (
                      <Check className="size-3.5" strokeWidth={2.5} />
                    ) : (
                      index + 1
                    )}
                  </span>
                  <span className="truncate">{step.title}</span>
                </button>
              </li>
            );
          })}
        </ol>

        {draftRestored && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-background px-3.5 py-2.5 text-[13.5px] text-text-secondary">
            <span>Draft restored from this session.</span>
            <button
              type="button"
              onClick={handleClearDraft}
              disabled={submitting}
              className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 font-semibold text-[var(--gw-link)] hover:underline disabled:opacity-50"
            >
              <RotateCcw className="size-3.5" aria-hidden="true" />
              <span>Clear draft</span>
            </button>
          </div>
        )}
      </div>

      {/* Accessible Focusable Top Error Summary */}
      {orderedErrorEntries.length > 0 && (
        <div
          ref={errorSummaryRef}
          tabIndex={-1}
          role="alert"
          aria-labelledby="adm-error-summary-heading"
          className={cn(
            SURFACE_ALERT_DANGER,
            "mb-6 p-4 outline-none focus-visible:ring-2 focus-visible:ring-[var(--danger-text)]"
          )}
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 size-4.5 shrink-0" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <p id="adm-error-summary-heading" className="text-[14.5px] font-semibold">
                Please fix {orderedErrorEntries.length}{" "}
                {orderedErrorEntries.length === 1 ? "field" : "fields"} before continuing
              </p>
              <ul className="mt-2 space-y-1 text-[13.5px]">
                {orderedErrorEntries.map(([key, msg]) => (
                  <li key={key}>
                    <button
                      type="button"
                      onClick={() => focusField(key)}
                      className="cursor-pointer text-left font-medium underline underline-offset-2 hover:opacity-80"
                    >
                      {FIELD_LABELS[key] ?? key}: {msg}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* Step 1: Student & Parents */}
      {currentStep === 0 && (
        <>
          <fieldset className="grid gap-x-6 gap-y-5 sm:grid-cols-2">
            <legend className="gw-display mb-5 text-2xl leading-tight sm:col-span-2">
              Student information
            </legend>

        <div>
          <label htmlFor="adm-student_name" className={LABEL}>
            Student name (English)
            <RequiredMark />
          </label>
          <input
            {...fieldProps("student_name")}
            type="text"
            autoComplete="off"
            className={FIELD}
          />
          {error("student_name")}
        </div>

        <div>
          <label htmlFor="adm-student_name_bangla" className={LABEL}>
            Student name (Bangla){" "}
            <span className="font-normal text-text-secondary">(optional)</span>
          </label>
          <input
            {...fieldProps("student_name_bangla")}
            type="text"
            autoComplete="off"
            className={FIELD}
          />
          {errors.student_name_bangla ? (
            error("student_name_bangla")
          ) : (
            <p className={HINT}>Optional. Enter in Bangla script if available.</p>
          )}
        </div>

        <div>
          <label htmlFor="adm-guardian_phone" className={LABEL}>
            Guardian mobile number
            <RequiredMark />
          </label>
          <input
            {...fieldProps("guardian_phone")}
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            placeholder="017XXXXXXXX"
            className={FIELD}
          />
          {errors.guardian_phone ? (
            error("guardian_phone")
          ) : (
            <p id="adm-guardian_phone-hint" className={HINT}>
              11-digit mobile number. The office will call this number.
            </p>
          )}
        </div>

        <div>
          <label htmlFor="adm-date_of_birth" className={LABEL}>
            Date of birth
            <RequiredMark />
          </label>
          <DatePicker
            id="adm-date_of_birth"
            name="date_of_birth"
            value={values.date_of_birth}
            onChange={(next) => {
              setValues((prev) => ({ ...prev, date_of_birth: next }));
              clearErrors("date_of_birth");
            }}
            placeholder="Select date of birth"
            max={todayDhaka}
            clearable
            disabled={submitting}
            aria-invalid={errors.date_of_birth ? true : undefined}
            aria-describedby={errors.date_of_birth ? "adm-date_of_birth-error" : undefined}
            className="mt-2 h-12 scroll-mt-28 border-border-strong bg-background px-3.5 text-[16px] md:text-[16px] hover:border-[var(--gw-link)] hover:bg-background focus-visible:border-[var(--gw-link)] data-[state=open]:border-[var(--gw-link)] data-[invalid=true]:border-[var(--danger-text)]"
            popoverClassName="w-[300px] rounded-2xl p-3.5"
          />
          {error("date_of_birth")}
        </div>

        <div>
          <label htmlFor="adm-birth_certificate_no" className={LABEL}>
            Birth registration number{" "}
            <span className="font-normal text-text-secondary">(optional)</span>
          </label>
          <input
            {...fieldProps("birth_certificate_no")}
            type="text"
            autoComplete="off"
            placeholder="17-digit birth registration no."
            className={FIELD}
          />
          {error("birth_certificate_no")}
        </div>

        <div>
          <span className={LABEL}>
            Gender
            <RequiredMark />
          </span>
          <div
            id="adm-gender"
            role="radiogroup"
            aria-label="Gender"
            aria-invalid={Boolean(errors.gender)}
            aria-describedby={errors.gender ? "adm-gender-error" : undefined}
            className="mt-2 grid grid-cols-2 gap-3"
          >
            {ADMISSION_GENDERS.map((g) => {
              const checked = values.gender === g;
              return (
                <label
                  key={g}
                  className={cn(
                    "flex h-12 cursor-pointer items-center justify-center gap-2 rounded-lg border text-[15px] font-medium transition-colors focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[var(--gw-link)]",
                    checked
                      ? "border-[var(--gw-link)] bg-[var(--gw-tint)] text-[var(--gw-link)]"
                      : errors.gender
                        ? "border-[var(--danger-text)] bg-background text-foreground hover:border-[var(--gw-link)]"
                        : "border-border-strong bg-background text-foreground hover:border-[var(--gw-link)]",
                    submitting && "cursor-not-allowed opacity-60"
                  )}
                >
                  <input
                    type="radio"
                    name="gender"
                    value={g}
                    checked={checked}
                    disabled={submitting}
                    onChange={setField("gender")}
                    className="sr-only"
                  />
                  <span>{g}</span>
                </label>
              );
            })}
          </div>
          {error("gender")}
        </div>

        <div>
          <label htmlFor="adm-religion" className={LABEL}>
            Religion
            <RequiredMark />
          </label>
          <select {...fieldProps("religion")} className={FIELD}>
            <option value="">Select</option>
            {ADMISSION_RELIGIONS.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
          {error("religion")}
        </div>

        <div>
          <label htmlFor="adm-blood_group" className={LABEL}>
            Blood group
            <RequiredMark />
          </label>
          <select {...fieldProps("blood_group")} className={FIELD}>
            <option value="">Select</option>
            {ADMISSION_BLOOD_GROUPS.map((bg) => (
              <option key={bg} value={bg}>
                {bg}
              </option>
            ))}
          </select>
          {error("blood_group")}
        </div>

        <div className="sm:col-span-2">
          <label htmlFor="adm-nationality" className={LABEL}>
            Nationality
            <RequiredMark />
          </label>
          <input
            {...fieldProps("nationality")}
            type="text"
            autoComplete="country-name"
            className={FIELD}
          />
          {error("nationality")}
        </div>
      </fieldset>

      {/* 2. Parents and Address */}
      <fieldset className="mt-9 grid gap-x-6 gap-y-5 border-t border-border pt-8 sm:grid-cols-2">
        <legend className="gw-display mb-5 text-2xl leading-tight sm:col-span-2">
          Parents and address
        </legend>

        <div>
          <label htmlFor="adm-father_name" className={LABEL}>
            Father’s name (English)
            <RequiredMark />
          </label>
          <input
            {...fieldProps("father_name")}
            type="text"
            autoComplete="off"
            className={FIELD}
          />
          {error("father_name")}
        </div>

        <div>
          <label htmlFor="adm-father_nid" className={LABEL}>
            Father’s NID or Passport number
            <RequiredMark />
          </label>
          <input
            {...fieldProps("father_nid")}
            type="text"
            autoComplete="off"
            className={FIELD}
          />
          {error("father_nid")}
        </div>

        <div>
          <label htmlFor="adm-mother_name" className={LABEL}>
            Mother’s name (English)
            <RequiredMark />
          </label>
          <input
            {...fieldProps("mother_name")}
            type="text"
            autoComplete="off"
            className={FIELD}
          />
          {error("mother_name")}
        </div>

        <div>
          <label htmlFor="adm-mother_nid" className={LABEL}>
            Mother’s NID or Passport number
            <RequiredMark />
          </label>
          <input
            {...fieldProps("mother_nid")}
            type="text"
            autoComplete="off"
            className={FIELD}
          />
          {error("mother_nid")}
        </div>

        <div className="sm:col-span-2">
          <label htmlFor="adm-present_address" className={LABEL}>
            Present address
            <RequiredMark />
          </label>
          <textarea
            {...fieldProps("present_address")}
            rows={2}
            autoComplete="street-address"
            placeholder="House or village, post office, upazila, district"
            className={cn(FIELD, "h-auto min-h-[84px] py-3")}
          />
          {error("present_address")}
        </div>

        <div className="sm:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label htmlFor="adm-permanent_address" className={LABEL}>
              Permanent address
              <RequiredMark />
            </label>
            <div className="flex items-center gap-2.5">
              <Checkbox
                id="adm-same-address"
                checked={sameAsPresent}
                disabled={submitting}
                onCheckedChange={(checked) => toggleSameAddress(checked === true)}
                className={CHECKBOX_CLS}
              />
              <label
                htmlFor="adm-same-address"
                className="cursor-pointer text-[14px] font-medium text-text-secondary select-none"
              >
                Same as present address
              </label>
            </div>
          </div>
          <textarea
            {...fieldProps("permanent_address")}
            rows={2}
            readOnly={sameAsPresent}
            placeholder="Village, union or ward, upazila, district"
            className={cn(FIELD, "h-auto min-h-[84px] py-3")}
          />
          {error("permanent_address")}
        </div>
      </fieldset>
        </>
      )}

      {/* Step 2: Academic & Shift */}
      {currentStep === 1 && (
      <fieldset className="grid gap-x-6 gap-y-5 sm:grid-cols-2">
        <legend className="gw-display mb-5 text-2xl leading-tight sm:col-span-2">
          Academic information
        </legend>

        <div>
          <label htmlFor="adm-academic_year" className={LABEL}>
            Academic session
            <RequiredMark />
          </label>
          <select {...fieldProps("academic_year")} className={FIELD}>
            {sessionOptions.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
          {error("academic_year")}
        </div>

        <div>
          <label htmlFor="adm-programme" className={LABEL}>
            Programme
            <RequiredMark />
          </label>
          <select {...fieldProps("programme")} className={FIELD}>
            <option value="">Select</option>
            {ADMISSION_PROGRAMMES.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
          {error("programme")}
        </div>

        <div>
          <label htmlFor="adm-applying_class" className={LABEL}>
            Class applying for
            <RequiredMark />
          </label>
          <select
            {...fieldProps("applying_class")}
            disabled={submitting || classOptions.length === 0}
            className={FIELD}
          >
            <option value="">
              {classOptions.length === 0 ? "Choose a programme first" : "Select"}
            </option>
            {classOptions.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          {error("applying_class")}
        </div>

        <div>
          <label htmlFor="adm-shift" className={LABEL}>
            Shift
            <RequiredMark />
          </label>
          <select {...fieldProps("shift")} className={FIELD}>
            <option value="">Select</option>
            {ADMISSION_SHIFTS.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          {errors.shift ? (
            error("shift")
          ) : (
            <p id="adm-shift-hint" className={HINT}>
              Apply separately if applying for another shift.
            </p>
          )}
        </div>

        <div>
          <label htmlFor="adm-academic_group" className={LABEL}>
            Group
            {groupEnabled && <RequiredMark />}
          </label>
          <select
            {...fieldProps("academic_group")}
            disabled={submitting || !groupEnabled}
            className={FIELD}
          >
            {(groupEnabled ? ADMISSION_GROUPS : (["General"] as const)).map((grp) => (
              <option key={grp} value={grp}>
                {grp}
              </option>
            ))}
          </select>
          {errors.academic_group ? (
            error("academic_group")
          ) : (
            <p className={HINT}>
              {groupEnabled
                ? "Choose General, Science, or Muzabbid."
                : "Group selection applies to Dakhil Class 9 and Class 10."}
            </p>
          )}
        </div>

        <div>
          <label htmlFor="adm-application_date" className={LABEL}>
            Application date
          </label>
          <input
            {...fieldProps("application_date")}
            type="text"
            readOnly
            className={cn(FIELD, "tabular-nums")}
          />
          {error("application_date")}
        </div>

        <div className="sm:col-span-2">
          <label htmlFor="adm-previous_institution" className={LABEL}>
            Previous school or madrasah{" "}
            <span className="font-normal text-text-secondary">(optional)</span>
          </label>
          <input
            {...fieldProps("previous_institution")}
            type="text"
            autoComplete="off"
            className={FIELD}
          />
          {error("previous_institution")}
        </div>
      </fieldset>
      )}

      {/* Step 3: Optional Guardian & Quotas */}
      {currentStep === 2 && (
        <>
      <fieldset className="grid gap-x-6 gap-y-5 sm:grid-cols-2">
        <legend className="gw-display mb-5 text-2xl leading-tight sm:col-span-2">
          Local or secondary guardian{" "}
          <span className="font-sans text-[15px] font-normal text-text-secondary">
            (optional)
          </span>
        </legend>

        <div>
          <label htmlFor="adm-secondary_guardian_name" className={LABEL}>
            Guardian name
          </label>
          <input
            {...fieldProps("secondary_guardian_name")}
            type="text"
            autoComplete="off"
            className={FIELD}
          />
          {error("secondary_guardian_name")}
        </div>

        <div>
          <label htmlFor="adm-secondary_guardian_relation" className={LABEL}>
            Relationship
          </label>
          <input
            {...fieldProps("secondary_guardian_relation")}
            type="text"
            autoComplete="off"
            placeholder="e.g. Uncle, Elder brother"
            className={FIELD}
          />
          {error("secondary_guardian_relation")}
        </div>

        <div>
          <label htmlFor="adm-secondary_guardian_phone" className={LABEL}>
            Mobile number
          </label>
          <input
            {...fieldProps("secondary_guardian_phone")}
            type="tel"
            inputMode="tel"
            autoComplete="off"
            placeholder="017XXXXXXXX"
            className={FIELD}
          />
          {error("secondary_guardian_phone")}
        </div>

        <div>
          <label htmlFor="adm-guardian_email" className={LABEL}>
            Email address
          </label>
          <input
            {...fieldProps("guardian_email")}
            type="email"
            autoComplete="email"
            className={FIELD}
          />
          {error("guardian_email")}
        </div>
      </fieldset>

      {/* 5. Quota Information */}
      <fieldset className="mt-9 border-t border-border pt-8">
        <legend className="gw-display mb-4 text-2xl leading-tight">
          Quota information{" "}
          <span className="font-sans text-[15px] font-normal text-text-secondary">
            (optional)
          </span>
        </legend>

        <div className="flex flex-wrap gap-3">
          {ADMISSION_QUOTAS.map((quota) => {
            const quotaId = `adm-quota-${quota.toLowerCase().replace(/\s+/g, "-")}`;
            const checked = values.quotas.includes(quota);
            return (
              <label
                key={quota}
                htmlFor={quotaId}
                className={cn(
                  "inline-flex min-h-12 cursor-pointer items-center gap-3 whitespace-nowrap rounded-lg border px-4 text-[14.5px] font-medium transition-colors select-none",
                  checked
                    ? "border-[var(--gw-link)] bg-[var(--gw-tint)] text-foreground"
                    : "border-border-strong bg-background text-foreground hover:border-[var(--gw-link)]"
                )}
              >
                <Checkbox
                  id={quotaId}
                  checked={checked}
                  disabled={submitting}
                  onCheckedChange={(state) => toggleQuota(quota, state === true)}
                  className={CHECKBOX_CLS}
                />
                <span>{quota}</span>
              </label>
            );
          })}
        </div>

        {hasOtherQuota && (
          <div className="mt-5 max-w-md">
            <label htmlFor="adm-other_quota_name" className={LABEL}>
              Other quota name
              <RequiredMark />
            </label>
            <input
              {...fieldProps("other_quota_name")}
              type="text"
              autoComplete="off"
              placeholder="Specify quota category"
              className={FIELD}
            />
            {error("other_quota_name")}
          </div>
        )}
      </fieldset>
        </>
      )}

      {/* Step 4: Documents & Review */}
      {currentStep === 3 && (
        <>
      <fieldset className="grid gap-x-6 gap-y-5">
        <legend className="gw-display mb-4 text-2xl leading-tight">
          Attached files
        </legend>

        <FileAttachmentCard
          id="adm-student_photo"
          name="student_photo"
          label="Student photograph"
          required
          accept="image/jpeg,image/png,image/webp"
          helperText="JPG, PNG, or WebP image up to 2 MB."
          file={studentPhoto}
          previewUrl={photoPreviewUrl}
          error={errors.student_photo}
          disabled={submitting}
          onFileChange={(file) => {
            setStudentPhoto(file);
            clearErrors("student_photo");
          }}
        />

        <div className="grid gap-x-6 gap-y-5 sm:grid-cols-2">
          <FileAttachmentCard
            id="adm-birth_certificate_file"
            name="birth_certificate_file"
            label="Birth registration or NID copy"
            accept="image/jpeg,image/png,image/webp,application/pdf"
            helperText="JPG, PNG, WebP, or PDF up to 5 MB."
            file={birthCertFile}
            error={errors.birth_certificate_file}
            disabled={submitting}
            onFileChange={(file) => {
              setBirthCertFile(file);
              clearErrors("birth_certificate_file");
            }}
          />

          <FileAttachmentCard
            id="adm-other_document_file"
            name="other_document_file"
            label="Other document"
            accept="image/jpeg,image/png,image/webp,application/pdf"
            helperText="Transfer certificate or marksheet, up to 5 MB."
            file={otherDocFile}
            error={errors.other_document_file}
            disabled={submitting}
            onFileChange={(file) => {
              setOtherDocFile(file);
              clearErrors("other_document_file");
            }}
          />
        </div>

        <div className="pt-2">
          <label htmlFor="adm-message" className={LABEL}>
            Notes for the office{" "}
            <span className="font-normal text-text-secondary">(optional)</span>
          </label>
          <textarea
            {...fieldProps("message")}
            rows={3}
            placeholder="Residential seat request, health notes, or any question for the office"
            className={cn(FIELD, "h-auto min-h-[96px] py-3")}
          />
          {error("message")}
        </div>
      </fieldset>

      {/* Application review summary */}
      <section
        aria-labelledby="adm-review-heading"
        className="mt-9 border-t border-border pt-8"
      >
        <h2 id="adm-review-heading" className="gw-display text-2xl leading-tight">
          Review details
        </h2>
        <p className="mt-1.5 text-[14px] text-text-secondary">
          Check the details below before submitting. You can jump back to edit any section.
        </p>

        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <div className="rounded-xl border border-border bg-background p-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[14.5px] font-semibold text-foreground">
                Student &amp; parents
              </h3>
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleJumpToStep(0)}
                className="min-h-9 cursor-pointer px-1 text-[13.5px] font-semibold text-[var(--gw-link)] hover:underline disabled:opacity-50"
              >
                Edit
              </button>
            </div>
            <dl className="mt-2.5 space-y-1.5 text-[13.5px]">
              <div className="flex justify-between gap-3">
                <dt className="text-text-secondary">Student</dt>
                <dd className="text-right font-medium text-foreground">
                  {values.student_name || "—"}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-text-secondary">Guardian mobile</dt>
                <dd className="text-right font-medium text-foreground tabular-nums">
                  {values.guardian_phone || "—"}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-text-secondary">Date of birth</dt>
                <dd className="text-right font-medium text-foreground tabular-nums">
                  {values.date_of_birth || "—"}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-text-secondary">Parents</dt>
                <dd className="text-right font-medium text-foreground">
                  {[values.father_name, values.mother_name].filter(Boolean).join(" & ") || "—"}
                </dd>
              </div>
            </dl>
          </div>

          <div className="rounded-xl border border-border bg-background p-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[14.5px] font-semibold text-foreground">
                Academic &amp; shift
              </h3>
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleJumpToStep(1)}
                className="min-h-9 cursor-pointer px-1 text-[13.5px] font-semibold text-[var(--gw-link)] hover:underline disabled:opacity-50"
              >
                Edit
              </button>
            </div>
            <dl className="mt-2.5 space-y-1.5 text-[13.5px]">
              <div className="flex justify-between gap-3">
                <dt className="text-text-secondary">Session</dt>
                <dd className="text-right font-medium text-foreground tabular-nums">
                  {values.academic_year || "—"}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-text-secondary">Programme</dt>
                <dd className="text-right font-medium text-foreground">
                  {values.programme || "—"}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-text-secondary">Class &amp; shift</dt>
                <dd className="text-right font-medium text-foreground">
                  {[values.applying_class, values.shift].filter(Boolean).join(" · ") || "—"}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-text-secondary">Group</dt>
                <dd className="text-right font-medium text-foreground">
                  {effectiveGroupDisplay}
                </dd>
              </div>
            </dl>
          </div>
        </div>
      </section>
        </>
      )}

      {/* Honeypot: hidden from people and assistive technology. */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
        <label htmlFor="adm-website">Website</label>
        <input
          id="adm-website"
          name="website"
          type="text"
          tabIndex={-1}
          autoComplete="off"
          value={values.website}
          onChange={setField("website")}
        />
      </div>

      {currentStep === ADMISSION_STEPS.length - 1 && turnstileEnabled && (
        <div className="mt-7">
          <TurnstileWidget
            action="admission_apply"
            onTokenChange={setTurnstileToken}
            resetSignal={turnstileReset}
          />
        </div>
      )}

      {formError && (
        <p
          id="adm-form-error"
          role="alert"
          className="mt-6 rounded-lg border border-[var(--danger-text)] px-4 py-3 text-[15px] font-medium text-[var(--danger-text)]"
        >
          {formError}
        </p>
      )}

      <div className="mt-8 flex flex-col gap-4 border-t border-border pt-6">
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
          {currentStep > 0 ? (
            <button
              type="button"
              disabled={submitting}
              onClick={handlePreviousStep}
              className={cn(
                secondaryButtonClass,
                "cursor-pointer disabled:cursor-not-allowed disabled:opacity-60"
              )}
            >
              <ArrowLeft className="size-4" aria-hidden="true" />
              <span>Back</span>
            </button>
          ) : (
            <span className="hidden sm:block" aria-hidden="true" />
          )}

          {currentStep < ADMISSION_STEPS.length - 1 ? (
            <button
              type="button"
              disabled={submitting}
              onClick={handleNextStep}
              className={cn(
                primaryButtonClass,
                "cursor-pointer disabled:cursor-not-allowed disabled:opacity-60"
              )}
            >
              <span>Continue</span>
              <ArrowRight className="size-4" aria-hidden="true" />
            </button>
          ) : (
            <button
              type="submit"
              disabled={submitting}
              className={cn(
                primaryButtonClass,
                "cursor-pointer disabled:cursor-not-allowed disabled:opacity-60"
              )}
            >
              {submitting ? "Sending application…" : "Submit application"}
            </button>
          )}
        </div>

        {currentStep === ADMISSION_STEPS.length - 1 && (
          <p className="text-[13.5px] leading-snug text-text-secondary">
            Submitting this form does not confirm a seat. The office will contact the
            guardian.
          </p>
        )}
      </div>
    </form>
  );
}
