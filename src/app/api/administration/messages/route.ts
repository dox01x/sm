import { NextResponse } from "next/server";
import { z } from "zod";
import { getAssignedClasses, requireRole, sanitizeApiError } from "@/lib/api-auth";
import { checkDistributedRateLimit } from "@/lib/rate-limit";
import { getBangladeshLocalDateString } from "@/lib/finance-utils";
import { sendSms } from "@/lib/sms-gateway";

export const dynamic = "force-dynamic";

const createThreadSchema = z.object({
  action: z.literal("create_thread"),
  subject: z.string().trim().min(2, "Subject is required").max(160),
  student_id: z.string().uuid("Please select a student"),
  teacher_id: z.string().uuid().nullable().optional(),
  body: z.string().trim().min(1, "Message text is required").max(2000),
  also_send_sms: z.boolean().optional().default(false),
});

const replySchema = z.object({
  action: z.literal("reply").optional(),
  thread_id: z.string().uuid("Valid thread ID is required"),
  body: z.string().trim().min(1, "Reply message is required").max(2000),
  also_send_sms: z.boolean().optional().default(false),
});

const patchSchema = z.object({
  thread_id: z.string().uuid("Valid thread ID is required"),
  status: z.enum(["open", "archived"]),
});

export async function GET(req: Request) {
  const auth = await requireRole(["super_admin", "admin", "class_teacher"]);
  if (auth instanceof NextResponse) return auth;

  const url = new URL(req.url);
  const teacherId = url.searchParams.get("teacher_id") || "";
  const classId = url.searchParams.get("class_id") || "";
  const status = url.searchParams.get("status") || "open";
  const search = url.searchParams.get("q")?.trim() || "";
  const threadId = url.searchParams.get("thread_id") || "";

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = auth.supabase as unknown as { from: (t: string) => any };

  let assignedClassIds: string[] | null = null;
  let assignedPairs: Set<string> | null = null;
  if (auth.role === "class_teacher") {
    const { data: assigned, error: assignErr } = await getAssignedClasses(auth.supabase, auth.user.id);
    if (assignErr) {
      return NextResponse.json(
        { error: sanitizeApiError(assignErr, "Failed to verify assigned classes") },
        { status: 500 }
      );
    }
    assignedClassIds = Array.from(new Set(assigned.map((a) => a.class_id)));
    assignedPairs = new Set(assigned.map((a) => `${a.class_id}:${a.section_id}`));
  }

  if (threadId) {
    const { data: threadRow, error: threadErr } = await db
      .from("message_threads")
      .select("id, class_id, student_id, students(class_id, section_id)")
      .eq("id", threadId)
      .maybeSingle();

    if (threadErr) {
      return NextResponse.json(
        { error: sanitizeApiError(threadErr, "Failed to load thread") },
        { status: 500 }
      );
    }
    if (!threadRow) {
      return NextResponse.json({ error: "Conversation thread not found" }, { status: 404 });
    }
    if (assignedPairs !== null) {
      const stu = Array.isArray(threadRow.students) ? threadRow.students[0] : threadRow.students;
      const inSection =
        stu?.class_id && stu?.section_id
          ? assignedPairs.has(`${stu.class_id}:${stu.section_id}`)
          : Boolean(threadRow.class_id && assignedClassIds?.includes(threadRow.class_id));
      if (!inSection) {
        return NextResponse.json(
          { error: "Forbidden: You can only view threads for your assigned classes" },
          { status: 403 }
        );
      }
    }

    const { data: messages, error } = await db
      .from("thread_messages")
      .select("*")
      .eq("thread_id", threadId)
      .order("created_at", { ascending: true });
    if (error) {
      return NextResponse.json(
        { error: sanitizeApiError(error, "Failed to load messages") },
        { status: 500 }
      );
    }

    await Promise.all([
      db.from("message_threads").update({ unread_count: 0 }).eq("id", threadId),
      db
        .from("thread_messages")
        .update({ is_read: true })
        .eq("thread_id", threadId)
        .eq("is_read", false),
    ]);

    return NextResponse.json({ success: true, messages: messages ?? [] });
  }

  let query = db
    .from("message_threads")
    .select(
      "*, teachers(id, name), students(id, name, student_id, roll, phone, class_id, section_id), classes(id, name), thread_messages(id, body, sender_type, created_at)"
    )
    .order("last_message_at", { ascending: false })
    .limit(200);

  if (status === "open" || status === "archived") {
    query = query.eq("status", status);
  }
  if (teacherId && teacherId !== "all") query = query.eq("teacher_id", teacherId);
  if (classId && classId !== "all") query = query.eq("class_id", classId);
  if (assignedClassIds !== null) {
    if (assignedClassIds.length === 0) {
      return NextResponse.json({ success: true, threads: [] });
    }
    query = query.in("class_id", assignedClassIds);
  }

  const { data, error } = await query;
  if (error) {
    return NextResponse.json(
      { error: sanitizeApiError(error, "Failed to load threads") },
      { status: 500 }
    );
  }

  type RawThread = {
    subject?: string;
    class_id?: string | null;
    teachers?: { id?: string; name?: string | null } | null;
    students?: {
      id?: string;
      name?: string | null;
      roll?: string | null;
      class_id?: string | null;
      section_id?: string | null;
    } | null;
    thread_messages?: Array<{ id: string; body?: string; sender_type?: string; created_at?: string }>;
    [key: string]: unknown;
  };

  const qLower = search.toLowerCase();
  const filteredRows = ((data ?? []) as RawThread[]).filter((t) => {
    if (assignedPairs !== null) {
      const stu = t.students;
      if (stu?.class_id && stu?.section_id) {
        if (!assignedPairs.has(`${stu.class_id}:${stu.section_id}`)) return false;
      } else if (!t.class_id || !assignedClassIds?.includes(t.class_id)) {
        return false;
      }
    }
    if (qLower) {
      const hay = `${t.subject || ""} ${t.students?.name || ""} ${t.students?.roll || ""} ${t.teachers?.name || ""}`.toLowerCase();
      if (!hay.includes(qLower)) return false;
    }
    return true;
  });

  return NextResponse.json({
    success: true,
    threads: filteredRows.slice(0, 100).map((t) => {
      const msgs = Array.isArray(t.thread_messages) ? t.thread_messages : [];
      const sorted = [...msgs].sort((a, b) =>
        String(a.created_at || "").localeCompare(String(b.created_at || ""))
      );
      const lastMsg = sorted[sorted.length - 1];
      return {
        ...t,
        thread_messages: undefined,
        message_count: msgs.length,
        last_preview: lastMsg?.body ? String(lastMsg.body).slice(0, 120) : "",
      };
    }),
  });
}

