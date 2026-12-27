"use server";

import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { createAdminClient } from "@/lib/supabase/admin";
import { getAssignedClasses, requireRole, sanitizeApiError } from "@/lib/api-auth";
import { inspectAdmissionFileMagicBytes, validateAdmissionFile } from "@/lib/admission";
import {
  saveStudentSchema,
  quickAddStudentSchema,
  transferStudentSchema,
  updateStudentStatusSchema,
  bulkUpdateStudentStatusSchema,
  bulkCsvImportSchema,
  sheetImportSchema,
  flattenIssues,
} from "./schema";
import {
  createStudent,
  updateStudent,
  updateStudentStatus,
  bulkUpdateStudentStatus,
  deleteStudent,
  transferStudent,
  bulkCreateStudents,
  importSheetStudents,
  quickAddStudent,
} from "./mutations";
import { STUDENT_STATUS_META } from "@/lib/students/status";

const STUDENT_WRITE_ROLES = ["super_admin", "admin", "class_teacher"];
const STUDENT_ADMIN_ROLES = ["super_admin", "admin"];

const uuidSchema = z.uuid("Invalid student ID");

const SAFE_STUDENT_ACTION_MESSAGES = new Set([
  "Roll number already exists in target class and section",
  "One or more roll numbers already exist in this section",
  "Student not found",
  "Student status column is not available yet. Run the latest database migration first.",
  "Invalid image file content. Upload a valid JPG, PNG, or WebP image.",
  "Invalid document file content. Upload a valid JPG, PNG, WebP image, or PDF file.",
]);

function toSafeActionError(
  err: unknown,
  fallback: string
): { success: false; message: string } {
  if (err instanceof Error && SAFE_STUDENT_ACTION_MESSAGES.has(err.message)) {
    return { success: false, message: err.message };
  }
  return { success: false, message: sanitizeApiError(err, fallback) };
}

function asNonEmptyFile(entry: FormDataEntryValue | null): File | null {
  if (typeof File !== "undefined" && entry instanceof File && entry.size > 0) {
    return entry;
  }
  return null;
}

async function assertClassTeacherScope(
  supabase: SupabaseClient<Database>,
  userId: string,
  role: string,
  targets: Array<{
    class_id: string | null | undefined;
    section_id: string | null | undefined;
  }>
): Promise<{ allowed: boolean; message?: string }> {
  if (role !== "class_teacher") {
    return { allowed: true };
  }

  const { data: assigned, error } = await getAssignedClasses(supabase, userId);
  if (error) {
    console.error("[StudentActions] getAssignedClasses failed:", error);
    return {
      allowed: false,
      message: "Failed to verify class teacher permissions.",
    };
  }

  if (assigned.length === 0) {
    return { allowed: false, message: "You do not have any assigned classes." };
  }

  const assignedSet = new Set(
    assigned.map((a) => `${a.class_id}:${a.section_id}`)
  );
  for (const target of targets) {
    if (
      !target.class_id ||
      !target.section_id ||
      !assignedSet.has(`${target.class_id}:${target.section_id}`)
    ) {
      return {
        allowed: false,
        message: "You can only manage students in your assigned class and section.",
      };
    }
  }

  return { allowed: true };
}

/** Serializable state consumed by `useActionState`. */
export type StudentFormState = {
  success: boolean;
  message?: string;
  errors?: Record<string, string>;
} | null;

/**
 * Create or update a student. When FormData carries a non-empty `id`,
 * an update is performed instead of an insert.
 * Also handles optional student photograph, birth certificate, and document uploads.
 */
