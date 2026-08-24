import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { normalizePhoneNumber } from "@/lib/portal-utils";
import {
  PORTAL_SESSION_COOKIE,
  PORTAL_SESSION_MAX_AGE,
  createPortalSessionToken,
} from "@/lib/portal-session";

// Only allow safe identifier characters — prevents PostgREST .or() filter injection.
const SAFE_IDENTIFIER = /^[A-Za-z0-9._-]{1,64}$/;

export async function POST(request: NextRequest) {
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

    // Build query - check by roll + class_id or by unique student_id
    let query = supabase.from("students").select("*, classes(id, name), sections(id, name)");

    const isUuid = (val: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val);

    if (class_id && class_id !== "_all" && class_id !== "all" && isUuid(class_id)) {
      query = query.eq("class_id", class_id);
    }

    // Try finding by student_id (case-insensitive) or roll
    query = query.or(`student_id.ilike.${trimmedId},roll.eq.${trimmedId}`);

    const { data: students, error } = await query;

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
