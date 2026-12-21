import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { checkDistributedRateLimit, extractClientIp } from "@/lib/rate-limit";
import { verifyTurnstileToken } from "@/lib/turnstile";
import { formatZodError } from "@/lib/schemas/api";

export const dynamic = "force-dynamic";

const authGuardSchema = z.object({
  action: z.enum(["staff_login", "forgot_password"]),
  email: z.email("Valid email address is required"),
  turnstile_token: z.string().trim().max(2048).optional().nullable(),
});

/**
 * Server-side rate limit + Cloudflare Turnstile verification gate
 * invoked before Supabase Auth signInWithPassword / resetPasswordForEmail.
 */
export async function POST(request: NextRequest) {
  const ip = extractClientIp(request.headers);

  const ipLimit = await checkDistributedRateLimit({
    key: `staff_auth_guard:ip:${ip}`,
    maxAttempts: 10,
    windowSeconds: 60,
    failClosed: true,
  });
  if (!ipLimit.allowed) {
    return NextResponse.json(
      { error: "Too many authentication attempts. Please wait a minute and try again." },
      {
        status: 429,
        headers: { "Retry-After": String(ipLimit.retryAfter || 60) },
      }
    );
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request payload." }, { status: 400 });
  }

  const parsed = authGuardSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json({ error: formatZodError(parsed.error) }, { status: 400 });
  }

  const { action, email, turnstile_token } = parsed.data;
  const normalizedEmail = email.trim().toLowerCase();

  // Verify Turnstile BEFORE per-email rate limiting so unauthenticated callers
  // without a valid token cannot lock out a targeted staff member's email.
  const turnstile = await verifyTurnstileToken({
    token: turnstile_token,
    expectedAction: action,
    clientIp: ip,
  });
  if (!turnstile.ok) {
    return NextResponse.json(
      { error: turnstile.error || "Security verification failed." },
      { status: 403 }
    );
  }

  const emailLimit = await checkDistributedRateLimit({
    key: `staff_auth_guard:${action}:email:${normalizedEmail}`,
    maxAttempts: action === "forgot_password" ? 5 : 12,
    windowSeconds: 900,
    failClosed: true,
  });
  if (!emailLimit.allowed) {
    return NextResponse.json(
      { error: "Too many attempts for this account. Please try again later." },
      {
        status: 429,
        headers: { "Retry-After": String(emailLimit.retryAfter || 900) },
      }
    );
  }

  return NextResponse.json({ success: true });
}
