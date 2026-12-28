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

const EDGE_CACHE_KEY = "public_notices_v1";
const EDGE_CACHE_TTL_SECONDS = 300;
let inFlightNotices: {
  promise: Promise<PublicNoticeItem[]>;
  queryLimit: number;
} | null = null;
let noticesCacheGeneration = 0;

function hasEdgeCacheRuntime(): boolean {
  return typeof caches !== "undefined";
}

export async function invalidatePublicNoticesCache(): Promise<void> {
  noticesCacheGeneration += 1;
  inFlightNotices = null;
  await deleteEdgeCache(EDGE_CACHE_KEY);
}

/**
 * Safely retrieves published public notices (audience: all, parents, students)
 * for unauthenticated institutional landing pages.
 *
 * Avoids long-lived module-level memory caching so mutations in separately
 * bundled Next.js Route Handlers immediately reflect on RSC pages.
 */
export async function getPublicNotices(limit = 5): Promise<PublicNoticeItem[]> {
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
    const commitEdgeCache = (rows: PublicNoticeItem[], resolvedLimit: number) => {
      if (noticesCacheGeneration !== generationAtStart) return;
      if (hasEdgeCacheRuntime()) {
        writeEdgeCache(
          EDGE_CACHE_KEY,
          { data: rows, queryLimit: resolvedLimit },
          EDGE_CACHE_TTL_SECONDS
        );
      }
    };

    if (hasEdgeCacheRuntime()) {
      const edgeHit = await readEdgeCache<{
        data: PublicNoticeItem[];
        queryLimit: number;
      }>(EDGE_CACHE_KEY);
      if (edgeHit && Array.isArray(edgeHit.data) && limit <= edgeHit.queryLimit) {
        return edgeHit.data;
      }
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
          commitEdgeCache(normalized, queryLimit);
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
        return [];
      }

      const normalized = mapRows(data as Array<Record<string, unknown>>);
      commitEdgeCache(normalized, queryLimit);
      return normalized;
    } catch {
      return [];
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
