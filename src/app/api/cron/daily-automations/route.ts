import { timingSafeEqual } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { sanitizeApiError } from "@/lib/api-auth";
import { getDhakaYearMonth } from "@/lib/date-utils";
import { getBangladeshLocalDateString, getMonthName, isPaymentVoid } from "@/lib/finance-utils";
import { matchesClassName } from "@/lib/class-normalization";
import { isMonthlyFee } from "@/lib/finance/due-calculator";
import { sendSms } from "@/lib/sms-gateway";

export const dynamic = "force-dynamic";

function verifyCronAuth(req: NextRequest): { ok: true } | { ok: false; status: number; error: string } {
  const expected = process.env.CRON_SECRET?.trim();
  if (!expected) {
    return { ok: false, status: 503, error: "CRON_SECRET is not configured on this server" };
  }

  const authHeader = req.headers.get("authorization") || "";
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  const provided = match?.[1]?.trim() || "";
  if (!provided) {
    return { ok: false, status: 401, error: "Missing Bearer authorization token" };
  }

  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return { ok: false, status: 401, error: "Unauthorized" };
  }

  return { ok: true };
}

function getDhakaDateNDaysAgo(days: number): string {
  const dt = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Dhaka",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(dt);
}

interface DynamicSmsLogs {
  from: (t: string) => {
    select: (c: string) => {
      eq: (c: string, v: string) => {
        gte: (c: string, v: string) => Promise<{ data: Array<{ student_id: string }> | null }>;
      };
    };
    insert: (row: unknown) => Promise<unknown>;
  };
}

