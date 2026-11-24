import { NextResponse } from "next/server";
import type { PostgrestError } from "@supabase/supabase-js";
import { getAssignedClasses, requireRole, sanitizeApiError } from "@/lib/api-auth";
import { fetchAllPages } from "@/lib/supabase/fetch-all";
import { STUDENT_COLUMNS } from "@/lib/supabase/select-columns";
import { formatZodError, paginationQuerySchema } from "@/lib/schemas/api";
import { isUuid } from "@/lib/validation";

export const dynamic = "force-dynamic";

interface StudentListRow {
  roll?: string | number | null;
  [key: string]: unknown;
}

function sortByRoll<T extends { roll?: string | number | null }>(rows: T[]): T[] {
  return rows.slice().sort((a, b) => {
    const rA = parseInt(String(a.roll || "").replace(/\D/g, ""), 10);
    const rB = parseInt(String(b.roll || "").replace(/\D/g, ""), 10);
    if (!isNaN(rA) && !isNaN(rB) && rA !== rB) {
      return rA - rB;
    }
    return String(a.roll || "").localeCompare(String(b.roll || ""), undefined, { numeric: true });
  });
}

export async function GET(request: Request) {
  try {
    const auth = await requireRole(["super_admin", "admin", "class_teacher"]);
    if (auth instanceof NextResponse) return auth;
    const { supabase, user, role } = auth;

    const { searchParams } = new URL(request.url);
    const rawClassId = searchParams.get("class_id");
    const rawSectionId = searchParams.get("section_id");
    const pageParam = searchParams.get("page");
    const limitParam = searchParams.get("limit");

    // Treat "_all" / "all" as no filter
    const classId =
      rawClassId && rawClassId !== "_all" && rawClassId !== "all" ? rawClassId : null;
    const sectionId =
      rawSectionId && rawSectionId !== "_all" && rawSectionId !== "all" ? rawSectionId : null;

    if (classId && !isUuid(classId)) {
      return NextResponse.json({ error: "Invalid class_id" }, { status: 400 });
    }
    if (sectionId && !isUuid(sectionId)) {
      return NextResponse.json({ error: "Invalid section_id" }, { status: 400 });
    }

    const usePagination = pageParam !== null || limitParam !== null;
    let page = 1;
    let limit = 50;
    if (usePagination) {
      const parsedPage = paginationQuerySchema.safeParse({
        page: pageParam ?? undefined,
        limit: limitParam ?? undefined,
      });
      if (!parsedPage.success) {
        return NextResponse.json({ error: formatZodError(parsedPage.error) }, { status: 400 });
      }
      page = parsedPage.data.page ?? 1;
      limit = parsedPage.data.limit ?? 50;
    }

    let assignedPairSet: Set<string> | null = null;
    let assignedClassIds: string[] | null = null;
    let assignedSectionIds: string[] | null = null;
    if (role === "class_teacher") {
      const { data: assigned, error: assignErr } = await getAssignedClasses(supabase, user.id);
      if (assignErr) {
        return NextResponse.json(
          { error: sanitizeApiError(assignErr, "Failed to verify class teacher permissions") },
          { status: 500 }
        );
      }

      if (assigned.length === 0) {
        return NextResponse.json(
          usePagination
            ? { data: [], pagination: { page, limit, total: 0, totalPages: 1 } }
            : { data: [] }
        );
      }

      if (classId) {
        const matchesFilter = sectionId
          ? assigned.some((a) => a.class_id === classId && a.section_id === sectionId)
          : assigned.some((a) => a.class_id === classId);
        if (!matchesFilter) {
          return NextResponse.json({ error: "Forbidden: Class or section is not assigned to you" }, { status: 403 });
        }
      }

      const relevant = assigned.filter((a) => (!classId || a.class_id === classId) && (!sectionId || a.section_id === sectionId));
      if (relevant.length === 0) {
        return NextResponse.json(
          usePagination
            ? { data: [], pagination: { page, limit, total: 0, totalPages: 1 } }
            : { data: [] }
        );
      }
      assignedPairSet = new Set(relevant.map((a) => `${a.class_id}:${a.section_id}`));
      assignedClassIds = Array.from(new Set(relevant.map((a) => a.class_id)));
      assignedSectionIds = Array.from(new Set(relevant.map((a) => a.section_id)));
    }

    const studentSelect = `${STUDENT_COLUMNS}, classes(id, name), sections(id, name)`;

    if (usePagination) {
      const from = (page - 1) * limit;
      const to = from + limit - 1;

      let query = supabase
        .from("students")
        .select(studentSelect, { count: "exact" })
        .order("roll", { ascending: true })
        .range(from, to);

      if (assignedClassIds) query = query.in("class_id", assignedClassIds);
      if (assignedSectionIds) query = query.in("section_id", assignedSectionIds);
      if (classId) query = query.eq("class_id", classId);
      if (sectionId) query = query.eq("section_id", sectionId);

      const { data, error, count } = await query;
      if (error) {
        return NextResponse.json(
          { error: sanitizeApiError(error, "Failed to load students") },
          { status: 500 }
        );
      }

      const rawRows = (data || []) as unknown as StudentListRow[];
      const scopedRows = assignedPairSet
        ? rawRows.filter((r) => assignedPairSet.has(`${String(r.class_id ?? "")}:${String(r.section_id ?? "")}`))
        : rawRows;
      const sortedData = sortByRoll(scopedRows);
      const total = assignedPairSet ? sortedData.length : (count ?? sortedData.length);

      return NextResponse.json({
        data: sortedData,
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / limit)),
        },
      });
    }

    // Full fetch with pagination helper to prevent silent 1,000-row truncation
    const { data, error } = await fetchAllPages<StudentListRow>((from, to) => {
      let query = supabase
        .from("students")
        .select(studentSelect)
        .order("roll", { ascending: true })
        .range(from, to);

      if (assignedClassIds) query = query.in("class_id", assignedClassIds);
      if (assignedSectionIds) query = query.in("section_id", assignedSectionIds);
      if (classId) query = query.eq("class_id", classId);
      if (sectionId) query = query.eq("section_id", sectionId);

      return query as unknown as PromiseLike<{
        data: StudentListRow[] | null;
        error: PostgrestError | null;
      }>;
    });

    if (error) {
      return NextResponse.json(
        { error: sanitizeApiError(error, "Failed to load students") },
        { status: 500 }
      );
    }

    const rawRows = data || [];
    const scopedRows = assignedPairSet
      ? rawRows.filter((r) => assignedPairSet.has(`${String(r.class_id ?? "")}:${String(r.section_id ?? "")}`))
      : rawRows;
    const sortedData = sortByRoll(scopedRows);
    return NextResponse.json({ data: sortedData });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: sanitizeApiError(err, "Internal Server Error") },
      { status: 500 }
    );
  }
}
