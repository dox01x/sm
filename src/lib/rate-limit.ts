import { createAdminClient } from "@/lib/supabase/admin";

export interface RateLimitResult {
  allowed: boolean;
  count: number;
  remaining: number;
  retryAfter: number;
  unavailable?: boolean;
}

interface RpcCapableAdminClient {
  rpc: (
    fn: string,
    args: Record<string, unknown>
  ) => PromiseLike<{ data: unknown; error: { message?: string } | null }>;
}

interface MemoryBucket {
  count: number;
  resetAt: number;
}

const MAX_MEMORY_BUCKETS = 2000;
const memoryBuckets = new Map<string, MemoryBucket>();

/**
 * Extracts the client IP address from request headers.
 * Prefers Cloudflare's authoritative `cf-connecting-ip` header over spoofable forwarding headers.
 */
export function extractClientIp(headers: Headers): string {
  const cfIp = headers.get("cf-connecting-ip")?.trim();
  if (cfIp) return cfIp;

  const realIp = headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;

  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }

  return "unknown";
}

/**
 * Bounded isolate-local fixed-window fallback used only when SUPABASE_SERVICE_ROLE_KEY
 * is unavailable (e.g., local dev/test environments) or when the RPC errors.
 */
export function checkMemoryRateLimit(
  key: string,
  maxAttempts: number,
  windowSeconds: number
): RateLimitResult {
  const now = Date.now();
  const windowMs = Math.max(1, windowSeconds) * 1000;

  if (memoryBuckets.size >= MAX_MEMORY_BUCKETS) {
    for (const [k, entry] of memoryBuckets.entries()) {
      if (now >= entry.resetAt) {
        memoryBuckets.delete(k);
      }
    }
    if (memoryBuckets.size >= MAX_MEMORY_BUCKETS) {
      const oldestKey = memoryBuckets.keys().next().value;
      if (oldestKey !== undefined) {
        memoryBuckets.delete(oldestKey);
      }
    }
  }

  const existing = memoryBuckets.get(key);
  if (!existing || now >= existing.resetAt) {
    memoryBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return {
      allowed: true,
      count: 1,
      remaining: Math.max(0, maxAttempts - 1),
      retryAfter: 0,
    };
  }

  existing.count += 1;
  const retryAfter = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
  const allowed = existing.count <= maxAttempts;

  return {
    allowed,
    count: existing.count,
    remaining: Math.max(0, maxAttempts - existing.count),
    retryAfter: allowed ? 0 : retryAfter,
  };
}

/**
 * Distributed rate limiter backed by Postgres `check_rate_limit` RPC (via service_role).
 * Falls back to a bounded in-memory limiter only when service_role is absent (dev/tests)
 * or if the RPC call fails unexpectedly.
 */
export async function checkDistributedRateLimit(options: {
  key: string;
  maxAttempts: number;
  windowSeconds: number;
  failClosed?: boolean;
}): Promise<RateLimitResult> {
  const { key, maxAttempts, windowSeconds, failClosed = false } = options;
  const shouldFailClosed = failClosed && process.env.NODE_ENV === "production";

  if (process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY) {
    try {
      const admin = createAdminClient() as unknown as RpcCapableAdminClient;
      const { data, error } = await admin.rpc("check_rate_limit", {
        p_key: key,
        p_max_attempts: maxAttempts,
        p_window_seconds: windowSeconds,
      });

      if (!error && data && typeof data === "object") {
        const row = data as Record<string, unknown>;
        return {
          allowed: Boolean(row.allowed),
          count: Number(row.count ?? 1),
          remaining: Math.max(0, Number(row.remaining ?? 0)),
          retryAfter: Math.max(0, Number(row.retry_after ?? 0)),
        };
      }

      if (error) {
        console.error("[RateLimit] check_rate_limit RPC error:", error.message || error);
      }
    } catch (err) {
      console.error("[RateLimit] check_rate_limit exception:", err);
    }

    if (shouldFailClosed) {
      return {
        allowed: false,
        count: maxAttempts + 1,
        remaining: 0,
        retryAfter: 60,
        unavailable: true,
      };
    }
  } else if (process.env.NODE_ENV === "production") {
    if (shouldFailClosed) {
      console.error("[RateLimit] SUPABASE_SERVICE_ROLE_KEY is missing in production; failing closed.");
      return {
        allowed: false,
        count: maxAttempts + 1,
        remaining: 0,
        retryAfter: 60,
        unavailable: true,
      };
    }
    console.warn("[RateLimit] SUPABASE_SERVICE_ROLE_KEY is missing in production; falling back to isolate-local memory limiter.");
  }

  return checkMemoryRateLimit(key, maxAttempts, windowSeconds);
}
