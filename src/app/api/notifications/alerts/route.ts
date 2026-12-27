import { NextResponse } from "next/server";
import { getAssignedClasses, requireRole, sanitizeApiError } from "@/lib/api-auth";
import { APP_ROLES } from "@/lib/schemas/api";
import {
  getLightweightNotificationAlertsResult,
  type NotificationAlertItem,
  type UserRoleContext,
} from "@/lib/dashboard/dashboard-service";
import type { UserRole } from "@/lib/rbac";

export const dynamic = "force-dynamic";

const ALERTS_CACHE_TTL_MS = 60_000; // 60 seconds per-user isolate cache
const alertsCache = new Map<
  string,
  { alerts: NotificationAlertItem[]; expiresAt: number }
>();

export async function GET() {
  try {
    const auth = await requireRole([...APP_ROLES]);
    if (auth instanceof NextResponse) return auth;
    const { user, supabase, role: resolvedRole } = auth;

    const role = resolvedRole as UserRole;
    const cacheKey = `${user.id}:${role}`;
    const cached = alertsCache.get(cacheKey);
    if (cached && Date.now() < cached.expiresAt) {
      return NextResponse.json({ success: true, alerts: cached.alerts });
    }

    let assignments: { class_id: string; section_id: string }[] = [];
    let assignmentLookupFailed = false;
    if (role === "class_teacher") {
      const assignedRes = await getAssignedClasses(supabase, user.id);
      if (assignedRes.error) {
        assignmentLookupFailed = true;
      } else {
        assignments = assignedRes.data;
      }
    }

    const roleContext: UserRoleContext = {
      role,
      userId: user.id,
      assignedClasses: assignments,
    };

    const { alerts, hadError } = await getLightweightNotificationAlertsResult(
      supabase,
      roleContext
    );

    // Only cache clean results so transient DB errors never get pinned for 60s
    if (!hadError && !assignmentLookupFailed) {
      if (alertsCache.size > 200) {
        alertsCache.clear();
      }
      alertsCache.set(cacheKey, {
        alerts,
        expiresAt: Date.now() + ALERTS_CACHE_TTL_MS,
      });
    }

    return NextResponse.json({ success: true, alerts });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: sanitizeApiError(err, "Failed to load notifications") },
      { status: 500 }
    );
  }
}
