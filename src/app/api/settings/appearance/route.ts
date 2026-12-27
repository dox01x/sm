import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { requireRole, sanitizeApiError } from "@/lib/api-auth";
import { checkMemoryRateLimit, extractClientIp } from "@/lib/rate-limit";
import { formatZodError, siteAppearanceUpdateSchema } from "@/lib/schemas/api";
import {
  getSiteAppearance,
  invalidatePublicBrandingCache,
} from "@/lib/supabase/public-branding";
import { SCHOOL_INFO_APPEARANCE_COLUMNS } from "@/lib/supabase/select-columns";
import { INSTITUTION_DEFAULTS } from "@/config/terminology";
import { normalizeSiteAppearance } from "@/config/site-appearance";

export const dynamic = "force-dynamic";

function isMissingAppearanceColumnError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const code = "code" in err ? String((err as { code?: unknown }).code ?? "") : "";
  const message = "message" in err ? String((err as { message?: unknown }).message ?? "") : "";
  if (code === "42703") return true;
  return (
    /(?:site_theme|site_font|site_display_font)/i.test(message) &&
    /does not exist/i.test(message)
  );
}

export async function GET(request: NextRequest) {
  try {
    if (request?.headers) {
      const ip = extractClientIp(request.headers);
      const limit = checkMemoryRateLimit(`public_site_appearance:ip:${ip}`, 60, 60);
      if (!limit.allowed) {
        return NextResponse.json(
          { success: false, error: "Too many requests. Please try again later." },
          { status: 429, headers: { "Retry-After": String(limit.retryAfter || 60) } }
        );
      }
    }

    const data = await getSiteAppearance();
    return NextResponse.json(
      { success: true, data },
      {
        headers: {
          "Cache-Control": "no-store, private",
        },
      }
    );
  } catch (error: unknown) {
    return NextResponse.json(
      { success: false, error: sanitizeApiError(error, "Failed to load site appearance settings") },
      { status: 500 }
    );
  }
}

export async function PUT(request: Request) {
  try {
    const auth = await requireRole(["super_admin"]);
    if (auth instanceof NextResponse) return auth;
    const { supabase } = auth;

    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      return NextResponse.json(
        { success: false, error: "Invalid JSON request body" },
        { status: 400 }
      );
    }

    const parsed = siteAppearanceUpdateSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: formatZodError(parsed.error) },
        { status: 400 }
      );
    }

    const { site_theme, site_font, site_display_font } = parsed.data;

    const { data: existing, error: lookupError } = await supabase
      .from("school_info")
      .select("id")
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();

    if (lookupError) {
      throw lookupError;
    }

    let savedRow: unknown = null;

    if (existing?.id) {
      const { data, error } = await supabase
        .from("school_info")
        .update({ site_theme, site_font, site_display_font } as never)
        .eq("id", existing.id)
        .select(SCHOOL_INFO_APPEARANCE_COLUMNS)
        .single();

      if (error) {
        if (isMissingAppearanceColumnError(error)) {
          return NextResponse.json(
            {
              success: false,
              code: "MIGRATION_REQUIRED",
              error:
                "Appearance columns are not yet applied in the database. Apply migration 20261215000000_site_appearance_settings.sql and try again.",
            },
            { status: 503 }
          );
        }
        throw error;
      }
      savedRow = data;
    } else {
      const { data, error } = await supabase
        .from("school_info")
        .insert({
          name: INSTITUTION_DEFAULTS.name,
          site_theme,
          site_font,
          site_display_font,
        } as never)
        .select(SCHOOL_INFO_APPEARANCE_COLUMNS)
        .single();

      if (error) {
        if (isMissingAppearanceColumnError(error)) {
          return NextResponse.json(
            {
              success: false,
              code: "MIGRATION_REQUIRED",
              error:
                "Appearance columns are not yet applied in the database. Apply migration 20261215000000_site_appearance_settings.sql and try again.",
            },
            { status: 503 }
          );
        }
        throw error;
      }
      savedRow = data;
    }

    invalidatePublicBrandingCache();
    revalidatePath("/", "layout");

    const normalized = normalizeSiteAppearance(
      savedRow as { site_theme?: unknown; site_font?: unknown; site_display_font?: unknown }
    );

    return NextResponse.json({
      success: true,
      data: normalized,
    });
  } catch (error: unknown) {
    return NextResponse.json(
      { success: false, error: sanitizeApiError(error, "Failed to update site appearance settings") },
      { status: 500 }
    );
  }
}
