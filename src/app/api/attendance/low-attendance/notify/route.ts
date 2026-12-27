import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAssignedClasses, requireRole, sanitizeApiError } from "@/lib/api-auth";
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

interface LowAttStudentRow {
  id: string;
  name: string;
  phone: string | null;
  class_id: string;
  section_id: string | null;
  classes: { name?: string | null } | Array<{ name?: string | null }> | null;
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireRole(["super_admin", "admin", "class_teacher"]);
    if (auth instanceof NextResponse) return auth;
    const { supabase, user, role } = auth;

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

    const [{ data: stuRowsRaw, error: sErr }, { data: schoolInfo }] = await Promise.all([
      supabase.from("students").select("id, name, phone, class_id, section_id, classes(name)").in("id", studentIds),
      supabase.from("school_info").select("name").limit(1).maybeSingle(),
    ]);

    if (sErr) {
      return NextResponse.json(
        { success: false, error: sanitizeApiError(sErr, "Failed to load student contacts") },
        { status: 500 }
      );
    }

    const stuRows = (stuRowsRaw || []) as unknown as LowAttStudentRow[];

    // Enforce fail-closed class/section ownership for class_teacher
    if (role === "class_teacher") {
      const { data: assigned, error: assignErr } = await getAssignedClasses(supabase, user.id);
      if (assignErr) {
        return NextResponse.json(
          { success: false, error: sanitizeApiError(assignErr, "Failed to verify class permissions") },
          { status: 500 }
        );
      }
      const assignedPairs = new Set(assigned.map((a) => `${a.class_id}:${a.section_id}`));
      const outOfScope = stuRows.some(
        (s) => !s.section_id || !assignedPairs.has(`${s.class_id}:${s.section_id}`)
      );
      if (outOfScope || stuRows.length !== studentIds.length) {
        return NextResponse.json(
          { success: false, error: "Forbidden: You can only notify students in your assigned class and section" },
          { status: 403 }
        );
      }
    }

    const schoolName = schoolInfo?.name || "School";
    const todayBD = getBangladeshLocalDateString();
    const canonicalMonthKey = todayBD.slice(0, 7);
    const smsTag = `low_attendance:${canonicalMonthKey}`;
    const safeMonthLabel = monthLabel.replace(/[\r\n]/g, " ").trim();

    // Compute authoritative 30-day attendance rate server-side rather than trusting client-supplied rates
    const thirtyDaysAgoBD = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Dhaka",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date(Date.now() - 30 * 24 * 60 * 60 * 1000));

    const { data: attRows } = await supabase
      .from("attendance_records")
      .select("student_id, status")
      .in("student_id", studentIds)
      .gte("att_date", thirtyDaysAgoBD)
      .lte("att_date", todayBD);

    const serverAttMap = new Map<string, { attended: number; total: number }>();
    for (const r of attRows || []) {
      const st = (r.status || "").trim().toUpperCase();
      if (st === "LV" || st === "LEAVE") continue;
      const cur = serverAttMap.get(r.student_id) || { attended: 0, total: 0 };
      cur.total += 1;
      if (st === "P" || st === "PRESENT" || st === "L" || st === "LATE") {
        cur.attended += 1;
      }
      serverAttMap.set(r.student_id, cur);
    }

    const cooldownSet = new Set<string>();
    try {
      const { data: sentLogs, error: sentLogsError } = await (supabase as unknown as {
        from: (t: string) => {
          select: (c: string) => {
            eq: (c: string, v: string) => {
              eq: (c: string, v: string) => {
                in: (c: string, v: string[]) => Promise<{ data: Array<{ student_id: string }> | null; error?: unknown }>;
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
      if (sentLogsError && process.env.NODE_ENV === "production") {
        console.error("[LowAttendanceNotify] sms_logs cooldown check failed:", sentLogsError);
        return NextResponse.json(
          { success: false, error: "Unable to verify SMS cooldown state. Please try again later." },
          { status: 503 }
        );
      }
      for (const row of sentLogs || []) {
        if (row.student_id) cooldownSet.add(row.student_id);
      }
    } catch {
      // sms_logs table may not exist pre-migration
    }

    let sentCount = 0;
    let skippedCount = 0;
    const smsLogRows: Array<Record<string, unknown>> = [];

    for (const s of stuRows) {
      const phone = (s.phone || "").trim();
      if (!phone || cooldownSet.has(s.id)) {
        skippedCount++;
        continue;
      }
      const clsRel = Array.isArray(s.classes) ? s.classes[0] : s.classes;
      const verifiedClassName = clsRel?.name?.trim() || className;
      const serverStats = serverAttMap.get(s.id);
      // Fail safe: only send below-75% attendance alerts using authoritative server records
      if (!serverStats || serverStats.total === 0) {
        skippedCount++;
        continue;
      }
      const rate = Math.round((serverStats.attended / serverStats.total) * 100);
      if (rate >= 75) {
        skippedCount++;
        continue;
      }
      const msg = `${schoolName}: Attendance Alert for ${s.name} (${verifiedClassName}). Attendance in ${safeMonthLabel} is ${rate}% (below 75%). Please ensure regular class attendance.`;
      const res = await sendSms(phone, msg);
      if (res.success) {
        sentCount++;
        cooldownSet.add(s.id);
        smsLogRows.push({
          student_id: s.id,
          phone,
          sms_type: smsTag,
          message: msg,
          status: "sent",
          gateway: res.gateway || null,
          actor_id: user.id,
          sent_date: todayBD,
        });
      } else {
        skippedCount++;
      }
    }

    if (smsLogRows.length > 0) {
      try {
        await (supabase as unknown as {
          from: (t: string) => { insert: (r: unknown) => Promise<unknown> };
        })
          .from("sms_logs")
          .insert(smsLogRows);
      } catch {
        // ignore if sms_logs not migrated yet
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
