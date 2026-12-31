import type { LucideIcon } from "lucide-react";
import {
  AlertCircle,
  ArrowUpCircle,
  Award,
  Banknote,
  BarChart2,
  BedDouble,
  BookCopy,
  BookMarked,
  BookOpen,
  BookOpenCheck,
  Briefcase,
  Bus,
  Calculator,
  CalendarCheck,
  CalendarClock,
  CalendarDays,
  CircleDollarSign,
  ClipboardList,
  Coins,
  CreditCard,
  Database,
  FileText,
  GraduationCap,
  HeartPulse,
  History,
  Library,
  Megaphone,
  MessageSquare,
  Package,
  PenLine,
  Percent,
  Receipt,
  School,
  Send,
  Settings,
  Shield,
  SlidersHorizontal,
  TrendingUp,
  UserCheck,
  UserPlus,
  Users,
  Wallet,
} from "lucide-react";
import { NAV_GROUP_LABELS } from "@/config/terminology";
import { isNavItemVisible, type UserRole } from "@/lib/rbac";

export interface DashboardModuleTile {
  id: string;
  label: string;
  href: string;
  icon: LucideIcon;
}

export interface DashboardModuleSection {
  id: string;
  label: string;
  items: DashboardModuleTile[];
}

export interface DashboardQuickAction {
  id: string;
  label: string;
  href: string;
  icon: LucideIcon;
}

/**
 * Full catalog of short 1-2 word module tiles covering 100% of existing routes.
 * Every tile is strictly filtered through `isNavItemVisible(role, href)`.
 */
const MODULE_CATALOG: Record<string, DashboardModuleTile> = {
  // Academic
  students: { id: "students", label: "Students", href: "/students", icon: GraduationCap },
  attendance: { id: "attendance", label: "Attendance", href: "/attendance", icon: CalendarCheck },
  teachers: { id: "teachers", label: "Teachers", href: "/teachers", icon: Users },
  admissions: { id: "admissions", label: "Admissions", href: "/students/admissions", icon: UserCheck },
  classes: { id: "classes", label: "Classes", href: "/classes", icon: School },
  subjects: { id: "subjects", label: "Subjects", href: "/subjects", icon: BookOpen },
  routine: { id: "routine", label: "Routine", href: "/administration/routine", icon: CalendarDays },
  courses: { id: "courses", label: "Courses", href: "/courses", icon: BookMarked },
  hifz: { id: "hifz", label: "Hifz", href: "/hifz", icon: BookOpenCheck },
  homework: { id: "homework", label: "Homework", href: "/homework", icon: BookCopy },

  // Finance
  collect_fee: { id: "collect_fee", label: "Collect Fee", href: "/finance/tuition/collect", icon: Receipt },
  receipts: { id: "receipts", label: "Receipts", href: "/finance/payments", icon: Banknote },
  overdue: { id: "overdue", label: "Due List", href: "/finance/tuition/overdue", icon: AlertCircle },
  closing: { id: "closing", label: "Daily Close", href: "/finance/daily-closing", icon: Calculator },
  finance: { id: "finance", label: "Finance", href: "/finance", icon: Wallet },
  fee_structure: { id: "fee_structure", label: "Fee Setup", href: "/finance/fee-structure", icon: CircleDollarSign },
  discounts: { id: "discounts", label: "Discounts", href: "/finance/discounts", icon: Percent },
  payroll: { id: "payroll", label: "Payroll", href: "/finance/payroll", icon: Coins },
  ledger: { id: "ledger", label: "Ledger", href: "/finance/ledger", icon: TrendingUp },
  finance_report: { id: "finance_report", label: "Fin. Report", href: "/finance/report", icon: FileText },

  // Examination
  exams: { id: "exams", label: "Exams", href: "/exams", icon: ClipboardList },
  marks: { id: "marks", label: "Marks", href: "/marks", icon: PenLine },
  admit_cards: { id: "admit_cards", label: "Admit Cards", href: "/admit-cards", icon: CreditCard },
  results: { id: "results", label: "Results", href: "/results", icon: BarChart2 },
  publish_results: { id: "publish_results", label: "Publish", href: "/results/publish", icon: Send },

  // Administration
  notices: { id: "notices", label: "Notices", href: "/administration/notice", icon: Megaphone },
  approvals: { id: "approvals", label: "Approvals", href: "/administration/leaves", icon: CalendarClock },
  leaves: { id: "leaves", label: "Leaves", href: "/administration/leaves", icon: CalendarClock },
  cashier_approvals: { id: "cashier_approvals", label: "Approvals", href: "/admit-cards?view=overrides", icon: CalendarClock },
  messages: { id: "messages", label: "Messages", href: "/administration/messages", icon: MessageSquare },
  staff: { id: "staff", label: "Staff", href: "/administration/staff", icon: Briefcase },
  calendar: { id: "calendar", label: "Calendar", href: "/administration/calendar", icon: CalendarDays },
  certificates: { id: "certificates", label: "Certificates", href: "/certificates", icon: Award },
  promotion: { id: "promotion", label: "Promotion", href: "/promotion", icon: ArrowUpCircle },
  hostel: { id: "hostel", label: "Hostel", href: "/hostel", icon: BedDouble },
  transport: { id: "transport", label: "Transport", href: "/transport", icon: Bus },
  library: { id: "library", label: "Library", href: "/library", icon: Library },
  inventory: { id: "inventory", label: "Inventory", href: "/inventory", icon: Package },
  discipline: { id: "discipline", label: "Discipline", href: "/administration/discipline-health", icon: HeartPulse },

  // Reports
  result_reports: { id: "result_reports", label: "Result Rpt", href: "/reports/results", icon: BarChart2 },
  student_reports: { id: "student_reports", label: "Student Rpt", href: "/reports/students", icon: GraduationCap },

  // Settings
  settings: { id: "settings", label: "Settings", href: "/settings", icon: Settings },
  users: { id: "users", label: "Users", href: "/settings/users", icon: Shield },
  permissions: { id: "permissions", label: "Roles", href: "/settings/permissions", icon: SlidersHorizontal },
  activity_log: { id: "activity_log", label: "Audit Log", href: "/settings/activity-log", icon: History },
  backup: { id: "backup", label: "Backup", href: "/settings/backup", icon: Database },
};

