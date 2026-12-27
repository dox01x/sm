import { NextRequest, NextResponse } from "next/server";
import { requireRole, sanitizeApiError } from "@/lib/api-auth";
import { getBangladeshLocalDateString } from "@/lib/finance-utils";

export const dynamic = "force-dynamic";

function classifySmsCategory(smsType: string): string {
  const t = (smsType || "").toLowerCase();
  if (t.includes("overdue")) return "overdue";
  if (t.includes("absence") || t.includes("attendance")) return "attendance";
  if (t.includes("exam_duty")) return "exam_duty";
  if (t.includes("result_publish")) return "result_publish";
  if (t.includes("payment") || t.includes("tuition") || t.includes("receipt")) return "payment";
  if (t.includes("salary") || t.includes("payroll")) return "salary";
  if (t.includes("thread")) return "thread";
  if (t.includes("broadcast") || t.includes("direct")) return "broadcast";
  return "other";
}

export async function GET(req: NextRequest) {
  const auth = await requireRole([
    "super_admin",
    "admin",
    "accountant",
    "exam_controller",
    "class_teacher",
  ]);
  if (auth instanceof NextResponse) return auth;

  const url = req.nextUrl;
  const category = url.searchParams.get("category") || "all";
  const status = url.searchParams.get("status") || "all";
  const days = url.searchParams.get("days") || "30";
  const q = (url.searchParams.get("q") || "").trim().toLowerCase();

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = auth.supabase as unknown as { from: (t: string) => any };

  let query = db
    .from("sms_logs")
    .select("id, student_id, phone, sms_type, message, status, gateway, sent_date, created_at, students(name, roll)")
    .order("created_at", { ascending: false })
    .limit(250);

  if (status === "sent" || status === "failed") {
    query = query.eq("status", status);
  }

  if (days !== "all") {
    const daysNum = Math.max(1, Math.min(365, Number(days) || 30));
    const cutoff = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Dhaka",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date(Date.now() - daysNum * 24 * 60 * 60 * 1000));
    query = query.gte("sent_date", cutoff);
  }

  const { data, error } = await query;
  if (error) {
    return NextResponse.json(
      { success: false, error: sanitizeApiError(error, "Failed to load message delivery log") },
      { status: 500 }
    );
  }

  type RawLog = {
    id: string;
    student_id: string | null;
    phone: string;
    sms_type: string;
    message: string;
    status: string;
    gateway: string | null;
    sent_date: string;
    created_at: string;
    students?: { name?: string | null; roll?: string | null } | Array<{ name?: string | null; roll?: string | null }> | null;
  };

  const normalized = ((data || []) as RawLog[]).map((row) => {
    const stu = Array.isArray(row.students) ? row.students[0] : row.students;
    return {
      id: row.id,
      student_id: row.student_id,
      student_name: stu?.name || null,
      student_roll: stu?.roll || null,
      phone: row.phone,
      sms_type: row.sms_type,
      category: classifySmsCategory(row.sms_type),
      message: row.message,
      status: row.status,
      gateway: row.gateway,
      sent_date: row.sent_date,
      created_at: row.created_at,
    };
  });

  const filtered = normalized.filter((item) => {
    if (category !== "all" && item.category !== category) return false;
    if (q) {
      const hay = `${item.student_name || ""} ${item.phone} ${item.message} ${item.sms_type}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const todayBD = getBangladeshLocalDateString();
  const summary = {
    total: filtered.length,
    sentToday: normalized.filter((r) => r.sent_date === todayBD && r.status === "sent").length,
    sentCount: filtered.filter((r) => r.status === "sent").length,
    failedCount: filtered.filter((r) => r.status === "failed").length,
  };

  return NextResponse.json({
    success: true,
    logs: filtered,
    summary,
  });
}
