import { NextResponse } from "next/server";
import { z } from "zod";
import { requireRole, sanitizeApiError } from "@/lib/api-auth";
import { checkDistributedRateLimit } from "@/lib/rate-limit";
import { getBangladeshLocalDateString } from "@/lib/finance-utils";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

const mappingSchema = z.object({
  device_sn: z.string().trim().min(1).max(60).default("DEFAULT"),
  device_user_id: z.string().trim().min(1).max(60),
  person_type: z.enum(["student", "teacher", "staff"]),
  person_id: z.string().uuid(),
});

const punchUploadSchema = z.object({
  punches: z
    .array(
      z.object({
        device_user_id: z.string().trim().min(1).max(64),
        punch_time: z.string().trim().min(10).max(40),
        device_sn: z.string().trim().max(64).optional(),
        punch_type: z.enum(["check_in", "check_out"]).optional(),
      })
    )
    .min(1)
    .max(1000),
});

function parseBangladeshPunchDate(raw: string): Date | null {
  const trimmed = raw.trim();
  const normalized = trimmed.includes("T") ? trimmed : trimmed.replace(" ", "T");
  const hasZone = /[zZ]|[+-]\d{2}:?\d{2}$/.test(normalized);
  const dt = new Date(hasZone ? normalized : `${normalized}+06:00`);
  return Number.isNaN(dt.getTime()) ? null : dt;
}

function getDhakaMinutesOfDay(dt: Date): number {
  const bdMs = dt.getTime() + 6 * 60 * 60 * 1000;
  const bd = new Date(bdMs);
  return bd.getUTCHours() * 60 + bd.getUTCMinutes();
}

export async function GET() {
  const auth = await requireRole(["super_admin", "admin"]);
  if (auth instanceof NextResponse) return auth;

  const db = auth.supabase as unknown as { from: (t: string) => any }; // eslint-disable-line @typescript-eslint/no-explicit-any
  const [mappingsRes, logsRes] = await Promise.all([
    db
      .from("biometric_device_mappings")
      .select("*, students(name, student_id), teachers(name), staffs(name)")
      .order("created_at", { ascending: false }),
    db.from("biometric_punch_logs").select("*").order("punch_time", { ascending: false }).limit(100),
  ]);

  const firstErr = mappingsRes.error || logsRes.error;
  if (firstErr) {
    return NextResponse.json(
      { error: sanitizeApiError(firstErr, "Failed to load biometric data") },
      { status: 500 }
    );
  }

  return NextResponse.json({
    success: true,
    mappings: mappingsRes.data ?? [],
    logs: logsRes.data ?? [],
  });
}

