import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireRole, sanitizeApiError } from "@/lib/api-auth";
import { getDhakaDateString } from "@/lib/date-utils";
import { compareStudentRoll } from "@/lib/class-normalization";

export const dynamic = "force-dynamic";

const roomSchema = z.object({
  entity: z.literal("room"),
  building_name: z.string().trim().min(1).max(100),
  room_number: z.string().trim().min(1).max(40),
  floor_label: z.string().trim().max(40).optional().default(""),
  gender_wing: z.enum(["boys", "girls", "mixed"]).default("boys"),
  capacity: z.number().int().min(1).max(100),
  monthly_fee: z.number().min(0).default(0),
  warden_name: z.string().trim().max(100).optional().default(""),
  warden_phone: z.string().trim().max(30).optional().default(""),
  notes: z.string().trim().max(500).optional().default(""),
});

const allocationSchema = z.object({
  entity: z.literal("allocation"),
  room_id: z.string().uuid(),
  student_id: z.string().uuid(),
  bed_number: z.string().trim().max(30).optional().default(""),
  check_in_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  meal_plan: z.enum(["full_board", "two_meals", "breakfast_dinner", "custom"]).default("full_board"),
  notes: z.string().trim().max(400).optional().default(""),
});

const dailyLogsSchema = z.object({
  entity: z.literal("daily_logs"),
  log_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  entries: z
    .array(
      z.object({
        student_id: z.string().uuid(),
        room_id: z.string().uuid().nullable().optional(),
        night_status: z.enum(["present", "absent", "home_leave", "sick"]),
        breakfast: z.boolean(),
        lunch: z.boolean(),
        dinner: z.boolean(),
        note: z.string().max(200).optional().default(""),
      })
    )
    .min(1)
    .max(500),
});

const patchSchema = z.object({
  action: z.enum(["vacate", "room_status"]),
  id: z.string().uuid(),
  status: z.enum(["active", "maintenance", "inactive"]).optional(),
});

interface DynamicDb {
  from: (table: string) => any; // eslint-disable-line @typescript-eslint/no-explicit-any
}

