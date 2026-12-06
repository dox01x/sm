import { NextResponse } from "next/server";
import type { PostgrestError } from "@supabase/supabase-js";
import { requireRole, sanitizeApiError } from "@/lib/api-auth";
import { fetchAllPages } from "@/lib/supabase/fetch-all";
import { EXAM_COLUMNS } from "@/lib/supabase/select-columns";
import { examUpsertSchema, formatZodError, paginationQuerySchema } from "@/lib/schemas/api";
import { isUuid } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const auth = await requireRole(["super_admin", "admin", "exam_controller"]);
    if (auth instanceof NextResponse) return auth;
    const { supabase } = auth;

    const { searchParams } = new URL(request.url);
    const pageParam = searchParams.get("page");
    const limitParam = searchParams.get("limit");

    if (pageParam !== null || limitParam !== null) {
      const parsedPage = paginationQuerySchema.safeParse({
        page: pageParam ?? undefined,
        limit: limitParam ?? undefined,
      });
      if (!parsedPage.success) {
        return NextResponse.json({ error: formatZodError(parsedPage.error) }, { status: 400 });
      }
      const page = parsedPage.data.page ?? 1;
      const limit = parsedPage.data.limit ?? 50;
      const from = (page - 1) * limit;
      const to = from + limit - 1;

      const { data, error, count } = await supabase
        .from("exams")
        .select(EXAM_COLUMNS, { count: "exact" })
        .order("created_at", { ascending: false })
        .range(from, to);

      if (error) {
        return NextResponse.json(
          { error: sanitizeApiError(error, "Failed to load exams") },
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
        .from("exams")
        .select(EXAM_COLUMNS)
        .order("created_at", { ascending: false })
        .range(from, to) as unknown as PromiseLike<{
        data: Record<string, unknown>[] | null;
        error: PostgrestError | null;
      }>
    );

    if (error) {
      return NextResponse.json(
        { error: sanitizeApiError(error, "Failed to load exams") },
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

export async function POST(request: Request) {
  try {
    const auth = await requireRole(["super_admin", "admin", "exam_controller"]);
    if (auth instanceof NextResponse) return auth;
    const { supabase } = auth;

    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      return NextResponse.json({ success: false, error: "Invalid JSON request body" }, { status: 400 });
    }

    const parsed = examUpsertSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json({ success: false, error: formatZodError(parsed.error) }, { status: 400 });
    }

    const { name, exam_type, term, clone_from_exam_id, copy_subject_config } = parsed.data;
    const isStandalone = exam_type === "standalone";
    const payload = {
      name: name.trim(),
      exam_type,
      term: isStandalone ? null : (term ?? 1),
    };

    const { data: newExam, error } = await supabase
      .from("exams")
      .insert(payload)
      .select(EXAM_COLUMNS)
      .single();

    if (error || !newExam) {
      if (error?.code === "23505") {
        return NextResponse.json(
          { success: false, error: `An exam with name "${payload.name}" already exists` },
          { status: 409 }
        );
      }
      return NextResponse.json(
        { success: false, error: sanitizeApiError(error, "Failed to create exam") },
        { status: 500 }
      );
    }

    if (clone_from_exam_id && copy_subject_config) {
      const { data: sourceConfigs, error: cfgError } = await fetchAllPages<{
        subject_id: string;
        full_marks: number;
        weight_percent: number;
      }>((from, to) =>
        supabase
          .from("exam_subject_config")
          .select("subject_id, full_marks, weight_percent")
          .eq("exam_id", clone_from_exam_id)
          .order("subject_id", { ascending: true })
          .range(from, to) as unknown as PromiseLike<{
          data: { subject_id: string; full_marks: number; weight_percent: number }[] | null;
          error: PostgrestError | null;
        }>
      );

      if (!cfgError && sourceConfigs && sourceConfigs.length > 0) {
        const clonedConfigs = sourceConfigs.map((c) => ({
          exam_id: newExam.id,
          subject_id: c.subject_id,
          full_marks: c.full_marks,
          weight_percent: c.weight_percent,
        }));
        await supabase.from("exam_subject_config").insert(clonedConfigs);
      }
    }

    return NextResponse.json({ success: true, data: newExam }, { status: 201 });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: sanitizeApiError(err, "Internal Server Error") },
      { status: 500 }
    );
  }
}

export async function PUT(request: Request) {
  try {
    const auth = await requireRole(["super_admin", "admin", "exam_controller"]);
    if (auth instanceof NextResponse) return auth;
    const { supabase } = auth;

    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      return NextResponse.json({ success: false, error: "Invalid JSON request body" }, { status: 400 });
    }

    const parsed = examUpsertSchema.safeParse(rawBody);
    if (!parsed.success || !parsed.data.id) {
      return NextResponse.json(
        {
          success: false,
          error: !parsed.success ? formatZodError(parsed.error) : "Valid exam id is required",
        },
        { status: 400 }
      );
    }

    const { id, name, exam_type, term } = parsed.data;
    const isStandalone = exam_type === "standalone";
    const payload = {
      name: name.trim(),
      exam_type,
      term: isStandalone ? null : (term ?? 1),
    };

    const { data, error } = await supabase
      .from("exams")
      .update(payload)
      .eq("id", id)
      .select(EXAM_COLUMNS)
      .single();

    if (error) {
      if (error.code === "23505") {
        return NextResponse.json(
          { success: false, error: `An exam with name "${payload.name}" already exists` },
          { status: 409 }
        );
      }
      return NextResponse.json(
        { success: false, error: sanitizeApiError(error, "Failed to update exam") },
        { status: 500 }
      );
    }

    return NextResponse.json({ success: true, data });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: sanitizeApiError(err, "Internal Server Error") },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  try {
    const auth = await requireRole(["super_admin", "admin", "exam_controller"]);
    if (auth instanceof NextResponse) return auth;
    const { supabase } = auth;

    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");
    if (!id || !isUuid(id)) {
      return NextResponse.json({ success: false, error: "Valid exam id is required" }, { status: 400 });
    }

    const { error } = await supabase.from("exams").delete().eq("id", id);
    if (error) {
      return NextResponse.json(
        { success: false, error: sanitizeApiError(error, "Failed to delete exam") },
        { status: 500 }
      );
    }

    return NextResponse.json({ success: true, data: { id } });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: sanitizeApiError(err, "Internal Server Error") },
      { status: 500 }
    );
  }
}
