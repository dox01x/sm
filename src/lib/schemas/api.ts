import { z } from "zod";
import {
  SITE_DISPLAY_FONT_IDS,
  SITE_FONT_IDS,
  SITE_THEME_IDS,
} from "@/config/site-appearance";

export const APP_ROLES = [
  "super_admin",
  "admin",
  "class_teacher",
  "exam_controller",
  "accountant",
] as const;

export type AppRole = (typeof APP_ROLES)[number];

/**
 * Formats Zod validation issues into a concise, readable English error message.
 */
export function formatZodError(error: z.ZodError): string {
  const issues = error.issues;
  if (!issues || issues.length === 0) {
    return "Invalid request payload";
  }
  return issues
    .slice(0, 5)
    .map((issue) => {
      const path = issue.path.length > 0 ? `${issue.path.join(".")}: ` : "";
      return `${path}${issue.message}`;
    })
    .join("; ");
}

const CONTROL_CHAR_REGEX = /[\x00-\x1f\x7f]/;
const MAX_CURRENCY_AMOUNT = 99_999_999.99;

/**
 * Validates that a URL uses an allowed protocol (http/https or relative path for assets)
 * and blocks javascript:, data:, vbscript:, control-char, and backslash bypasses.
 */
function isSafeUrl(value: string, allowRelative: boolean): boolean {
  const trimmed = value.trim();
  if (!trimmed) return true;
  if (CONTROL_CHAR_REGEX.test(trimmed)) return false;
  if (allowRelative && trimmed.startsWith("/")) {
    if (trimmed.startsWith("//") || trimmed.includes("\\")) return false;
    try {
      const parsed = new URL(trimmed, "https://safe.local");
      return parsed.origin === "https://safe.local" && !parsed.pathname.startsWith("//");
    } catch {
      return false;
    }
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

export const safeAssetUrlSchema = z
  .string()
  .trim()
  .max(2048, "URL is too long")
  .refine((val) => isSafeUrl(val, true), {
    message: "URL must use http://, https://, or a relative path starting with /",
  });

export const safeHttpUrlSchema = z
  .string()
  .trim()
  .max(2048, "URL is too long")
  .refine((val) => isSafeUrl(val, false), {
    message: "URL must use http:// or https://",
  });

const optionalNullableUuid = z
  .union([z.uuid("Invalid UUID format"), z.literal(""), z.null()])
  .optional()
  .transform((v) => (v && v.length > 0 ? v : null));

export const CANONICAL_PAYMENT_METHODS = ["cash", "bank", "mobile_banking"] as const;
export type CanonicalPaymentMethod = (typeof CANONICAL_PAYMENT_METHODS)[number];

/**
 * Normalizes legacy/gateway-specific payment method labels (e.g., bkash, nagad, cheque)
 * to the canonical Postgres CHECK values ('cash' | 'bank' | 'mobile_banking').
 */
export const normalizedPaymentMethodSchema = z
  .string()
  .trim()
  .min(1)
  .max(40)
  .optional()
  .default("cash")
  .transform((val) => {
    const norm = val.toLowerCase().replace(/[\s-]+/g, "_");
    if (norm === "cash") return "cash";
    if (norm === "bank" || norm === "bank_transfer" || norm === "cheque" || norm === "check") {
      return "bank";
    }
    if (
      norm === "mobile_banking" ||
      norm === "mobile" ||
      norm === "bkash" ||
      norm === "nagad" ||
      norm === "rocket" ||
      norm === "upay" ||
      norm === "mfs" ||
      norm === "online" ||
      norm === "sslcommerz"
    ) {
      return "mobile_banking";
    }
    return norm;
  })
  .pipe(
    z.enum(CANONICAL_PAYMENT_METHODS, {
      error: "Payment method must be cash, bank, or mobile_banking",
    })
  );

// ---------------------------------------------------------------------------
// Finance: Tuition Collection & Online Payment Creation / Refund
// ---------------------------------------------------------------------------

const feeDetailItemSchema = z.object({
  type: z.string().trim().min(1, "Fee type is required").max(80),
  amount: z.coerce
    .number()
    .finite("Amount must be a finite number")
    .min(0, "Amount cannot be negative")
    .max(MAX_CURRENCY_AMOUNT, "Amount exceeds maximum allowed limit")
    .default(0),
  month: z.coerce.number().int().min(1).max(12).optional().nullable(),
  year: z.coerce.number().int().min(2000).max(2100).optional().nullable(),
  exam_id: optionalNullableUuid,
  exam_name: z.string().trim().max(120).optional().nullable(),
  description: z.string().trim().max(500).optional().nullable(),
});

export const tuitionCollectSchema = z.object({
  student_id: z.uuid("Valid student_id is required"),
  class_name: z.string().trim().max(80).optional().nullable(),
  section: z.string().trim().max(80).optional().nullable(),
  fee_details: z.array(feeDetailItemSchema).min(1, "At least one fee item is required").max(100),
  year: z.coerce.number().int().min(2000).max(2100).optional(),
  amount_paid: z.coerce
    .number()
    .finite()
    .positive("amount_paid must be greater than zero")
    .max(MAX_CURRENCY_AMOUNT, "Amount exceeds maximum allowed limit"),
  discount: z.coerce
    .number()
    .finite()
    .min(0, "Discount cannot be negative")
    .max(MAX_CURRENCY_AMOUNT, "Discount exceeds maximum allowed limit")
    .optional()
    .default(0),
  fine: z.coerce
    .number()
    .finite()
    .min(0, "Fine cannot be negative")
    .max(MAX_CURRENCY_AMOUNT, "Fine exceeds maximum allowed limit")
    .optional()
    .default(0),
  payment_method: normalizedPaymentMethodSchema,
  note: z.string().trim().max(1000).optional().nullable(),
});

export type TuitionCollectInput = z.infer<typeof tuitionCollectSchema>;

export const paymentCreateSchema = z.object({
  student_id: z.uuid("Valid student_id is required"),
  fee_details: z.array(feeDetailItemSchema).min(1, "At least one fee item is required").max(100),
  year: z.coerce.number().int().min(2000).max(2100).optional(),
  month: z.coerce.number().int().min(1).max(12).optional().nullable(),
  gateway: z
    .enum(["counter", "bkash", "sslcommerz", "mock_sandbox", "mock"], {
      error: "Unsupported or unimplemented payment gateway",
    })
    .optional()
    .default("counter"),
  payment_method: normalizedPaymentMethodSchema,
  discount: z.coerce
    .number()
    .finite()
    .min(0, "Discount cannot be negative")
    .max(MAX_CURRENCY_AMOUNT, "Discount exceeds maximum allowed limit")
    .optional()
    .default(0),
  fine: z.coerce
    .number()
    .finite()
    .min(0, "Fine cannot be negative")
    .max(MAX_CURRENCY_AMOUNT, "Fine exceeds maximum allowed limit")
    .optional()
    .default(0),
  note: z.string().trim().max(1000).optional().nullable(),
  client_redirect_url: z.string().trim().max(2048).optional().nullable(),
  _client_redirect_url: z.string().trim().max(2048).optional().nullable(),
});

export type PaymentCreateInput = z.infer<typeof paymentCreateSchema>;

export const paymentRefundSchema = z
  .object({
    payment_order_id: optionalNullableUuid,
    tuition_payment_id: optionalNullableUuid,
    amount: z.coerce
      .number()
      .finite()
      .positive("Refund amount must be greater than zero")
      .max(MAX_CURRENCY_AMOUNT, "Amount exceeds maximum allowed limit"),
    reason: z.string().trim().min(3, "Reason must be at least 3 characters").max(500),
  })
  .refine((data) => Boolean(data.payment_order_id || data.tuition_payment_id), {
    message: "Either payment_order_id or tuition_payment_id is required",
    path: ["payment_order_id"],
  });

export type PaymentRefundInput = z.infer<typeof paymentRefundSchema>;

// ---------------------------------------------------------------------------
// Users Management (/api/users)
// ---------------------------------------------------------------------------

const teacherAssignmentSchema = z.object({
  class_id: z.uuid("Invalid class_id"),
  section_id: z.uuid("Invalid section_id"),
});

export const createUserSchema = z.object({
  email: z.email("Invalid email format"),
  password: z.string().min(8, "Password must be at least 8 characters").max(128),
  role: z.enum(APP_ROLES, { error: "Invalid user role" }),
  full_name: z.string().trim().max(120).optional().default(""),
  assignments: z.array(teacherAssignmentSchema).max(50).optional(),
});

export const updateUserSchema = z.object({
  user_id: z.uuid("Valid user_id is required"),
  role: z.enum(APP_ROLES, { error: "Invalid user role" }).optional(),
  full_name: z.string().trim().max(120).optional(),
  assignments: z.array(teacherAssignmentSchema).max(50).optional(),
});

export const deleteUserSchema = z.object({
  user_id: z.uuid("Valid user_id is required"),
});

// ---------------------------------------------------------------------------
// Marks Batch (/api/marks/batch)
// ---------------------------------------------------------------------------

const nullableMarkScore = z
  .union([
    z.number().finite().min(0, "Marks cannot be negative").max(1000, "Marks exceed maximum allowed limit"),
    z.null(),
  ])
  .optional()
  .transform((v) => (v === undefined ? null : v));

export const marksBatchSchema = z
  .object({
    subject_id: z.uuid("Valid subject_id is required"),
    exam_id: z.uuid("Valid exam_id is required"),
    academic_year: z
      .string()
      .trim()
      .min(1, "academic_year is required")
      .max(20)
      .regex(/^\d{4}(-\d{2,4})?$/, "academic_year must be a valid year (e.g. 2026 or 2026-2027)"),
    entries: z
      .array(
        z.object({
          student_id: z.uuid("Invalid student_id"),
          theory: nullableMarkScore,
          mcq: nullableMarkScore,
          practical: nullableMarkScore,
          total: z.number().finite().min(0).max(1000).optional().nullable(),
        })
      )
      .max(2000, "Too many mark entries in a single batch")
      .optional()
      .default([]),
    deleted_student_ids: z
      .array(z.uuid("Invalid student_id in deleted_student_ids"))
      .max(2000, "Too many deleted student IDs in a single batch")
      .optional()
      .default([]),
    allow_published_override: z.boolean().optional().default(false),
  })
  .refine((data) => data.entries.length > 0 || data.deleted_student_ids.length > 0, {
    message: "entries or deleted_student_ids must be non-empty",
    path: ["entries"],
  });

export type MarksBatchInput = z.infer<typeof marksBatchSchema>;

// ---------------------------------------------------------------------------
// Attendance Batch (/api/attendance/batch)
// ---------------------------------------------------------------------------

const isoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be in YYYY-MM-DD format");

export const attendanceBatchSchema = z
  .object({
    records: z
      .array(
        z.object({
          student_id: z.uuid("Invalid student_id"),
          class_id: z.uuid("Invalid class_id"),
          section_id: z.uuid("Invalid section_id"),
          att_date: isoDateSchema,
          status: z.enum(["P", "A", "L"]),
        })
      )
      .max(5000)
      .optional()
      .default([]),
    deleted: z
      .array(
        z.object({
          student_id: z.uuid("Invalid student_id"),
          att_date: isoDateSchema,
        })
      )
      .max(5000)
      .optional()
      .default([]),
    sendAbsenceSms: z.boolean().optional().default(true),
  })
  .refine((data) => data.records.length > 0 || data.deleted.length > 0, {
    message: "records or deleted array must be non-empty",
  });

export type AttendanceBatchInput = z.infer<typeof attendanceBatchSchema>;

export const attendanceQrScanSchema = z.object({
  code: z
    .string()
    .trim()
    .min(1, "QR code or Student ID is required")
    .max(512, "QR payload is too long"),
  att_date: isoDateSchema.optional(),
  mode: z.enum(["auto", "P", "L", "A"]).optional().default("auto"),
  late_after: z
    .string()
    .trim()
    .regex(/^([01]\d|2[0-3]):([0-5]\d)$/, "Late cutoff time must be in HH:MM format")
    .optional()
    .default("08:30"),
  class_id: optionalNullableUuid,
  section_id: optionalNullableUuid,
  restrict_to_scope: z.boolean().optional().default(false),
});

export type AttendanceQrScanInput = z.infer<typeof attendanceQrScanSchema>;

export const attendanceMarkRemainingSchema = z.object({
  class_id: z.uuid("Invalid class_id"),
  section_id: z.uuid("Invalid section_id"),
  att_date: isoDateSchema,
  status: z.enum(["A", "P", "L"]).optional().default("A"),
  source: z.enum(["manual", "qr"]).optional().default("manual"),
});

export type AttendanceMarkRemainingInput = z.infer<typeof attendanceMarkRemainingSchema>;

// ---------------------------------------------------------------------------
// Yearly Promotion (/api/promotion/yearly)
// ---------------------------------------------------------------------------

export const yearlyPromotionSchema = z.object({
  target_academic_year: z
    .union([
      z
        .string()
        .trim()
        .regex(/^\d{4}(-\d{2,4})?$/, "target_academic_year must be a valid academic year (e.g., 2027 or 2026-2027)"),
      z.literal(""),
      z.null(),
    ])
    .optional()
    .transform((v) => (v && v.length > 0 ? v : null)),
  holdback_student_ids: z.array(z.uuid("Invalid student ID in holdback list")).max(2000).optional().default([]),
});

// ---------------------------------------------------------------------------
// Portal Authentication (/api/portal/auth & /api/portal/auth/request-otp)
// ---------------------------------------------------------------------------

export const portalOtpRequestSchema = z.object({
  class_id: z.string().trim().max(64).optional().nullable(),
  identifier: z
    .string()
    .trim()
    .min(1, "Student ID or Roll Number is required")
    .max(64, "Identifier is too long")
    .regex(/^[A-Za-z0-9_-]{1,64}$/, "Invalid Student ID format"),
  phone: z.string().trim().min(6, "Phone number is required").max(32, "Phone number is too long"),
  guardian_email: z
    .union([z.email("Invalid guardian email address"), z.literal(""), z.null()])
    .optional(),
  turnstile_token: z.string().trim().max(2048).optional().nullable(),
});

export const portalAuthSchema = z.object({
  challenge_id: z.uuid("Valid verification session is required"),
  otp: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "Enter the 6-digit verification code sent to your email"),
  turnstile_token: z.string().trim().max(2048).optional().nullable(),
});

// ---------------------------------------------------------------------------
// School Info Update (/api/school-info)
// ---------------------------------------------------------------------------

const optionalTrimmedString = (max: number) =>
  z
    .union([z.string().trim().max(max), z.null()])
    .optional();

export const schoolInfoUpdateSchema = z.object({
  name: z.string().trim().min(1, "School name is required").max(200),
  address: optionalTrimmedString(500),
  phone: optionalTrimmedString(50),
  email: z
    .union([z.email("Invalid email address"), z.literal(""), z.null()])
    .optional(),
  logo_url: z.union([safeAssetUrlSchema, z.literal(""), z.null()]).optional(),
  website: z.union([safeHttpUrlSchema, z.literal(""), z.null()]).optional(),
  admission_url: z.union([safeHttpUrlSchema, z.literal(""), z.null()]).optional(),
  eiin: optionalTrimmedString(50),
  school_code: optionalTrimmedString(50),
  government_text: optionalTrimmedString(300),
  principal_name: optionalTrimmedString(120),
  established_year: optionalTrimmedString(20),
  current_academic_year: optionalTrimmedString(20),
  detailed_marks: z.boolean().optional(),
  gender_split_class_id: optionalNullableUuid,
  paper_checking_rate: z.coerce.number().finite().min(0).optional(),
  exam_duty_rate: z.coerce.number().finite().min(0).optional(),
  guest_invigilators: z.array(z.unknown()).optional(),
});

export type SchoolInfoUpdateInput = z.infer<typeof schoolInfoUpdateSchema>;

export const siteAppearanceUpdateSchema = z.object({
  site_theme: z.enum(SITE_THEME_IDS),
  site_font: z.enum(SITE_FONT_IDS),
  site_display_font: z.enum(SITE_DISPLAY_FONT_IDS),
});

export type SiteAppearanceUpdateInput = z.infer<typeof siteAppearanceUpdateSchema>;

// ---------------------------------------------------------------------------
// Non-Finance Administration, Import, Sheets & Promotion Schemas
// ---------------------------------------------------------------------------

function parseTimeMinutes(value: string): number {
  const [hStr, mStr] = value.split(":");
  return Number(hStr) * 60 + Number(mStr);
}

const hhmmTimeSchema = z
  .string()
  .trim()
  .regex(/^\d{1,2}:\d{2}(:\d{2})?$/, "Invalid time format (HH:MM)")
  .refine((val) => {
    const parts = val.split(":").map(Number);
    const [h, m, s = 0] = parts;
    return h >= 0 && h <= 23 && m >= 0 && m <= 59 && s >= 0 && s <= 59;
  }, "Time must be a valid 24-hour clock value");

export const sheetsFetchSchema = z.object({
  sheetId: z
    .string()
    .trim()
    .min(1, "Google Sheet ID is required")
    .max(200, "Google Sheet ID is too long")
    .regex(/^[A-Za-z0-9_-]+$/, "Invalid Google Sheet ID format"),
  range: z.string().trim().min(1, "Range is required").max(200, "Range is too long"),
});

export const attendanceImportSchema = z.object({
  class_id: z.uuid("Valid class_id is required"),
  section_id: z.uuid("Valid section_id is required"),
  sheet_id: z
    .string()
    .trim()
    .min(1, "Google Sheet ID is required")
    .max(200, "Google Sheet ID is too long")
    .regex(/^[A-Za-z0-9_-]+$/, "Invalid Google Sheet ID format"),
  range: z.string().trim().min(1, "Range is required").max(200, "Range is too long"),
  year: z.coerce.number().int().min(2000).max(2100).optional(),
  month: z.coerce.number().int().min(1).max(12).optional(),
});

export const noticeUpsertSchema = z.object({
  id: optionalNullableUuid,
  title: z.string().trim().min(1, "Notice title is required").max(200),
  content: z.string().trim().min(1, "Notice content is required").max(10000),
  audience: z.enum(["all", "students", "parents", "teachers"]).optional().default("all"),
  priority: z.enum(["low", "normal", "high", "urgent"]).optional().default("normal"),
  is_published: z.boolean().optional(),
});

export const routineUpsertSchema = z
  .object({
    id: optionalNullableUuid,
    class_id: z.uuid("Valid class_id is required"),
    section_id: z.uuid("Valid section_id is required"),
    subject_id: z.uuid("Valid subject_id is required"),
    teacher_id: z.uuid("Valid teacher_id is required"),
    room_id: optionalNullableUuid,
    day_of_week: z.coerce.number().int().min(0, "day_of_week must be 0..5").max(5, "day_of_week must be 0..5"),
    start_time: hhmmTimeSchema,
    end_time: hhmmTimeSchema,
  })
  .refine((data) => parseTimeMinutes(data.end_time) > parseTimeMinutes(data.start_time), {
    message: "end_time must be after start_time",
    path: ["end_time"],
  });

export const routineConflictCheckSchema = z.object({
  teacher_id: z.uuid("Valid teacher_id is required"),
  room_id: optionalNullableUuid,
  day_of_week: z.coerce.number().int().min(0, "day_of_week must be 0..5").max(5, "day_of_week must be 0..5"),
  start_time: hhmmTimeSchema,
  end_time: hhmmTimeSchema,
  exclude_id: optionalNullableUuid,
  class_id: optionalNullableUuid,
  section_id: optionalNullableUuid,
});

export const routineSettingsUpdateSchema = z.object({
  working_days: z.array(z.string().trim().min(1).max(20)).min(1).max(7).optional(),
  periods_per_day: z.coerce.number().int().min(1).max(16).optional(),
  period_duration_minutes: z.coerce.number().int().min(5).max(240).optional(),
  period_durations: z.array(z.coerce.number().int().min(5).max(240)).max(16).optional(),
  break_after_period: z.coerce.number().int().min(0).max(16).optional(),
  break_duration_minutes: z.coerce.number().int().min(0).max(180).optional(),
  class_start_time: hhmmTimeSchema.optional(),
});

export const examScheduleUpsertSchema = z
  .object({
    id: optionalNullableUuid,
    exam_id: z.uuid("Valid exam_id is required"),
    class_id: z.uuid("Valid class_id is required"),
    subject_id: z.uuid("Valid subject_id is required"),
    exam_date: isoDateSchema,
    start_time: hhmmTimeSchema,
    end_time: hhmmTimeSchema,
    room_id: optionalNullableUuid,
    invigilator_id: optionalNullableUuid,
  })
  .refine((data) => parseTimeMinutes(data.end_time) > parseTimeMinutes(data.start_time), {
    message: "end_time must be after start_time",
    path: ["end_time"],
  });

export const examScheduleConfigSchema = z.object({
  exam_id: z.uuid("Valid exam_id is required"),
  shifts: z
    .array(
      z
        .object({
          id: z.string().trim().max(100).optional(),
          name: z.string().trim().max(120).optional(),
          start_time: z.string().trim().max(20).optional(),
          end_time: z.string().trim().max(20).optional(),
          class_ids: z.array(z.string().trim().max(64)).optional(),
        })
        .loose()
    )
    .max(50)
    .optional()
    .default([]),
  dates: z.array(z.string().trim().max(32)).max(100).optional().default([]),
  instructions: z.array(z.unknown()).max(100).optional().default([]),
  temp_teachers: z.array(z.unknown()).max(200).optional(),
  selectedShiftId: z.string().trim().max(100).optional().default(""),
});

const teacherLeaveCreateSchema = z
  .object({
    type: z.literal("leave"),
    teacher_id: z.uuid("Valid teacher_id is required"),
    start_date: isoDateSchema,
    end_date: isoDateSchema,
    reason: z.string().trim().max(1000).optional().default(""),
    proxies: z
      .array(
        z.object({
          routine_id: z.uuid("Valid routine_id is required"),
          date: isoDateSchema,
          proxy_teacher_id: z.uuid("Valid proxy_teacher_id is required"),
        })
      )
      .max(200)
      .optional()
      .default([]),
  })
  .refine((data) => data.end_date >= data.start_date, {
    message: "end_date must be on or after start_date",
    path: ["end_date"],
  });

const teacherLeaveStatusSchema = z.object({
  type: z.literal("leave_update"),
  id: z.uuid("Valid leave request id is required"),
  status: z.enum(["pending", "approved", "rejected"]),
});

const teacherShiftUpsertSchema = z
  .object({
    type: z.literal("shift").optional(),
    id: optionalNullableUuid,
    teacher_id: z.uuid("Valid teacher_id is required"),
    shift_date: isoDateSchema,
    start_time: hhmmTimeSchema,
    end_time: hhmmTimeSchema,
    duty_type: z.enum(["regular", "exam_duty", "extra"]).optional().default("regular"),
    notes: z.string().trim().max(1000).optional().default(""),
  })
  .refine((data) => parseTimeMinutes(data.end_time) > parseTimeMinutes(data.start_time), {
    message: "end_time must be after start_time",
    path: ["end_time"],
  });

export const teacherShiftPostSchema = z.union([
  teacherLeaveCreateSchema,
  teacherLeaveStatusSchema,
  teacherShiftUpsertSchema,
]);

export const promotionUndoSchema = z.object({
  promotion_log_id: z.uuid("Valid promotion_log_id is required"),
});

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(10000).optional(),
  limit: z.coerce.number().int().min(1).max(500).optional(),
});

