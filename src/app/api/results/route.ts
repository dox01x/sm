import { NextResponse } from "next/server";
import type { PostgrestError } from "@supabase/supabase-js";
import { requireRole, sanitizeApiError } from "@/lib/api-auth";
import { fetchAllPages } from "@/lib/supabase/fetch-all";
import { MARK_COLUMNS } from "@/lib/supabase/select-columns";
import { formatZodError, paginationQuerySchema } from "@/lib/schemas/api";
import { isUuid } from "@/lib/validation";

export const dynamic = "force-dynamic";

const STUDENT_ID_CHUNK_SIZE = 200;

export async function GET(request: Request) {
  try {
    const auth = await requireRole(["super_admin", "admin", "exam_controller"]);
    if (auth instanceof NextResponse) return auth;
    const { supabase } = auth;

    const { searchParams } = new URL(request.url);
    const examId = searchParams.get("exam_id");
    const classId = searchParams.get("class_id");
    const pageParam = searchParams.get("page");
    const limitParam = searchParams.get("limit");

    if (!examId) {
      return NextResponse.json({ error: "Exam ID is required" }, { status: 400 });
    }
    if (!isUuid(examId)) {
      return NextResponse.json({ error: "Invalid exam_id" }, { status: 400 });
    }
    if (classId && !isUuid(classId)) {
      return NextResponse.json({ error: "Invalid class_id" }, { status: 400 });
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

    const resultSelect = `${MARK_COLUMNS}, students(id, name, roll, class_id), subjects(id, name, full_marks, pass_marks)`;

    if (classId) {
      const { data: studentRows, error: studentsErr } = await fetchAllPages<{ id: string }>(
        (from, to) =>
          supabase
            .from("students")
            .select("id")
            .eq("class_id", classId)
            .order("id", { ascending: true })
            .range(from, to) as unknown as PromiseLike<{
            data: { id: string }[] | null;
            error: PostgrestError | null;
          }>
      );

      if (studentsErr) {
        return NextResponse.json(
          { error: sanitizeApiError(studentsErr, "Failed to load results") },
          { status: 500 }
        );
      }

      const studentIds = (studentRows || []).map((s) => s.id);
      if (studentIds.length === 0) {
        return NextResponse.json(
          usePagination
            ? { data: [], pagination: { page, limit, total: 0, totalPages: 1 } }
            : { data: [] }
        );
      }

      const marksRows: Record<string, unknown>[] = [];
      for (let i = 0; i < studentIds.length; i += STUDENT_ID_CHUNK_SIZE) {
        const idChunk = studentIds.slice(i, i + STUDENT_ID_CHUNK_SIZE);
        const { data: chunkData, error: chunkErr } = await fetchAllPages<Record<string, unknown>>(
          (from, to) =>
            supabase
              .from("marks")
              .select(resultSelect)
              .eq("exam_id", examId)
              .in("student_id", idChunk)
              .order("id", { ascending: true })
              .range(from, to) as unknown as PromiseLike<{
              data: Record<string, unknown>[] | null;
              error: PostgrestError | null;
            }>
        );
        if (chunkErr) {
          return NextResponse.json(
            { error: sanitizeApiError(chunkErr, "Failed to load results") },
            { status: 500 }
          );
        }
        if (chunkData) marksRows.push(...chunkData);
      }

      if (usePagination) {
        const total = marksRows.length;
        const from = (page - 1) * limit;
        return NextResponse.json({
          data: marksRows.slice(from, from + limit),
          pagination: {
            page,
            limit,
            total,
            totalPages: Math.max(1, Math.ceil(total / limit)),
          },
        });
      }

      return NextResponse.json({ data: marksRows });
    }

    if (usePagination) {
      const from = (page - 1) * limit;
      const to = from + limit - 1;
      const { data, error, count } = await supabase
        .from("marks")
        .select(resultSelect, { count: "exact" })
        .eq("exam_id", examId)
        .order("id", { ascending: true })
        .range(from, to);

      if (error) {
        return NextResponse.json(
          { error: sanitizeApiError(error, "Failed to load results") },
          { status: 500 }
        );
      }

      const total = count ?? (data || []).length;
      return NextResponse.json({
        data: data || [],
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / limit)),
        },
      });
    }

    const { data, error } = await fetchAllPages<Record<string, unknown>>((from, to) =>
      supabase
        .from("marks")
        .select(resultSelect)
        .eq("exam_id", examId)
        .order("id", { ascending: true })
        .range(from, to) as unknown as PromiseLike<{
        data: Record<string, unknown>[] | null;
        error: PostgrestError | null;
      }>
    );

    if (error) {
      return NextResponse.json(
        { error: sanitizeApiError(error, "Failed to load results") },
        { status: 500 }
      );
    }

    return NextResponse.json({ data });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: sanitizeApiError(err, "Internal Server Error") },
      { status: 500 }
    );
  }
}
