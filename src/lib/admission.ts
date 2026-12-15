import { z } from "zod";

/** Programmes and the classes each one admits into. Shared by the form and the API. */
export const ADMISSION_PROGRAMMES = [
  "Noorani",
  "Ebtedayee",
  "Dakhil",
  "Hifz ul-Quran",
] as const;
export type AdmissionProgramme = (typeof ADMISSION_PROGRAMMES)[number];

export const PROGRAMME_CLASSES: Record<AdmissionProgramme, readonly string[]> = {
  Noorani: ["Play", "Nursery", "KG"],
  Ebtedayee: ["Class 1", "Class 2", "Class 3", "Class 4", "Class 5"],
  Dakhil: ["Class 6", "Class 7", "Class 8", "Class 9", "Class 10"],
  "Hifz ul-Quran": ["Beginning Hifz", "Continuing Hifz"],
};

export const ADMISSION_GENDERS = ["Male", "Female"] as const;
export const ADMISSION_RELIGIONS = [
  "Islam",
  "Hinduism",
  "Christianity",
  "Buddhism",
  "Other",
] as const;
export const ADMISSION_BLOOD_GROUPS = [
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
export const ADMISSION_SHIFTS = ["Morning", "Day"] as const;
export const ADMISSION_GROUPS = ["General", "Science", "Muzabbid"] as const;
export const ADMISSION_QUOTAS = [
  "Freedom Fighters",
  "Dependent",
  "Disability",
  "Other",
] as const;

export const MAX_PHOTO_BYTES = 2 * 1024 * 1024;
export const MAX_DOC_BYTES = 5 * 1024 * 1024;
export const PHOTO_MIME_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export const DOC_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
] as const;

const PHOTO_EXTENSIONS = new Set([".jpg", ".jpeg", ".png", ".webp"]);
const DOC_EXTENSIONS = new Set([".jpg", ".jpeg", ".png", ".webp", ".pdf"]);

const BD_MOBILE = /^(?:\+?88)?01[3-9]\d{8}$/;
const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

const text = (label: string, max: number) =>
  z
    .string({ error: `${label} is required.` })
    .trim()
    .min(1, `${label} is required.`)
    .max(max, `${label} is too long.`);

const nidField = (label: string) =>
  z
    .string({ error: `${label} is required.` })
    .trim()
    .min(1, `${label} is required.`)
    .min(6, `${label} must be at least 6 characters.`)
    .max(30, `${label} is too long.`);

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, "This is too long.")
    .optional()
    .transform((v) => (v ? v : undefined));

export function getTodayDhakaIso(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Dhaka",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function parseStrictIsoDate(raw: string): { year: number; month: number; day: number } | null {
  if (!ISO_DATE_REGEX.test(raw)) return null;
  const [yStr, mStr, dStr] = raw.split("-");
  const year = Number.parseInt(yStr, 10);
  const month = Number.parseInt(mStr, 10);
  const day = Number.parseInt(dStr, 10);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;

  const probe = new Date(Date.UTC(year, month - 1, day));
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

function ageInYears(dob: { year: number; month: number; day: number }): number {
  const [y, m, d] = getTodayDhakaIso()
    .split("-")
    .map((n) => Number.parseInt(n, 10));
  let age = y - dob.year;
  if (m < dob.month || (m === dob.month && d < dob.day)) {
    age -= 1;
  }
  return age;
}

export function isGroupSelectable(programme: string, applyingClass: string): boolean {
  return programme === "Dakhil" && (applyingClass === "Class 9" || applyingClass === "Class 10");
}

/**
 * Cross-field checks that must still surface even if other fields in the object fail Zod v4's
 * pre-refinement validation pass.
 */
export function collectCrossFieldErrors(input: {
  programme?: unknown;
  applying_class?: unknown;
  quotas?: unknown;
  other_quota_name?: unknown;
}): Record<string, string> {
  const errs: Record<string, string> = {};
  const programme = typeof input.programme === "string" ? input.programme : "";
  const applyingClass = typeof input.applying_class === "string" ? input.applying_class : "";
  if (
    programme &&
    applyingClass &&
    programme in PROGRAMME_CLASSES &&
    !PROGRAMME_CLASSES[programme as AdmissionProgramme].includes(applyingClass)
  ) {
    errs.applying_class = "Select a class that belongs to this programme.";
  }
  const quotas = Array.isArray(input.quotas) ? input.quotas : [];
  const otherName =
    typeof input.other_quota_name === "string" ? input.other_quota_name.trim() : "";
  if (quotas.includes("Other") && !otherName) {
    errs.other_quota_name = "Enter the other quota name.";
  }
  return errs;
}

export function inspectAdmissionFileMagicBytes(
  bytes: Uint8Array,
  kind: "photo" | "document"
): { mime: string; ext: string } | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { mime: "image/jpeg", ext: "jpg" };
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return { mime: "image/png", ext: "png" };
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return { mime: "image/webp", ext: "webp" };
  }
  if (
    kind === "document" &&
    bytes.length >= 5 &&
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46 &&
    bytes[4] === 0x2d
  ) {
    return { mime: "application/pdf", ext: "pdf" };
  }
  return null;
}

