import { isValidRole, type UserRole } from "@/lib/rbac";

export const INTERNAL_AUTH_HEADER = "x-sm-verified-auth";
const MAX_TOKEN_TTL_MS = 15_000;

export interface VerifiedInternalAuthPayload {
  userId: string;
  email: string | null;
  role: UserRole;
  fullName: string;
  updatedAt: string;
  exp: number;
}

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

const GLOBAL_SECRET_SYMBOL = Symbol.for("sm.internalAuthFallbackSecret");
let cachedCryptoKey: { secret: string; key: CryptoKey } | null = null;

function getSigningSecret(): string | null {
  const dedicatedSecret = process.env.INTERNAL_AUTH_SECRET?.trim();
  if (dedicatedSecret) return `sm-internal-auth-v1:${dedicatedSecret}`;

  // Fail closed in production if dedicated INTERNAL_AUTH_SECRET is not configured
  // (never reuse SUPABASE_SERVICE_ROLE_KEY or PORTAL_SESSION_SECRET across trust boundaries;
  // returning null falls back cleanly to standard Supabase session verification in RSCs).
  if (process.env.NODE_ENV === "production") {
    return null;
  }

  const devFallbackEnv =
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    process.env.PORTAL_SESSION_SECRET?.trim();
  if (devFallbackEnv) return `sm-internal-auth-v1:${devFallbackEnv}`;

  // Share dev/test fallback across Next.js proxy & RSC module graphs via globalThis
  const g = globalThis as Record<symbol, string | undefined>;
  if (!g[GLOBAL_SECRET_SYMBOL]) {
    const bytes = new Uint8Array(32);
    globalThis.crypto.getRandomValues(bytes);
    g[GLOBAL_SECRET_SYMBOL] = Array.from(bytes, (b) =>
      b.toString(16).padStart(2, "0")
    ).join("");
  }
  return `sm-internal-auth-v1:${g[GLOBAL_SECRET_SYMBOL]}`;
}

async function getHmacKey(): Promise<CryptoKey | null> {
  if (!globalThis.crypto?.subtle) return null;
  const secret = getSigningSecret();
  if (!secret) return null;
  if (cachedCryptoKey && cachedCryptoKey.secret === secret) {
    return cachedCryptoKey.key;
  }
  const key = await globalThis.crypto.subtle.importKey(
    "raw",
    textEncoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"]
  );
  cachedCryptoKey = { secret, key };
  return key;
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(str: string): Uint8Array | null {
  try {
    const padded = str.replace(/-/g, "+").replace(/_/g, "/");
    const padLen = (4 - (padded.length % 4)) % 4;
    const binary = atob(padded + "=".repeat(padLen));
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      out[i] = binary.charCodeAt(i);
    }
    return out;
  } catch {
    return null;
  }
}

/**
 * Signs a short-lived verified auth context inside proxy.ts so Server Components
 * in the same request do not repeat supabase.auth.getUser() + profiles queries.
 */
export async function signInternalAuthHeader(
  payload: Omit<VerifiedInternalAuthPayload, "exp">
): Promise<string | null> {
  try {
    const key = await getHmacKey();
    if (!key) return null;

    const fullPayload: VerifiedInternalAuthPayload = {
      ...payload,
      exp: Date.now() + MAX_TOKEN_TTL_MS,
    };
    const encodedPayload = toBase64Url(
      textEncoder.encode(JSON.stringify(fullPayload))
    );
    const sigBuf = await globalThis.crypto.subtle.sign(
      "HMAC",
      key,
      textEncoder.encode(encodedPayload)
    );
    const encodedSig = toBase64Url(new Uint8Array(sigBuf));
    return `${encodedPayload}.${encodedSig}`;
  } catch {
    return null;
  }
}

/**
 * Verifies the HMAC-signed header produced by proxy.ts.
 * Always fails closed (returns null) if absent, tampered, malformed, or expired.
 */
export async function verifyInternalAuthHeader(
  rawHeader: string | null | undefined
): Promise<VerifiedInternalAuthPayload | null> {
  if (!rawHeader) return null;
  const dotIdx = rawHeader.indexOf(".");
  if (dotIdx <= 0 || dotIdx === rawHeader.length - 1) return null;

  try {
    const key = await getHmacKey();
    if (!key) return null;

    const encodedPayload = rawHeader.slice(0, dotIdx);
    const encodedSig = rawHeader.slice(dotIdx + 1);
    const sigBytes = fromBase64Url(encodedSig);
    if (!sigBytes) return null;

    const valid = await globalThis.crypto.subtle.verify(
      "HMAC",
      key,
      sigBytes.buffer as ArrayBuffer,
      textEncoder.encode(encodedPayload)
    );
    if (!valid) return null;

    const payloadBytes = fromBase64Url(encodedPayload);
    if (!payloadBytes) return null;

    const parsed = JSON.parse(textDecoder.decode(payloadBytes)) as Partial<VerifiedInternalAuthPayload>;
    if (
      !parsed ||
      typeof parsed.userId !== "string" ||
      !parsed.userId ||
      typeof parsed.exp !== "number" ||
      parsed.exp < Date.now() ||
      typeof parsed.role !== "string" ||
      !isValidRole(parsed.role)
    ) {
      return null;
    }

    return {
      userId: parsed.userId,
      email: typeof parsed.email === "string" ? parsed.email : null,
      role: parsed.role,
      fullName: typeof parsed.fullName === "string" ? parsed.fullName : "",
      updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : "",
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
}
