import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireRole, sanitizeApiError } from "@/lib/api-auth";
import { formatZodError } from "@/lib/schemas/api";
import { isUuid } from "@/lib/validation";
import { tryCreateAdminClient } from "@/lib/supabase/admin";
import { invalidateNotificationAlertsCache } from "@/lib/notifications/alerts-cache";
import {
  extractRelName,
  isMissingOverrideTableError,
  loadAdmitEligibilityBatch,
  resolveActorDisplayName,
  type AdmitStudentRow,
} from "@/lib/exams/admit-card-server";

export const dynamic = "force-dynamic";

const createOverrideRequestSchema = z.object({
  student_id: z.uuid("Invalid student_id"),
  exam_id: z.uuid("Invalid exam_id"),
  reason: z
    .string()
    .trim()
    .min(3, "Please provide a short reason (at least 3 characters)")
    .max(500, "Reason must be 500 characters or fewer"),
  direct_approve: z.boolean().optional().default(false),
});

interface OverrideListRow {
  id: string;
  student_id: string;
  exam_id: string;
  academic_year: string;
  status: "pending" | "approved" | "rejected";
  reason: string;
  requested_by: string | null;
  requested_by_name: string | null;
  requested_at: string;
  reviewed_by: string | null;
  reviewed_by_name: string | null;
  reviewed_at: string | null;
  review_note: string | null;
  students?: {
    id: string;
    name: string;
    roll: string;
    student_id: string | null;
    class_id: string;
    classes?: { name?: string | null } | { name?: string | null }[] | null;
    sections?: { name?: string | null } | { name?: string | null }[] | null;
  } | null;
  exams?: {
    id: string;
    name: string;
    exam_type?: string | null;
  } | null;
}

