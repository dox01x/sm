/**
 * Safe background task runner for Cloudflare Workers (via ctx.waitUntil)
 * with graceful fallback in local Node.js development and test environments.
 */
type CloudflareContextFn = () => {
  ctx?: { waitUntil?: (promise: Promise<unknown>) => void };
};

let cachedGetCfCtx: CloudflareContextFn | null | undefined = undefined;
let loadingCfCtx: Promise<CloudflareContextFn | null> | null = null;

function resolveCloudflareContextFn(): Promise<CloudflareContextFn | null> {
  if (cachedGetCfCtx !== undefined) {
    return Promise.resolve(cachedGetCfCtx);
  }
  if (!loadingCfCtx) {
    loadingCfCtx = import("@opennextjs/cloudflare")
      .then((mod) => {
        cachedGetCfCtx =
          typeof mod.getCloudflareContext === "function"
            ? (mod.getCloudflareContext as CloudflareContextFn)
            : null;
        return cachedGetCfCtx;
      })
      .catch(() => {
        cachedGetCfCtx = null;
        return null;
      });
  }
  return loadingCfCtx;
}

export function runInBackground(task: Promise<unknown>): void {
  const safeTask = task.catch((err: unknown) => {
    console.error("[Background Task Error]", err);
  });

  // Fast synchronous path once the module has been resolved in this isolate.
  if (cachedGetCfCtx) {
    try {
      const cfCtx = cachedGetCfCtx();
      if (cfCtx?.ctx && typeof cfCtx.ctx.waitUntil === "function") {
        cfCtx.ctx.waitUntil(safeTask);
        return;
      }
    } catch {
      // Outside Cloudflare Workers request lifecycle (e.g. Node dev/test)
    }
    void safeTask;
    return;
  }

  try {
    void resolveCloudflareContextFn().then((fn) => {
      if (fn) {
        try {
          const cfCtx = fn();
          if (cfCtx?.ctx && typeof cfCtx.ctx.waitUntil === "function") {
            cfCtx.ctx.waitUntil(safeTask);
            return;
          }
        } catch {
          // Outside Cloudflare Workers request lifecycle
        }
      }
      void safeTask;
    });
  } catch {
    void safeTask;
  }
}
