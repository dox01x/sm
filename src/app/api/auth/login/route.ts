import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { checkDistributedRateLimit, extractClientIp } from "@/lib/rate-limit";
import { verifyTurnstileToken } from "@/lib/turnstile";
import { formatZodError } from "@/lib/schemas/api";

export const dynamic = "force-dynamic";

const staffLoginRequestSchema = z.object({
  email: z.email("Valid email address is required"),
  password: z.string().min(1, "Password is required").max(512),
  turnstile_token: z.string().trim().max(2048).optional().nullable(),
});

function isMissingStatusColumnError(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  const code = err.code ?? "";
  const msg = (err.message ?? "").toLowerCase();
  return code === "42703" || code === "PGRST204" || (msg.includes("status") && msg.includes("does not exist"));
}

/**
 * Server-side staff login endpoint that enforces distributed rate limits and
 * single-use Cloudflare Turnstile verification before invoking Supabase Auth,
 * eliminating client-side guard bypasses and Turnstile token double-spend conflicts.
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

  const parsed = staffLoginRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json({ error: formatZodError(parsed.error) }, { status: 400 });
  }

  const { email, password, turnstile_token } = parsed.data;
  const normalizedEmail = email.trim().toLowerCase();

  // Verify Turnstile BEFORE per-email rate limiting so unauthenticated callers
  // without a valid token cannot lock out a targeted staff member's email.
  const turnstile = await verifyTurnstileToken({
    token: turnstile_token,
    expectedAction: "staff_login",
    clientIp: ip,
  });
  if (!turnstile.ok) {
    return NextResponse.json(
      { error: turnstile.error || "Security verification failed." },
      { status: 403 }
    );
  }

  const emailLimit = await checkDistributedRateLimit({
    key: `staff_auth_guard:staff_login:email:${normalizedEmail}`,
    maxAttempts: 12,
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
  const { data: authData, error: signInError } = await supabase.auth.signInWithPassword({
    email: normalizedEmail,
    password,
  });

  if (signInError || !authData?.user) {
    return NextResponse.json(
      { error: "Invalid email or password." },
      { status: 401 }
    );
  }

  // Enforce profile active status immediately on sign-in
  try {
    const db = supabase as unknown as {
      from: (t: string) => {
        select: (cols: string) => {
          eq: (col: string, val: string) => {
            maybeSingle: () => Promise<{
              data: { role?: string | null; status?: string | null } | null;
              error: { code?: string; message?: string } | null;
            }>;
          };
        };
      };
    };

    const { data: profile, error: profileErr } = await db
      .from("profiles")
      .select("role, status")
      .eq("id", authData.user.id)
      .maybeSingle();

    if (!profileErr && profile?.status === "inactive") {
      await supabase.auth.signOut().catch(() => {});
      return NextResponse.json(
        { error: "Your account has been deactivated. Contact an administrator." },
        { status: 403 }
      );
    }
    if (profileErr && !isMissingStatusColumnError(profileErr)) {
      console.error("[AuthLogin] Profile status check warning:", profileErr);
    }
  } catch (err) {
    console.error("[AuthLogin] Profile lookup exception:", err);
  }

  return NextResponse.json({ success: true });
}
