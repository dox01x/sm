import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { requireRole, sanitizeApiError } from "@/lib/api-auth";
import { formatZodError, homepageContentUpdateSchema } from "@/lib/schemas/api";
import {
  getPublicSchoolBranding,
  invalidatePublicBrandingCache,
} from "@/lib/supabase/public-branding";
import { invalidatePublicHomepageCache } from "@/lib/supabase/public-homepage";
import { SCHOOL_INFO_HOMEPAGE_COLUMNS } from "@/lib/supabase/select-columns";
import { normalizeHomepageContent } from "@/config/homepage-content";

export const dynamic = "force-dynamic";

function isMissingHomepageColumnError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const code = "code" in err ? String((err as { code?: unknown }).code ?? "") : "";
  const message = "message" in err ? String((err as { message?: unknown }).message ?? "") : "";
  if (code === "42703") return true;
  return /homepage_content/i.test(message) && /does not exist/i.test(message);
}

export async function GET() {
  try {
    const auth = await requireRole(["super_admin", "admin"]);
    if (auth instanceof NextResponse) return auth;

    invalidatePublicHomepageCache();
    const branding = await getPublicSchoolBranding({ bypassCache: true });
    return NextResponse.json({
      success: true,
      data: branding.homepage_content,
    });
  } catch (error: unknown) {
    return NextResponse.json(
      { success: false, error: sanitizeApiError(error, "Failed to load homepage content") },
      { status: 500 }
    );
  }
}

export async function PUT(request: Request) {
  try {
    const auth = await requireRole(["super_admin", "admin"]);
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

    const parsed = homepageContentUpdateSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: formatZodError(parsed.error) },
        { status: 400 }
      );
    }

    const normalizedPayload = normalizeHomepageContent(parsed.data);

    const { data: existing, error: lookupError } = await supabase
      .from("school_info")
      .select("id")
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();

    if (lookupError) {
      throw lookupError;
    }

    let savedRow: { homepage_content?: unknown } | null = null;

    if (existing?.id) {
      const { data, error } = await supabase
        .from("school_info")
        .update({ homepage_content: normalizedPayload } as never)
        .eq("id", existing.id)
        .select(SCHOOL_INFO_HOMEPAGE_COLUMNS)
        .single();

      if (error) {
        if (isMissingHomepageColumnError(error)) {
          return NextResponse.json(
            {
              success: false,
              code: "MIGRATION_REQUIRED",
              error:
                "Homepage content column is not yet applied in the database. Apply migration 20261221000002_homepage_content_settings.sql and try again.",
            },
            { status: 503 }
          );
        }
        throw error;
      }
      savedRow = data as { homepage_content?: unknown };
    } else {
      const { data, error } = await supabase
        .from("school_info")
        .insert({ homepage_content: normalizedPayload } as never)
        .select(SCHOOL_INFO_HOMEPAGE_COLUMNS)
        .single();

      if (error) {
        if (isMissingHomepageColumnError(error)) {
          return NextResponse.json(
            {
              success: false,
              code: "MIGRATION_REQUIRED",
              error:
                "Homepage content column is not yet applied in the database. Apply migration 20261221000002_homepage_content_settings.sql and try again.",
            },
            { status: 503 }
          );
        }
        throw error;
      }
      savedRow = data as { homepage_content?: unknown };
    }

    invalidatePublicBrandingCache();
    invalidatePublicHomepageCache();
    revalidatePath("/", "layout");
    revalidatePath("/admission");
    revalidatePath("/notices");
    revalidatePath("/verify");

    return NextResponse.json({
      success: true,
      data: normalizeHomepageContent(savedRow?.homepage_content ?? normalizedPayload),
    });
  } catch (error: unknown) {
    return NextResponse.json(
      { success: false, error: sanitizeApiError(error, "Failed to update homepage content") },
      { status: 500 }
    );
  }
}
