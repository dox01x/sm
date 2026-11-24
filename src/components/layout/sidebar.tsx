"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { GraduationCap, Search, Settings, X } from "lucide-react";
import { useState, useEffect, useCallback, useMemo } from "react";
import { useUserRole } from "@/lib/hooks/use-user-role";
import { isNavItemVisible } from "@/lib/rbac";
import { NAV_GROUPS, isActive } from "@/config/navigation";
import { SlideDrawer } from "@/components/motion";
import { openCommandPalette } from "@/components/layout/command-palette";
import {
  Sidebar as BaseSidebar,
  SidebarHeader,
  SidebarNav,
  SidebarSection,
  SidebarItem,
  SidebarNested,
  SidebarFooter,
  SidebarToggle,
} from "@/components/ui/sidebar";

export interface SidebarSchoolInfo {
  name: string;
  logo_url: string | null;
  current_academic_year: string | null;
}

function CountBadge({ children }: { children: React.ReactNode }) {
  return (
    <span className="rounded-md bg-[var(--primary-tint)] border border-primary/20 px-1.5 py-0.5 text-[10.5px] font-medium leading-none text-primary tabular-nums">
      {children}
    </span>
  );
}

export function Sidebar({ schoolInfo }: { schoolInfo?: SidebarSchoolInfo }) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState<boolean>(false);
  const [mobileOpen, setMobileOpen] = useState<boolean>(false);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});
  const [failedLogoUrl, setFailedLogoUrl] = useState<string | null>(null);
  const { role, loading } = useUserRole();

  const schoolName = schoolInfo?.name || "School Management";
  const academicYear = schoolInfo?.current_academic_year || null;

  // Hydrate persisted sidebar collapsed preference after mount.
  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      try {
        const savedCollapsed = localStorage.getItem("sidebar-collapsed");
        if (savedCollapsed === "true") {
          setCollapsed(true);
        }
      } catch {
        // Ignore storage errors
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const filteredNavGroups = useMemo(() => {
    if (loading || !role) return [];
    return NAV_GROUPS.map((group) => ({
      ...group,
      items: group.items.filter((item) => isNavItemVisible(role, item.href)),
    })).filter((group) => group.items.length > 0);
  }, [role, loading]);

  // Smart accordion default: only the active module group opens automatically when navigating,
  // avoiding a 40-row link wall while still allowing any group (including active) to collapse cleanly.
  useEffect(() => {
    const activeGroup = filteredNavGroups.find(
      (g) =>
        g.id !== "main" &&
        g.items.some((item) => isActive(item.href, pathname, item.exact))
    );
    if (activeGroup) {
      queueMicrotask(() => {
        setOpenGroups((prev) => {
          if (prev[activeGroup.id]) return prev;
          return { ...prev, [activeGroup.id]: true };
        });
      });
    }
  }, [pathname, filteredNavGroups]);

  const handleCollapsedChange = useCallback((next: boolean) => {
    setCollapsed(next);
    try {
      localStorage.setItem("sidebar-collapsed", String(next));
    } catch {
      // Ignore storage errors
    }
  }, []);

  const handleGroupOpenChange = useCallback(
    (groupId: string, nextOpen: boolean) => {
      setOpenGroups((prev) => ({
        ...prev,
        [groupId]: nextOpen,
      }));
    },
    []
  );

  const closeMobile = useCallback(() => setMobileOpen(false), []);
  const openMobile = useCallback(() => setMobileOpen(true), []);

  useEffect(() => {
    const handler = () => {
      if (!window.matchMedia("(min-width: 1024px)").matches) {
        openMobile();
      }
    };
    window.addEventListener("open-mobile-sidebar", handler);
    return () => window.removeEventListener("open-mobile-sidebar", handler);
  }, [openMobile]);

  useEffect(() => {
    if (!mobileOpen) return;
    const mql = window.matchMedia("(min-width: 1024px)");
    const handleChange = (e: MediaQueryListEvent) => {
      if (e.matches) closeMobile();
    };
    if (mql.matches) {
      queueMicrotask(closeMobile);
    }
    mql.addEventListener("change", handleChange);
    return () => mql.removeEventListener("change", handleChange);
  }, [mobileOpen, closeMobile]);

  useEffect(() => {
    queueMicrotask(closeMobile);
  }, [pathname, closeMobile]);

  const canOpenSettings = isNavItemVisible(role, "/settings");

  const renderNavContent = (isMobileView: boolean) => (
    <>
      <SidebarHeader className="border-b border-[var(--sidebar-border)]">
        <Link
          href="/dashboard"
          onClick={closeMobile}
          className="flex items-center gap-2.5 min-w-0 flex-1"
        >
          {schoolInfo?.logo_url && schoolInfo.logo_url !== failedLogoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={schoolInfo.logo_url}
              alt={schoolName}
              onError={() => setFailedLogoUrl(schoolInfo.logo_url ?? null)}
              className="size-8 shrink-0 rounded-lg object-cover border border-border bg-card"
            />
          ) : (
            <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-xs">
              <GraduationCap className="size-4" strokeWidth={1.8} />
            </div>
          )}
          {(!collapsed || isMobileView) && (
            <div className="flex flex-col min-w-0">
              <span
                data-heading="true"
                className="truncate text-[13.5px] font-bold leading-tight text-foreground tracking-[-0.01em]"
              >
                {schoolName}
              </span>
              {academicYear && (
                <span className="truncate text-[11px] leading-tight text-text-muted mt-0.5 font-mono">
                  Session {academicYear}
                </span>
              )}
            </div>
          )}
        </Link>
        {isMobileView ? (
          <button
            type="button"
            onClick={closeMobile}
            className="ml-auto size-10 flex items-center justify-center text-text-muted hover:text-foreground hover:bg-[var(--sidebar-hover)] rounded-lg transition-colors cursor-pointer"
            aria-label="Close navigation menu"
          >
            <X className="size-4.5" strokeWidth={1.75} />
          </button>
        ) : (
          <SidebarToggle className="ml-auto" />
        )}
      </SidebarHeader>

      <SidebarNav>
        {filteredNavGroups.map((group) => {
          const isMain = group.id === "main";
          const hasActiveChild = group.items.some((item) =>
            isActive(item.href, pathname, item.exact)
          );
          const isGroupOpen = !!openGroups[group.id];
          const GroupIcon = group.icon;

          if (isMain) {
            return (
              <SidebarSection key={group.id} label={group.label}>
                {group.items.map((item) => {
                  const active = isActive(item.href, pathname, item.exact);
                  const ItemIcon = item.icon;
                  return (
                    <SidebarItem
                      key={item.href}
                      href={item.href}
                      icon={<ItemIcon className="size-4" strokeWidth={1.75} />}
                      active={active}
                      className={isMobileView ? "min-h-[42px]" : "min-h-[34px]"}
                      badge={
                        item.badge ? (
                          <CountBadge>{item.badge}</CountBadge>
                        ) : undefined
                      }
                      onClick={closeMobile}
                    >
                      {item.title}
                    </SidebarItem>
                  );
                })}
              </SidebarSection>
            );
          }

          return (
            <SidebarSection key={group.id}>
              <SidebarNested
                icon={
                  GroupIcon ? (
                    <GroupIcon className="size-4" strokeWidth={1.75} />
                  ) : undefined
                }
                label={group.label}
                active={hasActiveChild}
                open={isGroupOpen}
                onOpenChange={(next) => handleGroupOpenChange(group.id, next)}
              >
                {group.items.map((item) => {
                  const active = isActive(item.href, pathname, item.exact);
                  const ItemIcon = item.icon;
                  return (
                    <SidebarItem
                      key={item.href}
                      href={item.href}
                      icon={<ItemIcon className="size-4" strokeWidth={1.75} />}
                      active={active}
                      className={isMobileView ? "min-h-[42px]" : "min-h-[32px]"}
                      badge={
                        item.badge ? (
                          <CountBadge>{item.badge}</CountBadge>
                        ) : undefined
                      }
                      onClick={closeMobile}
                    >
                      {item.title}
                    </SidebarItem>
                  );
                })}
              </SidebarNested>
            </SidebarSection>
          );
        })}
      </SidebarNav>

      <SidebarFooter>
        {!collapsed || isMobileView ? (
          <div className="flex w-full items-center gap-1.5 min-w-0">
            <button
              type="button"
              onClick={() => {
                closeMobile();
                openCommandPalette();
              }}
              className="flex flex-1 items-center gap-2 h-8.5 px-2.5 rounded-lg border border-border bg-card/80 hover:bg-card text-text-muted hover:text-foreground text-[12.5px] transition-colors cursor-pointer min-w-0"
            >
              <Search className="size-3.5 shrink-0" />
              <span className="truncate">Quick jump</span>
              <kbd className="ml-auto rounded border border-border bg-surface-sunken px-1 py-0.5 text-[10px] font-mono text-text-muted">
                ⌘K
              </kbd>
            </button>
            {canOpenSettings && (
              <Link
                href="/settings"
                onClick={closeMobile}
                className="flex size-8.5 shrink-0 items-center justify-center rounded-lg text-text-muted hover:text-foreground hover:bg-[var(--sidebar-hover)] transition-colors"
                title="System Settings"
                aria-label="System Settings"
              >
                <Settings className="size-4" strokeWidth={1.75} />
              </Link>
            )}
          </div>
        ) : (
          canOpenSettings && (
            <Link
              href="/settings"
              className="flex size-8.5 shrink-0 items-center justify-center rounded-lg text-text-muted hover:text-foreground hover:bg-[var(--sidebar-hover)] transition-colors"
              title="System Settings"
              aria-label="System Settings"
            >
              <Settings className="size-4" strokeWidth={1.75} />
            </Link>
          )
        )}
      </SidebarFooter>
    </>
  );

  return (
    <>
      <SlideDrawer
        open={mobileOpen}
        onClose={closeMobile}
        side="left"
        ariaLabel="Navigation menu"
        backdropClassName="lg:hidden"
        className="lg:hidden w-[280px] max-w-[85vw] overflow-hidden bg-sidebar p-0 shadow-[var(--shadow-modal)]"
      >
        <BaseSidebar
          variant="default"
          collapsed={false}
          width={280}
          className="h-full !w-full border-r-0 bg-sidebar"
        >
          {renderNavContent(true)}
        </BaseSidebar>
      </SlideDrawer>

      <div className="hidden lg:block shrink-0 sticky top-0 h-screen z-30">
        <BaseSidebar
          variant="collapsible"
          collapsed={collapsed}
          onCollapsedChange={handleCollapsedChange}
          width={248}
          collapsedWidth={64}
          className="h-screen bg-sidebar"
        >
          {renderNavContent(false)}
        </BaseSidebar>
      </div>
    </>
  );
}