const SECTION_BLUEPRINTS: ReadonlyArray<{
  id: string;
  label: string;
  keys: readonly string[];
}> = [
  {
    id: "academic",
    label: NAV_GROUP_LABELS.academic,
    keys: [
      "students",
      "attendance",
      "teachers",
      "admissions",
      "routine",
      "classes",
      "subjects",
      "hifz",
      "homework",
      "courses",
    ],
  },
  {
    id: "finance",
    label: NAV_GROUP_LABELS.finance,
    keys: [
      "collect_fee",
      "receipts",
      "overdue",
      "closing",
      "finance",
      "fee_structure",
      "discounts",
      "payroll",
      "ledger",
      "finance_report",
    ],
  },
  {
    id: "examination",
    label: NAV_GROUP_LABELS.examination,
    keys: [
      "exams",
      "marks",
      "admit_cards",
      "results",
      "publish_results",
    ],
  },
  {
    id: "administration",
    label: NAV_GROUP_LABELS.administration,
    keys: [
      "notices",
      "approvals",
      "leaves",
      "cashier_approvals",
      "messages",
      "staff",
      "calendar",
      "certificates",
      "promotion",
      "hostel",
      "transport",
      "library",
      "inventory",
      "discipline",
    ],
  },
  {
    id: "reports",
    label: NAV_GROUP_LABELS.reports,
    keys: ["result_reports", "student_reports"],
  },
  {
    id: "settings",
    label: NAV_GROUP_LABELS.settings,
    keys: ["settings", "users", "permissions", "activity_log", "backup"],
  },
];

const ROLE_SECTION_ORDER: Record<UserRole, readonly string[]> = {
  super_admin: ["academic", "finance", "examination", "administration", "reports", "settings"],
  admin: ["academic", "finance", "examination", "administration", "reports", "settings"],
  accountant: ["finance", "examination", "reports", "administration"],
  class_teacher: ["academic", "examination", "administration", "reports"],
  subject_teacher: ["academic", "examination", "administration"],
  exam_controller: ["examination", "academic", "reports", "administration"],
};

function stripQuery(href: string): string {
  const idx = href.indexOf("?");
  return idx >= 0 ? href.slice(0, idx) : href;
}

export function getAuthorizedModuleSectionsForRole(
  role: UserRole
): DashboardModuleSection[] {
  const sectionOrder = ROLE_SECTION_ORDER[role] ?? [];
  const byId = new Map(SECTION_BLUEPRINTS.map((s) => [s.id, s]));
  const sections: DashboardModuleSection[] = [];

  for (const sectionId of sectionOrder) {
    const blueprint = byId.get(sectionId);
    if (!blueprint) continue;

    const items: DashboardModuleTile[] = [];
    for (const key of blueprint.keys) {
      // Role-specific labels for leave/override routes
      if (key === "cashier_approvals" && role !== "accountant") continue;
      if (key === "approvals" && role !== "super_admin" && role !== "admin") continue;
      if (key === "leaves" && role !== "class_teacher" && role !== "subject_teacher") continue;

      const tile = MODULE_CATALOG[key];
      if (!tile) continue;
      if (!isNavItemVisible(role, stripQuery(tile.href))) continue;
      items.push(tile);
    }

    if (items.length > 0) {
      sections.push({
        id: blueprint.id,
        label: blueprint.label,
        items,
      });
    }
  }

  return sections;
}