export async function saveStudentAction(
  _prevState: StudentFormState,
  formData: FormData
): Promise<StudentFormState> {
  const auth = await requireRole(STUDENT_WRITE_ROLES);
  if (auth instanceof NextResponse) {
    return {
      success: false,
      message: "You are not authorized to manage students.",
    };
  }

  const scalarEntries: Record<string, unknown> = {};
  for (const [key, value] of formData.entries()) {
    if (key === "quotas") continue;
    if (typeof value === "string") {
      scalarEntries[key] = value;
    }
  }
  scalarEntries.quotas = formData
    .getAll("quotas")
    .filter((v): v is string => typeof v === "string" && v.trim().length > 0);

  const studentPhoto = asNonEmptyFile(formData.get("student_photo"));
  const birthCertFile = asNonEmptyFile(formData.get("birth_certificate_file"));
  const otherDocFile = asNonEmptyFile(formData.get("other_document_file"));

  const fileErrors: Record<string, string> = {};
  const photoErr = validateAdmissionFile(studentPhoto, "photo", false);
  if (photoErr) fileErrors.student_photo = photoErr;
  const birthErr = validateAdmissionFile(birthCertFile, "document", false);
  if (birthErr) fileErrors.birth_certificate_file = birthErr;
  const otherErr = validateAdmissionFile(otherDocFile, "document", false);
  if (otherErr) fileErrors.other_document_file = otherErr;

  const parsed = saveStudentSchema.safeParse(scalarEntries);
  if (!parsed.success || Object.keys(fileErrors).length > 0) {
    return {
      success: false,
      message: "Please fix the highlighted fields.",
      errors: {
        ...(parsed.success ? {} : flattenIssues(parsed.error)),
        ...fileErrors,
      },
    };
  }

  const uploadedObjects: Array<{ bucket: string; path: string }> = [];

  let storageClient: SupabaseClient<Database> = auth.supabase;
  try {
    storageClient = createAdminClient() as unknown as SupabaseClient<Database>;
  } catch {
    storageClient = auth.supabase;
  }

  const cleanupUploaded = async () => {
    for (const item of uploadedObjects) {
      try {
        await storageClient.storage.from(item.bucket).remove([item.path]);
      } catch {
        // Ignore cleanup failures after failed student save
      }
    }
  };

  try {
    const data = parsed.data;
    const targets: Array<{
      class_id: string | null | undefined;
      section_id: string | null | undefined;
    }> = [{ class_id: data.class_id, section_id: data.section_id }];

    if (data.id && auth.role === "class_teacher") {
      const { data: existing, error: lookupErr } = await auth.supabase
        .from("students")
        .select("class_id, section_id")
        .eq("id", data.id)
        .maybeSingle();

      if (lookupErr) {
        return toSafeActionError(lookupErr, "Failed to verify student");
      }
      if (!existing) {
        return { success: false, message: "Student not found" };
      }
      targets.push({
        class_id: existing.class_id,
        section_id: existing.section_id,
      });
    }

    const scopeCheck = await assertClassTeacherScope(
      auth.supabase,
      auth.user.id,
      auth.role,
      targets
    );
    if (!scopeCheck.allowed) {
      return { success: false, message: scopeCheck.message };
    }

    // Prevent class teachers from modifying billing-sensitive fields
    if (auth.role === "class_teacher") {
      delete (data as Record<string, unknown>).fees_start_month;
    }

    const folderKey =
      data.id ||
      globalThis.crypto.randomUUID().replace(/-/g, "").slice(0, 12);
    const ts = Date.now();

    const uploadFile = async (
      file: File,
      bucket: "student-photos" | "attachments",
      prefix: string,
      kind: "photo" | "document"
    ): Promise<string> => {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const magic = inspectAdmissionFileMagicBytes(bytes, kind);
      if (!magic) {
        throw new Error(
          kind === "photo"
            ? "Invalid image file content. Upload a valid JPG, PNG, or WebP image."
            : "Invalid document file content. Upload a valid JPG, PNG, WebP image, or PDF file."
        );
      }
      const path = `students/${folderKey}/${prefix}-${ts}.${magic.ext}`;
      const { error: uploadErr } = await storageClient.storage
        .from(bucket)
        .upload(path, bytes, {
          contentType: magic.mime,
          upsert: true,
        });
      if (uploadErr) {
        throw new Error(`Upload failed (${prefix}): ${uploadErr.message}`);
      }
      uploadedObjects.push({ bucket, path });
      return path;
    };

    // Never trust arbitrary client-supplied storage object keys (IDOR prevention).
    // Only keep uploaded paths created in this request, or omit on update so existing DB values persist.
    delete data.birth_certificate_path;
    delete data.other_document_path;
    if (studentPhoto) {
      const photoPath = await uploadFile(studentPhoto, "student-photos", "photo", "photo");
      const { data: pub } = storageClient.storage
        .from("student-photos")
        .getPublicUrl(photoPath);
      if (pub?.publicUrl) {
        data.photo_url = pub.publicUrl;
      }
    } else if (data.id && data.photo_url) {
      // Allow clearing photo explicitly ("") or keeping the student's existing photo_url only
      const { data: existingPhoto } = await auth.supabase
        .from("students")
        .select("photo_url")
        .eq("id", data.id)
        .maybeSingle();
      if (data.photo_url !== existingPhoto?.photo_url) {
        delete data.photo_url;
      }
    } else if (!data.id) {
      delete data.photo_url;
    }

    if (birthCertFile) {
      data.birth_certificate_path = await uploadFile(
        birthCertFile,
        "attachments",
        "birth_certificate",
        "document"
      );
    }

    if (otherDocFile) {
      data.other_document_path = await uploadFile(
        otherDocFile,
        "attachments",
        "other_document",
        "document"
      );
    }

    if (data.id) {
      const { id: _id, ...rest } = data;
      await updateStudent(data.id, rest);
      revalidatePath("/students");
      revalidatePath(`/students/${data.id}`);
      return { success: true, message: "Student updated" };
    }
    const student = await createStudent(data);
    revalidatePath("/students");
    return { success: true, message: `Added: ${student.name}` };
  } catch (err) {
    await cleanupUploaded();
    return toSafeActionError(err, "Failed to save student");
  }
}

