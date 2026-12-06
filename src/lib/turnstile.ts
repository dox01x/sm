/**
 * Canonical Server-Side Cloudflare Turnstile Verification
 *
 * Follows Cloudflare Turnstile best practices:
 * - Strict token validation (1..2048 chars)
 * - 10s timeout on siteverify fetch
 * - Checks `success === true`, `action` match, and optional `TURNSTILE_HOSTNAMES` allowlist
 * - Fail-closed when Turnstile is enabled (`TURNSTILE_SECRET` configured or `TURNSTILE_REQUIRED=true`)
 */

export interface TurnstileVerifyParams {
  token: string | undefined | null;
  expectedAction?: string;
  clientIp?: string | null;
}

export interface TurnstileVerifyResult {
  ok: boolean;
  skipped?: boolean;
  error?: string;
  errorCodes?: string[];
}

const SITEVERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const SITEVERIFY_TIMEOUT_MS = 10_000;

export function isTurnstileServerEnabled(): boolean {
  const secret = (process.env.TURNSTILE_SECRET || "").trim();
  const required = process.env.TURNSTILE_REQUIRED === "true";
  return secret.length > 0 || required;
}

function getExpectedHostnames(): Set<string> {
  return new Set(
    (process.env.TURNSTILE_HOSTNAMES || "")
      .split(",")
      .map((h) => h.trim().toLowerCase())
      .filter(Boolean)
  );
}

export async function verifyTurnstileToken(
  params: TurnstileVerifyParams
): Promise<TurnstileVerifyResult> {
  const secret = (process.env.TURNSTILE_SECRET || "").trim();
  const required = process.env.TURNSTILE_REQUIRED === "true";

  // Allow graceful operation until Cloudflare Turnstile keys are provisioned in env,
  // unless TURNSTILE_REQUIRED=true is explicitly set.
  if (!secret) {
    if (required) {
      console.error("[Turnstile] TURNSTILE_REQUIRED=true but TURNSTILE_SECRET is missing.");
      return { ok: false, error: "Security verification service is misconfigured." };
    }
    return { ok: true, skipped: true };
  }

  const token = typeof params.token === "string" ? params.token.trim() : "";
  if (token.length === 0 || token.length > 2048) {
    return {
      ok: false,
      error: "Please complete the security verification check.",
    };
  }

  const form = new URLSearchParams({
    secret,
    response: token,
  });
  if (params.clientIp && params.clientIp !== "unknown") {
    form.set("remoteip", params.clientIp);
  }

  let payload: {
    success?: boolean;
    action?: string;
    hostname?: string;
    "error-codes"?: string[];
  };

  try {
    const res = await fetch(SITEVERIFY_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: form,
      signal: AbortSignal.timeout(SITEVERIFY_TIMEOUT_MS),
    });

    if (!res.ok) {
      return {
        ok: false,
        error: "Security verification temporarily failed. Please try again.",
      };
    }

    payload = (await res.json()) as typeof payload;
  } catch (err: unknown) {
    console.error(
      "[Turnstile] siteverify request failed:",
      err instanceof Error ? err.message : err
    );
    return {
      ok: false,
      error: "Security verification could not be completed. Please try again.",
    };
  }

  if (!payload.success) {
    return {
      ok: false,
      error: "Security verification expired or failed. Please try again.",
      errorCodes: Array.isArray(payload["error-codes"]) ? payload["error-codes"] : [],
    };
  }

  if (
    params.expectedAction &&
    payload.action &&
    payload.action !== params.expectedAction
  ) {
    return {
      ok: false,
      error: "Security verification action mismatch. Please refresh and try again.",
    };
  }

  const expectedHostnames = getExpectedHostnames();
  if (expectedHostnames.size > 0) {
    const returnedHost = (payload.hostname || "").trim().toLowerCase();
    if (!returnedHost || !expectedHostnames.has(returnedHost)) {
      return {
        ok: false,
        error: "Security verification hostname mismatch.",
      };
    }
  }

  return { ok: true };
}
