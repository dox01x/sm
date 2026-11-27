import { NextResponse } from "next/server";
import { requireRole, sanitizeApiError } from "@/lib/api-auth";
import { validatePublishPayload } from "@/features/results/validation";
import type { PublishResultPayload } from "@/features/results/types";
import { runInBackground } from "@/lib/cloudflare-runtime";
import { getBangladeshLocalDateString } from "@/lib/finance-utils";
import { sendSms } from "@/lib/sms-gateway";

export async function POST(request: Request) {
  try {
    const auth = await requireRole(["super_admin", "admin", "exam_controller"]);
    if (auth instanceof NextResponse) return auth;
    const { supabase, user } = auth;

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
      autoPostNotice: Boolean(payload.autoPostNotice),
      sendResultSms: Boolean(payload.sendResultSms),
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

    let noticeCreated = false;
    if (normalized.is_published && normalized.autoPostNotice) {
      try {
        await supabase.from("notices").insert({
          title: `${data.name} Results Published`,
          content: `The official results for ${data.name} have been published. Students and guardians can now view marksheets and academic summaries on the Student Portal.`,
          audience: "all",
          priority: "high",
          is_published: true,
        });
        noticeCreated = true;
      } catch {
        // Non-blocking: ignore notice creation errors if notices schema differs
      }
    }

    if (normalized.is_published && normalized.sendResultSms) {
      const dispatchSms = (async () => {
        try {
          const [{ data: schoolInfo }, { data: resultRows }] = await Promise.all([
            supabase.from("school_info").select("name").limit(1).maybeSingle(),
            supabase
              .from("results")
              .select("student_id, gpa, grade, students(name, phone)")
              .eq("exam_id", normalized.exam_id)
              .limit(1000),
          ]);
          const schoolName = schoolInfo?.name || "School";
          const todayBD = getBangladeshLocalDateString();
          const smsTag = `result_publish:${normalized.exam_id}`;

          for (const row of (resultRows || []) as Array<{
            student_id: string;
            gpa: number | null;
            grade: string | null;
            students: { name?: string | null; phone?: string | null } | Array<{ name?: string | null; phone?: string | null }> | null;
          }>) {
            const stu = Array.isArray(row.students) ? row.students[0] : row.students;
            const phone = (stu?.phone || "").trim();
            if (!phone) continue;
            const gpaText = row.gpa != null ? Number(row.gpa).toFixed(2) : "N/A";
            const msg = `${schoolName}: ${stu?.name || "Student"}'s ${data.name} result is published. GPA: ${gpaText} (${row.grade || "N/A"}). Check the Student Portal for full marksheet.`;
            const smsRes = await sendSms(phone, msg);
            if (smsRes.success) {
              try {
                await (supabase as unknown as {
                  from: (t: string) => { insert: (r: unknown) => Promise<unknown> };
                })
                  .from("sms_logs")
                  .insert({
                    student_id: row.student_id,
                    phone,
                    sms_type: smsTag,
                    message: msg,
                    status: "sent",
                    gateway: smsRes.gateway || null,
                    actor_id: user.id,
                    sent_date: todayBD,
                  });
              } catch {
                // ignore if sms_logs not migrated yet
              }
            }
          }
        } catch (bgErr) {
          console.error("[results/publish] background SMS error:", bgErr);
        }
      })();
      runInBackground(dispatchSms);
    }

    return NextResponse.json({
      success: true,
      data,
      noticeCreated,
      smsQueued: Boolean(normalized.is_published && normalized.sendResultSms),
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: sanitizeApiError(err, "Failed to update result publication status.") },
      { status: 500 }
    );
  }
}
