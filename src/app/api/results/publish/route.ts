import { NextResponse } from "next/server";
import { requireRole, sanitizeApiError } from "@/lib/api-auth";
import { validatePublishPayload } from "@/features/results/validation";
import type { PublishResultPayload } from "@/features/results/types";

export async function POST(request: Request) {
  try {
    const auth = await requireRole(["super_admin", "admin", "exam_controller"]);
    if (auth instanceof NextResponse) return auth;
    const { supabase } = auth;

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { success: false, error: "Invalid JSON payload." },
        { status: 400 }
      );
    }

    const payload = (body ?? {}) as Partial<PublishResultPayload>;
    const normalized: PublishResultPayload = {
      exam_id: typeof payload.exam_id === "string" ? payload.exam_id.trim() : "",
      class_id: typeof payload.class_id === "string" ? payload.class_id.trim() : undefined,
      is_published: Boolean(payload.is_published),
    };

    const validation = validatePublishPayload(normalized);
    if (!validation.valid) {
      return NextResponse.json(
        { success: false, error: validation.errors.join(" ") },
        { status: 400 }
      );
    }

    const { data, error } = await supabase
      .from("exams")
      .update({ is_published: normalized.is_published })
      .eq("id", normalized.exam_id)
      .select("id, name, exam_type, term, is_published, created_at")
      .maybeSingle();

    if (error) {
      return NextResponse.json(
        { success: false, error: sanitizeApiError(error, "Failed to update result publication status.") },
        { status: 500 }
      );
    }

    if (!data) {
      return NextResponse.json(
        { success: false, error: "Exam not found." },
        { status: 404 }
      );
    }

    return NextResponse.json({ success: true, data });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: sanitizeApiError(err, "Failed to update result publication status.") },
      { status: 500 }
    );
  }
}
