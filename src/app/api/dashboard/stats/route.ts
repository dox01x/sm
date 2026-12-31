import { NextRequest, NextResponse } from "next/server";
import { requireRole, sanitizeApiError } from "@/lib/api-auth";
import { APP_ROLES } from "@/lib/schemas/api";
import { isUuid } from "@/lib/validation";
import { filterDisplayClasses } from "@/lib/class-normalization";
import { getPublicSchoolBranding } from "@/lib/supabase/public-branding";
import {
  calculateDateRangeBounds,
  fetchStudentRoster,
  getStudentMetrics,
  getStaffMetrics,
  getAttendanceMetrics,
  getFinanceMetrics,
  getAcademicMetrics,
  getOperationsMetrics,
  getActivityFeed,
  getAttentionAlerts,
  type DateRangePreset,
  type DashboardFilters,
  type UserRoleContext,
} from "@/lib/dashboard/dashboard-service";
import type { UserRole } from "@/lib/rbac";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const auth = await requireRole([...APP_ROLES]);
    if (auth instanceof NextResponse) return auth;
    const { user, supabase, role: resolvedRole } = auth;

    const role: UserRole = resolvedRole as UserRole;
    let assignments: { class_id: string; section_id: string; class_name?: string; section_name?: string }[] = [];

    if (role === "class_teacher") {
      const { data: assignmentData } = await supabase
        .from("class_teacher_assignments")
        .select("class_id, section_id, classes(name), sections(name)")
        .eq("user_id", user.id);

      if (assignmentData) {
        assignments = assignmentData.map((a) => ({
          class_id: a.class_id,
          section_id: a.section_id,
          class_name: a.classes?.name,
          section_name: a.sections?.name,
        }));
      }
    }

    const roleContext: UserRoleContext = {
      role,
      userId: user.id,
      email: user.email ?? null,
      assignedClasses: assignments,
    };

    // Extract and sanitize query parameters
    const VALID_PRESETS = new Set<DateRangePreset>([
      "today",
      "yesterday",
      "7d",
      "30d",
      "this_week",
      "this_month",
      "prev_month",
      "this_year",
      "custom",
    ]);

    const { searchParams } = new URL(request.url);
    const rawRange = searchParams.get("range") || "30d";
    const range: DateRangePreset = VALID_PRESETS.has(rawRange as DateRangePreset)
      ? (rawRange as DateRangePreset)
      : "30d";

    const rawStartDate = searchParams.get("startDate");
    const rawEndDate = searchParams.get("endDate");
    const startDate = rawStartDate && /^\d{4}-\d{2}-\d{2}$/.test(rawStartDate) ? rawStartDate : undefined;
    const endDate = rawEndDate && /^\d{4}-\d{2}-\d{2}$/.test(rawEndDate) ? rawEndDate : undefined;
    const academicYear = searchParams.get("academicYear") || undefined;
    const rawClassId = searchParams.get("classId")?.trim() || undefined;
    const rawSectionId = searchParams.get("sectionId")?.trim() || undefined;
    if (rawClassId && !isUuid(rawClassId)) {
      return NextResponse.json({ success: false, error: "Invalid classId" }, { status: 400 });
    }
    if (rawSectionId && !isUuid(rawSectionId)) {
      return NextResponse.json({ success: false, error: "Invalid sectionId" }, { status: 400 });
    }
    const classId = rawClassId;
    const sectionId = rawSectionId;
    const paymentMethod = searchParams.get("paymentMethod") || undefined;

    const filters: DashboardFilters = {
      range,
      startDate,
      endDate,
      academicYear,
      classId,
      sectionId,
      paymentMethod,
    };

    const bounds = calculateDateRangeBounds(range, startDate, endDate);

    // Preload shared student roster and class list once so both getStudentMetrics
    // and getFinanceMetrics reuse the same promises with zero duplicate scans.
    const rosterPromise = fetchStudentRoster(supabase, filters, roleContext);
    const unfilteredRosterPromise = classId
      ? fetchStudentRoster(supabase, { range }, roleContext)
      : rosterPromise;
    const classesPromise = Promise.resolve(
      supabase.from("classes").select("id, name, numeric_value").order("numeric_value", { ascending: true })
    );
    const classOptionsPromise = classesPromise.then((r) => r.data || []);
    // Wrap PostgrestFilterBuilders in Promise.resolve so multiple consumers share
    // a single HTTP request instead of re-executing the cold builder on each await.
    const sharedNoticesPromise = Promise.resolve(
      supabase
        .from("notices")
        .select("id, title, priority, created_at")
        .eq("is_published", true)
        .order("created_at", { ascending: false })
        .limit(8)
    );
    const canViewFinance =
      roleContext.role === "super_admin" ||
      roleContext.role === "admin" ||
      roleContext.role === "accountant";
    const sharedRecentPaymentsPromise = canViewFinance
      ? Promise.resolve(
          supabase
            .from("tuition_payments")
            .select(
              "id, receipt_number, student_id, student_name, roll, class_name, fee_type, amount_paid, payment_method, payment_date, status, note, void_reason"
            )
            .order("payment_date", { ascending: false })
            .limit(classId ? 40 : 10)
        )
      : undefined;

    const attendanceMetricsPromise = getAttendanceMetrics(
      supabase,
      bounds,
      filters,
      roleContext,
      classOptionsPromise,
      rosterPromise
    );

    // Concurrently aggregate domain data
    const [
      schoolBranding,
      classesRes,
      unfilteredRoster,
      studentMetrics,
      staffMetrics,
      attendanceMetrics,
      financeMetrics,
      academicMetrics,
      operationsMetrics,
      activityFeed,
    ] = await Promise.all([
      getPublicSchoolBranding(),
      classesPromise,
      unfilteredRosterPromise,
      getStudentMetrics(supabase, filters, roleContext, rosterPromise, classOptionsPromise, bounds),
      getStaffMetrics(supabase),
      attendanceMetricsPromise,
      getFinanceMetrics(supabase, bounds, filters, roleContext, rosterPromise, sharedRecentPaymentsPromise, classOptionsPromise),
      getAcademicMetrics(supabase, bounds, roleContext, rosterPromise),
      getOperationsMetrics(supabase, roleContext, sharedNoticesPromise),
      getActivityFeed(supabase, roleContext, 8, sharedNoticesPromise, sharedRecentPaymentsPromise, attendanceMetricsPromise),
    ]);

    const schoolInfoData = {
      name: schoolBranding.name,
      address: schoolBranding.address,
      phone: schoolBranding.phone,
      email: schoolBranding.email,
      logo_url: schoolBranding.logo_url,
      current_academic_year: schoolBranding.current_academic_year,
      established_year: schoolBranding.established_year,
    };

    const classCountMap = new Map<string, number>();
    for (const stu of unfilteredRoster) {
      if (stu.class_id) {
        classCountMap.set(stu.class_id, (classCountMap.get(stu.class_id) ?? 0) + 1);
      }
    }
    const displayClasses = filterDisplayClasses(classesRes.data || [], classCountMap);

    const attentionAlerts = await getAttentionAlerts(
      supabase,
      financeMetrics,
      attendanceMetrics,
      academicMetrics,
      roleContext,
      operationsMetrics
    );

    return NextResponse.json({
      success: true,
      data: {
        timestamp: new Date().toISOString(),
        roleContext: {
          role: roleContext.role,
          assignedClasses: roleContext.assignedClasses || [],
        },
        school: schoolInfoData,
        classes: displayClasses.map((c) => ({
          id: c.id,
          name: c.name,
          numeric_value: c.numeric_value ?? 0,
        })),
        dateBounds: {
          preset: range,
          startDate: bounds.current.startDateStr,
          endDate: bounds.current.endDateStr,
        },
        students: studentMetrics,
        staff: staffMetrics,
        attendance: attendanceMetrics,
        finance: financeMetrics,
        academic: academicMetrics,
        operations: operationsMetrics,
        activity: activityFeed,
        alerts: attentionAlerts,
      },
    });
  } catch (error: unknown) {
    return NextResponse.json(
      { success: false, error: sanitizeApiError(error, "Failed to load dashboard statistics") },
      { status: 500 }
    );
  }
}
