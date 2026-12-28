import type { Metadata } from "next";
import { Suspense } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getPublicSchoolBranding } from "@/lib/supabase/public-branding";
import { getPortalClasses } from "@/lib/portal/classes";
import { createAdminClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  PORTAL_SESSION_COOKIE,
  isPortalSessionVersionValid,
  verifyPortalSessionPayload,
} from "@/lib/portal-session";
import {
  AuthPageFallback,
  PortalLoginForm,
} from "@/components/auth/interactive-auth-shell";
import { INSTITUTION_DEFAULTS } from "@/config/terminology";
import { formatInstitutionName } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const branding = await getPublicSchoolBranding();
  const schoolName = formatInstitutionName(branding.name, INSTITUTION_DEFAULTS.name);
  return {
    title: {
      absolute: `Guardian Portal Sign In — ${schoolName}`,
    },
  };
}

export const dynamic = "force-dynamic";

export default async function PortalLoginPage() {
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(PORTAL_SESSION_COOKIE)?.value;
  let hasActiveSession = false;
  if (rawToken) {
    try {
      const payload = verifyPortalSessionPayload(rawToken);
      if (payload) {
        let db;
        try {
          db = createAdminClient();
        } catch {
          db = await createServerSupabaseClient();
        }
        hasActiveSession = await isPortalSessionVersionValid(db, payload);
      }
    } catch {
      hasActiveSession = false;
    }
  }

  if (hasActiveSession) {
    redirect("/portal");
  }

  const [branding, initialClasses] = await Promise.all([
    getPublicSchoolBranding(),
    getPortalClasses().catch(() => []),
  ]);

  return (
    <Suspense fallback={<AuthPageFallback />}>
      <PortalLoginForm branding={branding} initialClasses={initialClasses} />
    </Suspense>
  );
}