async function runDailyAutomations(req: NextRequest) {
  const authCheck = verifyCronAuth(req);
  if (!authCheck.ok) {
    return NextResponse.json({ success: false, error: authCheck.error }, { status: authCheck.status });
  }

  const dryRun = req.nextUrl.searchParams.get("dryRun") === "true";

  try {
    const supabase = createAdminClient();
    const todayBD = getBangladeshLocalDateString();
    const sevenDaysAgoBD = getDhakaDateNDaysAgo(7);
    const thirtyDaysAgoBD = getDhakaDateNDaysAgo(30);
    const { year, month } = getDhakaYearMonth();
    const monthLabel = getMonthName(month);

    const [
      { data: schoolInfo },
      { data: students },
      { data: feeStructs },
      { data: yearPayments },
      { data: recentAtt },
    ] = await Promise.all([
      supabase.from("school_info").select("name, current_academic_year").limit(1).maybeSingle(),
      supabase.from("students").select("id, name, roll, phone, classes(name)"),
      supabase
        .from("fee_structure")
        .select("class_name, fee_type, amount")
        .eq("academic_year", String(year))
        .eq("is_active", true),
      supabase
        .from("tuition_payments")
        .select("student_id, month, fee_type, amount_paid, status")
        .eq("year", year),
      supabase
        .from("attendance_records")
        .select("student_id, status")
        .gte("date", thirtyDaysAgoBD)
        .lte("date", todayBD),
    ]);

    const schoolName = schoolInfo?.name || "School";
    const dynamicClient = supabase as unknown as DynamicSmsLogs;

    // Preload 7-day SMS cooldown sets (fails open cleanly if sms_logs table is absent)
    const overdueCooldown = new Set<string>();
    const attCooldown = new Set<string>();
    try {
      const [{ data: oLogs }, { data: aLogs }] = await Promise.all([
        dynamicClient
          .from("sms_logs")
          .select("student_id")
          .eq("sms_type", "cron_overdue_reminder")
          .gte("sent_date", sevenDaysAgoBD),
        dynamicClient
          .from("sms_logs")
          .select("student_id")
          .eq("sms_type", "cron_low_attendance")
          .gte("sent_date", sevenDaysAgoBD),
      ]);
      for (const r of oLogs || []) if (r.student_id) overdueCooldown.add(r.student_id);
      for (const r of aLogs || []) if (r.student_id) attCooldown.add(r.student_id);
    } catch {
      // sms_logs table may not exist pre-migration
    }

    // 1. Overdue Tuition Candidates (current month unpaid)
    const paidForMonth = new Set<string>();
    for (const p of yearPayments || []) {
      if (
        p.student_id &&
        p.month === month &&
        Number(p.amount_paid || 0) > 0 &&
        !isPaymentVoid(p)
      ) {
        paidForMonth.add(p.student_id);
      }
    }

    const monthlyRateByClass = new Map<string, number>();
    for (const fs of feeStructs || []) {
      if (isMonthlyFee(fs.fee_type)) {
        const key = fs.class_name.trim().toLowerCase();
        monthlyRateByClass.set(key, (monthlyRateByClass.get(key) || 0) + Number(fs.amount || 0));
      }
    }

    const overdueTargets: Array<{ id: string; name: string; phone: string; amount: number }> = [];
    for (const st of students || []) {
      if (paidForMonth.has(st.id)) continue;
      const clsName = ((st.classes as unknown as { name?: string } | null)?.name || "").trim();
      let rate = monthlyRateByClass.get(clsName.toLowerCase()) ?? 0;
      if (rate <= 0 && clsName) {
        for (const [k, v] of monthlyRateByClass.entries()) {
          if (matchesClassName(k, clsName)) {
            rate = v;
            break;
          }
        }
      }
      if (rate <= 0) continue;
      const phone = (st.phone || "").trim();
      overdueTargets.push({ id: st.id, name: st.name, phone, amount: rate });
    }

    let overdueSmsSent = 0;
    if (!dryRun) {
      for (const target of overdueTargets) {
        if (overdueSmsSent >= 50) break;
        if (!target.phone || overdueCooldown.has(target.id)) continue;
        const msg = `${schoolName}: Friendly reminder that ${monthLabel} ${year} tuition fee (BDT ${target.amount}) for ${target.name} is due. Please ignore if already paid.`;
        const res = await sendSms(target.phone, msg);
        if (res.success) {
          overdueSmsSent++;
          overdueCooldown.add(target.id);
          try {
            await dynamicClient.from("sms_logs").insert({
              student_id: target.id,
              phone: target.phone,
              sms_type: "cron_overdue_reminder",
              message: msg,
              status: "sent",
              gateway: res.gateway || null,
              sent_date: todayBD,
            });
          } catch {
            // ignore if sms_logs table unavailable
          }
        }
      }
    }

    // 2. Low Attendance (<75% over trailing 30 days, min 5 marked days)
    const attCounts = new Map<string, { present: number; total: number }>();
    for (const row of recentAtt || []) {
      if (!row.student_id) continue;
      const cur = attCounts.get(row.student_id) || { present: 0, total: 0 };
      cur.total += 1;
      if (row.status === "present" || row.status === "late") {
        cur.present += 1;
      }
      attCounts.set(row.student_id, cur);
    }

    const lowAttTargets: Array<{ id: string; name: string; phone: string; rate: number }> = [];
    for (const st of students || []) {
      const stats = attCounts.get(st.id);
      if (!stats || stats.total < 5) continue;
      const rate = Math.round((stats.present / stats.total) * 100);
      if (rate < 75) {
        lowAttTargets.push({ id: st.id, name: st.name, phone: (st.phone || "").trim(), rate });
      }
    }

    let lowAttendanceSmsSent = 0;
    if (!dryRun) {
      for (const target of lowAttTargets) {
        if (lowAttendanceSmsSent >= 50) break;
        if (!target.phone || attCooldown.has(target.id)) continue;
        const msg = `${schoolName}: 30-day attendance for ${target.name} is ${target.rate}% (below 75%). Kindly ensure regular school attendance.`;
        const res = await sendSms(target.phone, msg);
        if (res.success) {
          lowAttendanceSmsSent++;
          attCooldown.add(target.id);
          try {
            await dynamicClient.from("sms_logs").insert({
              student_id: target.id,
              phone: target.phone,
              sms_type: "cron_low_attendance",
              message: msg,
              status: "sent",
              gateway: res.gateway || null,
              sent_date: todayBD,
            });
          } catch {
            // ignore if sms_logs table unavailable
          }
        }
      }
    }

    return NextResponse.json({
      success: true,
      dryRun,
      date: todayBD,
      month,
      year,
      overdueFound: overdueTargets.length,
      overdueSmsSent,
      lowAttendanceFound: lowAttTargets.length,
      lowAttendanceSmsSent,
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: sanitizeApiError(err, "Daily automations failed") },
      { status: 500 }
    );
  }
}

export async function GET(req: NextRequest) {
  return runDailyAutomations(req);
}

export async function POST(req: NextRequest) {
  return runDailyAutomations(req);
}
