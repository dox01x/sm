import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireRole, sanitizeApiError } from "@/lib/api-auth";
import { invalidatePublicNoticesCache } from "@/lib/supabase/public-notices";
import { isUuid } from "@/lib/validation";

export const dynamic = "force-dynamic";

const eventSchema = z.object({
  id: z.string().uuid().optional(),
  title: z.string().trim().min(1).max(160),
  category: z.enum(["Holiday", "Exam", "Event", "Program", "Meeting", "Result", "Other"]),
  visibility: z.enum(["Everyone", "Teachers", "Students and guardians"]).default("Everyone"),
  start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  is_all_day: z.boolean().default(true),
  start_time: z.string().optional().nullable(),
  end_time: z.string().optional().nullable(),
  color: z.string().trim().regex(/^#[0-9a-fA-F]{6}$/, "Color must be a 6-digit hex code").default("#3B49DF"),
  description: z.string().trim().max(1000).optional().nullable(),
  auto_publish_notice: z.boolean().default(false),
});

function mapVisibilityToAudience(visibility: string): string {
  if (visibility === "Teachers") return "teachers";
  if (visibility === "Students and guardians") return "students";
  return "all";
}

async function logCalendarActivity(
  supabase: { rpc: (...args: never[]) => unknown },
  params: {
    action: string;
    targetId: string;
    summary: string;
    metadata?: Record<string, unknown>;
  }
): Promise<void> {
  try {
    await (supabase.rpc as (fn: string, args: Record<string, unknown>) => Promise<unknown>)(
      "write_activity_log",
      {
        p_action: params.action,
        p_module: "calendar",
        p_target_table: "academic_calendar_events",
        p_target_id: params.targetId,
        p_summary: params.summary,
        p_metadata: params.metadata ?? {},
      }
    );
  } catch {
    // Best-effort audit logging
  }
}

export async function GET(req: Request) {
  const auth = await requireRole(["super_admin", "admin", "exam_controller", "class_teacher", "subject_teacher", "accountant"]);
  if (auth instanceof NextResponse) return auth;

  const url = new URL(req.url);
  const year = Number.parseInt(url.searchParams.get("year") || String(new Date().getFullYear()), 10);
  const month = Number.parseInt(url.searchParams.get("month") || String(new Date().getMonth() + 1), 10);

  if (!Number.isInteger(year) || year < 2000 || year > 2100) {
    return NextResponse.json({ error: "Invalid year parameter (must be 2000-2100)" }, { status: 400 });
  }
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    return NextResponse.json({ error: "Invalid month parameter (must be 1-12)" }, { status: 400 });
  }

  const monthStart = `${year}-${String(month).padStart(2, "0")}-01`;
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const monthEnd = `${year}-${String(month).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;

  const db = auth.supabase as unknown as { from: (t: string) => any }; // eslint-disable-line @typescript-eslint/no-explicit-any
  const { data, error } = await db
    .from("academic_calendar_events")
    .select("*")
    .lte("start_date", monthEnd)
    .gte("end_date", monthStart)
    .order("start_date", { ascending: true });

  if (error) {
    return NextResponse.json({ error: sanitizeApiError(error, "Failed to load calendar events") }, { status: 500 });
  }
  return NextResponse.json({ success: true, events: data ?? [] });
}

export async function POST(req: Request) {
  const auth = await requireRole(["super_admin", "admin"]);
  if (auth instanceof NextResponse) return auth;

  const parsed = eventSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid calendar event details" }, { status: 400 });
  }
  const ev = parsed.data;
  if (ev.end_date < ev.start_date) {
    return NextResponse.json({ error: "End date cannot be earlier than start date" }, { status: 400 });
  }

  const db = auth.supabase as unknown as { from: (t: string) => any }; // eslint-disable-line @typescript-eslint/no-explicit-any
  let linkedNoticeId: string | null = null;

  if (ev.auto_publish_notice) {
    const { data: notice, error: noticeErr } = await db
      .from("notices")
      .insert({
        title: ev.title,
        content: `${ev.description || ev.title}\n\nCategory: ${ev.category}\nDates: ${ev.start_date}${ev.end_date !== ev.start_date ? ` to ${ev.end_date}` : ""}`,
        audience: mapVisibilityToAudience(ev.visibility),
        priority: ev.category === "Exam" || ev.category === "Holiday" ? "high" : "normal",
        is_published: true,
      })
      .select("id")
      .single();
    if (noticeErr) {
      return NextResponse.json(
        { error: sanitizeApiError(noticeErr, "Failed to auto-publish calendar notice") },
        { status: 500 }
      );
    }
    if (notice?.id) {
      linkedNoticeId = notice.id;
      await invalidatePublicNoticesCache();
      revalidatePath("/");
      revalidatePath("/notices");
    }
  }

  const { data, error } = await db
    .from("academic_calendar_events")
    .insert({
      title: ev.title,
      category: ev.category,
      visibility: ev.visibility,
      start_date: ev.start_date,
      end_date: ev.end_date,
      is_all_day: ev.is_all_day,
      start_time: ev.is_all_day ? null : ev.start_time || null,
      end_time: ev.is_all_day ? null : ev.end_time || null,
      color: ev.color,
      description: ev.description || null,
      auto_publish_notice: ev.auto_publish_notice,
      linked_notice_id: linkedNoticeId,
      created_by: auth.synthetic ? null : auth.user.id,
    })
    .select("*")
    .single();

  if (error) {
    return NextResponse.json({ error: sanitizeApiError(error, "Failed to create event") }, { status: 500 });
  }

  await logCalendarActivity(auth.supabase, {
    action: "CREATE",
    targetId: String(data?.id ?? ""),
    summary: `Created calendar event "${ev.title}" (${ev.start_date}).`,
    metadata: { category: ev.category, visibility: ev.visibility, linked_notice_id: linkedNoticeId },
  });

  return NextResponse.json({ success: true, event: data }, { status: 201 });
}

export async function PUT(req: Request) {
  const auth = await requireRole(["super_admin", "admin"]);
  if (auth instanceof NextResponse) return auth;

  const parsed = eventSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success || !parsed.data.id) {
    return NextResponse.json({ error: "Valid event ID and fields are required" }, { status: 400 });
  }
  const ev = parsed.data;
  if (ev.end_date < ev.start_date) {
    return NextResponse.json({ error: "End date cannot be earlier than start date" }, { status: 400 });
  }
  const db = auth.supabase as unknown as { from: (t: string) => any }; // eslint-disable-line @typescript-eslint/no-explicit-any

  const { data, error } = await db
    .from("academic_calendar_events")
    .update({
      title: ev.title,
      category: ev.category,
      visibility: ev.visibility,
      start_date: ev.start_date,
      end_date: ev.end_date,
      is_all_day: ev.is_all_day,
      start_time: ev.is_all_day ? null : ev.start_time || null,
      end_time: ev.is_all_day ? null : ev.end_time || null,
      color: ev.color,
      description: ev.description || null,
      auto_publish_notice: ev.auto_publish_notice,
      updated_at: new Date().toISOString(),
    })
    .eq("id", ev.id)
    .select("*")
    .single();

  if (error) {
    return NextResponse.json({ error: sanitizeApiError(error, "Failed to update event") }, { status: 500 });
  }

  await logCalendarActivity(auth.supabase, {
    action: "UPDATE",
    targetId: String(ev.id),
    summary: `Updated calendar event "${ev.title}" (${ev.start_date}).`,
    metadata: { category: ev.category, visibility: ev.visibility },
  });

  return NextResponse.json({ success: true, event: data });
}

export async function DELETE(req: Request) {
  const auth = await requireRole(["super_admin", "admin"]);
  if (auth instanceof NextResponse) return auth;

  const body = (await req.json().catch(() => null)) as { id?: string } | null;
  if (!body?.id || !isUuid(body.id)) {
    return NextResponse.json({ error: "Valid event ID is required" }, { status: 400 });
  }
  const db = auth.supabase as unknown as { from: (t: string) => any }; // eslint-disable-line @typescript-eslint/no-explicit-any
  const { error } = await db.from("academic_calendar_events").delete().eq("id", body.id);
  if (error) {
    return NextResponse.json({ error: sanitizeApiError(error, "Failed to delete event") }, { status: 500 });
  }

  await logCalendarActivity(auth.supabase, {
    action: "DELETE",
    targetId: body.id,
    summary: `Deleted calendar event ${body.id}.`,
  });

  return NextResponse.json({ success: true });
}
