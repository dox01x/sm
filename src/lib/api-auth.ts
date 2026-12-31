import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getAuthenticatedUserRoleContext } from "@/lib/supabase/user-context";
import { isDevAuthDisabled } from "@/lib/auth-flags";
import { NextResponse } from "next/server";
import { redirect } from "next/navigation";
import type { PostgrestError, SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";

export { isDevAuthDisabled };

export interface AssignedClassSection {
  class_id: string;
  section_id: string;
}

export interface AssignedSubjectScope {
  class_id: string;
  subject_id: string;
  section_id: string | null;
}

/**
 * Logs full error details on the server and returns a safe static message
 * for API responses so internal DB/stack details are never exposed to clients.
 */
export function sanitizeApiError(err: unknown, fallback = "Internal server error"): string {
  if (err !== undefined && err !== null) {
    console.error("[API Error]", err);
  }
  return fallback;
}

/**
 * Fetches class_teacher_assignments for a user.
 * Fails closed: returns empty array + error if query fails.
 */
export async function getAssignedClasses(
  supabase: SupabaseClient<Database>,
  userId: string
): Promise<{ data: AssignedClassSection[]; error: PostgrestError | null }> {
  if (!userId) {
    return { data: [], error: null };
  }

  const { data, error } = await supabase
    .from("class_teacher_assignments")
    .select("class_id, section_id")
    .eq("user_id", userId);

  if (error || !data) {
    return { data: [], error: error ?? null };
  }

  return {
    data: data.map((row) => ({
      class_id: row.class_id,
      section_id: row.section_id,
    })),
    error: null,
  };
}

/**
 * Fetches subject_teacher_assignments for a subject_teacher user.
 * Fails closed: returns empty array + error if query fails.
 */
export async function getAssignedSubjects(
  supabase: SupabaseClient<Database>,
  userId: string
): Promise<{ data: AssignedSubjectScope[]; error: PostgrestError | null }> {
  if (!userId) {
    return { data: [], error: null };
  }

  const db = supabase as unknown as { from: (t: string) => any }; // eslint-disable-line @typescript-eslint/no-explicit-any
  const { data, error } = await db
    .from("subject_teacher_assignments")
    .select("class_id, subject_id, section_id")
    .eq("user_id", userId);

  if (error || !data) {
    return { data: [], error: (error as PostgrestError) ?? null };
  }

  return {
    data: (data as Array<{ class_id: string; subject_id: string; section_id?: string | null }>).map(
      (row) => ({
        class_id: row.class_id,
        subject_id: row.subject_id,
        section_id: row.section_id ?? null,
      })
    ),
    error: null,
  };
}

/**
 * Server Component layout/page guard enforcing authenticated role membership.
 * Redirects unauthenticated users to /login?next=... and unauthorized users to /dashboard?access=denied.
 */
export async function requirePageRole(
  allowedRoles: readonly string[],
  loginNextPath: string
): Promise<void> {
  if (isDevAuthDisabled()) {
    return;
  }

  const ctx = await getAuthenticatedUserRoleContext();
  if (!ctx.user) {
    redirect(`/login?next=${encodeURIComponent(loginNextPath)}`);
  }

  if (!ctx.profile) {
    redirect("/login?error=pending_approval");
  }

  if (ctx.role === "super_admin") {
    return;
  }

  if (!allowedRoles.includes(ctx.role)) {
    redirect("/dashboard?access=denied");
  }
}

export interface AuthContext {
  user: { id: string; email?: string };
  supabase: SupabaseClient<Database>;
  /** True when the request had no real session and dev bypass was used. */
  synthetic?: boolean;
}

/**
 * Reusable authentication guard for API routes.
 * Returns the authenticated user and supabase client, or a 401 response.
 */
export async function requireAuth(): Promise<AuthContext | NextResponse> {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    if (!isDevAuthDisabled()) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return {
      user: { id: "00000000-0000-0000-0000-000000000000" },
      supabase,
      synthetic: true,
    };
  }

  return { user, supabase };
}

/**
 * Require a specific role (or array of roles).
 * Returns 403 if the user's role doesn't match.
 */
export async function requireRole(
  allowedRoles: string | string[]
): Promise<(AuthContext & { role: string }) | NextResponse> {
  const auth = await requireAuth();
  if (auth instanceof NextResponse) return auth;

  const { user, supabase } = auth;

  let role: string | undefined;
  let isInactive = false;

  // Authoritative source: the profiles table (must be active).
  try {
    const dbDyn = supabase as unknown as {
      from: (t: string) => {
        select: (c: string) => {
          eq: (col: string, val: string) => {
            maybeSingle: () => Promise<{
              data: { role?: string | null; status?: string | null } | null;
              error: { code?: string; message?: string } | null;
            }>;
          };
        };
      };
    };
    const initialProfileRes = await dbDyn
      .from("profiles")
      .select("role, status")
      .eq("id", user.id)
      .maybeSingle();
    let profile = initialProfileRes.data;
    const profileErr = initialProfileRes.error;

    if (
      profileErr &&
      (profileErr.code === "42703" ||
        profileErr.code === "PGRST204" ||
        (profileErr.message ?? "").toLowerCase().includes("status"))
    ) {
      const fallback = await dbDyn
        .from("profiles")
        .select("role")
        .eq("id", user.id)
        .maybeSingle();
      profile = fallback.data;
    }

    if (profile?.status === "inactive") {
      isInactive = true;
    } else {
      role = profile?.role ?? undefined;
    }
  } catch {
    // profile table query error
  }

  if (isInactive) {
    return NextResponse.json({ error: "Forbidden — account deactivated" }, { status: 403 });
  }

  // Dev-only convenience: when auth is fully disabled, match SSR super_admin context.
  if (!role && auth.synthetic && isDevAuthDisabled()) {
    role = "super_admin";
  }

  if (!role) {
    return NextResponse.json({ error: "Forbidden — no role assigned" }, { status: 403 });
  }
  const roles = Array.isArray(allowedRoles) ? allowedRoles : [allowedRoles];

  // super_admin is the owner role and always retains access. Every other role
  // must be listed explicitly — admin no longer bypasses the allowed list
  // (user management, for example, is super_admin-only by design).
  if (role === "super_admin") {
    return { ...auth, role };
  }

  if (!roles.includes(role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  return { ...auth, role };
}
