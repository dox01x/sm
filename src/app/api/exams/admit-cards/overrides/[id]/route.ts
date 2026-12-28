import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireRole, sanitizeApiError } from "@/lib/api-auth";
import { formatZodError } from "@/lib/schemas/api";
import { isUuid } from "@/lib/validation";
import { tryCreateAdminClient } from "@/lib/supabase/admin";
import { invalidateNotificationAlertsCache } from "@/lib/notifications/alerts-cache";
import {
  isMissingOverrideTableError,
  resolveActorDisplayName,
} from "@/lib/exams/admit-card-server";

export const dynamic = "force-dynamic";

const reviewOverrideSchema = z.object({
  action: z.enum(["approve", "reject"]),
  review_note: z.string().trim().max(500).optional().nullable(),
});

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    // STRICTLY Super Admin only — even Admin or Accountant cannot approve/reject.
    const auth = await requireRole(["super_admin"]);
    if (auth instanceof NextResponse) return auth;
    if (auth.role !== "super_admin") {
      return NextResponse.json(
        {
          success: false,
          error: "Forbidden: only Super Admin can approve or reject admit card fee overrides.",
        },
        { status: 403 }
      );
    }

    const { id } = await context.params;
    if (!id || !isUuid(id)) {
      return NextResponse.json(
        { success: false, error: "Invalid override request id" },
        { status: 400 }
      );
    }

    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      return NextResponse.json(
        { success: false, error: "Invalid JSON request body" },
        { status: 400 }
      );
    }

    const parsed = reviewOverrideSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: formatZodError(parsed.error) },
        { status: 400 }
      );
    }

    const { action, review_note } = parsed.data;
    const nextStatus = action === "approve" ? "approved" : "rejected";
    const db = auth.supabase;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const untyped = db as unknown as { from: (t: string) => any };

    const { data: existing, error: fetchErr } = await untyped
      .from("admit_card_override_requests")
      .select(
        "id, student_id, exam_id, status, reason, students(name, roll), exams(name)"
      )
      .eq("id", id)
      .maybeSingle();

    if (fetchErr) {
      if (isMissingOverrideTableError(fetchErr)) {
        return NextResponse.json(
          {
            success: false,
            error: "Admit card override requests table is not migrated yet.",
          },
          { status: 503 }
        );
      }
      return NextResponse.json(
        {
          success: false,
          error: sanitizeApiError(fetchErr, "Failed to load override request"),
        },
        { status: 500 }
      );
    }

    if (!existing) {
      return NextResponse.json(
        { success: false, error: "Override request not found" },
        { status: 404 }
      );
    }

    const reviewerName = await resolveActorDisplayName(
      db,
      auth.user.id,
      auth.user.email
    );
    const nowIso = new Date().toISOString();

    const { data: updated, error: updateErr } = await untyped
      .from("admit_card_override_requests")
      .update({
        status: nextStatus,
        reviewed_by: auth.synthetic ? null : auth.user.id,
        reviewed_by_name: reviewerName,
        reviewed_at: nowIso,
        review_note: review_note ? review_note.trim() : null,
      })
      .eq("id", id)
      .select("*")
      .single();

    if (updateErr || !updated) {
      return NextResponse.json(
        {
          success: false,
          error: sanitizeApiError(updateErr, "Failed to update override request"),
        },
        { status: 500 }
      );
    }

    // Audit log (best-effort)
    try {
      const logClient = tryCreateAdminClient(db);
      const stu = existing.students as { name?: string; roll?: string } | null;
      const ex = existing.exams as { name?: string } | null;
      await (logClient as unknown as { rpc: (fn: string, args: Record<string, unknown>) => Promise<unknown> }).rpc(
        "write_activity_log",
        {
          p_action:
            action === "approve"
              ? "ADMIT_OVERRIDE_APPROVED"
              : "ADMIT_OVERRIDE_REJECTED",
          p_module: "exams",
          p_target_table: "admit_card_override_requests",
          p_target_id: id,
          p_summary: `Super Admin ${reviewerName} ${action === "approve" ? "approved" : "rejected"} admit card fee override for ${stu?.name || "student"} (Roll ${stu?.roll || "—"}) — ${ex?.name || "exam"}`,
          p_metadata: {
            student_id: existing.student_id,
            exam_id: existing.exam_id,
            action,
            review_note: review_note ?? null,
          },
        }
      );
    } catch {
      // Non-blocking audit write
    }

    invalidateNotificationAlertsCache();

    return NextResponse.json({
      success: true,
      data: updated,
      message:
        action === "approve"
          ? "Override approved. Admit card generation is now unlocked for this student and examination."
          : "Override request rejected.",
    });
  } catch (err: unknown) {
    return NextResponse.json(
      {
        success: false,
        error: sanitizeApiError(err, "Failed to review override request"),
      },
      { status: 500 }
    );
  }
}
