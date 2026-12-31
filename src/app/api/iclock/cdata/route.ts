import crypto from "crypto";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { checkDistributedRateLimit, extractClientIp } from "@/lib/rate-limit";
import { getBangladeshLocalDateString } from "@/lib/finance-utils";

export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 256 * 1024; // 256 KB
const MAX_PUNCH_LINES = 500;
const MIN_TOKEN_LENGTH = 16;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function sanitizeDeviceSn(raw: string | null): string {
  const cleaned = (raw || "").replace(/[^A-Za-z0-9._-]/g, "").slice(0, 64);
  return cleaned || "UNKNOWN";
}

function timingSafeTokenEqual(provided: string, expected: string): boolean {
  if (!provided || !expected) return false;
  const a = crypto.createHash("sha256").update(provided, "utf8").digest();
  const b = crypto.createHash("sha256").update(expected, "utf8").digest();
  return crypto.timingSafeEqual(a, b);
}

/**
 * ZKTeco ADMS Push Protocol Endpoint
 * GET  /api/iclock/cdata?SN=<serial> — device handshake
 * POST /api/iclock/cdata?SN=<serial>&table=ATTLOG — real-time punch logs
 */
export async function GET(req: Request) {
  const ip = extractClientIp(req.headers);
  const rl = await checkDistributedRateLimit({
    key: `iclock_get:${ip}`,
    maxAttempts: 60,
    windowSeconds: 60,
  });
  if (!rl.allowed) {
    return new NextResponse("ERROR: RATE_LIMITED", { status: 429, headers: { "Content-Type": "text/plain" } });
  }

  const url = new URL(req.url);
  const sn = sanitizeDeviceSn(url.searchParams.get("SN"));
  return new NextResponse(
    `GET OPTION FROM: ${sn}\nStamp=9999\nOpStamp=9999\nPhotoStamp=9999\nErrorDelay=30\nDelay=10\nTransTimes=00:00;14:05\nTransInterval=1\nTransFlag=1111000000\nRealtime=1\nEncrypt=0\n`,
    { status: 200, headers: { "Content-Type": "text/plain" } }
  );
}

