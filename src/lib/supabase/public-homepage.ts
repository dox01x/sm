import { createAdminClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  deleteEdgeCache,
  readEdgeCache,
  writeEdgeCache,
} from "@/lib/cache/edge-cache";

export interface PublicGradeScaleRow {
  grade: string;
  min_marks: number;
  max_marks: number;
  grade_point: number;
  marks_category: number;
}

export interface PublicHomepageReferenceData {
  gradingScale: PublicGradeScaleRow[];
  workingDays: string[];
}

const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes
const EDGE_CACHE_KEY = "public_homepage_ref_v1";
const EDGE_CACHE_TTL_SECONDS = 300;
let cachedRefData: {
  data: PublicHomepageReferenceData;
  expiresAt: number;
} | null = null;
let inFlightRefData: Promise<PublicHomepageReferenceData> | null = null;
let homepageCacheGeneration = 0;

export function invalidatePublicHomepageCache(): void {
  homepageCacheGeneration += 1;
  cachedRefData = null;
  inFlightRefData = null;
  void deleteEdgeCache(EDGE_CACHE_KEY);
}

function normalizeGradingRules(rows: unknown): PublicGradeScaleRow[] {
  if (!Array.isArray(rows) || rows.length === 0) return [];

  const parsed: PublicGradeScaleRow[] = [];
  for (const row of rows) {
    if (!row || typeof row !== "object") continue;
    const r = row as Record<string, unknown>;
    const grade = typeof r.grade === "string" ? r.grade.trim() : "";
    const minMarks = Number(r.min_marks);
    const maxMarks = Number(r.max_marks);
    const gradePoint = Number(r.grade_point);
    const marksCategory = Number(r.marks_category);
    if (
      !grade ||
      !Number.isFinite(minMarks) ||
      !Number.isFinite(maxMarks) ||
      !Number.isFinite(gradePoint)
    ) {
      continue;
    }
    parsed.push({
      grade,
      min_marks: minMarks,
      max_marks: maxMarks,
      grade_point: gradePoint,
      marks_category: Number.isFinite(marksCategory) ? marksCategory : 100,
    });
  }

  if (parsed.length === 0) return [];

  // Prefer the standard 100-marks percentage scale; otherwise pick the highest category configured in DB.
  const has100 = parsed.some((r) => r.marks_category === 100);
  const targetCategory = has100
    ? 100
    : Math.max(...parsed.map((r) => r.marks_category));

  const filtered = parsed
    .filter((r) => r.marks_category === targetCategory)
    .sort((a, b) => b.min_marks - a.min_marks || b.max_marks - a.max_marks);

  const seen = new Set<string>();
  const deduped: PublicGradeScaleRow[] = [];
  for (const row of filtered) {
    const key = `${row.grade}|${row.min_marks}|${row.max_marks}`;
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(row);
  }
  return deduped;
}

const CANONICAL_WEEK_ORDER = [
  "Saturday",
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
] as const;

const CANONICAL_WEEK_MAP = new Map<string, string>(
  CANONICAL_WEEK_ORDER.map((day) => [day.toLowerCase(), day])
);

const CANONICAL_WEEK_RANK = new Map<string, number>(
  CANONICAL_WEEK_ORDER.map((day, idx) => [day.toLowerCase(), idx])
);

function normalizeWorkingDays(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const deduped: string[] = [];

  for (const item of raw) {
    if (typeof item !== "string") continue;
    const cleaned = item.trim();
    if (!cleaned) continue;
    const lower = cleaned.toLowerCase();
    if (seen.has(lower)) continue;
    seen.add(lower);
    deduped.push(CANONICAL_WEEK_MAP.get(lower) ?? cleaned);
  }

  return deduped.sort((a, b) => {
    const rankA = CANONICAL_WEEK_RANK.get(a.toLowerCase());
    const rankB = CANONICAL_WEEK_RANK.get(b.toLowerCase());
    if (rankA !== undefined && rankB !== undefined) return rankA - rankB;
    if (rankA !== undefined) return -1;
    if (rankB !== undefined) return 1;
    return 0;
  });
}

/**
 * Fetches live non-PII academic reference data for the public homepage
 * directly from Supabase (`grading_rules` and `routine_settings`).
 * Never fabricates fallback rows if tables are empty.
 */
export async function getPublicHomepageReferenceData(options?: {
  bypassCache?: boolean;
}): Promise<PublicHomepageReferenceData> {
  if (!options?.bypassCache && cachedRefData && Date.now() < cachedRefData.expiresAt) {
    return cachedRefData.data;
  }

  if (!options?.bypassCache && inFlightRefData) {
    return inFlightRefData;
  }

  const runLookup = async (): Promise<PublicHomepageReferenceData> => {
    if (!options?.bypassCache) {
      const edgeHit =
        await readEdgeCache<PublicHomepageReferenceData>(EDGE_CACHE_KEY);
      if (
        edgeHit &&
        Array.isArray(edgeHit.gradingScale) &&
        Array.isArray(edgeHit.workingDays)
      ) {
        cachedRefData = { data: edgeHit, expiresAt: Date.now() + CACHE_TTL_MS };
        return edgeHit;
      }
    }

    const queryWithClient = async (
      client: ReturnType<typeof createAdminClient> | Awaited<ReturnType<typeof createServerSupabaseClient>>
    ): Promise<{ data: PublicHomepageReferenceData; cacheable: boolean } | null> => {
      const [gradingRes, routineRes] = await Promise.all([
        client
          .from("grading_rules")
          .select("grade, min_marks, max_marks, grade_point, marks_category")
          .order("min_marks", { ascending: false }),
        client
          .from("routine_settings")
          .select("working_days")
          .order("created_at", { ascending: true })
          .limit(1)
          .maybeSingle(),
      ]);

      if (gradingRes.error && routineRes.error) {
        return null;
      }

      const gradingScale = gradingRes.error
        ? []
        : normalizeGradingRules(gradingRes.data);
      const workingDays = routineRes.error
        ? []
        : normalizeWorkingDays(
            (routineRes.data as { working_days?: unknown } | null)?.working_days
          );

      return {
        data: { gradingScale, workingDays },
        cacheable: !gradingRes.error && !routineRes.error,
      };
    };

    const generationAtStart = homepageCacheGeneration;
    const commitCache = (value: PublicHomepageReferenceData, writeEdge: boolean) => {
      if (homepageCacheGeneration !== generationAtStart) return;
      cachedRefData = { data: value, expiresAt: Date.now() + CACHE_TTL_MS };
      if (writeEdge) {
        writeEdgeCache(EDGE_CACHE_KEY, value, EDGE_CACHE_TTL_SECONDS);
      }
    };

    try {
      if (process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY) {
        const admin = createAdminClient();
        const result = await queryWithClient(admin);
        if (result) {
          if (result.cacheable) {
            commitCache(result.data, true);
          }
          return result.data;
        }
      }
    } catch (err) {
      console.warn("[PublicHomepage] admin lookup fallback:", err);
    }

    try {
      const supabase = await createServerSupabaseClient();
      const result = await queryWithClient(supabase);
      if (result) {
        if (result.cacheable) {
          commitCache(result.data, true);
        }
        return result.data;
      }
    } catch {
      // Return empty arrays when DB is unreachable rather than fabricated data
    }

    return cachedRefData?.data ?? { gradingScale: [], workingDays: [] };
  };

  if (options?.bypassCache) {
    return runLookup();
  }

  const lookupPromise = runLookup().finally(() => {
    if (inFlightRefData === lookupPromise) {
      inFlightRefData = null;
    }
  });
  inFlightRefData = lookupPromise;
  return lookupPromise;
}
