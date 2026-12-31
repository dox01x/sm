import { cache } from "react";
import { headers } from "next/headers";
import type { User } from "@supabase/supabase-js";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  INTERNAL_AUTH_HEADER,
  verifyInternalAuthHeader,
} from "@/lib/supabase/internal-auth-header";
import { isValidRole, type UserRole } from "@/lib/rbac";
import { isDevAuthDisabled } from "@/lib/auth-flags";

export { isDevAuthDisabled };

export interface TeacherClassAssignment {
  class_id: string;
  section_id: string;
  class_name?: string;
  section_name?: string;
}

export interface UserProfileRecord {
  id: string;
  role: UserRole;
  full_name: string;
  updated_at: string;
}

export interface AuthenticatedUserContext {
  user: User | null;
  role: UserRole;
  userId: string;
  userName: string;
  profile: UserProfileRecord | null;
  teacherAssignments: TeacherClassAssignment[];
  isAuthBypassed: boolean;
}

/**
 * Lightweight request-scoped auth context without fetching teacher class assignments.
 * Ideal for nested layout guards (`requirePageRole`) that only check `user` + `role`.
 */
export const getAuthenticatedUserRoleContext = cache(
  async (): Promise<Omit<AuthenticatedUserContext, "teacherAssignments">> => {
    const authDisabled = isDevAuthDisabled();

    if (!authDisabled) {
      try {
        const requestHeaders = await headers();
        const verified = await verifyInternalAuthHeader(
          requestHeaders.get(INTERNAL_AUTH_HEADER)
        );
        if (verified) {
          const verifiedUser = {
            id: verified.userId,
            email: verified.email ?? undefined,
            app_metadata: {},
            user_metadata: verified.fullName
              ? { full_name: verified.fullName }
              : {},
            aud: "authenticated",
            created_at: "",
          } as User;

          const profile: UserProfileRecord = {
            id: verified.userId,
            role: verified.role,
            full_name: verified.fullName,
            updated_at: verified.updatedAt,
          };

          return {
            user: verifiedUser,
            role: verified.role,
            userId: verified.userId,
            userName:
              verified.fullName || verified.email?.split("@")[0] || "User",
            profile,
            isAuthBypassed: false,
          };
        }
      } catch {
        // Outside Next.js request headers context (e.g. unit tests) — fall through to Supabase lookup.
      }
    }

    const full = await getAuthenticatedUserContext();
    return {
      user: full.user,
      role: full.role,
      userId: full.userId,
      userName: full.userName,
      profile: full.profile,
      isAuthBypassed: full.isAuthBypassed,
    };
  }
);

/**
 * Request-scoped cached user context for Server Components.
 * Deduplicates auth, profile, and class teacher assignment queries across
 * layout and page trees within the same React Server render pass.
 */
