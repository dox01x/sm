import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireRole, sanitizeApiError } from "@/lib/api-auth";
import { timesOverlap } from "@/lib/conflict-detector";
import { sortByEnglishName } from "@/lib/utils";
import { isUuid } from "@/lib/validation";

export const dynamic = "force-dynamic";

const SCHOOL_DAY_NAMES = [
  "Saturday",
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
] as const;

/**
 * Converts JS UTC day index (0=Sun..6=Sat) into the institution's
 * class_routines.day_of_week integer (0=Saturday..5=Thursday).
 * Returns null on Friday (weekly holiday).
 */
function toSchoolDayIndex(jsDay: number): number | null {
  if (jsDay === 6) return 0; // Saturday
  if (jsDay === 0) return 1; // Sunday
  if (jsDay === 1) return 2; // Monday
  if (jsDay === 2) return 3; // Tuesday
  if (jsDay === 3) return 4; // Wednesday
  if (jsDay === 4) return 5; // Thursday
  return null; // Friday
}

const saveProxiesSchema = z.object({
  leave_request_id: z.string().uuid(),
  original_teacher_id: z.string().uuid(),
  assignments: z
    .array(
      z.object({
        routine_id: z.string().uuid(),
        assignment_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        proxy_teacher_id: z.string().uuid(),
      })
    )
    .min(1)
    .max(100),
});

function expandSchoolDates(
  startIso: string,
  endIso: string
): Array<{ date: string; dayIndex: number; dayName: string }> {
  const result: Array<{ date: string; dayIndex: number; dayName: string }> = [];
  const start = new Date(`${startIso}T00:00:00Z`);
  const end = new Date(`${endIso}T00:00:00Z`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) {
    return result;
  }
  const cur = new Date(start);
  let guard = 0;
  while (cur <= end && guard < 31) {
    const dayIndex = toSchoolDayIndex(cur.getUTCDay());
    if (dayIndex !== null) {
      result.push({
        date: cur.toISOString().slice(0, 10),
        dayIndex,
        dayName: SCHOOL_DAY_NAMES[dayIndex],
      });
    }
    cur.setUTCDate(cur.getUTCDate() + 1);
    guard++;
  }
  return result;
}

/**
 * GET /api/leaves/proxies?teacher_id=...&start_date=...&end_date=...&leave_request_id=...
 * Returns affected class_routines slots for the teacher across the date range,
 * overlap-checked busy teacher IDs per slot, available teachers sorted by proxy_count,
 * and existing proxy assignments.
 */
