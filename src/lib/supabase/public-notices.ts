import { createAdminClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export interface PublicNoticeItem {
  id: string;
  title: string;
  content: string;
  audience: string;
  priority: string;
  created_at: string;
}

const BENGALI_SCRIPT_REGEX = /[\u0980-\u09FF]/;
const CACHE_TTL_MS = 2 * 60 * 1000; // 2 minutes
let cachedNotices: {
  data: PublicNoticeItem[];
  queryLimit: number;
  expiresAt: number;
} | null = null;

export function invalidatePublicNoticesCache(): void {
  cachedNotices = null;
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

  const queryLimit = Math.max(limit * 2, 60);

  const mapRows = (rows: Array<Record<string, unknown>>): PublicNoticeItem[] =>
    rows
      .map((row) => ({
        id: String(row.id),
        title: String(row.title ?? ""),
        content: String(row.content ?? ""),
        audience: String(row.audience ?? "all"),
        priority: String(row.priority ?? "normal"),
        created_at: String(row.created_at ?? ""),
      }))
      .filter(
        (item) =>
          !BENGALI_SCRIPT_REGEX.test(item.title) &&
          !BENGALI_SCRIPT_REGEX.test(item.content)
      );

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
        cachedNotices = {
          data: normalized,
          queryLimit,
          expiresAt: Date.now() + CACHE_TTL_MS,
        };
        return normalized.slice(0, limit);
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
      return cachedNotices?.data.slice(0, limit) ?? [];
    }

    const normalized = mapRows(data as Array<Record<string, unknown>>);
    cachedNotices = {
      data: normalized,
      queryLimit,
      expiresAt: Date.now() + CACHE_TTL_MS,
    };
    return normalized.slice(0, limit);
  } catch {
    return cachedNotices?.data.slice(0, limit) ?? [];
  }
}
