"use server";

import { revalidatePath } from "next/cache";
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

/** Serializable state consumed by `useActionState`. */
export type StudentFormState = {
  success: boolean;
  message?: string;
  errors?: Record<string, string>;
} | null;

function toErrorState(err: unknown, fallback: string): { success: false; message: string } {
  return {
    success: false,
    message: err instanceof Error ? err.message : fallback,
  };
}

/**
 * Create or update a student. When FormData carries a non-empty `id`,
 * an update is performed instead of an insert.
 */
export async function saveStudentAction(
  _prevState: StudentFormState,
  formData: FormData,
): Promise<StudentFormState> {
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
    return toErrorState(err, "Failed to save student");
  }
}

/** Inline quick-add (roll + name) from the table footer. */
export async function quickAddStudentAction(
  _prevState: StudentFormState,
  formData: FormData,
): Promise<StudentFormState> {
  const parsed = quickAddStudentSchema.safeParse(Object.fromEntries(formData.entries()));
  if (!parsed.success) {
    return {
      success: false,
      message: "Roll and name are required.",
      errors: flattenIssues(parsed.error),
    };
  }

  try {
    await quickAddStudent(parsed.data);
    revalidatePath("/students");
    return { success: true, message: `Added: ${parsed.data.name}` };
  } catch (err) {
    return toErrorState(err, "Failed to add student");
  }
}

/** Imperative delete (invoked from ConfirmDialog). */
export async function deleteStudentAction(id: string): Promise<{ success: boolean; message?: string }> {
  try {
    await deleteStudent(id);
    revalidatePath("/students");
    return { success: true };
  } catch (err) {
    return toErrorState(err, "Failed to delete student");
  }
}

/** Imperative class/section transfer with duplicate-roll protection. */
export async function transferStudentAction(input: unknown): Promise<{
  success: boolean;
  message?: string;
}> {
  const parsed = transferStudentSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, message: "Please fill all transfer fields." };
  }

  try {
    await transferStudent(parsed.data);
    revalidatePath("/students");
    return { success: true, message: "Student transferred successfully" };
  } catch (err) {
    return toErrorState(err, "Failed to transfer student");
  }
}

/** Bulk insert of CSV rows (parsed client-side, validated server-side). */
export async function importStudentsFromCsvAction(input: unknown): Promise<{
  success: boolean;
  imported?: number;
  message?: string;
}> {
  const parsed = bulkCsvImportSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, message: flattenIssues(parsed.error)._form ?? "Import failed" };
  }

  try {
    const { class_id, section_id, rows } = parsed.data;
    const count = await bulkCreateStudents(class_id, section_id, rows);
    revalidatePath("/students");
    return { success: true, imported: count, message: `${count} students imported successfully` };
  } catch (err) {
    return toErrorState(err, "Import failed");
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
  const parsed = sheetImportSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, message: flattenIssues(parsed.error)._form ?? "Sheet import failed" };
  }

  try {
    const { class_id, section_id, sheet_id, sheet_range, rows, persist_config } = parsed.data;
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
    return toErrorState(err, "Failed to import Google Sheets data");
  }
}