export const getAuthenticatedUserContext = cache(
  async (): Promise<AuthenticatedUserContext> => {
    const authDisabled = isDevAuthDisabled();

    // Fast path: reuse HMAC-signed user & profile verified by proxy.ts in the same request,
    // eliminating 2 redundant Supabase round-trips (auth.getUser + profiles) on every page load.
    if (!authDisabled) {
      try {
        const requestHeaders = await headers();
        const verified = await verifyInternalAuthHeader(
          requestHeaders.get(INTERNAL_AUTH_HEADER)
        );
        if (verified) {
          let teacherAssignments: TeacherClassAssignment[] = [];
          if (verified.role === "class_teacher") {
            const supabase = await createServerSupabaseClient();
            const { data: assignmentData } = await supabase
              .from("class_teacher_assignments")
              .select("class_id, section_id, classes(name), sections(name)")
              .eq("user_id", verified.userId);

            if (assignmentData) {
              teacherAssignments = assignmentData.map((a) => ({
                class_id: a.class_id,
                section_id: a.section_id,
                class_name: a.classes?.name,
                section_name: a.sections?.name,
              }));
            }
          }

          const verifiedUser = {
            id: verified.userId,
            email: verified.email ?? undefined,
            app_metadata: {},
            user_metadata: verified.fullName
              ? { full_name: verified.fullName }
              : {},
            aud: "authenticated",
            created_at: "",
          } as User;

          const profile: UserProfileRecord = {
            id: verified.userId,
            role: verified.role,
            full_name: verified.fullName,
            updated_at: verified.updatedAt,
          };

          return {
            user: verifiedUser,
            role: verified.role,
            userId: verified.userId,
            userName:
              verified.fullName || verified.email?.split("@")[0] || "User",
            profile,
            teacherAssignments,
            isAuthBypassed: false,
          };
        }
      } catch {
        // Outside Next.js request headers context (e.g. unit tests) — fall through to Supabase lookup.
      }
    }

    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user && authDisabled) {
      const devId = "00000000-0000-0000-0000-000000000000";
      return {
        user: null,
        role: "super_admin",
        userId: devId,
        userName: "Super Admin",
        profile: {
          id: devId,
          role: "super_admin",
          full_name: "Super Admin",
          updated_at: "",
        },
        teacherAssignments: [],
        isAuthBypassed: true,
      };
    }

    if (!user) {
      return {
        user: null,
        role: "class_teacher",
        userId: "",
        userName: "User",
        profile: null,
        teacherAssignments: [],
        isAuthBypassed: false,
      };
    }

    // Least-privilege default: unknown or missing roles fall back to class_teacher.
    let role: UserRole = "class_teacher";
    let userName =
      (typeof user.user_metadata?.full_name === "string" &&
        user.user_metadata.full_name.trim()) ||
      user.email?.split("@")[0] ||
      "User";

    const dbDyn = supabase as unknown as {
      from: (t: string) => {
        select: (c: string) => {
          eq: (col: string, val: string) => {
            maybeSingle: () => Promise<{
              data: {
                id: string;
                role: string;
                full_name: string;
                updated_at: string;
                status?: string | null;
              } | null;
              error: { code?: string; message?: string } | null;
            }>;
          };
        };
      };
    };
    const initialProfileRes = await dbDyn
      .from("profiles")
      .select("id, role, full_name, updated_at, status")
      .eq("id", user.id)
      .maybeSingle();
    let profileRow = initialProfileRes.data;
    const profileErr = initialProfileRes.error;
    if (
      profileErr &&
      (profileErr.code === "42703" ||
        profileErr.code === "PGRST204" ||
        (profileErr.message ?? "").toLowerCase().includes("status"))
    ) {
      const fallback = await dbDyn
        .from("profiles")
        .select("id, role, full_name, updated_at")
        .eq("id", user.id)
        .maybeSingle();
      profileRow = fallback.data;
    }

    let profile: UserProfileRecord | null = null;
    if (profileRow) {
      if (profileRow.full_name) {
        userName = profileRow.full_name;
      }
      // Only return a populated profile when the DB role is an active valid role;
      // unapproved 'pending' or deactivated 'inactive' accounts stay profile = null.
      if (profileRow.status !== "inactive" && isValidRole(profileRow.role)) {
        role = profileRow.role;
        profile = {
          id: profileRow.id,
          role,
          full_name: profileRow.full_name,
          updated_at: profileRow.updated_at,
        };
      }
    }

    let teacherAssignments: TeacherClassAssignment[] = [];
    if (profile && role === "class_teacher") {
      const { data: assignmentData } = await supabase
        .from("class_teacher_assignments")
        .select("class_id, section_id, classes(name), sections(name)")
        .eq("user_id", user.id);

      if (assignmentData) {
        teacherAssignments = assignmentData.map((a) => ({
          class_id: a.class_id,
          section_id: a.section_id,
          class_name: a.classes?.name,
          section_name: a.sections?.name,
        }));
      }
    }

    return {
      user,
      role,
      userId: user.id,
      userName,
      profile,
      teacherAssignments,
      isAuthBypassed: false,
    };
  },
);
