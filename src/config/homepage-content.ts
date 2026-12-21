/**
 * Database-backed Homepage About Section Configuration
 *
 * Stored in `public.school_info.homepage_content` (JSONB) and edited from
 * Settings -> Homepage. All other homepage data comes directly from existing
 * tables (`school_info`, `notices`, `grading_rules`, `routine_settings`).
 */

export interface HomepagePrincipleItem {
  title: string;
  text: string;
}

export interface HomepageContentConfig {
  about_heading: string;
  about_paragraphs: string[];
  principles: HomepagePrincipleItem[];
  branches_heading: string;
  branches: string[];
}

export const EMPTY_HOMEPAGE_CONTENT: HomepageContentConfig = {
  about_heading: "",
  about_paragraphs: [],
  principles: [],
  branches_heading: "",
  branches: [],
};

function asCleanString(value: unknown, maxLen = 1000): string {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, maxLen);
}

function asStringArray(value: unknown, maxItems = 16, maxLen = 1000): string[] {
  if (!Array.isArray(value)) return [];
  const result: string[] = [];
  for (const item of value) {
    if (result.length >= maxItems) break;
    const cleaned = asCleanString(item, maxLen);
    if (cleaned) result.push(cleaned);
  }
  return result;
}

function asPrincipleArray(
  value: unknown,
  maxItems = 12
): HomepagePrincipleItem[] {
  if (!Array.isArray(value)) return [];
  const result: HomepagePrincipleItem[] = [];
  for (const item of value) {
    if (result.length >= maxItems) break;
    if (!item || typeof item !== "object") continue;
    const record = item as Record<string, unknown>;
    const title = asCleanString(record.title, 160);
    const text = asCleanString(record.text, 600);
    if (title || text) {
      result.push({ title, text });
    }
  }
  return result;
}

/**
 * Normalizes raw JSONB `school_info.homepage_content` into a clean, type-safe
 * About-section object with zero hardcoded institution strings.
 */
export function normalizeHomepageContent(
  raw: unknown
): HomepageContentConfig {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ...EMPTY_HOMEPAGE_CONTENT };
  }
  const obj = raw as Record<string, unknown>;
  return {
    about_heading: asCleanString(obj.about_heading, 200),
    about_paragraphs: asStringArray(obj.about_paragraphs, 8, 1000),
    principles: asPrincipleArray(obj.principles, 12),
    branches_heading: asCleanString(obj.branches_heading, 160),
    branches: asStringArray(obj.branches, 16, 200),
  };
}

/**
 * Replaces `{institution_name}`, `{location}`, `{established_year}`, and
 * `{academic_year}` placeholders using live values from `school_info`.
 * Safely strips unfilled placeholders so raw `{token}` strings never leak to users.
 */
export function interpolateHomepageCopy(
  template: string,
  vars: {
    institutionName?: string;
    location?: string;
    establishedYear?: string;
    academicYear?: string;
  }
): string {
  const inst = vars.institutionName?.trim() || "";
  const loc = vars.location?.trim() || "";
  const est = vars.establishedYear?.trim() || "";
  const year = vars.academicYear?.trim() || "";

  let out = template;

  if (inst) {
    out = out.replace(/\{institution_name\}/gi, () => inst);
  } else {
    out = out.replace(/\s*\{institution_name\}\s*/gi, " ");
  }

  if (loc) {
    out = out.replace(/\{location\}/gi, () => loc);
  } else {
    out = out.replace(/\s*\b(?:in|at)\s+\{location\}/gi, "");
    out = out.replace(/\bServing\s+\{location\}/gi, "Serving students");
    out = out.replace(/\s*\{location\}\s*/gi, " ");
  }

  if (est) {
    out = out.replace(/\{established_year\}/gi, () => est);
  } else {
    out = out.replace(/\s*\bsince\s+\{established_year\}/gi, "");
    out = out.replace(/\s*\{established_year\}\s*/gi, " ");
  }

  if (year) {
    out = out.replace(/\{academic_year\}/gi, () => year);
  } else {
    out = out.replace(/\s*\{academic_year\}\s*/gi, " ");
  }

  return out
    .replace(/\s+([,.;:!?])/g, "$1")
    .replace(/([,.;:])\1+/g, "$1")
    .replace(/\s{2,}/g, " ")
    .trim();
}

const WEEK_ORDER = [
  "Saturday",
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
] as const;

/**
 * Formats an office-days label directly from `routine_settings.working_days`,
 * e.g. `["Saturday",...,"Thursday"]` -> `"Saturday to Thursday (Closed Friday)"`.
 * Handles unsorted, wrap-around (e.g. Mon–Fri), and non-contiguous schedules safely.
 */
export function formatOfficeDaysFromWorkingDays(days: string[]): string {
  const cleaned = days.map((d) => d.trim()).filter(Boolean);
  if (cleaned.length === 0) return "";

  const openSet = new Set(cleaned.map((d) => d.toLowerCase()));
  const openIndices: number[] = [];
  const closedDays: string[] = [];

  for (let i = 0; i < WEEK_ORDER.length; i++) {
    const canonical = WEEK_ORDER[i];
    if (openSet.has(canonical.toLowerCase())) {
      openIndices.push(i);
    } else {
      closedDays.push(canonical);
    }
  }

  // Fallback if custom non-standard day labels were stored
  if (openIndices.length === 0) {
    return cleaned.join(", ");
  }

  if (openIndices.length === 1) {
    return WEEK_ORDER[openIndices[0]];
  }

  if (openIndices.length === WEEK_ORDER.length) {
    return "Open daily (7 days a week)";
  }

  // Check if open days form a single contiguous run on the 7-day cycle
  const isLinearContiguous = openIndices.every(
    (idx, pos) => pos === 0 || idx === openIndices[pos - 1] + 1
  );

  let rangeStartIdx: number | null = null;
  let rangeEndIdx: number | null = null;

  if (isLinearContiguous) {
    rangeStartIdx = openIndices[0];
    rangeEndIdx = openIndices[openIndices.length - 1];
  } else {
    // Check circular wrap-around (e.g. Monday..Friday where Saturday & Sunday are closed)
    let gapCount = 0;
    let gapAfterPos = -1;
    for (let pos = 0; pos < openIndices.length; pos++) {
      const curr = openIndices[pos];
      const next = openIndices[(pos + 1) % openIndices.length];
      const step = (next - curr + WEEK_ORDER.length) % WEEK_ORDER.length;
      if (step > 1) {
        gapCount++;
        gapAfterPos = pos;
      }
    }
    if (gapCount === 1) {
      rangeStartIdx = openIndices[(gapAfterPos + 1) % openIndices.length];
      rangeEndIdx = openIndices[gapAfterPos];
    }
  }

  const baseLabel =
    rangeStartIdx !== null && rangeEndIdx !== null
      ? `${WEEK_ORDER[rangeStartIdx]} to ${WEEK_ORDER[rangeEndIdx]}`
      : openIndices.map((idx) => WEEK_ORDER[idx]).join(", ");

  if (closedDays.length > 0 && closedDays.length <= 2) {
    return `${baseLabel} (Closed ${closedDays.join(", ")})`;
  }
  return baseLabel;
}
