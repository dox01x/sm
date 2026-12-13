import type { Metadata } from "next";
import { Suspense } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getPublicSchoolBranding } from "@/lib/supabase/public-branding";
import { getPortalClasses } from "@/lib/portal/classes";
import {
  PORTAL_SESSION_COOKIE,
  verifyPortalSessionToken,
} from "@/lib/portal-session";
import {
  AuthPageFallback,
  PortalLoginForm,
} from "@/components/auth/interactive-auth-shell";

export const metadata: Metadata = {
  title: "Guardian Portal Sign In",
};

export const dynamic = "force-dynamic";

export default async function PortalLoginPage() {
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(PORTAL_SESSION_COOKIE)?.value;
  let verifiedStudentId: string | null = null;
  if (rawToken) {
    try {
      verifiedStudentId = verifyPortalSessionToken(rawToken);
    } catch {
      verifiedStudentId = null;
    }
  }

  if (verifiedStudentId) {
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
