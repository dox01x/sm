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
      className="flex min-h-dvh w-full flex-col bg-background lg:grid lg:grid-cols-[1.05fr_0.95fr]"
    >
      <div className="h-14 w-full bg-background border-b border-border lg:hidden" />

      <div className="hidden lg:flex lg:min-h-dvh flex-col justify-between bg-sidebar border-r border-border p-10 xl:p-14">
        <div className="flex items-center gap-3">
          <div className="size-9.5 rounded-lg bg-surface-sunken animate-pulse" />
          <div className="h-5 w-44 rounded-md bg-surface-sunken animate-pulse" />
        </div>
        <div className="space-y-4 max-w-md">
          <div className="h-7 w-72 rounded-md bg-surface-sunken animate-pulse" />
          <div className="h-4 w-full rounded-md bg-surface-sunken animate-pulse" />
          <div className="h-28 w-full rounded-lg bg-surface-sunken/70 animate-pulse" />
        </div>
        <div className="h-4 w-64 rounded-md bg-surface-sunken animate-pulse" />
      </div>

      <div className="flex flex-1 lg:min-h-dvh items-start pt-8 lg:items-center lg:pt-0 justify-center px-5 py-6 lg:px-12 xl:px-16">
        <div className="w-full max-w-[400px] space-y-5">
          <div className="h-11 w-full rounded-xl bg-surface-sunken animate-pulse" />
          <div className="h-7 w-52 rounded-md bg-surface-sunken animate-pulse" />
          <div className="h-10 w-full rounded-lg bg-surface-sunken animate-pulse" />
          <div className="h-10 w-full rounded-lg bg-surface-sunken animate-pulse" />
          <div className="h-10 w-full rounded-lg bg-surface-sunken animate-pulse" />
          <div className="h-10.5 w-full rounded-lg bg-primary/20 animate-pulse" />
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
