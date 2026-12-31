import { NextRequest, NextResponse } from "next/server";
import { sortByEnglishName } from "@/lib/utils";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { sanitizeApiError } from "@/lib/api-auth";
import { isUuid } from "@/lib/validation";
import { checkDistributedRateLimit, extractClientIp } from "@/lib/rate-limit";
import {
  PORTAL_SESSION_COOKIE,
  clearPortalSessionCookie,
  isPortalSessionVersionValid,
  verifyPortalSessionPayload,
} from "@/lib/portal-session";
import type { Database } from "@/lib/database.types";

export const dynamic = "force-dynamic";

const createPortalThreadSchema = z.object({
  action: z.literal("create_thread"),
  subject: z.string().trim().min(2, "Please enter a subject").max(160),
  teacher_id: z.string().uuid().nullable().optional(),
  body: z.string().trim().min(1, "Please write your message").max(2000),
});

const replyPortalThreadSchema = z.object({
  action: z.literal("reply").optional(),
  thread_id: z.string().uuid("Valid thread ID is required"),
  body: z.string().trim().min(1, "Please write a reply").max(2000),
});

async function getPortalSupabase(): Promise<SupabaseClient<Database>> {
  try {
    return createAdminClient();
  } catch {
    return await createServerSupabaseClient();
  }
}