/** Inline quick-add (roll + name) from the table footer. */
export async function quickAddStudentAction(
  _prevState: StudentFormState,
  formData: FormData
): Promise<StudentFormState> {
  const auth = await requireRole(STUDENT_WRITE_ROLES);
  if (auth instanceof NextResponse) {
    return {
      success: false,
      message: "You are not authorized to add students.",
    };
  }

  const parsed = quickAddStudentSchema.safeParse(
    Object.fromEntries(formData.entries())
  );
  if (!parsed.success) {
    return {
      success: false,
      message: "Roll and name are required.",
      errors: flattenIssues(parsed.error),
    };
  }

  try {
    const scopeCheck = await assertClassTeacherScope(
      auth.supabase,
      auth.user.id,
      auth.role,
      [{ class_id: parsed.data.class_id, section_id: parsed.data.section_id }]
    );
    if (!scopeCheck.allowed) {
      return { success: false, message: scopeCheck.message };
    }

    await quickAddStudent(parsed.data);
    revalidatePath("/students");
    return { success: true, message: `Added: ${parsed.data.name}` };
  } catch (err) {
    return toSafeActionError(err, "Failed to add student");
  }
}

/** Imperative delete (invoked from ConfirmDialog). */
export async function deleteStudentAction(
  id: string
): Promise<{ success: boolean; message?: string }> {
  const auth = await requireRole(STUDENT_ADMIN_ROLES);
  if (auth instanceof NextResponse) {
    return {
      success: false,
      message: "Only administrators are authorized to delete students.",
    };
  }

  const idCheck = uuidSchema.safeParse(id);
  if (!idCheck.success) {
    return { success: false, message: "Invalid student ID." };
  }

  try {
    await deleteStudent(idCheck.data);
    revalidatePath("/students");
    return { success: true };
  } catch (err) {
    return toSafeActionError(err, "Failed to delete student");
  }
}

