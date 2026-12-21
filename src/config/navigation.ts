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
import { NAV_GROUP_LABELS, ROUTE_TERMINOLOGY } from "@/config/terminology";

export type NavItem = {
  title: string;
  icon: LucideIcon;
  href: string;
  exact?: boolean;
  badge?: string;
  activePrefixes?: string[];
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
    label: NAV_GROUP_LABELS.main,
    items: [
      { title: ROUTE_TERMINOLOGY["/dashboard"].title, icon: LayoutGrid, href: "/dashboard", exact: true },
    ],
  },
  {
    id: "academic",
    label: NAV_GROUP_LABELS.academic,
    icon: GraduationCap,
    collapsible: true,
    items: [
      { title: ROUTE_TERMINOLOGY["/students"].title, icon: GraduationCap, href: "/students" },
      { title: ROUTE_TERMINOLOGY["/attendance"].title, icon: CalendarCheck, href: "/attendance" },
      { title: ROUTE_TERMINOLOGY["/classes"].title, icon: School, href: "/classes" },
      { title: ROUTE_TERMINOLOGY["/subjects"].title, icon: BookOpen, href: "/subjects" },
      {
        title: ROUTE_TERMINOLOGY["/teachers"]?.title ?? ROUTE_TERMINOLOGY["/administration/teachers-rooms"].title,
        icon: Users,
        href: "/teachers",
        activePrefixes: ["/teachers", "/administration/teachers-rooms"],
      },
      { title: ROUTE_TERMINOLOGY["/administration/routine"].title, icon: CalendarDays, href: "/administration/routine" },
    ],
  },
  {
    id: "examination",
    label: NAV_GROUP_LABELS.examination,
    icon: ClipboardList,
    collapsible: true,
    items: [
      { title: ROUTE_TERMINOLOGY["/exams"].title, icon: ClipboardList, href: "/exams" },
      { title: ROUTE_TERMINOLOGY["/marks"].title, icon: PenLine, href: "/marks" },
      { title: ROUTE_TERMINOLOGY["/results"].title, icon: BarChart2, href: "/results", exact: true },
      { title: ROUTE_TERMINOLOGY["/results/publish"].title, icon: Megaphone, href: "/results/publish" },
      { title: ROUTE_TERMINOLOGY["/administration/exam-schedule"].title, icon: CalendarPlus, href: "/administration/exam-schedule" },
    ],
  },
  {
    id: "finance",
    label: NAV_GROUP_LABELS.finance,
    icon: Wallet,
    collapsible: true,
    items: [
      { title: ROUTE_TERMINOLOGY["/finance"].title, icon: Wallet, href: "/finance", exact: true },
      { title: ROUTE_TERMINOLOGY["/finance/fee-structure"].title, icon: CircleDollarSign, href: "/finance/fee-structure" },
      { title: ROUTE_TERMINOLOGY["/finance/tuition/collect"].title, icon: Receipt, href: "/finance/tuition/collect" },
      { title: ROUTE_TERMINOLOGY["/finance/payments"].title, icon: Banknote, href: "/finance/payments" },
      { title: ROUTE_TERMINOLOGY["/finance/tuition/overdue"].title, icon: CheckSquare, href: "/finance/tuition/overdue" },
      { title: ROUTE_TERMINOLOGY["/finance/payroll"].title, icon: Coins, href: "/finance/payroll" },
      { title: ROUTE_TERMINOLOGY["/finance/ledger"].title, icon: TrendingUp, href: "/finance/ledger" },
      { title: ROUTE_TERMINOLOGY["/finance/daily-closing"].title, icon: Sun, href: "/finance/daily-closing" },
      {
        title: ROUTE_TERMINOLOGY["/finance/report/monthly"].title,
        icon: FileText,
        href: "/finance/report/monthly",
        activePrefixes: ["/finance/report"],
      },
    ],
  },
  {
    id: "reports",
    label: NAV_GROUP_LABELS.reports,
    icon: FileText,
    collapsible: true,
    items: [
      { title: ROUTE_TERMINOLOGY["/reports/results"].title, icon: BarChart2, href: "/reports/results" },
      { title: ROUTE_TERMINOLOGY["/reports/students"].title, icon: GraduationCap, href: "/reports/students" },
    ],
  },
  {
    id: "administration",
    label: NAV_GROUP_LABELS.administration,
    icon: Shield,
    collapsible: true,
    items: [
      { title: ROUTE_TERMINOLOGY["/administration/staff"].title, icon: Briefcase, href: "/administration/staff" },
      { title: ROUTE_TERMINOLOGY["/administration/notice"].title, icon: Megaphone, href: "/administration/notice" },
      { title: ROUTE_TERMINOLOGY["/administration/teacher-shift"].title, icon: UserCog, href: "/administration/teacher-shift" },
      { title: ROUTE_TERMINOLOGY["/promotion"].title, icon: ArrowUpCircle, href: "/promotion" },
    ],
  },
  {
    id: "settings",
    label: NAV_GROUP_LABELS.settings,
    icon: Settings,
    collapsible: true,
    items: [
      { title: ROUTE_TERMINOLOGY["/settings"].title, icon: Settings, href: "/settings", exact: true },
      { title: ROUTE_TERMINOLOGY["/settings/users"].title, icon: Shield, href: "/settings/users" },
      { title: ROUTE_TERMINOLOGY["/settings/permissions"].title, icon: SlidersHorizontal, href: "/settings/permissions" },
    ],
  },
];

const ALL_NAV_HREFS = NAV_GROUPS.flatMap((g) => g.items.map((i) => i.href));

export function isActive(
  href: string,
  pathname: string | null,
  exact?: boolean,
  activePrefixes?: string[]
): boolean {
  if (!pathname) return false;
  if (href === "/dashboard") return pathname === "/dashboard";
  if (activePrefixes && activePrefixes.length > 0) {
    if (
      activePrefixes.some(
        (prefix) => pathname === prefix || pathname.startsWith(prefix + "/")
      )
    ) {
      return true;
    }
  }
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

  return pathname.startsWith(href + "/");
}
