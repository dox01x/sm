"use server";

import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { requireRole } from "@/lib/api-auth";
import { upsertBatchMarks } from "./mutations";
import { validateMarksPayload } from "./validation";
import type { BatchMarksSavePayload } from "./types";

export async function saveBatchMarksAction(payload: BatchMarksSavePayload) {
  // Academic mutation — mirrors /marks page RBAC.
  const auth = await requireRole(["super_admin", "admin", "exam_controller", "class_teacher"]);
  if (auth instanceof NextResponse) {
    return { success: false, message: "You are not authorized to save marks." };
  }

  const validation = validateMarksPayload(payload);
  if (!validation.valid) {
    return { success: false, errors: validation.errors };
  }

  try {
    const data = await upsertBatchMarks(payload);
    revalidatePath("/marks");
    revalidatePath("/marks/entry");
    revalidatePath("/results");
    return { success: true, data };
  } catch (error: unknown) {
    return { success: false, message: error instanceof Error ? error.message : "Failed to save marks." };
  }
}
