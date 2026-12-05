import { formatDhakaDate } from "@/lib/date-utils";

export interface ExamDateRange {
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
}

export interface ExamStatusInfo {
  key: "published" | "ongoing" | "completed" | "upcoming";
  label: "Result Published" | "Ongoing" | "Completed" | "Upcoming";
  variant: "success" | "warning" | "neutral" | "info";
}

export interface ExamStatusSubject {
  id: string;
  is_published?: boolean;
}

const ISO_DATE_PREFIX_RE = /^(\d{4}-\d{2}-\d{2})/;

export function normalizeIsoDate(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const match = ISO_DATE_PREFIX_RE.exec(value.trim());
  return match ? match[1] : null;
}

export function extractDateRange(dates: Iterable<unknown>): ExamDateRange | null {
  let startDate: string | null = null;
  let endDate: string | null = null;

  for (const raw of dates) {
    const iso = normalizeIsoDate(raw);
    if (!iso) continue;
    if (startDate === null || iso < startDate) startDate = iso;
    if (endDate === null || iso > endDate) endDate = iso;
  }

  return startDate && endDate ? { startDate, endDate } : null;
}

export function buildExamScheduleRanges(
  scheduleRows: ReadonlyArray<{ exam_id: string | null; exam_date: string | null }>,
  routineConfigRows: ReadonlyArray<{ exam_id: string | null; dates: unknown }> = []
): Map<string, ExamDateRange> {
  const ranges = new Map<string, ExamDateRange>();

  const updateRange = (examId: string, iso: string) => {
    const existing = ranges.get(examId);
    if (!existing) {
      ranges.set(examId, { startDate: iso, endDate: iso });
    } else {
      if (iso < existing.startDate) existing.startDate = iso;
      if (iso > existing.endDate) existing.endDate = iso;
    }
  };

  for (const row of scheduleRows) {
    if (!row.exam_id) continue;
    const iso = normalizeIsoDate(row.exam_date);
    if (!iso) continue;
    updateRange(row.exam_id, iso);
  }

  // Fallback to exam_routine_configs.dates only for exams without exam_schedules rows
  for (const cfg of routineConfigRows) {
    if (!cfg.exam_id || ranges.has(cfg.exam_id) || !Array.isArray(cfg.dates)) {
      continue;
    }
    const range = extractDateRange(cfg.dates);
    if (range) {
      ranges.set(cfg.exam_id, range);
    }
  }

  return ranges;
}

export function resolveExamStatus(
  exam: ExamStatusSubject | null | undefined,
  scheduleRange: ExamDateRange | null | undefined,
  todayIso: string,
  hasMarks = false
): ExamStatusInfo {
  if (exam?.is_published) {
    return { key: "published", label: "Result Published", variant: "success" };
  }

  if (scheduleRange) {
    if (todayIso < scheduleRange.startDate) {
      return { key: "upcoming", label: "Upcoming", variant: "info" };
    }
    if (todayIso > scheduleRange.endDate) {
      return { key: "completed", label: "Completed", variant: "neutral" };
    }
    return { key: "ongoing", label: "Ongoing", variant: "warning" };
  }

  if (hasMarks) {
    return { key: "ongoing", label: "Ongoing", variant: "warning" };
  }

  return { key: "upcoming", label: "Upcoming", variant: "info" };
}

export function pickDefaultExamId<T extends ExamStatusSubject>(
  exams: readonly T[],
  scheduleRanges: ReadonlyMap<string, ExamDateRange>,
  todayIso: string
): string {
  if (exams.length === 0) return "";

  const scheduled = exams
    .map((exam) => ({ exam, range: scheduleRanges.get(exam.id) }))
    .filter(
      (entry): entry is { exam: T; range: ExamDateRange } => Boolean(entry.range)
    );

  // 1. Actually ongoing right now (startDate <= today <= endDate), preferring unpublished
  const ongoing = scheduled
    .filter(
      ({ range }) => todayIso >= range.startDate && todayIso <= range.endDate
    )
    .sort((a, b) => {
      const pubDiff =
        Number(Boolean(a.exam.is_published)) -
        Number(Boolean(b.exam.is_published));
      if (pubDiff !== 0) return pubDiff;
      const startDiff = b.range.startDate.localeCompare(a.range.startDate);
      if (startDiff !== 0) return startDiff;
      return a.range.endDate.localeCompare(b.range.endDate);
    });
  if (ongoing.length > 0) {
    return ongoing[0].exam.id;
  }

  // 2. Nearest upcoming exam (today < startDate)
  const upcoming = scheduled
    .filter(({ range }) => todayIso < range.startDate)
    .sort((a, b) => a.range.startDate.localeCompare(b.range.startDate));
  if (upcoming.length > 0) {
    return upcoming[0].exam.id;
  }

  // 3. Most recently ended exam (today > endDate), preferring unpublished exams awaiting results
  const completed = scheduled
    .filter(({ range }) => todayIso > range.endDate)
    .sort((a, b) => {
      const pubDiff =
        Number(Boolean(a.exam.is_published)) -
        Number(Boolean(b.exam.is_published));
      if (pubDiff !== 0) return pubDiff;
      return b.range.endDate.localeCompare(a.range.endDate);
    });
  if (completed.length > 0) {
    return completed[0].exam.id;
  }

  return exams[0].id;
}

export function formatExamDateRange(startDate: string, endDate: string): string {
  if (startDate === endDate) {
    return formatDhakaDate(startDate, {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
  }

  const sameYear = startDate.slice(0, 4) === endDate.slice(0, 4);
  const startLabel = formatDhakaDate(
    startDate,
    sameYear
      ? { day: "2-digit", month: "short" }
      : { day: "2-digit", month: "short", year: "numeric" }
  );
  const endLabel = formatDhakaDate(endDate, {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
  return `${startLabel} – ${endLabel}`;
}
