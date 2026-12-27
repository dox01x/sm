import { createAdminClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  deleteEdgeCache,
  readEdgeCache,
  writeEdgeCache,
} from "@/lib/cache/edge-cache";

export interface PublicNoticeItem {
  id: string;
  title: string;
  content: string;
  audience: string;
  priority: string;
  created_at: string;
}

const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes
const EDGE_CACHE_KEY = "public_notices_v1";
const EDGE_CACHE_TTL_SECONDS = 300;
let cachedNotices: {
  data: PublicNoticeItem[];
  queryLimit: number;
  expiresAt: number;
} | null = null;
let inFlightNotices: {
  promise: Promise<PublicNoticeItem[]>;
  queryLimit: number;
} | null = null;
let noticesCacheGeneration = 0;

export function invalidatePublicNoticesCache(): void {
  noticesCacheGeneration += 1;
  cachedNotices = null;
  inFlightNotices = null;
  void deleteEdgeCache(EDGE_CACHE_KEY);
}

/**
 * Safely retrieves published public notices (audience: all, parents, students)
 * for unauthenticated institutional landing pages.
 */
export async function getPublicNotices(limit = 5): Promise<PublicNoticeItem[]> {
  if (
    cachedNotices &&
    Date.now() < cachedNotices.expiresAt &&
    limit <= cachedNotices.queryLimit
  ) {
    return cachedNotices.data.slice(0, limit);
  }

  if (inFlightNotices && limit <= inFlightNotices.queryLimit) {
    const items = await inFlightNotices.promise;
    return items.slice(0, limit);
  }

  const queryLimit = Math.max(limit * 2, 60);

  const mapRows = (rows: Array<Record<string, unknown>>): PublicNoticeItem[] =>
    rows.map((row) => ({
      id: String(row.id),
      title: String(row.title ?? ""),
      content: String(row.content ?? ""),
      audience: String(row.audience ?? "all"),
      priority: String(row.priority ?? "normal"),
      created_at: String(row.created_at ?? ""),
    }));

  const generationAtStart = noticesCacheGeneration;

  const runLookup = async (): Promise<PublicNoticeItem[]> => {
    const commitCache = (
      rows: PublicNoticeItem[],
      resolvedLimit: number,
      writeEdge: boolean
    ) => {
      if (noticesCacheGeneration !== generationAtStart) return;
      cachedNotices = {
        data: rows,
        queryLimit: resolvedLimit,
        expiresAt: Date.now() + CACHE_TTL_MS,
      };
      if (writeEdge) {
        writeEdgeCache(
          EDGE_CACHE_KEY,
          { data: rows, queryLimit: resolvedLimit },
          EDGE_CACHE_TTL_SECONDS
        );
      }
    };

    const edgeHit = await readEdgeCache<{
      data: PublicNoticeItem[];
      queryLimit: number;
    }>(EDGE_CACHE_KEY);
    if (edgeHit && Array.isArray(edgeHit.data) && limit <= edgeHit.queryLimit) {
      commitCache(edgeHit.data, edgeHit.queryLimit, false);
      return edgeHit.data;
    }

    try {
      if (process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY) {
        const admin = createAdminClient();
        const { data, error } = await admin
          .from("notices")
          .select("id, title, content, audience, priority, created_at")
          .eq("is_published", true)
          .in("audience", ["all", "parents", "students"])
          .order("created_at", { ascending: false })
          .limit(queryLimit);

        if (!error && Array.isArray(data)) {
          const normalized = mapRows(data as Array<Record<string, unknown>>);
          commitCache(normalized, queryLimit, true);
          return normalized;
        }
      }
    } catch (err) {
      console.warn("[PublicNotices] admin lookup fallback:", err);
    }

    try {
      const supabase = await createServerSupabaseClient();
      const { data, error } = await supabase
        .from("notices")
        .select("id, title, content, audience, priority, created_at")
        .eq("is_published", true)
        .in("audience", ["all", "parents", "students"])
        .order("created_at", { ascending: false })
        .limit(queryLimit);

      if (error || !Array.isArray(data)) {
        return cachedNotices?.data ?? [];
      }

      const normalized = mapRows(data as Array<Record<string, unknown>>);
      commitCache(normalized, queryLimit, true);
      return normalized;
    } catch {
      return cachedNotices?.data ?? [];
    }
  };

  const promise = runLookup().finally(() => {
    if (inFlightNotices?.promise === promise) {
      inFlightNotices = null;
    }
  });
  inFlightNotices = { promise, queryLimit };

  const items = await promise;
  return items.slice(0, limit);
}
