import { NextRequest, NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { sanitizeApiError } from "@/lib/api-auth";
import { checkDistributedRateLimit, extractClientIp } from "@/lib/rate-limit";
import { verifyPortalOtpHash } from "@/lib/portal-otp";
import {
  PORTAL_SESSION_COOKIE,
  PORTAL_SESSION_MAX_AGE,
  createPortalSessionToken,
  resolveStudentPortalTokenVersion,
} from "@/lib/portal-session";
import { formatZodError, portalAuthSchema } from "@/lib/schemas/api";
import type { Database } from "@/lib/database.types";

const RATE_LIMIT_WINDOW_SECONDS = 60;
const RATE_LIMIT_MAX = 10;

interface PortalStudentRow {
  id: string;
  student_id: string | null;
  class_id: string;
  section_id: string;
  roll: string;
  name: string;
  portal_token_version?: number | null;
  classes: { id: string; name: string } | null;
  sections: { id: string; name: string } | null;
}

interface PortalOtpChallengeRow {
  id: string;
  student_id: string;
  email: string;
  code_hash: string;
  attempts: number;
  max_attempts: number;
  expires_at: string;
  consumed_at: string | null;
}

interface OtpChallengeTableClient {
  from: (table: string) => {
    select: (cols: string) => {
      eq: (col: string, val: string) => {
        maybeSingle: () => Promise<{
          data: PortalOtpChallengeRow | null;
          error: { message?: string } | null;
        }>;
      };
    };
    update: (vals: Record<string, unknown>) => {
      eq: (col: string, val: string) => {
        is: (col: string, val: null) => {
          select: (cols: string) => {
            maybeSingle: () => Promise<{
              data: { id: string } | null;
              error: { message?: string } | null;
            }>;
          };
        };
      };
    };
  };
}

export async function POST(request: NextRequest) {
  const ip = extractClientIp(request.headers);
  const rateLimit = await checkDistributedRateLimit({
    key: `portal_auth:ip:${ip}`,
    maxAttempts: RATE_LIMIT_MAX,
    windowSeconds: RATE_LIMIT_WINDOW_SECONDS,
  });

  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: "Too many attempts. Please try again later." },
      {
        status: 429,
        headers: { "Retry-After": String(rateLimit.retryAfter || RATE_LIMIT_WINDOW_SECONDS) },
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

    const parsed = portalAuthSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json({ error: formatZodError(parsed.error) }, { status: 400 });
    }

    const { challenge_id, otp } = parsed.data;

    // Secondary rate limit per challenge ID
    const challengeRateLimit = await checkDistributedRateLimit({
      key: `portal_auth:challenge:${challenge_id}`,
      maxAttempts: 6,
      windowSeconds: 600,
    });
    if (!challengeRateLimit.allowed) {
      return NextResponse.json(
        { error: "Too many failed OTP attempts. Please request a new verification code." },
        {
          status: 429,
          headers: { "Retry-After": String(challengeRateLimit.retryAfter || 600) },
        }
      );
    }

    let supabase: SupabaseClient<Database>;
    try {
      supabase = createAdminClient();
    } catch {
      if (process.env.NODE_ENV === "production") {
        console.error("[PortalAuth] SUPABASE_SERVICE_ROLE_KEY is missing in production.");
        return NextResponse.json(
          { error: "Authentication service is temporarily unavailable." },
          { status: 503 }
        );
      }
      supabase = await createServerSupabaseClient();
    }

    const otpDb = supabase as unknown as OtpChallengeTableClient;
    const { data: challenge, error: challengeErr } = await otpDb
      .from("portal_otp_challenges")
      .select("id, student_id, email, code_hash, attempts, max_attempts, expires_at, consumed_at")
      .eq("id", challenge_id)
      .maybeSingle();

    if (challengeErr) {
      console.error("[PortalAuth] OTP challenge lookup failed:", challengeErr.message);
      return NextResponse.json({ error: "Verification failed." }, { status: 500 });
    }

    if (!challenge || challenge.consumed_at) {
      return NextResponse.json(
        { error: "Verification code is invalid or already used. Please request a new code." },
        { status: 401 }
      );
    }

    if (new Date(challenge.expires_at).getTime() <= Date.now()) {
      return NextResponse.json(
        { error: "Verification code has expired. Please request a new code." },
        { status: 401 }
      );
    }

    if (challenge.attempts >= challenge.max_attempts) {
      return NextResponse.json(
        { error: "Maximum OTP attempts reached. Please request a new verification code." },
        { status: 429 }
      );
    }

    const isValidOtp = verifyPortalOtpHash(challenge.id, otp, challenge.code_hash);
    if (!isValidOtp) {
      const nextAttempts = challenge.attempts + 1;
      await otpDb
        .from("portal_otp_challenges")
        .update({
          attempts: nextAttempts,
          ...(nextAttempts >= challenge.max_attempts
            ? { consumed_at: new Date().toISOString() }
            : {}),
        })
        .eq("id", challenge.id)
        .is("consumed_at", null)
        .select("id")
        .maybeSingle();

      const remaining = Math.max(0, challenge.max_attempts - nextAttempts);
      return NextResponse.json(
        {
          error:
            remaining > 0
              ? `Incorrect verification code. ${remaining} attempt${remaining === 1 ? "" : "s"} remaining.`
              : "Incorrect verification code. Please request a new code.",
        },
        { status: 401 }
      );
    }

    // Atomically consume the OTP challenge to prevent concurrent replay
    const { data: consumedRow, error: consumeErr } = await otpDb
      .from("portal_otp_challenges")
      .update({
        consumed_at: new Date().toISOString(),
        attempts: challenge.attempts + 1,
      })
      .eq("id", challenge.id)
      .is("consumed_at", null)
      .select("id")
      .maybeSingle();

    if (consumeErr || !consumedRow) {
      return NextResponse.json(
        { error: "Verification code has already been used. Please request a new code." },
        { status: 401 }
      );
    }

    const { data: rawStudent, error: studentErr } = await supabase
      .from("students")
      .select("id, student_id, class_id, section_id, roll, name, classes(id, name), sections(id, name)")
      .eq("id", challenge.student_id)
      .maybeSingle();

    if (studentErr || !rawStudent) {
      return NextResponse.json({ error: "Student record not found." }, { status: 404 });
    }

    const matchingStudent = rawStudent as unknown as PortalStudentRow;

    const response = NextResponse.json({
      success: true,
      student: matchingStudent,
    });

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