// ---------------------------------------------------------------------------
// Additional Finance Route Schemas (Void, Salary, Expense, Income, Fee Structure)
// ---------------------------------------------------------------------------

export const tuitionVoidSchema = z.object({
  payment_id: z.uuid("Valid payment_id is required"),
  reason: z.string().trim().min(3, "A valid reason (min 3 characters) is required").max(500),
});

export const salaryPaySchema = z.object({
  staff_id: z.uuid("Valid staff_id is required"),
  month: z.coerce.number().int().min(1, "Month must be 1..12").max(12, "Month must be 1..12"),
  year: z.coerce.number().int().min(2000).max(2100),
  payment_method: normalizedPaymentMethodSchema,
  note: z.string().trim().max(1000).optional().nullable(),
});

export const salarySlipSchema = z.object({
  salary_id: z.uuid("Valid salary_id is required"),
});

export const expenseCreateSchema = z.object({
  category: z.string().trim().min(1, "Category is required").max(80),
  amount: z.coerce
    .number()
    .finite()
    .positive("Amount must be greater than zero")
    .max(MAX_CURRENCY_AMOUNT, "Amount exceeds maximum allowed limit"),
  description: z.string().trim().min(1, "Description is required").max(1000),
  vendor: z.string().trim().max(200).optional().nullable(),
  payment_method: normalizedPaymentMethodSchema,
  expense_date: isoDateSchema,
  receipt_url: z.union([safeAssetUrlSchema, z.literal(""), z.null()]).optional(),
});

