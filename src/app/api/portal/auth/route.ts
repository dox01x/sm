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
  isPortalSessionVersionValid,
  resolveStudentPortalTokenVersion,
  verifyPortalSessionPayload,
} from "@/lib/portal-session";
import { isMissingRpcError } from "@/lib/finance-utils";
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
    failClosed: true,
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
      failClosed: true,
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
    let claimedChallenge: {
      id: string;
      student_id: string;
      code_hash: string;
      attempts: number;
      max_attempts: number;
      expires_at: string;
    } | null = null;
    let attemptAlreadyIncremented = false;

    // Prefer atomic row-locked attempt increment via `claim_portal_otp_attempt` RPC
    // to prevent concurrent OTP brute-force races across parallel requests.
    const rpcRes = await (supabase as unknown as {
      rpc: (
        fn: string,
        args: Record<string, unknown>
      ) => Promise<{
        data: Array<{
          id: string;
          student_id: string;
          code_hash: string;
          attempts: number;
          max_attempts: number;
          expires_at: string;
        }> | null;
        error: { code?: string; message?: string } | null;
      }>;
    }).rpc("claim_portal_otp_attempt", { p_challenge_id: challenge_id });

    if (!rpcRes.error) {
      attemptAlreadyIncremented = true;
      const rows = Array.isArray(rpcRes.data) ? rpcRes.data : [];
      claimedChallenge = rows[0] ?? null;

      if (!claimedChallenge) {
        const { data: meta } = await otpDb
          .from("portal_otp_challenges")
          .select("id, attempts, max_attempts, expires_at, consumed_at")
          .eq("id", challenge_id)
          .maybeSingle();

        if (
          meta &&
          !meta.consumed_at &&
          new Date(meta.expires_at).getTime() > Date.now() &&
          meta.attempts >= meta.max_attempts
        ) {
          return NextResponse.json(
            { error: "Maximum OTP attempts reached. Please request a new verification code." },
            { status: 429 }
          );
        }
        return NextResponse.json(
          { error: "Verification code is invalid, expired, or already used. Please request a new code." },
          { status: 401 }
        );
      }
    } else if (
      isMissingRpcError(rpcRes.error) ||
      (process.env.NODE_ENV !== "production" && rpcRes.error.code === "42501")
    ) {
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

      claimedChallenge = challenge;
    } else {
      console.error("[PortalAuth] claim_portal_otp_attempt RPC failed:", rpcRes.error.message);
      return NextResponse.json({ error: "Verification failed." }, { status: 500 });
    }

    const isValidOtp = verifyPortalOtpHash(claimedChallenge.id, otp, claimedChallenge.code_hash);
    if (!isValidOtp) {
      const nextAttempts = attemptAlreadyIncremented
        ? claimedChallenge.attempts
        : claimedChallenge.attempts + 1;

      if (!attemptAlreadyIncremented || nextAttempts >= claimedChallenge.max_attempts) {
        await otpDb
          .from("portal_otp_challenges")
          .update({
            attempts: nextAttempts,
            ...(nextAttempts >= claimedChallenge.max_attempts
              ? { consumed_at: new Date().toISOString() }
              : {}),
          })
          .eq("id", claimedChallenge.id)
          .is("consumed_at", null)
          .select("id")
          .maybeSingle();
      }

      const remaining = Math.max(0, claimedChallenge.max_attempts - nextAttempts);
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
    const finalAttempts = attemptAlreadyIncremented
      ? claimedChallenge.attempts
      : claimedChallenge.attempts + 1;
    const { data: consumedRow, error: consumeErr } = await otpDb
      .from("portal_otp_challenges")
      .update({
        consumed_at: new Date().toISOString(),
        attempts: finalAttempts,
      })
      .eq("id", claimedChallenge.id)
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
      .eq("id", claimedChallenge.student_id)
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

export async function DELETE(request: NextRequest) {
  // Server-side revocation: bump student's portal_token_version ONLY if the presented
  // cookie matches the currently active token version so an already-revoked cookie
  // cannot be replayed to repeatedly force-logout active guardian sessions.
  try {
    const ip = request?.headers ? extractClientIp(request.headers) : "unknown";
    const limit = await checkDistributedRateLimit({
      key: `portal_logout:ip:${ip}`,
      maxAttempts: 20,
      windowSeconds: 60,
    });
    if (!limit.allowed) {
      return NextResponse.json(
        { error: "Too many logout requests. Please wait a minute and try again." },
        { status: 429, headers: { "Retry-After": String(limit.retryAfter || 60) } }
      );
    }

    const token = request?.cookies?.get(PORTAL_SESSION_COOKIE)?.value;
    const payload = verifyPortalSessionPayload(token);
    if (payload?.studentId) {
      const admin = createAdminClient();
      const versionStillValid = await isPortalSessionVersionValid(admin, payload);
      if (versionStillValid) {
        const currentVersion = await resolveStudentPortalTokenVersion(admin, payload.studentId);
        if (currentVersion !== null && currentVersion === payload.tokenVersion) {
          const nextVersion = currentVersion + 1;
          await (admin as unknown as {
            from: (t: string) => {
              update: (vals: Record<string, unknown>) => {
                eq: (col: string, val: string | number) => {
                  eq: (col2: string, val2: string | number) => Promise<unknown>;
                };
              };
            };
          })
            .from("students")
            .update({ portal_token_version: nextVersion })
            .eq("id", payload.studentId)
            .eq("portal_token_version", currentVersion);
        }
      }
    }
  } catch (err) {
    console.warn("[PortalAuth] Logout token revocation warning:", err);
  }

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
