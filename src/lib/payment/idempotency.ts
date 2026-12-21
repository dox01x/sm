/**
 * Idempotency Key Architecture & Atomic Mutation Locks
 * Universal Implementation (Compatible with Browser, Node.js, Edge, and Turbopack)
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";

export interface IdempotencyCheckResult {
  isDuplicate: boolean;
  inProgress: boolean;
  lockToken?: string;
  cachedResponse?: {
    status: number;
    body: unknown;
  };
  error?: string;
}

function generateLockToken(): string {
  if (typeof globalThis !== "undefined" && globalThis.crypto && typeof globalThis.crypto.randomUUID === "function") {
    return globalThis.crypto.randomUUID();
  }
  const hex = () => Math.floor(Math.random() * 0xffffffff).toString(16).padStart(8, "0");
  return `${hex()}-${hex().slice(0, 4)}-4${hex().slice(0, 3)}-8${hex().slice(0, 3)}-${hex()}${hex().slice(0, 4)}`;
}

function isMissingLockTokenColumnError(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  const msg = (err.message || "").toLowerCase();
  return (
    (err.code === "42703" || err.code === "PGRST204") &&
    msg.includes("lock_token")
  );
}

/**
 * Canonical JSON serialization (recursively sorted object keys) so equivalent
 * payloads always produce identical hashes regardless of key insertion order.
 */