export function validateAdmissionFile(
  file: File | null | undefined,
  kind: "photo" | "document",
  required: boolean
): string | null {
  if (!file || file.size === 0) {
    if (!required) return null;
    return kind === "photo" ? "Student photograph is required." : "This file is required.";
  }

  const maxBytes = kind === "photo" ? MAX_PHOTO_BYTES : MAX_DOC_BYTES;
  if (file.size > maxBytes) {
    return kind === "photo"
      ? "Photograph must be 2 MB or smaller."
      : "Document must be 5 MB or smaller.";
  }

  const allowedTypes: readonly string[] =
    kind === "photo" ? PHOTO_MIME_TYPES : DOC_MIME_TYPES;
  const mime = (file.type || "").toLowerCase();
  if (mime) {
    if (!allowedTypes.includes(mime)) {
      return kind === "photo"
        ? "Upload a JPG, PNG, or WebP image."
        : "Upload a JPG, PNG, WebP image, or PDF file.";
    }
    return null;
  }

  const dotIdx = file.name.lastIndexOf(".");
  const ext = dotIdx >= 0 ? file.name.slice(dotIdx).toLowerCase() : "";
  const allowedExts = kind === "photo" ? PHOTO_EXTENSIONS : DOC_EXTENSIONS;
  if (!allowedExts.has(ext)) {
    return kind === "photo"
      ? "Upload a JPG, PNG, or WebP image."
      : "Upload a JPG, PNG, WebP image, or PDF file.";
  }
  return null;
}

export const admissionSchema = z
  .object({
    // 1. Student Information
    student_name: text("Student name (English)", 120),
    student_name_bangla: optionalText(120),
    guardian_phone: z
      .string({ error: "Guardian mobile number is required." })
      .trim()
      .min(1, "Guardian mobile number is required.")
      .transform((v) => v.replace(/[\s-]/g, ""))
      .refine((v) => BD_MOBILE.test(v), "Enter a valid Bangladesh mobile number, e.g. 017XXXXXXXX."),
    date_of_birth: z
      .string({ error: "Date of birth is required." })
      .trim()
      .min(1, "Date of birth is required.")
      .refine((v) => parseStrictIsoDate(v) !== null, "Enter a valid date of birth.")
      .refine((v) => {
        const parsed = parseStrictIsoDate(v);
        if (!parsed) return false;
        const age = ageInYears(parsed);
        return age >= 3 && age <= 30;
      }, "Check the date of birth. The student must be between 3 and 30 years old."),
    birth_certificate_no: z
      .string()
      .trim()
      .max(30, "Birth registration number is too long.")
      .optional()
      .transform((v) => (v ? v : undefined))
      .refine(
        (v) => !v || /^[A-Za-z0-9-]+$/.test(v),
        "Enter letters, digits, or hyphens only."
      ),
    gender: z.enum(ADMISSION_GENDERS, { error: "Select a gender." }),
    religion: z.enum(ADMISSION_RELIGIONS, { error: "Select a religion." }),
    blood_group: z.enum(ADMISSION_BLOOD_GROUPS, { error: "Select a blood group." }),
    nationality: text("Nationality", 60),

    // 2. Parents & Address
    father_name: text("Father’s name", 120),
    father_nid: nidField("Father’s NID or Passport number"),
    mother_name: text("Mother’s name", 120),
    mother_nid: nidField("Mother’s NID or Passport number"),
    present_address: text("Present address", 300),
    permanent_address: text("Permanent address", 300),

    // 3. Academic Information
    academic_year: z
      .string({ error: "Academic session is required." })
      .trim()
      .regex(/^\d{4}$/, "Select a valid academic session."),
    programme: z.enum(ADMISSION_PROGRAMMES, { error: "Select a programme." }),
    applying_class: text("Class applying for", 40),
    shift: z.enum(ADMISSION_SHIFTS, { error: "Select a shift." }),
    academic_group: z.enum(ADMISSION_GROUPS, { error: "Select a group." }).default("General"),
    application_date: z
      .string({ error: "Application date is required." })
      .trim()
      .refine((v) => parseStrictIsoDate(v) !== null, "Enter a valid application date."),
    previous_institution: optionalText(160),

    // 4. Local / Secondary Guardian (optional)
    secondary_guardian_name: optionalText(120),
    secondary_guardian_relation: optionalText(60),
    secondary_guardian_phone: z
      .string()
      .trim()
      .optional()
      .transform((v) => {
        const cleaned = (v ?? "").replace(/[\s-]/g, "");
        return cleaned || undefined;
      })
      .refine(
        (v) => !v || BD_MOBILE.test(v),
        "Enter a valid Bangladesh mobile number, e.g. 017XXXXXXXX."
      ),
    guardian_email: z
      .string()
      .trim()
      .max(160, "This is too long.")
      .optional()
      .transform((v) => (v ? v : undefined))
      .refine((v) => !v || z.string().email().safeParse(v).success, "Enter a valid email address."),

    // 5. Quota Information (optional)
    quotas: z.array(z.enum(ADMISSION_QUOTAS)).default([]),
    other_quota_name: optionalText(100),

    // 6. Notes & Turnstile
    message: optionalText(600),
    turnstile_token: z.string().trim().max(2048).optional().nullable(),
  })
  .superRefine((val, ctx) => {
    const classes = PROGRAMME_CLASSES[val.programme];
    if (!classes || !classes.includes(val.applying_class)) {
      ctx.addIssue({
        code: "custom",
        path: ["applying_class"],
        message: "Select a class that belongs to this programme.",
      });
    }
    if (val.quotas.includes("Other") && !val.other_quota_name) {
      ctx.addIssue({
        code: "custom",
        path: ["other_quota_name"],
        message: "Enter the other quota name.",
      });
    }
  });

export type AdmissionInput = z.input<typeof admissionSchema>;
export type AdmissionData = z.output<typeof admissionSchema>;
