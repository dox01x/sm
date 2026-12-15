import { NextRequest, NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { sanitizeApiError } from "@/lib/api-auth";
import { checkDistributedRateLimit, extractClientIp } from "@/lib/rate-limit";
import { normalizePhoneNumber } from "@/lib/portal-utils";
import {
  PORTAL_SESSION_COOKIE,
  PORTAL_SESSION_MAX_AGE,
  clearPortalSessionCookie,
  createPortalSessionToken,
  isPortalSessionVersionValid,
  resolveStudentPortalTokenVersion,
  verifyPortalSessionPayload,
} from "@/lib/portal-session";
import { formatZodError } from "@/lib/schemas/api";
import type { Database } from "@/lib/database.types";

export const dynamic = "force-dynamic";

const switchSiblingSchema = z.object({
  student_id: z.uuid("Valid student_id is required"),
});

interface SiblingStudentRow {
  id: string;
  name: string;
  roll: string;
  student_id: string | null;
  phone: string | null;
  guardian_email: string | null;
  classes: { name: string } | null;
  sections: { name: string } | null;
}

async function getPortalSupabase(): Promise<SupabaseClient<Database>> {
  try {
    return createAdminClient();
  } catch {
    return await createServerSupabaseClient();
  }
}

export async function GET(request: NextRequest) {
  try {
    const ip = extractClientIp(request.headers);
    const session = verifyPortalSessionPayload(
      request.cookies.get(PORTAL_SESSION_COOKIE)?.value
    );
    if (!session) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    }

    const rl = await checkDistributedRateLimit({
      key: `portal_siblings:get:${session.studentId}:${ip}`,
      maxAttempts: 30,
      windowSeconds: 60,
    });
    if (!rl.allowed) {
      return NextResponse.json(
        { error: "Too many requests. Please try again later." },
        { status: 429, headers: { "Retry-After": String(rl.retryAfter || 60) } }
      );
    }

    const supabase = await getPortalSupabase();
    if (!(await isPortalSessionVersionValid(supabase, session))) {
      const res = NextResponse.json({ error: "Portal session revoked. Please sign in again." }, { status: 401 });
      clearPortalSessionCookie(res);
      return res;
    }

    const { data: currentStudent, error: currErr } = await supabase
      .from("students")
      .select("id, name, roll, student_id, phone, guardian_email, classes(name), sections(name)")
      .eq("id", session.studentId)
      .maybeSingle();

    if (currErr) {
      return NextResponse.json(
        { error: sanitizeApiError(currErr, "Failed to verify portal student") },
        { status: 500 }
      );
    }
    if (!currentStudent) {
      return NextResponse.json({ error: "Student record not found" }, { status: 404 });
    }

    const cleanPhone = normalizePhoneNumber(currentStudent.phone);
    const currEmail = (currentStudent.guardian_email || "").trim().toLowerCase();
    if (!cleanPhone || cleanPhone.length < 6 || !currEmail || !currEmail.includes("@")) {
      return NextResponse.json({
        currentStudentId: currentStudent.id,
        siblings: [],
      });
    }

    // Match siblings sharing BOTH the verified guardian email and normalized phone number
    const lastDigits = cleanPhone.slice(-8);
    const { data: candidates, error: sibErr } = await supabase
      .from("students")
      .select("id, name, roll, student_id, phone, guardian_email, classes(name), sections(name)")
      .ilike("phone", `%${lastDigits}%`)
      .order("name", { ascending: true })
      .limit(30);

    if (sibErr) {
      return NextResponse.json(
        { error: sanitizeApiError(sibErr, "Failed to load linked siblings") },
        { status: 500 }
      );
    }

    const siblings = ((candidates || []) as unknown as SiblingStudentRow[])
      .filter(
        (row) =>
          row.phone &&
          normalizePhoneNumber(row.phone) === cleanPhone &&
          (row.guardian_email || "").trim().toLowerCase() === currEmail
      )
      .map((row) => ({
        id: row.id,
        name: row.name,
        roll: row.roll,
        student_id: row.student_id,
        class_name: row.classes?.name || "",
        section_name: row.sections?.name || "",
      }));

    return NextResponse.json({
      currentStudentId: currentStudent.id,
      siblings,
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: sanitizeApiError(err, "Failed to load siblings") },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const ip = extractClientIp(request.headers);
    const rl = await checkDistributedRateLimit({
      key: `portal_switch:ip:${ip}`,
      maxAttempts: 20,
      windowSeconds: 60,
    });
    if (!rl.allowed) {
      return NextResponse.json(
        { error: "Too many switch attempts. Please try again later." },
        { status: 429, headers: { "Retry-After": String(rl.retryAfter || 60) } }
      );
    }

    const session = verifyPortalSessionPayload(
      request.cookies.get(PORTAL_SESSION_COOKIE)?.value
    );
    if (!session) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    }

    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON request body" }, { status: 400 });
    }

    const parsed = switchSiblingSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json({ error: formatZodError(parsed.error) }, { status: 400 });
    }

    const targetId = parsed.data.student_id;
    const supabase = await getPortalSupabase();

    if (!(await isPortalSessionVersionValid(supabase, session))) {
      const res = NextResponse.json({ error: "Portal session revoked. Please sign in again." }, { status: 401 });
      clearPortalSessionCookie(res);
      return res;
    }

    const [{ data: curr, error: currErr }, { data: target, error: targetErr }] =
      await Promise.all([
        supabase
          .from("students")
          .select("id, phone, guardian_email")
          .eq("id", session.studentId)
          .maybeSingle(),
        supabase
          .from("students")
          .select("id, name, phone, guardian_email")
          .eq("id", targetId)
          .maybeSingle(),
      ]);

    if (currErr || targetErr) {
      return NextResponse.json(
        { error: sanitizeApiError(currErr || targetErr, "Failed to verify sibling link") },
        { status: 500 }
      );
    }

    if (!curr || !target) {
      return NextResponse.json({ error: "Student record not found" }, { status: 404 });
    }

    const currPhone = normalizePhoneNumber(curr.phone);
    const targetPhone = normalizePhoneNumber(target.phone);
    const currEmail = (curr.guardian_email || "").trim().toLowerCase();
    const targetEmail = (target.guardian_email || "").trim().toLowerCase();

    if (
      !currPhone ||
      currPhone.length < 6 ||
      currPhone !== targetPhone ||
      !currEmail ||
      !currEmail.includes("@") ||
      currEmail !== targetEmail
    ) {
      return NextResponse.json(
        { error: "Forbidden: student does not share verified guardian contact" },
        { status: 403 }
      );
    }

    const targetTokenVersion = (await resolveStudentPortalTokenVersion(supabase, target.id)) ?? 1;

    const response = NextResponse.json({
      success: true,
      student_id: target.id,
      name: target.name,
    });

    response.cookies.set(
      PORTAL_SESSION_COOKIE,
      createPortalSessionToken(target.id, targetTokenVersion),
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
      { error: sanitizeApiError(err, "Failed to switch student") },
      { status: 500 }
    );
  }
}
