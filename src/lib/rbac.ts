// ═══════════════════════════════════════════
// Role-Based Access Control (RBAC) Configuration
// ═══════════════════════════════════════════

import { ROLE_TERMINOLOGY } from "@/config/terminology";

export type UserRole =
  | "super_admin"
  | "admin"
  | "exam_controller"
  | "accountant"
  | "class_teacher"
  | "subject_teacher";

export const ROLE_LABELS_EN: Record<UserRole, string> = { ...ROLE_TERMINOLOGY };

export const ROLE_COLORS: Record<UserRole, string> = {
  super_admin: "bg-foreground text-background font-semibold border-transparent",
  admin: "bg-muted text-foreground font-medium border-border",
  exam_controller: "bg-muted text-foreground font-medium border-border",
  accountant: "bg-muted text-foreground font-medium border-border",
  class_teacher: "bg-muted text-foreground font-medium border-border",
  subject_teacher: "bg-muted text-foreground font-medium border-border",
};

/**
 * Route access configuration.
 * Each route prefix maps to the roles that can access it.
 * More specific routes are checked first (longest match wins).
 */
const ROUTE_ACCESS: { path: string; roles: UserRole[] }[] = [
  // User management & database backups — super_admin only
  { path: "/settings/users", roles: ["super_admin"] },
  { path: "/settings/backup", roles: ["super_admin"] },

  // Settings & Permissions — admin+
  { path: "/settings", roles: ["super_admin", "admin"] },

  // Finance — admin + accountant
  { path: "/finance", roles: ["super_admin", "admin", "accountant"] },

  // Examination & Marks — admin + exam_controller + class_teacher + subject_teacher
  { path: "/marks", roles: ["super_admin", "admin", "exam_controller", "class_teacher", "subject_teacher"] },
  { path: "/exams", roles: ["super_admin", "admin", "exam_controller"] },
  { path: "/admit-cards", roles: ["super_admin", "admin", "exam_controller", "accountant", "class_teacher"] },
  { path: "/results/publish", roles: ["super_admin", "admin", "exam_controller"] },
  { path: "/results", roles: ["super_admin", "admin", "exam_controller", "class_teacher", "subject_teacher"] },

  // Academic & Reports
  { path: "/students/admissions", roles: ["super_admin", "admin"] },
  { path: "/students", roles: ["super_admin", "admin", "class_teacher"] },
  { path: "/classes", roles: ["super_admin", "admin", "exam_controller"] },
  { path: "/subjects", roles: ["super_admin", "admin", "exam_controller"] },
  { path: "/reports/results", roles: ["super_admin", "admin", "exam_controller", "class_teacher"] },
  { path: "/reports/students", roles: ["super_admin", "admin"] },
  { path: "/reports", roles: ["super_admin", "admin", "exam_controller", "accountant", "class_teacher"] },

  // Administration
  { path: "/teachers", roles: ["super_admin", "admin"] },
  { path: "/courses", roles: ["super_admin", "admin", "class_teacher", "subject_teacher"] },
  { path: "/hifz", roles: ["super_admin", "admin", "class_teacher", "subject_teacher"] },
  { path: "/homework", roles: ["super_admin", "admin", "class_teacher", "subject_teacher"] },
  { path: "/certificates", roles: ["super_admin", "admin", "exam_controller"] },
  { path: "/administration/calendar", roles: ["super_admin", "admin", "exam_controller", "class_teacher", "subject_teacher", "accountant"] },
  { path: "/administration/messages", roles: ["super_admin", "admin", "accountant", "exam_controller", "class_teacher", "subject_teacher"] },
  { path: "/administration", roles: ["super_admin", "admin"] },
  { path: "/administration/teachers-rooms", roles: ["super_admin", "admin"] },
  { path: "/administration/staff", roles: ["super_admin", "admin"] },
  { path: "/administration/routine/settings", roles: ["super_admin", "admin"] },
  { path: "/administration/routine", roles: ["super_admin", "admin", "class_teacher", "subject_teacher"] },
  { path: "/administration/exam-schedule", roles: ["super_admin", "admin", "exam_controller", "class_teacher", "subject_teacher"] },
  { path: "/administration/notice", roles: ["super_admin", "admin", "class_teacher", "subject_teacher"] },
  { path: "/administration/leaves", roles: ["super_admin", "admin", "class_teacher", "subject_teacher"] },
  { path: "/hostel", roles: ["super_admin", "admin", "accountant"] },
  { path: "/transport", roles: ["super_admin", "admin", "accountant"] },
  { path: "/library", roles: ["super_admin", "admin", "class_teacher"] },
  { path: "/inventory", roles: ["super_admin", "admin", "accountant"] },
  { path: "/administration/discipline-health", roles: ["super_admin", "admin", "class_teacher"] },
  { path: "/attendance", roles: ["super_admin", "admin", "class_teacher"] },
  { path: "/promotion", roles: ["super_admin", "admin"] },
  { path: "/settings/activity-log", roles: ["super_admin", "admin"] },

  // Dashboard & account self-service — everyone
  { path: "/dashboard", roles: ["super_admin", "admin", "exam_controller", "accountant", "class_teacher", "subject_teacher"] },
  { path: "/reset-password", roles: ["super_admin", "admin", "exam_controller", "accountant", "class_teacher", "subject_teacher"] },
];

