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

const CACHE_TTL_MS = 2 * 60 * 1000; // 2 minutes
let cachedNotices: { data: PublicNoticeItem[]; expiresAt: number } | null = null;

export function invalidatePublicNoticesCache(): void {
  cachedNotices = null;
}

/**
 * Safely retrieves published public notices (audience: all, parents, students)
 * for unauthenticated institutional landing pages.
 */
export async function getPublicNotices(limit = 5): Promise<PublicNoticeItem[]> {
  if (cachedNotices && Date.now() < cachedNotices.expiresAt) {
    return cachedNotices.data.slice(0, limit);
  }

  try {
    let client;
    if (process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY) {
      client = createAdminClient();
    } else if (process.env.NODE_ENV === "production") {
      return cachedNotices?.data.slice(0, limit) ?? [];
    } else {
      client = await createServerSupabaseClient();
    }

    const { data, error } = await client
      .from("notices")
      .select("id, title, content, audience, priority, created_at")
      .eq("is_published", true)
      .in("audience", ["all", "parents", "students"])
      .order("created_at", { ascending: false })
      .limit(Math.max(limit, 10));

    if (error || !Array.isArray(data)) {
      return cachedNotices?.data.slice(0, limit) ?? [];
    }

    const normalized: PublicNoticeItem[] = data.map((row) => ({
      id: String(row.id),
      title: String(row.title ?? ""),
      content: String(row.content ?? ""),
      audience: String(row.audience ?? "all"),
      priority: String(row.priority ?? "normal"),
      created_at: String(row.created_at ?? ""),
    }));

    cachedNotices = { data: normalized, expiresAt: Date.now() + CACHE_TTL_MS };
    return normalized.slice(0, limit);
  } catch {
    return cachedNotices?.data.slice(0, limit) ?? [];
  }
}
