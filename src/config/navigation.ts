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
  Building2,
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
  LayoutGrid,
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
  Users,
  Wallet,
} from "lucide-react";
import { NAV_GROUP_LABELS, ROUTE_TERMINOLOGY } from "@/config/terminology";

export type NavItem = {
  title: string;
  icon: LucideIcon;
  href: string;
  exact?: boolean;
  activePrefixes?: string[];
};

export type NavGroup = {
  id: string;
  label: string;
  icon?: LucideIcon;
  items: NavItem[];
};

export const NAV_GROUPS: NavGroup[] = [
  {
    id: "main",
    label: NAV_GROUP_LABELS.main,
    items: [
      {
        title: ROUTE_TERMINOLOGY["/dashboard"].title,
        icon: LayoutGrid,
        href: "/dashboard",
        exact: true,
      },
    ],
  },
  {
    id: "academic",
    label: NAV_GROUP_LABELS.academic,
    icon: GraduationCap,
    items: [
      { title: ROUTE_TERMINOLOGY["/attendance"].title, icon: CalendarCheck, href: "/attendance" },
      { title: ROUTE_TERMINOLOGY["/students"].title, icon: GraduationCap, href: "/students" },
      { title: ROUTE_TERMINOLOGY["/students/admissions"].title, icon: UserCheck, href: "/students/admissions" },
      {
        title: ROUTE_TERMINOLOGY["/teachers"].title,
        icon: Users,
        href: "/teachers",
        activePrefixes: ["/teachers", "/administration/teachers-rooms"],
      },
      { title: ROUTE_TERMINOLOGY["/administration/routine"].title, icon: CalendarDays, href: "/administration/routine" },
      { title: ROUTE_TERMINOLOGY["/homework"].title, icon: BookCopy, href: "/homework" },
      { title: ROUTE_TERMINOLOGY["/hifz"].title, icon: BookOpenCheck, href: "/hifz" },
      { title: ROUTE_TERMINOLOGY["/classes"].title, icon: School, href: "/classes" },
      { title: ROUTE_TERMINOLOGY["/subjects"].title, icon: BookOpen, href: "/subjects" },
      { title: ROUTE_TERMINOLOGY["/courses"].title, icon: BookMarked, href: "/courses" },
    ],
  },
  {
    id: "examination",
    label: NAV_GROUP_LABELS.examination,
    icon: ClipboardList,
    items: [
      { title: ROUTE_TERMINOLOGY["/marks"].title, icon: PenLine, href: "/marks" },
      {
        title: ROUTE_TERMINOLOGY["/exams"].title,
        icon: ClipboardList,
        href: "/exams",
        activePrefixes: ["/exams", "/administration/exam-schedule"],
      },
      {
        title: ROUTE_TERMINOLOGY["/admit-cards"].title,
        icon: CreditCard,
        href: "/admit-cards",
      },
      { title: ROUTE_TERMINOLOGY["/results"].title, icon: BarChart2, href: "/results" },
      { title: ROUTE_TERMINOLOGY["/results/publish"].title, icon: Send, href: "/results/publish" },
    ],
  },
  {
    id: "finance",
    label: NAV_GROUP_LABELS.finance,
    icon: Wallet,
    items: [
      { title: ROUTE_TERMINOLOGY["/finance/tuition/collect"].title, icon: Receipt, href: "/finance/tuition/collect" },
      { title: ROUTE_TERMINOLOGY["/finance/payments"].title, icon: Banknote, href: "/finance/payments" },
      { title: ROUTE_TERMINOLOGY["/finance/tuition/overdue"].title, icon: AlertCircle, href: "/finance/tuition/overdue" },
      { title: ROUTE_TERMINOLOGY["/finance/daily-closing"].title, icon: Calculator, href: "/finance/daily-closing" },
      { title: ROUTE_TERMINOLOGY["/finance"].title, icon: Wallet, href: "/finance", exact: true },
      { title: ROUTE_TERMINOLOGY["/finance/ledger"].title, icon: TrendingUp, href: "/finance/ledger" },
      { title: ROUTE_TERMINOLOGY["/finance/payroll"].title, icon: Coins, href: "/finance/payroll" },
      {
        title: ROUTE_TERMINOLOGY["/finance/report"].title,
        icon: FileText,
        href: "/finance/report",
        activePrefixes: ["/finance/report"],
      },
      { title: ROUTE_TERMINOLOGY["/finance/fee-structure"].title, icon: CircleDollarSign, href: "/finance/fee-structure" },
      { title: ROUTE_TERMINOLOGY["/finance/discounts"].title, icon: Percent, href: "/finance/discounts" },
    ],
  },
  {
    id: "reports",
    label: NAV_GROUP_LABELS.reports,
    icon: FileText,
    items: [
      { title: ROUTE_TERMINOLOGY["/reports/results"].title, icon: BarChart2, href: "/reports/results" },
      { title: ROUTE_TERMINOLOGY["/reports/students"].title, icon: GraduationCap, href: "/reports/students" },
    ],
  },
  {
    id: "administration",
    label: NAV_GROUP_LABELS.administration,
    icon: Building2,
    items: [
      { title: ROUTE_TERMINOLOGY["/administration/staff"].title, icon: Briefcase, href: "/administration/staff" },
      { title: ROUTE_TERMINOLOGY["/administration/leaves"].title, icon: CalendarClock, href: "/administration/leaves" },
      { title: ROUTE_TERMINOLOGY["/certificates"].title, icon: Award, href: "/certificates" },
      { title: ROUTE_TERMINOLOGY["/promotion"].title, icon: ArrowUpCircle, href: "/promotion" },
      { title: ROUTE_TERMINOLOGY["/administration/calendar"].title, icon: CalendarDays, href: "/administration/calendar" },
      { title: ROUTE_TERMINOLOGY["/administration/notice"].title, icon: Megaphone, href: "/administration/notice" },
      { title: ROUTE_TERMINOLOGY["/administration/messages"].title, icon: MessageSquare, href: "/administration/messages" },
      { title: ROUTE_TERMINOLOGY["/hostel"].title, icon: BedDouble, href: "/hostel" },
      { title: ROUTE_TERMINOLOGY["/transport"].title, icon: Bus, href: "/transport" },
      { title: ROUTE_TERMINOLOGY["/library"].title, icon: Library, href: "/library" },
      { title: ROUTE_TERMINOLOGY["/inventory"].title, icon: Package, href: "/inventory" },
      { title: ROUTE_TERMINOLOGY["/administration/discipline-health"].title, icon: HeartPulse, href: "/administration/discipline-health" },
    ],
  },
  {
    id: "settings",
    label: NAV_GROUP_LABELS.settings,
    icon: Settings,
    items: [
      { title: ROUTE_TERMINOLOGY["/settings"].title, icon: Settings, href: "/settings", exact: true },
      { title: ROUTE_TERMINOLOGY["/settings/users"].title, icon: Shield, href: "/settings/users" },
      { title: ROUTE_TERMINOLOGY["/settings/permissions"].title, icon: SlidersHorizontal, href: "/settings/permissions" },
      { title: ROUTE_TERMINOLOGY["/settings/activity-log"].title, icon: History, href: "/settings/activity-log" },
      { title: ROUTE_TERMINOLOGY["/settings/backup"].title, icon: Database, href: "/settings/backup" },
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
