import type { PostgrestError, SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import {
  roundCurrency,
  isPaymentVoid,
  getBangladeshDayBoundsUtc,
  getBangladeshLocalDateString,
} from "@/lib/finance-utils";
import { getDhakaDateString, getDhakaDayIndex } from "@/lib/date-utils";
import { fetchAllPages } from "@/lib/supabase/fetch-all";
import {
  filterDisplayClasses,
  matchesClassName,
  sortClassesByGrade,
} from "@/lib/class-normalization";
import {
  calculateAttendanceRate,
  computeClassAttendanceBreakdown,
  type RawAttendanceItem,
} from "@/lib/attendance/attendance-calculator";
import {
  computeStudentPaymentSummary,
  type FeeDetailItem,
  type PaymentRecord,
} from "@/lib/finance/due-calculator";

const SHORT_DATE_FMT = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Dhaka", day: "2-digit", month: "short" });
const DATE_TIME_FMT = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Dhaka", day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
const ACTIVITY_DATE_FMT = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Dhaka", day: "2-digit", month: "short", year: "numeric" });

type NameRelation =
  | { name?: string | null; numeric_value?: number | null }
  | { name?: string | null; numeric_value?: number | null }[]
  | null
  | undefined;

function extractRelationName(rel: NameRelation): string | null {
  if (!rel) return null;
  if (Array.isArray(rel)) {
    return rel[0]?.name ?? null;
  }
  return rel.name ?? null;
}

function extractRelationNumericValue(rel: NameRelation): number | null {
  if (!rel) return null;
  if (Array.isArray(rel)) {
    return typeof rel[0]?.numeric_value === "number" ? rel[0].numeric_value : null;
  }
  return typeof rel.numeric_value === "number" ? rel.numeric_value : null;
}

function normalizeFeeDetails(raw: unknown): FeeDetailItem[] | null {
  return Array.isArray(raw) ? (raw as FeeDetailItem[]) : null;
}

export interface StudentRosterRow {
  id: string;
  class_id: string | null;
  section_id: string | null;
  gender: string | null;
  created_at: string;
  classes: NameRelation;
  sections: NameRelation;
}

type TuitionPeriodRow = {
  id: string;
  receipt_number: string;
  student_id: string | null;
  student_name?: string | null;
  roll?: string | null;
  class_name: string;
  fee_type: string;
  amount_paid: number;
  payment_method: string | null;
  payment_date: string | null;
  status: string | null;
  note: string | null;
  void_reason: string | null;
};

type TuitionMinimalRow = {
  id: string;
  class_name?: string | null;
  amount_paid: number;
  payment_method?: string | null;
  status: string | null;
  note: string | null;
  void_reason: string | null;
};

type TuitionDueRow = {
  id: string;
  amount_due?: number | null;
  amount_paid: number;
  discount?: number | null;
  fine?: number | null;
  class_name: string;
  status: string | null;
  note: string | null;
  void_reason: string | null;
  year: number;
  student_id: string | null;
  fee_type: string;
  fee_details: unknown | null;
  month: number | null;
  payment_date?: string | null;
};

type FeeStructureRow = {
  class_name: string;
  amount: number;
  fee_type: string;
  is_active: boolean | null;
  academic_year: string;
};

type PaymentOrderRow = {
  id: string;
  order_id: string;
  status: string;
  gateway: string;
  payment_method: string | null;
  amount_paid: number | null;
  created_at: string;
};

type PaymentRefundRow = {
  id: string;
  amount: number;
  status: string;
  created_at: string;
};

type AttendanceTodayRow = {
  id: string;
  status: string;
  class_id: string;
  section_id: string;
  student_id: string;
  att_date?: string;
  classes: NameRelation;
  sections: NameRelation;
};

type AttendanceTrendRow = {
  id: string;
  att_date: string;
  status: string;
  class_id?: string | null;
  section_id?: string | null;
};

type ExamScheduleRow = {
  exam_date: string;
  start_time: string | null;
  end_time: string | null;
  class_id: string;
  subject_id: string;
  classes: NameRelation;
  subjects: NameRelation;
};

type ResultGradeRow = {
  id: string;
  gpa: number;
  grade: string;
};

export type DateRangePreset =
  | "today"
  | "yesterday"
  | "7d"
  | "30d"
  | "this_week"
  | "this_month"
  | "prev_month"
  | "this_year"
  | "custom";

export interface DashboardFilters {
  range: DateRangePreset;
  startDate?: string; // YYYY-MM-DD
  endDate?: string;   // YYYY-MM-DD
  academicYear?: string;
  classId?: string;
  sectionId?: string;
  paymentMethod?: string;
}

export interface UserRoleContext {
  role: "super_admin" | "admin" | "accountant" | "class_teacher" | "subject_teacher" | "exam_controller";
  userId: string;
  email?: string | null;
  assignedClasses?: { class_id: string; section_id: string; class_name?: string; section_name?: string }[];
}

export interface DateRangeBounds {
  current: { startIso: string; endIso: string; startDateStr: string; endDateStr: string };
  previous: { startIso: string; endIso: string; startDateStr: string; endDateStr: string } | null;
}

function shiftDateStr(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

function getDayOfWeekFromDateStr(dateStr: string): number {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

function getLastDayOfMonthStr(year: number, month1To12: number): string {
  const dt = new Date(Date.UTC(year, month1To12, 0));
  return dt.toISOString().slice(0, 10);
}

function buildDhakaRangeBound(startDateStr: string, endDateStr: string) {
  const { startUtc } = getBangladeshDayBoundsUtc(startDateStr);
  const { endUtc } = getBangladeshDayBoundsUtc(endDateStr);
  const endInclusiveIso = new Date(new Date(endUtc).getTime() - 1).toISOString();
  return {
    startIso: startUtc,
    endIso: endInclusiveIso,
    startDateStr,
    endDateStr,
  };
}

/**
 * Calculates start and end ISO dates for the current period and corresponding comparison previous period
 * anchored to Asia/Dhaka (UTC+6) calendar days.
 */
export function calculateDateRangeBounds(
  preset: DateRangePreset,
  customStart?: string,
  customEnd?: string,
  now: Date = new Date()
): DateRangeBounds {
  const pad = (n: number) => n.toString().padStart(2, "0");
  const todayStr = getDhakaDateString(now);
  const [todayY, todayM] = todayStr.split("-").map(Number);

  let currentStartStr = todayStr;
  let currentEndStr = todayStr;
  let prevStartStr: string | null = null;
  let prevEndStr: string | null = null;

  switch (preset) {
    case "today": {
      currentStartStr = todayStr;
      currentEndStr = todayStr;
      prevStartStr = shiftDateStr(todayStr, -1);
      prevEndStr = prevStartStr;
      break;
    }
    case "yesterday": {
      const yest = shiftDateStr(todayStr, -1);
      currentStartStr = yest;
      currentEndStr = yest;
      prevStartStr = shiftDateStr(yest, -1);
      prevEndStr = prevStartStr;
      break;
    }
    case "7d": {
      currentStartStr = shiftDateStr(todayStr, -6);
      currentEndStr = todayStr;
      prevEndStr = shiftDateStr(currentStartStr, -1);
      prevStartStr = shiftDateStr(prevEndStr, -6);
      break;
    }
    case "30d": {
      currentStartStr = shiftDateStr(todayStr, -29);
      currentEndStr = todayStr;
      prevEndStr = shiftDateStr(currentStartStr, -1);
      prevStartStr = shiftDateStr(prevEndStr, -29);
      break;
    }
    case "this_week": {
      // Week starts on Saturday (BD school routine standard)
      const day = getDayOfWeekFromDateStr(todayStr); // 0 is Sun, 6 is Sat
      const diff = (day + 1) % 7;
      currentStartStr = shiftDateStr(todayStr, -diff);
      currentEndStr = todayStr;
      prevEndStr = shiftDateStr(currentStartStr, -1);
      prevStartStr = shiftDateStr(prevEndStr, -6);
      break;
    }
    case "this_month": {
      currentStartStr = `${todayY}-${pad(todayM)}-01`;
      currentEndStr = todayStr;
      const prevMonthDate = new Date(Date.UTC(todayY, todayM - 2, 1));
      const pY = prevMonthDate.getUTCFullYear();
      const pM = prevMonthDate.getUTCMonth() + 1;
      prevStartStr = `${pY}-${pad(pM)}-01`;
      prevEndStr = getLastDayOfMonthStr(pY, pM);
      break;
    }
    case "prev_month": {
      const prevMonthDate = new Date(Date.UTC(todayY, todayM - 2, 1));
      const cY = prevMonthDate.getUTCFullYear();
      const cM = prevMonthDate.getUTCMonth() + 1;
      currentStartStr = `${cY}-${pad(cM)}-01`;
      currentEndStr = getLastDayOfMonthStr(cY, cM);

      const twoMonthsAgo = new Date(Date.UTC(todayY, todayM - 3, 1));
      const pY = twoMonthsAgo.getUTCFullYear();
      const pM = twoMonthsAgo.getUTCMonth() + 1;
      prevStartStr = `${pY}-${pad(pM)}-01`;
      prevEndStr = getLastDayOfMonthStr(pY, pM);
      break;
    }
    case "this_year": {
      currentStartStr = `${todayY}-01-01`;
      currentEndStr = todayStr;
      prevStartStr = `${todayY - 1}-01-01`;
      prevEndStr = `${todayY - 1}-12-31`;
      break;
    }
    case "custom": {
      currentStartStr =
        customStart && /^\d{4}-\d{2}-\d{2}$/.test(customStart)
          ? customStart
          : shiftDateStr(todayStr, -29);
      currentEndStr =
        customEnd && /^\d{4}-\d{2}-\d{2}$/.test(customEnd) ? customEnd : todayStr;

      if (currentStartStr > currentEndStr) {
        [currentStartStr, currentEndStr] = [currentEndStr, currentStartStr];
      }

      const startMs = new Date(`${currentStartStr}T00:00:00Z`).getTime();
      const endMs = new Date(`${currentEndStr}T00:00:00Z`).getTime();
      const spanDays = Math.round((endMs - startMs) / (24 * 3600 * 1000));
      if (spanDays >= 0) {
        prevEndStr = shiftDateStr(currentStartStr, -1);
        prevStartStr = shiftDateStr(prevEndStr, -spanDays);
      }
      break;
    }
  }

  return {
    current: buildDhakaRangeBound(currentStartStr, currentEndStr),
    previous:
      prevStartStr && prevEndStr ? buildDhakaRangeBound(prevStartStr, prevEndStr) : null,
  };
}

/**
 * Calculates percentage change with zero/negative denominator safety.
 * Returns null if comparison is not meaningful or not available (ZERO fake data).
 */
export function calculateTrendPercentage(current: number, previous: number | null | undefined): {
  pct: number;
  direction: "up" | "down" | "neutral";
  text: string;
} | null {
  if (previous === null || previous === undefined || isNaN(previous)) {
    return null;
  }

  if (previous === 0) {
    if (current === 0) return { pct: 0, direction: "neutral", text: "0% vs prev" };
    return { pct: 100, direction: "up", text: "+100% vs prev" };
  }

  const diff = current - previous;
  const pct = Math.round((diff / previous) * 100 * 10) / 10;

  if (pct > 0) {
    return { pct, direction: "up", text: `+${pct}% vs prev` };
  } else if (pct < 0) {
    return { pct: Math.abs(pct), direction: "down", text: `${pct}% vs prev` };
  } else {
    return { pct: 0, direction: "neutral", text: "0% vs prev" };
  }
}

export { isPaymentVoid } from "@/lib/finance-utils";

export interface ClassOptionRow {
  id: string;
  name: string;
  numeric_value: number | null;
}

export interface ClassDistributionItem {
  classId: string;
  className: string;
  numericValue: number | null;
  count: number;
}

function buildAssignedSectionSet(roleContext: UserRoleContext): Set<string> | null {
  if (roleContext.role !== "class_teacher") return null;
  const assigned = roleContext.assignedClasses ?? [];
  return new Set(assigned.map((a) => `${a.class_id}:${a.section_id}`));
}

function isRowInAssignedScope(
  assignedSet: Set<string> | null,
  classId: string | null | undefined,
  sectionId: string | null | undefined
): boolean {
  if (!assignedSet) return true;
  if (!classId || !sectionId) return false;
  return assignedSet.has(`${classId}:${sectionId}`);
}

/**
 * Fetches the scoped student roster once so both Student Metrics and Finance Metrics
 * can share the exact same query result without double-scanning `students`.
 */
export async function fetchStudentRoster(
  supabase: SupabaseClient<Database>,
  filters: DashboardFilters,
  roleContext: UserRoleContext
): Promise<StudentRosterRow[]> {
  const assignedSet = buildAssignedSectionSet(roleContext);
  if (assignedSet && assignedSet.size === 0) {
    return [];
  }

  const buildQuery = () => {
    let query = supabase
      .from("students")
      .select("id, class_id, section_id, gender, created_at, classes(name, numeric_value), sections(name)");

    if (roleContext.role === "class_teacher") {
      const classIds = Array.from(new Set((roleContext.assignedClasses ?? []).map((a) => a.class_id)));
      query = query.in("class_id", classIds);
      if (filters.classId) {
        query = query.eq("class_id", filters.classId);
      }
      if (filters.sectionId) {
        query = query.eq("section_id", filters.sectionId);
      }
    } else if (filters.classId) {
      query = query.eq("class_id", filters.classId);
      if (filters.sectionId) {
        query = query.eq("section_id", filters.sectionId);
      }
    }

    return query;
  };

  const { data: students, error } = await fetchAllPages<StudentRosterRow>((from, to) =>
    buildQuery().order("id", { ascending: true }).range(from, to)
  );

  if (error || !students) {
    if (error) {
      console.error("[dashboard-service] fetchStudentRoster error:", error);
    }
    return [];
  }

  if (assignedSet) {
    return students.filter((s) => isRowInAssignedScope(assignedSet, s.class_id, s.section_id));
  }

  return students;
}

/**
 * Aggregates all Student statistics
 */
export async function getStudentMetrics(
  supabase: SupabaseClient<Database>,
  filters: DashboardFilters,
  roleContext: UserRoleContext,
  preloadedStudents?: StudentRosterRow[] | PromiseLike<StudentRosterRow[]>,
  preloadedClasses?: ClassOptionRow[] | PromiseLike<ClassOptionRow[]>,
  bounds?: DateRangeBounds
) {
  const assignedSet = buildAssignedSectionSet(roleContext);
  if (assignedSet && assignedSet.size === 0) {
    return {
      totalStudents: 0,
      activeStudents: 0,
      newInPeriod: 0,
      genderDistribution: { male: 0, female: 0, other: 0, unspecified: 0 },
      classDistribution: [] as ClassDistributionItem[],
    };
  }

  const fetchClassesList = async (): Promise<ClassOptionRow[]> => {
    const res = await supabase
      .from("classes")
      .select("id, name, numeric_value")
      .order("numeric_value", { ascending: true });
    if (res.error) {
      console.error("[dashboard-service] getStudentMetrics classes error:", res.error);
    }
    return (res.data || []) as ClassOptionRow[];
  };

  const [rawStudents, classesList] = await Promise.all([
    preloadedStudents
      ? Promise.resolve(preloadedStudents)
      : fetchStudentRoster(supabase, filters, roleContext),
    preloadedClasses
      ? Promise.resolve(preloadedClasses)
      : fetchClassesList(),
  ]);

  let students = rawStudents;
  if (assignedSet) {
    students = students.filter((s) => isRowInAssignedScope(assignedSet, s.class_id, s.section_id));
  }
  if (preloadedStudents && filters.classId) {
    students = students.filter((s) => s.class_id === filters.classId);
  }
  if (preloadedStudents && filters.sectionId) {
    students = students.filter((s) => s.section_id === filters.sectionId);
  }

  const total = students.length;
  let male = 0;
  let female = 0;
  let other = 0;
  let unspecified = 0;

  const studentCountByClassId = new Map<string, number>();
  const fallbackClassesById = new Map<string, ClassOptionRow>();

  for (const s of students) {
    const rawGender = (s.gender || "").trim().toLowerCase();
    const sectionName = (extractRelationName(s.sections) || "").trim().toLowerCase();

    if (rawGender === "male" || rawGender === "boy" || rawGender === "boys") {
      male++;
    } else if (rawGender === "female" || rawGender === "girl" || rawGender === "girls") {
      female++;
    } else if (rawGender === "other") {
      other++;
    } else if (sectionName.includes("boy")) {
      male++;
    } else if (sectionName.includes("girl")) {
      female++;
    } else if (rawGender) {
      other++;
    } else {
      unspecified++;
    }

    const cid = s.class_id || "unassigned";
    studentCountByClassId.set(cid, (studentCountByClassId.get(cid) ?? 0) + 1);
    if (!fallbackClassesById.has(cid)) {
      fallbackClassesById.set(cid, {
        id: cid,
        name: extractRelationName(s.classes) || "Unassigned",
        numeric_value: extractRelationNumericValue(s.classes),
      });
    }
  }

  let scopedClassIds: Set<string> | null = null;
  if (roleContext.role === "class_teacher" && roleContext.assignedClasses && roleContext.assignedClasses.length > 0) {
    scopedClassIds = new Set(roleContext.assignedClasses.map((a) => a.class_id));
  } else if (filters.classId) {
    scopedClassIds = new Set([filters.classId]);
  }

  const candidateMap = new Map<string, ClassOptionRow>();
  for (const cls of classesList) {
    if (scopedClassIds && !scopedClassIds.has(cls.id)) continue;
    candidateMap.set(cls.id, cls);
  }
  for (const [cid, cls] of fallbackClassesById.entries()) {
    if (!candidateMap.has(cid)) {
      if (scopedClassIds && cid !== "unassigned" && !scopedClassIds.has(cid)) continue;
      candidateMap.set(cid, cls);
    }
  }

  const displayClasses = sortClassesByGrade(
    filterDisplayClasses(Array.from(candidateMap.values()), studentCountByClassId)
  );

  const classDistribution: ClassDistributionItem[] = displayClasses.map((cls) => ({
    classId: cls.id,
    className: cls.name,
    numericValue: cls.numeric_value ?? null,
    count: studentCountByClassId.get(cls.id) ?? 0,
  }));

  const newInPeriod = bounds
    ? students.filter(
      (s) =>
        Boolean(s.created_at) &&
        s.created_at >= bounds.current.startIso &&
        s.created_at <= bounds.current.endIso
    ).length
    : 0;

  return {
    totalStudents: total,
    activeStudents: total,
    newInPeriod,
    genderDistribution: { male, female, other, unspecified },
    classDistribution,
  };
}

/**
 * Aggregates Staff statistics
 */
export async function getStaffMetrics(supabase: SupabaseClient<Database>) {
  const [teachersRes, staffsRes] = await Promise.all([
    supabase.from("teachers").select("id", { count: "exact", head: true }),
    supabase.from("staffs").select("id", { count: "exact", head: true }),
  ]);

  if (teachersRes.error) {
    console.error("[dashboard-service] getStaffMetrics teachers error:", teachersRes.error);
  }
  if (staffsRes.error) {
    console.error("[dashboard-service] getStaffMetrics staffs error:", staffsRes.error);
  }

  const teacherCount = teachersRes.count ?? 0;
  const staffCount = staffsRes.count ?? 0;

  return {
    totalTeachers: teacherCount,
    totalGeneralStaff: staffCount,
    totalEmployees: teacherCount + staffCount,
  };
}

/**
 * Aggregates Attendance statistics and trends
 */
export async function getAttendanceMetrics(
  supabase: SupabaseClient<Database>,
  bounds: DateRangeBounds,
  filters: DashboardFilters,
  roleContext: UserRoleContext,
  preloadedClasses?: ClassOptionRow[] | PromiseLike<ClassOptionRow[]>,
  preloadedStudents?: StudentRosterRow[] | PromiseLike<StudentRosterRow[]>
) {
  const todayStr = bounds.current.endDateStr;
  const actualTodayDateStr = getDhakaDateString();
  const isActualToday = filters.range === "today" || todayStr === actualTodayDateStr;
  const isWeeklyHoliday = getDayOfWeekFromDateStr(todayStr) === 5;
  const attendanceDateLabel = isActualToday
    ? "Today"
    : SHORT_DATE_FMT.format(new Date(`${todayStr}T12:00:00+06:00`));

  const assignedSet = buildAssignedSectionSet(roleContext);
  const canViewAttendance =
    roleContext.role === "super_admin" ||
    roleContext.role === "admin" ||
    roleContext.role === "class_teacher";
  if (!canViewAttendance || (assignedSet && assignedSet.size === 0)) {
    return {
      today: {
        dateLabel: attendanceDateLabel,
        present: 0,
        absent: 0,
        total: 0,
        rate: 0,
      },
      isWeeklyHoliday,
      classAttendanceScope: "today" as const,
      periodAverageRate: 0,
      classesMarkedToday: 0,
      totalActiveClasses: 0,
      unmarkedClasses: [] as string[],
      classAttendance: [],
      lowAttendanceClasses: [],
      attendanceTrend: [],
    };
  }

  // Single scan covering bounds.current (capped at actual Dhaka today so future rows never pollute metrics).
  const queryStartStr = todayStr < bounds.current.startDateStr ? todayStr : bounds.current.startDateStr;
  const rawQueryEndStr = todayStr > bounds.current.endDateStr ? todayStr : bounds.current.endDateStr;
  const cappedQueryEndStr =
    rawQueryEndStr > actualTodayDateStr ? actualTodayDateStr : rawQueryEndStr;

  const buildCombinedQuery = () => {
    let query = supabase
      .from("attendance_records")
      .select("id, att_date, status, class_id, section_id, student_id, classes(name), sections(name)")
      .gte("att_date", queryStartStr)
      .lte("att_date", cappedQueryEndStr)
      .order("att_date", { ascending: true });

    if (roleContext.role === "class_teacher") {
      const classIds = Array.from(new Set((roleContext.assignedClasses ?? []).map((a) => a.class_id)));
      query = query.in("class_id", classIds);
      if (filters.classId) query = query.eq("class_id", filters.classId);
      if (filters.sectionId) query = query.eq("section_id", filters.sectionId);
    } else if (filters.classId) {
      query = query.eq("class_id", filters.classId);
      if (filters.sectionId) {
        query = query.eq("section_id", filters.sectionId);
      }
    }

    return query;
  };

  const [{ data: rangeRecords, error: rangeErr }, resolvedClasses, resolvedStudents] = await Promise.all([
    queryStartStr > cappedQueryEndStr
      ? Promise.resolve({ data: [] as (AttendanceTodayRow & AttendanceTrendRow)[], error: null })
      : fetchAllPages<AttendanceTodayRow & AttendanceTrendRow>((from, to) =>
        buildCombinedQuery().order("id", { ascending: true }).range(from, to)
      ),
    preloadedClasses ? Promise.resolve(preloadedClasses) : Promise.resolve([] as ClassOptionRow[]),
    preloadedStudents ? Promise.resolve(preloadedStudents) : Promise.resolve([] as StudentRosterRow[]),
  ]);
  if (rangeErr) {
    console.error("[dashboard-service] getAttendanceMetrics error:", rangeErr);
  }

  const scopedRangeRecords = assignedSet
    ? (rangeRecords || []).filter((r) => isRowInAssignedScope(assignedSet, r.class_id, r.section_id))
    : rangeRecords || [];

  const todayRecords = scopedRangeRecords.filter((r) => r.att_date === todayStr);
  const trendRecords = scopedRangeRecords.filter(
    (r) => r.att_date && r.att_date >= bounds.current.startDateStr && r.att_date <= bounds.current.endDateStr
  );

  const toRawAttendanceItem = (r: AttendanceTodayRow & AttendanceTrendRow): RawAttendanceItem => ({
    id: r.id,
    student_id: r.student_id,
    att_date: r.att_date || todayStr,
    status: r.status,
    class_id: r.class_id,
    section_id: r.section_id,
    classes: { name: extractRelationName(r.classes) },
    sections: { name: extractRelationName(r.sections) },
  });

  const rawToday: RawAttendanceItem[] = todayRecords.map(toRawAttendanceItem);

  const todayTotal = rawToday.length;
  const todayPresent = rawToday.filter((r) => (r.status || "").toUpperCase() === "P").length;
  const todayAbsent = rawToday.filter((r) => (r.status || "").toUpperCase() === "A").length;
  const todayRate = calculateAttendanceRate(todayPresent, todayTotal, 1);

  const trendTotal = trendRecords.length;
  const trendPresent = trendRecords.filter((r) => (r.status || "").toUpperCase() === "P").length;
  const periodAverageRate = calculateAttendanceRate(trendPresent, trendTotal, 1);

  // Class-wise attendance & anomaly detection (< 75% threshold)
  const isSingleDayRange = bounds.current.startDateStr === bounds.current.endDateStr;
  const useDayScope = isSingleDayRange || (isActualToday && rawToday.length > 0);
  const classAttendanceScope: "today" | "period" = useDayScope ? "today" : "period";
  const classAttSource: RawAttendanceItem[] = useDayScope
    ? rawToday
    : trendRecords.map(toRawAttendanceItem);
  const { classStats: rawClassAttendance, lowAttendanceClasses } = computeClassAttendanceBreakdown(classAttSource, 75);
  const classAttendance = sortClassesByGrade(
    rawClassAttendance.map((c) => ({ ...c, name: c.className }))
  ).map(({ name: _name, ...rest }) => rest);

  const markedClassIdsToday = new Set(rawToday.map((r) => r.class_id).filter(Boolean));
  const classesMarkedToday = markedClassIdsToday.size;

  let totalActiveClasses = classAttendance.length;
  let unmarkedClasses: string[] = [];

  if (preloadedClasses && preloadedStudents) {
    let scopedStudents = resolvedStudents;
    if (assignedSet) {
      scopedStudents = scopedStudents.filter((s) => isRowInAssignedScope(assignedSet, s.class_id, s.section_id));
    }
    if (filters.classId) {
      scopedStudents = scopedStudents.filter((s) => s.class_id === filters.classId);
    }
    if (filters.sectionId) {
      scopedStudents = scopedStudents.filter((s) => s.section_id === filters.sectionId);
    }

    const studentCountByClassId = new Map<string, number>();
    for (const s of scopedStudents) {
      if (s.class_id) {
        studentCountByClassId.set(s.class_id, (studentCountByClassId.get(s.class_id) ?? 0) + 1);
      }
    }

    let scopedClassIds: Set<string> | null = null;
    if (roleContext.role === "class_teacher" && roleContext.assignedClasses && roleContext.assignedClasses.length > 0) {
      scopedClassIds = new Set(roleContext.assignedClasses.map((a) => a.class_id));
    } else if (filters.classId) {
      scopedClassIds = new Set([filters.classId]);
    }

    const activeDisplayClasses = sortClassesByGrade(
      filterDisplayClasses(
        resolvedClasses.filter((cls) => !scopedClassIds || scopedClassIds.has(cls.id)),
        studentCountByClassId
      )
    ).filter((cls) => (studentCountByClassId.get(cls.id) ?? 0) > 0);

    totalActiveClasses = activeDisplayClasses.length;
    if (isActualToday && !isWeeklyHoliday) {
      unmarkedClasses = activeDisplayClasses
        .filter((cls) => !markedClassIdsToday.has(cls.id))
        .map((cls) => cls.name);
    }
  }

  const dayMap = new Map<string, { date: string; present: number; absent: number; total: number }>();
  for (const r of trendRecords) {
    const dStr = r.att_date;
    const existing = dayMap.get(dStr) || { date: dStr, present: 0, absent: 0, total: 0 };
    existing.total++;
    if ((r.status || "").toUpperCase() === "P") existing.present++;
    else existing.absent++;
    dayMap.set(dStr, existing);
  }

  const attendanceTrend = Array.from(dayMap.values())
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((d) => ({
      date: d.date,
      formattedDate: SHORT_DATE_FMT.format(new Date(`${d.date}T12:00:00+06:00`)),
      present: d.present,
      absent: d.absent,
      rate: d.total > 0 ? Math.round((d.present / d.total) * 100) : 0,
    }));

  return {
    today: {
      dateLabel: attendanceDateLabel,
      present: todayPresent,
      absent: todayAbsent,
      total: todayTotal,
      rate: todayRate,
    },
    isWeeklyHoliday,
    classAttendanceScope,
    periodAverageRate,
    classesMarkedToday,
    totalActiveClasses,
    unmarkedClasses,
    classAttendance,
    lowAttendanceClasses,
    attendanceTrend,
  };
}

/**
 * Authoritative Financial Metrics Calculation
 * Single source of truth from tuition_payments, payment_orders, fee_structure, and refunds.
 */
export async function getFinanceMetrics(
  supabase: SupabaseClient<Database>,
  bounds: DateRangeBounds,
  filters: DashboardFilters,
  roleContext: UserRoleContext,
  preloadedStudents?: StudentRosterRow[] | Promise<StudentRosterRow[]>,
  preloadedRecentPayments?: PromiseLike<{ data: TuitionPeriodRow[] | null; error: unknown }>,
  preloadedClasses?: ClassOptionRow[] | PromiseLike<ClassOptionRow[]>
) {
  // Explicit finance allowlist: only super_admin, admin, and accountant may receive finance metrics
  if (
    roleContext.role !== "super_admin" &&
    roleContext.role !== "admin" &&
    roleContext.role !== "accountant"
  ) {
    return null;
  }

  const actualTodayDateStr = getDhakaDateString();
  const { startUtc: todayIsoStart, endUtc: todayIsoEnd } = getBangladeshDayBoundsUtc(actualTodayDateStr);
  const [refYearNum, refMonthNum] = (bounds.current.endDateStr || actualTodayDateStr).split("-").map(Number);
  const parsedFilterYear = filters.academicYear ? parseInt(filters.academicYear, 10) : NaN;
  const currentYearNum = !isNaN(parsedFilterYear) && parsedFilterYear > 2000 ? parsedFilterYear : refYearNum;

  const studentsPromise: Promise<{ data: StudentRosterRow[] | null; error?: unknown }> = preloadedStudents
    ? Promise.resolve(preloadedStudents).then((rows) => ({ data: rows, error: null }))
    : fetchAllPages<StudentRosterRow>((from, to) => {
      let query = supabase
        .from("students")
        .select("id, class_id, section_id, gender, created_at, classes(name, numeric_value), sections(name)");
      if (filters.classId) {
        query = query.eq("class_id", filters.classId);
      }
      return query.order("id", { ascending: true }).range(from, to);
    });

  // Compare Dhaka calendar date strings directly (endIso is endUtc - 1ms, so comparing ISO strings caused false negatives)
  const periodCoversToday =
    bounds.current.startDateStr <= actualTodayDateStr &&
    bounds.current.endDateStr >= actualTodayDateStr;

  const periodTuitionPromise = fetchAllPages<TuitionPeriodRow>((from, to) =>
    supabase
      .from("tuition_payments")
      .select("id, receipt_number, student_id, student_name, roll, class_name, fee_type, amount_paid, payment_method, payment_date, status, note, void_reason")
      .gte("payment_date", bounds.current.startIso)
      .lte("payment_date", bounds.current.endIso)
      .order("id", { ascending: true })
      .range(from, to)
  );

  const todayStartMs = Date.parse(todayIsoStart);
  const todayEndMs = Date.parse(todayIsoEnd);
  const todayIsoEndInclusive = Number.isFinite(todayEndMs)
    ? new Date(todayEndMs - 1).toISOString()
    : todayIsoEnd;

  const todayTuitionPromise: Promise<{ data: TuitionMinimalRow[] | null; error?: unknown }> =
    periodCoversToday
      ? periodTuitionPromise.then((res) => ({
        data: (res.data || []).filter((row) => {
          if (!row.payment_date) return false;
          const ts = Date.parse(row.payment_date);
          return Number.isFinite(ts) && ts >= todayStartMs && ts < todayEndMs;
        }),
        error: res.error,
      }))
      : fetchAllPages<TuitionMinimalRow>((from, to) =>
        supabase
          .from("tuition_payments")
          .select("id, class_name, amount_paid, payment_method, status, note, void_reason")
          .gte("payment_date", todayIsoStart)
          .lte("payment_date", todayIsoEndInclusive)
          .order("id", { ascending: true })
          .range(from, to)
      );

  const [
    periodTuitionRes,
    prevTuitionRes,
    todayTuitionRes,
    allCompletedTuitionRes,
    feeStructureRes,
    studentsRes,
    selectedClassRes,
    paymentOrdersRes,
    refundsRes,
    recentPaymentsRes,
    incomeEntriesRes,
    expenseEntriesRes,
    teacherSalaryRes,
    staffSalaryRes,
  ] = await Promise.all([
    // 1. Period tuition payments
    periodTuitionPromise,

    // 2. Previous period tuition for comparison
    bounds.previous
      ? fetchAllPages<TuitionMinimalRow>((from, to) =>
        supabase
          .from("tuition_payments")
          .select("id, class_name, amount_paid, status, note, void_reason")
          .gte("payment_date", bounds.previous!.startIso)
          .lte("payment_date", bounds.previous!.endIso)
          .order("id", { ascending: true })
          .range(from, to)
      )
      : Promise.resolve<{ data: TuitionMinimalRow[]; error?: unknown }>({ data: [], error: null }),

    // 3. Today's collections (derived from periodTuitionPromise when current range already covers today)
    todayTuitionPromise,

    // 4. All active tuition payments for academic year (include advance payments for current session paid in prior year)
    fetchAllPages<TuitionDueRow>((from, to) => {
      let query = supabase
        .from("tuition_payments")
        .select("id, amount_due, amount_paid, discount, fine, class_name, status, note, void_reason, year, student_id, fee_type, fee_details, month, payment_date")
        .or(`year.eq.${currentYearNum},payment_date.gte.${currentYearNum - 1}-12-31T18:00:00.000Z`);
      if (filters.academicYear) {
        query = query.eq("year", currentYearNum);
      }
      return query.order("id", { ascending: true }).range(from, to);
    }),

    // 5. Active Fee structure
    supabase
      .from("fee_structure")
      .select("class_name, amount, fee_type, is_active, academic_year")
      .eq("is_active", true),

    // 6. Student roster for due projection (shared with getStudentMetrics when provided)
    studentsPromise,

    // 6b. Selected class name lookup when classId filter is active (reuse preloadedClasses when provided)
    filters.classId
      ? preloadedClasses
        ? Promise.resolve(preloadedClasses).then((list) => ({
          data: list.find((c) => c.id === filters.classId) ?? null,
          error: null,
        }))
        : supabase.from("classes").select("name").eq("id", filters.classId).maybeSingle()
      : Promise.resolve({ data: null, error: null }),

    // 7. Payment orders (online gateway breakdown)
    fetchAllPages<PaymentOrderRow>((from, to) =>
      supabase
        .from("payment_orders")
        .select("id, order_id, status, gateway, payment_method, amount_paid, created_at")
        .gte("created_at", bounds.current.startIso)
        .lte("created_at", bounds.current.endIso)
        .order("id", { ascending: true })
        .range(from, to)
    ),

    // 8. Refunds
    fetchAllPages<PaymentRefundRow>((from, to) =>
      supabase
        .from("payment_refunds")
        .select("id, amount, status, created_at")
        .gte("created_at", bounds.current.startIso)
        .lte("created_at", bounds.current.endIso)
        .order("id", { ascending: true })
        .range(from, to)
    ),

    // 9. Recent payments for list (shared with getActivityFeed when provided)
    preloadedRecentPayments ??
    supabase
      .from("tuition_payments")
      .select("id, receipt_number, student_id, student_name, roll, class_name, fee_type, amount_paid, payment_method, payment_date, status, note, void_reason")
      .order("payment_date", { ascending: false })
      .limit(filters.classId ? 40 : 10),

    // 10. Other income entries in period (exclude synced tuition rows to prevent double-counting)
    fetchAllPages<{ id: string; amount: number; reference_type?: string | null }>((from, to) =>
      supabase
        .from("income_entries")
        .select("id, amount, reference_type")
        .gte("income_date", bounds.current.startDateStr)
        .lte("income_date", bounds.current.endDateStr)
        .order("id", { ascending: true })
        .range(from, to)
    ),

    // 11. Expense entries in period (exclude synced salary rows to prevent double-counting)
    fetchAllPages<{ id: string; amount: number; reference_type?: string | null }>((from, to) =>
      supabase
        .from("expense_entries")
        .select("id, amount, reference_type")
        .gte("expense_date", bounds.current.startDateStr)
        .lte("expense_date", bounds.current.endDateStr)
        .order("id", { ascending: true })
        .range(from, to)
    ),

    // 12. Teacher salary payments in period
    fetchAllPages<{ id: string; net_salary: number | null; status?: string | null; cancel_reason?: string | null }>((from, to) =>
      supabase
        .from("salary_payments")
        .select("id, net_salary, status, cancel_reason")
        .gte("payment_date", bounds.current.startIso)
        .lte("payment_date", bounds.current.endIso)
        .order("id", { ascending: true })
        .range(from, to)
    ),

    // 13. Staff salary payments in period
    (async (): Promise<{ data: { id: string; net_salary: number | null; status?: string | null; cancel_reason?: string | null }[] | null; error?: unknown }> => {
      try {
        return await fetchAllPages<{ id: string; net_salary: number | null; status?: string | null; cancel_reason?: string | null }>((from, to) =>
          supabase
            .from("staff_salary_payments")
            .select("id, net_salary, status, cancel_reason")
            .gte("payment_date", bounds.current.startIso)
            .lte("payment_date", bounds.current.endIso)
            .order("id", { ascending: true })
            .range(from, to)
        );
      } catch {
        return { data: [], error: null };
      }
    })(),
  ]);

  if (periodTuitionRes.error) console.error("[dashboard-service] getFinanceMetrics periodTuition error:", periodTuitionRes.error);
  if (prevTuitionRes.error) console.error("[dashboard-service] getFinanceMetrics prevTuition error:", prevTuitionRes.error);
  if (todayTuitionRes.error) console.error("[dashboard-service] getFinanceMetrics todayTuition error:", todayTuitionRes.error);
  if (allCompletedTuitionRes.error) console.error("[dashboard-service] getFinanceMetrics allTuition error:", allCompletedTuitionRes.error);
  if (feeStructureRes.error) console.error("[dashboard-service] getFinanceMetrics feeStructure error:", feeStructureRes.error);
  if (studentsRes.error) console.error("[dashboard-service] getFinanceMetrics students error:", studentsRes.error);
  if (paymentOrdersRes.error) console.error("[dashboard-service] getFinanceMetrics paymentOrders error:", paymentOrdersRes.error);
  if (refundsRes.error) console.error("[dashboard-service] getFinanceMetrics refunds error:", refundsRes.error);
  if (recentPaymentsRes.error) console.error("[dashboard-service] getFinanceMetrics recentPayments error:", recentPaymentsRes.error);

  const selectedClassName = filters.classId
    ? selectedClassRes.data?.name ||
    extractRelationName((studentsRes.data || []).find((s) => s.class_id === filters.classId)?.classes) ||
    null
    : null;

  const matchesSelectedClass = (className: string | null | undefined) =>
    !selectedClassName || Boolean(className && matchesClassName(className, selectedClassName));

  const activePeriodTuitions = (periodTuitionRes.data || []).filter(
    (p) => !isPaymentVoid(p) && matchesSelectedClass(p.class_name)
  );
  const activePrevTuitions = (prevTuitionRes.data || []).filter(
    (p) => !isPaymentVoid(p) && matchesSelectedClass(p.class_name)
  );
  const activeTodayTuitions = (todayTuitionRes.data || []).filter(
    (p) => !isPaymentVoid(p) && matchesSelectedClass(p.class_name)
  );
  const activeAllTuitions = (allCompletedTuitionRes.data || []).filter((p) => !isPaymentVoid(p));

  // Collections calculation
  let totalPeriodCollection = 0;
  let cashCollection = 0;
  let onlineCollection = 0;
  let cashCount = 0;
  let onlineCount = 0;

  const trendMap = new Map<string, { date: string; cash: number; online: number; total: number }>();

  // If the range is within 60 days, populate continuous dates for time-series integrity (UTC calendar math)
  const startMs = new Date(`${bounds.current.startDateStr}T00:00:00Z`).getTime();
  const endMs = new Date(`${bounds.current.endDateStr}T00:00:00Z`).getTime();
  const daysDiff = Math.round((endMs - startMs) / (1000 * 60 * 60 * 24));

  if (daysDiff >= 0 && daysDiff <= 60) {
    for (let i = 0; i <= daysDiff; i++) {
      const dKey = shiftDateStr(bounds.current.startDateStr, i);
      trendMap.set(dKey, { date: dKey, cash: 0, online: 0, total: 0 });
    }
  }

  for (const p of activePeriodTuitions) {
    const amt = roundCurrency(Number(p.amount_paid || 0));
    totalPeriodCollection = roundCurrency(totalPeriodCollection + amt);

    const method = (p.payment_method || "cash").toLowerCase().trim();
    const isCash = method === "cash" || method === "counter" || method === "cash_counter";
    const isOnline = !isCash;

    if (isOnline) {
      onlineCollection = roundCurrency(onlineCollection + amt);
      onlineCount++;
    } else {
      cashCollection = roundCurrency(cashCollection + amt);
      cashCount++;
    }

    const dateKey = p.payment_date ? getBangladeshLocalDateString(p.payment_date) : "";
    if (dateKey) {
      const existing = trendMap.get(dateKey) || { date: dateKey, cash: 0, online: 0, total: 0 };
      existing.total = roundCurrency(existing.total + amt);
      if (isOnline) existing.online = roundCurrency(existing.online + amt);
      else existing.cash = roundCurrency(existing.cash + amt);
      trendMap.set(dateKey, existing);
    }
  }

  // Previous period total
  const prevPeriodCollection = activePrevTuitions.reduce(
    (sum, p) => roundCurrency(sum + Number(p.amount_paid || 0)),
    0
  );
  const collectionTrendPct = calculateTrendPercentage(totalPeriodCollection, bounds.previous ? prevPeriodCollection : null);

  // Today's collections
  let todayCash = 0;
  let todayOnline = 0;
  let todayTotal = 0;
  for (const p of activeTodayTuitions) {
    const amt = roundCurrency(Number(p.amount_paid || 0));
    todayTotal = roundCurrency(todayTotal + amt);
    const method = (p.payment_method || "cash").toLowerCase().trim();
    const isCash = method === "cash" || method === "counter" || method === "cash_counter";
    if (!isCash) {
      todayOnline = roundCurrency(todayOnline + amt);
    } else {
      todayCash = roundCurrency(todayCash + amt);
    }
  }

  // Outstanding Due Calculation: Cumulative all-time due up to current month of session
  const currentMonthNum = Math.max(1, Math.min(12, refMonthNum || 1));
  const feeStructure: FeeStructureRow[] = feeStructureRes.data || [];
  const allStudents: StudentRosterRow[] = studentsRes.data || [];

  // If a classId filter is active, scope to that class
  const students = filters.classId
    ? allStudents.filter((s) => s.class_id === filters.classId)
    : allStudents;

  const currentYearStr = String(currentYearNum);
  const tuitionFeeRows = feeStructure
    .filter((fs) => (fs.fee_type || "").toLowerCase().trim() === "tuition")
    .map((fs) => ({
      className: fs.class_name,
      amount: Number(fs.amount || 0),
      academicYear: (fs.academic_year || "").trim(),
    }))
    .filter((fs) => fs.amount > 0)
    .sort((a, b) => {
      const aMatch = a.academicYear === currentYearStr ? 0 : 1;
      const bMatch = b.academicYear === currentYearStr ? 0 : 1;
      if (aMatch !== bMatch) return aMatch - bMatch;
      return b.academicYear.localeCompare(a.academicYear);
    });

  const resolvedFeeByClass = new Map<string, number>();
  const resolveMonthlyTuitionFee = (className: string): number => {
    const cached = resolvedFeeByClass.get(className);
    if (cached !== undefined) return cached;

    const normalizedTarget = className.trim().toLowerCase();
    const exact = tuitionFeeRows.find((fs) => fs.className.trim().toLowerCase() === normalizedTarget);
    const matched = exact ?? tuitionFeeRows.find((fs) => matchesClassName(fs.className, className));
    const amount = matched ? matched.amount : 0;
    resolvedFeeByClass.set(className, amount);
    return amount;
  };

  // Index active payments by student_id
  const paymentsByStudent = new Map<string, PaymentRecord[]>();
  for (const p of activeAllTuitions) {
    if (!p.student_id) continue;
    const pYear = Number(p.year);
    if (pYear && pYear !== currentYearNum) continue;
    const list = paymentsByStudent.get(p.student_id) || [];
    list.push({
      id: p.id,
      student_id: p.student_id,
      year: p.year,
      month: p.month,
      fee_type: p.fee_type,
      amount_due: p.amount_due ?? undefined,
      amount_paid: p.amount_paid,
      discount: p.discount ?? undefined,
      fine: p.fine ?? undefined,
      status: p.status,
      note: p.note,
      void_reason: p.void_reason,
      payment_date: p.payment_date ?? undefined,
      fee_details: normalizeFeeDetails(p.fee_details),
    });
    paymentsByStudent.set(p.student_id, list);
  }

  // Calculate cumulative due for each student up to current month
  const expectedByClass = new Map<string, number>();
  const collectedByClass = new Map<string, number>();
  const dueByClassMap = new Map<string, number>();
  let totalOutstandingDue = 0;

  for (const s of students) {
    const cName = extractRelationName(s.classes);
    if (!cName) continue;
    const monthlyFee = resolveMonthlyTuitionFee(cName);
    if (monthlyFee <= 0) continue;

    const stdPayments = paymentsByStudent.get(s.id) || [];
    const summary = computeStudentPaymentSummary(stdPayments, monthlyFee, currentYearNum);

    let stdPaid = 0;
    let stdDue = 0;
    for (let m = 1; m <= currentMonthNum; m++) {
      if (summary.paidMonths.includes(m)) {
        stdPaid = roundCurrency(stdPaid + monthlyFee);
      } else if (summary.partiallyPaidMonths[m]) {
        const part = summary.partiallyPaidMonths[m];
        stdPaid = roundCurrency(stdPaid + part.paid);
        stdDue = roundCurrency(stdDue + part.remaining);
      } else {
        stdDue = roundCurrency(stdDue + monthlyFee);
      }
    }
    stdDue = roundCurrency(stdDue + summary.totalArrears);
    const stdExpected = roundCurrency(monthlyFee * currentMonthNum + summary.totalArrears);

    totalOutstandingDue = roundCurrency(totalOutstandingDue + stdDue);

    expectedByClass.set(cName, roundCurrency((expectedByClass.get(cName) || 0) + stdExpected));
    collectedByClass.set(cName, roundCurrency((collectedByClass.get(cName) || 0) + stdPaid));
    dueByClassMap.set(cName, roundCurrency((dueByClassMap.get(cName) || 0) + stdDue));
  }

  const dueByClass: { className: string; due: number; expected: number; collected: number }[] = [];
  dueByClassMap.forEach((due, cName) => {
    const expected = expectedByClass.get(cName) || 0;
    const collected = collectedByClass.get(cName) || 0;
    dueByClass.push({ className: cName, due, expected, collected });
  });
  dueByClass.sort((a, b) => b.due - a.due);

  // Online Payment Orders & Gateways
  const paymentOrders = paymentOrdersRes.data || [];
  const onlineSuccess = paymentOrders.filter((o) => o.status === "SUCCESS").length;
  const onlinePending = paymentOrders.filter((o) =>
    ["PENDING", "INITIATED", "PROCESSING", "VERIFICATION_REQUIRED"].includes(o.status)
  ).length;
  const onlineFailed = paymentOrders.filter((o) =>
    ["FAILED", "CANCELLED", "EXPIRED"].includes(o.status)
  ).length;

  // Refunds
  const refunds = refundsRes.data || [];
  const totalRefunded = refunds
    .filter((r) => r.status === "COMPLETED")
    .reduce((sum, r) => roundCurrency(sum + Number(r.amount || 0)), 0);

  // Collection Trend Sorted
  const collectionTrend = Array.from(trendMap.values())
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((item) => ({
      date: item.date,
      formattedDate: SHORT_DATE_FMT.format(new Date(`${item.date}T12:00:00+06:00`)),
      cash: item.cash,
      online: item.online,
      total: item.total,
    }));

  // Method Breakdown (Theme-adaptive CSS variable tokens)
  const methodTotal = cashCollection + onlineCollection;
  const methodDistribution = [
    { name: "Cash", value: cashCollection, percentage: methodTotal > 0 ? Math.round((cashCollection / methodTotal) * 100) : 0, count: cashCount, color: "var(--chart-1)" },
    { name: "Digital", value: onlineCollection, percentage: methodTotal > 0 ? Math.round((onlineCollection / methodTotal) * 100) : 0, count: onlineCount, color: "var(--chart-2)" },
  ];

  // Recent Transactions
  const recentPayments: TuitionPeriodRow[] = recentPaymentsRes.data || [];
  const recentTransactions = recentPayments
    .filter((p) => !isPaymentVoid(p) && matchesSelectedClass(p.class_name))
    .slice(0, 10)
    .map((p) => {
      const method = (p.payment_method || "cash").toLowerCase().trim();
      const isCash = method === "cash" || method === "counter" || method === "cash_counter";
      const isOnline = !isCash;
      const paymentDate = p.payment_date || "";
      return {
        id: p.id,
        receiptNumber: p.receipt_number,
        studentName: p.student_name || "Student",
        roll: p.roll || null,
        className: p.class_name,
        feeType: p.fee_type,
        amount: Number(p.amount_paid),
        method: (isOnline ? "ONLINE" : "CASH") as "ONLINE" | "CASH",
        rawMethod: p.payment_method || "cash",
        status: p.status || "completed",
        date: paymentDate,
        formattedDate: paymentDate
          ? DATE_TIME_FMT.format(new Date(paymentDate))
          : "-",
      };
    });

  const totalExpected = roundCurrency(dueByClass.reduce((sum, d) => sum + d.expected, 0));
  const totalCollectedForSession = roundCurrency(dueByClass.reduce((sum, d) => sum + d.collected, 0));
  const collectionRatePct =
    totalExpected > 0 ? Math.round((totalCollectedForSession / totalExpected) * 1000) / 10 : null;

  const otherIncome = roundCurrency(
    (incomeEntriesRes.data || [])
      .filter(
        (row) =>
          row.reference_type !== "tuition_payment" &&
          row.reference_type !== "tuition" &&
          row.reference_type !== "salary_reversal" &&
          row.reference_type !== "staff_salary_reversal"
      )
      .reduce((sum, row) => sum + Number(row.amount || 0), 0)
  );
  const totalExpenses = roundCurrency(
    (expenseEntriesRes.data || [])
      .filter(
        (row) =>
          row.reference_type !== "salary_payment" &&
          row.reference_type !== "staff_salary_payment" &&
          row.reference_type !== "tuition_payment"
      )
      .reduce((sum, row) => sum + Number(row.amount || 0), 0)
  );
  const teacherPayroll = (teacherSalaryRes.data || [])
    .filter((row) => !isPaymentVoid(row))
    .reduce((sum, row) => sum + Number(row.net_salary || 0), 0);
  const staffPayroll = (staffSalaryRes.data || [])
    .filter((row) => !isPaymentVoid(row))
    .reduce((sum, row) => sum + Number(row.net_salary || 0), 0);
  const totalPayroll = roundCurrency(teacherPayroll + staffPayroll);
  const netCashflow = roundCurrency(totalPeriodCollection + otherIncome - totalExpenses - totalPayroll);

  return {
    totalCollection: totalPeriodCollection,
    collectionTrendPct,
    cashCollection,
    onlineCollection,
    todayCollection: todayTotal,
    todayCollectionBreakdown: {
      total: todayTotal,
      cash: todayCash,
      online: todayOnline,
    },
    totalOutstandingDue,
    totalExpected,
    totalCollectedForSession,
    collectionRatePct,
    otherIncome,
    totalExpenses,
    totalPayroll,
    netCashflow,
    dueByClass,
    totalRefunded,
    onlineGateways: {
      successCount: onlineSuccess,
      pendingCount: onlinePending,
      failedCount: onlineFailed,
    },
    collectionTrend,
    methodDistribution,
    recentTransactions,
  };
}

/**
 * Aggregates Academic & Examination Metrics
 */
export async function getAcademicMetrics(
  supabase: SupabaseClient<Database>,
  bounds: DateRangeBounds,
  roleContext: UserRoleContext,
  preloadedStudents?: StudentRosterRow[] | PromiseLike<StudentRosterRow[]>
) {
  const gradeOrder = ["A+", "A", "A-", "B", "C", "D", "F"] as const;
  const gradeColors: Record<string, string> = {
    "A+": "var(--chart-1)",
    "A": "var(--chart-3)",
    "A-": "var(--chart-2)",
    "B": "var(--chart-6)",
    "C": "var(--chart-7)",
    "D": "var(--chart-4)",
    "F": "var(--chart-5)",
  };

  const assignedSet = buildAssignedSectionSet(roleContext);
  const assignedClassIds = assignedSet
    ? Array.from(new Set((roleContext.assignedClasses ?? []).map((a) => a.class_id)))
    : [];

  if (roleContext.role === "accountant" || (assignedSet && assignedSet.size === 0)) {
    return {
      totalExams: 0,
      upcomingExams: [],
      totalResultsPublished: 0,
      aPlusCount: 0,
      passRate: null,
      gpaDistribution: gradeOrder.map((grade) => ({
        grade,
        count: 0,
        color: gradeColors[grade],
      })),
      configuredSubjectsCount: 0,
    };
  }

  const actualTodayIso = getDhakaDateString();
  const canViewUnpublishedExams =
    roleContext.role === "super_admin" ||
    roleContext.role === "admin" ||
    roleContext.role === "exam_controller";

  const scopedStudentIds =
    assignedSet && preloadedStudents
      ? (await Promise.resolve(preloadedStudents))
          .filter((s) => isRowInAssignedScope(assignedSet, s.class_id, s.section_id))
          .map((s) => s.id)
      : null;

  const examsQuery = supabase.from("exams").select("id, is_published");
  const scopedExamsQuery = canViewUnpublishedExams
    ? examsQuery
    : examsQuery.eq("is_published", true);

  let schedulesQuery = supabase
    .from("exam_schedules")
    .select("exam_date, start_time, end_time, class_id, subject_id, classes(name), subjects(name)")
    .gte("exam_date", actualTodayIso)
    .order("exam_date", { ascending: true })
    .limit(6);
  if (assignedSet && assignedClassIds.length > 0) {
    schedulesQuery = schedulesQuery.in("class_id", assignedClassIds);
  }

  const subjectConfigQuery =
    assignedSet && assignedClassIds.length > 0
      ? supabase
          .from("exam_subject_config")
          .select("id, subjects!inner(class_id)", { count: "exact", head: true })
          .in("subjects.class_id", assignedClassIds)
      : supabase
          .from("exam_subject_config")
          .select("id", { count: "exact", head: true });

  const [examsRes, schedulesRes, pendingMarksRes] = await Promise.all([
    scopedExamsQuery,
    schedulesQuery,
    subjectConfigQuery,
  ]);

  const allowedExamIds = !canViewUnpublishedExams
    ? (examsRes.data || []).map((e) => e.id)
    : null;

  const resultsRes =
    (scopedStudentIds && scopedStudentIds.length === 0) ||
    (allowedExamIds && allowedExamIds.length === 0)
      ? { data: [] as ResultGradeRow[], error: null }
      : await fetchAllPages<ResultGradeRow>((from, to) => {
          let q = supabase
            .from("results")
            .select("id, gpa, grade")
            .order("id", { ascending: true });
          if (scopedStudentIds) {
            q = q.in("student_id", scopedStudentIds);
          }
          if (allowedExamIds) {
            q = q.in("exam_id", allowedExamIds);
          }
          return q.range(from, to);
        });

  if (examsRes.error) console.error("[dashboard-service] getAcademicMetrics exams error:", examsRes.error);
  if (schedulesRes.error) console.error("[dashboard-service] getAcademicMetrics schedules error:", schedulesRes.error);
  if (resultsRes.error) console.error("[dashboard-service] getAcademicMetrics results error:", resultsRes.error);
  if (pendingMarksRes.error) console.error("[dashboard-service] getAcademicMetrics exam_subject_config error:", pendingMarksRes.error);

  const totalExams = (examsRes.data || []).length;
  const schedules: ExamScheduleRow[] = (schedulesRes.data || []) as ExamScheduleRow[];
  const results = resultsRes.data || [];
  const configuredSubjectsCount = pendingMarksRes.count ?? 0;

  const upcomingExams = schedules.map((s) => ({
    subject: extractRelationName(s.subjects) || "Subject",
    className: extractRelationName(s.classes) || "Class",
    date: s.exam_date,
    formattedDate: SHORT_DATE_FMT.format(new Date(`${s.exam_date}T12:00:00+06:00`)),
    time: s.start_time || null,
  }));

  // Academic Grade Distribution (Official Scale: A+, A, A-, B, C, D, F — Theme-adaptive tokens)

  const gradeCounts: Record<string, number> = {
    "A+": 0,
    "A": 0,
    "A-": 0,
    "B": 0,
    "C": 0,
    "D": 0,
    "F": 0,
  };

  for (const r of results) {
    let g = typeof r.grade === "string" ? r.grade.trim().toUpperCase() : "";
    if (!g || !Object.hasOwn(gradeCounts, g)) {
      const gpa = Number(r.gpa || 0);
      if (gpa >= 5.0) g = "A+";
      else if (gpa >= 4.0) g = "A";
      else if (gpa >= 3.5) g = "A-";
      else if (gpa >= 3.0) g = "B";
      else if (gpa >= 2.0) g = "C";
      else if (gpa >= 1.0) g = "D";
      else g = "F";
    }
    gradeCounts[g] = (gradeCounts[g] || 0) + 1;
  }

  const gpaDistribution = gradeOrder.map((grade) => ({
    grade,
    count: gradeCounts[grade] || 0,
    color: gradeColors[grade],
  }));

  const aPlusCount = gradeCounts["A+"] || 0;
  const passRate =
    results.length > 0
      ? Math.round(((results.length - (gradeCounts["F"] || 0)) / results.length) * 1000) / 10
      : null;

  return {
    totalExams,
    upcomingExams,
    totalResultsPublished: results.length,
    aPlusCount,
    passRate,
    gpaDistribution,
    configuredSubjectsCount,
  };
}

/**
 * Chronological Activity Feed
 */
export async function getActivityFeed(
  supabase: SupabaseClient<Database>,
  roleContext: UserRoleContext,
  limit = 8,
  preloadedNotices?: PromiseLike<{
    data: Array<{ id: string; title: string; priority: string | null; created_at: string }> | null;
    error: unknown;
  }>,
  preloadedPayments?: PromiseLike<{
    data: Array<{
      id: string;
      receipt_number: string;
      student_name?: string | null;
      amount_paid: number;
      payment_method: string | null;
      payment_date: string | null;
      status: string | null;
      note?: string | null;
      void_reason: string | null;
    }> | null;
    error: unknown;
  }>,
  preloadedAttendance?: PromiseLike<{
    today: { dateLabel: string; total: number };
    classAttendanceScope?: "today" | "period";
    classAttendance: Array<{
      className: string;
      present: number;
      total: number;
      rate: number;
    }>;
  }>
) {
  const assignedSet = buildAssignedSectionSet(roleContext);
  const assignedClassIds = assignedSet
    ? Array.from(new Set((roleContext.assignedClasses ?? []).map((a) => a.class_id)))
    : [];

  const canViewFinanceFeed =
    roleContext.role === "super_admin" ||
    roleContext.role === "admin" ||
    roleContext.role === "accountant";
  const canViewExamFeed =
    roleContext.role === "super_admin" ||
    roleContext.role === "admin" ||
    roleContext.role === "exam_controller" ||
    roleContext.role === "subject_teacher";
  const canViewUnpublishedExamFeed =
    roleContext.role === "super_admin" ||
    roleContext.role === "admin" ||
    roleContext.role === "exam_controller";
  const canViewAttendanceFeed =
    roleContext.role === "super_admin" ||
    roleContext.role === "admin" ||
    (roleContext.role === "class_teacher" && Boolean(assignedSet && assignedSet.size > 0));
  const todayStr = getDhakaDateString();

  const [paymentsRes, noticesRes, studentsRes, recentExamsRes, preloadedAtt, fallbackTodayAttRes] = await Promise.all([
    // 1. Recent payments (if authorized for finance; shared with getFinanceMetrics when provided)
    canViewFinanceFeed
      ? preloadedPayments ??
      supabase
        .from("tuition_payments")
        .select("id, receipt_number, student_name, amount_paid, payment_method, payment_date, status, void_reason")
        .order("payment_date", { ascending: false })
        .limit(limit)
      : Promise.resolve({ data: [], error: null }),

    // 2. Recent notices (shared with getOperationsMetrics when provided)
    preloadedNotices ??
    supabase
      .from("notices")
      .select("id, title, priority, created_at")
      .eq("is_published", true)
      .order("created_at", { ascending: false })
      .limit(limit),

    // 3. Recent admissions (restricted to roles with student directory access; fail-closed for unassigned class_teacher)
    (roleContext.role !== "super_admin" &&
      roleContext.role !== "admin" &&
      roleContext.role !== "class_teacher") ||
      (assignedSet && assignedSet.size === 0)
      ? Promise.resolve({ data: [], error: null })
      : (() => {
        let q = supabase
          .from("students")
          .select("id, name, roll, class_id, section_id, created_at, classes(name)")
          .order("created_at", { ascending: false })
          .limit(assignedSet ? Math.max(limit * 4, 24) : limit);
        if (assignedSet && assignedClassIds.length > 0) {
          q = q.in("class_id", assignedClassIds);
        }
        return q;
      })(),

    // 4. Recent exam updates (subject_teacher restricted to published exams only)
    canViewExamFeed
      ? (() => {
        let q = supabase
          .from("exams")
          .select("id, name, is_published, created_at")
          .order("created_at", { ascending: false })
          .limit(4);
        if (!canViewUnpublishedExamFeed) {
          q = q.eq("is_published", true);
        }
        return q;
      })()
      : Promise.resolve({ data: [], error: null }),

    // 5a. Reuse full attendance aggregation when provided (zero extra scan & full class totals)
    canViewAttendanceFeed && preloadedAttendance
      ? Promise.resolve(preloadedAttendance)
      : Promise.resolve(null),

    // 5b. Fallback full-day fetch when called standalone without preloadedAttendance
    canViewAttendanceFeed && !preloadedAttendance
      ? fetchAllPages<{
          id: string;
          class_id: string | null;
          section_id: string | null;
          status: string;
          created_at: string;
          classes: NameRelation;
        }>((from, to) => {
          let q = supabase
            .from("attendance_records")
            .select("id, class_id, section_id, status, created_at, classes(name)")
            .eq("att_date", todayStr)
            .order("id", { ascending: true });
          if (assignedSet && assignedClassIds.length > 0) {
            q = q.in("class_id", assignedClassIds);
          }
          return q.range(from, to) as unknown as PromiseLike<{
            data: Array<{
              id: string;
              class_id: string | null;
              section_id: string | null;
              status: string;
              created_at: string;
              classes: NameRelation;
            }> | null;
            error: PostgrestError | null;
          }>;
        })
      : Promise.resolve({ data: [], error: null }),
  ]);

  if (paymentsRes.error) console.error("[dashboard-service] getActivityFeed payments error:", paymentsRes.error);
  if (noticesRes.error) console.error("[dashboard-service] getActivityFeed notices error:", noticesRes.error);
  if (studentsRes.error) console.error("[dashboard-service] getActivityFeed students error:", studentsRes.error);
  if (recentExamsRes.error) console.error("[dashboard-service] getActivityFeed exams error:", recentExamsRes.error);
  if (fallbackTodayAttRes.error) console.error("[dashboard-service] getActivityFeed attendance error:", fallbackTodayAttRes.error);

  type FeedItem = {
    id: string;
    type: "payment" | "notice" | "admission" | "attendance" | "exam" | "approval";
    title: string;
    description: string;
    timestamp: string;
    formattedTime: string;
    href?: string;
    badgeVariant?: "success" | "warning" | "default" | "destructive";
  };

  const noticeItems: FeedItem[] = [];
  const otherItems: FeedItem[] = [];

  for (const p of paymentsRes.data || []) {
    if (isPaymentVoid(p)) continue;
    const paymentDate = p.payment_date || "";
    otherItems.push({
      id: `pay-${p.id}`,
      type: "payment",
      title: `${p.student_name || "Student"} · BDT ${Number(p.amount_paid).toLocaleString()}`,
      description: `Receipt ${p.receipt_number} via ${(p.payment_method || "cash").toUpperCase()}`,
      timestamp: paymentDate,
      formattedTime: paymentDate ? formatActivityTime(paymentDate) : "-",
      href: "/finance/payments",
      badgeVariant: "success",
    });
  }

  // Build accurate full-class today attendance feed entries (never truncated by a student row limit)
  if (
    preloadedAtt &&
    preloadedAtt.today.dateLabel === "Today" &&
    preloadedAtt.today.total > 0 &&
    preloadedAtt.classAttendanceScope === "today"
  ) {
    const todayIso = `${todayStr}T12:00:00+06:00`;
    for (const cls of preloadedAtt.classAttendance.slice(0, 2)) {
      const pct = Math.round(cls.rate);
      otherItems.push({
        id: `att-${cls.className}-${todayStr}`,
        type: "attendance",
        title: `Attendance · ${cls.className}`,
        description: `${cls.present}/${cls.total} present (${pct}%) recorded today`,
        timestamp: todayIso,
        formattedTime: "Today",
        href: "/attendance",
        badgeVariant: pct < 75 ? "warning" : "success",
      });
    }
  } else if (!preloadedAtt && fallbackTodayAttRes.data && fallbackTodayAttRes.data.length > 0) {
    const attByClass = new Map<string, { className: string; present: number; total: number; latestAt: string }>();
    for (const row of fallbackTodayAttRes.data) {
      if (assignedSet && !isRowInAssignedScope(assignedSet, row.class_id, row.section_id)) {
        continue;
      }
      const key = row.class_id || "class";
      const existing = attByClass.get(key) || {
        className: extractRelationName(row.classes) || "Class",
        present: 0,
        total: 0,
        latestAt: row.created_at,
      };
      existing.total += 1;
      if ((row.status || "").toUpperCase() === "P") existing.present += 1;
      if (row.created_at > existing.latestAt) existing.latestAt = row.created_at;
      attByClass.set(key, existing);
    }
    for (const [cid, entry] of Array.from(attByClass.entries()).slice(0, 2)) {
      const pct = entry.total > 0 ? Math.round((entry.present / entry.total) * 100) : 0;
      otherItems.push({
        id: `att-${cid}-${todayStr}`,
        type: "attendance",
        title: `Attendance · ${entry.className}`,
        description: `${entry.present}/${entry.total} present (${pct}%) recorded today`,
        timestamp: entry.latestAt,
        formattedTime: formatActivityTime(entry.latestAt),
        href: "/attendance",
        badgeVariant: pct < 75 ? "warning" : "success",
      });
    }
  }

  for (const ex of (recentExamsRes.data || []) as Array<{
    id: string;
    name: string;
    is_published: boolean | null;
    created_at: string;
  }>) {
    otherItems.push({
      id: `exam-${ex.id}`,
      type: "exam",
      title: ex.name,
      description: ex.is_published ? "Exam results published" : "Exam term scheduled",
      timestamp: ex.created_at,
      formattedTime: formatActivityTime(ex.created_at),
      href: roleContext.role === "subject_teacher" ? "/marks" : "/results",
      badgeVariant: ex.is_published ? "success" : "default",
    });
  }

  for (const n of noticesRes.data || []) {
    noticeItems.push({
      id: `not-${n.id}`,
      type: "notice",
      title: n.title,
      description: "School notice published",
      timestamp: n.created_at,
      formattedTime: formatActivityTime(n.created_at),
      href:
        roleContext.role === "accountant" || roleContext.role === "exam_controller"
          ? undefined
          : "/administration/notice",
      badgeVariant: n.priority === "urgent" || n.priority === "high" ? "destructive" : "default",
    });
  }

  for (const s of (studentsRes.data || []) as Array<{
    id: string;
    name: string;
    roll: string;
    class_id?: string | null;
    section_id?: string | null;
    created_at: string;
    classes: NameRelation;
  }>) {
    if (assignedSet && !isRowInAssignedScope(assignedSet, s.class_id, s.section_id)) {
      continue;
    }
    const className = extractRelationName(s.classes) || "Class";
    otherItems.push({
      id: `stu-${s.id}`,
      type: "admission",
      title: `${s.name} enrolled`,
      description: `${className}${s.roll ? ` · Roll ${s.roll}` : ""}`,
      timestamp: s.created_at,
      formattedTime: formatActivityTime(s.created_at),
      href: `/students?studentId=${s.id}`,
      badgeVariant: "default",
    });
  }

  const maxNotices = otherItems.length > 0 ? Math.min(2, Math.ceil(limit / 3)) : limit;
  const reservedNotices = noticeItems.slice(0, maxNotices);
  const remainingSlots = Math.max(0, limit - reservedNotices.length);
  const sortedOthers = otherItems
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
    .slice(0, remainingSlots);

  return [...reservedNotices, ...sortedOthers]
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
    .slice(0, limit);
}

function formatActivityTime(iso: string): string {
  const date = new Date(iso);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMins = Math.floor(diffMs / (1000 * 60));
  const diffHours = Math.floor(diffMins / 60);
  const diffDays = Math.floor(diffHours / 24);

  if (diffMins < 2) return "Just now";
  if (diffMins < 60) return `${diffMins}m ago`;
  if (diffHours < 24) return `${diffHours}h ago`;
  if (diffDays < 7) return `${diffDays}d ago`;
  return ACTIVITY_DATE_FMT.format(date);
}

/**
 * Operational notices & pending leave requests for leadership visibility.
 */
export async function getOperationsMetrics(
  supabase: SupabaseClient<Database>,
  roleContext: UserRoleContext,
  preloadedNotices?: PromiseLike<{
    data: Array<{ id: string; title: string; priority: string | null; created_at: string }> | null;
    error: unknown;
  }>
) {
  const canReviewLeaves = roleContext.role === "super_admin" || roleContext.role === "admin";
  const canCheckAdmitOverrides =
    roleContext.role === "super_admin" ||
    roleContext.role === "admin" ||
    roleContext.role === "accountant";
  const isTeacherRole =
    roleContext.role === "class_teacher" || roleContext.role === "subject_teacher";

  // Resolve Dhaka school day index (0=Sat..5=Thu; Friday=5 in JS Date -> weekly holiday)
  const jsDay = getDhakaDayIndex();
  const schoolDayIndex = jsDay === 5 ? -1 : jsDay === 6 ? 0 : jsDay + 1;

  const fetchTeacherTodayClasses = async (): Promise<{
    count: number;
    preview: Array<{
      id: string;
      subjectName: string;
      className: string;
      startTime: string;
      endTime: string;
    }>;
  }> => {
    if (!isTeacherRole || schoolDayIndex < 0) {
      return { count: 0, preview: [] };
    }
    try {
      let teacherId: string | null = null;
      if (roleContext.email) {
        const normalizedEmail = roleContext.email.trim().toLowerCase();
        const escapedEmail = normalizedEmail.replace(/[\\%_]/g, "\\$&");
        const { data: teacherRows } = await supabase
          .from("teachers")
          .select("id, email")
          .ilike("email", escapedEmail)
          .limit(5);
        const matched = (teacherRows || []).find(
          (row) => (row.email || "").trim().toLowerCase() === normalizedEmail
        );
        teacherId = matched?.id ?? null;
      }

      type RoutineRow = {
        id: string;
        class_id: string;
        section_id: string;
        start_time: string;
        end_time: string;
        classes: NameRelation;
        subjects: NameRelation;
      };

      let rows: RoutineRow[] = [];
      if (teacherId) {
        const { data } = await supabase
          .from("class_routines")
          .select("id, class_id, section_id, start_time, end_time, classes(name), subjects(name)")
          .eq("teacher_id", teacherId)
          .eq("day_of_week", schoolDayIndex)
          .order("start_time", { ascending: true });
        rows = (data || []) as RoutineRow[];
      } else if (roleContext.role === "class_teacher" && (roleContext.assignedClasses?.length ?? 0) > 0) {
        const assignedClassIds = Array.from(
          new Set((roleContext.assignedClasses ?? []).map((a) => a.class_id))
        );
        const assignedSet = buildAssignedSectionSet(roleContext);
        const { data } = await supabase
          .from("class_routines")
          .select("id, class_id, section_id, start_time, end_time, classes(name), subjects(name)")
          .in("class_id", assignedClassIds)
          .eq("day_of_week", schoolDayIndex)
          .order("start_time", { ascending: true });
        rows = ((data || []) as RoutineRow[]).filter((r) =>
          isRowInAssignedScope(assignedSet, r.class_id, r.section_id)
        );
      }

      return {
        count: rows.length,
        preview: rows.slice(0, 4).map((r) => ({
          id: r.id,
          subjectName: extractRelationName(r.subjects) || "Class",
          className: extractRelationName(r.classes) || "Class",
          startTime: r.start_time,
          endTime: r.end_time,
        })),
      };
    } catch {
      return { count: 0, preview: [] };
    }
  };

  const fetchPendingAdmitOverrides = async (): Promise<number> => {
    if (!canCheckAdmitOverrides) return 0;
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const untyped = supabase as unknown as { from: (t: string) => any };
      const res = await untyped
        .from("admit_card_override_requests")
        .select("id", { count: "exact", head: true })
        .eq("status", "pending");
      return res.error ? 0 : (res.count ?? 0);
    } catch {
      return 0;
    }
  };

  const fetchPendingOnlinePayments = async (): Promise<number> => {
    if (!canCheckAdmitOverrides) return 0;
    try {
      const thirtyDaysAgoIso = new Date(
        Date.now() - 30 * 24 * 60 * 60 * 1000
      ).toISOString();
      const res = await supabase
        .from("payment_orders")
        .select("id", { count: "exact", head: true })
        .in("status", ["PENDING", "INITIATED", "PROCESSING", "VERIFICATION_REQUIRED"])
        .gte("created_at", thirtyDaysAgoIso);
      return res.error ? 0 : (res.count ?? 0);
    } catch {
      return 0;
    }
  };

  const [noticesRes, leavesRes, pendingAdmitOverrideCount, pendingOnlinePaymentCount, teacherToday] = await Promise.all([
    preloadedNotices ??
    supabase
      .from("notices")
      .select("id, title, priority, created_at")
      .eq("is_published", true)
      .order("created_at", { ascending: false })
      .limit(8),
    canReviewLeaves
      ? supabase
        .from("leave_requests")
        .select("id, start_date, end_date, reason, created_at, teachers(name)")
        .eq("status", "pending")
        .order("created_at", { ascending: false })
      : Promise.resolve({ data: [], error: null }),
    fetchPendingAdmitOverrides(),
    fetchPendingOnlinePayments(),
    fetchTeacherTodayClasses(),
  ]);

  if (noticesRes.error) {
    console.error("[dashboard-service] getOperationsMetrics notices error:", noticesRes.error);
  }
  if (leavesRes.error) {
    console.error("[dashboard-service] getOperationsMetrics leaves error:", leavesRes.error);
  }

  const publishedNotices = (noticesRes.data || [])
    .slice(0, 6)
    .map((n) => ({
      id: n.id,
      title: n.title,
      priority: n.priority || "normal",
      createdAt: n.created_at,
      formattedDate: SHORT_DATE_FMT.format(new Date(n.created_at)),
    }));

  const leaveRows = (leavesRes.data || []) as Array<{
    id: string;
    start_date: string;
    end_date: string;
    reason: string;
    created_at: string;
    teachers: NameRelation;
  }>;

  const pendingLeaves = leaveRows.slice(0, 3).map((l) => ({
    id: l.id,
    teacherName: extractRelationName(l.teachers) || "Teacher",
    startDate: l.start_date,
    endDate: l.end_date,
    reason: l.reason,
  }));

  return {
    pendingLeaveCount: leaveRows.length,
    pendingLeaves,
    pendingAdmitOverrideCount,
    pendingOnlinePaymentCount,
    todayClassesCount: teacherToday.count,
    todayClassPreview: teacherToday.preview,
    publishedNotices,
  };
}

/** Inferred metric shapes shared by the dashboard view layer. */
export type FinanceMetrics = Awaited<ReturnType<typeof getFinanceMetrics>>;
export type AttendanceMetrics = Awaited<ReturnType<typeof getAttendanceMetrics>>;
export type AcademicMetrics = Awaited<ReturnType<typeof getAcademicMetrics>>;
export type OperationsMetrics = Awaited<ReturnType<typeof getOperationsMetrics>>;

/**
 * Actionable Alerts & Attention Center
 */
export async function getAttentionAlerts(
  supabase: SupabaseClient<Database>,
  financeMetrics: FinanceMetrics,
  attendanceMetrics: AttendanceMetrics,
  academicMetrics: AcademicMetrics,
  roleContext: UserRoleContext,
  operationsMetrics?: OperationsMetrics
) {
  void supabase;
  const alerts: {
    id: string;
    priority: "critical" | "warning" | "info";
    title: string;
    description: string;
    actionLabel: string;
    actionHref: string;
  }[] = [];

  // 1. Finance Alerts (Super Admin / Admin / Accountant)
  if (financeMetrics && (roleContext.role === "super_admin" || roleContext.role === "admin" || roleContext.role === "accountant")) {
    if (financeMetrics.onlineGateways?.pendingCount > 0) {
      alerts.push({
        id: "alert-pending-payments",
        priority: "critical",
        title: `${financeMetrics.onlineGateways.pendingCount} online payment(s) need verification`,
        description: "Pending digital payments require reconciliation.",
        actionLabel: "Verify payments",
        actionHref: "/finance/daily-closing",
      });
    }

    if (financeMetrics.totalOutstandingDue > 0 && financeMetrics.dueByClass?.length > 0) {
      const topDueClass = financeMetrics.dueByClass[0];
      if (topDueClass.due > 0) {
        alerts.push({
          id: "alert-high-due",
          priority: "warning",
          title: `BDT ${financeMetrics.totalOutstandingDue.toLocaleString()} outstanding tuition`,
          description: `${topDueClass.className} holds the highest due at BDT ${topDueClass.due.toLocaleString()}.`,
          actionLabel: "View overdue list",
          actionHref: "/finance/tuition/overdue?month=all",
        });
      }
    }
  }

  // 2. Leave Request Alerts (Super Admin / Admin)
  if (
    (roleContext.role === "super_admin" || roleContext.role === "admin") &&
    operationsMetrics &&
    operationsMetrics.pendingLeaveCount > 0
  ) {
    alerts.push({
      id: "alert-pending-leaves",
      priority: "warning",
      title: `${operationsMetrics.pendingLeaveCount} pending teacher leave request${operationsMetrics.pendingLeaveCount === 1 ? "" : "s"}`,
      description: "Staff leave applications are awaiting approval.",
      actionLabel: "Review leave requests",
      actionHref: "/administration/leaves",
    });
  }

  // 3. Attendance Alerts (Super Admin / Admin / Class Teacher)
  if (roleContext.role === "super_admin" || roleContext.role === "admin" || roleContext.role === "class_teacher") {
    const scopeHint = attendanceMetrics?.classAttendanceScope === "period" ? "period average" : "today";
    if (attendanceMetrics?.lowAttendanceClasses?.length > 0) {
      for (const c of attendanceMetrics.lowAttendanceClasses.slice(0, 2)) {
        alerts.push({
          id: `alert-att-${c.className}`,
          priority: "warning",
          title: `Low attendance in ${c.className} (${c.rate}%)`,
          description: `Below the 75% attendance threshold (${scopeHint}).`,
          actionLabel: "Open attendance",
          actionHref: "/attendance",
        });
      }
    }

    const isViewingToday = attendanceMetrics?.today?.dateLabel === "Today";
    if (isViewingToday && !attendanceMetrics?.isWeeklyHoliday && attendanceMetrics?.today?.total === 0) {
      alerts.push({
        id: "alert-missing-att-today",
        priority: "info",
        title: "Today's attendance has not been submitted",
        description: "No class register entries have been recorded today.",
        actionLabel: "Take attendance",
        actionHref: "/attendance",
      });
    } else if (
      isViewingToday &&
      !attendanceMetrics?.isWeeklyHoliday &&
      attendanceMetrics?.unmarkedClasses &&
      attendanceMetrics.unmarkedClasses.length > 0 &&
      attendanceMetrics.today?.total > 0
    ) {
      const preview = attendanceMetrics.unmarkedClasses.slice(0, 3).join(", ");
      const moreCount = attendanceMetrics.unmarkedClasses.length - 3;
      alerts.push({
        id: "alert-partial-att-today",
        priority: "info",
        title: `${attendanceMetrics.unmarkedClasses.length} active class${attendanceMetrics.unmarkedClasses.length === 1 ? "" : "es"} unmarked today`,
        description: `Remaining: ${preview}${moreCount > 0 ? ` and ${moreCount} more` : ""}.`,
        actionLabel: "Take attendance",
        actionHref: "/attendance",
      });
    }
  }

  // 4. Academic Alerts (Super Admin / Admin / Exam Controller)
  if (
    (roleContext.role === "super_admin" || roleContext.role === "admin" || roleContext.role === "exam_controller") &&
    academicMetrics?.upcomingExams?.length > 0
  ) {
    const nextExam = academicMetrics.upcomingExams[0];
    alerts.push({
      id: "alert-upcoming-exam",
      priority: "info",
      title: `Upcoming exam: ${nextExam.subject} (${nextExam.className})`,
      description: `Scheduled for ${nextExam.formattedDate}${nextExam.time ? ` at ${nextExam.time}` : ""}.`,
      actionLabel: "View exam schedule",
      actionHref: "/exams?tab=schedule",
    });
  }

  return alerts;
}

export interface NotificationAlertItem {
  id: string;
  priority: "critical" | "warning" | "info";
  title: string;
  description: string;
  actionLabel: string;
  actionHref: string;
}

/**
 * Lightweight header notification alerts.
 * Runs only 3-4 tiny indexed queries (head counts, today's attendance only, and next 1 exam)
 * instead of full 30-day dashboard scans across 25+ tables.
 */
export async function getLightweightNotificationAlertsResult(
  supabase: SupabaseClient<Database>,
  roleContext: UserRoleContext
): Promise<{ alerts: NotificationAlertItem[]; hadError: boolean }> {
  const alerts: NotificationAlertItem[] = [];
  const todayStr = getDhakaDateString();
  const thirtyDaysAgoIso = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
  const isWeeklyHoliday = getDayOfWeekFromDateStr(todayStr) === 5;
  const assignedSet = buildAssignedSectionSet(roleContext);

  const needsFinance =
    roleContext.role === "super_admin" ||
    roleContext.role === "admin" ||
    roleContext.role === "accountant";
  const needsLeaves =
    roleContext.role === "super_admin" || roleContext.role === "admin";
  const needsAttendance =
    !isWeeklyHoliday &&
    (roleContext.role === "super_admin" ||
      roleContext.role === "admin" ||
      (roleContext.role === "class_teacher" && Boolean(assignedSet && assignedSet.size > 0)));
  const needsAcademic =
    roleContext.role === "super_admin" ||
    roleContext.role === "admin" ||
    roleContext.role === "exam_controller";

  const assignedClassIds = assignedSet
    ? Array.from(new Set((roleContext.assignedClasses ?? []).map((a) => a.class_id)))
    : [];

  type AttAlertRow = {
    id: string;
    status: string;
    class_id: string;
    section_id: string;
    classes: NameRelation;
  };

  const needsAdmitOverrides = roleContext.role === "super_admin";

  const [pendingOrdersRes, pendingLeavesRes, todayAttRes, nextExamRes, pendingAdmitOverridesRes] =
    await Promise.all([
      needsFinance
        ? supabase
          .from("payment_orders")
          .select("id", { count: "exact", head: true })
          .in("status", ["PENDING", "INITIATED", "PROCESSING", "VERIFICATION_REQUIRED"])
          .gte("created_at", thirtyDaysAgoIso)
        : Promise.resolve({ count: 0, error: null }),
      needsLeaves
        ? supabase
          .from("leave_requests")
          .select("id", { count: "exact", head: true })
          .eq("status", "pending")
        : Promise.resolve({ count: 0, error: null }),
      needsAttendance
        ? fetchAllPages<AttAlertRow>((from, to) => {
          let q = supabase
            .from("attendance_records")
            .select("id, status, class_id, section_id, classes(name)")
            .eq("att_date", todayStr)
            .order("id", { ascending: true });
          if (roleContext.role === "class_teacher" && assignedClassIds.length > 0) {
            q = q.in("class_id", assignedClassIds);
          }
          return q.range(from, to) as unknown as PromiseLike<{
            data: AttAlertRow[] | null;
            error: PostgrestError | null;
          }>;
        })
        : Promise.resolve({ data: [] as AttAlertRow[], error: null }),
      needsAcademic
        ? supabase
          .from("exam_schedules")
          .select("exam_date, start_time, classes(name), subjects(name)")
          .gte("exam_date", todayStr)
          .order("exam_date", { ascending: true })
          .limit(1)
        : Promise.resolve({ data: [] as Array<{ exam_date: string; start_time: string | null; classes: NameRelation; subjects: NameRelation }>, error: null }),
      needsAdmitOverrides
        ? (async () => {
            try {
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              const untyped = supabase as unknown as { from: (t: string) => any };
              const res = await untyped
                .from("admit_card_override_requests")
                .select("id", { count: "exact", head: true })
                .eq("status", "pending");
              return res.error
                ? { count: 0, error: null }
                : { count: res.count ?? 0, error: null };
            } catch {
              return { count: 0, error: null };
            }
          })()
        : Promise.resolve({ count: 0, error: null }),
    ]);

  const hadError = Boolean(
    pendingOrdersRes.error ||
    pendingLeavesRes.error ||
    todayAttRes.error ||
    nextExamRes.error
  );

  const pendingAdmitOverrideCount = pendingAdmitOverridesRes.count ?? 0;
  if (needsAdmitOverrides && pendingAdmitOverrideCount > 0) {
    alerts.push({
      id: "alert-admit-card-overrides",
      priority: "warning",
      title: `${pendingAdmitOverrideCount} admit card override request${pendingAdmitOverrideCount === 1 ? "" : "s"}`,
      description: "Cashier requested admit card clearance for unpaid exam fees.",
      actionLabel: "Review requests",
      actionHref: "/admit-cards?view=overrides",
    });
  }

  const pendingOrdersCount = !pendingOrdersRes.error ? (pendingOrdersRes.count ?? 0) : 0;
  if (needsFinance && pendingOrdersCount > 0) {
    alerts.push({
      id: "alert-pending-payments",
      priority: "critical",
      title: `${pendingOrdersCount} online payment(s) need verification`,
      description: "Pending digital payments require reconciliation.",
      actionLabel: "Verify payments",
      actionHref: "/finance/daily-closing",
    });
  }

  const pendingLeaveCount = !pendingLeavesRes.error ? (pendingLeavesRes.count ?? 0) : 0;
  if (needsLeaves && pendingLeaveCount > 0) {
    alerts.push({
      id: "alert-pending-leaves",
      priority: "warning",
      title: `${pendingLeaveCount} pending teacher leave request${pendingLeaveCount === 1 ? "" : "s"}`,
      description: "Staff leave applications are awaiting approval.",
      actionLabel: "Review leave requests",
      actionHref: "/administration/leaves",
    });
  }

  if (needsAttendance && !todayAttRes.error) {
    const rawToday = (todayAttRes.data || []).filter((r) =>
      isRowInAssignedScope(assignedSet, r.class_id, r.section_id)
    );

    if (rawToday.length === 0) {
      alerts.push({
        id: "alert-missing-att-today",
        priority: "info",
        title: "Today's attendance has not been submitted",
        description: "No class register entries have been recorded today.",
        actionLabel: "Take attendance",
        actionHref: "/attendance",
      });
    } else {
      const byClass = new Map<string, { name: string; present: number; total: number }>();
      for (const r of rawToday) {
        const key = r.class_id || "unknown";
        const entry = byClass.get(key) || {
          name: extractRelationName(r.classes) || "Class",
          present: 0,
          total: 0,
        };
        entry.total += 1;
        if ((r.status || "").toUpperCase() === "P") entry.present += 1;
        byClass.set(key, entry);
      }
      const lowClasses = Array.from(byClass.values())
        .map((c) => ({
          className: c.name,
          rate: calculateAttendanceRate(c.present, c.total, 1),
        }))
        .filter((c) => c.rate < 75)
        .sort((a, b) => a.rate - b.rate)
        .slice(0, 2);

      for (const c of lowClasses) {
        alerts.push({
          id: `alert-att-${c.className}`,
          priority: "warning",
          title: `Low attendance in ${c.className} (${c.rate}%)`,
          description: "Below the 75% attendance threshold (today).",
          actionLabel: "Open attendance",
          actionHref: "/attendance",
        });
      }
    }
  }

  if (needsAcademic && !nextExamRes.error) {
    const nextExam = (
      (nextExamRes.data || []) as Array<{
        exam_date: string;
        start_time: string | null;
        classes: NameRelation;
        subjects: NameRelation;
      }>
    )[0];
    if (nextExam) {
      const subject = extractRelationName(nextExam.subjects) || "Subject";
      const className = extractRelationName(nextExam.classes) || "Class";
      const formattedDate = SHORT_DATE_FMT.format(
        new Date(`${nextExam.exam_date}T12:00:00+06:00`)
      );
      alerts.push({
        id: "alert-upcoming-exam",
        priority: "info",
        title: `Upcoming exam: ${subject} (${className})`,
        description: `Scheduled for ${formattedDate}${nextExam.start_time ? ` at ${nextExam.start_time}` : ""}.`,
        actionLabel: "View exam schedule",
        actionHref: "/exams?tab=schedule",
      });
    }
  }

  return { alerts, hadError };
}

export async function getLightweightNotificationAlerts(
  supabase: SupabaseClient<Database>,
  roleContext: UserRoleContext
): Promise<NotificationAlertItem[]> {
  const { alerts } = await getLightweightNotificationAlertsResult(
    supabase,
    roleContext
  );
  return alerts;
}