// User management is reserved for super_admin, even though admins bypass the
// rest of the route matrix (the matching API routes/actions enforce this too).
const SUPER_ADMIN_ONLY_PREFIXES = ["/settings/users", "/settings/backup"];

/**
 * Check if a role can access a given pathname.
 */
// Pre-sorted by path length descending for longest-prefix matching
const SORTED_ROUTE_ACCESS = [...ROUTE_ACCESS].sort((a, b) => b.path.length - a.path.length);

export function canAccessRoute(role: UserRole | null | undefined, pathname: string): boolean {
  if (!role) return false;
  if (role === "super_admin") return true;
  if (SUPER_ADMIN_ONLY_PREFIXES.some((p) => pathname === p || pathname.startsWith(p + "/"))) {
    return false;
  }
  if (role === "admin") return true;

  for (const entry of SORTED_ROUTE_ACCESS) {
    if (pathname === entry.path || pathname.startsWith(entry.path + "/")) {
      return entry.roles.includes(role);
    }
  }

  // Unlisted routes are restricted to admin roles (fail closed)
  return false;
}

/**
 * Check if a role is super_admin.
 */
export function isSuperAdmin(role: UserRole | null | undefined): boolean {
  return role === "super_admin";
}

/**
 * Check if a sidebar nav item should be visible for the given role.
 */
export function isNavItemVisible(role: UserRole | null | undefined, href: string): boolean {
  if (!role) return false;
  return canAccessRoute(role, href);
}

/**
 * All valid system roles for validation
 */
export const ALL_ROLES: UserRole[] = [
  "super_admin",
  "admin",
  "exam_controller",
  "accountant",
  "class_teacher",
  "subject_teacher",
];

export const LOCKED_SYSTEM_ROLES: readonly string[] = ["super_admin", "admin", "pending"];

export function isValidRole(role: string): role is UserRole {
  return ALL_ROLES.includes(role as UserRole);
}

export type PermissionAction = "view" | "add" | "edit" | "delete";

export interface RolePermissionRecord {
  module_key: string;
  can_view: boolean;
  can_add: boolean;
  can_edit: boolean;
  can_delete: boolean;
}

export function slugifyRoleName(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 48);
}

export function canPerformModuleAction(
  role: string | null | undefined,
  permissions: RolePermissionRecord[] | null | undefined,
  moduleKey: string,
  action: PermissionAction
): boolean {
  if (!role || role === "pending") return false;
  if (role === "super_admin") return true;
  if (role === "admin") {
    if (moduleKey === "users") return false;
    if (moduleKey === "roles" && action !== "view") return false;
    return true;
  }
  if (!permissions || permissions.length === 0) return false;
  const entry = permissions.find((p) => p.module_key === moduleKey);
  if (!entry) return false;
  switch (action) {
    case "view":
      return entry.can_view;
    case "add":
      return entry.can_add;
    case "edit":
      return entry.can_edit;
    case "delete":
      return entry.can_delete;
  }
}
