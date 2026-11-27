import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireRole, sanitizeApiError } from "@/lib/api-auth";
import { checkDistributedRateLimit } from "@/lib/rate-limit";
import { getBangladeshLocalDateString } from "@/lib/finance-utils";
import { formatZodError } from "@/lib/schemas/api";
import { sendSms } from "@/lib/sms-gateway";

export const dynamic = "force-dynamic";

const lowAttendanceSchema = z.object({
  className: z.string().trim().min(1).max(80),
  monthLabel: z.string().trim().min(1).max(60),
  students: z
    .array(
      z.object({
        studentId: z.string().uuid(),
        rate: z.number().min(0).max(100),
      })
    )
    .min(1)
    .max(250),
});

export async function POST(req: NextRequest) {
  try {
    const auth = await requireRole(["super_admin", "admin", "class_teacher"]);
    if (auth instanceof NextResponse) return auth;
    const { supabase, user } = auth;

    const rl = await checkDistributedRateLimit({
      key: `low_att_notify:user:${user.id}`,
      maxAttempts: 15,
      windowSeconds: 300,
    });
    if (!rl.allowed) {
      return NextResponse.json(
        { success: false, error: "Too many SMS requests. Please wait before retrying." },
        { status: 429, headers: { "Retry-After": String(rl.retryAfter || 60) } }
      );
    }

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ success: false, error: "Invalid JSON body" }, { status: 400 });
    }

    const parsed = lowAttendanceSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ success: false, error: formatZodError(parsed.error) }, { status: 400 });
    }

    const { className, monthLabel, students } = parsed.data;
    const studentIds = Array.from(new Set(students.map((s) => s.studentId)));
    const rateById = new Map(students.map((s) => [s.studentId, s.rate]));

    const [{ data: stuRows, error: sErr }, { data: schoolInfo }] = await Promise.all([
      supabase.from("students").select("id, name, phone").in("id", studentIds),
      supabase.from("school_info").select("name").limit(1).maybeSingle(),
    ]);

    if (sErr) {
      return NextResponse.json(
        { success: false, error: sanitizeApiError(sErr, "Failed to load student contacts") },
        { status: 500 }
      );
    }

    const schoolName = schoolInfo?.name || "School";
    const todayBD = getBangladeshLocalDateString();
    const smsTag = `low_attendance:${monthLabel}`;

    const cooldownSet = new Set<string>();
    try {
      const { data: sentLogs } = await (supabase as unknown as {
        from: (t: string) => {
          select: (c: string) => {
            eq: (c: string, v: string) => {
              eq: (c: string, v: string) => {
                in: (c: string, v: string[]) => Promise<{ data: Array<{ student_id: string }> | null }>;
              };
            };
          };
        };
      })
        .from("sms_logs")
        .select("student_id")
        .eq("sms_type", smsTag)
        .eq("sent_date", todayBD)
        .in("student_id", studentIds);
      for (const row of sentLogs || []) {
        if (row.student_id) cooldownSet.add(row.student_id);
      }
    } catch {
      // sms_logs table may not exist pre-migration
    }

    let sentCount = 0;
    let skippedCount = 0;

    for (const s of stuRows || []) {
      const phone = (s.phone || "").trim();
      if (!phone || cooldownSet.has(s.id)) {
        skippedCount++;
        continue;
      }
      const rate = rateById.get(s.id) ?? 0;
      const msg = `${schoolName}: Attendance Alert for ${s.name} (${className}). Attendance in ${monthLabel} is ${rate}% (below 75%). Please ensure regular class attendance.`;
      const res = await sendSms(phone, msg);
      if (res.success) {
        sentCount++;
        cooldownSet.add(s.id);
        try {
          await (supabase as unknown as {
            from: (t: string) => { insert: (r: unknown) => Promise<unknown> };
          })
            .from("sms_logs")
            .insert({
              student_id: s.id,
              phone,
              sms_type: smsTag,
              message: msg,
              status: "sent",
              gateway: res.gateway || null,
              actor_id: user.id,
              sent_date: todayBD,
            });
        } catch {
          // ignore if sms_logs not migrated yet
        }
      } else {
        skippedCount++;
      }
    }

    return NextResponse.json({
      success: true,
      sentCount,
      skippedCount,
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: sanitizeApiError(err, "Failed to send attendance alerts") },
      { status: 500 }
    );
  }
}
