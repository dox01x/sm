"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import {
    X,
    ChevronsLeft,
    ChevronsRight,
    GraduationCap,
    Settings,
    ChevronDown,
    ChevronRight,
} from "lucide-react";
import { useState, useEffect, useCallback, useMemo, memo } from "react";
import { useUserRole } from "@/lib/hooks/use-user-role";
import { isNavItemVisible, ROLE_LABELS_EN } from "@/lib/rbac";
import { NAV_GROUPS, isActive, type NavItem, type NavGroup } from "@/config/navigation";
import { NotificationPopover, UserDropdown } from "./header";
import { MobileSearchTrigger } from "./command-palette";

const SidebarNavItem = memo(function SidebarNavItem({
    item,
    pathname,
    collapsed,
    onNavigate,
}: {
    item: NavItem;
    pathname: string | null;
    collapsed: boolean;
    onNavigate: () => void;
}) {
    const active = isActive(item.href, pathname, item.exact);
    const Icon = item.icon;

    return (
        <li className="my-[2px]">
            <Link
                href={item.href}
                onClick={onNavigate}
                title={collapsed ? item.title : undefined}
                aria-current={active ? "page" : undefined}
                className={cn(
                    "group relative flex items-center h-[44px] rounded-[6px] text-[15px] font-medium transition-colors select-none",
                    collapsed ? "justify-center px-0 mx-1" : "px-3 mx-2 gap-3",
                    active
                        ? "bg-[#E4EFE9] text-[#155E47] font-semibold"
                        : "text-[#4F5A56] hover:bg-[#F1EEE7] hover:text-[#1C2321]"
                )}
            >
                <Icon
                    size={20}
                    strokeWidth={1.5}
                    className={cn(
                        "shrink-0 transition-colors",
                        active ? "text-[#155E47]" : "text-[#66706B] group-hover:text-[#1C2321]"
                    )}
                    aria-hidden="true"
                />
                {!collapsed && (
                    <div className="flex items-center justify-between flex-1 min-w-0">
                        <span className="truncate">{item.title}</span>
                        {item.badge && (
                            <span className="text-[12px] px-1.5 py-0.5 rounded-[4px] font-medium bg-[#E6F1EA] text-[#1D6B3F] border border-[#BBD8C5]">
                                {item.badge}
                            </span>
                        )}
                    </div>
                )}
                {collapsed && (
                    <div
                        className="absolute left-full ml-2 px-2.5 py-1 bg-white text-[#1C2321] border border-[#E3DFD6] text-[12px] font-medium rounded-[4px] opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all whitespace-nowrap z-50 pointer-events-none shadow-[0_4px_16px_rgba(28,35,33,0.12)]"
                        role="tooltip"
                    >
                        {item.title}
                    </div>
                )}
            </Link>
        </li>
    );
});

function SidebarNavGroup({
    group,
    pathname,
    collapsed,
    isExpanded,
    onToggleExpand,
    onNavigate,
}: {
    group: NavGroup;
    pathname: string | null;
    collapsed: boolean;
    isExpanded: boolean;
    onToggleExpand: (groupId: string) => void;
    onNavigate: () => void;
}) {
    const hasActiveChild = useMemo(
        () => group.items.some((item) => isActive(item.href, pathname, item.exact)),
        [group.items, pathname]
    );

    const open = isExpanded || hasActiveChild;
    const isMain = group.id === "main";

    if (collapsed) {
        return (
            <div className="mt-4 first:mt-1">
                <div className="mx-2 mb-2 border-t border-[#E3DFD6]" />
                <ul className="space-y-[2px]" role="list">
                    {group.items.map((item) => (
                        <SidebarNavItem
                            key={item.href}
                            item={item}
                            pathname={pathname}
                            collapsed={collapsed}
                            onNavigate={onNavigate}
                        />
                    ))}
                </ul>
            </div>
        );
    }

    return (
        <div className="mt-6 first:mt-2">
            {!isMain ? (
                <button
                    type="button"
                    onClick={() => onToggleExpand(group.id)}
                    className="w-full flex items-center justify-between px-3 py-1 text-[13px] font-medium text-[#66706B] hover:text-[#1C2321] transition-colors select-none group/header"
                    aria-expanded={open}
                >
                    <span className="truncate">{group.label}</span>
                    <div className="flex items-center shrink-0">
                        {open ? (
                            <ChevronDown size={14} className="text-[#66706B]" />
                        ) : (
                            <ChevronRight size={14} className="text-[#66706B]" />
                        )}
                    </div>
                </button>
            ) : (
                <div className="px-3 mb-1 text-[13px] font-medium text-[#66706B] select-none">
                    {group.label}
                </div>
            )}

            {(open || isMain) && (
                <ul className="space-y-[2px] mt-1" role="list">
                    {group.items.map((item) => (
                        <SidebarNavItem
                            key={item.href}
                            item={item}
                            pathname={pathname}
                            collapsed={collapsed}
                            onNavigate={onNavigate}
                        />
                    ))}
                </ul>
            )}
        </div>
    );
}

