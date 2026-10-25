import { createServerSupabaseClient } from "@/lib/supabase/server";
import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";

/**
 * Dev-only escape hatch: allows unauthenticated requests when explicitly
 * enabled via AUTH_DISABLED=true AND never in production builds.
 */
export function isDevAuthDisabled(): boolean {
  return process.env.NODE_ENV !== "production" && process.env.AUTH_DISABLED === "true";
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
