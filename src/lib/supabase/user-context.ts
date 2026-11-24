import { cache } from "react";
import type { User } from "@supabase/supabase-js";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { isValidRole, type UserRole } from "@/lib/rbac";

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
 * Request-scoped cached user context for Server Components.
 * Deduplicates auth, profile, and class teacher assignment queries across
 * layout and page trees within the same React Server render pass.
 */
export const getAuthenticatedUserContext = cache(
  async (): Promise<AuthenticatedUserContext> => {
    const authDisabled =
      process.env.NODE_ENV !== "production" &&
      process.env.AUTH_DISABLED === "true";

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

    const { data: profileRow } = await supabase
      .from("profiles")
      .select("id, role, full_name, updated_at")
      .eq("id", user.id)
      .maybeSingle();

    let profile: UserProfileRecord | null = null;
    if (profileRow) {
      if (isValidRole(profileRow.role)) {
        role = profileRow.role;
      }
      if (profileRow.full_name) {
        userName = profileRow.full_name;
      }
      profile = {
        id: profileRow.id,
        role,
        full_name: profileRow.full_name,
        updated_at: profileRow.updated_at,
      };
    }

    let teacherAssignments: TeacherClassAssignment[] = [];
    if (role === "class_teacher") {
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