export async function POST(req: Request) {
  const ip = extractClientIp(req.headers);
  const rl = await checkDistributedRateLimit({
    key: `iclock_post:${ip}`,
    maxAttempts: 30,
    windowSeconds: 60,
    failClosed: true,
  });
  if (!rl.allowed) {
    return new NextResponse("ERROR: RATE_LIMITED", { status: 429, headers: { "Content-Type": "text/plain" } });
  }

  const contentLength = Number(req.headers.get("content-length") || "0");
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
    return new NextResponse("ERROR: PAYLOAD_TOO_LARGE", { status: 413, headers: { "Content-Type": "text/plain" } });
  }

  let admin;
  try {
    admin = createAdminClient() as unknown as { from: (t: string) => any }; // eslint-disable-line @typescript-eslint/no-explicit-any
  } catch {
    return new NextResponse("ERROR: SERVICE_UNAVAILABLE", { status: 503, headers: { "Content-Type": "text/plain" } });
  }

  const url = new URL(req.url);
  const sn = sanitizeDeviceSn(url.searchParams.get("SN") || "DEFAULT");
  const table = (url.searchParams.get("table") || "ATTLOG").trim().toUpperCase();
  const token = (req.headers.get("x-biometric-token") || url.searchParams.get("token") || "").trim();

  const { data: settingsRow, error: settingsErr } = await admin
    .from("integration_settings")
    .select("config")
    .eq("key", "biometric")
    .maybeSingle();

  if (settingsErr) {
    return new NextResponse("ERROR: CONFIG_UNAVAILABLE", { status: 503, headers: { "Content-Type": "text/plain" } });
  }

  const cfg = (settingsRow?.config ?? {}) as {
    enabled?: boolean;
    device_token?: string;
    device_tokens?: Record<string, string>;
    late_threshold_minutes?: number;
    debounce_minutes?: number;
    shift_start_time?: string;
  };

  if (!cfg.enabled) {
    return new NextResponse("ERROR: DISABLED", { status: 403, headers: { "Content-Type": "text/plain" } });
  }

  // Prefer per-device SN-bound token when configured; fall back to global device_token
  const deviceTokensMap =
    cfg.device_tokens && typeof cfg.device_tokens === "object" ? cfg.device_tokens : null;
  const hasPerDeviceTokens = Boolean(deviceTokensMap && Object.keys(deviceTokensMap).length > 0);
  const perDeviceToken =
    deviceTokensMap && typeof deviceTokensMap[sn] === "string"
      ? deviceTokensMap[sn].trim()
      : "";
  const globalToken = typeof cfg.device_token === "string" ? cfg.device_token.trim() : "";

  const expectedToken = hasPerDeviceTokens ? perDeviceToken : globalToken;
  if (expectedToken.length < MIN_TOKEN_LENGTH) {
    return new NextResponse(
      hasPerDeviceTokens ? "ERROR: UNKNOWN_DEVICE_SN" : "ERROR: DEVICE_TOKEN_NOT_CONFIGURED",
      {
        status: hasPerDeviceTokens ? 401 : 503,
        headers: { "Content-Type": "text/plain" },
      }
    );
  }
  if (!timingSafeTokenEqual(token, expectedToken)) {
    return new NextResponse("ERROR: UNAUTHORIZED", { status: 401, headers: { "Content-Type": "text/plain" } });
  }

  // Acknowledge non-attendance ZKTeco system tables without parsing them as punches
  if (table !== "ATTLOG") {
    return new NextResponse("OK", { status: 200, headers: { "Content-Type": "text/plain" } });
  }

  const rawBody = await req.text();
  if (Buffer.byteLength(rawBody, "utf8") > MAX_BODY_BYTES) {
    return new NextResponse("ERROR: PAYLOAD_TOO_LARGE", { status: 413, headers: { "Content-Type": "text/plain" } });
  }

  const lines = rawBody
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, MAX_PUNCH_LINES);

  const debounceMs = Math.max(1, Number(cfg.debounce_minutes ?? 5)) * 60_000;
  const shiftStart = cfg.shift_start_time || "08:00";
  const [shH, shM] = shiftStart.split(":").map((n) => Number.parseInt(n, 10) || 0);
  const lateAfterMinutes = shH * 60 + shM + Number(cfg.late_threshold_minutes ?? 15);
  const todayBD = getBangladeshLocalDateString();

  let processedCount = 0;

  for (const line of lines) {
    // ZKTeco tab-separated format: PIN \t YYYY-MM-DD HH:MM:SS \t STATUS \t VERIFY ...
    const parts = line.split(/\t+/);
    if (parts.length < 2) continue;
    const deviceUserId = parts[0].trim().slice(0, 64);
    const timestampRaw = parts[1].trim();
    if (!deviceUserId || !/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2})?/.test(timestampRaw)) continue;

    const normalizedIso = timestampRaw.includes("T") ? timestampRaw : timestampRaw.replace(" ", "T");
    const punchDate = new Date(
      /[zZ]|[+-]\d{2}:?\d{2}$/.test(normalizedIso) ? normalizedIso : `${normalizedIso}+06:00`
    );
    if (Number.isNaN(punchDate.getTime())) continue;

    const attDate = getBangladeshLocalDateString(punchDate);
    if (!ISO_DATE_RE.test(attDate) || attDate > todayBD) continue;

    const punchType = parts[2] === "1" ? "check_out" : "check_in";

    // Debounce check
    const windowStart = new Date(punchDate.getTime() - debounceMs).toISOString();
    const { data: recent } = await admin
      .from("biometric_punch_logs")
      .select("id")
      .eq("device_sn", sn)
      .eq("device_user_id", deviceUserId)
      .gte("punch_time", windowStart)
      .limit(1);

    const isDebounced = Array.isArray(recent) && recent.length > 0;

    await admin.from("biometric_punch_logs").insert({
      device_sn: sn,
      device_user_id: deviceUserId,
      punch_time: punchDate.toISOString(),
      punch_type: punchType,
      raw_payload: line.slice(0, 500),
      processed: !isDebounced,
      ignored_reason: isDebounced ? `Ignored duplicate punch within ${cfg.debounce_minutes ?? 5} min` : null,
    });

    if (isDebounced) continue;

    // Look up device-specific mapping first, falling back to DEFAULT
    let { data: mapping } = await admin
      .from("biometric_device_mappings")
      .select("*")
      .eq("device_sn", sn)
      .eq("device_user_id", deviceUserId)
      .eq("is_active", true)
      .maybeSingle();

    if (!mapping && sn !== "DEFAULT") {
      const fallback = await admin
        .from("biometric_device_mappings")
        .select("*")
        .eq("device_sn", "DEFAULT")
        .eq("device_user_id", deviceUserId)
        .eq("is_active", true)
        .maybeSingle();
      mapping = fallback.data;
    }

    if (!mapping) continue;

    const dhakaParts = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Dhaka",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).formatToParts(punchDate);
    const dhakaHour = Number.parseInt(
      dhakaParts.find((p) => p.type === "hour")?.value || "0",
      10
    );
    const dhakaMin = Number.parseInt(
      dhakaParts.find((p) => p.type === "minute")?.value || "0",
      10
    );
    const punchMinutes =
      Number.isFinite(dhakaHour) && Number.isFinite(dhakaMin)
        ? (dhakaHour % 24) * 60 + dhakaMin
        : 0;
    const derivedStatus = punchMinutes > lateAfterMinutes ? "L" : "P";

    if (mapping.person_type === "student" && mapping.student_id) {
      const { data: stu } = await admin
        .from("students")
        .select("class_id, section_id")
        .eq("id", mapping.student_id)
        .maybeSingle();
      if (!stu?.class_id) continue;

      const { data: existing } = await admin
        .from("attendance_records")
        .select("id, status, check_in_time, locked_by_leave_id")
        .eq("student_id", mapping.student_id)
        .eq("att_date", attDate)
        .maybeSingle();

      if (existing?.locked_by_leave_id) continue;

      if (existing && (punchType === "check_out" || existing.check_in_time)) {
        const { error: updErr } = await admin
          .from("attendance_records")
          .update({ check_out_time: punchDate.toISOString() })
          .eq("id", existing.id);
        if (!updErr) processedCount++;
      } else {
        const { error: upsErr } = await admin.from("attendance_records").upsert(
          {
            student_id: mapping.student_id,
            class_id: stu.class_id,
            section_id: stu.section_id,
            att_date: attDate,
            status: derivedStatus,
            source: "biometric",
            check_in_time: punchDate.toISOString(),
          },
          { onConflict: "student_id,att_date" }
        );
        if (!upsErr) processedCount++;
      }
    } else if (mapping.person_type === "teacher" && mapping.teacher_id) {
      const { data: existing } = await admin
        .from("staff_attendance_records")
        .select("id, status, check_in_time, locked_by_leave_id")
        .eq("teacher_id", mapping.teacher_id)
        .eq("att_date", attDate)
        .maybeSingle();

      if (existing?.locked_by_leave_id) continue;

      if (existing && (punchType === "check_out" || existing.check_in_time)) {
        const { error: updErr } = await admin
          .from("staff_attendance_records")
          .update({ check_out_time: punchDate.toISOString() })
          .eq("id", existing.id);
        if (!updErr) processedCount++;
      } else {
        const { error: upsErr } = await admin.from("staff_attendance_records").upsert(
          {
            person_type: "teacher",
            teacher_id: mapping.teacher_id,
            att_date: attDate,
            status: derivedStatus,
            source: "biometric",
            check_in_time: punchDate.toISOString(),
          },
          { onConflict: "teacher_id,att_date" }
        );
        if (!upsErr) processedCount++;
      }
    } else if (mapping.person_type === "staff" && mapping.staff_id) {
      const { data: existing } = await admin
        .from("staff_attendance_records")
        .select("id, status, check_in_time, locked_by_leave_id")
        .eq("staff_id", mapping.staff_id)
        .eq("att_date", attDate)
        .maybeSingle();

      if (existing?.locked_by_leave_id) continue;

      if (existing && (punchType === "check_out" || existing.check_in_time)) {
        const { error: updErr } = await admin
          .from("staff_attendance_records")
          .update({ check_out_time: punchDate.toISOString() })
          .eq("id", existing.id);
        if (!updErr) processedCount++;
      } else {
        const { error: upsErr } = await admin.from("staff_attendance_records").upsert(
          {
            person_type: "staff",
            staff_id: mapping.staff_id,
            att_date: attDate,
            status: derivedStatus,
            source: "biometric",
            check_in_time: punchDate.toISOString(),
          },
          { onConflict: "staff_id,att_date" }
        );
        if (!upsErr) processedCount++;
      }
    }
  }

  return new NextResponse(`OK: ${processedCount}`, { status: 200, headers: { "Content-Type": "text/plain" } });
}
