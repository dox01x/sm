import { createAdminClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export interface PublicSchoolBranding {
  name: string | null;
  logo_url: string | null;
  established_year: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
  website: string | null;
  eiin: string | null;
  school_code: string | null;
  current_academic_year: string | null;
  government_text: string | null;
}

const EMPTY_BRANDING: PublicSchoolBranding = {
  name: null,
  logo_url: null,
  established_year: null,
  address: null,
  phone: null,
  email: null,
  website: null,
  eiin: null,
  school_code: null,
  current_academic_year: null,
  government_text: null,
};

const BRANDING_COLS =
  "name, logo_url, established_year, address, phone, email, website, eiin, school_code, current_academic_year, government_text";

function mapBrandingRow(data: Partial<PublicSchoolBranding> | null | undefined): PublicSchoolBranding {
  if (!data) return EMPTY_BRANDING;
  return {
    name: data.name ?? null,
    logo_url: data.logo_url ?? null,
    established_year: data.established_year ?? null,
    address: data.address ?? null,
    phone: data.phone ?? null,
    email: data.email ?? null,
    website: data.website ?? null,
    eiin: data.eiin ?? null,
    school_code: data.school_code ?? null,
    current_academic_year: data.current_academic_year ?? null,
    government_text: data.government_text ?? null,
  };
}

/**
 * Safely retrieves non-PII institution branding for unauthenticated landing/auth/verify screens.
 * Uses service_role on the server when available and falls back gracefully if keys are unavailable.
 */
export async function getPublicSchoolBranding(): Promise<PublicSchoolBranding> {
  try {
    if (process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY) {
      const admin = createAdminClient();
      const { data } = await admin
        .from("school_info")
        .select(BRANDING_COLS)
        .order("created_at", { ascending: true })
        .limit(1)
        .maybeSingle();

      if (data) {
        return mapBrandingRow(data);
      }
    }
  } catch (err) {
    console.warn("[PublicBranding] admin lookup fallback:", err);
  }

  try {
    const supabase = await createServerSupabaseClient();
    const { data } = await supabase
      .from("school_info")
      .select(BRANDING_COLS)
      .limit(1)
      .maybeSingle();

    return mapBrandingRow(data);
  } catch {
    return EMPTY_BRANDING;
  }
}
