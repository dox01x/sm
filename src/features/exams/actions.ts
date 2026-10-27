"use server";

import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { requireRole } from "@/lib/api-auth";
import { createExam, updateExam, deleteExam } from "./mutations";
import { validateExamInput, type ExamInput } from "./validation";

export async function addExamAction(input: ExamInput) {
  // Mirrors /exams page RBAC.
  const auth = await requireRole(["super_admin", "admin", "exam_controller"]);
  if (auth instanceof NextResponse) {
    return { success: false, message: "You are not authorized to create exams." };
  }

  const validation = validateExamInput(input);
  if (!validation.valid) {
    return { success: false, errors: validation.errors };
  }

  try {
    const exam = await createExam(input);
    revalidatePath("/exams");
    return { success: true, exam };
  } catch (error: unknown) {
    return { success: false, message: error instanceof Error ? error.message : "Failed to create exam." };
  }
}

export async function updateExamAction(id: string, input: Partial<ExamInput>) {
  const auth = await requireRole(["super_admin", "admin", "exam_controller"]);
  if (auth instanceof NextResponse) {
    return { success: false, message: "You are not authorized to update exams." };
  }

  try {
    const exam = await updateExam(id, input);
    revalidatePath("/exams");
    revalidatePath(`/exams/${id}`);
    return { success: true, exam };
  } catch (error: unknown) {
    return { success: false, message: error instanceof Error ? error.message : "Failed to update exam." };
  }
}

export async function deleteExamAction(id: string) {
  const auth = await requireRole(["super_admin", "admin", "exam_controller"]);
  if (auth instanceof NextResponse) {
    return { success: false, message: "You are not authorized to delete exams." };
  }

  try {
    await deleteExam(id);
    revalidatePath("/exams");
    return { success: true };
  } catch (error: unknown) {
    return { success: false, message: error instanceof Error ? error.message : "Failed to delete exam." };
  }
}