export function Sidebar() {
    const pathname = usePathname();
    const [collapsed, setCollapsed] = useState<boolean>(() => {
        if (typeof window === "undefined") return false;
        try {
            return localStorage.getItem("sidebar-collapsed") === "true";
        } catch {
            return false;
        }
    });
    const [mobileOpen, setMobileOpen] = useState(false);
    const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>(() => {
        if (typeof window === "undefined") return {};
        try {
            const stored = localStorage.getItem("sidebar-groups-collapsed");
            return stored ? JSON.parse(stored) : {};
        } catch {
            return {};
        }
    });
    const { role, fullName, email, loading } = useUserRole();

    const toggleGroupExpand = useCallback((groupId: string) => {
        setCollapsedGroups((prev) => {
            const isCurrentlyCollapsed = !!prev[groupId];
            const next = { ...prev, [groupId]: !isCurrentlyCollapsed };
            try {
                localStorage.setItem("sidebar-groups-collapsed", JSON.stringify(next));
            } catch {
                // Ignore storage errors
            }
            return next;
        });
    }, []);

    const closeMobile = useCallback(() => setMobileOpen(false), []);
    const openMobile = useCallback(() => setMobileOpen(true), []);

    useEffect(() => {
        const handler = () => openMobile();
        window.addEventListener("open-mobile-sidebar", handler);
        return () => window.removeEventListener("open-mobile-sidebar", handler);
    }, [openMobile]);

    const toggleCollapsed = useCallback(() => {
        setCollapsed((prev) => {
            const next = !prev;
            localStorage.setItem("sidebar-collapsed", String(next));
            return next;
        });
    }, []);

    useEffect(() => {
        if (!mobileOpen) return;
        const handler = (e: KeyboardEvent) => {
            if (e.key === "Escape") closeMobile();
        };
        window.addEventListener("keydown", handler);
        return () => window.removeEventListener("keydown", handler);
    }, [mobileOpen, closeMobile]);

    useEffect(() => {
        document.body.style.overflow = mobileOpen ? "hidden" : "";
        return () => { document.body.style.overflow = ""; };
    }, [mobileOpen]);

    useEffect(() => {
        queueMicrotask(closeMobile);
    }, [pathname, closeMobile]);

    const filteredNavGroups = useMemo(() => {
        if (loading || !role) return NAV_GROUPS;
        return NAV_GROUPS
            .map((group) => ({
                ...group,
                items: group.items.filter((item) => isNavItemVisible(role, item.href)),
            }))
            .filter((group) => group.items.length > 0);
    }, [role, loading]);

    const displayName = fullName || email?.split("@")[0] || "User";
    const roleLabel = role ? ROLE_LABELS_EN[role] : "User";

    return (
        <>
            {/* Mobile Header Bar (Height 56px, no blur) */}
            <header className="lg:hidden fixed top-0 left-0 right-0 z-40 flex items-center justify-between h-[56px] px-4 bg-white border-b border-[#E3DFD6]">
                <Link href="/dashboard" className="flex items-center gap-2.5 min-w-0">
                    <div className="h-8 w-8 rounded-[6px] bg-[#E4EFE9] border border-[#BBD8C5] flex items-center justify-center shrink-0">
                        <GraduationCap size={18} strokeWidth={1.8} className="text-[#155E47]" />
                    </div>
                    <span className="font-semibold text-[16px] text-[#1C2321] truncate">School Management</span>
                </Link>

                <div className="flex items-center gap-2 shrink-0">
                    <MobileSearchTrigger />
                    <NotificationPopover />
                    <UserDropdown />
                </div>
            </header>

            {/* Mobile Overlay */}
            {mobileOpen && (
                <div
                    className="lg:hidden fixed inset-0 z-50 bg-[rgba(28,35,33,0.45)] transition-opacity duration-150"
                    onClick={closeMobile}
                    aria-hidden="true"
                />
            )}

            {/* Sidebar Navigation */}
            <nav
                id="mobile-sidebar"
                aria-label="Main navigation"
                className={cn(
                    "fixed top-0 left-0 z-50 h-screen bg-white text-[#1C2321] border-r border-[#E3DFD6] transition-all duration-150 ease-out lg:sticky lg:z-auto flex flex-col",
                    collapsed ? "w-[64px]" : "w-[240px]",
                    mobileOpen ? "translate-x-0 w-[280px] max-w-[85vw] shadow-[0_8px_24px_rgba(28,35,33,0.14)]" : "-translate-x-full lg:translate-x-0"
                )}
            >
                {/* Logo & Brand Header: Height 64px, Logo 32px, Name 16px/600 max 2 lines */}
                <div className={cn(
                    "flex items-center gap-3 shrink-0 border-b border-[#E3DFD6] h-[64px]",
                    collapsed ? "justify-center px-2" : "px-4"
                )}>
                    <Link href="/dashboard" className="flex items-center gap-3 min-w-0">
                        <div className="h-[32px] w-[32px] rounded-[6px] bg-[#E4EFE9] border border-[#BBD8C5] flex items-center justify-center shrink-0">
                            <GraduationCap size={18} strokeWidth={1.8} className="text-[#155E47]" />
                        </div>
                        {!collapsed && (
                            <span className="font-semibold text-[16px] text-[#1C2321] leading-tight line-clamp-2">
                                School Management
                            </span>
                        )}
                    </Link>
                    {/* Mobile close button inside drawer */}
                    <button
                        type="button"
                        onClick={closeMobile}
                        className="lg:hidden ml-auto p-1.5 text-[#66706B] hover:text-[#1C2321] hover:bg-[#F1EEE7] rounded-[4px] transition-colors"
                        aria-label="Close sidebar"
                    >
                        <X size={18} strokeWidth={1.8} />
                    </button>
                </div>

                {/* Navigation Items */}
                <div className="flex-1 overflow-y-auto px-1 py-3 thin-scrollbar" role="navigation">
                    {filteredNavGroups.map((group) => {
                        const isExpanded = !collapsedGroups[group.id];
                        return (
                            <SidebarNavGroup
                                key={group.id}
                                group={group}
                                pathname={pathname}
                                collapsed={collapsed}
                                isExpanded={isExpanded}
                                onToggleExpand={toggleGroupExpand}
                                onNavigate={closeMobile}
                            />
                        );
                    })}
                </div>

                {/* Bottom User / Toggle Bar */}
                <div className={cn("shrink-0 border-t border-[#E3DFD6] bg-white", collapsed ? "p-2" : "p-3")}>
                    {!collapsed && (
                        <div className="flex items-center gap-2.5 mb-2 px-2 py-1.5 rounded-[6px] hover:bg-[#F1EEE7] transition-colors">
                            <div className="h-8 w-8 rounded-[4px] bg-[#E4EFE9] border border-[#BBD8C5] flex items-center justify-center shrink-0 text-[#155E47] text-xs font-semibold">
                                {displayName.charAt(0).toUpperCase()}
                            </div>
                            <div className="min-w-0 flex-1">
                                <p className="text-[13px] font-medium text-[#1C2321] truncate">{displayName}</p>
                                <p className="text-[11px] text-[#66706B] truncate">{roleLabel}</p>
                            </div>
                            <Link
                                href="/settings"
                                className="p-1.5 text-[#66706B] hover:text-[#1C2321] rounded-[4px] transition-colors"
                                title="Settings"
                            >
                                <Settings size={16} strokeWidth={1.5} />
                            </Link>
                        </div>
                    )}
                    <button
                        type="button"
                        onClick={toggleCollapsed}
                        className="hidden lg:flex items-center justify-center w-full gap-2 px-2 py-2 rounded-[6px] text-[#4F5A56] hover:text-[#1C2321] hover:bg-[#F1EEE7] transition-colors text-[13px] font-medium"
                        title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
                        aria-expanded={!collapsed}
                    >
                        {collapsed ? (
                            <ChevronsRight size={16} strokeWidth={1.8} />
                        ) : (
                            <>
                                <ChevronsLeft size={16} strokeWidth={1.8} />
                                <span>Collapse Sidebar</span>
                            </>
                        )}
                    </button>
                </div>
            </nav>
        </>
    );
}