export async function GET(request: NextRequest) {
  try {
    const ip = extractClientIp(request.headers);
    const session = verifyPortalSessionPayload(
      request.cookies.get(PORTAL_SESSION_COOKIE)?.value
    );
    if (!session) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    }

    const rl = await checkDistributedRateLimit({
      key: `portal_messages:get:${session.studentId}:${ip}`,
      maxAttempts: 60,
      windowSeconds: 60,
    });
    if (!rl.allowed) {
      return NextResponse.json(
        { error: "Too many requests. Please try again later." },
        { status: 429, headers: { "Retry-After": String(rl.retryAfter || 60) } }
      );
    }

    const supabase = await getPortalSupabase();
    if (!(await isPortalSessionVersionValid(supabase, session))) {
      const res = NextResponse.json(
        { error: "Portal session revoked. Please sign in again." },
        { status: 401 }
      );
      clearPortalSessionCookie(res);
      return res;
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = supabase as unknown as { from: (t: string) => any };
    const threadId = request.nextUrl.searchParams.get("thread_id") || "";

    if (threadId) {
      if (!isUuid(threadId)) {
        return NextResponse.json({ error: "Invalid conversation ID" }, { status: 400 });
      }
      const { data: thread, error: threadErr } = await db
        .from("message_threads")
        .select("id, student_id")
        .eq("id", threadId)
        .maybeSingle();

      if (threadErr) {
        return NextResponse.json(
          { error: sanitizeApiError(threadErr, "Failed to verify thread") },
          { status: 500 }
        );
      }
      if (!thread || thread.student_id !== session.studentId) {
        return NextResponse.json({ error: "Conversation not found" }, { status: 404 });
      }

      const { data: messages, error } = await db
        .from("thread_messages")
        .select("id, sender_type, sender_name, body, created_at")
        .eq("thread_id", threadId)
        .order("created_at", { ascending: true });

      if (error) {
        return NextResponse.json(
          { error: sanitizeApiError(error, "Failed to load messages") },
          { status: 500 }
        );
      }

      return NextResponse.json({ success: true, messages: messages ?? [] });
    }

    const [threadsRes, teachersRes] = await Promise.all([
      db
        .from("message_threads")
        .select("id, subject, status, last_message_at, created_at, teachers(id, name, designation), thread_messages(id, body, sender_type, created_at)")
        .eq("student_id", session.studentId)
        .order("last_message_at", { ascending: false })
        .limit(50),
      supabase
        .from("teachers")
        .select("id, name, designation")
        .order("name", { ascending: true })
        .limit(100),
    ]);

    if (threadsRes.error) {
      return NextResponse.json(
        { error: sanitizeApiError(threadsRes.error, "Failed to load conversations") },
        { status: 500 }
      );
    }

    type RawPortalThread = {
      id: string;
      subject: string;
      status: string;
      last_message_at: string;
      created_at: string;
      teachers?: { id: string; name: string; designation?: string | null } | null;
      thread_messages?: Array<{ id: string; body?: string; sender_type?: string; created_at?: string }>;
    };

    const threads = ((threadsRes.data ?? []) as RawPortalThread[]).map((t) => {
      const msgs = Array.isArray(t.thread_messages) ? t.thread_messages : [];
      const sorted = [...msgs].sort((a, b) =>
        String(a.created_at || "").localeCompare(String(b.created_at || ""))
      );
      const last = sorted[sorted.length - 1];
      return {
        id: t.id,
        subject: t.subject,
        status: t.status,
        last_message_at: t.last_message_at,
        teacher: t.teachers || null,
        message_count: msgs.length,
        last_preview: last?.body ? String(last.body).slice(0, 120) : "",
        last_sender_type: last?.sender_type || null,
      };
    });

    return NextResponse.json({
      success: true,
      threads,
      teachers: sortByEnglishName(
        (teachersRes.data ?? []) as Array<{ id: string; name: string; designation?: string | null }>
      ),
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: sanitizeApiError(err, "Failed to load portal messages") },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const ip = extractClientIp(request.headers);
    const session = verifyPortalSessionPayload(
      request.cookies.get(PORTAL_SESSION_COOKIE)?.value
    );
    if (!session) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    }

    const rl = await checkDistributedRateLimit({
      key: `portal_messages:post:${session.studentId}:${ip}`,
      maxAttempts: 20,
      windowSeconds: 300,
    });
    if (!rl.allowed) {
      return NextResponse.json(
        { error: "Too many messages sent. Please wait a few minutes." },
        { status: 429, headers: { "Retry-After": String(rl.retryAfter || 60) } }
      );
    }

    const supabase = await getPortalSupabase();
    if (!(await isPortalSessionVersionValid(supabase, session))) {
      const res = NextResponse.json(
        { error: "Portal session revoked. Please sign in again." },
        { status: 401 }
      );
      clearPortalSessionCookie(res);
      return res;
    }

    const { data: student, error: stuErr } = await supabase
      .from("students")
      .select("id, name, father_name, class_id")
      .eq("id", session.studentId)
      .maybeSingle();

    if (stuErr || !student) {
      return NextResponse.json({ error: "Student record not found" }, { status: 404 });
    }

    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON request body" }, { status: 400 });
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = supabase as unknown as { from: (t: string) => any };
    const guardianLabel = student.father_name?.trim()
      ? `${student.father_name.trim()} (Guardian of ${student.name})`
      : `Guardian of ${student.name}`;

    if (
      typeof rawBody === "object" &&
      rawBody !== null &&
      (rawBody as { action?: unknown }).action === "create_thread"
    ) {
      const parsed = createPortalThreadSchema.safeParse(rawBody);
      if (!parsed.success) {
        return NextResponse.json(
          { error: parsed.error.issues[0]?.message || "Invalid message details" },
          { status: 400 }
        );
      }

      if (parsed.data.teacher_id) {
        const { data: teacherRow } = await supabase
          .from("teachers")
          .select("id")
          .eq("id", parsed.data.teacher_id)
          .maybeSingle();
        if (!teacherRow) {
          return NextResponse.json(
            { error: "Selected teacher was not found" },
            { status: 400 }
          );
        }
      }

      const nowIso = new Date().toISOString();
      const { data: createdThread, error: createErr } = await db
        .from("message_threads")
        .insert({
          subject: parsed.data.subject,
          student_id: student.id,
          teacher_id: parsed.data.teacher_id || null,
          class_id: student.class_id || null,
          last_message_at: nowIso,
          unread_count: 1,
          status: "open",
        })
        .select("id, subject, status, last_message_at, created_at, teachers(id, name, designation)")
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
          sender_type: "guardian",
          sender_name: guardianLabel,
          sender_user_id: null,
          body: parsed.data.body,
          is_read: false,
        })
        .select("id, sender_type, sender_name, body, created_at")
        .single();

      if (msgErr) {
        return NextResponse.json(
          { error: sanitizeApiError(msgErr, "Failed to send message") },
          { status: 500 }
        );
      }

      return NextResponse.json(
        {
          success: true,
          thread: {
            id: createdThread.id,
            subject: createdThread.subject,
            status: createdThread.status,
            last_message_at: createdThread.last_message_at,
            teacher: createdThread.teachers || null,
            message_count: 1,
            last_preview: parsed.data.body.slice(0, 120),
            last_sender_type: "guardian",
          },
          message: createdMsg,
        },
        { status: 201 }
      );
    }

    const parsed = replyPortalThreadSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Valid thread and reply are required" },
        { status: 400 }
      );
    }

    const { data: existing, error: exErr } = await db
      .from("message_threads")
      .select("id, student_id, unread_count")
      .eq("id", parsed.data.thread_id)
      .maybeSingle();

    if (exErr) {
      return NextResponse.json(
        { error: sanitizeApiError(exErr, "Failed to verify thread") },
        { status: 500 }
      );
    }
    if (!existing || existing.student_id !== student.id) {
      return NextResponse.json({ error: "Conversation not found" }, { status: 404 });
    }

    const { data: createdMsg, error: msgErr } = await db
      .from("thread_messages")
      .insert({
        thread_id: existing.id,
        sender_type: "guardian",
        sender_name: guardianLabel,
        sender_user_id: null,
        body: parsed.data.body,
        is_read: false,
      })
      .select("id, sender_type, sender_name, body, created_at")
      .single();

    if (msgErr) {
      return NextResponse.json(
        { error: sanitizeApiError(msgErr, "Failed to post reply") },
        { status: 500 }
      );
    }

    await db
      .from("message_threads")
      .update({
        last_message_at: new Date().toISOString(),
        unread_count: Number(existing.unread_count || 0) + 1,
        status: "open",
      })
      .eq("id", existing.id);

    return NextResponse.json({ success: true, message: createdMsg }, { status: 201 });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: sanitizeApiError(err, "Failed to send message") },
      { status: 500 }
    );
  }
}
