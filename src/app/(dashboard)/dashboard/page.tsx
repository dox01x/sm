import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { INSTITUTION_DEFAULTS, ROUTE_TERMINOLOGY } from "@/config/terminology";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getPublicSchoolBranding } from "@/lib/supabase/public-branding";
import { getAuthenticatedUserContext } from "@/lib/supabase/user-context";
import { filterDisplayClasses } from "@/lib/class-normalization";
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
  type ClassOptionRow,
  type DateRangePreset,
  type DashboardFilters,
  type UserRoleContext,
} from "@/lib/dashboard/dashboard-service";
import { AccessDeniedToast } from "./_components/access-denied-toast";
import { PromotionBanner } from "./_components/promotion-banner";
import { DashboardView } from "@/components/dashboard/dashboard-view";
import { isNavItemVisible } from "@/lib/rbac";

export const metadata: Metadata = {
  title: ROUTE_TERMINOLOGY["/dashboard"].title,
};

export const revalidate = 0;

const VALID_DATE_RANGE_PRESETS = new Set<DateRangePreset>([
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

function resolveRangePreset(
  raw: string | string[] | undefined
): DateRangePreset {
  if (
    typeof raw === "string" &&
    VALID_DATE_RANGE_PRESETS.has(raw as DateRangePreset)
  ) {
    return raw as DateRangePreset;
  }
  return "30d";
}

export default async function DashboardPage(props: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const supabase = await createServerSupabaseClient();
  const classesPromise = (async (): Promise<ClassOptionRow[]> => {
    const res = await supabase
      .from("classes")
      .select("id, name, numeric_value")
      .order("numeric_value");
    if (res.error) {
      console.error("[DashboardPage] classes fetch error:", res.error);
    }
    return (res.data || []) as ClassOptionRow[];
  })();
  const sharedNoticesPromise = supabase
    .from("notices")
    .select("id, title, priority, created_at")
    .eq("is_published", true)
    .order("created_at", { ascending: false })
    .limit(8);
  const schoolBrandingPromise = getPublicSchoolBranding();

  const [searchParams, userCtx] = await Promise.all([
    props.searchParams,
    getAuthenticatedUserContext(),
  ]);

  if (!userCtx.user && !userCtx.isAuthBypassed) {
    redirect("/login");
  }

  const roleContext: UserRoleContext = {
    role: userCtx.role,
    userId: userCtx.userId,
    assignedClasses: userCtx.teacherAssignments,
  };

  const range = resolveRangePreset(searchParams.range);
  const classId =
    typeof searchParams.classId === "string" && searchParams.classId.trim()
      ? searchParams.classId.trim()
      : undefined;
  const filters: DashboardFilters = { range, classId };
  const bounds = calculateDateRangeBounds(range);

  // Share a single student roster and classes scan across dashboard widgets
  const sharedStudentRosterPromise = fetchStudentRoster(
    supabase,
    filters,
    roleContext
  );
  const unfilteredRosterPromise = classId
    ? fetchStudentRoster(supabase, { range }, roleContext)
    : sharedStudentRosterPromise;

  const [
    schoolBranding,
    rawClasses,
    unfilteredRoster,
    studentMetrics,
    staffMetrics,
    attendanceMetrics,
    financeMetrics,
    academicMetrics,
    operationsMetrics,
    activityFeed,
  ] = await Promise.all([
    schoolBrandingPromise,
    classesPromise,
    unfilteredRosterPromise,
    getStudentMetrics(
      supabase,
      filters,
      roleContext,
      sharedStudentRosterPromise,
      classesPromise,
      bounds
    ),
    getStaffMetrics(supabase),
    getAttendanceMetrics(
      supabase,
      bounds,
      filters,
      roleContext,
      classesPromise,
      sharedStudentRosterPromise
    ),
    getFinanceMetrics(
      supabase,
      bounds,
      filters,
      roleContext,
      sharedStudentRosterPromise
    ),
    getAcademicMetrics(supabase, bounds, roleContext),
    getOperationsMetrics(supabase, roleContext, sharedNoticesPromise),
    getActivityFeed(supabase, roleContext, 8, sharedNoticesPromise),
  ]);

  const schoolSummary = {
    name: schoolBranding.name || INSTITUTION_DEFAULTS.name,
    address: schoolBranding.address || "",
    phone: schoolBranding.phone || "",
    email: schoolBranding.email || "",
    logo_url: schoolBranding.logo_url || "",
    current_academic_year: schoolBranding.current_academic_year || "",
    established_year: schoolBranding.established_year || "",
  };

  const classCountMap = new Map<string, number>();
  for (const stu of unfilteredRoster) {
    if (stu.class_id) {
      classCountMap.set(stu.class_id, (classCountMap.get(stu.class_id) ?? 0) + 1);
    }
  }
  const displayClasses = filterDisplayClasses(rawClasses, classCountMap);

  const attentionAlerts = await getAttentionAlerts(
    supabase,
    financeMetrics,
    attendanceMetrics,
    academicMetrics,
    roleContext,
    operationsMetrics
  );

  const initialData = {
    timestamp: new Date().toISOString(),
    roleContext: {
      role: roleContext.role,
      assignedClasses: roleContext.assignedClasses || [],
    },
    school: schoolSummary,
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
  };

  return (
    <div className="space-y-6">
      <Suspense fallback={null}>
        <AccessDeniedToast />
      </Suspense>
      {isNavItemVisible(userCtx.role, "/promotion") && (
        <PromotionBanner
          academicYear={schoolSummary.current_academic_year ?? undefined}
        />
      )}
      <Suspense
        fallback={
          <div className="rounded-2xl border border-border bg-card shadow-[var(--shadow-card)] p-8 text-center text-sm text-text-muted">
            Loading dashboard...
          </div>
        }
      >
        <DashboardView
          initialData={initialData}
          role={userCtx.role}
          userName={userCtx.userName}
        />
      </Suspense>
    </div>
  );
}
