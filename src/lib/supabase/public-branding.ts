import { createAdminClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { sanitizeInstitutionalPhone } from "@/lib/utils";

export interface PublicSchoolBranding {
  name: string | null;
  logo_url: string | null;
  established_year: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
  website: string | null;
  admission_url: string | null;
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
  admission_url: null,
  eiin: null,
  school_code: null,
  current_academic_year: null,
  government_text: null,
};

const BRANDING_COLS =
  "name, logo_url, established_year, address, phone, email, website, admission_url, eiin, school_code, current_academic_year, government_text";
const BRANDING_COLS_FALLBACK =
  "name, logo_url, established_year, address, phone, email, website, eiin, school_code, current_academic_year, government_text";

const CACHE_TTL_MS = 2 * 60 * 1000; // 2 minutes
let cachedBranding: { data: PublicSchoolBranding; expiresAt: number } | null = null;

export function invalidatePublicBrandingCache(): void {
  cachedBranding = null;
}

function mapBrandingRow(
  data: Partial<PublicSchoolBranding> | null | undefined
): PublicSchoolBranding {
  if (!data) return EMPTY_BRANDING;
  const sanitizedPhone = sanitizeInstitutionalPhone(data.phone);
  return {
    name: data.name ?? null,
    logo_url: data.logo_url ?? null,
    established_year: data.established_year ?? null,
    address: data.address ?? null,
    phone: sanitizedPhone || null,
    email: data.email ?? null,
    website: data.website ?? null,
    admission_url: data.admission_url ?? null,
    eiin: data.eiin ?? null,
    school_code: data.school_code ?? null,
    current_academic_year: data.current_academic_year ?? null,
    government_text: data.government_text ?? null,
  };
}

/**
 * Safely retrieves non-PII institution branding for unauthenticated landing/auth/verify screens.
 * Uses service_role on the server with short-TTL isolate caching to avoid redundant DB round-trips.
 */
export async function getPublicSchoolBranding(options?: {
  bypassCache?: boolean;
}): Promise<PublicSchoolBranding> {
  if (!options?.bypassCache && cachedBranding && Date.now() < cachedBranding.expiresAt) {
    return cachedBranding.data;
  }

  try {
    if (process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY) {
      const admin = createAdminClient();
      const firstAttempt = await admin
        .from("school_info")
        .select(BRANDING_COLS)
        .order("created_at", { ascending: true })
        .limit(1)
        .maybeSingle();

      if (!firstAttempt.error && firstAttempt.data) {
        const mapped = mapBrandingRow(firstAttempt.data as Partial<PublicSchoolBranding>);
        cachedBranding = { data: mapped, expiresAt: Date.now() + CACHE_TTL_MS };
        return mapped;
      }

      // Migration-safe fallback when admission_url column is not yet deployed
      if (firstAttempt.error) {
        const fallbackRes = await admin
          .from("school_info")
          .select(BRANDING_COLS_FALLBACK)
          .order("created_at", { ascending: true })
          .limit(1)
          .maybeSingle();
        if (fallbackRes.data) {
          const mapped = mapBrandingRow(fallbackRes.data as Partial<PublicSchoolBranding>);
          cachedBranding = { data: mapped, expiresAt: Date.now() + CACHE_TTL_MS };
          return mapped;
        }
      }
    }
  } catch (err) {
    console.warn("[PublicBranding] admin lookup fallback:", err);
  }

  try {
    const supabase = await createServerSupabaseClient();
    const { data } = await supabase
      .from("school_info")
      .select(BRANDING_COLS_FALLBACK)
      .limit(1)
      .maybeSingle();

    const mapped = mapBrandingRow(data as Partial<PublicSchoolBranding> | null);
    cachedBranding = { data: mapped, expiresAt: Date.now() + CACHE_TTL_MS };
    return mapped;
  } catch {
    return cachedBranding?.data ?? EMPTY_BRANDING;
  }
}
