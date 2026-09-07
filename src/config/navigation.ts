import type { LucideIcon } from "lucide-react";
import {
  LayoutGrid,
  GraduationCap,
  Users,
  BookOpen,
  ClipboardList,
  PenLine,
  BarChart2,
  CalendarDays,
  CalendarCheck,
  CalendarPlus,
  ArrowUpCircle,
  Wallet,
  Receipt,
  Coins,
  Banknote,
  TrendingDown,
  TrendingUp,
  Sun,
  CircleDollarSign,
  SlidersHorizontal,
  FileText,
  Shield,
  Briefcase,
  Settings,
  UserCog,
  CheckSquare,
  Megaphone,
  School,
} from "lucide-react";

export type NavItem = {
  title: string;
  icon: LucideIcon;
  href: string;
  exact?: boolean;
  badge?: string;
};

export type NavGroup = {
  id: string;
  label: string;
  icon?: LucideIcon;
  collapsible?: boolean;
  items: NavItem[];
};

export const NAV_GROUPS: NavGroup[] = [
  {
    id: "main",
    label: "MAIN",
    items: [
      { title: "Dashboard", icon: LayoutGrid, href: "/dashboard", exact: true },
    ],
  },
  {
    id: "academic",
    label: "ACADEMIC",
    icon: GraduationCap,
    collapsible: true,
    items: [
      { title: "Students", icon: GraduationCap, href: "/students" },
      { title: "Classes & Sections", icon: School, href: "/classes" },
      { title: "Subjects", icon: BookOpen, href: "/subjects" },
      { title: "Faculty & Teachers", icon: Users, href: "/administration/teachers-rooms" },
      { title: "Administrative Staff", icon: Briefcase, href: "/administration/staff" },
      { title: "Class Routine", icon: CalendarDays, href: "/administration/routine" },
    ],
  },
  {
    id: "examination",
    label: "EXAMINATION",
    icon: ClipboardList,
    collapsible: true,
    items: [
      { title: "Examinations", icon: ClipboardList, href: "/exams" },
      { title: "Marks Tabulation", icon: PenLine, href: "/marks" },
      { title: "Results & Marksheets", icon: BarChart2, href: "/results", exact: true },
      { title: "Publish Results", icon: Megaphone, href: "/results/publish" },
      { title: "Exam Schedule", icon: CalendarPlus, href: "/administration/exam-schedule" },
    ],
  },
  {
    id: "finance",
    label: "FINANCE",
    icon: Wallet,
    collapsible: true,
    items: [
      { title: "Finance Overview", icon: Wallet, href: "/finance", exact: true },
      { title: "Fee Structures", icon: CircleDollarSign, href: "/finance/fee-structure" },
      { title: "Fee Collection", icon: Receipt, href: "/finance/tuition/collect" },
      { title: "Payments & Ledger", icon: Banknote, href: "/finance/payments" },
      { title: "Outstanding Dues", icon: CheckSquare, href: "/finance/tuition/overdue" },
      { title: "Teacher Payroll", icon: Coins, href: "/finance/salary" },
      { title: "Staff Payroll", icon: Briefcase, href: "/finance/staff-salary" },
      { title: "Expense Tracker", icon: TrendingDown, href: "/finance/expense" },
      { title: "Income Records", icon: TrendingUp, href: "/finance/income" },
      { title: "Daily Cash Closing", icon: Sun, href: "/finance/daily-closing" },
      { title: "Financial Reports", icon: FileText, href: "/finance/report" },
    ],
  },
  {
    id: "reports",
    label: "REPORTS & ANALYTICS",
    icon: FileText,
    collapsible: true,
    items: [
      { title: "All Reports", icon: FileText, href: "/reports", exact: true },
      { title: "Result Analytics", icon: BarChart2, href: "/reports/results" },
      { title: "Student Reports", icon: GraduationCap, href: "/reports/students" },
    ],
  },
  {
    id: "administration",
    label: "ADMINISTRATION",
    icon: Shield,
    collapsible: true,
    items: [
      { title: "Administration Hub", icon: Shield, href: "/administration", exact: true },
      { title: "Daily Attendance", icon: CalendarCheck, href: "/attendance" },
      { title: "Notice Board", icon: Megaphone, href: "/administration/notice" },
      { title: "Teacher Shifts & Duty", icon: UserCog, href: "/administration/teacher-shift" },
      { title: "Student Promotion", icon: ArrowUpCircle, href: "/promotion" },
    ],
  },
  {
    id: "settings",
    label: "SETTINGS",
    icon: Settings,
    collapsible: true,
    items: [
      { title: "Settings Hub", icon: Settings, href: "/settings", exact: true },
      { title: "User Management", icon: Shield, href: "/settings/users" },
      { title: "Permissions Matrix", icon: SlidersHorizontal, href: "/settings/permissions" },
    ],
  },
];

const ALL_NAV_HREFS = NAV_GROUPS.flatMap((g) => g.items.map((i) => i.href));

export function isActive(href: string, pathname: string | null, exact?: boolean): boolean {
  if (!pathname) return false;
  if (href === "/dashboard") return pathname === "/dashboard";
  if (exact) return pathname === href;
  if (pathname === href) return true;

  // Prevent parent nav item from being active if a more specific child nav item exists
  const hasMoreSpecificNavItem = ALL_NAV_HREFS.some(
    (otherHref) =>
      otherHref !== href &&
      otherHref.startsWith(href + "/") &&
      (pathname === otherHref || pathname.startsWith(otherHref + "/"))
  );
  if (hasMoreSpecificNavItem) return false;

  return pathname.startsWith(href + "/") || pathname.startsWith("/dashboard" + href + "/");
}
