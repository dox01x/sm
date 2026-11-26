import { NextRequest, NextResponse } from "next/server";
import type { PostgrestError } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { fetchAllPages } from "@/lib/supabase/fetch-all";
import { filterDisplayClasses } from "@/lib/class-normalization";
import { checkDistributedRateLimit, extractClientIp } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

interface ClassRow {
  id: string;
  name: string;
  numeric_value: number | null;
}

interface StudentClassRow {
  class_id: string;
}

interface PortalClassRpcRow {
  id: string;
  name: string;
  numeric_value: number | null;
  student_count: number | string;
}

/**
 * Public non-PII class list for the Student/Guardian Portal sign-in dropdown.
 * Suppresses unpopulated duplicate seeded classes when a populated grade class exists.
 */
export async function GET(request: NextRequest) {
  try {
    const reqHeaders = (request as NextRequest | undefined)?.headers;
    if (reqHeaders) {
      const ip = extractClientIp(reqHeaders);
      const rateLimit = await checkDistributedRateLimit({
        key: `portal_classes:ip:${ip}`,
        maxAttempts: 60,
        windowSeconds: 60,
      });
      if (!rateLimit.allowed) {
        return NextResponse.json(
          { error: "Too many requests. Please try again later." },
          {
            status: 429,
            headers: { "Retry-After": String(rateLimit.retryAfter || 60) },
          }
        );
      }
    }

    const client =
      process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY
        ? createAdminClient()
        : await createServerSupabaseClient();

    let rawClasses: ClassRow[] | null = null;
    const countMap = new Map<string, number>();

    try {
      const { data: rpcData, error: rpcError } = await client.rpc(
        "get_active_portal_classes"
      );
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
            .range(from, to) as unknown as PromiseLike<{
              data: StudentClassRow[] | null;
              error: PostgrestError | null;
            }>
        ),
      ]);

      if (classesRes.error) {
        console.error("GET /api/portal/classes failed:", classesRes.error);
        return NextResponse.json({ error: "Failed to load classes" }, { status: 500 });
      }

      rawClasses = (classesRes.data ?? []) as ClassRow[];
      for (const row of studentsRes.data ?? []) {
        if (row.class_id) {
          countMap.set(row.class_id, (countMap.get(row.class_id) ?? 0) + 1);
        }
      }
    }

    const classes = filterDisplayClasses(rawClasses, countMap);
    const activeOnly = classes.filter((c) => (countMap.get(c.id) ?? 0) > 0);
    const result = activeOnly.length > 0 ? activeOnly : classes;

    return NextResponse.json(
      { classes: result },
      {
        headers: {
          "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600",
        },
      }
    );
  } catch (err) {
    console.error("GET /api/portal/classes error:", err);
    return NextResponse.json({ error: "Failed to load classes" }, { status: 500 });
  }
}
