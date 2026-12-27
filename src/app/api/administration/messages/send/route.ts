import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAssignedClasses, requireRole, sanitizeApiError } from "@/lib/api-auth";
import { checkDistributedRateLimit } from "@/lib/rate-limit";
import { getValidatedEnv } from "@/lib/env";
import { getBangladeshLocalDateString } from "@/lib/finance-utils";
import { sendAbsenceAlertSms, sendSms } from "@/lib/sms-gateway";
import { isStudentActive } from "@/lib/students/status";

export const dynamic = "force-dynamic";

const broadcastSchema = z.object({
  audience: z.enum([
    "class_guardians",
    "selected_students",
    "teachers",
    "staff",
    "direct_phones",
    "absence_today",
  ]),
  class_id: z.string().uuid().optional().nullable(),
  student_ids: z.array(z.string().uuid()).max(200).optional(),
  teacher_ids: z.array(z.string().uuid()).max(200).optional(),
  staff_ids: z.array(z.string().uuid()).max(200).optional(),
  phones: z.array(z.string().trim().min(7).max(25)).max(50).optional(),
  message: z.string().trim().min(2, "Message text is required").max(900).optional(),
  sms_type: z.string().trim().max(60).optional(),
});

function interpolateTemplate(
  template: string,
  vars: { studentName?: string; className?: string; schoolName: string }
): string {
  return template
    .replace(/\{student_name\}/gi, vars.studentName || "Student")
    .replace(/\{class_name\}/gi, vars.className || "")
    .replace(/\{school_name\}/gi, vars.schoolName);
}

export async function GET() {
  const auth = await requireRole([
    "super_admin",
    "admin",
    "accountant",
    "exam_controller",
    "class_teacher",
  ]);
  if (auth instanceof NextResponse) return auth;

  const env = getValidatedEnv();
  const gateway = (process.env.SMS_GATEWAY || env.SMS_GATEWAY || "none").toLowerCase().trim();
  const hasApiKey = Boolean(env.SMS_API_KEY && env.SMS_API_KEY.trim().length > 0);
  const configured = gateway !== "none" && hasApiKey;
  const mockMode = !configured && (process.env.NODE_ENV === "development" || process.env.NODE_ENV === "test");

  const todayBD = getBangladeshLocalDateString();
  const thirtyDaysAgoBD = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Dhaka",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(Date.now() - 30 * 24 * 60 * 60 * 1000));

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = auth.supabase as unknown as { from: (t: string) => any };

  let assignedPairsForGet: Set<string> | null = null;
  let assignedClassIdsForGet: string[] | null = null;
  if (auth.role === "class_teacher") {
    const { data: assigned } = await getAssignedClasses(auth.supabase, auth.user.id);
    assignedClassIdsForGet = Array.from(new Set(assigned.map((a) => a.class_id)));
    assignedPairsForGet = new Set(assigned.map((a) => `${a.class_id}:${a.section_id}`));
  }

  const [schoolRes, todayLogsRes, monthLogsRes, threadsRes] = await Promise.all([
    auth.supabase.from("school_info").select("name").limit(1).maybeSingle(),
    db
      .from("sms_logs")
      .select("id", { count: "exact", head: true })
      .eq("sent_date", todayBD)
      .eq("status", "sent"),
    db
      .from("sms_logs")
      .select("id", { count: "exact", head: true })
      .gte("sent_date", thirtyDaysAgoBD)
      .eq("status", "sent"),
    auth.role === "super_admin" || auth.role === "admin"
      ? db.from("message_threads").select("id, unread_count, status").eq("status", "open")
      : auth.role === "class_teacher" && assignedClassIdsForGet && assignedClassIdsForGet.length > 0
        ? db
            .from("message_threads")
            .select("id, unread_count, status, class_id, students(class_id, section_id)")
            .eq("status", "open")
            .in("class_id", assignedClassIdsForGet)
        : Promise.resolve({ data: [] }),
  ]);

  const rawThreads = Array.isArray(threadsRes?.data)
    ? (threadsRes.data as Array<{
        unread_count?: number;
        class_id?: string | null;
        students?: { class_id?: string | null; section_id?: string | null } | Array<{ class_id?: string | null; section_id?: string | null }> | null;
      }>)
    : [];
  const openThreads = assignedPairsForGet
    ? rawThreads.filter((t) => {
        const stu = Array.isArray(t.students) ? t.students[0] : t.students;
        if (stu?.class_id && stu?.section_id) {
          return assignedPairsForGet!.has(`${stu.class_id}:${stu.section_id}`);
        }
        return Boolean(t.class_id && assignedClassIdsForGet?.includes(t.class_id));
      })
    : rawThreads;
  const unreadThreads = openThreads.filter((t) => Number(t.unread_count || 0) > 0).length;
  const unreadMessages = openThreads.reduce((sum, t) => sum + Number(t.unread_count || 0), 0);

  return NextResponse.json({
    success: true,
    gateway: {
      provider: gateway,
      configured,
      mockMode,
      senderId: env.SMS_SENDER_ID || "BMM",
    },
    schoolName: schoolRes.data?.name || "Basurhat Model Madrasah",
    stats: {
      sentToday: Number(todayLogsRes?.count || 0),
      sentLast30Days: Number(monthLogsRes?.count || 0),
      openThreads: openThreads.length,
      unreadThreads,
      unreadMessages,
    },
  });
}

