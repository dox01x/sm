import { z } from "zod";
import { sanitizeLogoUrl } from "@/lib/utils";
import { normalizeBengaliDigits } from "@/lib/utils";
import {
  ADMISSION_PROGRAMMES,
  ADMISSION_QUOTAS,
  ADMISSION_RELIGIONS,
  ADMISSION_SHIFTS,
} from "@/lib/admission";

export const ACADEMIC_GROUPS = [
  "Science",
  "Arts",
  "Commerce",
  "Muzabbid",
] as const;
export type AcademicGroup = (typeof ACADEMIC_GROUPS)[number];

const uuidField = (label: string) => z.uuid(`${label} selection is required`);

/** Trims input, then validates the trimmed value. */
const trimmed = (schema: z.ZodString) =>
  z.string().transform((v) => v.trim()).pipe(schema);

/** Optional text that collapses empty/whitespace-only values to undefined (maps to nullable DB columns). */
const optionalText = (max: number, label?: string) =>
  z
    .string()
    .max(max, `${label || "Value"} is too long`)
    .optional()
    .transform((v) => {
      const t = v?.trim();
      return t && t.length > 0 ? t : undefined;
    });

function optionalEnum<T extends readonly [string, ...string[]]>(
  values: T,
  message: string
) {
  return z
    .string()
    .optional()
    .transform((v) => {
      const t = v?.trim();
      return t && t.length > 0 ? t : undefined;
    })
    .refine(
      (v) => v === undefined || (values as readonly string[]).includes(v),
      message
    );
}

const genderField = z
  .string()
  .optional()
  .transform((v) => (v === "Male" || v === "Female" ? v : ""));

const groupField = z
  .string()
  .optional()
  .transform((v) =>
    v && (ACADEMIC_GROUPS as readonly string[]).includes(v)
      ? (v as AcademicGroup)
      : null
  );

export const BLOOD_GROUPS = [
  "A+",
  "A-",
  "B+",
  "B-",
  "AB+",
  "AB-",
  "O+",
  "O-",
  "Unknown",
] as const;

const bloodGroupField = z
  .string()
  .optional()
  .transform((v) => {
    const t = v?.trim();
    if (!t) return undefined;
    return t.toLowerCase() === "unknown" ? "Unknown" : t.toUpperCase();
  })
  .refine(
    (v) => v === undefined || (BLOOD_GROUPS as readonly string[]).includes(v),
    "Select a valid blood group"
  );

function isValidBdPhone(raw: string): boolean {
  const normalized = raw.replace(/[\s\-().]/g, "");
  return (
    /^(\+?880|0)1[3-9]\d{8}$/.test(normalized) || /^0\d{10}$/.test(normalized)
  );
}

const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Create/update student payload.
 * Supports core ERP fields plus full online-admission parity fields.
 * Extended admission fields remain optional at schema level so legacy record
 * edits and unit tests remain backward-compatible.
 */
export const saveStudentSchema = z
  .object({
    id: z.union([z.uuid("Invalid student reference"), z.literal("")]).optional(),
    class_id: uuidField("Class"),
    section_id: uuidField("Section"),
    roll: z
      .string()
      .transform((v) => normalizeBengaliDigits(v.trim()))
      .pipe(
        z
          .string()
          .min(1, "Roll number is required")
          .max(20, "Roll must be at most 20 characters")
      ),
    name: trimmed(
      z
        .string()
        .min(2, "Name must be at least 2 characters")
        .max(120, "Name must be at most 120 characters")
    ),
    student_name_bangla: optionalText(120, "Student name (Bangla)"),
    student_id: optionalText(40, "Student ID"),
    gender: genderField,
    date_of_birth: optionalText(10, "Date of birth"),
    birth_certificate_no: optionalText(30, "Birth registration number").refine(
      (v) => v === undefined || /^[A-Za-z0-9-]+$/.test(v),
      "Enter letters, digits, or hyphens only"
    ),
    religion: optionalEnum(ADMISSION_RELIGIONS, "Select a valid religion"),
    nationality: optionalText(60, "Nationality"),
    father_name: optionalText(120, "Father's name"),
    father_nid: optionalText(30, "Father's NID or Passport number").refine(
      (v) => v === undefined || v.length >= 6,
      "Father's NID or Passport number must be at least 6 characters"
    ),
    mother_name: optionalText(120, "Mother's name"),
    mother_nid: optionalText(30, "Mother's NID or Passport number").refine(
      (v) => v === undefined || v.length >= 6,
      "Mother's NID or Passport number must be at least 6 characters"
    ),
    phone: z
      .string()
      .max(24)
      .optional()
      .transform((v) => (v ? normalizeBengaliDigits(v.trim()) : undefined)),
    guardian_email: z
      .union([z.email("Invalid guardian email address"), z.literal("")])
      .optional()
      .transform((v) => {
        const t = v?.trim().toLowerCase();
        return t && t.length > 0 ? t : undefined;
      }),
    address: optionalText(500, "Present address"),
    permanent_address: optionalText(500, "Permanent address"),
    blood_group: bloodGroupField,
    group_name: groupField,
    academic_year: optionalText(4, "Academic session").refine(
      (v) => v === undefined || /^\d{4}$/.test(v),
      "Academic session must be a 4-digit year"
    ),
    programme: optionalEnum(ADMISSION_PROGRAMMES, "Select a valid programme"),
    shift: optionalEnum(ADMISSION_SHIFTS, "Select a valid shift"),
    admission_date: optionalText(10, "Admission date").refine(
      (v) => v === undefined || ISO_DATE_REGEX.test(v),
      "Enter a valid admission date"
    ),
    previous_institution: optionalText(160, "Previous institution"),
    secondary_guardian_name: optionalText(120, "Secondary guardian name"),
    secondary_guardian_relation: optionalText(60, "Secondary guardian relation"),
    secondary_guardian_phone: z
      .string()
      .max(24)
      .optional()
      .transform((v) => {
        if (!v) return undefined;
        const cleaned = normalizeBengaliDigits(v.trim());
        return cleaned.length > 0 ? cleaned : undefined;
      }),
    quotas: z.array(z.enum(ADMISSION_QUOTAS)).optional().default([]),
    other_quota_name: optionalText(100, "Other quota name"),
    photo_url: optionalText(500, "Photo URL").refine(
      (v) => !v || sanitizeLogoUrl(v) !== null,
      "Photo URL must use http://, https://, or a safe relative path"
    ),
    birth_certificate_path: optionalText(300, "Birth certificate path"),
    other_document_path: optionalText(300, "Other document path"),
    notes: optionalText(600, "Notes"),
    residence_type: z
      .string()
      .optional()
      .transform((v) => {
        if (
          v === "residential" ||
          v === "day_care" ||
          v === "non_residential"
        ) {
          return v;
        }
        return "non_residential";
      }),
    uses_transport: z
      .union([z.boolean(), z.string()])
      .optional()
      .transform(
        (v) => v === true || v === "true" || v === "yes" || v === "1"
      ),
    transport_route: optionalText(120),
    pickup_point: optionalText(120),
    vehicle_no: optionalText(60),
    dormitory_info: optionalText(120),
  })
  .superRefine((val, ctx) => {
    const phone = val.phone?.trim();
    if (phone && !isValidBdPhone(phone)) {
      ctx.addIssue({
        code: "custom",
        path: ["phone"],
        message: "Invalid Bangladeshi phone number",
      });
    }

    const secPhone = val.secondary_guardian_phone?.trim();
    if (secPhone && !isValidBdPhone(secPhone)) {
      ctx.addIssue({
        code: "custom",
        path: ["secondary_guardian_phone"],
        message: "Invalid Bangladeshi phone number",
      });
    }

    if (val.date_of_birth && !ISO_DATE_REGEX.test(val.date_of_birth)) {
      ctx.addIssue({
        code: "custom",
        path: ["date_of_birth"],
        message: "Enter a valid date of birth",
      });
    }

    if (val.quotas.includes("Other") && !val.other_quota_name) {
      ctx.addIssue({
        code: "custom",
        path: ["other_quota_name"],
        message: "Enter the other quota name",
      });
    }
  });

