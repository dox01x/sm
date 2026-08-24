import { z } from "zod";

export const ACADEMIC_GROUPS = ["Science", "Arts", "Commerce"] as const;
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

const genderField = z
    .string()
    .optional()
    .transform((v) => (v === "Male" || v === "Female" ? v : ""));

const groupField = z
    .string()
    .optional()
    .transform((v) =>
        v && (ACADEMIC_GROUPS as readonly string[]).includes(v) ? (v as AcademicGroup) : null
    );

/**
 * Create/update student payload.
 * When `id` is present (and a valid uuid) the action performs an update instead of an insert.
 */
export const saveStudentSchema = z
    .object({
        id: z.union([z.uuid("Invalid student reference"), z.literal("")]).optional(),
        class_id: uuidField("Class"),
        section_id: uuidField("Section"),
        roll: trimmed(z.string().min(1, "Roll number is required").max(20, "Roll must be at most 20 characters")),
        name: trimmed(z.string().min(2, "Name must be at least 2 characters").max(120, "Name must be at most 120 characters")),
        student_id: optionalText(40),
        gender: genderField,
        date_of_birth: optionalText(10),
        father_name: optionalText(120),
        mother_name: optionalText(120),
        phone: z.string().max(24).optional(),
        address: optionalText(500),
        blood_group: optionalText(5),
        group_name: groupField,
        residence_type: z
            .string()
            .optional()
            .transform((v) => {
                if (v === "residential" || v === "day_care" || v === "non_residential") return v;
                return "non_residential";
            }),
        uses_transport: z
            .union([z.boolean(), z.string()])
            .optional()
            .transform((v) => v === true || v === "true" || v === "yes" || v === "1"),
        transport_route: optionalText(120),
        pickup_point: optionalText(120),
        vehicle_no: optionalText(60),
        dormitory_info: optionalText(120),
    })
    .superRefine((val, ctx) => {
        const phone = val.phone?.trim();
        if (!phone) return;
        const normalized = phone.replace(/[\s\-().]/g, "");
        const isValidBd =
            /^(\+?880|0)1[3-9]\d{8}$/.test(normalized) ||
            /^0\d{10}$/.test(normalized);
        if (!isValidBd) {
            ctx.addIssue({
                code: "custom",
                path: ["phone"],
                message: "Invalid Bangladeshi phone number",
            });
        }
    });

export type SaveStudentInput = z.infer<typeof saveStudentSchema>;

/** Quick-add inline row (roll + name only, matching the table footer UX). */
export const quickAddStudentSchema = z.object({
    class_id: uuidField("Class"),
    section_id: uuidField("Section"),
    roll: trimmed(z.string().min(1, "Roll number is required").max(20)),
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
    roll: z.string().max(20).transform((v) => v.trim()),
    name: z.string().max(120).transform((v) => v.trim()),
    group_name: z
        .string()
        .optional()
        .nullable()
        .transform((v) =>
            v && (ACADEMIC_GROUPS as readonly string[]).includes(v) ? (v as AcademicGroup) : null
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
        .refine((rows) => rows.length <= 2000, { message: "Too many rows per import (max 2000)" }),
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

/** Flatten a ZodError into a serializable { field: message } map for form state. */
export function flattenIssues(error: z.ZodError): Record<string, string> {
    const flat = z.flattenError(error);
    const errors: Record<string, string> = {};
    for (const [key, messages] of Object.entries(flat.fieldErrors)) {
        if (Array.isArray(messages) && messages.length > 0 && typeof messages[0] === "string") {
            errors[key] = messages[0];
        }
    }
    if (flat.formErrors.length > 0) {
        errors._form = flat.formErrors[0];
    }
    return errors;
}