export async function POST(req: Request) {
  const auth = await requireRole(["super_admin", "admin"]);
  if (auth instanceof NextResponse) return auth;

  const rl = await checkDistributedRateLimit({
    key: `biometric_upload:user:${auth.user.id}`,
    maxAttempts: 15,
    windowSeconds: 300,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many biometric upload requests. Please wait before retrying." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfter || 60) } }
    );
  }

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });

  const db = auth.supabase as unknown as { from: (t: string) => any }; // eslint-disable-line @typescript-eslint/no-explicit-any

  // Bulk punch CSV/DAT upload
  if (Array.isArray(body.punches)) {
    const parsedUpload = punchUploadSchema.safeParse(body);
    if (!parsedUpload.success) {
      return NextResponse.json({ error: "Invalid biometric punch list" }, { status: 400 });
    }

    // integration_settings is super_admin-only under RLS; read the non-secret shift config server-side
    // via the service role only after requireRole() has passed.
    let cfgDb: { from: (t: string) => any } = db; // eslint-disable-line @typescript-eslint/no-explicit-any
    try {
      cfgDb = createAdminClient() as unknown as { from: (t: string) => any }; // eslint-disable-line @typescript-eslint/no-explicit-any
    } catch {
      cfgDb = db;
    }
    const { data: settingsRow } = await cfgDb
      .from("integration_settings")
      .select("config")
      .eq("key", "biometric")
      .maybeSingle();
    const cfg = (settingsRow?.config ?? {}) as {
      shift_start_time?: string;
      late_threshold_minutes?: number;
    };
    const shiftStart = cfg.shift_start_time || "08:00";
    const [shH, shM] = shiftStart.split(":").map((n) => Number.parseInt(n, 10) || 0);
    const lateAfterMinutes = shH * 60 + shM + Number(cfg.late_threshold_minutes ?? 15);
    const todayBD = getBangladeshLocalDateString();

    let processed = 0;
    let skipped = 0;
    let failed = 0;

    for (const p of parsedUpload.data.punches) {
      const dt = parseBangladeshPunchDate(p.punch_time);
      if (!dt) {
        skipped++;
        continue;
      }
      const attDate = getBangladeshLocalDateString(dt);
      if (attDate > todayBD) {
        skipped++;
        continue;
      }

      const sn = (p.device_sn || "UPLOAD").trim();
      const deviceUserId = p.device_user_id.trim();
      const punchType = p.punch_type || "check_in";

      let { data: mapping } = await db
        .from("biometric_device_mappings")
        .select("*")
        .eq("device_sn", sn)
        .eq("device_user_id", deviceUserId)
        .eq("is_active", true)
        .maybeSingle();

      if (!mapping) {
        const fallback = await db
          .from("biometric_device_mappings")
          .select("*")
          .eq("device_user_id", deviceUserId)
          .eq("is_active", true)
          .limit(1)
          .maybeSingle();
        mapping = fallback.data;
      }

      const derivedStatus = getDhakaMinutesOfDay(dt) > lateAfterMinutes ? "L" : "P";
      let synced = false;

      if (mapping?.person_type === "student" && mapping.student_id) {
        const { data: stu } = await db
          .from("students")
          .select("class_id, section_id")
          .eq("id", mapping.student_id)
          .maybeSingle();
        if (stu?.class_id) {
          const { data: existing } = await db
            .from("attendance_records")
            .select("id, check_in_time, locked_by_leave_id")
            .eq("student_id", mapping.student_id)
            .eq("att_date", attDate)
            .maybeSingle();

          if (!existing?.locked_by_leave_id) {
            if (existing && (punchType === "check_out" || existing.check_in_time)) {
              const { error } = await db
                .from("attendance_records")
                .update({ check_out_time: dt.toISOString() })
                .eq("id", existing.id);
              if (error) failed++;
              else synced = true;
            } else {
              const { error } = await db.from("attendance_records").upsert(
                {
                  student_id: mapping.student_id,
                  class_id: stu.class_id,
                  section_id: stu.section_id,
                  att_date: attDate,
                  status: derivedStatus,
                  source: "biometric",
                  check_in_time: dt.toISOString(),
                },
                { onConflict: "student_id,att_date" }
              );
              if (error) failed++;
              else synced = true;
            }
          }
        }
      } else if (mapping?.person_type === "teacher" && mapping.teacher_id) {
        const { data: existing } = await db
          .from("staff_attendance_records")
          .select("id, check_in_time, locked_by_leave_id")
          .eq("teacher_id", mapping.teacher_id)
          .eq("att_date", attDate)
          .maybeSingle();

        if (!existing?.locked_by_leave_id) {
          if (existing && (punchType === "check_out" || existing.check_in_time)) {
            const { error } = await db
              .from("staff_attendance_records")
              .update({ check_out_time: dt.toISOString() })
              .eq("id", existing.id);
            if (error) failed++;
            else synced = true;
          } else {
            const { error } = await db.from("staff_attendance_records").upsert(
              {
                person_type: "teacher",
                teacher_id: mapping.teacher_id,
                att_date: attDate,
                status: derivedStatus,
                source: "biometric",
                check_in_time: dt.toISOString(),
              },
              { onConflict: "teacher_id,att_date" }
            );
            if (error) failed++;
            else synced = true;
          }
        }
      } else if (mapping?.person_type === "staff" && mapping.staff_id) {
        const { data: existing } = await db
          .from("staff_attendance_records")
          .select("id, check_in_time, locked_by_leave_id")
          .eq("staff_id", mapping.staff_id)
          .eq("att_date", attDate)
          .maybeSingle();

        if (!existing?.locked_by_leave_id) {
          if (existing && (punchType === "check_out" || existing.check_in_time)) {
            const { error } = await db
              .from("staff_attendance_records")
              .update({ check_out_time: dt.toISOString() })
              .eq("id", existing.id);
            if (error) failed++;
            else synced = true;
          } else {
            const { error } = await db.from("staff_attendance_records").upsert(
              {
                person_type: "staff",
                staff_id: mapping.staff_id,
                att_date: attDate,
                status: derivedStatus,
                source: "biometric",
                check_in_time: dt.toISOString(),
              },
              { onConflict: "staff_id,att_date" }
            );
            if (error) failed++;
            else synced = true;
          }
        }
      } else {
        skipped++;
      }

      await db.from("biometric_punch_logs").insert({
        device_sn: sn,
        device_user_id: deviceUserId,
        punch_time: dt.toISOString(),
        punch_type: punchType,
        processed: synced,
        ignored_reason: synced ? null : mapping ? "Skipped or locked" : "Unmapped device user ID",
      });

      if (synced) processed++;
    }

    return NextResponse.json({ success: true, processed, skipped, failed });
  }

  // Create mapping
  const parsed = mappingSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid biometric mapping payload" }, { status: 400 });
  }
  const m = parsed.data;
  const { data, error } = await db
    .from("biometric_device_mappings")
    .upsert(
      {
        device_sn: m.device_sn,
        device_user_id: m.device_user_id,
        person_type: m.person_type,
        student_id: m.person_type === "student" ? m.person_id : null,
        teacher_id: m.person_type === "teacher" ? m.person_id : null,
        staff_id: m.person_type === "staff" ? m.person_id : null,
        is_active: true,
      },
      { onConflict: "device_sn,device_user_id" }
    )
    .select("*")
    .single();

  if (error) {
    return NextResponse.json({ error: sanitizeApiError(error, "Failed to save mapping") }, { status: 500 });
  }
  return NextResponse.json({ success: true, mapping: data }, { status: 201 });
}