export type SaveStudentInput = z.infer<typeof saveStudentSchema>;

/** Quick-add inline row (roll + name only, matching the table footer UX). */
export const quickAddStudentSchema = z.object({
  class_id: uuidField("Class"),
  section_id: uuidField("Section"),
  roll: z
    .string()
    .transform((v) => normalizeBengaliDigits(v.trim()))
    .pipe(z.string().min(1, "Roll number is required").max(20)),
  name: trimmed(z.string().min(1, "Student name is required").max(120)),
});

export type QuickAddStudentInput = z.infer<typeof quickAddStudentSchema>;

/** Class/section transfer with new roll. */
export const transferStudentSchema = z.object({
  student_id: z.uuid("Invalid student reference"),
  target_class_id: uuidField("Target class"),
  target_section_id: uuidField("Target section"),
  new_roll: trimmed(z.string().min(1, "New roll number is required").max(20)),
});

export type TransferStudentInput = z.infer<typeof transferStudentSchema>;

/** A single importable row (CSV or Google Sheets), scoped to one class/section by the action.
 *  Individual empty rows are tolerated here; they are stripped by `filterImportedRows`. */
export const importedRowSchema = z.object({
  roll: z
    .string()
    .max(20)
    .transform((v) => v.trim()),
  name: z
    .string()
    .max(120)
    .transform((v) => v.trim()),
  group_name: z
    .string()
    .optional()
    .nullable()
    .transform((v) =>
      v && (ACADEMIC_GROUPS as readonly string[]).includes(v)
        ? (v as AcademicGroup)
        : null
    ),
});

export type ImportedRow = z.infer<typeof importedRowSchema>;

const filterImportedRows = (rows: ImportedRow[]) =>
  rows.filter((r) => r.roll.length > 0 && r.name.length > 0);

export const bulkCsvImportSchema = z.object({
  class_id: uuidField("Class"),
  section_id: uuidField("Section"),
  rows: z
    .array(importedRowSchema)
    .max(5000, "Too many rows per import")
    .transform(filterImportedRows)
    .refine((rows) => rows.length > 0, { message: "No valid rows found" })
    .refine((rows) => rows.length <= 2000, {
      message: "Too many rows per import (max 2000)",
    }),
});

export type BulkCsvImportInput = z.infer<typeof bulkCsvImportSchema>;

export const sheetImportSchema = z.object({
  class_id: uuidField("Class"),
  section_id: uuidField("Section"),
  sheet_id: z.string().trim().min(1, "Sheet ID is required").max(200),
  sheet_range: z.string().trim().min(1, "Range is required").max(100),
  rows: z
    .array(importedRowSchema)
    .max(5000, "Too many rows per import")
    .optional()
    .default([])
    .transform(filterImportedRows),
  persist_config: z.boolean().optional().default(false),
});

export type SheetImportInput = z.infer<typeof sheetImportSchema>;

export { flattenIssues } from "@/lib/action-utils";
