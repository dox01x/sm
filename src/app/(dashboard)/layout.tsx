import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { cache } from "react";

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { RoleProvider } from "@/lib/hooks/use-user-role";
import { MotionProvider } from "@/components/motion";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getPublicSchoolBranding } from "@/lib/supabase/public-branding";
import { getAuthenticatedUserContext } from "@/lib/supabase/user-context";
import { isDevAuthDisabled } from "@/lib/api-auth";
import { INSTITUTION_DEFAULTS } from "@/config/terminology";
import { landingDisplay } from "@/components/landing/landing-fonts";
import type { UserRole } from "@/lib/rbac";

export interface ShellSchoolInfo {
  name: string;
  logo_url: string | null;
  current_academic_year: string | null;
}

const DEFAULT_SCHOOL_INFO: ShellSchoolInfo = {
  name: INSTITUTION_DEFAULTS.name,
  logo_url: null,
  current_academic_year: null,
};

const loadSchoolBranding = cache(async (): Promise<ShellSchoolInfo> => {
  try {
    const branding = await getPublicSchoolBranding();
    return {
      name: branding.name || DEFAULT_SCHOOL_INFO.name,
      logo_url: branding.logo_url || null,
      current_academic_year: branding.current_academic_year || null,
    };
  } catch {
    return DEFAULT_SCHOOL_INFO;
  }
});

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  let role: UserRole | null = null;
  let userId: string | null = null;
  let email: string | null = null;
  let fullName: string | null = null;
  let assignments: {
    class_id: string;
    section_id: string;
    class_name?: string;
    section_name?: string;
  }[] = [];
  let noticeCount: number | undefined = undefined;
  let noticeIds: string[] | undefined = undefined;
  let schoolInfo: ShellSchoolInfo = DEFAULT_SCHOOL_INFO;

  const hasSupabaseConfig = Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );

  const authDisabled = isDevAuthDisabled();

  if (!authDisabled && hasSupabaseConfig) {
    try {
      // Start non-user-specific shell lookups in parallel with request-scoped auth context
      // (RLS still governs notices; unauthenticated users still redirect before render).
      const supabase = await createServerSupabaseClient();
      const [userCtx, noticesRes, branding] = await Promise.all([
        getAuthenticatedUserContext(),
        supabase
          .from("notices")
          .select("id")
          .eq("is_published", true)
          .order("created_at", { ascending: false })
          .limit(8),
        loadSchoolBranding(),
      ]);

      if (!userCtx.user && !userCtx.isAuthBypassed) {
        redirect("/login");
      }

      userId = userCtx.userId || null;
      email = userCtx.user?.email ?? null;
      role = userCtx.profile ? userCtx.role : null;
      if (userCtx.user && !role) {
        redirect("/login?reason=no_role");
      }
      fullName = userCtx.profile?.full_name || null;
      assignments = userCtx.teacherAssignments;
      if (!noticesRes.error && noticesRes.data) {
        noticeIds = noticesRes.data.map((row) => String(row.id));
        noticeCount = noticeIds.length;
      }
      schoolInfo = branding;
    } catch (error: unknown) {
      // Re-throw Next.js control-flow exceptions so the framework handles them.
      const digest =
        typeof error === "object" && error !== null && "digest" in error
          ? String((error as { digest: unknown }).digest)
          : "";
      if (
        digest.startsWith("NEXT_REDIRECT") ||
        digest.startsWith("DYNAMIC_SERVER_USAGE") ||
        digest.startsWith("NEXT_NOT_FOUND")
      ) {
        throw error;
      }
      // Never fall through to render the protected shell on unexpected errors.
      console.error("Dashboard layout auth/context failure:", error);
      return (
        <div className="min-h-dvh flex flex-col items-center justify-center gap-4 p-8 text-center">
          <h1 className="text-xl font-semibold text-destructive">
            Unable to load your session
          </h1>
          <p className="text-sm text-muted-foreground max-w-md">
            We could not verify your account. Please try signing in again.
          </p>
          <a
            href="/login"
            className="text-sm font-medium text-primary hover:opacity-80 transition-opacity"
          >
            Go to Login
          </a>
        </div>
      );
    }
  } else if (authDisabled) {
    role = "super_admin";
    userId = "00000000-0000-0000-0000-000000000000";
    fullName = "Super Admin";
    email = "Local Development Session";
    if (hasSupabaseConfig) {
      schoolInfo = await loadSchoolBranding();
    }
  }

  return (
    <MotionProvider>
      <RoleProvider
        initialRole={role}
        initialUserId={userId}
        initialEmail={email}
        initialFullName={fullName}
        initialAssignments={assignments}
      >
      <div
        className={`${landingDisplay.variable} min-h-dvh bg-background text-foreground antialiased selection:bg-[var(--primary-soft)] selection:text-foreground dark:selection:bg-primary/35 dark:selection:text-foreground`}
      >
        <DashboardShell
          schoolInfo={schoolInfo}
          noticeCount={noticeCount}
          noticeIds={noticeIds}
        >
          {children}
        </DashboardShell>
      </div>
    </RoleProvider>
    </MotionProvider>
  );
}
