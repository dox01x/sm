import { createHmac, timingSafeEqual } from "crypto";
import type { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";

/**
 * Signed, HttpOnly portal session tokens.
 *
 * The token format is: base64url("<studentId>.<expiryMs>") + "." + HMAC-SHA256(payload)
 * The signing secret comes strictly from PORTAL_SESSION_SECRET in production
 * (never reusing SUPABASE_SERVICE_ROLE_KEY). A local dev fallback is used only outside production.
 */

export const PORTAL_SESSION_COOKIE = "portal_session";

export const PORTAL_SESSION_MAX_AGE = 60 * 60 * 24 * 7; // 7 days

function getSessionSecret(): string {
  const secret = process.env.PORTAL_SESSION_SECRET;
  if (secret && secret.trim().length > 0) {
    return secret.trim();
  }

  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "Critical Security Configuration Error: PORTAL_SESSION_SECRET must be set in production to sign portal sessions."
    );
  }

  // Dev-only fallback secret (never reachable in production)
  return "school-erp-dev-portal-session-secret-local-only";
}

function signPayload(payload: string): string {
  return createHmac("sha256", getSessionSecret()).update(payload).digest("base64url");
}

export function createPortalSessionToken(studentId: string, tokenVersion = 1): string {
  const expiresAt = Date.now() + PORTAL_SESSION_MAX_AGE * 1000;
  const payload = `${studentId}.${expiresAt}.${tokenVersion}`;
  return `${Buffer.from(payload).toString("base64url")}.${signPayload(payload)}`;
}

export function verifyPortalSessionPayload(
  token: string | undefined | null
): { studentId: string; tokenVersion: number } | null {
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

  const parts = payload.split(".");
  if (parts.length < 2 || parts.length > 3) return null;

  const studentId = parts[0];
  const expiresAt = Number(parts[1]);
  const tokenVersion = parts.length === 3 ? Number(parts[2]) : 1;

  if (
    !studentId ||
    !Number.isFinite(expiresAt) ||
    expiresAt < Date.now() ||
    !Number.isFinite(tokenVersion)
  ) {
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

  return { studentId, tokenVersion };
}

export function verifyPortalSessionToken(
  token: string | undefined | null
): string | null {
  return verifyPortalSessionPayload(token)?.studentId ?? null;
}

export function clearPortalSessionCookie(response: NextResponse): void {
  response.cookies.set(PORTAL_SESSION_COOKIE, "", {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 0,
  });
}

function isMissingPortalVersionColumnError(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  const code = err.code ?? "";
  const msg = (err.message ?? "").toLowerCase();
  return (
    code === "42703" ||
    code === "PGRST204" ||
    (msg.includes("portal_token_version") && msg.includes("does not exist")) ||
    (msg.includes("portal_token_version") && msg.includes("schema cache"))
  );
}

type PortalTokenVersionLookup =
  | { status: "ok"; version: number }
  | { status: "unmigrated_or_missing" }
  | { status: "error" };

async function lookupStudentPortalTokenVersion(
  supabase: SupabaseClient<Database>,
  studentId: string
): Promise<PortalTokenVersionLookup> {
  try {
    const { data, error } = await (supabase as unknown as {
      from: (t: string) => {
        select: (c: string) => {
          eq: (col: string, val: string) => {
            maybeSingle: () => Promise<{
              data: { portal_token_version?: number | null } | null;
              error: { code?: string; message?: string } | null;
            }>;
          };
        };
      };
    })
      .from("students")
      .select("portal_token_version")
      .eq("id", studentId)
      .maybeSingle();

    if (error) {
      if (isMissingPortalVersionColumnError(error)) {
        return { status: "unmigrated_or_missing" };
      }
      return { status: "error" };
    }

    if (!data) {
      return { status: "error" };
    }

    const raw = data.portal_token_version;
    if (raw === undefined || raw === null) {
      return { status: "ok", version: 1 };
    }
    const parsed = Number(raw);
    return {
      status: "ok",
      version: Number.isFinite(parsed) && parsed >= 1 ? parsed : 1,
    };
  } catch {
    return { status: "error" };
  }
}

/**
 * Migration-safe lookup of `students.portal_token_version`.
 * Returns the integer version when the column exists, or `null` if the migration
 * adding `portal_token_version` has not been applied yet (so portal routes never
 * crash with HTTP 500 on pre-migration databases).
 */
export async function resolveStudentPortalTokenVersion(
  supabase: SupabaseClient<Database>,
  studentId: string
): Promise<number | null> {
  const result = await lookupStudentPortalTokenVersion(supabase, studentId);
  return result.status === "ok" ? result.version : null;
}

/**
 * Checks whether a decoded portal session's `tokenVersion` still matches the student's
 * current `portal_token_version` in Postgres. Fails open ONLY when the column does not
 * exist yet on pre-migration databases; fails closed on DB/query errors or version mismatch.
 */
export async function isPortalSessionVersionValid(
  supabase: SupabaseClient<Database>,
  session: { studentId: string; tokenVersion: number }
): Promise<boolean> {
  const result = await lookupStudentPortalTokenVersion(supabase, session.studentId);
  if (result.status === "error") return false;
  if (result.status === "unmigrated_or_missing") return true;
  return session.tokenVersion === result.version;
}
