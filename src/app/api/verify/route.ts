import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { checkDistributedRateLimit, extractClientIp } from "@/lib/rate-limit";
import { verifyTurnstileToken } from "@/lib/turnstile";
import { formatZodError } from "@/lib/schemas/api";

export const dynamic = "force-dynamic";

const verifyRequestSchema = z.object({
  serial: z.string().trim().min(1, "Serial number is required").max(128, "Serial number is too long"),
  turnstile_token: z.string().trim().max(2048).optional().nullable(),
});

/**
 * Turnstile + Rate-Limited document verification API endpoint.
 */
export async function POST(request: NextRequest) {
  const ip = extractClientIp(request.headers);
  const limitStatus = await checkDistributedRateLimit({
    key: `verify_doc:ip:${ip}`,
    maxAttempts: 10,
    windowSeconds: 60,
    failClosed: true,
  });

  if (!limitStatus.allowed) {
    return NextResponse.json(
      { error: "Too many verification requests. Please wait a minute and try again." },
      {
        status: 429,
        headers: { "Retry-After": String(limitStatus.retryAfter || 60) },
      }
    );
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request payload." }, { status: 400 });
  }

  const parsed = verifyRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json({ error: formatZodError(parsed.error) }, { status: 400 });
  }

  const { serial, turnstile_token } = parsed.data;

  const turnstile = await verifyTurnstileToken({
    token: turnstile_token,
    expectedAction: "document_verify",
    clientIp: ip,
  });
  if (!turnstile.ok) {
    return NextResponse.json(
      { error: turnstile.error || "Security verification failed." },
      { status: 403 }
    );
  }

  try {
    let client;
    try {
      client = createAdminClient();
    } catch {
      if (process.env.NODE_ENV === "production") {
        return NextResponse.json(
          { error: "Verification service is temporarily unavailable." },
          { status: 503 }
        );
      }
      client = await createServerSupabaseClient();
    }

    const { data, error } = await client.rpc("verify_document_by_serial", {
      p_serial: serial,
    });

    if (error) {
      return NextResponse.json(
        { error: "Verification registry could not be queried right now." },
        { status: 503 }
      );
    }

    return NextResponse.json({ success: true, result: data });
  } catch {
    return NextResponse.json(
      { error: "Verification service is temporarily unavailable." },
      { status: 503 }
    );
  }
}