export async function GET(request: NextRequest) {
  try {
    const auth = await requireRole(["super_admin", "admin"]);
    if (auth instanceof NextResponse) return auth;

    const { searchParams } = new URL(request.url);
    const teacherId = searchParams.get("teacher_id")?.trim() || "";
    const startDate = searchParams.get("start_date")?.trim() || "";
    const endDate = searchParams.get("end_date")?.trim() || "";
    const leaveRequestId = searchParams.get("leave_request_id")?.trim() || "";

    const db = auth.supabase as unknown as { from: (t: string) => any }; // eslint-disable-line @typescript-eslint/no-explicit-any

    if (!teacherId && !startDate && !endDate) {
      const { data, error } = await db
        .from("proxy_assignments")
        .select(
          "id, leave_request_id, routine_id, assignment_date, original_teacher_id, proxy_teacher_id, created_at, original_teacher:teachers!proxy_assignments_original_teacher_id_fkey(name), proxy_teacher:teachers!proxy_assignments_proxy_teacher_id_fkey(name), class_routines(day_of_week, start_time, end_time, classes(name), sections(name), subjects(name))"
        )
        .order("assignment_date", { ascending: false })
        .limit(150);

      if (error) {
        return NextResponse.json(
          { success: false, error: sanitizeApiError(error, "Failed to load proxy assignments") },
          { status: 500 }
        );
      }
      return NextResponse.json({ success: true, proxies: data ?? [] });
    }

    if (
      !isUuid(teacherId) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(startDate) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(endDate)
    ) {
      return NextResponse.json(
        { success: false, error: "Valid teacher_id, start_date, and end_date are required" },
        { status: 400 }
      );
    }

    const dates = expandSchoolDates(startDate, endDate);
    if (dates.length === 0) {
      const { data: teachersData } = await db
        .from("teachers")
        .select("id, name, designation, proxy_count")
        .neq("id", teacherId)
        .order("name", { ascending: true });
      return NextResponse.json({
        success: true,
        slots: [],
        teachers: sortByEnglishName((teachersData ?? []) as Array<{ id: string; name: string; designation?: string | null; proxy_count?: number | null }>),
      });
    }

    const dayIndices = Array.from(new Set(dates.map((d) => d.dayIndex)));

    const [teacherRoutinesRes, allDayRoutinesRes, teachersRes, existingProxiesRes] = await Promise.all([
      db
        .from("class_routines")
        .select(
          "id, day_of_week, start_time, end_time, class_id, section_id, subject_id, classes(name), sections(name), subjects(name)"
        )
        .eq("teacher_id", teacherId)
        .in("day_of_week", dayIndices)
        .order("start_time", { ascending: true }),
      db
        .from("class_routines")
        .select("day_of_week, start_time, end_time, teacher_id")
        .in("day_of_week", dayIndices),
      db
        .from("teachers")
        .select("id, name, designation, proxy_count")
        .neq("id", teacherId)
        .order("name", { ascending: true }),
      leaveRequestId && isUuid(leaveRequestId)
        ? db.from("proxy_assignments").select("*").eq("leave_request_id", leaveRequestId)
        : db
            .from("proxy_assignments")
            .select("*")
            .eq("original_teacher_id", teacherId)
            .gte("assignment_date", startDate)
            .lte("assignment_date", endDate),
    ]);

    const firstErr =
      teacherRoutinesRes.error ||
      allDayRoutinesRes.error ||
      teachersRes.error ||
      existingProxiesRes.error;
    if (firstErr) {
      return NextResponse.json(
        { success: false, error: sanitizeApiError(firstErr, "Failed to compute affected routine slots") },
        { status: 500 }
      );
    }

    const allDayRoutines = (allDayRoutinesRes.data ?? []) as Array<{
      day_of_week: number;
      start_time: string;
      end_time: string;
      teacher_id: string | null;
    }>;

    const existingBySlot = new Map<string, { id: string; proxy_teacher_id: string }>();
    for (const p of (existingProxiesRes.data ?? []) as Array<{
      id: string;
      routine_id: string;
      assignment_date: string;
      proxy_teacher_id: string;
    }>) {
      existingBySlot.set(`${p.routine_id}:${p.assignment_date}`, {
        id: p.id,
        proxy_teacher_id: p.proxy_teacher_id,
      });
    }

    const routines = (teacherRoutinesRes.data ?? []) as Array<{
      id: string;
      day_of_week: number;
      start_time: string;
      end_time: string;
      classes?: { name?: string } | null;
      sections?: { name?: string } | null;
      subjects?: { name?: string } | null;
    }>;

    const slots = dates.flatMap(({ date, dayIndex, dayName }) =>
      routines
        .filter((r) => Number(r.day_of_week) === dayIndex)
        .map((r) => {
          const existing = existingBySlot.get(`${r.id}:${date}`);
          const busyTeacherIds = Array.from(
            new Set(
              allDayRoutines
                .filter(
                  (other) =>
                    other.teacher_id &&
                    Number(other.day_of_week) === dayIndex &&
                    timesOverlap(r.start_time, r.end_time, other.start_time, other.end_time)
                )
                .map((other) => other.teacher_id as string)
            )
          );
          return {
            routine_id: r.id,
            assignment_date: date,
            day_of_week: dayName,
            start_time: r.start_time,
            end_time: r.end_time,
            class_name: r.classes?.name || "Class",
            section_name: r.sections?.name || "",
            subject_name: r.subjects?.name || "Subject",
            busy_teacher_ids: busyTeacherIds,
            existing_proxy_id: existing?.id ?? null,
            assigned_proxy_teacher_id: existing?.proxy_teacher_id ?? null,
          };
        })
    );

    return NextResponse.json({
      success: true,
      slots,
      teachers: sortByEnglishName((teachersRes.data ?? []) as Array<{ id: string; name: string; designation?: string | null; proxy_count?: number | null }>),
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: sanitizeApiError(err, "Failed to load proxy options") },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await requireRole(["super_admin", "admin"]);
    if (auth instanceof NextResponse) return auth;

    const parsed = saveProxiesSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0]?.message || "Invalid proxy payload" },
        { status: 400 }
      );
    }

    const { leave_request_id, original_teacher_id, assignments } = parsed.data;
    const db = auth.supabase as unknown as { from: (t: string) => any }; // eslint-disable-line @typescript-eslint/no-explicit-any

    // Inspect existing proxy assignments for these slots so proxy_count deltas stay exact
    const { data: existingRows } = await db
      .from("proxy_assignments")
      .select("routine_id, assignment_date, proxy_teacher_id")
      .eq("leave_request_id", leave_request_id);

    const prevBySlot = new Map<string, string>();
    for (const row of (existingRows ?? []) as Array<{
      routine_id: string;
      assignment_date: string;
      proxy_teacher_id: string | null;
    }>) {
      if (row.proxy_teacher_id) {
        prevBySlot.set(`${row.routine_id}:${row.assignment_date}`, row.proxy_teacher_id);
      }
    }

    const rows = assignments.map((a) => ({
      leave_request_id,
      routine_id: a.routine_id,
      assignment_date: a.assignment_date,
      original_teacher_id,
      proxy_teacher_id: a.proxy_teacher_id,
    }));

    const { data, error } = await db
      .from("proxy_assignments")
      .upsert(rows, { onConflict: "routine_id,assignment_date" })
      .select("*");

    if (error) {
      return NextResponse.json(
        { success: false, error: sanitizeApiError(error, "Failed to save proxy assignments") },
        { status: 500 }
      );
    }

    // Recompute exact proxy_count deltas for affected proxy teachers
    const countDeltas = new Map<string, number>();
    for (const a of assignments) {
      const prevTeacher = prevBySlot.get(`${a.routine_id}:${a.assignment_date}`);
      if (prevTeacher === a.proxy_teacher_id) continue;
      if (prevTeacher) {
        countDeltas.set(prevTeacher, (countDeltas.get(prevTeacher) ?? 0) - 1);
      }
      countDeltas.set(a.proxy_teacher_id, (countDeltas.get(a.proxy_teacher_id) ?? 0) + 1);
    }

    for (const [tid, delta] of countDeltas.entries()) {
      if (delta === 0) continue;
      const { data: tRow } = await db
        .from("teachers")
        .select("proxy_count")
        .eq("id", tid)
        .maybeSingle();
      if (tRow) {
        const nextCount = Math.max(0, Number(tRow.proxy_count ?? 0) + delta);
        await db.from("teachers").update({ proxy_count: nextCount }).eq("id", tid);
      }
    }

    return NextResponse.json({ success: true, saved: (data ?? []).length, proxies: data ?? [] });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: sanitizeApiError(err, "Failed to save proxy assignments") },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const auth = await requireRole(["super_admin", "admin"]);
    if (auth instanceof NextResponse) return auth;

    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id")?.trim() || "";
    if (!isUuid(id)) {
      return NextResponse.json(
        { success: false, error: "Valid proxy assignment id required" },
        { status: 400 }
      );
    }

    const db = auth.supabase as unknown as { from: (t: string) => any }; // eslint-disable-line @typescript-eslint/no-explicit-any
    const { data: deleted, error } = await db
      .from("proxy_assignments")
      .delete()
      .eq("id", id)
      .select("proxy_teacher_id")
      .maybeSingle();

    if (error) {
      return NextResponse.json(
        { success: false, error: sanitizeApiError(error, "Failed to remove proxy assignment") },
        { status: 500 }
      );
    }

    if (deleted?.proxy_teacher_id) {
      const { data: tRow } = await db
        .from("teachers")
        .select("proxy_count")
        .eq("id", deleted.proxy_teacher_id)
        .maybeSingle();
      if (tRow) {
        await db
          .from("teachers")
          .update({ proxy_count: Math.max(0, Number(tRow.proxy_count ?? 0) - 1) })
          .eq("id", deleted.proxy_teacher_id);
      }
    }

    return NextResponse.json({ success: true });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: sanitizeApiError(err, "Failed to remove proxy assignment") },
      { status: 500 }
    );
  }
}