export async function POST(req: Request) {
  const auth = await requireRole(["super_admin", "admin", "class_teacher"]);
  if (auth instanceof NextResponse) return auth;

  const rl = await checkDistributedRateLimit({
    key: `admin_messages:post:${auth.user.id}`,
    maxAttempts: 60,
    windowSeconds: 60,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many messages sent. Please wait a moment." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfter || 60) } }
    );
  }

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = auth.supabase as unknown as { from: (t: string) => any };
  const senderType = auth.role === "class_teacher" ? "teacher" : "admin";

  // Resolve sender display name from profiles when available
  let senderName = auth.role === "class_teacher" ? "Class Teacher" : "School Office";
  if (!auth.synthetic) {
    const { data: prof } = await auth.supabase
      .from("profiles")
      .select("full_name")
      .eq("id", auth.user.id)
      .maybeSingle();
    if (prof?.full_name?.trim()) {
      senderName = prof.full_name.trim();
    }
  }

  // Action 1: Create a new conversation thread
  if (
    typeof rawBody === "object" &&
    rawBody !== null &&
    (rawBody as { action?: unknown }).action === "create_thread"
  ) {
    const parsed = createThreadSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid conversation details" },
        { status: 400 }
      );
    }

    const { subject, student_id, teacher_id, body, also_send_sms } = parsed.data;

    const { data: studentRow, error: studentErr } = await auth.supabase
      .from("students")
      .select("id, name, phone, class_id, section_id")
      .eq("id", student_id)
      .maybeSingle();

    if (studentErr) {
      return NextResponse.json(
        { error: sanitizeApiError(studentErr, "Failed to verify student") },
        { status: 500 }
      );
    }
    if (!studentRow) {
      return NextResponse.json({ error: "Selected student not found" }, { status: 404 });
    }

    if (auth.role === "class_teacher") {
      const { data: assigned, error: assignErr } = await getAssignedClasses(auth.supabase, auth.user.id);
      if (assignErr) {
        return NextResponse.json(
          { error: sanitizeApiError(assignErr, "Failed to verify class permissions") },
          { status: 500 }
        );
      }
      const allowed = assigned.some(
        (a) => a.class_id === studentRow.class_id && a.section_id === studentRow.section_id
      );
      if (!allowed) {
        return NextResponse.json(
          { error: "Forbidden: You can only start threads for students in your assigned section" },
          { status: 403 }
        );
      }
    }

    const nowIso = new Date().toISOString();
    const { data: createdThread, error: createErr } = await db
      .from("message_threads")
      .insert({
        subject,
        student_id: studentRow.id,
        teacher_id: teacher_id || null,
        class_id: studentRow.class_id || null,
        last_message_at: nowIso,
        unread_count: 0,
        status: "open",
      })
      .select("*, teachers(id, name), students(id, name, student_id, roll, phone), classes(id, name)")
      .single();

    if (createErr || !createdThread) {
      return NextResponse.json(
        { error: sanitizeApiError(createErr, "Failed to start conversation") },
        { status: 500 }
      );
    }

    const { data: createdMsg, error: msgErr } = await db
      .from("thread_messages")
      .insert({
        thread_id: createdThread.id,
        sender_type: senderType,
        sender_name: senderName,
        sender_user_id: auth.synthetic ? null : auth.user.id,
        body,
        is_read: true,
      })
      .select("*")
      .single();

    if (msgErr) {
      return NextResponse.json(
        { error: sanitizeApiError(msgErr, "Thread created, but failed to save message") },
        { status: 500 }
      );
    }

    let smsDispatched = false;
    if (also_send_sms && studentRow.phone?.trim()) {
      const { data: schoolInfo } = await auth.supabase
        .from("school_info")
        .select("name")
        .limit(1)
        .maybeSingle();
      const schoolName = schoolInfo?.name || "Basurhat Model Madrasah";
      const smsText = `${schoolName} (${subject}): ${body.slice(0, 240)}`;
      const smsRes = await sendSms(studentRow.phone.trim(), smsText);
      smsDispatched = smsRes.success;
      try {
        await db.from("sms_logs").insert({
          student_id: studentRow.id,
          phone: studentRow.phone.trim(),
          sms_type: "thread_message",
          message: smsText,
          status: smsRes.success ? "sent" : "failed",
          gateway: smsRes.gateway || null,
          actor_id: auth.synthetic ? null : auth.user.id,
          sent_date: getBangladeshLocalDateString(),
        });
      } catch {
        // ignore logging failure
      }
    }

    return NextResponse.json(
      {
        success: true,
        thread: {
          ...createdThread,
          message_count: 1,
          last_preview: body.slice(0, 120),
        },
        message: createdMsg,
        smsDispatched,
      },
      { status: 201 }
    );
  }

  // Action 2: Reply to an existing thread
  const parsed = replySchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Thread ID and reply message are required" },
      { status: 400 }
    );
  }

  const { data: existingThread, error: threadErr } = await db
    .from("message_threads")
    .select("id, subject, class_id, student_id, students(id, name, phone, class_id, section_id)")
    .eq("id", parsed.data.thread_id)
    .maybeSingle();

  if (threadErr) {
    return NextResponse.json(
      { error: sanitizeApiError(threadErr, "Failed to verify thread") },
      { status: 500 }
    );
  }
  if (!existingThread) {
    return NextResponse.json({ error: "Conversation thread not found" }, { status: 404 });
  }

  if (auth.role === "class_teacher") {
    const { data: assigned, error: assignErr } = await getAssignedClasses(auth.supabase, auth.user.id);
    if (assignErr) {
      return NextResponse.json(
        { error: sanitizeApiError(assignErr, "Failed to verify class permissions") },
        { status: 500 }
      );
    }
    const assignedPairs = new Set(assigned.map((a) => `${a.class_id}:${a.section_id}`));
    const assignedClassIds = new Set(assigned.map((a) => a.class_id));
    const stu = Array.isArray(existingThread.students)
      ? existingThread.students[0]
      : existingThread.students;
    const inScope =
      stu?.class_id && stu?.section_id
        ? assignedPairs.has(`${stu.class_id}:${stu.section_id}`)
        : Boolean(existingThread.class_id && assignedClassIds.has(existingThread.class_id));
    if (!inScope) {
      return NextResponse.json(
        { error: "Forbidden: You can only reply in threads for your assigned section" },
        { status: 403 }
      );
    }
  }

  const { data, error } = await db
    .from("thread_messages")
    .insert({
      thread_id: parsed.data.thread_id,
      sender_type: senderType,
      sender_name: senderName,
      sender_user_id: auth.synthetic ? null : auth.user.id,
      body: parsed.data.body,
      is_read: true,
    })
    .select("*")
    .single();

  if (error) {
    return NextResponse.json(
      { error: sanitizeApiError(error, "Failed to send message") },
      { status: 500 }
    );
  }

  await db
    .from("message_threads")
    .update({ last_message_at: new Date().toISOString(), status: "open" })
    .eq("id", parsed.data.thread_id);

  let smsDispatched = false;
  const studentRel = Array.isArray(existingThread.students)
    ? existingThread.students[0]
    : existingThread.students;
  if (parsed.data.also_send_sms && studentRel?.phone?.trim()) {
    const { data: schoolInfo } = await auth.supabase
      .from("school_info")
      .select("name")
      .limit(1)
      .maybeSingle();
    const schoolName = schoolInfo?.name || "Basurhat Model Madrasah";
    const smsText = `${schoolName} (${existingThread.subject}): ${parsed.data.body.slice(0, 240)}`;
    const smsRes = await sendSms(studentRel.phone.trim(), smsText);
    smsDispatched = smsRes.success;
    try {
      await db.from("sms_logs").insert({
        student_id: existingThread.student_id || null,
        phone: studentRel.phone.trim(),
        sms_type: "thread_reply",
        message: smsText,
        status: smsRes.success ? "sent" : "failed",
        gateway: smsRes.gateway || null,
        actor_id: auth.synthetic ? null : auth.user.id,
        sent_date: getBangladeshLocalDateString(),
      });
    } catch {
      // ignore logging failure
    }
  }

  return NextResponse.json({ success: true, message: data, smsDispatched }, { status: 201 });
}

