import type { PostgrestError } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { fetchAllPages } from "@/lib/supabase/fetch-all";
import {
  deleteEdgeCache,
  readEdgeCache,
  writeEdgeCache,
} from "@/lib/cache/edge-cache";
import { filterDisplayClasses } from "@/lib/class-normalization";

export interface PortalClassOption {
  id: string;
  name: string;
  numeric_value: number | null;
}

interface PortalClassRpcRow {
  id: string;
  name: string;
  numeric_value: number | null;
  student_count: number | string;
}

interface StudentClassRow {
  class_id: string;
}

const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes
const EDGE_CACHE_KEY = "portal_classes_v1";
const EDGE_CACHE_TTL_SECONDS = 300;
let cachedClasses: { data: PortalClassOption[]; expiresAt: number } | null = null;

export function invalidatePortalClassesCache(): void {
  cachedClasses = null;
  deleteEdgeCache(EDGE_CACHE_KEY);
}

/**
 * Fetches active non-PII class options for the Student & Guardian Portal dropdown.
 * Cached in-isolate for 5 minutes to eliminate redundant DB queries and client loading spinners.
 */
export async function getPortalClasses(options?: {
  bypassCache?: boolean;
}): Promise<PortalClassOption[]> {
  if (!options?.bypassCache && cachedClasses && Date.now() < cachedClasses.expiresAt) {
    return cachedClasses.data;
  }

  if (!options?.bypassCache) {
    const edgeHit = await readEdgeCache<PortalClassOption[]>(EDGE_CACHE_KEY);
    if (Array.isArray(edgeHit) && edgeHit.length > 0) {
      cachedClasses = { data: edgeHit, expiresAt: Date.now() + CACHE_TTL_MS };
      return edgeHit;
    }
  }

  let client;
  if (process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY) {
    client = createAdminClient();
  } else if (process.env.NODE_ENV === "production") {
    console.error("[PortalClasses] SUPABASE_SERVICE_ROLE_KEY is missing in production.");
    return cachedClasses?.data ?? [];
  } else {
    client = await createServerSupabaseClient();
  }

  let rawClasses: PortalClassOption[] | null = null;
  const countMap = new Map<string, number>();

  try {
    const { data: rpcData, error: rpcError } = await client.rpc("get_active_portal_classes");
    if (!rpcError && Array.isArray(rpcData)) {
      const rows = rpcData as PortalClassRpcRow[];
      rawClasses = rows.map((row) => {
        const count = Number(row.student_count ?? 0);
        if (count > 0) {
          countMap.set(row.id, count);
        }
        return {
          id: row.id,
          name: row.name,
          numeric_value: row.numeric_value ?? null,
        };
      });
    }
  } catch {
    // Fallback to direct table queries when RPC is unavailable (e.g. test mocks).
  }

  if (!rawClasses) {
    const [classesRes, studentsRes] = await Promise.all([
      client
        .from("classes")
        .select("id, name, numeric_value")
        .order("numeric_value", { ascending: true }),
      fetchAllPages<StudentClassRow>((from, to) =>
        client
          .from("students")
          .select("class_id")
          .order("id", { ascending: true })
          .range(from, to) as unknown as PromiseLike<{
            data: StudentClassRow[] | null;
            error: PostgrestError | null;
          }>
      ),
    ]);

    if (classesRes.error) {
      throw classesRes.error;
    }

    rawClasses = (classesRes.data ?? []) as PortalClassOption[];
    for (const row of studentsRes.data ?? []) {
      if (row.class_id) {
        countMap.set(row.class_id, (countMap.get(row.class_id) ?? 0) + 1);
      }
    }
  }

  const classes = filterDisplayClasses(rawClasses, countMap);
  const activeOnly = classes.filter((c) => (countMap.get(c.id) ?? 0) > 0);
  const result = activeOnly.length > 0 ? activeOnly : classes;

  cachedClasses = { data: result, expiresAt: Date.now() + CACHE_TTL_MS };
  writeEdgeCache(EDGE_CACHE_KEY, result, EDGE_CACHE_TTL_SECONDS);
  return result;
}