export const incomeCreateSchema = z.object({
  category: z.string().trim().min(1, "Category is required").max(80),
  amount: z.coerce
    .number()
    .finite()
    .positive("Amount must be greater than zero")
    .max(MAX_CURRENCY_AMOUNT, "Amount exceeds maximum allowed limit"),
  description: z.string().trim().min(1, "Description is required").max(1000),
  received_from: z.string().trim().max(200).optional().nullable(),
  payment_method: normalizedPaymentMethodSchema,
  income_date: isoDateSchema,
});

export const feeStructureCreateSchema = z.object({
  class_name: z.string().trim().min(1, "class_name is required").max(80),
  fee_type: z.string().trim().min(1, "fee_type is required").max(80),
  amount: z.coerce
    .number()
    .finite()
    .min(0, "Amount cannot be negative")
    .max(MAX_CURRENCY_AMOUNT, "Amount exceeds maximum allowed limit"),
  description: z.string().trim().max(500).optional().nullable(),
  academic_year: z.string().trim().min(1, "academic_year is required").max(20),
});

export const feeStructureUpdateSchema = z.object({
  id: z.uuid("Valid fee structure id is required"),
  amount: z.coerce
    .number()
    .finite()
    .min(0, "Amount cannot be negative")
    .max(MAX_CURRENCY_AMOUNT, "Amount exceeds maximum allowed limit"),
  description: z.string().trim().max(500).optional().nullable(),
});

