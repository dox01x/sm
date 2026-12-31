import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireRole, sanitizeApiError } from "@/lib/api-auth";
import { compareStudentRoll } from "@/lib/class-normalization";
import { isUuid } from "@/lib/validation";

export const dynamic = "force-dynamic";

const vehicleSchema = z.object({
  entity: z.literal("vehicle"),
  vehicle_no: z.string().trim().min(2).max(50),
  vehicle_type: z.enum(["bus", "microbus", "van", "auto", "other"]).default("microbus"),
  capacity: z.number().int().min(1).max(120),
  driver_name: z.string().trim().min(2).max(100),
  driver_phone: z.string().trim().max(30).optional().default(""),
  helper_name: z.string().trim().max(100).optional().default(""),
  helper_phone: z.string().trim().max(30).optional().default(""),
  notes: z.string().trim().max(400).optional().default(""),
});

const routeSchema = z.object({
  entity: z.literal("route"),
  route_name: z.string().trim().min(2).max(120),
  vehicle_id: z.string().uuid().optional().nullable(),
  start_point: z.string().trim().max(120).optional().default(""),
  end_point: z.string().trim().max(120).optional().default("Madrasah Campus"),
  stops: z.array(z.string().trim().min(1)).max(30).default([]),
  pickup_time: z.string().trim().max(20).optional().default("07:30"),
  drop_time: z.string().trim().max(20).optional().default("14:00"),
  monthly_fee: z.number().min(0).default(0),
});

const assignmentSchema = z.object({
  entity: z.literal("assignment"),
  route_id: z.string().uuid(),
  student_id: z.string().uuid(),
  pickup_stop: z.string().trim().max(120).optional().default(""),
});

interface DynamicDb {
  from: (table: string) => any; // eslint-disable-line @typescript-eslint/no-explicit-any
}

