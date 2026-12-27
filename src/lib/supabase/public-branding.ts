import { createAdminClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  deleteEdgeCache,
  readEdgeCache,
  writeEdgeCache,
} from "@/lib/cache/edge-cache";
import { sanitizeInstitutionalPhone } from "@/lib/utils";
import {
  DEFAULT_SITE_DISPLAY_FONT,
  DEFAULT_SITE_FONT,
  DEFAULT_SITE_THEME,
  normalizeSiteDisplayFont,
  normalizeSiteFont,
  normalizeSiteTheme,
  type SiteAppearanceConfig,
  type SiteDisplayFontId,
  type SiteFontId,
  type SiteThemeId,
} from "@/config/site-appearance";
import {
  EMPTY_HOMEPAGE_CONTENT,
  normalizeHomepageContent,
  type HomepageContentConfig,
} from "@/config/homepage-content";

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
  site_theme: SiteThemeId;
  site_font: SiteFontId;
  site_display_font: SiteDisplayFontId;
  homepage_content: HomepageContentConfig;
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
  site_theme: DEFAULT_SITE_THEME,
  site_font: DEFAULT_SITE_FONT,
  site_display_font: DEFAULT_SITE_DISPLAY_FONT,
  homepage_content: EMPTY_HOMEPAGE_CONTENT,
};

const BRANDING_COLS_FULL =
  "name, logo_url, established_year, address, phone, email, website, admission_url, eiin, school_code, current_academic_year, government_text, site_theme, site_font, site_display_font, homepage_content";
const BRANDING_COLS =
  "name, logo_url, established_year, address, phone, email, website, admission_url, eiin, school_code, current_academic_year, government_text, site_theme, site_font, site_display_font";
const BRANDING_COLS_WITH_ADMISSION =
  "name, logo_url, established_year, address, phone, email, website, admission_url, eiin, school_code, current_academic_year, government_text";
const BRANDING_COLS_LEGACY =
  "name, logo_url, established_year, address, phone, email, website, eiin, school_code, current_academic_year, government_text";

const BRANDING_COLUMN_TIERS = [
  BRANDING_COLS_FULL,
  BRANDING_COLS,
  BRANDING_COLS_WITH_ADMISSION,
  BRANDING_COLS_LEGACY,
] as const;

const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes
const EDGE_CACHE_KEY = "public_school_branding_v1";
const EDGE_CACHE_TTL_SECONDS = 300;
let cachedBranding: { data: PublicSchoolBranding; expiresAt: number } | null = null;
let inFlightBranding: Promise<PublicSchoolBranding> | null = null;
let brandingCacheGeneration = 0;

export function invalidatePublicBrandingCache(): void {
  brandingCacheGeneration += 1;
  cachedBranding = null;
  inFlightBranding = null;
  void deleteEdgeCache(EDGE_CACHE_KEY);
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
    site_theme: normalizeSiteTheme(data.site_theme),
    site_font: normalizeSiteFont(data.site_font),
    site_display_font: normalizeSiteDisplayFont(data.site_display_font),
    homepage_content: normalizeHomepageContent(data.homepage_content),
  };
}

/**
 * Queries `school_info` through progressively narrower column tiers so pre-migration
 * databases still preserve `admission_url` even if appearance columns are pending.
 */
async function queryBrandingWithFallback(
  runQuery: (
    columns: string
  ) => Promise<{ data: Partial<PublicSchoolBranding> | null; error: unknown }>
): Promise<PublicSchoolBranding | null> {
  for (const cols of BRANDING_COLUMN_TIERS) {
    const res = await runQuery(cols);
    if (!res.error) {
      return mapBrandingRow(res.data);
    }
  }
  return null;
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

  if (!options?.bypassCache && inFlightBranding) {
    return inFlightBranding;
  }

  const generationAtStart = brandingCacheGeneration;

  const runLookup = async (): Promise<PublicSchoolBranding> => {
    const commitCache = (value: PublicSchoolBranding, writeEdge: boolean) => {
      if (brandingCacheGeneration !== generationAtStart) return;
      cachedBranding = { data: value, expiresAt: Date.now() + CACHE_TTL_MS };
      if (writeEdge) {
        writeEdgeCache(EDGE_CACHE_KEY, value, EDGE_CACHE_TTL_SECONDS);
      }
    };

    if (!options?.bypassCache) {
      const edgeHit = await readEdgeCache<PublicSchoolBranding>(EDGE_CACHE_KEY);
      if (edgeHit) {
        const normalizedHit = mapBrandingRow(edgeHit);
        commitCache(normalizedHit, false);
        return normalizedHit;
      }
    }

    try {
      if (process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY) {
        const admin = createAdminClient();
        const mapped = await queryBrandingWithFallback(async (cols) => {
          const res = await admin
            .from("school_info")
            .select(cols)
            .order("created_at", { ascending: true })
            .limit(1)
            .maybeSingle();
          return {
            data: res.data as Partial<PublicSchoolBranding> | null,
            error: res.error,
          };
        });
        if (mapped) {
          commitCache(mapped, true);
          return mapped;
        }
      }
    } catch (err) {
      console.warn("[PublicBranding] admin lookup fallback:", err);
    }

    try {
      const supabase = await createServerSupabaseClient();
      const mapped = await queryBrandingWithFallback(async (cols) => {
        const res = await supabase
          .from("school_info")
          .select(cols)
          .order("created_at", { ascending: true })
          .limit(1)
          .maybeSingle();
        return {
          data: res.data as Partial<PublicSchoolBranding> | null,
          error: res.error,
        };
      });
      if (mapped) {
        commitCache(mapped, true);
        return mapped;
      }
      return cachedBranding?.data ?? EMPTY_BRANDING;
    } catch {
      return cachedBranding?.data ?? EMPTY_BRANDING;
    }
  };

  if (options?.bypassCache) {
    return runLookup();
  }

  const lookupPromise = runLookup().finally(() => {
    if (inFlightBranding === lookupPromise) {
      inFlightBranding = null;
    }
  });
  inFlightBranding = lookupPromise;
  return lookupPromise;
}

/**
 * Returns the active global site theme and font configuration with zero-PII exposure.
 */
export async function getSiteAppearance(options?: {
  bypassCache?: boolean;
}): Promise<SiteAppearanceConfig> {
  const branding = await getPublicSchoolBranding(options);
  return {
    site_theme: branding.site_theme,
    site_font: branding.site_font,
    site_display_font: branding.site_display_font,
  };
}
