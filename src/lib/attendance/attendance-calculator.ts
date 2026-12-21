/**
 * Canonical Attendance Calculation Engine
 * Single source of truth for daily, monthly, and roster attendance calculations.
 */

export interface RawAttendanceItem {
  id?: string;
  student_id?: string;
  att_date: string;
  status: string;
  class_id?: string | null;
  section_id?: string | null;
  classes?: { name?: string | null } | null;
  sections?: { name?: string | null } | null;
}

export interface StudentAttendanceTally {
  present: number;
  absent: number;
  late: number;
  total: number;
  rate: number; // Percentage 0 - 100
  daysMap: Map<string, string>;
}

export interface ClassAttendanceStat {
  className: string;
  present: number;
  total: number;
  rate: number;
}

/**
 * Returns number of calendar days in a given month.
 */
export function getDaysInMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate();
}

/**
 * Safely calculates attendance percentage rounded to specified decimal places.
 * Protects against NaN or division by zero.
 */
export function calculateAttendanceRate(
  present: number,
  total: number,
  decimalPlaces: number = 0
): number {
  if (!total || total <= 0) return 0;
  const rawRate = (present / total) * 100;
  if (decimalPlaces === 0) {
    return Math.round(rawRate);
  }
  const factor = Math.pow(10, decimalPlaces);
  return Math.round(rawRate * factor) / factor;
}

import { getDhakaDateString } from '@/lib/date-utils';

/**
 * Computes attendance summary for a student given their list of attendance rows.
 * Deduplicates by att_date (latest record wins), excludes holidays/excused/future dates,
 * and computes attendance rate as present / (present + absent + late) while tracking late separately.
 */
export function computeStudentAttendanceSummary(
  records: RawAttendanceItem[] | null | undefined,
  todayStr: string = getDhakaDateString()
): StudentAttendanceTally {
  const daysMap = new Map<string, string>();
  let present = 0;
  let absent = 0;
  let late = 0;

  if (!records || records.length === 0) {
    return { present: 0, absent: 0, late: 0, total: 0, rate: 0, daysMap };
  }

  // Deduplicate by date (latest record wins) and exclude future dates
  for (const r of records) {
    if (!r.att_date || (todayStr && r.att_date > todayStr)) continue;
    const rawStatus = (r.status || '').toUpperCase().trim();
    daysMap.set(r.att_date, rawStatus);
  }

  for (const rawStatus of daysMap.values()) {
    if (rawStatus === 'P' || rawStatus === 'PRESENT') {
      present++;
    } else if (rawStatus === 'A' || rawStatus === 'ABSENT') {
      absent++;
    } else if (rawStatus === 'L' || rawStatus === 'LATE') {
      late++;
    }
    // Holidays (H/HOLIDAY) and Excused/Leave (E/LEAVE) are intentionally excluded from total
  }

  const total = present + absent + late;
  const rate = calculateAttendanceRate(present, total, 1);

  return {
    present,
    absent,
    late,
    total,
    rate,
    daysMap,
  };
}

/**
 * Computes class-wise attendance rates from raw attendance rows.
 * Excludes holidays, excused/leave, unknown statuses, and future dates.
 */
export function computeClassAttendanceBreakdown(
  records: RawAttendanceItem[] | null | undefined,
  lowAttendanceThreshold: number = 75,
  todayStr: string = getDhakaDateString()
): {
  classStats: ClassAttendanceStat[];
  lowAttendanceClasses: ClassAttendanceStat[];
  overallRate: number;
} {
  const list = records || [];
  const map = new Map<string, { present: number; total: number }>();

  let totalPresent = 0;
  let totalRecords = 0;

  for (const r of list) {
    if (!r.att_date || (todayStr && r.att_date > todayStr)) continue;
    const status = (r.status || '').toUpperCase().trim();
    const isPresentOrLate = status === 'P' || status === 'PRESENT' || status === 'L' || status === 'LATE';
    const isAbsent = status === 'A' || status === 'ABSENT';
    if (!isPresentOrLate && !isAbsent) continue;

    const className = r.classes?.name || 'Class';
    const existing = map.get(className) || { present: 0, total: 0 };
    existing.total++;
    totalRecords++;

    if (status === 'P' || status === 'PRESENT') {
      existing.present++;
      totalPresent++;
    }
    map.set(className, existing);
  }

  const classStats: ClassAttendanceStat[] = Array.from(map.entries()).map(([className, stat]) => ({
    className,
    present: stat.present,
    total: stat.total,
    rate: calculateAttendanceRate(stat.present, stat.total, 0),
  }));

  const lowAttendanceClasses = classStats.filter(
    (c) => c.rate < lowAttendanceThreshold && c.total >= 3
  );

  const overallRate = calculateAttendanceRate(totalPresent, totalRecords, 1);

  return {
    classStats,
    lowAttendanceClasses,
    overallRate,
  };
}
