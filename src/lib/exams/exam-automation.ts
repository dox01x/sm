/**
 * ═══════════════════════════════════════════════════════════════════
 * Examinations Automation Engine (Pure, Deterministic Algorithms)
 * ═══════════════════════════════════════════════════════════════════
 * Powers click-saving workflows across:
 * 1. Fair-Rotation Conflict-Free Exam Duty Auto-Assignment
 * 2. Exam Schedule Date-Range Generation & Subject Auto-Fill
 * 3. Load-Balanced Paper Recheck Auto-Assignment (Strictly != Main Examiner)
 * 4. Custom Full-Marks NCTB Grading Scale Template Generation
 */

import type { GradingRuleDefault } from "@/lib/constants/exam-defaults";
import { roundToTwoDecimals } from "@/lib/academic-calculator";

// ---------------------------------------------------------------------------
// 1. Fair-Rotation Conflict-Free Invigilation Duty Auto-Assigner
// ---------------------------------------------------------------------------

export interface AutoDutyRoomInput {
  roomId: string;
  /** Subject-class pairs examined in this room during the target shift */
  examSubjects: Array<{ classId: string; subjectId: string }>;
}

export interface AutoDutyTeacherInput {
  id: string;
  name: string;
}

export interface AutoDutyRoutineEntry {
  teacherId: string;
  classId: string;
  subjectId: string;
}

export interface AutoDutyAssignment {
  room_id: string;
  teacher_id: string;
}

export interface AutoDutyResult {
  assignments: AutoDutyAssignment[];
  /** Number of slots that had to fall back to a teacher with a subject conflict due to insufficient faculty */
  subjectConflictFallbacks: number;
  /** Number of room slots left unfilled because total faculty < required slots */
  unfilledSlots: number;
  /** Updated cumulative duty counts after applying assignments */
  updatedCounts: Record<string, number>;
}

/**
 * Assigns `teachersPerRoom` invigilators to each active room for a single exam shift.
 *
 * Hard constraints:
 *  - A teacher is never assigned to two rooms in the same shift.
 *  - Existing manual assignments in the shift are preserved (only remaining slots are filled).
 * Strong constraint:
 *  - Avoids assigning a teacher to a room where they teach any subject being examined
 *    in that room (falls back only if no conflict-free teacher is available).
 * Soft fairness constraints:
 *  - Lowest cumulative exam duty count first (equitable workload across faculty).
 *  - Avoids repeating the same room the teacher guarded in `previousRoomByTeacher`.
 *  - Deterministic tie-breaking by teacher name.
 */