export async function GET() {
  try {
    const auth = await requireRole(["super_admin", "admin", "accountant"]);
    if (auth instanceof NextResponse) return auth;

    const db = auth.supabase as unknown as DynamicDb;
    const [vehiclesRes, routesRes, assignRes, studentsRes] = await Promise.all([
      db.from("transport_vehicles").select("*").order("vehicle_no"),
      db.from("transport_routes").select("*, transport_vehicles(vehicle_no, driver_name, driver_phone, capacity)").order("route_name"),
      db
        .from("transport_assignments")
        .select("*, transport_routes(route_name, monthly_fee, transport_vehicles(vehicle_no)), students(id, name, roll, phone, classes(name), sections(name))")
        .eq("status", "active")
        .order("created_at", { ascending: false }),
      db
        .from("students")
        .select("id, name, roll, uses_transport, classes(name), sections(name)")
        .or("status.is.null,status.eq.active")
        .order("name")
        .limit(1000),
    ]);

    const firstErr = vehiclesRes.error || routesRes.error || assignRes.error || studentsRes.error;
    if (firstErr) {
      return NextResponse.json(
        { success: false, error: sanitizeApiError(firstErr, "Failed to load transport data") },
        { status: 500 }
      );
    }

    const sortedStudents = [...(studentsRes.data ?? [])].sort((a, b) =>
      compareStudentRoll((a as { roll?: string | null }).roll, (b as { roll?: string | null }).roll)
    );
    const sortedAssignments = [...(assignRes.data ?? [])].sort((a, b) => {
      const sA = (a as { students?: { roll?: string | null } | null }).students;
      const sB = (b as { students?: { roll?: string | null } | null }).students;
      return compareStudentRoll(sA?.roll, sB?.roll);
    });

    return NextResponse.json({
      success: true,
      vehicles: vehiclesRes.data ?? [],
      routes: routesRes.data ?? [],
      assignments: sortedAssignments,
      students: sortedStudents,
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: sanitizeApiError(err, "Failed to load transport data") },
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

    if (raw?.entity === "vehicle") {
      const parsed = vehicleSchema.safeParse(raw);
      if (!parsed.success) {
        return NextResponse.json(
          { success: false, error: parsed.error.issues[0]?.message || "Invalid vehicle details" },
          { status: 400 }
        );
      }
      const { entity: _e, ...fields } = parsed.data;
      void _e;
      const { data, error } = await db.from("transport_vehicles").insert(fields).select("*").single();
      if (error) {
        const status = error.code === "23505" ? 409 : 500;
        const msg =
          error.code === "23505"
            ? "A vehicle with this registration number already exists"
            : sanitizeApiError(error, "Failed to add vehicle");
        return NextResponse.json({ success: false, error: msg }, { status });
      }
      return NextResponse.json({ success: true, vehicle: data }, { status: 201 });
    }

    if (raw?.entity === "route") {
      const parsed = routeSchema.safeParse(raw);
      if (!parsed.success) {
        return NextResponse.json(
          { success: false, error: parsed.error.issues[0]?.message || "Invalid route details" },
          { status: 400 }
        );
      }
      const { entity: _e, ...fields } = parsed.data;
      void _e;
      const { data, error } = await db
        .from("transport_routes")
        .insert({ ...fields, vehicle_id: fields.vehicle_id || null })
        .select("*")
        .single();
      if (error) {
        const status = error.code === "23505" ? 409 : 500;
        const msg =
          error.code === "23505"
            ? "A route with this name already exists"
            : sanitizeApiError(error, "Failed to add route");
        return NextResponse.json({ success: false, error: msg }, { status });
      }
      return NextResponse.json({ success: true, route: data }, { status: 201 });
    }

    if (raw?.entity === "assignment") {
      const parsed = assignmentSchema.safeParse(raw);
      if (!parsed.success) {
        return NextResponse.json(
          { success: false, error: parsed.error.issues[0]?.message || "Invalid assignment details" },
          { status: 400 }
        );
      }

      const { data: route } = await db
        .from("transport_routes")
        .select("id, route_name, transport_vehicles(vehicle_no)")
        .eq("id", parsed.data.route_id)
        .maybeSingle();

      if (!route) {
        return NextResponse.json({ success: false, error: "Selected route not found" }, { status: 404 });
      }

      const { data, error } = await db
        .from("transport_assignments")
        .insert({
          route_id: parsed.data.route_id,
          student_id: parsed.data.student_id,
          pickup_stop: parsed.data.pickup_stop,
          status: "active",
        })
        .select("*")
        .single();

      if (error) {
        const status = error.code === "23505" ? 409 : 500;
        const msg =
          error.code === "23505"
            ? "This student is already assigned to an active transport route"
            : sanitizeApiError(error, "Failed to assign student");
        return NextResponse.json({ success: false, error: msg }, { status });
      }

      await db
        .from("students")
        .update({
          uses_transport: true,
          transport_route: route.route_name,
          pickup_point: parsed.data.pickup_stop || null,
          vehicle_no: route.transport_vehicles?.vehicle_no || null,
        })
        .eq("id", parsed.data.student_id);

      return NextResponse.json({ success: true, assignment: data }, { status: 201 });
    }

    return NextResponse.json({ success: false, error: "Unsupported entity" }, { status: 400 });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: sanitizeApiError(err, "Transport operation failed") },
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
      return NextResponse.json({ success: false, error: "Valid assignment ID required" }, { status: 400 });
    }

    const db = auth.supabase as unknown as DynamicDb;
    const { data: removed, error } = await db
      .from("transport_assignments")
      .update({ status: "inactive" })
      .eq("id", id)
      .select("student_id")
      .maybeSingle();

    if (error) {
      return NextResponse.json(
        { success: false, error: sanitizeApiError(error, "Failed to remove transport assignment") },
        { status: 500 }
      );
    }

    if (removed?.student_id) {
      await db
        .from("students")
        .update({ uses_transport: false, transport_route: null, pickup_point: null, vehicle_no: null })
        .eq("id", removed.student_id);
    }

    return NextResponse.json({ success: true });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: sanitizeApiError(err, "Failed to remove assignment") },
      { status: 500 }
    );
  }
}
