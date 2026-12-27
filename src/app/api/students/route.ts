import { NextResponse } from "next/server";
import type { PostgrestError } from "@supabase/supabase-js";
import { getAssignedClasses, requireRole, sanitizeApiError } from "@/lib/api-auth";
import { fetchAllPages } from "@/lib/supabase/fetch-all";
import {
  STUDENT_COLUMNS,
  STUDENT_WITH_STATUS_COLUMNS,
} from "@/lib/supabase/select-columns";
import {
  normalizeStudentStatus,
  STUDENT_STATUSES,
} from "@/lib/students/status";
import { formatZodError, paginationQuerySchema } from "@/lib/schemas/api";
import { isUuid } from "@/lib/validation";

export const dynamic = "force-dynamic";

interface StudentListRow {
  roll?: string | number | null;
  status?: string | null;
  [key: string]: unknown;
}

function isMissingColumnError(err: PostgrestError | null): boolean {
  if (!err) return false;
  return (
    err.code === "42703" ||
    err.code === "PGRST204" ||
    /column .* does not exist/i.test(err.message) ||
    /could not find the .* column/i.test(err.message) ||
    /schema cache/i.test(err.message)
  );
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
    const rawStatus = searchParams.get("status");
    const pageParam = searchParams.get("page");
    const limitParam = searchParams.get("limit");

    // Treat "_all" / "all" as no filter
    const classId =
      rawClassId && rawClassId !== "_all" && rawClassId !== "all" ? rawClassId : null;
    const sectionId =
      rawSectionId && rawSectionId !== "_all" && rawSectionId !== "all" ? rawSectionId : null;
    const normalizedStatus = rawStatus ? rawStatus.trim().toLowerCase() : null;
    const statusFilter =
      normalizedStatus && normalizedStatus !== "all" && normalizedStatus !== "_all"
        ? normalizedStatus
        : null;

    if (
      statusFilter &&
      !(STUDENT_STATUSES as readonly string[]).includes(statusFilter)
    ) {
      return NextResponse.json({ error: "Invalid status filter" }, { status: 400 });
    }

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

    const runFetch = (cols: string) =>
      fetchAllPages<StudentListRow>((from, to) => {
        let query = supabase
          .from("students")
          .select(`${cols}, classes(id, name), sections(id, name)`)
          .order("id", { ascending: true })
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

    // Fetch matching students with deterministic PK ordering to prevent silent 1,000-row
    // truncation and ensure true numeric roll sorting (1, 2, 3 ... 10) across page boundaries.
    let { data, error } = await runFetch(STUDENT_WITH_STATUS_COLUMNS);
    if (error && isMissingColumnError(error)) {
      const retry = await runFetch(STUDENT_COLUMNS);
      data = retry.data;
      error = retry.error;
    }

    if (error) {
      return NextResponse.json(
        { error: sanitizeApiError(error, "Failed to load students") },
        { status: 500 }
      );
    }

    const rawRows = data || [];
    const scopedRows = rawRows.filter((r) => {
      if (
        assignedPairSet &&
        !assignedPairSet.has(`${String(r.class_id ?? "")}:${String(r.section_id ?? "")}`)
      ) {
        return false;
      }
      if (statusFilter && normalizeStudentStatus(r.status) !== statusFilter) {
        return false;
      }
      return true;
    });
    const sortedData = sortByRoll(scopedRows);

    if (usePagination) {
      const total = sortedData.length;
      const from = (page - 1) * limit;
      const pagedData = sortedData.slice(from, from + limit);

      return NextResponse.json({
        data: pagedData,
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / limit)),
        },
      });
    }

    return NextResponse.json({ data: sortedData });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: sanitizeApiError(err, "Internal Server Error") },
      { status: 500 }
    );
  }
}
