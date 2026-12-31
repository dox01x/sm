/**
 * Single Source of Truth for Institutional Terminology
 * Shared across Sidebar Navigation, Header Breadcrumbs, Command Palette,
 * Role Badges, and Page Titles for Basurhat Model Madrasah.
 */

export const INSTITUTION_DEFAULTS = {
  name: "Basurhat Model Madrasah",
  establishedYear: "2012",
  address: "Happy Cottage, KG Residential Area, Basurhat, Companiganj, Noakhali",
  phone: "",
} as const;

export const NAV_GROUP_LABELS = {
  main: "Main",
  academic: "Academic",
  examination: "Examination",
  finance: "Finance",
  reports: "Reports",
  administration: "Administration",
  settings: "Settings",
} as const;

export interface RouteMeta {
  title: string;
  category: string;
}

export const ROUTE_TERMINOLOGY: Record<string, RouteMeta> = {
  "/dashboard": { title: "Dashboard", category: "Overview" },
  "/students": { title: "Students", category: NAV_GROUP_LABELS.academic },
  "/students/admissions": {
    title: "Online Admissions",
    category: NAV_GROUP_LABELS.academic,
  },
  "/attendance": { title: "Daily Attendance", category: NAV_GROUP_LABELS.academic },
  "/classes": { title: "Classes & Sections", category: NAV_GROUP_LABELS.academic },
  "/subjects": { title: "Subjects", category: NAV_GROUP_LABELS.academic },
  "/teachers": {
    title: "Teachers",
    category: NAV_GROUP_LABELS.academic,
  },
  "/administration/teachers-rooms": {
    title: "Teachers",
    category: NAV_GROUP_LABELS.academic,
  },
  "/administration/routine": {
    title: "Class Routine",
    category: NAV_GROUP_LABELS.academic,
  },
  "/administration/routine/settings": {
    title: "Routine Settings",
    category: NAV_GROUP_LABELS.academic,
  },
  "/exams": { title: "Examinations", category: NAV_GROUP_LABELS.examination },
  "/admit-cards": {
    title: "Admit Cards",
    category: NAV_GROUP_LABELS.examination,
  },
  "/marks": { title: "Marks Entry", category: NAV_GROUP_LABELS.examination },
  "/results": {
    title: "Results & Marksheets",
    category: NAV_GROUP_LABELS.examination,
  },
  "/results/publish": {
    title: "Publish Results",
    category: NAV_GROUP_LABELS.examination,
  },
  "/administration/exam-schedule": {
    title: "Exam Schedule",
    category: NAV_GROUP_LABELS.examination,
  },
  "/finance": { title: "Finance Overview", category: NAV_GROUP_LABELS.finance },
  "/finance/fee-structure": {
    title: "Fee Structures",
    category: NAV_GROUP_LABELS.finance,
  },
  "/finance/discounts": {
    title: "Fee Discounts & Waivers",
    category: NAV_GROUP_LABELS.finance,
  },
  "/finance/tuition/collect": {
    title: "Fee Collection",
    category: NAV_GROUP_LABELS.finance,
  },
  "/finance/payments": {
    title: "Payment Receipts",
    category: NAV_GROUP_LABELS.finance,
  },
  "/finance/tuition/overdue": {
    title: "Outstanding Dues",
    category: NAV_GROUP_LABELS.finance,
  },
  "/finance/payroll": { title: "Payroll", category: NAV_GROUP_LABELS.finance },
  "/finance/ledger": {
    title: "Income & Expense",
    category: NAV_GROUP_LABELS.finance,
  },
  "/finance/daily-closing": {
    title: "Daily Cash Closing",
    category: NAV_GROUP_LABELS.finance,
  },
  "/finance/report/monthly": {
    title: "Monthly Financial Report",
    category: NAV_GROUP_LABELS.finance,
  },
  "/finance/report/yearly": {
    title: "Yearly Financial Report",
    category: NAV_GROUP_LABELS.finance,
  },
  "/reports": {
    title: "Reports",
    category: NAV_GROUP_LABELS.reports,
  },
  "/reports/results": {
    title: "Result Reports",
    category: NAV_GROUP_LABELS.reports,
  },
  "/reports/students": {
    title: "Student Reports",
    category: NAV_GROUP_LABELS.reports,
  },
  "/administration": {
    title: "Administration",
    category: NAV_GROUP_LABELS.administration,
  },
  "/administration/staff": {
    title: "Office Staff",
    category: NAV_GROUP_LABELS.administration,
  },
  "/administration/notice": {
    title: "Notice Board",
    category: NAV_GROUP_LABELS.administration,
  },
  "/administration/leaves": {
    title: "Leaves & Proxies",
    category: NAV_GROUP_LABELS.administration,
  },
  "/administration/calendar": {
    title: "Academic Calendar",
    category: NAV_GROUP_LABELS.administration,
  },
  "/administration/messages": {
    title: "Messages",
    category: NAV_GROUP_LABELS.administration,
  },
  "/certificates": {
    title: "Certificates",
    category: NAV_GROUP_LABELS.administration,
  },
  "/promotion": {
    title: "Student Promotion",
    category: NAV_GROUP_LABELS.administration,
  },
  "/courses": {
    title: "Courses",
    category: NAV_GROUP_LABELS.academic,
  },
  "/hifz": {
    title: "Hifz & Nazera",
    category: NAV_GROUP_LABELS.academic,
  },
  "/homework": {
    title: "Homework & Syllabus",
    category: NAV_GROUP_LABELS.academic,
  },
  "/hostel": {
    title: "Hostel & Boarding",
    category: NAV_GROUP_LABELS.administration,
  },
  "/transport": {
    title: "Transport",
    category: NAV_GROUP_LABELS.administration,
  },
  "/library": {
    title: "Library",
    category: NAV_GROUP_LABELS.administration,
  },
  "/inventory": {
    title: "Inventory & Store",
    category: NAV_GROUP_LABELS.administration,
  },
  "/administration/discipline-health": {
    title: "Discipline & Health",
    category: NAV_GROUP_LABELS.administration,
  },
  "/finance/report": {
    title: "Financial Reports",
    category: NAV_GROUP_LABELS.finance,
  },
  "/settings": { title: "Settings", category: NAV_GROUP_LABELS.settings },
  "/settings/users": {
    title: "User Management",
    category: NAV_GROUP_LABELS.settings,
  },
  "/settings/permissions": {
    title: "Roles & Permissions",
    category: NAV_GROUP_LABELS.settings,
  },
  "/settings/activity-log": {
    title: "Activity Log",
    category: NAV_GROUP_LABELS.settings,
  },
  "/settings/backup": {
    title: "Backup & Export",
    category: NAV_GROUP_LABELS.settings,
  },
  "/reset-password": { title: "Reset Password", category: "Account" },
};

export const ROLE_TERMINOLOGY = {
  super_admin: "Super Admin",
  admin: "Admin",
  exam_controller: "Exam Controller",
  class_teacher: "Class Teacher",
  subject_teacher: "Subject Teacher",
  accountant: "Accountant",
} as const;
