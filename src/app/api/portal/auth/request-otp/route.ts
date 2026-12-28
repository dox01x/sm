import { NextRequest, NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { sanitizeApiError } from "@/lib/api-auth";
import { checkDistributedRateLimit, extractClientIp } from "@/lib/rate-limit";
import { normalizePhoneNumber } from "@/lib/portal-utils";
import { escapeLikePattern } from "@/lib/utils";
import { verifyTurnstileToken } from "@/lib/turnstile";
import {
  PORTAL_OTP_MAX_ATTEMPTS,
  PORTAL_OTP_RESEND_COOLDOWN_SECONDS,
  PORTAL_OTP_TTL_SECONDS,
  generateSixDigitOtp,
  hashPortalOtp,
} from "@/lib/portal-otp";
import { maskEmailAddress, sendPortalOtpEmail } from "@/lib/email-gateway";
import { formatZodError, portalOtpRequestSchema } from "@/lib/schemas/api";
import type { Database } from "@/lib/database.types";

export const dynamic = "force-dynamic";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface PortalOtpStudentRow {
  id: string;
  student_id: string | null;
  class_id: string;
  section_id: string;
  roll: string;
  name: string;
  phone: string | null;
  guardian_email: string | null;
}

interface OtpChallengeTableClient {
  from: (table: string) => {
    select: (cols: string) => {
      eq: (col: string, val: string) => {
        is: (col: string, val: null) => {
          order: (col: string, opts: { ascending: boolean }) => {
            limit: (n: number) => {
              maybeSingle: () => Promise<{
                data: { id: string; created_at: string } | null;
                error: { code?: string; message?: string } | null;
              }>;
            };
          };
        };
      };
    };
    update: (vals: Record<string, unknown>) => {
      eq: (col: string, val: string) => {
        is: (col: string, val: null) => Promise<{ error: { message?: string } | null }>;
      };
    };
    insert: (vals: Record<string, unknown>) => Promise<{ error: { code?: string; message?: string } | null }>;
    delete: () => {
      eq: (col: string, val: string) => Promise<{ error: { message?: string } | null }>;
    };
  };
}

export async function POST(request: NextRequest) {
  const ip = extractClientIp(request.headers);
  const ipLimit = await checkDistributedRateLimit({
    key: `portal_otp_req:ip:${ip}`,
    maxAttempts: 5,
    windowSeconds: 60,
    failClosed: true,
  });

  if (!ipLimit.allowed) {
    return NextResponse.json(
      { error: "Too many OTP requests. Please wait a minute and try again." },
      {
        status: 429,
        headers: { "Retry-After": String(ipLimit.retryAfter || 60) },
      }
    );
  }

  try {
    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid request payload." }, { status: 400 });
    }

    const parsed = portalOtpRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json({ error: formatZodError(parsed.error) }, { status: 400 });
    }

    const { class_id, identifier: trimmedId, phone, guardian_email, turnstile_token } = parsed.data;

    // Verify Cloudflare Turnstile bot protection
    const turnstile = await verifyTurnstileToken({
      token: turnstile_token,
      expectedAction: "portal_otp_request",
      clientIp: ip,
    });
    if (!turnstile.ok) {
      return NextResponse.json(
        { error: turnstile.error || "Security verification failed." },
        { status: 403 }
      );
    }

    let supabase: SupabaseClient<Database>;
    try {
      supabase = createAdminClient();
    } catch {
      if (process.env.NODE_ENV === "production") {
        console.error("[PortalOTP] SUPABASE_SERVICE_ROLE_KEY is missing in production.");
        return NextResponse.json(
          { error: "Portal verification service is temporarily unavailable." },
          { status: 503 }
        );
      }
      supabase = await createServerSupabaseClient();
    }

    const cleanPhone = normalizePhoneNumber(phone);
    if (!cleanPhone || cleanPhone.length < 6) {
      return NextResponse.json({ error: "Invalid credentials" }, { status: 401 });
    }

    const baseSelect = "id, student_id, class_id, section_id, roll, name, phone, guardian_email";
    const escapedId = escapeLikePattern(trimmedId);
    let queryById = supabase.from("students").select(baseSelect).ilike("student_id", escapedId);
    let queryByRoll = supabase.from("students").select(baseSelect).eq("roll", trimmedId);

    if (class_id && class_id !== "_all" && class_id !== "all" && UUID_RE.test(class_id)) {
      queryById = queryById.eq("class_id", class_id);
      queryByRoll = queryByRoll.eq("class_id", class_id);
    }

    const [byIdRes, byRollRes] = await Promise.all([queryById, queryByRoll]);
    const lookupError = byIdRes.error || byRollRes.error;
    if (lookupError) {
      console.error("[PortalOTP] student lookup failed:", lookupError.message);
      return NextResponse.json({ error: "Verification failed. Please try again." }, { status: 500 });
    }

    const combined = [
      ...((byIdRes.data || []) as unknown as PortalOtpStudentRow[]),
      ...((byRollRes.data || []) as unknown as PortalOtpStudentRow[]),
    ];
    const students = [...new Map(combined.map((s) => [s.id, s])).values()];

    const matchingStudent = students.find((s) => {
      if (!s.phone) return false;
      return normalizePhoneNumber(s.phone) === cleanPhone;
    });

    if (!matchingStudent) {
      return NextResponse.json({ error: "Invalid credentials" }, { status: 401 });
    }

    const registeredEmail = (matchingStudent.guardian_email || "").trim().toLowerCase();
    if (!registeredEmail || !registeredEmail.includes("@")) {
      return NextResponse.json(
        {
          error:
            "No guardian email is registered for this student. Please contact the madrasah office to add your email for OTP sign-in.",
          code: "EMAIL_NOT_REGISTERED",
        },
        { status: 422 }
      );
    }

    // If guardian also entered their email, verify it matches the registered email
    const submittedEmail = (guardian_email || "").trim().toLowerCase();
    if (submittedEmail && submittedEmail !== registeredEmail) {
      return NextResponse.json({ error: "Invalid credentials" }, { status: 401 });
    }

    // Post-verification per-student 15-minute quota to prevent email bombing
    // without allowing unauthenticated pre-auth identifier lockout DoS.
    const studentQuota = await checkDistributedRateLimit({
      key: `portal_otp_req:student:${matchingStudent.id}`,
      maxAttempts: 8,
      windowSeconds: 900,
      failClosed: true,
    });
    if (!studentQuota.allowed) {
      return NextResponse.json(
        { error: "Too many verification code requests for this student. Please try again later." },
        {
          status: 429,
          headers: { "Retry-After": String(studentQuota.retryAfter || 900) },
        }
      );
    }

    // Enforce single-clock 60-second resend cooldown via distributed rate limiter
    // so local/DB clock skew can never bypass the cooldown window.
    const cooldownLimit = await checkDistributedRateLimit({
      key: `portal_otp_cooldown:student:${matchingStudent.id}`,
      maxAttempts: 1,
      windowSeconds: PORTAL_OTP_RESEND_COOLDOWN_SECONDS,
      failClosed: true,
    });
    if (!cooldownLimit.allowed) {
      const waitSec = cooldownLimit.retryAfter || PORTAL_OTP_RESEND_COOLDOWN_SECONDS;
      return NextResponse.json(
        {
          error: `A verification code was already sent. Please wait ${waitSec}s before requesting a new code.`,
          retryAfter: waitSec,
        },
        { status: 429, headers: { "Retry-After": String(waitSec) } }
      );
    }

    const otpDb = supabase as unknown as OtpChallengeTableClient;

    // Invalidate any previous unconsumed challenges for this student
    const { error: invalidateErr } = await otpDb
      .from("portal_otp_challenges")
      .update({ consumed_at: new Date().toISOString() })
      .eq("student_id", matchingStudent.id)
      .is("consumed_at", null);

    if (
      invalidateErr &&
      (invalidateErr.message?.includes("portal_otp_challenges") ||
        (invalidateErr as { code?: string }).code === "42P01")
    ) {
      console.error("[PortalOTP] portal_otp_challenges table missing — apply latest migration.");
      return NextResponse.json(
        { error: "OTP verification table is not initialized yet. Please contact administration." },
        { status: 503 }
      );
    }

    const challengeId = crypto.randomUUID();
    const otp = generateSixDigitOtp();
    const codeHash = hashPortalOtp(challengeId, otp);
    const expiresAt = new Date(Date.now() + PORTAL_OTP_TTL_SECONDS * 1000).toISOString();

    const { error: insertErr } = await otpDb.from("portal_otp_challenges").insert({
      id: challengeId,
      student_id: matchingStudent.id,
      email: registeredEmail,
      code_hash: codeHash,
      attempts: 0,
      max_attempts: PORTAL_OTP_MAX_ATTEMPTS,
      expires_at: expiresAt,
      ip_address: ip,
    });

    if (insertErr) {
      console.error("[PortalOTP] failed to store OTP challenge:", insertErr.message);
      return NextResponse.json(
        { error: "Could not start verification session. Please try again." },
        { status: 500 }
      );
    }

    const { data: schoolRow } = await supabase
      .from("school_info")
      .select("name")
      .limit(1)
      .maybeSingle();

    const emailRes = await sendPortalOtpEmail({
      to: registeredEmail,
      otp,
      studentName: matchingStudent.name,
      schoolName: schoolRow?.name,
      expiresMinutes: Math.round(PORTAL_OTP_TTL_SECONDS / 60),
    });

    if (!emailRes.success) {
      // Clean up unusable challenge
      await otpDb.from("portal_otp_challenges").delete().eq("id", challengeId);
      console.error("[PortalOTP] email dispatch failed:", emailRes.message);
      return NextResponse.json(
        {
          error:
            "Unable to send the verification email right now. Please try again later or contact the madrasah office.",
        },
        { status: 503 }
      );
    }

    const maskedEmail = maskEmailAddress(registeredEmail);

    return NextResponse.json({
      success: true,
      challenge_id: challengeId,
      masked_email: maskedEmail,
      expires_in: PORTAL_OTP_TTL_SECONDS,
      resend_after: PORTAL_OTP_RESEND_COOLDOWN_SECONDS,
      ...(emailRes.mocked &&
      (process.env.NODE_ENV === "test" ||
        (process.env.NODE_ENV === "development" &&
          process.env.ALLOW_DEV_MOCK_OTP === "true"))
        ? { dev_mock_otp: otp }
        : {}),
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: sanitizeApiError(err, "Failed to request verification code") },
      { status: 500 }
    );
  }
}