/** Imperative class/section transfer with duplicate-roll protection. */
export async function transferStudentAction(input: unknown): Promise<{
  success: boolean;
  message?: string;
}> {
  const auth = await requireRole(STUDENT_WRITE_ROLES);
  if (auth instanceof NextResponse) {
    return {
      success: false,
      message: "You are not authorized to transfer students.",
    };
  }

  const parsed = transferStudentSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, message: "Please fill all transfer fields." };
  }

  try {
    if (auth.role === "class_teacher") {
      const { data: existing, error: lookupErr } = await auth.supabase
        .from("students")
        .select("class_id, section_id")
        .eq("id", parsed.data.student_id)
        .maybeSingle();

      if (lookupErr) {
        return toSafeActionError(lookupErr, "Failed to verify student");
      }
      if (!existing) {
        return { success: false, message: "Student not found" };
      }

      const scopeCheck = await assertClassTeacherScope(
        auth.supabase,
        auth.user.id,
        auth.role,
        [
          { class_id: existing.class_id, section_id: existing.section_id },
          {
            class_id: parsed.data.target_class_id,
            section_id: parsed.data.target_section_id,
          },
        ]
      );
      if (!scopeCheck.allowed) {
        return { success: false, message: scopeCheck.message };
      }
    }

    await transferStudent(parsed.data);
    revalidatePath("/students");
    revalidatePath(`/students/${parsed.data.student_id}`);
    return { success: true, message: "Student transferred successfully" };
  } catch (err) {
    return toSafeActionError(err, "Failed to transfer student");
  }
}

/** Update a single student's enrollment status (active, inactive, transferred, graduated). */
export async function updateStudentStatusAction(input: unknown): Promise<{
  success: boolean;
  message?: string;
}> {
  const auth = await requireRole(STUDENT_WRITE_ROLES);
  if (auth instanceof NextResponse) {
    return {
      success: false,
      message: "You are not authorized to update student status.",
    };
  }

  const parsed = updateStudentStatusSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      message: flattenIssues(parsed.error).status ?? "Invalid status update.",
    };
  }

  try {
    const { data: existing, error: lookupErr } = await auth.supabase
      .from("students")
      .select("id, name, class_id, section_id")
      .eq("id", parsed.data.student_id)
      .maybeSingle();

    if (lookupErr) {
      return toSafeActionError(lookupErr, "Failed to verify student");
    }
    if (!existing) {
      return { success: false, message: "Student not found" };
    }

    const scopeCheck = await assertClassTeacherScope(
      auth.supabase,
      auth.user.id,
      auth.role,
      [{ class_id: existing.class_id, section_id: existing.section_id }]
    );
    if (!scopeCheck.allowed) {
      return { success: false, message: scopeCheck.message };
    }

    await updateStudentStatus(parsed.data.student_id, parsed.data.status);
    revalidatePath("/students");
    revalidatePath(`/students/${parsed.data.student_id}`);
    const meta = STUDENT_STATUS_META[parsed.data.status];
    return {
      success: true,
      message: `${existing.name} marked as ${meta.label}`,
    };
  } catch (err) {
    return toSafeActionError(err, "Failed to update student status");
  }
}