export async function GET(request: NextRequest) {
  try {
    const auth = await requireRole(["super_admin", "admin", "accountant"]);
    if (auth instanceof NextResponse) return auth;

    const { searchParams } = new URL(request.url);
    const logDate = searchParams.get("date")?.trim() || getDhakaDateString();
    const db = auth.supabase as unknown as DynamicDb;

    const [roomsRes, allocRes, logsRes, studentsRes] = await Promise.all([
      db.from("hostel_rooms").select("*").order("building_name").order("room_number"),
      db
        .from("hostel_allocations")
        .select("*, hostel_rooms(building_name, room_number, gender_wing), students(id, name, roll, phone, residence_type, classes(name), sections(name))")
        .eq("status", "active")
        .order("created_at", { ascending: false }),
      db.from("hostel_daily_logs").select("*").eq("log_date", logDate),
      db
        .from("students")
        .select("id, name, roll, residence_type, classes(name), sections(name)")
        .or("status.is.null,status.eq.active")
        .order("name")
        .limit(1000),
    ]);

    const firstErr = roomsRes.error || allocRes.error || logsRes.error || studentsRes.error;
    if (firstErr) {
      return NextResponse.json(
        { success: false, error: sanitizeApiError(firstErr, "Failed to load hostel data") },
        { status: 500 }
      );
    }

    const sortedStudents = [...(studentsRes.data ?? [])].sort((a, b) =>
      compareStudentRoll((a as { roll?: string | null }).roll, (b as { roll?: string | null }).roll)
    );
    const sortedAllocations = [...(allocRes.data ?? [])].sort((a, b) => {
      const sA = (a as { students?: { roll?: string | null } | null }).students;
      const sB = (b as { students?: { roll?: string | null } | null }).students;
      return compareStudentRoll(sA?.roll, sB?.roll);
    });

    return NextResponse.json({
      success: true,
      date: logDate,
      rooms: roomsRes.data ?? [],
      allocations: sortedAllocations,
      daily_logs: logsRes.data ?? [],
      students: sortedStudents,
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: sanitizeApiError(err, "Failed to load hostel data") },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await requireRole(["super_admin", "admin"]);
    if (auth instanceof NextResponse) return auth;

    const raw = await request.json().catch(() => null);
    const db = auth.supabase as unknown as DynamicDb;

    if (raw?.entity === "room") {
      const parsed = roomSchema.safeParse(raw);
      if (!parsed.success) {
        return NextResponse.json(
          { success: false, error: parsed.error.issues[0]?.message || "Invalid room details" },
          { status: 400 }
        );
      }
      const { entity: _e, ...roomFields } = parsed.data;
      void _e;
      const { data, error } = await db.from("hostel_rooms").insert(roomFields).select("*").single();
      if (error) {
        const msg =
          error.code === "23505"
            ? "A room with this building and room number already exists"
            : sanitizeApiError(error, "Failed to save room");
        return NextResponse.json({ success: false, error: msg }, { status: error.code === "23505" ? 409 : 500 });
      }
      return NextResponse.json({ success: true, room: data }, { status: 201 });
    }

    if (raw?.entity === "allocation") {
      const parsed = allocationSchema.safeParse(raw);
      if (!parsed.success) {
        return NextResponse.json(
          { success: false, error: parsed.error.issues[0]?.message || "Invalid allocation payload" },
          { status: 400 }
        );
      }
      const input = parsed.data;

      // Verify room capacity
      const [{ data: room }, { count: occupied }] = await Promise.all([
        db.from("hostel_rooms").select("id, building_name, room_number, capacity").eq("id", input.room_id).maybeSingle(),
        db
          .from("hostel_allocations")
          .select("id", { count: "exact", head: true })
          .eq("room_id", input.room_id)
          .eq("status", "active"),
      ]);

      if (!room) {
        return NextResponse.json({ success: false, error: "Selected room not found" }, { status: 404 });
      }
      if ((occupied ?? 0) >= Number(room.capacity)) {
        return NextResponse.json(
          { success: false, error: `Room ${room.room_number} is already at full capacity (${room.capacity} beds)` },
          { status: 409 }
        );
      }

      const { data, error } = await db
        .from("hostel_allocations")
        .insert({
          room_id: input.room_id,
          student_id: input.student_id,
          bed_number: input.bed_number,
          check_in_date: input.check_in_date || getDhakaDateString(),
          meal_plan: input.meal_plan,
          notes: input.notes,
          status: "active",
        })
        .select("*")
        .single();

      if (error) {
        const msg =
          error.code === "23505"
            ? "This student already has an active hostel room allocation"
            : sanitizeApiError(error, "Failed to allocate bed");
        return NextResponse.json({ success: false, error: msg }, { status: error.code === "23505" ? 409 : 500 });
      }

      // Sync student's residence_type & dormitory_info
      const dormSummary = `${room.building_name} - Room ${room.room_number}${input.bed_number ? ` (Bed ${input.bed_number})` : ""}`;
      await db
        .from("students")
        .update({ residence_type: "residential", dormitory_info: dormSummary })
        .eq("id", input.student_id);

      return NextResponse.json({ success: true, allocation: data }, { status: 201 });
    }

    if (raw?.entity === "daily_logs") {
      const parsed = dailyLogsSchema.safeParse(raw);
      if (!parsed.success) {
        return NextResponse.json(
          { success: false, error: parsed.error.issues[0]?.message || "Invalid daily log payload" },
          { status: 400 }
        );
      }
      if (parsed.data.log_date > getDhakaDateString()) {
        return NextResponse.json(
          { success: false, error: "Cannot record hostel attendance or meals for a future date" },
          { status: 400 }
        );
      }
      const rows = parsed.data.entries.map((entry) => ({
        student_id: entry.student_id,
        room_id: entry.room_id ?? null,
        log_date: parsed.data.log_date,
        night_status: entry.night_status,
        breakfast: entry.breakfast,
        lunch: entry.lunch,
        dinner: entry.dinner,
        note: entry.note || "",
        recorded_by: auth.synthetic ? null : auth.user.id,
      }));

      const { error } = await db
        .from("hostel_daily_logs")
        .upsert(rows, { onConflict: "student_id,log_date" });

      if (error) {
        return NextResponse.json(
          { success: false, error: sanitizeApiError(error, "Failed to save hostel daily log") },
          { status: 500 }
        );
      }
      return NextResponse.json({ success: true, saved: rows.length });
    }

    return NextResponse.json({ success: false, error: "Unsupported entity type" }, { status: 400 });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: sanitizeApiError(err, "Hostel operation failed") },
      { status: 500 }
    );
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const auth = await requireRole(["super_admin", "admin"]);
    if (auth instanceof NextResponse) return auth;

    const parsed = patchSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ success: false, error: "Invalid update payload" }, { status: 400 });
    }

    const db = auth.supabase as unknown as DynamicDb;
    if (parsed.data.action === "vacate") {
      const { data: alloc, error } = await db
        .from("hostel_allocations")
        .update({ status: "vacated", check_out_date: getDhakaDateString() })
        .eq("id", parsed.data.id)
        .eq("status", "active")
        .select("student_id")
        .maybeSingle();

      if (error) {
        return NextResponse.json({ success: false, error: sanitizeApiError(error, "Failed to vacate bed") }, { status: 500 });
      }
      if (alloc?.student_id) {
        await db
          .from("students")
          .update({ dormitory_info: null })
          .eq("id", alloc.student_id);
      }
      return NextResponse.json({ success: true });
    }

    if (parsed.data.action === "room_status" && parsed.data.status) {
      const { error } = await db
        .from("hostel_rooms")
        .update({ status: parsed.data.status, updated_at: new Date().toISOString() })
        .eq("id", parsed.data.id);
      if (error) {
        return NextResponse.json({ success: false, error: sanitizeApiError(error, "Failed to update room status") }, { status: 500 });
      }
      return NextResponse.json({ success: true });
    }

    return NextResponse.json({ success: false, error: "Invalid action" }, { status: 400 });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: sanitizeApiError(err, "Hostel update failed") },
      { status: 500 }
    );
  }
}
