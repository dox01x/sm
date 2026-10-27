import { createHmac, timingSafeEqual } from "crypto";

/**
 * Signed, HttpOnly portal session tokens.
 *
 * The token format is: base64url("<studentId>.<expiryMs>") + "." + HMAC-SHA256(payload)
 * The signing secret comes from PORTAL_SESSION_SECRET, falling back to Supabase
 * secrets so local development works without extra configuration.
 */

export const PORTAL_SESSION_COOKIE = "portal_session";

export const PORTAL_SESSION_MAX_AGE = 60 * 60 * 24 * 7; // 7 days

function getSessionSecret(): string {
  const secret = process.env.PORTAL_SESSION_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (secret) return secret;

  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "Critical Security Configuration Error: PORTAL_SESSION_SECRET or SUPABASE_SERVICE_ROLE_KEY must be set in production to sign portal sessions."
    );
  }

  // Dev-only fallback secret (never reachable in production)
  return "school-erp-dev-portal-session-secret-local-only";
}

function signPayload(payload: string): string {
  return createHmac("sha256", getSessionSecret()).update(payload).digest("base64url");
}

export function createPortalSessionToken(studentId: string): string {
  const expiresAt = Date.now() + PORTAL_SESSION_MAX_AGE * 1000;
  const payload = `${studentId}.${expiresAt}`;
  return `${Buffer.from(payload).toString("base64url")}.${signPayload(payload)}`;
}

export function verifyPortalSessionToken(
  token: string | undefined | null
): string | null {
  if (!token) return null;

  const separatorIndex = token.lastIndexOf(".");
  if (separatorIndex <= 0) return null;

  const encodedPayload = token.slice(0, separatorIndex);
  const signature = token.slice(separatorIndex + 1);

  let payload: string;
  try {
    payload = Buffer.from(encodedPayload, "base64url").toString("utf8");
  } catch {
    return null;
  }

  const lastDot = payload.lastIndexOf(".");
  if (lastDot <= 0) return null;

  const studentId = payload.slice(0, lastDot);
  const expiresAt = Number(payload.slice(lastDot + 1));

  if (!studentId || !Number.isFinite(expiresAt) || expiresAt < Date.now()) {
    return null;
  }

  const expectedSignature = signPayload(payload);
  const signatureBuffer = Buffer.from(signature);
  const expectedBuffer = Buffer.from(expectedSignature);

  if (
    signatureBuffer.length !== expectedBuffer.length ||
    !timingSafeEqual(signatureBuffer, expectedBuffer)
  ) {
    return null;
  }

  return studentId;
}

export function clearPortalSessionCookie(response: import("next/server").NextResponse): void {
  response.cookies.set(PORTAL_SESSION_COOKIE, "", {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 0,
  });
}