export function getAuthorizedModulesForRole(role: UserRole): DashboardModuleTile[] {
  return getAuthorizedModuleSectionsForRole(role).flatMap((s) => s.items);
}

const ROLE_QUICK_ACTIONS: Record<UserRole, DashboardQuickAction[]> = {
  super_admin: [
    { id: "qa-collect", label: "Collect Fee", href: "/finance/tuition/collect", icon: Receipt },
    { id: "qa-attendance", label: "Take Attendance", href: "/attendance", icon: CalendarCheck },
    { id: "qa-student", label: "Add Student", href: "/students?action=new", icon: UserPlus },
    { id: "qa-admit", label: "Print Admit Card", href: "/admit-cards", icon: CreditCard },
    { id: "qa-notice", label: "Post Notice", href: "/administration/notice", icon: Megaphone },
    { id: "qa-closing", label: "Daily Closing", href: "/finance/daily-closing", icon: Calculator },
  ],
  admin: [
    { id: "qa-collect", label: "Collect Fee", href: "/finance/tuition/collect", icon: Receipt },
    { id: "qa-attendance", label: "Take Attendance", href: "/attendance", icon: CalendarCheck },
    { id: "qa-student", label: "Add Student", href: "/students?action=new", icon: UserPlus },
    { id: "qa-admit", label: "Print Admit Card", href: "/admit-cards", icon: CreditCard },
    { id: "qa-notice", label: "Post Notice", href: "/administration/notice", icon: Megaphone },
    { id: "qa-closing", label: "Daily Closing", href: "/finance/daily-closing", icon: Calculator },
  ],
  accountant: [
    { id: "qa-collect", label: "Collect Fee", href: "/finance/tuition/collect", icon: Receipt },
    { id: "qa-receipts", label: "View Receipts", href: "/finance/payments", icon: Banknote },
    { id: "qa-overdue", label: "Overdue List", href: "/finance/tuition/overdue", icon: AlertCircle },
    { id: "qa-closing", label: "Daily Closing", href: "/finance/daily-closing", icon: Calculator },
    { id: "qa-admit", label: "Admit Clearance", href: "/admit-cards", icon: CreditCard },
  ],
  class_teacher: [
    { id: "qa-attendance", label: "Take Attendance", href: "/attendance", icon: CalendarCheck },
    { id: "qa-marks", label: "Enter Marks", href: "/marks", icon: PenLine },
    { id: "qa-routine", label: "Class Routine", href: "/administration/routine", icon: CalendarDays },
    { id: "qa-homework", label: "Post Homework", href: "/homework", icon: BookCopy },
    { id: "qa-hifz", label: "Hifz Progress", href: "/hifz", icon: BookOpenCheck },
  ],
  subject_teacher: [
    { id: "qa-marks", label: "Enter Marks", href: "/marks", icon: PenLine },
    { id: "qa-routine", label: "Class Routine", href: "/administration/routine", icon: CalendarDays },
    { id: "qa-homework", label: "Post Homework", href: "/homework", icon: BookCopy },
    { id: "qa-hifz", label: "Hifz Progress", href: "/hifz", icon: BookOpenCheck },
    { id: "qa-results", label: "View Results", href: "/results", icon: BarChart2 },
  ],
  exam_controller: [
    { id: "qa-exams", label: "Manage Exams", href: "/exams", icon: ClipboardList },
    { id: "qa-marks", label: "Enter Marks", href: "/marks", icon: PenLine },
    { id: "qa-admit", label: "Print Admit Card", href: "/admit-cards", icon: CreditCard },
    { id: "qa-publish", label: "Publish Results", href: "/results/publish", icon: Send },
  ],
};

export function getQuickActionsForRole(role: UserRole): DashboardQuickAction[] {
  return (ROLE_QUICK_ACTIONS[role] ?? []).filter((item) =>
    isNavItemVisible(role, stripQuery(item.href))
  );
}

export function getActivityViewAllHref(role: UserRole): string | null {
  switch (role) {
    case "super_admin":
    case "admin":
      return "/settings/activity-log";
    case "accountant":
      return "/finance/payments";
    case "class_teacher":
      return "/attendance";
    case "subject_teacher":
      return "/marks";
    case "exam_controller":
      return "/results";
  }
}
