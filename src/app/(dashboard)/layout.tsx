import { redirect } from "next/navigation";
import { cache } from "react";
import { Sidebar } from "@/components/layout/sidebar";
import { Header } from "@/components/layout/header";
import { CommandPalette } from "@/components/layout/command-palette";
import { MobileBottomNav } from "@/components/layout/mobile-bottom-nav";
import { RoleProvider } from "@/lib/hooks/use-user-role";
import { PageTransition } from "@/components/motion";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { UserRole } from "@/lib/rbac";

// Dev-only escape hatch — must NEVER disable auth in production builds.
const AUTH_DISABLED =
  process.env.NODE_ENV !== "production" && process.env.AUTH_DISABLED === "true";

export interface ShellSchoolInfo {
  name: string;
  logo_url: string | null;
  current_academic_year: string | null;
}

const DEFAULT_SCHOOL_INFO: ShellSchoolInfo = {
  name: "School Management",
  logo_url: null,
  current_academic_year: null,
};

interface AssignmentQueryRow {
  class_id: string;
  section_id: string;
  classes?: { name: string } | null;
  sections?: { name: string } | null;
}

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

const loadUserContext = cache(async (userId: string) => {
  const supabase = await createServerSupabaseClient();
  const [profileRes, assignmentRes] = await Promise.all([
    supabase
      .from("profiles")
      .select("role, full_name")
      .eq("id", userId)
      .maybeSingle(),
    supabase
      .from("class_teacher_assignments")
      .select("class_id, section_id, classes ( name ), sections ( name )")
      .eq("user_id", userId),
  ]);

  let role: UserRole | null = null;
  let fullName: string | null = null;
  let assignments: {
    class_id: string;
    section_id: string;
    class_name?: string;
    section_name?: string;
  }[] = [];

  if (profileRes.data) {
    role = (profileRes.data.role as UserRole) || null;
    fullName = profileRes.data.full_name || null;
  }

  if (assignmentRes.data) {
    const rawData = assignmentRes.data as unknown as AssignmentQueryRow[];
    assignments = rawData.map((a) => ({
      class_id: a.class_id,
      section_id: a.section_id,
      class_name: a.classes?.name,
      section_name: a.sections?.name,
    }));
  }

  return { role, fullName, assignments };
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

  if (!AUTH_DISABLED && hasSupabaseConfig) {
    try {
      const supabase = await createServerSupabaseClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        redirect("/login");
      }

      userId = user.id;
      email = user.email ?? null;

      const [context, noticesRes, branding] = await Promise.all([
        loadUserContext(user.id),
        supabase
          .from("notices")
          .select("id", { count: "exact", head: true })
          .eq("is_published", true),
        loadSchoolBranding(),
      ]);
      role = context.role;
      fullName = context.fullName;
      assignments = context.assignments;
      noticeCount = noticesRes.count ?? 0;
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
        <div className="min-h-screen flex flex-col items-center justify-center gap-4 p-8 text-center">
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
  } else if (AUTH_DISABLED) {
    role = "super_admin";
    userId = "00000000-0000-0000-0000-000000000000";
    fullName = "Super Admin";
    email = "admin@school.internal";
    if (hasSupabaseConfig) {
      schoolInfo = await loadSchoolBranding();
    }
  }

  return (
    <RoleProvider
      initialRole={role}
      initialUserId={userId}
      initialEmail={email}
      initialFullName={fullName}
      initialAssignments={assignments}
    >
      <div className="flex min-h-screen bg-sidebar text-foreground antialiased selection:bg-primary/15 selection:text-primary">
        <Sidebar schoolInfo={schoolInfo} />
        <div className="flex-1 flex flex-col min-w-0 lg:py-2 lg:pr-2">
          <div className="flex-1 flex flex-col min-w-0 bg-background lg:rounded-2xl lg:border lg:border-border/90 lg:shadow-[var(--shadow-card)] lg:overflow-x-clip">
            <Header
              initialNoticeCount={noticeCount}
              schoolInfo={schoolInfo}
            />
            <main id="main-content" className="flex-1 flex flex-col">
              <div className="flex-1 flex flex-col pb-24 lg:pb-10">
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
  );
}
