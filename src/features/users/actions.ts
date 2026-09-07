"use server";

import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { requireRole } from "@/lib/api-auth";
import { updateUserRole } from "./mutations";
import { validateUserRoleUpdate } from "./validation";
import type { UserRole } from "@/types/auth";

export async function changeUserRoleAction(userId: string, role: UserRole) {
  // User management — restricted to super_admin only.
  const auth = await requireRole("super_admin");
  if (auth instanceof NextResponse) {
    return { success: false, message: "You are not authorized to change user roles." };
  }

  const validation = validateUserRoleUpdate(userId, role);
  if (!validation.valid) {
    return { success: false, errors: validation.errors };
  }

  try {
    const updated = await updateUserRole(userId, role);
    revalidatePath("/settings/users");
    revalidatePath("/dashboard/users");
    return { success: true, user: updated };
  } catch (error: unknown) {
    return { success: false, message: error instanceof Error ? error.message : "Failed to update role." };
  }
}
