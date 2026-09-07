import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { normalizePhoneNumber } from "@/lib/portal-utils";
import {
  PORTAL_SESSION_COOKIE,
  PORTAL_SESSION_MAX_AGE,
  createPortalSessionToken,
} from "@/lib/portal-session";

// Only allow safe identifier characters — disallow '.' to prevent PostgREST .or() filter operator injection.
const SAFE_IDENTIFIER = /^[A-Za-z0-9_-]{1,64}$/;

// Simple in-memory rate limiter (max 5 attempts per IP per minute)
const rateLimitMap = new Map<string, { count: number; resetAt: number }>();
const RATE_LIMIT_WINDOW = 60_000; // 1 minute
const RATE_LIMIT_MAX = 5;

export async function POST(request: NextRequest) {
  // Rate limiting by IP
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const now = Date.now();
  const entry = rateLimitMap.get(ip);
  if (entry && now < entry.resetAt) {
    entry.count++;
    if (entry.count > RATE_LIMIT_MAX) {
      return NextResponse.json(
        { error: "Too many attempts. Please try again later." },
        { status: 429, headers: { "Retry-After": "60" } }
      );
    }
  } else {
    rateLimitMap.set(ip, { count: 1, resetAt: now + RATE_LIMIT_WINDOW });
  }
  // Periodically clean stale entries (every ~100 requests)
  if (Math.random() < 0.01) {
    for (const [key, val] of rateLimitMap) {
      if (now > val.resetAt) rateLimitMap.delete(key);
    }
  }

  try {
    const body = await request.json();
    const { class_id, identifier, phone } = body;

    if (!identifier || !phone) {
      return NextResponse.json(
        { error: "Roll / Student ID and Phone Number are required." },
        { status: 400 }
      );
    }

    const trimmedId = String(identifier).trim();
    if (!SAFE_IDENTIFIER.test(trimmedId)) {
      return NextResponse.json(
        { error: "Invalid Roll / Student ID format." },
        { status: 400 }
      );
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let supabase: any;
    try {
      supabase = createAdminClient();
    } catch {
      supabase = await createServerSupabaseClient();
    }

    const cleanPhone = normalizePhoneNumber(String(phone));
    if (!cleanPhone || cleanPhone.length < 6) {
      return NextResponse.json(
        { error: "Invalid phone number." },
        { status: 400 }
      );
    }

    const isUuid = (val: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val);

    // Build base select — apply class_id filter if specified
    const baseSelect = "*, classes(id, name), sections(id, name)";
    let queryById = supabase.from("students").select(baseSelect).ilike("student_id", trimmedId);
    let queryByRoll = supabase.from("students").select(baseSelect).eq("roll", trimmedId);

    if (class_id && class_id !== "_all" && class_id !== "all" && isUuid(class_id)) {
      queryById = queryById.eq("class_id", class_id);
      queryByRoll = queryByRoll.eq("class_id", class_id);
    }

    // Query by student_id and roll separately to prevent PostgREST filter injection
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const [byIdRes, byRollRes] = await Promise.all([queryById, queryByRoll]) as any[];

    // Merge and deduplicate by id
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const allResults = [...(byIdRes.data || []), ...(byRollRes.data || [])] as any[];
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const students = [...new Map(allResults.map((s: any) => [s.id, s])).values()];
    const error = byIdRes.error || byRollRes.error;

    if (error) {
      console.error("Portal auth lookup failed:", error.message);
      return NextResponse.json({ error: "Authentication failed." }, { status: 500 });
    }

    if (!students || students.length === 0) {
      return NextResponse.json(
        { error: "No student found matching the provided Roll/ID and Class." },
        { status: 404 }
      );
    }

    // Verify exact normalized phone match. Students without a phone on record
    // cannot log in — otherwise anyone could access them with any phone number.
    const matchingStudent = students.find((s: any) => {
      if (!s.phone) return false;
      return normalizePhoneNumber(s.phone) === cleanPhone;
    });

    if (!matchingStudent) {
      return NextResponse.json(
        { error: "The provided phone number does not match school registration records." },
        { status: 401 }
      );
    }

    const response = NextResponse.json({
      success: true,
      student: matchingStudent,
    });

    // Signed HttpOnly session cookie — identity is derived server-side from it.
    response.cookies.set(PORTAL_SESSION_COOKIE, createPortalSessionToken(matchingStudent.id), {
      path: "/",
      httpOnly: true,
      maxAge: PORTAL_SESSION_MAX_AGE,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
    });

    return response;
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Portal authentication failed";
    return NextResponse.json({ error: msg }, { status: 500 });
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