export async function POST(req: NextRequest) {
  const auth = await requireRole([
    "super_admin",
    "admin",
    "accountant",
    "exam_controller",
    "class_teacher",
  ]);
  if (auth instanceof NextResponse) return auth;

  const rl = await checkDistributedRateLimit({
    key: `messages_send:user:${auth.user.id}`,
    maxAttempts: 20,
    windowSeconds: 300,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { success: false, error: "Too many message dispatches. Please wait before retrying." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfter || 60) } }
    );
  }

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return NextResponse.json({ success: false, error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = broadcastSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { success: false, error: parsed.error.issues[0]?.message || "Invalid message payload" },
      { status: 400 }
    );
  }

  const { audience, class_id, student_ids, teacher_ids, staff_ids, phones, message, sms_type } =
    parsed.data;

  // Enforce role permissions per audience
  if (
    (audience === "teachers" || audience === "staff") &&
    !["super_admin", "admin", "exam_controller"].includes(auth.role)
  ) {
    return NextResponse.json(
      { success: false, error: "Forbidden: Only administrators or exam controllers can message staff" },
      { status: 403 }
    );
  }
  if (
    audience === "absence_today" &&
    !["super_admin", "admin", "class_teacher"].includes(auth.role)
  ) {
    return NextResponse.json(
      { success: false, error: "Forbidden: Only administrators or class teachers can send absence alerts" },
      { status: 403 }
    );
  }
  if (
    audience === "direct_phones" &&
    !["super_admin", "admin", "accountant", "exam_controller"].includes(auth.role)
  ) {
    return NextResponse.json(
      { success: false, error: "Forbidden: Direct phone messaging is restricted to office staff and administrators" },
      { status: 403 }
    );
  }

  if (audience !== "absence_today" && (!message || message.trim().length < 2)) {
    return NextResponse.json(
      { success: false, error: "Message text is required" },
      { status: 400 }
    );
  }

  const { data: schoolInfo } = await auth.supabase
    .from("school_info")
    .select("name")
    .limit(1)
    .maybeSingle();
  const schoolName = schoolInfo?.name || "Basurhat Model Madrasah";
  const todayBD = getBangladeshLocalDateString();

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = auth.supabase as unknown as { from: (t: string) => any };

  type RecipientTarget = {
    studentId?: string | null;
    name: string;
    className?: string;
    phone: string;
  };

  let targets: RecipientTarget[] = [];
  let resolvedSmsType = sms_type || "broadcast";

  if (audience === "absence_today") {
    resolvedSmsType = "absence";
    const ids = Array.from(new Set(student_ids || []));
    if (ids.length === 0) {
      return NextResponse.json(
        { success: false, error: "Select at least one absent student to notify" },
        { status: 400 }
      );
    }

    const { data: stuRows, error: stuErr } = await auth.supabase
      .from("students")
      .select("id, name, phone, class_id, section_id, classes(name)")
      .in("id", ids);

    if (stuErr) {
      return NextResponse.json(
        { success: false, error: sanitizeApiError(stuErr, "Failed to load students") },
        { status: 500 }
      );
    }

    if (auth.role === "class_teacher") {
      const { data: assigned } = await getAssignedClasses(auth.supabase, auth.user.id);
      const assignedPairs = new Set(assigned.map((a) => `${a.class_id}:${a.section_id}`));
      const outOfScope = (stuRows || []).some(
        (s) => !s.section_id || !assignedPairs.has(`${s.class_id}:${s.section_id}`)
      );
      if (outOfScope) {
        return NextResponse.json(
          { success: false, error: "Forbidden: Students must belong to your assigned class and section" },
          { status: 403 }
        );
      }
    }

    // Cooldown check: avoid duplicate absence SMS on the same day
    const cooldownSet = new Set<string>();
    try {
      const { data: existing } = await db
        .from("sms_logs")
        .select("student_id")
        .in("sms_type", ["absence", "absence_alert"])
        .eq("sent_date", todayBD)
        .in("student_id", ids);
      for (const r of existing || []) {
        if (r.student_id) cooldownSet.add(r.student_id);
      }
    } catch {
      // ignore if table missing
    }

    let sentCount = 0;
    let skippedCooldown = 0;
    let skippedNoPhone = 0;
    let failedCount = 0;
    const smsLogs: Array<Record<string, unknown>> = [];

    for (const s of stuRows || []) {
      const phone = (s.phone || "").trim();
      if (!phone || phone.length < 8) {
        skippedNoPhone++;
        continue;
      }
      if (cooldownSet.has(s.id)) {
        skippedCooldown++;
        continue;
      }
      cooldownSet.add(s.id);
      const res = await sendAbsenceAlertSms({
        phone,
        studentName: s.name,
        date: todayBD,
        schoolName,
      });
      if (res.success) {
        sentCount++;
        smsLogs.push({
          student_id: s.id,
          phone,
          sms_type: "absence",
          message: `${schoolName}: Dear Guardian, ${s.name} was marked ABSENT today, ${todayBD}.`,
          status: "sent",
          gateway: res.gateway || null,
          actor_id: auth.synthetic ? null : auth.user.id,
          sent_date: todayBD,
        });
      } else {
        failedCount++;
      }
    }

    if (smsLogs.length > 0) {
      try {
        await db.from("sms_logs").insert(smsLogs);
      } catch {
        // non-blocking
      }
    }

    return NextResponse.json({
      success: true,
      data: { sentCount, skippedCooldown, skippedNoPhone, failedCount },
      message: `Sent ${sentCount} absence alert(s)${
        skippedCooldown ? `, ${skippedCooldown} already notified today` : ""
      }${skippedNoPhone ? `, ${skippedNoPhone} missing phone` : ""}`,
    });
  }

  if (audience === "class_guardians") {
    resolvedSmsType = sms_type || "broadcast_class";
    let query = auth.supabase
      .from("students")
      .select("id, name, phone, status, class_id, section_id, classes(name)")
      .order("name", { ascending: true })
      .limit(500);

    let assignedPairs: Set<string> | null = null;
    if (auth.role === "class_teacher") {
      const { data: assigned, error: assignErr } = await getAssignedClasses(auth.supabase, auth.user.id);
      if (assignErr) {
        return NextResponse.json(
          { success: false, error: sanitizeApiError(assignErr, "Failed to verify assigned classes") },
          { status: 500 }
        );
      }
      const assignedClassIds = Array.from(new Set(assigned.map((a) => a.class_id)));
      assignedPairs = new Set(assigned.map((a) => `${a.class_id}:${a.section_id}`));
      if (assignedClassIds.length === 0) {
        return NextResponse.json({ success: false, error: "No assigned classes found" }, { status: 403 });
      }
      if (class_id && !assignedClassIds.includes(class_id)) {
        return NextResponse.json({ success: false, error: "Forbidden class selection" }, { status: 403 });
      }
      query = class_id ? query.eq("class_id", class_id) : query.in("class_id", assignedClassIds);
    } else if (class_id) {
      query = query.eq("class_id", class_id);
    }

    const { data: rows, error } = await query;
    if (error) {
      return NextResponse.json(
        { success: false, error: sanitizeApiError(error, "Failed to load class recipients") },
        { status: 500 }
      );
    }
    const scopedRows = (rows || []).filter((s) => {
      if (!isStudentActive((s as { status?: string | null }).status)) return false;
      if (assignedPairs && (!s.section_id || !assignedPairs.has(`${s.class_id}:${s.section_id}`))) {
        return false;
      }
      return true;
    });
    targets = scopedRows.map((s) => {
      const cls = Array.isArray(s.classes) ? s.classes[0] : s.classes;
      return {
        studentId: s.id,
        name: s.name,
        className: cls?.name || "",
        phone: (s.phone || "").trim(),
      };
    });
  } else if (audience === "selected_students") {
    resolvedSmsType = sms_type || "broadcast_student";
    const ids = Array.from(new Set(student_ids || []));
    if (ids.length === 0) {
      return NextResponse.json(
        { success: false, error: "Select at least one student" },
        { status: 400 }
      );
    }
    const { data: rows, error } = await auth.supabase
      .from("students")
      .select("id, name, phone, class_id, section_id, classes(name)")
      .in("id", ids);
    if (error) {
      return NextResponse.json(
        { success: false, error: sanitizeApiError(error, "Failed to load selected students") },
        { status: 500 }
      );
    }
    if (auth.role === "class_teacher") {
      const { data: assigned } = await getAssignedClasses(auth.supabase, auth.user.id);
      const assignedPairs = new Set(assigned.map((a) => `${a.class_id}:${a.section_id}`));
      const outOfScope = (rows || []).some(
        (s) => !s.section_id || !assignedPairs.has(`${s.class_id}:${s.section_id}`)
      );
      if (outOfScope) {
        return NextResponse.json({ success: false, error: "Forbidden student selection" }, { status: 403 });
      }
    }
    targets = (rows || []).map((s) => {
      const cls = Array.isArray(s.classes) ? s.classes[0] : s.classes;
      return {
        studentId: s.id,
        name: s.name,
        className: cls?.name || "",
        phone: (s.phone || "").trim(),
      };
    });
  } else if (audience === "teachers") {
    resolvedSmsType = sms_type || "broadcast_teacher";
    let q = auth.supabase.from("teachers").select("id, name, phone").order("name").limit(200);
    if (teacher_ids && teacher_ids.length > 0) {
      q = q.in("id", teacher_ids);
    }
    const { data: rows, error } = await q;
    if (error) {
      return NextResponse.json(
        { success: false, error: sanitizeApiError(error, "Failed to load teachers") },
        { status: 500 }
      );
    }
    targets = (rows || []).map((t) => ({
      studentId: null,
      name: t.name,
      phone: (t.phone || "").trim(),
    }));
  } else if (audience === "staff") {
    resolvedSmsType = sms_type || "broadcast_staff";
    let q = auth.supabase.from("staffs").select("id, name, phone").order("name").limit(200);
    if (staff_ids && staff_ids.length > 0) {
      q = q.in("id", staff_ids);
    }
    const { data: rows, error } = await q;
    if (error) {
      return NextResponse.json(
        { success: false, error: sanitizeApiError(error, "Failed to load office staff") },
        { status: 500 }
      );
    }
    targets = (rows || []).map((st) => ({
      studentId: null,
      name: st.name,
      phone: (st.phone || "").trim(),
    }));
  } else if (audience === "direct_phones") {
    resolvedSmsType = sms_type || "direct_sms";
    const list = Array.from(new Set((phones || []).map((p) => p.trim()).filter(Boolean)));
    if (list.length === 0) {
      return NextResponse.json(
        { success: false, error: "Enter at least one phone number" },
        { status: 400 }
      );
    }
    targets = list.map((p) => ({ studentId: null, name: p, phone: p }));
  }

  let sentCount = 0;
  let skippedNoPhone = 0;
  let failedCount = 0;
  const logRows: Array<Record<string, unknown>> = [];
  const seenPhones = new Set<string>();

  for (const target of targets.slice(0, 200)) {
    if (!target.phone || target.phone.length < 8) {
      skippedNoPhone++;
      continue;
    }
    // Avoid sending duplicate identical broadcast SMS to the same phone number (e.g., siblings)
    // unless template uses {student_name}
    const usesStudentVar = /\{student_name\}/i.test(message || "");
    const phoneKey = target.phone.replace(/\D/g, "").slice(-10);
    if (!usesStudentVar && seenPhones.has(phoneKey)) {
      continue;
    }
    seenPhones.add(phoneKey);

    const rendered = interpolateTemplate(message || "", {
      studentName: target.name,
      className: target.className,
      schoolName,
    });
    const res = await sendSms(target.phone, rendered);
    if (res.success) {
      sentCount++;
      logRows.push({
        student_id: target.studentId || null,
        phone: target.phone,
        sms_type: resolvedSmsType,
        message: rendered,
        status: "sent",
        gateway: res.gateway || null,
        actor_id: auth.synthetic ? null : auth.user.id,
        sent_date: todayBD,
      });
    } else {
      failedCount++;
      logRows.push({
        student_id: target.studentId || null,
        phone: target.phone,
        sms_type: resolvedSmsType,
        message: rendered,
        status: "failed",
        gateway: res.gateway || null,
        actor_id: auth.synthetic ? null : auth.user.id,
        sent_date: todayBD,
      });
    }
  }

  if (logRows.length > 0) {
    try {
      await db.from("sms_logs").insert(logRows);
    } catch {
      // non-blocking
    }
  }

  return NextResponse.json({
    success: true,
    data: { sentCount, failedCount, skippedNoPhone },
    message:
      sentCount > 0
        ? `Sent ${sentCount} message(s)${failedCount ? `, ${failedCount} failed` : ""}${
            skippedNoPhone ? `, ${skippedNoPhone} missing phone` : ""
          }`
        : failedCount > 0
          ? `SMS gateway could not deliver (${failedCount} failed). Check SMS gateway settings or use Mobile SIM SMS / WhatsApp.`
          : "No recipients with valid phone numbers found.",
  });
}
