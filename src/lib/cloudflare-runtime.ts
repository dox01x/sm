/**
 * Safe background task runner for Cloudflare Workers (via ctx.waitUntil)
 * with graceful fallback in local Node.js development and test environments.
 */
export function runInBackground(task: Promise<unknown>): void {
  const safeTask = task.catch((err: unknown) => {
    console.error("[Background Task Error]", err);
  });

  try {
    // Dynamic import avoids breaking Node/tsx test runners when Worker bindings are absent.
    void import("@opennextjs/cloudflare")
      .then((mod) => {
        if (typeof mod.getCloudflareContext === "function") {
          try {
            const cfCtx = mod.getCloudflareContext();
            if (cfCtx?.ctx && typeof cfCtx.ctx.waitUntil === "function") {
              cfCtx.ctx.waitUntil(safeTask);
              return;
            }
          } catch {
            // Outside Cloudflare Workers request lifecycle (e.g. Node dev/test)
          }
        }
        void safeTask;
      })
      .catch(() => {
        void safeTask;
      });
  } catch {
    void safeTask;
  }
}