export const overdueRemindSchema = z.object({
  studentId: z.uuid("Valid studentId is required"),
  outstanding: z.coerce.number().finite().min(0),
  monthName: z.string().trim().min(1, "monthName is required").max(60),
});

export const overdueBulkRemindSchema = z.object({
  reminders: z
    .array(overdueRemindSchema)
    .min(1, "At least one reminder is required")
    .max(200, "Maximum 200 reminders per batch"),
});

export const tuitionReceiptSchema = z.object({
  payment_id: z.uuid("Valid payment_id is required"),
});

export const paymentReconcileSchema = z.object({
  order_id: z.string().trim().min(1).max(120).optional(),
  older_than_minutes: z.coerce.number().int().min(1).max(10080).optional().default(5),
});

export const paymentVerifySchema = z.object({
  order_id: z.string().trim().min(1, "order_id is required").max(120),
});

export const examUpsertSchema = z.object({
  id: optionalNullableUuid,
  name: z.string().trim().min(2, "Exam name must be at least 2 characters").max(120),
  exam_type: z.enum(["semester", "mct", "standalone"]).optional().default("semester"),
  term: z.coerce.number().int().min(1).max(3).optional().nullable(),
  clone_from_exam_id: optionalNullableUuid,
  copy_subject_config: z.boolean().optional().default(false),
});

const homepagePrincipleSchema = z.object({
  title: z.string().trim().max(160),
  text: z.string().trim().max(600),
});

export const homepageContentUpdateSchema = z.object({
  about_heading: z.string().trim().max(200).optional().default(""),
  about_paragraphs: z.array(z.string().trim().max(1000)).max(8).optional().default([]),
  principles: z.array(homepagePrincipleSchema).max(12).optional().default([]),
  branches_heading: z.string().trim().max(160).optional().default(""),
  branches: z.array(z.string().trim().max(200)).max(16).optional().default([]),
});


