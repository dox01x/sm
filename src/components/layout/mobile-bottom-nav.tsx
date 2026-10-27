"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { LayoutGrid, GraduationCap, ClipboardList, Wallet, CalendarCheck, MoreHorizontal } from "lucide-react";
import { useUserRole } from "@/lib/hooks/use-user-role";
import { isNavItemVisible } from "@/lib/rbac";
import { useMemo } from "react";

export function MobileBottomNav({ onOpenMenu }: { onOpenMenu?: () => void }) {
  const pathname = usePathname();
  const { role, loading } = useUserRole();

  const isRoleLoaded = !loading && !!role;

  const showFinance = useMemo(() => {
    if (!isRoleLoaded) return true;
    return isNavItemVisible(role, "/dashboard/finance") || isNavItemVisible(role, "/finance");
  }, [role, isRoleLoaded]);

  const navItems = [
    {
      label: "Dashboard",
      icon: LayoutGrid,
      href: "/dashboard",
      exact: true,
      active: pathname === "/dashboard",
    },
    {
      label: "Students",
      icon: GraduationCap,
      href: "/students",
      active:
        pathname === "/students" ||
        pathname?.startsWith("/students/") ||
        pathname === "/dashboard/students" ||
        pathname?.startsWith("/dashboard/students/"),
    },
    {
      label: "Exams",
      icon: ClipboardList,
      href: "/exams",
      active:
        pathname === "/exams" ||
        pathname?.startsWith("/exams/") ||
        pathname === "/dashboard/exams" ||
        pathname?.startsWith("/dashboard/exams/"),
    },
    ...(showFinance
      ? [
          {
            label: "Finance",
            icon: Wallet,
            href: "/finance",
            active:
              pathname === "/finance" ||
              pathname?.startsWith("/finance/") ||
              pathname === "/dashboard/finance" ||
              pathname?.startsWith("/dashboard/finance/"),
          },
        ]
      : [
          {
            label: "Attendance",
            icon: CalendarCheck,
            href: "/attendance",
            active:
              pathname === "/attendance" ||
              pathname?.startsWith("/attendance/") ||
              pathname === "/dashboard/attendance" ||
              pathname?.startsWith("/dashboard/attendance/"),
          },
        ]),
  ];

  const handleOpenMenu = () => {
    if (onOpenMenu) {
      onOpenMenu();
    } else {
      window.dispatchEvent(new CustomEvent("open-mobile-sidebar"));
    }
  };

  return (
    <nav
      aria-label="Mobile Navigation"
      className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white border-t border-[#E3DFD6] pb-[env(safe-area-inset-bottom)]"
    >
      <div className="flex items-center justify-around h-[64px] px-1">
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "flex flex-col items-center justify-center flex-1 h-full min-w-[64px] py-1 text-[12px] font-medium transition-colors select-none",
                item.active
                  ? "text-[#155E47] font-semibold"
                  : "text-[#66706B] hover:text-[#1C2321]"
              )}
            >
              <Icon
                size={24}
                strokeWidth={item.active ? 2 : 1.5}
                className={cn(
                  "mb-1 transition-colors",
                  item.active ? "text-[#155E47]" : "text-[#66706B]"
                )}
              />
              <span className="truncate max-w-[68px] leading-none">{item.label}</span>
            </Link>
          );
        })}

        <button
          type="button"
          onClick={handleOpenMenu}
          className="flex flex-col items-center justify-center flex-1 h-full min-w-[64px] py-1 text-[12px] font-medium text-[#66706B] hover:text-[#1C2321] transition-colors select-none"
          aria-label="Open more navigation options"
        >
          <MoreHorizontal size={24} strokeWidth={1.5} className="mb-1 text-[#66706B]" />
          <span className="leading-none">More</span>
        </button>
      </div>
    </nav>
  );
}