function canonicalStringify(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalStringify(item)).join(",")}]`;
  }
  const obj = value as Record<string, unknown>;
  const sortedKeys = Object.keys(obj).sort();
  return `{${sortedKeys
    .filter((k) => obj[k] !== undefined)
    .map((k) => `${JSON.stringify(k)}:${canonicalStringify(obj[k])}`)
    .join(",")}}`;
}

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function sha256Hex(input: string): string {
  const bytes = new TextEncoder().encode(input);
  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  const h = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ]);
  const w = new Uint32Array(64);
  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(offset + i * 4, false);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (hh + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;
      hh = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }
    h[0] = (h[0] + a) >>> 0;
    h[1] = (h[1] + b) >>> 0;
    h[2] = (h[2] + c) >>> 0;
    h[3] = (h[3] + d) >>> 0;
    h[4] = (h[4] + e) >>> 0;
    h[5] = (h[5] + f) >>> 0;
    h[6] = (h[6] + g) >>> 0;
    h[7] = (h[7] + hh) >>> 0;
  }

  return Array.from(h)
    .map((v) => v.toString(16).padStart(8, "0"))
    .join("");
}

/**
 * Computes a deterministic cryptographic SHA-256 hash of the canonicalized request payload.
 */
export function hashPayload(payload: unknown): string {
  const str = typeof payload === "string" ? payload : canonicalStringify(payload || {});
  return sha256Hex(str);
}

/**
 * Generates a high-entropy idempotency key (Browser & Server safe).
 */
export function generateIdempotencyKey(prefix: string = "idemp"): string {
  let uuid = "";
  if (typeof globalThis !== "undefined" && globalThis.crypto && typeof globalThis.crypto.randomUUID === "function") {
    uuid = globalThis.crypto.randomUUID().replace(/-/g, "");
  } else {
    uuid = Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15);
  }
  return `${prefix}_${Date.now()}_${uuid}`;
}

// In-memory fallback map for test environments without full DB connectivity
const memoryIdempotencyStore = new Map<
  string,
  {
    hash: string;
    status: "PROCESSING" | "COMPLETED" | "FAILED";
    lockToken?: string;
    statusCode?: number;
    responseBody?: unknown;
    lockedAt: number;
  }
>();

/**
 * Checks and acquires an idempotency lock for a mutation request.
 */
export async function acquireIdempotencyLock(
  supabase: SupabaseClient<Database> | null,
  key: string,
  scope: string,
  payload: unknown,
  userId?: string | null
): Promise<IdempotencyCheckResult> {
  if (!key || typeof key !== "string" || key.trim().length === 0) {
    return { isDuplicate: false, inProgress: false };
  }

  const currentHash = hashPayload(payload);
  const trimmedKey = key.trim();
  const lockToken = generateLockToken();

  if (!supabase) {
    // Memory store fallback for tests
    const existing = memoryIdempotencyStore.get(trimmedKey);
    if (existing) {
      if (existing.hash !== currentHash) {
        return {
          isDuplicate: true,
          inProgress: false,
          error: "Idempotency key reused with different request payload",
        };
      }
      if (existing.status === "PROCESSING") {
        return { isDuplicate: true, inProgress: true };
      }
      if (existing.status === "FAILED") {
        memoryIdempotencyStore.set(trimmedKey, {
          hash: currentHash,
          status: "PROCESSING",
          lockToken,
          lockedAt: Date.now(),
        });
        return { isDuplicate: false, inProgress: false, lockToken };
      }
      return {
        isDuplicate: true,
        inProgress: false,
        cachedResponse: {
          status: existing.statusCode || 200,
          body: existing.responseBody,
        },
      };
    }

    memoryIdempotencyStore.set(trimmedKey, {
      hash: currentHash,
      status: "PROCESSING",
      lockToken,
      lockedAt: Date.now(),
    });
    return { isDuplicate: false, inProgress: false, lockToken };
  }

  try {
    // 1. Check if key already exists
    const { data: existingRecord, error: selectErr } = await supabase
      .from("payment_idempotency_keys")
      .select("key, scope, user_id, request_hash, status, locked_at, expires_at, response_status, response_body")
      .eq("key", trimmedKey)
      .maybeSingle();

    if (!selectErr && existingRecord) {
      const expiresAtMs = existingRecord.expires_at
        ? new Date(existingRecord.expires_at).getTime()
        : null;
      const isExpired = expiresAtMs !== null && Number.isFinite(expiresAtMs) && expiresAtMs <= Date.now();

      if (!isExpired) {
        if (
          (existingRecord.scope && existingRecord.scope !== scope) ||
          (existingRecord.user_id ?? null) !== (userId ?? null)
        ) {
          return {
            isDuplicate: true,
            inProgress: false,
            error: "Idempotency key belongs to a different operation or user.",
          };
        }

        // Check payload hash match
        if (existingRecord.request_hash !== currentHash) {
          return {
            isDuplicate: true,
            inProgress: false,
            error: "Idempotency key was previously used with a different payload.",
          };
        }

        if (existingRecord.status === "PROCESSING") {
          // If locked more than 60 seconds ago, consider it timed out and allow recovery
          const lockedTime = new Date(existingRecord.locked_at).getTime();
          if (Date.now() - lockedTime < 60000) {
            return {
              isDuplicate: true,
              inProgress: true,
              error: "A request with this Idempotency-Key is currently in progress. Please wait.",
            };
          }
        }

        if (existingRecord.status === "COMPLETED") {
          return {
            isDuplicate: true,
            inProgress: false,
            cachedResponse: {
              status: existingRecord.response_status || 200,
              body: existingRecord.response_body,
            },
          };
        }

        if (existingRecord.status === "FAILED") {
          let reclaimRes = await supabase
            .from("payment_idempotency_keys")
            .update({
              status: "PROCESSING",
              lock_token: lockToken,
              locked_at: new Date().toISOString(),
              expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
            })
            .eq("key", trimmedKey)
            .eq("status", "FAILED")
            .select("key");
          if (isMissingLockTokenColumnError(reclaimRes.error)) {
            reclaimRes = await supabase
              .from("payment_idempotency_keys")
              .update({
                status: "PROCESSING",
                locked_at: new Date().toISOString(),
                expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
              })
              .eq("key", trimmedKey)
              .eq("status", "FAILED")
              .select("key");
          }
          if (reclaimRes.data && reclaimRes.data.length > 0) {
            return { isDuplicate: false, inProgress: false, lockToken };
          }
        }
      } else {
        await supabase
          .from("payment_idempotency_keys")
          .delete()
          .eq("key", trimmedKey)
          .eq("expires_at", existingRecord.expires_at);
      }
    }

    // 2. Atomically acquire the lock.
    // ignoreDuplicates makes the upsert a no-op if the key already exists
    // (PK conflict) — 0 inserted rows means another request holds the lock.
    let insertRes = await supabase
      .from("payment_idempotency_keys")
      .upsert(
        {
          key: trimmedKey,
          scope,
          request_hash: currentHash,
          user_id: userId || null,
          status: "PROCESSING",
          lock_token: lockToken,
          locked_at: new Date().toISOString(),
          expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
        },
        { onConflict: "key", ignoreDuplicates: true }
      )
      .select("key");

    if (isMissingLockTokenColumnError(insertRes.error)) {
      insertRes = await supabase
        .from("payment_idempotency_keys")
        .upsert(
          {
            key: trimmedKey,
            scope,
            request_hash: currentHash,
            user_id: userId || null,
            status: "PROCESSING",
            locked_at: new Date().toISOString(),
            expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
          },
          { onConflict: "key", ignoreDuplicates: true }
        )
        .select("key");
    }

    const { data: insertedRows, error: insertErr } = insertRes;

    if (insertErr) {
      console.error("Idempotency lock acquire failed:", insertErr.message);
      // Fail closed: never allow a financial mutation when locking cannot be verified.
      return {
        isDuplicate: true,
        inProgress: false,
        error: "Unable to verify request uniqueness. Please retry.",
      };
    }

    if (!insertedRows || insertedRows.length === 0) {
      // Key already exists — it was created between our first check and the
      // insert, OR it is a stale lock we intended to recover. Re-read and decide.
      const { data: record } = await supabase
        .from("payment_idempotency_keys")
        .select("key, scope, user_id, request_hash, status, locked_at, response_status, response_body")
        .eq("key", trimmedKey)
        .maybeSingle();

      if (
        record &&
        ((record.scope && record.scope !== scope) ||
          (record.user_id ?? null) !== (userId ?? null))
      ) {
        return {
          isDuplicate: true,
          inProgress: false,
          error: "Idempotency key belongs to a different operation or user.",
        };
      }

      if (record && record.request_hash !== currentHash) {
        return {
          isDuplicate: true,
          inProgress: false,
          error: "Idempotency key was previously used with a different payload.",
        };
      }

      const lockedTime = record?.locked_at ? new Date(record.locked_at).getTime() : 0;
      const isStale = Date.now() - lockedTime >= 60000;

      if (record && record.status === "COMPLETED") {
        return {
          isDuplicate: true,
          inProgress: false,
          cachedResponse: {
            status: record.response_status || 200,
            body: record.response_body,
          },
        };
      }

      const nextExpiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

      if (record && record.status === "FAILED") {
        let reclaimFailed = await supabase
          .from("payment_idempotency_keys")
          .update({
            status: "PROCESSING",
            lock_token: lockToken,
            locked_at: new Date().toISOString(),
            expires_at: nextExpiresAt,
          })
          .eq("key", trimmedKey)
          .eq("status", "FAILED")
          .select("key");

        if (isMissingLockTokenColumnError(reclaimFailed.error)) {
          reclaimFailed = await supabase
            .from("payment_idempotency_keys")
            .update({
              status: "PROCESSING",
              locked_at: new Date().toISOString(),
              expires_at: nextExpiresAt,
            })
            .eq("key", trimmedKey)
            .eq("status", "FAILED")
            .select("key");
        }

        if (reclaimFailed.data && reclaimFailed.data.length > 0) {
          return { isDuplicate: false, inProgress: false, lockToken };
        }
        return {
          isDuplicate: true,
          inProgress: true,
          error: "A request with this Idempotency-Key is currently in progress. Please wait.",
        };
      }

      if (!isStale) {
        return {
          isDuplicate: true,
          inProgress: true,
          error: "A request with this Idempotency-Key is currently in progress. Please wait.",
        };
      }

      // Attempt to steal a stale (>60s) PROCESSING lock with a new fencing token & refreshed expiry.
      let stealRes = await supabase
        .from("payment_idempotency_keys")
        .update({
          status: "PROCESSING",
          lock_token: lockToken,
          locked_at: new Date().toISOString(),
          expires_at: nextExpiresAt,
        })
        .eq("key", trimmedKey)
        .in("status", ["PROCESSING", "FAILED"])
        .lte("locked_at", new Date(Date.now() - 60000).toISOString())
        .select("key");

      if (isMissingLockTokenColumnError(stealRes.error)) {
        stealRes = await supabase
          .from("payment_idempotency_keys")
          .update({
            status: "PROCESSING",
            locked_at: new Date().toISOString(),
            expires_at: nextExpiresAt,
          })
          .eq("key", trimmedKey)
          .in("status", ["PROCESSING", "FAILED"])
          .lte("locked_at", new Date(Date.now() - 60000).toISOString())
          .select("key");
      }

      if (!stealRes.data || stealRes.data.length === 0) {
        return {
          isDuplicate: true,
          inProgress: true,
          error: "A request with this Idempotency-Key is currently in progress. Please wait.",
        };
      }

      return { isDuplicate: false, inProgress: false, lockToken };
    }

    return { isDuplicate: false, inProgress: false, lockToken };
  } catch (err: unknown) {
    console.error("Idempotency lock error:", err);
    // Fail closed on unexpected errors as well.
    return {
      isDuplicate: true,
      inProgress: false,
      error: "Unable to verify request uniqueness. Please retry.",
    };
  }
}

/**
 * Finalizes the idempotency lock by storing the response status and body.
 */
export async function completeIdempotencyLock(
  supabase: SupabaseClient<Database> | null,
  key: string,
  statusCode: number,
  responseBody: unknown,
  lockToken?: string
): Promise<void> {
  if (!key) return;
  const trimmedKey = key.trim();

  if (!supabase) {
    const existing = memoryIdempotencyStore.get(trimmedKey);
    if (existing && (!lockToken || existing.lockToken === lockToken)) {
      existing.status = statusCode >= 200 && statusCode < 300 ? "COMPLETED" : "FAILED";
      existing.statusCode = statusCode;
      existing.responseBody = responseBody;
    }
    return;
  }

  try {
    const isSuccess = statusCode >= 200 && statusCode < 300;
    const updatePayload = {
      status: isSuccess ? "COMPLETED" : "FAILED",
      response_status: statusCode,
      response_body: responseBody as Database["public"]["Tables"]["payment_idempotency_keys"]["Update"]["response_body"],
      updated_at: new Date().toISOString(),
    };

    let query = supabase
      .from("payment_idempotency_keys")
      .update(updatePayload)
      .eq("key", trimmedKey)
      .eq("status", "PROCESSING");

    if (lockToken) {
      query = query.eq("lock_token", lockToken);
    }

    const { error } = await query;
    if (lockToken && isMissingLockTokenColumnError(error)) {
      await supabase
        .from("payment_idempotency_keys")
        .update(updatePayload)
        .eq("key", trimmedKey)
        .eq("status", "PROCESSING");
    }
  } catch (err) {
    console.error("Failed to complete idempotency lock:", err);
  }
}

/**
 * Releases or clears an idempotency lock on failure.
 */
export async function releaseIdempotencyLock(
  supabase: SupabaseClient<Database> | null,
  key: string,
  lockToken?: string
): Promise<void> {
  if (!key) return;
  const trimmedKey = key.trim();

  if (!supabase) {
    const existing = memoryIdempotencyStore.get(trimmedKey);
    if (existing && (!lockToken || existing.lockToken === lockToken)) {
      memoryIdempotencyStore.delete(trimmedKey);
    }
    return;
  }

  try {
    let query = supabase
      .from("payment_idempotency_keys")
      .delete()
      .eq("key", trimmedKey)
      .eq("status", "PROCESSING");

    if (lockToken) {
      query = query.eq("lock_token", lockToken);
    }

    const { error } = await query;
    if (lockToken && isMissingLockTokenColumnError(error)) {
      await supabase
        .from("payment_idempotency_keys")
        .delete()
        .eq("key", trimmedKey)
        .eq("status", "PROCESSING");
    }
  } catch (err) {
    console.error("Failed to release idempotency lock:", err);
  }
}
