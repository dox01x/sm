import { UserRole } from '@/lib/rbac';

export interface PermissionMatrixRow {
  module: string;
  pathPrefix?: string;
  super_admin: boolean;
  admin: boolean;
  exam_controller: boolean;
  class_teacher: boolean;
  accountant: boolean;
}

export const CANONICAL_PERMISSION_MATRIX: readonly PermissionMatrixRow[] = [
  {
    module: "Dashboard Overview",
    pathPrefix: "/dashboard",
    super_admin: true,
    admin: true,
    exam_controller: true,
    class_teacher: true,
    accountant: true,
  },
  {
    module: "Student Management & Admissions",
    pathPrefix: "/students",
    super_admin: true,
    admin: true,
    exam_controller: false,
    class_teacher: true,
    accountant: false,
  },
  {
    module: "Classes & Sections Setup",
    pathPrefix: "/classes",
    super_admin: true,
    admin: true,
    exam_controller: true,
    class_teacher: false,
    accountant: false,
  },
  {
    module: "Exam Setup & Term Weightage",
    pathPrefix: "/exams",
    super_admin: true,
    admin: true,
    exam_controller: true,
    class_teacher: false,
    accountant: false,
  },
  {
    module: "Marks Entry & Bulk Import",
    pathPrefix: "/marks",
    super_admin: true,
    admin: true,
    exam_controller: true,
    class_teacher: true,
    accountant: false,
  },
  {
    module: "Results Publication & Marksheets",
    pathPrefix: "/results",
    super_admin: true,
    admin: true,
    exam_controller: true,
    class_teacher: false,
    accountant: false,
  },
  {
    module: "Fee Collection & Tuition",
    pathPrefix: "/finance/tuition",
    super_admin: true,
    admin: true,
    exam_controller: false,
    class_teacher: false,
    accountant: true,
  },
  {
    module: "Salary, Expense & Daily Closing",
    pathPrefix: "/finance",
    super_admin: true,
    admin: true,
    exam_controller: false,
    class_teacher: false,
    accountant: true,
  },
  {
    module: "Routine & Duty Timetable",
    pathPrefix: "/administration/routine",
    super_admin: true,
    admin: true,
    exam_controller: true,
    class_teacher: false,
    accountant: false,
  },
  {
    module: "User Accounts & Role Assignment",
    pathPrefix: "/settings/users",
    super_admin: true,
    admin: false,
    exam_controller: false,
    class_teacher: false,
    accountant: false,
  },
];
