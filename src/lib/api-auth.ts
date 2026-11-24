import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getAuthenticatedUserContext } from "@/lib/supabase/user-context";
import { NextResponse } from "next/server";
import { redirect } from "next/navigation";
import type { PostgrestError, SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";

export interface AssignedClassSection {
  class_id: string;
  section_id: string;
}

/**
 * Dev-only escape hatch: allows unauthenticated requests when explicitly
 * enabled via AUTH_DISABLED=true AND never in production builds.
 */
export function isDevAuthDisabled(): boolean {
  return process.env.NODE_ENV !== "production" && process.env.AUTH_DISABLED === "true";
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

  const ctx = await getAuthenticatedUserContext();
  if (!ctx.user) {
    redirect(`/login?next=${encodeURIComponent(loginNextPath)}`);
  }

  if (!ctx.profile) {
    redirect("/dashboard?access=denied");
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
      user: { id: "00000000-0000-0000-0000-000000000000", email: "admin@school.local" },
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

  // Authoritative source: the profiles table.
  try {
    const { data: profile } = await (supabase as SupabaseClient<Database>)
      .from("profiles")
      .select("role")
      .eq("id", user.id)
      .maybeSingle();

    role = profile?.role;
  } catch {
    // profile table query error
  }

  // Fallback to server-managed metadata only (user_metadata is client-writable
  // via supabase.auth.updateUser() and must never grant privileges).
  if (!role) {
    const rawUser = user as { app_metadata?: { role?: string } };
    role = rawUser?.app_metadata?.role;
  }

  // Dev-only convenience: when auth is fully disabled, treat as admin.
  if (!role && auth.synthetic && isDevAuthDisabled()) {
    role = "admin";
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
