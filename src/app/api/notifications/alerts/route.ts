import { NextResponse } from "next/server";
import { getAssignedClasses, requireRole, sanitizeApiError } from "@/lib/api-auth";
import { APP_ROLES } from "@/lib/schemas/api";
import {
  calculateDateRangeBounds,
  fetchStudentRoster,
  getAcademicMetrics,
  getAttendanceMetrics,
  getAttentionAlerts,
  getFinanceMetrics,
  type AcademicMetrics,
  type AttendanceMetrics,
  type DashboardFilters,
  type FinanceMetrics,
  type UserRoleContext,
} from "@/lib/dashboard/dashboard-service";
import type { UserRole } from "@/lib/rbac";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const auth = await requireRole([...APP_ROLES]);
    if (auth instanceof NextResponse) return auth;
    const { user, supabase, role: resolvedRole } = auth;

    const role = resolvedRole as UserRole;
    let assignments: { class_id: string; section_id: string }[] = [];
    if (role === "class_teacher") {
      const assignedRes = await getAssignedClasses(supabase, user.id);
      assignments = assignedRes.data;
    }

    const roleContext: UserRoleContext = {
      role,
      userId: user.id,
      assignedClasses: assignments,
    };

    const filters: DashboardFilters = { range: "30d" };
    const bounds = calculateDateRangeBounds("30d");

    const needsFinance = role === "super_admin" || role === "admin" || role === "accountant";
    const needsAttendance = role === "super_admin" || role === "admin" || role === "class_teacher";
    const needsAcademic = role === "super_admin" || role === "admin" || role === "exam_controller";

    const rosterPromise = needsFinance
      ? fetchStudentRoster(supabase, filters, roleContext)
      : undefined;

    const [financeMetrics, attendanceMetrics, academicMetrics] = await Promise.all([
      needsFinance
        ? getFinanceMetrics(supabase, bounds, filters, roleContext, rosterPromise)
        : Promise.resolve(null as unknown as FinanceMetrics),
      needsAttendance
        ? getAttendanceMetrics(supabase, bounds, filters, roleContext)
        : Promise.resolve(null as unknown as AttendanceMetrics),
      needsAcademic
        ? getAcademicMetrics(supabase, bounds, roleContext)
        : Promise.resolve(null as unknown as AcademicMetrics),
    ]);

    const alerts = await getAttentionAlerts(
      supabase,
      financeMetrics,
      attendanceMetrics,
      academicMetrics,
      roleContext
    );

    return NextResponse.json({ success: true, alerts });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: sanitizeApiError(err, "Failed to load notifications") },
      { status: 500 }
    );
  }
}
