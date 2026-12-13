import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { cache } from "react";

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};
import { Sidebar } from "@/components/layout/sidebar";
import { Header } from "@/components/layout/header";
import { CommandPalette } from "@/components/layout/command-palette";
import { MobileBottomNav } from "@/components/layout/mobile-bottom-nav";
import { RoleProvider } from "@/lib/hooks/use-user-role";
import { MotionProvider, PageTransition } from "@/components/motion";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getAuthenticatedUserContext } from "@/lib/supabase/user-context";
import { isDevAuthDisabled } from "@/lib/api-auth";
import { INSTITUTION_DEFAULTS } from "@/config/terminology";
import { landingDisplay } from "@/components/landing/landing-fonts";
import type { UserRole } from "@/lib/rbac";

const BENGALI_SCRIPT_REGEX = /[\u0980-\u09FF]/;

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
    const supabase = await createServerSupabaseClient();
    const { data } = await supabase
      .from("school_info")
      .select("name, logo_url, current_academic_year")
      .limit(1)
      .maybeSingle();

    if (!data) return DEFAULT_SCHOOL_INFO;
    return {
      name: data.name || DEFAULT_SCHOOL_INFO.name,
      logo_url: data.logo_url || null,
      current_academic_year: data.current_academic_year || null,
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
  let schoolInfo: ShellSchoolInfo = DEFAULT_SCHOOL_INFO;

  const hasSupabaseConfig = Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );

  const authDisabled = isDevAuthDisabled();

  if (!authDisabled && hasSupabaseConfig) {
    try {
      // Uses request-scoped React.cache() context shared with nested Server layouts & pages.
      const userCtx = await getAuthenticatedUserContext();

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

      const supabase = await createServerSupabaseClient();
      const [noticesRes, branding] = await Promise.all([
        supabase
          .from("notices")
          .select("id, title, content")
          .eq("is_published", true),
        loadSchoolBranding(),
      ]);
      noticeCount = (noticesRes.data || []).filter(
        (n) =>
          !BENGALI_SCRIPT_REGEX.test(n.title || "") &&
          !BENGALI_SCRIPT_REGEX.test(n.content || "")
      ).length;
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
        className={`${landingDisplay.variable} flex min-h-dvh bg-sidebar text-foreground antialiased selection:bg-[var(--primary-soft)] selection:text-foreground dark:selection:bg-primary/35 dark:selection:text-foreground`}
      >
        <Sidebar schoolInfo={schoolInfo} />
        <div className="flex-1 flex flex-col min-w-0">
          <div className="flex-1 flex flex-col min-w-0 bg-background lg:border-l lg:border-border lg:overflow-x-clip">
            <Header
              initialNoticeCount={noticeCount}
              schoolInfo={schoolInfo}
            />
            <main id="main-content" className="flex-1 flex flex-col min-w-0">
              <div className="flex-1 flex flex-col min-w-0 pb-[calc(5.5rem+env(safe-area-inset-bottom))] lg:pb-10">
                <PageTransition className="px-4 py-5 sm:px-6 lg:px-8 max-w-[1440px] w-full mx-auto flex-1">
                  {children}
                </PageTransition>
              </div>
            </main>
          </div>
          <MobileBottomNav />
          <CommandPalette />
        </div>
      </div>
    </RoleProvider>
    </MotionProvider>
  );
}