export function autoAssignShiftDuties(params: {
  rooms: AutoDutyRoomInput[];
  teachers: AutoDutyTeacherInput[];
  routines: AutoDutyRoutineEntry[];
  existingShiftDuties?: AutoDutyAssignment[];
  cumulativeCounts?: Record<string, number>;
  previousRoomByTeacher?: Record<string, string>;
  teachersPerRoom?: number;
}): AutoDutyResult {
  const perRoom = Math.max(1, Math.min(4, Math.floor(params.teachersPerRoom ?? 1)));
  const assignments: AutoDutyAssignment[] = [...(params.existingShiftDuties ?? [])];
  const updatedCounts: Record<string, number> = { ...(params.cumulativeCounts ?? {}) };

  const usedInShift = new Set<string>(assignments.map((d) => d.teacher_id));
  const assignedCountByRoom = new Map<string, number>();
  for (const d of assignments) {
    assignedCountByRoom.set(d.room_id, (assignedCountByRoom.get(d.room_id) ?? 0) + 1);
  }

  // Index subjects taught by each teacher: teacherId -> Set<"classId:subjectId">
  const taughtByTeacher = new Map<string, Set<string>>();
  for (const r of params.routines) {
    let set = taughtByTeacher.get(r.teacherId);
    if (!set) {
      set = new Set<string>();
      taughtByTeacher.set(r.teacherId, set);
    }
    set.add(`${r.classId}:${r.subjectId}`);
  }

  const hasSubjectConflict = (teacherId: string, room: AutoDutyRoomInput): boolean => {
    const taught = taughtByTeacher.get(teacherId);
    if (!taught || taught.size === 0 || room.examSubjects.length === 0) return false;
    return room.examSubjects.some((es) => taught.has(`${es.classId}:${es.subjectId}`));
  };

  let subjectConflictFallbacks = 0;
  let unfilledSlots = 0;

  // Fill round-robin across rooms (1st guard for every room before 2nd guard)
  // so if faculty is limited, every room gets at least 1 invigilator first.
  for (let slotRound = 1; slotRound <= perRoom; slotRound++) {
    for (const room of params.rooms) {
      const currentRoomCount = assignedCountByRoom.get(room.roomId) ?? 0;
      if (currentRoomCount >= slotRound) continue;

      const available = params.teachers.filter((t) => !usedInShift.has(t.id));
      if (available.length === 0) {
        unfilledSlots++;
        continue;
      }

      const conflictFree = available.filter((t) => !hasSubjectConflict(t.id, room));
      const pool = conflictFree.length > 0 ? conflictFree : available;
      const usedConflictFallback = conflictFree.length === 0;

      const sortedPool = [...pool].sort((a, b) => {
        const countDiff = (updatedCounts[a.id] ?? 0) - (updatedCounts[b.id] ?? 0);
        if (countDiff !== 0) return countDiff;
        const aSamePrev = params.previousRoomByTeacher?.[a.id] === room.roomId ? 1 : 0;
        const bSamePrev = params.previousRoomByTeacher?.[b.id] === room.roomId ? 1 : 0;
        if (aSamePrev !== bSamePrev) return aSamePrev - bSamePrev;
        return a.name.localeCompare(b.name, "en", { sensitivity: "base" });
      });

      const chosen = sortedPool[0];
      if (!chosen) {
        unfilledSlots++;
        continue;
      }

      if (usedConflictFallback) subjectConflictFallbacks++;
      assignments.push({ room_id: room.roomId, teacher_id: chosen.id });
      usedInShift.add(chosen.id);
      assignedCountByRoom.set(room.roomId, currentRoomCount + 1);
      updatedCounts[chosen.id] = (updatedCounts[chosen.id] ?? 0) + 1;
    }
  }

  return {
    assignments,
    subjectConflictFallbacks,
    unfilledSlots,
    updatedCounts,
  };
}

/**
 * Rotates a previous shift's room assignments by +1 room index so teachers
 * do not guard the exact same room two days in a row.
 */
export function rotateDutiesByOneRoom(
  previousDuties: AutoDutyAssignment[],
  orderedRoomIds: string[]
): AutoDutyAssignment[] {
  if (orderedRoomIds.length === 0 || previousDuties.length === 0) {
    return [];
  }
  const indexByRoom = new Map<string, number>();
  orderedRoomIds.forEach((id, idx) => indexByRoom.set(id, idx));

  const rotated: AutoDutyAssignment[] = [];
  const seen = new Set<string>();
  for (const d of previousDuties) {
    const idx = indexByRoom.get(d.room_id);
    // Drop duties tied to rooms not active in the current shift
    if (idx === undefined) continue;
    const nextRoomId =
      orderedRoomIds.length > 1
        ? orderedRoomIds[(idx + 1) % orderedRoomIds.length]
        : d.room_id;
    const key = `${nextRoomId}::${d.teacher_id}`;
    if (!seen.has(key)) {
      seen.add(key);
      rotated.push({ room_id: nextRoomId, teacher_id: d.teacher_id });
    }
  }
  return rotated;
}

// ---------------------------------------------------------------------------
// 2. Exam Schedule Date-Range Generator & Subject Auto-Fill
// ---------------------------------------------------------------------------

/**
 * Generates `count` ISO dates (YYYY-MM-DD) starting from `startIso`,
 * skipping specified UTC weekdays (0=Sun, 5=Fri, 6=Sat). Default skips Friday [5].
 */
