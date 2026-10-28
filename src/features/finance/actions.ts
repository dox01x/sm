"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/api-auth";
import { NextResponse } from "next/server";
import { collectTuitionFee } from "./mutations";
import { validateFeeCollection } from "./validation";
import type { FeeCollectionPayload } from "./types";

export async function collectFeeAction(payload: FeeCollectionPayload, collectedBy?: string) {
  // Financial mutation — restricted to finance roles; identity comes from the session.
  const auth = await requireRole(["super_admin", "admin", "accountant"]);
  if (auth instanceof NextResponse) {
    return { success: false, message: "You are not authorized to collect fees." };
  }

  const validation = validateFeeCollection(payload);
  if (!validation.valid) {
    return { success: false, errors: validation.errors };
  }

  try {
    const payment = await collectTuitionFee(payload, collectedBy || auth.user.id);
    revalidatePath("/finance");
    revalidatePath("/finance/payments");
    revalidatePath("/finance/dues");
    revalidatePath("/finance/tuition/collect");
    revalidatePath("/finance/tuition/overdue");
    revalidatePath("/dashboard");
    return { success: true, payment };
  } catch (error: unknown) {
    return { success: false, message: error instanceof Error ? error.message : "Failed to process payment." };
  }
}
