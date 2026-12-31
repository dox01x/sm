import { NextResponse } from "next/server";
import { z } from "zod";
import { requireRole, sanitizeApiError } from "@/lib/api-auth";
import { getBangladeshLocalDateString } from "@/lib/finance-utils";
import { sortByEnglishName } from "@/lib/utils";

export const dynamic = "force-dynamic";

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isValidCalendarDate(dateStr: string): boolean {
  if (!ISO_DATE_RE.test(dateStr)) return false;
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() + 1 === m && dt.getUTCDate() === d;
}

const batchSchema = z.object({
  att_date: z.string().regex(ISO_DATE_RE),
  records: z
    .array(
      z.object({
        person_type: z.enum(["teacher", "staff"]),
        person_id: z.string().uuid(),
        status: z.enum(["P", "A", "L", "LV"]),
        note: z.string().max(200).optional(),
      })
    )
    .max(500),
});

export async function GET(req: Request) {
  const auth = await requireRole(["super_admin", "admin"]);
  if (auth instanceof NextResponse) return auth;

  const url = new URL(req.url);
  const monthParam = url.searchParams.get("month")?.trim();
  const db = auth.supabase as unknown as { from: (t: string) => any }; // eslint-disable-line @typescript-eslint/no-explicit-any

  if (monthParam) {
    if (!/^\d{4}-\d{2}$/.test(monthParam)) {
      return NextResponse.json({ error: "Valid YYYY-MM month is required" }, { status: 400 });
    }
    const [y, m] = monthParam.split("-").map(Number);
    const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const startDate = `${monthParam}-01`;
    const endDate = `${monthParam}-${String(lastDay).padStart(2, "0")}`;

    const [teachersRes, staffsRes, attRes] = await Promise.all([
      db.from("teachers").select("id, name, designation, phone").order("name"),
      db.from("staffs").select("id, name, designation, phone").order("name"),
      db
        .from("staff_attendance_records")
        .select("*")
        .gte("att_date", startDate)
        .lte("att_date", endDate)
        .order("att_date", { ascending: true }),
    ]);

    const firstErr = teachersRes.error || staffsRes.error || attRes.error;
    if (firstErr) {
      return NextResponse.json(
        { error: sanitizeApiError(firstErr, "Failed to load monthly staff attendance") },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      month: monthParam,
      daysInMonth: lastDay,
      teachers: sortByEnglishName((teachersRes.data ?? []) as Array<{ id: string; name: string; designation?: string | null; phone?: string | null }>),
      staffs: sortByEnglishName((staffsRes.data ?? []) as Array<{ id: string; name: string; designation?: string | null; phone?: string | null }>),
      records: attRes.data ?? [],
    });
  }

  const attDate = (url.searchParams.get("date") || getBangladeshLocalDateString()).trim();
  if (!isValidCalendarDate(attDate)) {
    return NextResponse.json({ error: "Valid YYYY-MM-DD date is required" }, { status: 400 });
  }

  const [teachersRes, staffsRes, attRes] = await Promise.all([
    db.from("teachers").select("id, name, designation, phone").order("name"),
    db.from("staffs").select("id, name, designation, phone").order("name"),
    db.from("staff_attendance_records").select("*").eq("att_date", attDate),
  ]);

  const firstErr = teachersRes.error || staffsRes.error || attRes.error;
  if (firstErr) {
    return NextResponse.json(
      { error: sanitizeApiError(firstErr, "Failed to load staff attendance") },
      { status: 500 }
    );
  }

  return NextResponse.json({
    success: true,
    date: attDate,
    teachers: sortByEnglishName((teachersRes.data ?? []) as Array<{ id: string; name: string; designation?: string | null; phone?: string | null }>),
    staffs: sortByEnglishName((staffsRes.data ?? []) as Array<{ id: string; name: string; designation?: string | null; phone?: string | null }>),
    records: attRes.data ?? [],
  });
}

export async function POST(req: Request) {
  const auth = await requireRole(["super_admin", "admin"]);
  if (auth instanceof NextResponse) return auth;

  const parsed = batchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid attendance batch payload" }, { status: 400 });
  }

  const { att_date, records } = parsed.data;
  if (!isValidCalendarDate(att_date)) {
    return NextResponse.json({ error: "Invalid calendar date" }, { status: 400 });
  }
  const todayBD = getBangladeshLocalDateString();
  if (att_date > todayBD) {
    return NextResponse.json(
      { error: "Cannot record staff attendance for a future date." },
      { status: 400 }
    );
  }

  const db = auth.supabase as unknown as { from: (t: string) => any }; // eslint-disable-line @typescript-eslint/no-explicit-any

  // Protect approved leave-locked rows from manual overwrite
  const { data: existingRows, error: existingErr } = await db
    .from("staff_attendance_records")
    .select("id, person_type, teacher_id, staff_id, locked_by_leave_id")
    .eq("att_date", att_date);

  if (existingErr) {
    return NextResponse.json(
      { error: sanitizeApiError(existingErr, "Failed to check existing attendance") },
      { status: 500 }
    );
  }

  const existingByKey = new Map<string, { id: string; locked_by_leave_id: string | null }>();
  for (const row of (existingRows ?? []) as Array<{
    id: string;
    person_type: string;
    teacher_id: string | null;
    staff_id: string | null;
    locked_by_leave_id: string | null;
  }>) {
    const key =
      row.person_type === "teacher" && row.teacher_id
        ? `teacher:${row.teacher_id}`
        : row.staff_id
          ? `staff:${row.staff_id}`
          : "";
    if (key) existingByKey.set(key, { id: row.id, locked_by_leave_id: row.locked_by_leave_id });
  }

  let saved = 0;
  let skippedLocked = 0;

  for (const r of records) {
    const key = `${r.person_type}:${r.person_id}`;
    const existing = existingByKey.get(key);
    if (existing?.locked_by_leave_id) {
      skippedLocked++;
      continue;
    }

    const payload = {
      person_type: r.person_type,
      teacher_id: r.person_type === "teacher" ? r.person_id : null,
      staff_id: r.person_type === "staff" ? r.person_id : null,
      att_date,
      status: r.status,
      source: "manual",
      note: r.note || null,
    };

    if (existing?.id) {
      const { error } = await db
        .from("staff_attendance_records")
        .update({ status: r.status, source: "manual", note: r.note || null })
        .eq("id", existing.id);
      if (error) {
        return NextResponse.json({ error: sanitizeApiError(error, "Failed to update attendance") }, { status: 500 });
      }
      saved++;
    } else {
      const conflictCol = r.person_type === "teacher" ? "teacher_id,att_date" : "staff_id,att_date";
      const { error } = await db.from("staff_attendance_records").upsert(payload, { onConflict: conflictCol });
      if (error) {
        return NextResponse.json({ error: sanitizeApiError(error, "Failed to save attendance") }, { status: 500 });
      }
      saved++;
    }
  }

  return NextResponse.json({ success: true, saved, skipped_locked: skippedLocked });
}
