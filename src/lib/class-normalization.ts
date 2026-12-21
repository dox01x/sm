/**
 * Class, Grading Rule & Numeric Roll Normalization Utilities
 * Ensures consistent class resolution across word aliases ("Six"),
 * prefixed names ("Class 6"), numeric labels ("6"), and duplicate seed rows.
 */

const WORD_TO_NUM: Record<string, string> = {
  play: "-2",
  nursery: "-1",
  kg: "0",
  one: "1",
  two: "2",
  three: "3",
  four: "4",
  five: "5",
  six: "6",
  seven: "7",
  eight: "8",
  nine: "9",
  ten: "10",
  eleven: "11",
  twelve: "12",
  examinee: "99",
};

/**
 * Resolves any class name or numeric value to a canonical key (e.g. "6", "10", "examinee").
 */
export function normalizeClassKey(
  name: string | null | undefined,
  numericValue?: number | null
): string {
  if (typeof numericValue === "number" && Number.isFinite(numericValue)) {
    return String(numericValue);
  }
  const raw = (name ?? "").trim().toLowerCase();
  if (!raw) return "";

  const cleaned = raw
    .replace(/^class\s+/i, "")
    .replace(/^grade\s+/i, "")
    .replace(/\s+/g, " ")
    .trim();

  if (WORD_TO_NUM[cleaned] !== undefined) {
    return WORD_TO_NUM[cleaned];
  }
  const numericMatch = cleaned.match(/\d+/);
  if (numericMatch) {
    return String(Number.parseInt(numericMatch[0], 10));
  }
  return cleaned;
}

/**
 * Returns true when two class names/numbers refer to the same grade level.
 */
export function matchesClassName(
  a: string | null | undefined,
  b: string | null | undefined,
  aNumeric?: number | null,
  bNumeric?: number | null
): boolean {
  const keyA = normalizeClassKey(a, aNumeric);
  const keyB = normalizeClassKey(b, bNumeric);
  if (!keyA || !keyB) return false;
  return keyA === keyB;
}

/**
 * Checks whether a class is configured for Board Standard evaluation,
 * handling both "Class 6" and "Six" aliases.
 */
export function isBoardEvaluationClass(
  className: string | null | undefined,
  boardClasses: string[] | null | undefined,
  numericValue?: number | null
): boolean {
  const list =
    boardClasses && boardClasses.length > 0
      ? boardClasses
      : ["Class 6", "Class 7", "Class 8", "Class 9", "Class 10"];

  return list.some((entry) =>
    matchesClassName(entry, className, undefined, numericValue)
  );
}

/**
 * Sorts classes by grade progression (numeric_value ASC, then canonical key, then name).
 */
export function sortClassesByGrade<
  T extends { name: string; numeric_value?: number | null },
>(classes: T[]): T[] {
  return [...classes].sort((a, b) => {
    const aNum =
      typeof a.numeric_value === "number"
        ? a.numeric_value
        : Number.parseInt(normalizeClassKey(a.name), 10);
    const bNum =
      typeof b.numeric_value === "number"
        ? b.numeric_value
        : Number.parseInt(normalizeClassKey(b.name), 10);

    const aValid = Number.isFinite(aNum);
    const bValid = Number.isFinite(bNum);
    if (aValid && bValid && aNum !== bNum) return aNum - bNum;
    if (aValid && !bValid) return -1;
    if (!aValid && bValid) return 1;
    return a.name.localeCompare(b.name);
  });
}

/**
 * Suppresses empty duplicate classes that share a grade key with a populated class
 * (e.g., hiding dummy seeded "Class 6" [0 students] when real "Six" [22 students] exists).
 */
export function filterDisplayClasses<
  T extends { id: string; name: string; numeric_value?: number | null },
>(classes: T[], studentCountByClassId: Map<string, number>): T[] {
  const sorted = sortClassesByGrade(classes);
  const hasPopulatedForKey = new Set<string>();

  for (const cls of sorted) {
    const count = studentCountByClassId.get(cls.id) ?? 0;
    if (count > 0) {
      const key = normalizeClassKey(cls.name, cls.numeric_value);
      if (key) hasPopulatedForKey.add(key);
    }
  }

  return sorted.filter((cls) => {
    const count = studentCountByClassId.get(cls.id) ?? 0;
    if (count > 0) return true;
    const key = normalizeClassKey(cls.name, cls.numeric_value);
    if (key && hasPopulatedForKey.has(key)) {
      return false;
    }
    return true;
  });
}

/**
 * Deduplicates grading rules by (marks_category, grade), keeping the highest min_marks / first row.
 */
export function deduplicateGradingRules<
  T extends { marks_category: string | number; grade: string; min_marks?: number },
>(rules: T[]): T[] {
  const seen = new Map<string, T>();
  for (const rule of rules) {
    const key = `${rule.marks_category}::${rule.grade}`;
    if (!seen.has(key)) {
      seen.set(key, rule);
    }
  }
  return Array.from(seen.values());
}

/**
 * Compares student rolls numerically first ("2" before "10"), falling back to natural text order.
 */
export function compareStudentRoll(aRoll: string | null | undefined, bRoll: string | null | undefined): number {
  const aStr = (aRoll ?? "").trim();
  const bStr = (bRoll ?? "").trim();
  const na = Number.parseInt(aStr, 10);
  const nb = Number.parseInt(bStr, 10);
  if (!Number.isNaN(na) && !Number.isNaN(nb) && String(na) === aStr && String(nb) === bStr) {
    return na - nb;
  }
  return aStr.localeCompare(bStr, undefined, { numeric: true, sensitivity: "base" });
}

/**
 * Suggests the next sequential grade level (numeric_value) for a new class,
 * ignoring sentinel classes such as "Examinee" (numeric_value >= 99 or 999).
 */
export function suggestNextGradeLevel(
  classes: Array<{ name: string; numeric_value?: number | null }>
): number {
  let maxGrade = 0;
  for (const cls of classes) {
    const trimmed = (cls.name ?? "").trim().toLowerCase();
    const nv = typeof cls.numeric_value === "number" ? cls.numeric_value : Number.NaN;
    if (trimmed === "examinee" || (Number.isFinite(nv) && nv >= 99)) {
      continue;
    }
    if (Number.isFinite(nv) && nv > maxGrade) {
      maxGrade = nv;
    }
  }
  return maxGrade + 1;
}
