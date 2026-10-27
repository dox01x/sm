// ═══════════════════════════════════════════
// Role-Based Access Control (RBAC) Configuration
// ═══════════════════════════════════════════

export type UserRole = "super_admin" | "admin" | "exam_controller" | "accountant" | "class_teacher";

export const ROLE_LABELS_EN: Record<UserRole, string> = {
  super_admin: "Super Admin",
  admin: "Admin",
  exam_controller: "Exam Controller",
  accountant: "Accountant",
  class_teacher: "Class Teacher",
};

export const ROLE_COLORS: Record<UserRole, string> = {
  super_admin: "bg-foreground text-background font-semibold border-transparent",
  admin: "bg-muted text-foreground font-medium border-border",
  exam_controller: "bg-muted text-foreground font-medium border-border",
  accountant: "bg-muted text-foreground font-medium border-border",
  class_teacher: "bg-muted text-foreground font-medium border-border",
};

/**
 * Route access configuration.
 * Each route prefix maps to the roles that can access it.
 * More specific routes are checked first (longest match wins).
 */
const ROUTE_ACCESS: { path: string; roles: UserRole[] }[] = [
  // User management — super_admin only
  { path: "/settings/users", roles: ["super_admin"] },
  { path: "/dashboard/users", roles: ["super_admin"] },

  // Settings & Permissions — admin+
  { path: "/settings", roles: ["super_admin", "admin"] },
  { path: "/dashboard/settings", roles: ["super_admin", "admin"] },

  // Finance — admin + accountant
  { path: "/finance", roles: ["super_admin", "admin", "accountant"] },
  { path: "/dashboard/finance", roles: ["super_admin", "admin", "accountant"] },

  // Examination & Marks — admin + exam_controller + class_teacher (marks only)
  { path: "/marks", roles: ["super_admin", "admin", "exam_controller", "class_teacher"] },
  { path: "/exams", roles: ["super_admin", "admin", "exam_controller"] },
  { path: "/results", roles: ["super_admin", "admin", "exam_controller"] },
  { path: "/exam-configuration", roles: ["super_admin", "admin", "exam_controller"] },
  { path: "/dashboard/marks", roles: ["super_admin", "admin", "exam_controller", "class_teacher"] },
  { path: "/dashboard/exams", roles: ["super_admin", "admin", "exam_controller"] },
  { path: "/dashboard/results", roles: ["super_admin", "admin", "exam_controller"] },

  // Academic & Reports
  { path: "/students", roles: ["super_admin", "admin", "class_teacher"] },
  { path: "/classes", roles: ["super_admin", "admin", "exam_controller"] },
  { path: "/subjects", roles: ["super_admin", "admin", "exam_controller"] },
  { path: "/reports", roles: ["super_admin", "admin", "exam_controller", "accountant"] },
  { path: "/dashboard/students", roles: ["super_admin", "admin", "class_teacher"] },
  { path: "/dashboard/classes", roles: ["super_admin", "admin", "exam_controller"] },
  { path: "/dashboard/subjects", roles: ["super_admin", "admin", "exam_controller"] },

  // Administration
  { path: "/administration", roles: ["super_admin", "admin"] },
  { path: "/administration/teachers-rooms", roles: ["super_admin", "admin"] },
  { path: "/administration/staff", roles: ["super_admin", "admin"] },
  { path: "/administration/routine", roles: ["super_admin", "admin"] },
  { path: "/administration/exam-schedule", roles: ["super_admin", "admin", "exam_controller"] },
  { path: "/administration/notice", roles: ["super_admin", "admin"] },
  { path: "/administration/teacher-shift", roles: ["super_admin", "admin"] },
  { path: "/attendance", roles: ["super_admin", "admin", "class_teacher"] },
  { path: "/promotion", roles: ["super_admin", "admin"] },
  { path: "/archive", roles: ["super_admin", "admin"] },
  { path: "/dashboard/administration/teachers-rooms", roles: ["super_admin", "admin"] },
  { path: "/dashboard/administration/staff", roles: ["super_admin", "admin"] },
  { path: "/dashboard/administration/routine", roles: ["super_admin", "admin"] },
  { path: "/dashboard/administration/exam-schedule", roles: ["super_admin", "admin", "exam_controller"] },
  { path: "/dashboard/administration/notice", roles: ["super_admin", "admin"] },
  { path: "/dashboard/administration/teacher-shift", roles: ["super_admin", "admin"] },
  { path: "/dashboard/attendance", roles: ["super_admin", "admin", "class_teacher"] },
  { path: "/dashboard/promotion", roles: ["super_admin", "admin"] },
  { path: "/dashboard/archive", roles: ["super_admin", "admin"] },

  // Dashboard — everyone
  { path: "/dashboard", roles: ["super_admin", "admin", "exam_controller", "accountant", "class_teacher"] },
];

// User management is reserved for super_admin, even though admins bypass the
// rest of the route matrix (the matching API routes/actions enforce this too).
const SUPER_ADMIN_ONLY_PREFIXES = ["/settings/users", "/dashboard/users"];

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

  // Unlisted dashboard routes are restricted to admin roles
  if (pathname.startsWith("/dashboard")) return false;

  return true;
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
 * All valid roles for validation
 */
export const ALL_ROLES: UserRole[] = ["super_admin", "admin", "exam_controller", "accountant", "class_teacher"];

export function isValidRole(role: string): role is UserRole {
  return ALL_ROLES.includes(role as UserRole);
}
