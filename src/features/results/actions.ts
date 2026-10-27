"use server";

import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { requireRole } from "@/lib/api-auth";
import { setExamPublicationStatus } from "./mutations";
import { validatePublishPayload } from "./validation";
import type { PublishResultPayload } from "./types";

export async function publishResultAction(payload: PublishResultPayload) {
  // Publishing results exposes them to students/guardians — restricted to exam roles.
  const auth = await requireRole(["super_admin", "admin", "exam_controller"]);
  if (auth instanceof NextResponse) {
    return { success: false, message: "You are not authorized to publish results." };
  }

  const validation = validatePublishPayload(payload);
  if (!validation.valid) {
    return { success: false, errors: validation.errors };
  }

  try {
    const updated = await setExamPublicationStatus(payload.exam_id, payload.is_published);
    revalidatePath("/results");
    revalidatePath("/results/publish");
    revalidatePath("/exams");
    return { success: true, exam: updated };
  } catch (error: unknown) {
    return { success: false, message: error instanceof Error ? error.message : "Failed to update publication status." };
  }
}
