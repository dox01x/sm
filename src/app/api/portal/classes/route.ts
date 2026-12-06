import { NextRequest, NextResponse } from "next/server";
import { checkDistributedRateLimit, extractClientIp } from "@/lib/rate-limit";
import { getPortalClasses } from "@/lib/portal/classes";

export const dynamic = "force-dynamic";

/**
 * Public non-PII class list for the Student/Guardian Portal sign-in dropdown.
 * Backed by cached server helper and edge cache headers.
 */
export async function GET(request: NextRequest) {
  try {
    const reqHeaders = (request as NextRequest | undefined)?.headers;
    if (reqHeaders) {
      const ip = extractClientIp(reqHeaders);
      const rateLimit = await checkDistributedRateLimit({
        key: `portal_classes:ip:${ip}`,
        maxAttempts: 60,
        windowSeconds: 60,
      });
      if (!rateLimit.allowed) {
        return NextResponse.json(
          { error: "Too many requests. Please try again later." },
          {
            status: 429,
            headers: { "Retry-After": String(rateLimit.retryAfter || 60) },
          }
        );
      }
    }

    const classes = await getPortalClasses();

    return NextResponse.json(
      { classes },
      {
        headers: {
          "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600",
        },
      }
    );
  } catch (err) {
    console.error("GET /api/portal/classes error:", err);
    return NextResponse.json({ error: "Failed to load classes" }, { status: 500 });
  }
}
