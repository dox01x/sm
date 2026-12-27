import { createHash, timingSafeEqual } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import type { PostgrestError } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { sanitizeApiError } from "@/lib/api-auth";
import { getDhakaYearMonth } from "@/lib/date-utils";
import { getBangladeshLocalDateString, getMonthName, isPaymentVoid } from "@/lib/finance-utils";
import { matchesClassName } from "@/lib/class-normalization";
import {
  calculateStudentOverdue,
  type PaymentRecord,
} from "@/lib/finance/due-calculator";
import { fetchAllPages } from "@/lib/supabase/fetch-all";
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

  const a = createHash("sha256").update(provided, "utf8").digest();
  const b = createHash("sha256").update(expected, "utf8").digest();
  if (!timingSafeEqual(a, b)) {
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

    type CronStudentRow = {
      id: string;
      name: string;
      roll: string;
      phone: string | null;
      residence_type?: string | null;
      uses_transport?: boolean | null;
      classes: { name?: string } | Array<{ name?: string }> | null;
    };
    type CronPaymentRow = PaymentRecord & {
      student_id: string | null;
    };
    type CronAttRow = {
      student_id: string | null;
      status: string | null;
    };

    const [
      { data: schoolInfo },
      studentsRes,
      { data: feeStructs, error: feeErr },
      paymentsRes,
      attRes,
    ] = await Promise.all([
      supabase.from("school_info").select("name, current_academic_year").limit(1).maybeSingle(),
      fetchAllPages<CronStudentRow>((from, to) =>
        supabase
          .from("students")
          .select("id, name, roll, phone, status, fees_start_month, residence_type, uses_transport, classes(name)")
          .order("id", { ascending: true })
          .range(from, to) as unknown as PromiseLike<{
            data: CronStudentRow[] | null;
            error: PostgrestError | null;
          }>
      ),
      supabase
        .from("fee_structure")
        .select("class_name, fee_type, amount")
        .eq("academic_year", String(year))
        .eq("is_active", true),
      fetchAllPages<CronPaymentRow>((from, to) =>
        supabase
          .from("tuition_payments")
          .select("id, student_id, year, month, fee_type, fee_details, amount_due, amount_paid, fine, discount, payment_date, status, note, void_reason")
          .eq("year", year)
          .order("id", { ascending: true })
          .range(from, to) as unknown as PromiseLike<{
            data: CronPaymentRow[] | null;
            error: PostgrestError | null;
          }>
      ),
      fetchAllPages<CronAttRow>((from, to) =>
        supabase
          .from("attendance_records")
          .select("student_id, status")
          .gte("att_date", thirtyDaysAgoBD)
          .lte("att_date", todayBD)
          .order("id", { ascending: true })
          .range(from, to) as unknown as PromiseLike<{
            data: CronAttRow[] | null;
            error: PostgrestError | null;
          }>
      ),
    ]);

    const firstQueryErr = studentsRes.error || feeErr || paymentsRes.error || attRes.error;
    if (firstQueryErr) {
      throw firstQueryErr;
    }

    const students = studentsRes.data || [];
    const yearPayments = paymentsRes.data || [];
    const recentAtt = attRes.data || [];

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

    // 1. Overdue Tuition Candidates (current month unpaid or partially paid)
    const paymentsByStudent = new Map<string, PaymentRecord[]>();
    for (const p of yearPayments || []) {
      if (!p.student_id || isPaymentVoid(p)) continue;
      const list = paymentsByStudent.get(p.student_id) || [];
      list.push(p);
      paymentsByStudent.set(p.student_id, list);
    }

    const activeFeeRows = feeStructs || [];
    const resolveStudentMonthlyFee = (st: CronStudentRow, clsName: string): number => {
      if (!clsName) return 0;
      const lowerCls = clsName.trim().toLowerCase();
      const exactClassFees = activeFeeRows.filter(
        (f) => f.class_name.trim().toLowerCase() === lowerCls
      );
      const classFees =
        exactClassFees.length > 0
          ? exactClassFees
          : activeFeeRows.filter((f) => matchesClassName(f.class_name, clsName));

      const isResidential = st.residence_type === "residential";
      const usesTransport = Boolean(st.uses_transport);

      let totalMonthly = 0;
      for (const f of classFees) {
        const fType = (f.fee_type || "").toLowerCase().trim();
        if (fType === "tuition" || fType === "tuition fee") {
          totalMonthly += Number(f.amount || 0);
        } else if ((fType === "hostel" || fType === "boarding") && isResidential) {
          totalMonthly += Number(f.amount || 0);
        } else if (fType === "transport" && usesTransport) {
          totalMonthly += Number(f.amount || 0);
        }
      }
      return totalMonthly;
    };

    const overdueTargets: Array<{ id: string; name: string; phone: string; amount: number }> = [];
    for (const st of students || []) {
      const statusVal = String((st as { status?: string | null }).status || "active").trim().toLowerCase();
      if (statusVal !== "active") continue;
      const startMonth = Math.max(1, Number((st as { fees_start_month?: number | null }).fees_start_month) || 1);
      if (month < startMonth) continue;

      const clsObj = Array.isArray(st.classes) ? st.classes[0] : st.classes;
      const clsName = (clsObj?.name || "").trim();
      const rate = resolveStudentMonthlyFee(st, clsName);
      if (rate <= 0) continue;

      const isResidential = st.residence_type === "residential";
      const usesTransport = Boolean(st.uses_transport);
      const monthlyFeeMatcher = (ft: string) => {
        const lower = ft.toLowerCase().trim();
        if (lower === "tuition" || lower === "tuition fee") return true;
        if ((lower === "hostel" || lower === "boarding") && isResidential) return true;
        if (lower === "transport" && usesTransport) return true;
        return false;
      };

      const overdueInfo = calculateStudentOverdue({
        student: { id: st.id, name: st.name, roll: st.roll, phone: st.phone },
        className: clsName,
        month,
        year,
        scheduledFee: rate,
        payments: paymentsByStudent.get(st.id) || [],
        monthlyFeeMatcher,
      });
      if (!overdueInfo || overdueInfo.outstanding <= 0) continue;

      const phone = (st.phone || "").trim();
      overdueTargets.push({ id: st.id, name: st.name, phone, amount: overdueInfo.outstanding });
    }

    let overdueSmsSent = 0;
    const overdueLogRows: Array<Record<string, unknown>> = [];
    if (!dryRun) {
      for (const target of overdueTargets) {
        if (overdueSmsSent >= 50) break;
        if (!target.phone || overdueCooldown.has(target.id)) continue;
        const msg = `${schoolName}: Friendly reminder that ${monthLabel} ${year} tuition fee (BDT ${target.amount}) for ${target.name} is due. Please ignore if already paid.`;
        const res = await sendSms(target.phone, msg);
        if (res.success) {
          overdueSmsSent++;
          overdueCooldown.add(target.id);
          overdueLogRows.push({
            student_id: target.id,
            phone: target.phone,
            sms_type: "cron_overdue_reminder",
            message: msg,
            status: "sent",
            gateway: res.gateway || null,
            sent_date: todayBD,
          });
        }
      }
      if (overdueLogRows.length > 0) {
        try {
          await dynamicClient.from("sms_logs").insert(overdueLogRows);
        } catch {
          // ignore if sms_logs table unavailable
        }
      }
    }

    // 2. Low Attendance (<75% over trailing 30 days, min 5 marked days; approved leave LV excluded)
    const attCounts = new Map<string, { present: number; total: number }>();
    for (const row of recentAtt) {
      if (!row.student_id) continue;
      const normStatus = (row.status || "").trim().toUpperCase();
      if (normStatus === "LV" || normStatus === "LEAVE") continue;
      const cur = attCounts.get(row.student_id) || { present: 0, total: 0 };
      cur.total += 1;
      if (normStatus === "P" || normStatus === "PRESENT" || normStatus === "L" || normStatus === "LATE") {
        cur.present += 1;
      }
      attCounts.set(row.student_id, cur);
    }

    const lowAttTargets: Array<{ id: string; name: string; phone: string; rate: number }> = [];
    for (const st of students) {
      const statusVal = String((st as { status?: string | null }).status || "active").trim().toLowerCase();
      if (statusVal !== "active") continue;
      const stats = attCounts.get(st.id);
      if (!stats || stats.total < 5) continue;
      const rate = Math.round((stats.present / stats.total) * 100);
      if (rate < 75) {
        lowAttTargets.push({ id: st.id, name: st.name, phone: (st.phone || "").trim(), rate });
      }
    }

    let lowAttendanceSmsSent = 0;
    const lowAttLogRows: Array<Record<string, unknown>> = [];
    if (!dryRun) {
      for (const target of lowAttTargets) {
        if (lowAttendanceSmsSent >= 50) break;
        if (!target.phone || attCooldown.has(target.id)) continue;
        const msg = `${schoolName}: 30-day attendance for ${target.name} is ${target.rate}% (below 75%). Kindly ensure regular school attendance.`;
        const res = await sendSms(target.phone, msg);
        if (res.success) {
          lowAttendanceSmsSent++;
          attCooldown.add(target.id);
          lowAttLogRows.push({
            student_id: target.id,
            phone: target.phone,
            sms_type: "cron_low_attendance",
            message: msg,
            status: "sent",
            gateway: res.gateway || null,
            sent_date: todayBD,
          });
        }
      }
      if (lowAttLogRows.length > 0) {
        try {
          await dynamicClient.from("sms_logs").insert(lowAttLogRows);
        } catch {
          // ignore if sms_logs table unavailable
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