export async function GET(request: NextRequest) {
  try {
    const auth = await requireRole([
      "super_admin",
      "admin",
      "accountant",
      "exam_controller",
    ]);
    if (auth instanceof NextResponse) return auth;

    const { searchParams } = new URL(request.url);
    const examId = searchParams.get("exam_id")?.trim() || "";
    const status = searchParams.get("status")?.trim() || "";
    const studentId = searchParams.get("student_id")?.trim() || "";

    if (examId && examId !== "all" && !isUuid(examId)) {
      return NextResponse.json(
        { success: false, error: "Invalid exam_id" },
        { status: 400 }
      );
    }
    if (studentId && !isUuid(studentId)) {
      return NextResponse.json(
        { success: false, error: "Invalid student_id" },
        { status: 400 }
      );
    }
    if (status && status !== "all" && !["pending", "approved", "rejected"].includes(status)) {
      return NextResponse.json(
        { success: false, error: "Invalid status filter" },
        { status: 400 }
      );
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const untyped = auth.supabase as unknown as { from: (t: string) => any };
    let query = untyped
      .from("admit_card_override_requests")
      .select(
        "id, student_id, exam_id, academic_year, status, reason, requested_by, requested_by_name, requested_at, reviewed_by, reviewed_by_name, reviewed_at, review_note, students(id, name, roll, student_id, class_id, classes(name), sections(name)), exams(id, name, exam_type)"
      )
      .order("requested_at", { ascending: false })
      .limit(200);

    if (examId && examId !== "all") query = query.eq("exam_id", examId);
    if (status && status !== "all") query = query.eq("status", status);
    if (studentId) query = query.eq("student_id", studentId);

    const { data, error } = await query;

    if (error) {
      if (isMissingOverrideTableError(error)) {
        return NextResponse.json({
          success: true,
          data: [],
          override_table_missing: true,
        });
      }
      return NextResponse.json(
        {
          success: false,
          error: sanitizeApiError(error, "Failed to load override requests"),
        },
        { status: 500 }
      );
    }

    const rows = ((data || []) as OverrideListRow[]).map((row) => ({
      id: row.id,
      student_id: row.student_id,
      exam_id: row.exam_id,
      academic_year: row.academic_year,
      status: row.status,
      reason: row.reason,
      requested_by: row.requested_by,
      requested_by_name: row.requested_by_name,
      requested_at: row.requested_at,
      reviewed_by: row.reviewed_by,
      reviewed_by_name: row.reviewed_by_name,
      reviewed_at: row.reviewed_at,
      review_note: row.review_note,
      student_name: row.students?.name || "Student",
      student_roll: row.students?.roll || "—",
      student_code: row.students?.student_id || null,
      class_name: extractRelName(row.students?.classes) || "—",
      section_name: extractRelName(row.students?.sections) || null,
      exam_name: row.exams?.name || "Examination",
      exam_type: row.exams?.exam_type || null,
    }));

    return NextResponse.json({ success: true, data: rows });
  } catch (err: unknown) {
    return NextResponse.json(
      {
        success: false,
        error: sanitizeApiError(err, "Failed to load override requests"),
      },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    // Cashier (accountant) sends permission requests to Super Admin for unpaid students.
    // Admin / Exam Controller / Super Admin may also submit a pending request when needed.
    const auth = await requireRole([
      "accountant",
      "admin",
      "exam_controller",
      "super_admin",
    ]);
    if (auth instanceof NextResponse) return auth;

    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      return NextResponse.json(
        { success: false, error: "Invalid JSON request body" },
        { status: 400 }
      );
    }

    const parsed = createOverrideRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: formatZodError(parsed.error) },
        { status: 400 }
      );
    }

    const { student_id, exam_id, reason, direct_approve } = parsed.data;
    const isDirectSuperApprove = Boolean(direct_approve);
    if (isDirectSuperApprove && auth.role !== "super_admin") {
      return NextResponse.json(
        {
          success: false,
          error: "Forbidden: only Super Admin can directly approve an admit card fee override.",
        },
        { status: 403 }
      );
    }
    const db = auth.supabase;

    const { data: studentRow, error: studentErr } = await db
      .from("students")
      .select(
        "id, student_id, name, roll, class_id, section_id, father_name, mother_name, date_of_birth, group_name, photo_url, status, classes(id, name), sections(id, name)"
      )
      .eq("id", student_id)
      .maybeSingle();

    if (studentErr) {
      return NextResponse.json(
        {
          success: false,
          error: sanitizeApiError(studentErr, "Failed to verify student"),
        },
        { status: 500 }
      );
    }
    if (!studentRow) {
      return NextResponse.json(
        { success: false, error: "Student not found" },
        { status: 404 }
      );
    }

    const typedStudent = studentRow as unknown as AdmitStudentRow;
    const { exam, academicYear, eligibilityByStudentId, overrideTableMissing } =
      await loadAdmitEligibilityBatch({
        supabase: db,
        examId: exam_id,
        students: [typedStudent],
      });

    if (overrideTableMissing) {
      return NextResponse.json(
        {
          success: false,
          error:
            "Admit card override requests table is not migrated yet. Apply the latest Supabase migration.",
        },
        { status: 503 }
      );
    }

    if (!exam) {
      return NextResponse.json(
        { success: false, error: "Examination not found" },
        { status: 404 }
      );
    }

    const eligibility = eligibilityByStudentId.get(student_id);
    if (eligibility?.isFeePaid) {
      return NextResponse.json(
        {
          success: false,
          error:
            "This student has already paid the fee for this examination. No override is required.",
        },
        { status: 400 }
      );
    }

    if (eligibility?.overrideStatus === "approved") {
      return NextResponse.json(
        {
          success: false,
          error:
            "Super Admin has already approved admit card access for this student and examination.",
        },
        { status: 409 }
      );
    }

    const actorName = await resolveActorDisplayName(
      db,
      auth.user.id,
      auth.user.email
    );
    const nowIso = new Date().toISOString();

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const untyped = db as unknown as { from: (t: string) => any };
    let savedRow: Record<string, unknown> | null = null;

    if (isDirectSuperApprove && auth.role === "super_admin") {
      if (eligibility?.overrideRequest) {
        const { data: updated, error: updErr } = await untyped
          .from("admit_card_override_requests")
          .update({
            status: "approved",
            reason: eligibility.overrideRequest.reason || reason,
            academic_year: academicYear,
            reviewed_by: auth.synthetic ? null : auth.user.id,
            reviewed_by_name: actorName,
            reviewed_at: nowIso,
            review_note: reason,
          })
          .eq("id", eligibility.overrideRequest.id)
          .select("*")
          .single();

        if (updErr) {
          return NextResponse.json(
            {
              success: false,
              error: sanitizeApiError(updErr, "Failed to approve override"),
            },
            { status: 500 }
          );
        }
        savedRow = updated;
      } else {
        const { data: inserted, error: insErr } = await untyped
          .from("admit_card_override_requests")
          .insert({
            student_id,
            exam_id,
            academic_year: academicYear,
            status: "approved",
            reason,
            requested_by: auth.synthetic ? null : auth.user.id,
            requested_by_name: actorName,
            requested_at: nowIso,
            reviewed_by: auth.synthetic ? null : auth.user.id,
            reviewed_by_name: actorName,
            reviewed_at: nowIso,
            review_note: reason,
          })
          .select("*")
          .single();

        if (insErr) {
          return NextResponse.json(
            {
              success: false,
              error: sanitizeApiError(insErr, "Failed to approve override"),
            },
            { status: 500 }
          );
        }
        savedRow = inserted;
      }
    } else if (eligibility?.overrideRequest) {
      if (eligibility.overrideRequest.status === "pending") {
        return NextResponse.json(
          {
            success: false,
            error:
              "A permission request for this student and examination is already pending Super Admin review.",
          },
          { status: 409 }
        );
      }

      // Re-submit after previous rejection
      const { data: updated, error: updErr } = await untyped
        .from("admit_card_override_requests")
        .update({
          status: "pending",
          reason,
          academic_year: academicYear,
          requested_by: auth.synthetic ? null : auth.user.id,
          requested_by_name: actorName,
          requested_at: nowIso,
          reviewed_by: null,
          reviewed_by_name: null,
          reviewed_at: null,
          review_note: null,
        })
        .eq("id", eligibility.overrideRequest.id)
        .select("*")
        .single();

      if (updErr) {
        return NextResponse.json(
          {
            success: false,
            error: sanitizeApiError(updErr, "Failed to re-submit override request"),
          },
          { status: 500 }
        );
      }
      savedRow = updated;
    } else {
      const { data: inserted, error: insErr } = await untyped
        .from("admit_card_override_requests")
        .insert({
          student_id,
          exam_id,
          academic_year: academicYear,
          status: "pending",
          reason,
          requested_by: auth.synthetic ? null : auth.user.id,
          requested_by_name: actorName,
          requested_at: nowIso,
        })
        .select("*")
        .single();

      if (insErr) {
        return NextResponse.json(
          {
            success: false,
            error: sanitizeApiError(insErr, "Failed to submit override request"),
          },
          { status: 500 }
        );
      }
      savedRow = inserted;
    }

    // Write security audit log (best-effort)
    try {
      const logClient = tryCreateAdminClient(db);
      await (logClient as unknown as { rpc: (fn: string, args: Record<string, unknown>) => Promise<unknown> }).rpc(
        "write_activity_log",
        {
          p_action: isDirectSuperApprove
            ? "ADMIT_OVERRIDE_APPROVED"
            : "ADMIT_OVERRIDE_REQUESTED",
          p_module: "exams",
          p_target_table: "admit_card_override_requests",
          p_target_id: String(savedRow?.id || ""),
          p_summary: isDirectSuperApprove
            ? `Super Admin ${actorName} directly approved admit card fee override for ${typedStudent.name} (Roll ${typedStudent.roll}) — ${exam.name}`
            : `${actorName} requested Super Admin admit card fee override for ${typedStudent.name} (Roll ${typedStudent.roll}) — ${exam.name}`,
          p_metadata: {
            student_id,
            exam_id,
            exam_name: exam.name,
            reason,
            requested_by_role: auth.role,
            direct_approve: isDirectSuperApprove,
          },
        }
      );
    } catch {
      // Non-blocking audit write
    }

    invalidateNotificationAlertsCache();

    return NextResponse.json(
      {
        success: true,
        data: savedRow,
        message: isDirectSuperApprove
          ? "Override approved. Admit card generation is now unlocked for this student and examination."
          : "Permission request sent to Super Admin for review.",
      },
      { status: 201 }
    );
  } catch (err: unknown) {
    return NextResponse.json(
      {
        success: false,
        error: sanitizeApiError(err, "Failed to create override request"),
      },
      { status: 500 }
    );
  }
}