export async function PATCH(req: Request) {
  const auth = await requireRole(["super_admin", "admin", "class_teacher"]);
  if (auth instanceof NextResponse) return auth;

  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Valid thread ID and status are required" }, { status: 400 });
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = auth.supabase as unknown as { from: (t: string) => any };

  const { data: existingThread, error: threadErr } = await db
    .from("message_threads")
    .select("id, class_id, students(class_id, section_id)")
    .eq("id", parsed.data.thread_id)
    .maybeSingle();

  if (threadErr) {
    return NextResponse.json(
      { error: sanitizeApiError(threadErr, "Failed to verify conversation") },
      { status: 500 }
    );
  }
  if (!existingThread) {
    return NextResponse.json({ error: "Conversation thread not found" }, { status: 404 });
  }

  if (auth.role === "class_teacher") {
    const { data: assigned, error: assignErr } = await getAssignedClasses(auth.supabase, auth.user.id);
    if (assignErr) {
      return NextResponse.json(
        { error: sanitizeApiError(assignErr, "Failed to verify class permissions") },
        { status: 500 }
      );
    }
    const assignedPairs = new Set(assigned.map((a) => `${a.class_id}:${a.section_id}`));
    const assignedClassIds = new Set(assigned.map((a) => a.class_id));
    const stu = Array.isArray(existingThread.students)
      ? existingThread.students[0]
      : existingThread.students;
    const inScope =
      stu?.class_id && stu?.section_id
        ? assignedPairs.has(`${stu.class_id}:${stu.section_id}`)
        : Boolean(existingThread.class_id && assignedClassIds.has(existingThread.class_id));
    if (!inScope) {
      return NextResponse.json(
        { error: "Forbidden: You can only manage conversations for your assigned section" },
        { status: 403 }
      );
    }
  }

  const { error } = await db
    .from("message_threads")
    .update({ status: parsed.data.status })
    .eq("id", parsed.data.thread_id);

  if (error) {
    return NextResponse.json(
      { error: sanitizeApiError(error, "Failed to update conversation status") },
      { status: 500 }
    );
  }

  return NextResponse.json({ success: true, status: parsed.data.status });
}
