"use client";

import * as React from "react";
import { useEffect, useRef, useState } from "react";
import { Check, FileText, Trash2, Upload } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { DatePicker } from "@/components/ui/date-picker";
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
import { cn } from "@/lib/utils";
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
  const todayDhaka = getTodayDhakaIso();

  const [values, setValues] = useState<FormValues>(() =>
    createInitialValues(academicYear, todayDhaka, initialProgramme ?? "")
  );
  const [sameAsPresent, setSameAsPresent] = useState(false);
  const [studentPhoto, setStudentPhoto] = useState<File | null>(null);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);
  const [birthCertFile, setBirthCertFile] = useState<File | null>(null);
  const [otherDocFile, setOtherDocFile] = useState<File | null>(null);

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [reference, setReference] = useState<string | null>(null);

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

  const clearErrors = (...keys: string[]) => {
    setErrors((prev) => {
      const hasAny = keys.some((k) => Boolean(prev[k]));
      if (!hasAny) return prev;
      const next = { ...prev };
      for (const k of keys) delete next[k];
      return next;
    });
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

  const focusField = (name: string) => {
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
    target.focus({ preventScroll: true });
    target.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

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

    if (Object.keys(fieldErrors).length > 0) {
      setErrors(fieldErrors);
      const first = FIELD_ORDER.find((k) => fieldErrors[k]);
      if (first) focusField(first);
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
        setReference(body.reference);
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
        if (first) focusField(first);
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
          Your admission application for the {academicYear} session has been recorded at{" "}
          {schoolName}. Our office will call the guardian’s mobile number with the
          admission test date and fee details. Please note down this reference number.
        </p>
        <p className="mt-6 inline-block rounded-lg border border-border-strong bg-background px-4 py-3 font-mono text-[20px] font-semibold tracking-wide">
          {reference}
        </p>
        <div className="mt-8">
          <button
            type="button"
            onClick={() => {
              setReference(null);
              setTurnstileReset((n) => n + 1);
              setTurnstileToken(null);
            }}
            className={cn(secondaryButtonClass, "cursor-pointer")}
          >
            Submit another application
          </button>
        </div>
      </div>
    );
  }

  return (
    <form
      ref={formRef}
      onSubmit={handleSubmit}
      noValidate
      aria-describedby={formError ? "adm-form-error" : undefined}
      className={cn(GW_CARD, "p-6 sm:p-9")}
    >
      {/* 1. Student Information */}
      <fieldset className="grid gap-x-6 gap-y-5 sm:grid-cols-2">
        <legend className="gw-display mb-5 text-[24px] leading-tight sm:col-span-2">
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
            role="radiogroup"
            aria-label="Gender"
            className="mt-2 grid grid-cols-2 gap-3"
          >
            {ADMISSION_GENDERS.map((g) => {
              const checked = values.gender === g;
              return (
                <label
                  key={g}
                  className={cn(
                    "flex h-12 cursor-pointer items-center justify-center gap-2 rounded-lg border text-[15px] font-medium transition-colors",
                    checked
                      ? "border-[var(--gw-link)] bg-[var(--gw-tint)] text-[var(--gw-link)]"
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
        <legend className="gw-display mb-5 text-[24px] leading-tight sm:col-span-2">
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

      {/* 3. Academic Information */}
      <fieldset className="mt-9 grid gap-x-6 gap-y-5 border-t border-border pt-8 sm:grid-cols-2">
        <legend className="gw-display mb-5 text-[24px] leading-tight sm:col-span-2">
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

      {/* 4. Local or Secondary Guardian */}
      <fieldset className="mt-9 grid gap-x-6 gap-y-5 border-t border-border pt-8 sm:grid-cols-2">
        <legend className="gw-display mb-5 text-[24px] leading-tight sm:col-span-2">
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
        <legend className="gw-display mb-4 text-[24px] leading-tight">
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

      {/* 6. Attached Files & Notes */}
      <fieldset className="mt-9 grid gap-x-6 gap-y-5 border-t border-border pt-8">
        <legend className="gw-display mb-4 text-[24px] leading-tight">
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

      {turnstileEnabled && (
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

      <div className="mt-8 flex flex-col gap-4 border-t border-border pt-6 sm:flex-row sm:items-center sm:justify-between">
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
        <p className="max-w-[42ch] text-[13.5px] leading-snug text-text-secondary">
          Submitting this form does not confirm a seat. The office will contact the
          guardian.
        </p>
      </div>
    </form>
  );
}
