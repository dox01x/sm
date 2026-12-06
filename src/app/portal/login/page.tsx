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
import { InteractiveAuthShell } from "@/components/auth/interactive-auth-shell";
import { sanitizeLogoUrl } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Student & Guardian Portal Sign In",
};

export const dynamic = "force-dynamic";

function PortalAuthSplitFallback() {
  return (
    <main
      id="main-content"
      className="flex min-h-dvh w-full flex-col bg-background lg:grid lg:grid-cols-[1.08fr_0.92fr]"
    >
      <div className="h-[60px] w-full bg-sidebar border-b border-border lg:hidden" />

      <div className="hidden lg:flex lg:min-h-dvh flex-col justify-between bg-sidebar border-r border-border p-10 xl:p-14">
        <div className="flex items-center gap-3">
          <div className="size-10 rounded-xl bg-surface-sunken animate-pulse" />
          <div className="h-5 w-44 rounded-lg bg-surface-sunken animate-pulse" />
        </div>
        <div className="mx-auto size-56 rounded-full border border-border bg-card/50 animate-pulse" />
        <div className="h-7 w-72 rounded-lg bg-surface-sunken animate-pulse" />
      </div>

      <div className="flex flex-1 lg:min-h-dvh items-center justify-center px-5 py-8 lg:px-10 xl:px-14">
        <div className="w-full max-w-[400px] space-y-5">
          <div className="hidden lg:flex items-center gap-3">
            <div className="size-9.5 rounded-xl bg-primary/15 animate-pulse" />
            <div className="h-4 w-40 rounded-md bg-surface-sunken animate-pulse" />
          </div>
          <div className="h-11 w-full rounded-xl bg-surface-sunken animate-pulse" />
          <div className="h-7 w-52 rounded-lg bg-surface-sunken animate-pulse" />
          <div className="h-9.5 w-full rounded-lg bg-surface-sunken animate-pulse" />
          <div className="h-9.5 w-full rounded-lg bg-surface-sunken animate-pulse" />
          <div className="h-9.5 w-full rounded-lg bg-surface-sunken animate-pulse" />
          <div className="h-10 w-full rounded-lg bg-primary/20 animate-pulse" />
        </div>
      </div>
    </main>
  );
}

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
    <Suspense fallback={<PortalAuthSplitFallback />}>
      <InteractiveAuthShell
        initialMode="portal"
        initialClasses={initialClasses}
        institutionName={branding.name?.trim() || null}
        institutionLogoUrl={sanitizeLogoUrl(branding.logo_url)}
        establishedYear={branding.established_year?.trim() || null}
      />
    </Suspense>
  );
}
