"use server";

import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { getAssignedClasses, requireRole, sanitizeApiError } from "@/lib/api-auth";
import {
  saveStudentSchema,
  quickAddStudentSchema,
  transferStudentSchema,
  bulkCsvImportSchema,
  sheetImportSchema,
  flattenIssues,
} from "./schema";
import {
  createStudent,
  updateStudent,
  deleteStudent,
  transferStudent,
  bulkCreateStudents,
  importSheetStudents,
  quickAddStudent,
} from "./mutations";

const STUDENT_WRITE_ROLES = ["super_admin", "admin", "class_teacher"];

const uuidSchema = z.uuid("Invalid student ID");

const SAFE_STUDENT_ACTION_MESSAGES = new Set([
  "Roll number already exists in target class and section",
  "Student not found",
]);

function toSafeActionError(err: unknown, fallback: string): { success: false; message: string } {
  if (err instanceof Error && SAFE_STUDENT_ACTION_MESSAGES.has(err.message)) {
    return { success: false, message: err.message };
  }
  return { success: false, message: sanitizeApiError(err, fallback) };
}

async function assertClassTeacherScope(
  supabase: SupabaseClient<Database>,
  userId: string,
  role: string,
  targets: Array<{ class_id: string | null | undefined; section_id: string | null | undefined }>
): Promise<{ allowed: boolean; message?: string }> {
  if (role !== "class_teacher") {
    return { allowed: true };
  }

  const { data: assigned, error } = await getAssignedClasses(supabase, userId);
  if (error) {
    console.error("[StudentActions] getAssignedClasses failed:", error);
    return { allowed: false, message: "Failed to verify class teacher permissions." };
  }

  if (assigned.length === 0) {
    return { allowed: false, message: "You do not have any assigned classes." };
  }

  const assignedSet = new Set(assigned.map((a) => `${a.class_id}:${a.section_id}`));
  for (const target of targets) {
    if (!target.class_id || !target.section_id || !assignedSet.has(`${target.class_id}:${target.section_id}`)) {
      return { allowed: false, message: "You can only manage students in your assigned class and section." };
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
 */
export async function saveStudentAction(
  _prevState: StudentFormState,
  formData: FormData,
): Promise<StudentFormState> {
  const auth = await requireRole(STUDENT_WRITE_ROLES);
  if (auth instanceof NextResponse) {
    return { success: false, message: "You are not authorized to manage students." };
  }

  const parsed = saveStudentSchema.safeParse(Object.fromEntries(formData.entries()));
  if (!parsed.success) {
    return {
      success: false,
      message: "Please fix the highlighted fields.",
      errors: flattenIssues(parsed.error),
    };
  }

  try {
    const data = parsed.data;
    const targets: Array<{ class_id: string | null | undefined; section_id: string | null | undefined }> = [
      { class_id: data.class_id, section_id: data.section_id },
    ];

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
      targets.push({ class_id: existing.class_id, section_id: existing.section_id });
    }

    const scopeCheck = await assertClassTeacherScope(auth.supabase, auth.user.id, auth.role, targets);
    if (!scopeCheck.allowed) {
      return { success: false, message: scopeCheck.message };
    }

    if (data.id) {
      const { id: _id, ...rest } = data;
      await updateStudent(data.id, rest);
      revalidatePath("/students");
      return { success: true, message: "Student updated" };
    }
    const student = await createStudent(data);
    revalidatePath("/students");
    return { success: true, message: `Added: ${student.name}` };
  } catch (err) {
    return toSafeActionError(err, "Failed to save student");
  }
}

/** Inline quick-add (roll + name) from the table footer. */
export async function quickAddStudentAction(
  _prevState: StudentFormState,
  formData: FormData,
): Promise<StudentFormState> {
  const auth = await requireRole(STUDENT_WRITE_ROLES);
  if (auth instanceof NextResponse) {
    return { success: false, message: "You are not authorized to add students." };
  }

  const parsed = quickAddStudentSchema.safeParse(Object.fromEntries(formData.entries()));
  if (!parsed.success) {
    return {
      success: false,
      message: "Roll and name are required.",
      errors: flattenIssues(parsed.error),
    };
  }

  try {
    const scopeCheck = await assertClassTeacherScope(auth.supabase, auth.user.id, auth.role, [
      { class_id: parsed.data.class_id, section_id: parsed.data.section_id },
    ]);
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
export async function deleteStudentAction(id: string): Promise<{ success: boolean; message?: string }> {
  const auth = await requireRole(STUDENT_WRITE_ROLES);
  if (auth instanceof NextResponse) {
    return { success: false, message: "You are not authorized to delete students." };
  }

  const idCheck = uuidSchema.safeParse(id);
  if (!idCheck.success) {
    return { success: false, message: "Invalid student ID." };
  }

  try {
    if (auth.role === "class_teacher") {
      const { data: existing, error: lookupErr } = await auth.supabase
        .from("students")
        .select("class_id, section_id")
        .eq("id", idCheck.data)
        .maybeSingle();

      if (lookupErr) {
        return toSafeActionError(lookupErr, "Failed to verify student");
      }
      if (!existing) {
        return { success: false, message: "Student not found" };
      }

      const scopeCheck = await assertClassTeacherScope(auth.supabase, auth.user.id, auth.role, [
        { class_id: existing.class_id, section_id: existing.section_id },
      ]);
      if (!scopeCheck.allowed) {
        return { success: false, message: scopeCheck.message };
      }
    }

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
    return { success: false, message: "You are not authorized to transfer students." };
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

      const scopeCheck = await assertClassTeacherScope(auth.supabase, auth.user.id, auth.role, [
        { class_id: existing.class_id, section_id: existing.section_id },
        { class_id: parsed.data.target_class_id, section_id: parsed.data.target_section_id },
      ]);
      if (!scopeCheck.allowed) {
        return { success: false, message: scopeCheck.message };
      }
    }

    await transferStudent(parsed.data);
    revalidatePath("/students");
    return { success: true, message: "Student transferred successfully" };
  } catch (err) {
    return toSafeActionError(err, "Failed to transfer student");
  }
}

/** Bulk insert of CSV rows (parsed client-side, validated server-side). */
export async function importStudentsFromCsvAction(input: unknown): Promise<{
  success: boolean;
  imported?: number;
  message?: string;
}> {
  const auth = await requireRole(STUDENT_WRITE_ROLES);
  if (auth instanceof NextResponse) {
    return { success: false, message: "You are not authorized to import students." };
  }

  const parsed = bulkCsvImportSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, message: flattenIssues(parsed.error)._form ?? "Import failed" };
  }

  try {
    const { class_id, section_id, rows } = parsed.data;
    const scopeCheck = await assertClassTeacherScope(auth.supabase, auth.user.id, auth.role, [
      { class_id, section_id },
    ]);
    if (!scopeCheck.allowed) {
      return { success: false, message: scopeCheck.message };
    }

    const count = await bulkCreateStudents(class_id, section_id, rows);
    revalidatePath("/students");
    return { success: true, imported: count, message: `${count} students imported successfully` };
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
  const auth = await requireRole(STUDENT_WRITE_ROLES);
  if (auth instanceof NextResponse) {
    return { success: false, message: "You are not authorized to import students from Google Sheets." };
  }

  const parsed = sheetImportSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, message: flattenIssues(parsed.error)._form ?? "Sheet import failed" };
  }

  try {
    const { class_id, section_id, sheet_id, sheet_range, rows, persist_config } = parsed.data;
    const scopeCheck = await assertClassTeacherScope(auth.supabase, auth.user.id, auth.role, [
      { class_id, section_id },
    ]);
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
    return { success: true, imported: count, message: `${count} students imported` };
  } catch (err) {
    return toSafeActionError(err, "Failed to import Google Sheets data");
  }
}
