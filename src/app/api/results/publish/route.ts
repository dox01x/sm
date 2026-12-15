import { NextResponse } from "next/server";
import type { PostgrestError } from "@supabase/supabase-js";
import { requireRole, sanitizeApiError } from "@/lib/api-auth";
import { checkDistributedRateLimit } from "@/lib/rate-limit";
import { validatePublishPayload } from "@/features/results/validation";
import type { PublishResultPayload } from "@/features/results/types";
import { runInBackground } from "@/lib/cloudflare-runtime";
import { getBangladeshLocalDateString } from "@/lib/finance-utils";
import { fetchAllPages } from "@/lib/supabase/fetch-all";
import { sendSms } from "@/lib/sms-gateway";
import { isUuid } from "@/lib/validation";

export async function POST(request: Request) {
  try {
    const auth = await requireRole(["super_admin", "admin", "exam_controller"]);
    if (auth instanceof NextResponse) return auth;
    const { supabase, user } = auth;

    const rl = await checkDistributedRateLimit({
      key: `results_publish:user:${user.id}`,
      maxAttempts: 10,
      windowSeconds: 300,
    });
    if (!rl.allowed) {
      return NextResponse.json(
        { success: false, error: "Too many publication requests. Please wait before retrying." },
        { status: 429, headers: { "Retry-After": String(rl.retryAfter || 60) } }
      );
    }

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
    if (!isUuid(normalized.exam_id)) {
      return NextResponse.json(
        { success: false, error: "Valid exam_id UUID is required." },
        { status: 400 }
      );
    }
    if (normalized.class_id && !isUuid(normalized.class_id)) {
      return NextResponse.json(
        { success: false, error: "Valid class_id UUID is required." },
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
        const { error: noticeErr } = await supabase.from("notices").insert({
          title: `${data.name} Results Published`,
          content: `The official results for ${data.name} have been published. Students and guardians can now view marksheets and academic summaries on the Student Portal.`,
          audience: "all",
          priority: "high",
          is_published: true,
        });
        noticeCreated = !noticeErr;
      } catch {
        // Non-blocking: ignore notice creation errors if notices schema differs
      }
    }

    if (normalized.is_published && normalized.sendResultSms) {
      const dispatchSms = (async () => {
        try {
          type PublishResultSmsRow = {
            student_id: string;
            gpa: number | null;
            grade: string | null;
            students:
              | { name?: string | null; phone?: string | null; class_id?: string | null }
              | Array<{ name?: string | null; phone?: string | null; class_id?: string | null }>
              | null;
          };

          const [{ data: schoolInfo }, resultsPageRes] = await Promise.all([
            supabase.from("school_info").select("name").limit(1).maybeSingle(),
            fetchAllPages<PublishResultSmsRow>((from, to) =>
              supabase
                .from("results")
                .select("student_id, gpa, grade, students(name, phone, class_id)")
                .eq("exam_id", normalized.exam_id)
                .order("id", { ascending: true })
                .range(from, to) as unknown as PromiseLike<{
                  data: PublishResultSmsRow[] | null;
                  error: PostgrestError | null;
                }>
            ),
          ]);
          const schoolName = schoolInfo?.name || "School";
          const todayBD = getBangladeshLocalDateString();
          const smsTag = `result_publish:${normalized.exam_id}`;

          // Deduplicate against already-notified students for this exam publication
          const alreadyNotified = new Set<string>();
          try {
            const { data: existingLogs } = await (supabase as unknown as {
              from: (t: string) => {
                select: (c: string) => {
                  eq: (c: string, v: string) => Promise<{ data: Array<{ student_id: string }> | null }>;
                };
              };
            })
              .from("sms_logs")
              .select("student_id")
              .eq("sms_type", smsTag);
            for (const row of existingLogs || []) {
              if (row.student_id) alreadyNotified.add(row.student_id);
            }
          } catch {
            // sms_logs table may not exist pre-migration
          }

          const smsLogRows: Array<Record<string, unknown>> = [];

          for (const row of resultsPageRes.data || []) {
            if (alreadyNotified.has(row.student_id)) continue;
            const stu = Array.isArray(row.students) ? row.students[0] : row.students;
            if (normalized.class_id && (!stu?.class_id || stu.class_id !== normalized.class_id)) {
              continue;
            }
            const phone = (stu?.phone || "").trim();
            if (!phone) continue;
            const gpaText = row.gpa != null ? Number(row.gpa).toFixed(2) : "N/A";
            const msg = `${schoolName}: ${stu?.name || "Student"}'s ${data.name} result is published. GPA: ${gpaText} (${row.grade || "N/A"}). Check the Student Portal for full marksheet.`;
            const smsRes = await sendSms(phone, msg);
            if (smsRes.success) {
              alreadyNotified.add(row.student_id);
              smsLogRows.push({
                student_id: row.student_id,
                phone,
                sms_type: smsTag,
                message: msg,
                status: "sent",
                gateway: smsRes.gateway || null,
                actor_id: user.id,
                sent_date: todayBD,
              });
            }
          }

          // Chunked batch insert to avoid N+1 writes
          for (let i = 0; i < smsLogRows.length; i += 200) {
            try {
              await (supabase as unknown as {
                from: (t: string) => { insert: (r: unknown) => Promise<unknown> };
              })
                .from("sms_logs")
                .insert(smsLogRows.slice(i, i + 200));
            } catch {
              // ignore if sms_logs not migrated yet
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
