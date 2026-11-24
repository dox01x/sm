import { NextResponse } from "next/server";
import type { PostgrestError } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { fetchAllPages } from "@/lib/supabase/fetch-all";
import { filterDisplayClasses } from "@/lib/class-normalization";

export const dynamic = "force-dynamic";

interface ClassRow {
  id: string;
  name: string;
  numeric_value: number | null;
}

interface StudentClassRow {
  class_id: string;
}

/**
 * Public non-PII class list for the Student/Guardian Portal sign-in dropdown.
 * Suppresses unpopulated duplicate seeded classes when a populated grade class exists.
 */
export async function GET() {
  try {
    const client =
      process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY
        ? createAdminClient()
        : await createServerSupabaseClient();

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

    const countMap = new Map<string, number>();
    for (const row of studentsRes.data ?? []) {
      if (row.class_id) {
        countMap.set(row.class_id, (countMap.get(row.class_id) ?? 0) + 1);
      }
    }

    const classes = filterDisplayClasses((classesRes.data ?? []) as ClassRow[], countMap);
    const activeOnly = classes.filter((c) => (countMap.get(c.id) ?? 0) > 0);
    const result = activeOnly.length > 0 ? activeOnly : classes;

    return NextResponse.json({ classes: result });
  } catch (err) {
    console.error("GET /api/portal/classes error:", err);
    return NextResponse.json({ error: "Failed to load classes" }, { status: 500 });
  }
}