export function generateExamDateRange(
  startIso: string,
  count: number,
  skipWeekdays: number[] = [5]
): string[] {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(startIso.trim());
  if (!match || count <= 0) return [];
  const safeCount = Math.min(60, Math.floor(count));
  const skipSet = new Set(skipWeekdays);
  if (skipSet.size >= 7) return [];

  const [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const cursor = new Date(Date.UTC(y, m - 1, d));
  const result: string[] = [];

  let guard = 0;
  while (result.length < safeCount && guard < 365) {
    guard++;
    const dow = cursor.getUTCDay();
    if (!skipSet.has(dow)) {
      result.push(cursor.toISOString().slice(0, 10));
    }
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return result;
}

export interface AutoScheduleSlotSuggestion {
  class_id: string;
  subject_id: string;
  exam_date: string;
}

/**
 * Auto-fills unscheduled subjects for each class across available exam dates
 * in the selected shift, skipping subjects already scheduled for that class.
 */
export function autoFillExamSchedule(params: {
  classIds: string[];
  examDates: string[];
  subjectsByClass: Record<string, Array<{ id: string; name: string; is_optional?: boolean }>>;
  existingSchedules: Array<{ class_id: string; subject_id: string; exam_date: string }>;
  includeOptional?: boolean;
}): AutoScheduleSlotSuggestion[] {
  const sortedDates = [...params.examDates].sort();
  if (sortedDates.length === 0 || params.classIds.length === 0) return [];

  const suggestions: AutoScheduleSlotSuggestion[] = [];

  for (const classId of params.classIds) {
    const classSubjects = (params.subjectsByClass[classId] || []).filter(
      (s) => params.includeOptional || !s.is_optional
    );
    if (classSubjects.length === 0) continue;

    const scheduledSubjectIds = new Set<string>();
    const occupiedDates = new Set<string>();
    for (const sc of params.existingSchedules) {
      if (sc.class_id !== classId) continue;
      scheduledSubjectIds.add(sc.subject_id);
      occupiedDates.add(sc.exam_date);
    }

    const remainingSubjects = classSubjects.filter(
      (s) => !scheduledSubjectIds.has(s.id)
    );
    const openDates = sortedDates.filter((d) => !occupiedDates.has(d));

    const limit = Math.min(remainingSubjects.length, openDates.length);
    for (let i = 0; i < limit; i++) {
      suggestions.push({
        class_id: classId,
        subject_id: remainingSubjects[i].id,
        exam_date: openDates[i],
      });
    }
  }

  return suggestions;
}

// ---------------------------------------------------------------------------
// 3. Load-Balanced Paper Recheck Auto-Assigner (Strictly != Main Examiner)
// ---------------------------------------------------------------------------

export interface AutoRecheckDistributionInput {
  id: string;
  teacher_id: string;
  subjectName: string;
  total_copies: number;
  recheck_teacher_id?: string | null;
}

export interface AutoRecheckTeacherInput {
  id: string;
  name: string;
  subject_specialty?: string | null;
}

export interface AutoRecheckPlanItem {
  distributionId: string;
  recheckTeacherId: string;
}

/**
 * Assigns a recheck teacher to every unassigned distribution such that:
 *  - `recheckTeacherId !== distribution.teacher_id` (strictly independent second reviewer)
 *  - Prefers teachers whose `subject_specialty` matches the subject name
 *  - Balances total recheck copies fairly across faculty
 */
export function autoAssignRecheckTeachers(params: {
  distributions: AutoRecheckDistributionInput[];
  teachers: AutoRecheckTeacherInput[];
  existingRecheckCopyLoad?: Record<string, number>;
}): { assignments: AutoRecheckPlanItem[]; skippedCount: number } {
  const copyLoad: Record<string, number> = { ...(params.existingRecheckCopyLoad ?? {}) };
  for (const t of params.teachers) {
    if (copyLoad[t.id] === undefined) copyLoad[t.id] = 0;
  }

  // Seed existing assigned recheck loads if not explicitly provided
  if (!params.existingRecheckCopyLoad) {
    for (const d of params.distributions) {
      if (d.recheck_teacher_id) {
        copyLoad[d.recheck_teacher_id] =
          (copyLoad[d.recheck_teacher_id] ?? 0) + Math.max(0, d.total_copies || 0);
      }
    }
  }

  const unassigned = params.distributions.filter((d) => !d.recheck_teacher_id);
  const assignments: AutoRecheckPlanItem[] = [];
  let skippedCount = 0;

  for (const dist of unassigned) {
    const eligible = params.teachers.filter((t) => t.id !== dist.teacher_id);
    if (eligible.length === 0) {
      skippedCount++;
      continue;
    }

    const subjLower = dist.subjectName.trim().toLowerCase();
    const sorted = [...eligible].sort((a, b) => {
      const aSpec = (a.subject_specialty || "").toLowerCase();
      const bSpec = (b.subject_specialty || "").toLowerCase();
      const aMatch = subjLower && aSpec && (aSpec.includes(subjLower) || subjLower.includes(aSpec)) ? 0 : 1;
      const bMatch = subjLower && bSpec && (bSpec.includes(subjLower) || subjLower.includes(bSpec)) ? 0 : 1;
      if (aMatch !== bMatch) return aMatch - bMatch;
      const loadDiff = (copyLoad[a.id] ?? 0) - (copyLoad[b.id] ?? 0);
      if (loadDiff !== 0) return loadDiff;
      return a.name.localeCompare(b.name, "en", { sensitivity: "base" });
    });

    const chosen = sorted[0];
    assignments.push({
      distributionId: dist.id,
      recheckTeacherId: chosen.id,
    });
    copyLoad[chosen.id] = (copyLoad[chosen.id] ?? 0) + Math.max(1, dist.total_copies || 0);
  }

  return { assignments, skippedCount };
}

// ---------------------------------------------------------------------------
// 4. Custom Full-Marks NCTB Grading Scale Template Generator
// ---------------------------------------------------------------------------

/**
 * Generates all 7 gap-free Bangladesh NCTB grading bands (A+, A, A-, B, C, D, F)
 * for any arbitrary `fullMarks` (e.g., 20, 30, 40, 60, 80, 100).
 */
export function generateGradingScaleTemplate(fullMarks: number): GradingRuleDefault[] {
  const full = Math.round(fullMarks);
  if (!Number.isFinite(full) || full < 5 || full > 500) return [];

  const aPlusMin = Math.round(full * 0.8);
  const aMin = Math.round(full * 0.7);
  const aMinusMin = Math.round(full * 0.6);
  const bMin = Math.round(full * 0.5);
  const cMin = Math.round(full * 0.4);
  const dMin = Math.ceil(full * 0.33);

  // Ensure strictly monotonic boundaries even for very small scales (e.g., 10 marks)
  const bands: Array<{ grade: string; gp: number; min: number; max: number }> = [
    { grade: "A+", gp: 5.0, min: aPlusMin, max: full },
    { grade: "A", gp: 4.0, min: aMin, max: Math.max(aMin, aPlusMin - 1) },
    { grade: "A-", gp: 3.5, min: aMinusMin, max: Math.max(aMinusMin, aMin - 1) },
    { grade: "B", gp: 3.0, min: bMin, max: Math.max(bMin, aMinusMin - 1) },
    { grade: "C", gp: 2.0, min: cMin, max: Math.max(cMin, bMin - 1) },
    { grade: "D", gp: 1.0, min: dMin, max: Math.max(dMin, cMin - 1) },
    { grade: "F", gp: 0.0, min: 0, max: Math.max(0, dMin - 1) },
  ];

  // Clean up any overlap on small scales without ever letting a passing band drop below dMin
  const result: GradingRuleDefault[] = [];
  let upperLimit = full;
  for (const band of bands) {
    if (band.grade === "F") {
      result.push({
        marks_category: full,
        min_marks: 0,
        max_marks: Math.max(0, upperLimit),
        grade: "F",
        grade_point: 0,
      });
      break;
    }
    if (upperLimit < dMin) continue;
    const clampedMax = Math.min(band.max, upperLimit);
    const clampedMin = Math.max(dMin, Math.min(band.min, clampedMax));
    if (clampedMax < clampedMin) continue;
    result.push({
      marks_category: full,
      min_marks: roundToTwoDecimals(clampedMin),
      max_marks: roundToTwoDecimals(clampedMax),
      grade: band.grade,
      grade_point: band.gp,
    });
    upperLimit = Math.max(0, clampedMin - 1);
  }

  return result;
}
