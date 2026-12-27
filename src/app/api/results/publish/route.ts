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
    const rawAcademicYear =
      typeof payload.academic_year === "string" ? payload.academic_year.trim() : "";
    const normalized: PublishResultPayload = {
      exam_id: typeof payload.exam_id === "string" ? payload.exam_id.trim() : "",
      class_id: typeof payload.class_id === "string" ? payload.class_id.trim() : undefined,
      academic_year: rawAcademicYear || undefined,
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

    // 1. Verify exam exists and resolve target academic year BEFORE mutating is_published
    const [existingExamRes, schoolInfoRes] = await Promise.all([
      supabase
        .from("exams")
        .select("id, name, exam_type, term, is_published, created_at")
        .eq("id", normalized.exam_id)
        .maybeSingle(),
      supabase
        .from("school_info")
        .select("name, current_academic_year")
        .limit(1)
        .maybeSingle(),
    ]);

    if (existingExamRes.error) {
      return NextResponse.json(
        { success: false, error: sanitizeApiError(existingExamRes.error, "Failed to verify exam.") },
        { status: 500 }
      );
    }
    if (!existingExamRes.data) {
      return NextResponse.json(
        { success: false, error: "Exam not found." },
        { status: 404 }
      );
    }

    const schoolInfoRow = schoolInfoRes.data as {
      name?: string | null;
      current_academic_year?: string | null;
    } | null;
    const targetAcademicYear =
      normalized.academic_year || schoolInfoRow?.current_academic_year?.trim() || "";

    // 2. Verify finalized results exist for this exam (scoped to targetAcademicYear when set) BEFORE publishing
    if (normalized.is_published) {
      let countQuery = supabase
        .from("results")
        .select("id", { count: "exact", head: true })
        .eq("exam_id", normalized.exam_id);
      if (targetAcademicYear) {
        countQuery = countQuery.eq("academic_year", targetAcademicYear);
      }
      const { count: computedCount, error: countErr } = await countQuery;
      if (countErr) {
        return NextResponse.json(
          { success: false, error: sanitizeApiError(countErr, "Failed to verify computed results.") },
          { status: 500 }
        );
      }
      if (!computedCount || computedCount === 0) {
        return NextResponse.json(
          {
            success: false,
            error: targetAcademicYear
              ? `No finalized results exist for this exam in session ${targetAcademicYear}. Save & finalize results before publishing.`
              : "No finalized results exist for this exam yet. Save & finalize results before publishing.",
          },
          { status: 400 }
        );
      }
    }

    // 3. Persist publication flag now that preconditions are verified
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
        const smsLogRows: Array<Record<string, unknown>> = [];
        const flushSmsLogs = async () => {
          if (smsLogRows.length === 0) return;
          const batch = smsLogRows.splice(0, smsLogRows.length);
          for (let i = 0; i < batch.length; i += 200) {
            try {
              await (supabase as unknown as {
                from: (t: string) => { insert: (r: unknown) => Promise<unknown> };
              })
                .from("sms_logs")
                .insert(batch.slice(i, i + 200));
            } catch {
              // ignore if sms_logs not migrated yet
            }
          }
        };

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

          const resultsPageRes = await fetchAllPages<PublishResultSmsRow>((from, to) => {
            let q = supabase
              .from("results")
              .select("student_id, gpa, grade, students(name, phone, class_id)")
              .eq("exam_id", normalized.exam_id)
              .order("id", { ascending: true })
              .range(from, to);
            if (targetAcademicYear) {
              q = q.eq("academic_year", targetAcademicYear);
            }
            return q as unknown as PromiseLike<{
              data: PublishResultSmsRow[] | null;
              error: PostgrestError | null;
            }>;
          });

          const schoolName = schoolInfoRow?.name || "School";
          const todayBD = getBangladeshLocalDateString();
          const smsTag = targetAcademicYear
            ? `result_publish:${normalized.exam_id}:${targetAcademicYear}`
            : `result_publish:${normalized.exam_id}`;
          const legacySmsTag = `result_publish:${normalized.exam_id}`;
          const smsTagsToCheck =
            smsTag !== legacySmsTag ? [smsTag, legacySmsTag] : [smsTag];

          // Paginated chronological dedupe (ordered by created_at ASC, id ASC) so the latest
          // sent GPA/grade wins when checking whether a Revised Result SMS is needed.
          const lastSentMessageByStudent = new Map<string, string>();
          try {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const untypedDb = supabase as unknown as { from: (t: string) => any };
            const { data: existingLogs } = await fetchAllPages<{
              student_id: string;
              message?: string | null;
            }>((from, to) =>
              untypedDb
                .from("sms_logs")
                .select("student_id, message")
                .in("sms_type", smsTagsToCheck)
                .order("created_at", { ascending: true })
                .order("id", { ascending: true })
                .range(from, to)
            );
            for (const row of existingLogs || []) {
              if (row.student_id) {
                lastSentMessageByStudent.set(row.student_id, String(row.message || ""));
              }
            }
          } catch {
            // sms_logs table may not exist pre-migration
          }

          for (const row of resultsPageRes.data || []) {
            const stu = Array.isArray(row.students) ? row.students[0] : row.students;
            if (normalized.class_id && (!stu?.class_id || stu.class_id !== normalized.class_id)) {
              continue;
            }
            const phone = (stu?.phone || "").trim();
            if (!phone) continue;
            const gpaText = row.gpa != null ? Number(row.gpa).toFixed(2) : "N/A";
            const baseMsg = `${schoolName}: ${stu?.name || "Student"}'s ${data.name} result is published. GPA: ${gpaText} (${row.grade || "N/A"}). Check the Student Portal for full marksheet.`;
            const prevMsg = lastSentMessageByStudent.get(row.student_id);
            if (prevMsg !== undefined) {
              // Skip if identical grade/GPA was already notified (prevents duplicate paid SMS)
              if (prevMsg.includes(`GPA: ${gpaText} (${row.grade || "N/A"})`)) {
                continue;
              }
            }
            const msg =
              prevMsg !== undefined
                ? `${schoolName}: Revised ${data.name} result for ${stu?.name || "Student"} is published. GPA: ${gpaText} (${row.grade || "N/A"}). Check the Student Portal for updated marksheet.`
                : baseMsg;
            const smsRes = await sendSms(phone, msg);
            if (smsRes.success) {
              lastSentMessageByStudent.set(row.student_id, msg);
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
              if (smsLogRows.length >= 50) {
                await flushSmsLogs();
              }
            }
          }
        } catch (bgErr) {
          console.error("[results/publish] background SMS error:", bgErr);
        } finally {
          await flushSmsLogs();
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
