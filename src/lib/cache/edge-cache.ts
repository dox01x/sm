import { runInBackground } from "@/lib/cloudflare-runtime";

interface CloudflareCacheStorage {
  default?: Cache;
}

function getDefaultEdgeCache(): Cache | null {
  try {
    const storage = (globalThis as unknown as { caches?: CloudflareCacheStorage })
      .caches;
    if (storage && storage.default && typeof storage.default.match === "function") {
      return storage.default;
    }
  } catch {
    return null;
  }
  return null;
}

function buildCacheUrl(key: string): string {
  return `https://cache.internal.local/__sm_edge_cache/${encodeURIComponent(key)}`;
}

/**
 * Reads a JSON value from Cloudflare Workers `caches.default` when running at the edge.
 * Safely returns null in Node.js / local dev / test environments.
 */
export async function readEdgeCache<T>(key: string): Promise<T | null> {
  const cache = getDefaultEdgeCache();
  if (!cache) return null;

  try {
    const matched = await cache.match(buildCacheUrl(key));
    if (!matched) return null;
    return (await matched.json()) as T;
  } catch {
    return null;
  }
}

/**
 * Writes a JSON value to Cloudflare Workers `caches.default` in the background (non-blocking).
 */
export function writeEdgeCache<T>(key: string, data: T, ttlSeconds = 300): void {
  const cache = getDefaultEdgeCache();
  if (!cache) return;

  try {
    const response = new Response(JSON.stringify(data), {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": `public, max-age=${ttlSeconds}`,
      },
    });
    runInBackground(cache.put(buildCacheUrl(key), response));
  } catch {
    // Edge cache write is best-effort only
  }
}

/**
 * Purges a key from Cloudflare Workers `caches.default`.
 * Returns a Promise so mutation routes can await deletion before responding,
 * while still registering with waitUntil as a safety net when called fire-and-forget.
 */
export function deleteEdgeCache(key: string): Promise<void> {
  const cache = getDefaultEdgeCache();
  if (!cache) return Promise.resolve();

  try {
    const task = cache.delete(buildCacheUrl(key)).then(
      () => undefined,
      () => undefined
    );
    runInBackground(task);
    return task;
  } catch {
    return Promise.resolve();
  }
}
