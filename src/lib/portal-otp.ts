import { createHmac, randomInt, timingSafeEqual } from "crypto";

export const PORTAL_OTP_TTL_SECONDS = 5 * 60; // 5 minutes
export const PORTAL_OTP_MAX_ATTEMPTS = 5;
export const PORTAL_OTP_RESEND_COOLDOWN_SECONDS = 60;

function getOtpSigningSecret(): string {
  const secret = (process.env.PORTAL_SESSION_SECRET || "").trim();
  if (secret.length > 0) return secret;

  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "Critical Security Configuration Error: PORTAL_SESSION_SECRET must be set in production for OTP hashing."
    );
  }
  return "school-erp-dev-portal-otp-secret-local-only";
}

/**
 * Generates a cryptographically strong 6-digit numeric OTP.
 */
export function generateSixDigitOtp(): string {
  return String(randomInt(100000, 1000000));
}

/**
 * Computes an HMAC-SHA256 digest bound to the challenge ID so raw OTPs are never stored.
 */
export function hashPortalOtp(challengeId: string, otp: string): string {
  const cleanOtp = otp.replace(/\s+/g, "").trim();
  return createHmac("sha256", getOtpSigningSecret())
    .update(`portal-otp:v1:${challengeId}:${cleanOtp}`)
    .digest("hex");
}

/**
 * Constant-time comparison between a submitted OTP and stored challenge hash.
 */
export function verifyPortalOtpHash(
  challengeId: string,
  submittedOtp: string,
  expectedHash: string
): boolean {
  const cleanOtp = (submittedOtp || "").replace(/\s+/g, "").trim();
  if (!/^\d{6}$/.test(cleanOtp) || !expectedHash) {
    return false;
  }

  const actualHash = hashPortalOtp(challengeId, cleanOtp);
  const actualBuf = Buffer.from(actualHash, "utf8");
  const expectedBuf = Buffer.from(expectedHash, "utf8");

  if (actualBuf.length !== expectedBuf.length) {
    return false;
  }
  return timingSafeEqual(actualBuf, expectedBuf);
}