/** Bulk update enrollment status for multiple selected students. */
export async function bulkUpdateStudentStatusAction(input: unknown): Promise<{
  success: boolean;
  updated?: number;
  message?: string;
}> {
  const auth = await requireRole(STUDENT_WRITE_ROLES);
  if (auth instanceof NextResponse) {
    return {
      success: false,
      message: "You are not authorized to update student status.",
    };
  }

  const parsed = bulkUpdateStudentStatusSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      message:
        flattenIssues(parsed.error).student_ids ??
        flattenIssues(parsed.error).status ??
        "Invalid bulk status update.",
    };
  }

  try {
    const uniqueIds = Array.from(new Set(parsed.data.student_ids));
    if (auth.role === "class_teacher") {
      const { data: rows, error: lookupErr } = await auth.supabase
        .from("students")
        .select("id, class_id, section_id")
        .in("id", uniqueIds);

      if (lookupErr) {
        return toSafeActionError(lookupErr, "Failed to verify selected students");
      }
      if (!rows || rows.length !== uniqueIds.length) {
        return { success: false, message: "One or more selected students were not found." };
      }

      const scopeCheck = await assertClassTeacherScope(
        auth.supabase,
        auth.user.id,
        auth.role,
        rows.map((r) => ({ class_id: r.class_id, section_id: r.section_id }))
      );
      if (!scopeCheck.allowed) {
        return { success: false, message: scopeCheck.message };
      }
    }

    const updated = await bulkUpdateStudentStatus(uniqueIds, parsed.data.status);
    revalidatePath("/students");
    const meta = STUDENT_STATUS_META[parsed.data.status];
    return {
      success: true,
      updated,
      message: `${updated} student${updated === 1 ? "" : "s"} marked as ${meta.label}`,
    };
  } catch (err) {
    return toSafeActionError(err, "Failed to update student status");
  }
}

/** Bulk insert of CSV rows (parsed client-side, validated server-side). */
export async function importStudentsFromCsvAction(input: unknown): Promise<{
  success: boolean;
  imported?: number;
  message?: string;
}> {
  const auth = await requireRole(STUDENT_ADMIN_ROLES);
  if (auth instanceof NextResponse) {
    return {
      success: false,
      message: "Only administrators are authorized to import students.",
    };
  }

  const parsed = bulkCsvImportSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      message: flattenIssues(parsed.error)._form ?? "Import failed",
    };
  }

  try {
    const { class_id, section_id, rows } = parsed.data;
    const scopeCheck = await assertClassTeacherScope(
      auth.supabase,
      auth.user.id,
      auth.role,
      [{ class_id, section_id }]
    );
    if (!scopeCheck.allowed) {
      return { success: false, message: scopeCheck.message };
    }

    const count = await bulkCreateStudents(class_id, section_id, rows);
    revalidatePath("/students");
    return {
      success: true,
      imported: count,
      message: `${count} students imported successfully`,
    };
  } catch (err) {
    return toSafeActionError(err, "Import failed");
  }
}

/**
 * Upserts Google Sheets rows and optionally persists the sheet config.
 * Sheet contents are fetched via /api/sheets by the caller; this action
 * performs all database writes server-side.
 */
export async function importStudentsFromSheetsAction(input: unknown): Promise<{
  success: boolean;
  imported?: number;
  message?: string;
}> {
  const auth = await requireRole(STUDENT_ADMIN_ROLES);
  if (auth instanceof NextResponse) {
    return {
      success: false,
      message:
        "Only administrators are authorized to import students from Google Sheets.",
    };
  }

  const parsed = sheetImportSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      message: flattenIssues(parsed.error)._form ?? "Sheet import failed",
    };
  }

  try {
    const { class_id, section_id, sheet_id, sheet_range, rows, persist_config } =
      parsed.data;
    const scopeCheck = await assertClassTeacherScope(
      auth.supabase,
      auth.user.id,
      auth.role,
      [{ class_id, section_id }]
    );
    if (!scopeCheck.allowed) {
      return { success: false, message: scopeCheck.message };
    }

    const count = await importSheetStudents({
      classId: class_id,
      sectionId: section_id,
      sheetId: sheet_id,
      sheetRange: sheet_range,
      rows,
      persistConfig: persist_config,
    });
    revalidatePath("/students");
    return {
      success: true,
      imported: count,
      message: `${count} students imported`,
    };
  } catch (err) {
    return toSafeActionError(err, "Failed to import Google Sheets data");
  }
}
