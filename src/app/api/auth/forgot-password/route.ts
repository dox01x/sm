import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { checkDistributedRateLimit, extractClientIp } from "@/lib/rate-limit";
import { verifyTurnstileToken } from "@/lib/turnstile";
import { formatZodError } from "@/lib/schemas/api";

export const dynamic = "force-dynamic";

const forgotPasswordRequestSchema = z.object({
  email: z.email("Valid email address is required"),
  turnstile_token: z.string().trim().max(2048).optional().nullable(),
});

function resolveCanonicalOrigin(request: NextRequest): string {
  const configured = (process.env.NEXT_PUBLIC_APP_URL || process.env.NEXT_PUBLIC_SITE_URL || "").trim();
  if (configured) {
    try {
      return new URL(configured).origin;
    } catch {
      // Fall through to request origin in non-production
    }
  }
  return request.nextUrl.origin;
}

/**
 * Server-side password recovery endpoint enforcing distributed rate limits and
 * single-use Cloudflare Turnstile verification before invoking Supabase Auth.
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

  const parsed = forgotPasswordRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json({ error: formatZodError(parsed.error) }, { status: 400 });
  }

  const { email, turnstile_token } = parsed.data;
  const normalizedEmail = email.trim().toLowerCase();

  const turnstile = await verifyTurnstileToken({
    token: turnstile_token,
    expectedAction: "forgot_password",
    clientIp: ip,
  });
  if (!turnstile.ok) {
    return NextResponse.json(
      { error: turnstile.error || "Security verification failed." },
      { status: 403 }
    );
  }

  const emailLimit = await checkDistributedRateLimit({
    key: `staff_auth_guard:forgot_password:email:${normalizedEmail}`,
    maxAttempts: 5,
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

  const supabase = await createServerSupabaseClient();
  const origin = resolveCanonicalOrigin(request);
  const { error } = await supabase.auth.resetPasswordForEmail(normalizedEmail, {
    redirectTo: `${origin}/auth/callback?next=/reset-password`,
  });

  if (error) {
    console.error("[AuthForgotPassword] resetPasswordForEmail error:", error.message);
  }

  // Return uniform success response to prevent account email enumeration.
  return NextResponse.json({ success: true });
}
