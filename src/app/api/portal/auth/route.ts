import { NextRequest, NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { sanitizeApiError } from "@/lib/api-auth";
import { checkDistributedRateLimit, extractClientIp } from "@/lib/rate-limit";
import { normalizePhoneNumber } from "@/lib/portal-utils";
import { escapeLikePattern } from "@/lib/utils";
import {
  PORTAL_SESSION_COOKIE,
  PORTAL_SESSION_MAX_AGE,
  createPortalSessionToken,
  resolveStudentPortalTokenVersion,
} from "@/lib/portal-session";
import { formatZodError, portalAuthSchema } from "@/lib/schemas/api";
import type { Database } from "@/lib/database.types";

const RATE_LIMIT_WINDOW_SECONDS = 60;
const RATE_LIMIT_MAX = 5;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface PortalStudentRow {
  id: string;
  student_id: string | null;
  class_id: string;
  section_id: string;
  roll: string;
  name: string;
  phone: string | null;
  portal_token_version?: number | null;
  classes: { id: string; name: string } | null;
  sections: { id: string; name: string } | null;
}

export async function POST(request: NextRequest) {
  // Distributed rate limiting keyed by authoritative client IP (cf-connecting-ip first)
  const ip = extractClientIp(request.headers);
  const rateLimit = await checkDistributedRateLimit({
    key: `portal_auth:ip:${ip}`,
    maxAttempts: RATE_LIMIT_MAX,
    windowSeconds: RATE_LIMIT_WINDOW_SECONDS,
  });

  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: "Too many attempts. Please try again later." },
      { status: 429, headers: { "Retry-After": String(rateLimit.retryAfter || RATE_LIMIT_WINDOW_SECONDS) } }
    );
  }

  try {
    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid request payload." }, { status: 400 });
    }

    const parsed = portalAuthSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json({ error: formatZodError(parsed.error) }, { status: 400 });
    }

    const { class_id, identifier: trimmedId, phone } = parsed.data;

    // Secondary rate-limit bucket keyed by student identifier to prevent distributed brute-force
    const idRateLimit = await checkDistributedRateLimit({
      key: `portal_auth:id:${trimmedId.toLowerCase()}`,
      maxAttempts: 12,
      windowSeconds: 900,
    });
    if (!idRateLimit.allowed) {
      return NextResponse.json(
        { error: "Too many login attempts for this student ID. Please try again later." },
        { status: 429, headers: { "Retry-After": String(idRateLimit.retryAfter || 900) } }
      );
    }

    let supabase: SupabaseClient<Database>;
    try {
      supabase = createAdminClient();
    } catch {
      supabase = await createServerSupabaseClient();
    }

    const cleanPhone = normalizePhoneNumber(phone);
    if (!cleanPhone || cleanPhone.length < 6) {
      return NextResponse.json({ error: "Invalid credentials" }, { status: 401 });
    }

    // Build explicit column select — escape LIKE wildcards (% and _) to prevent wildcard matching.
    const baseSelect = "id, student_id, class_id, section_id, roll, name, phone, classes(id, name), sections(id, name)";
    const escapedId = escapeLikePattern(trimmedId);
    let queryById = supabase.from("students").select(baseSelect).ilike("student_id", escapedId);
    let queryByRoll = supabase.from("students").select(baseSelect).eq("roll", trimmedId);

    if (class_id && class_id !== "_all" && class_id !== "all" && UUID_RE.test(class_id)) {
      queryById = queryById.eq("class_id", class_id);
      queryByRoll = queryByRoll.eq("class_id", class_id);
    }

    // Query by student_id and roll separately to prevent PostgREST filter injection
    const [byIdRes, byRollRes] = await Promise.all([queryById, queryByRoll]);

    const error = byIdRes.error || byRollRes.error;
    if (error) {
      console.error("Portal auth lookup failed:", error.message);
      return NextResponse.json({ error: "Authentication failed." }, { status: 500 });
    }

    const allResults = [
      ...((byIdRes.data || []) as unknown as PortalStudentRow[]),
      ...((byRollRes.data || []) as unknown as PortalStudentRow[]),
    ];
    const students = [...new Map(allResults.map((s) => [s.id, s])).values()];

    // Verify exact normalized phone match. Unify missing student & wrong phone into
    // a single generic 401 Invalid credentials response to prevent student enumeration.
    const matchingStudent = students.find((s) => {
      if (!s.phone) return false;
      return normalizePhoneNumber(s.phone) === cleanPhone;
    });

    if (!matchingStudent) {
      return NextResponse.json({ error: "Invalid credentials" }, { status: 401 });
    }

    const { phone: _redactedPhone, ...safeStudent } = matchingStudent;

    const response = NextResponse.json({
      success: true,
      student: safeStudent,
    });

    // Signed HttpOnly session cookie — identity is derived server-side from it.
    const resolvedVersion = await resolveStudentPortalTokenVersion(supabase, matchingStudent.id);
    const tokenVersion = resolvedVersion ?? Number(matchingStudent.portal_token_version ?? 1);
    response.cookies.set(
      PORTAL_SESSION_COOKIE,
      createPortalSessionToken(matchingStudent.id, Number.isFinite(tokenVersion) ? tokenVersion : 1),
      {
        path: "/",
        httpOnly: true,
        maxAge: PORTAL_SESSION_MAX_AGE,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
      }
    );

    return response;
  } catch (err: unknown) {
    return NextResponse.json(
      { error: sanitizeApiError(err, "Portal authentication failed") },
      { status: 500 }
    );
  }
}

export async function DELETE() {
  const response = NextResponse.json({ success: true });
  response.cookies.set(PORTAL_SESSION_COOKIE, "", {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 0,
  });
  return response;
}
