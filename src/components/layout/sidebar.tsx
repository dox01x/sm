"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { X } from "lucide-react";
import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useUserRole } from "@/lib/hooks/use-user-role";
import { useNavFrequency } from "@/lib/hooks/use-nav-frequency";
import { isNavItemVisible } from "@/lib/rbac";
import { NAV_GROUPS, isActive, type NavItem } from "@/config/navigation";
import { INSTITUTION_DEFAULTS } from "@/config/terminology";
import { formatInstitutionName } from "@/lib/utils";
import { InstitutionCrest } from "@/components/layout/public-shell";
import { SlideDrawer } from "@/components/motion";
import {
  Sidebar as BaseSidebar,
  SidebarDivider,
  SidebarHeader,
  SidebarNav,
  SidebarSection,
  SidebarItem,
  SidebarNested,
  SidebarToggle,
} from "@/components/ui/sidebar";

export interface SidebarSchoolInfo {
  name: string;
  logo_url: string | null;
  current_academic_year: string | null;
}

const ADMIN_CAMPUS_SERVICES_HREFS = new Set([
  "/hostel",
  "/transport",
  "/library",
  "/inventory",
  "/administration/discipline-health",
]);

export function Sidebar({ schoolInfo }: { schoolInfo?: SidebarSchoolInfo }) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState<boolean>(false);
  const [mobileOpen, setMobileOpen] = useState<boolean>(false);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});
  const lastActiveGroupRef = useRef<string | null>(null);
  const { role, loading } = useUserRole();

  const schoolName = formatInstitutionName(
    schoolInfo?.name,
    INSTITUTION_DEFAULTS.name
  );
  const academicYear = schoolInfo?.current_academic_year || null;

  // Hydrate persisted sidebar collapsed preference after mount.
  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      try {
        if (localStorage.getItem("sidebar-collapsed") === "true") {
          setCollapsed(true);
        }
      } catch {
        // Ignore storage errors in restricted browsing contexts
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

  const navItemByHref = useMemo(() => {
    const map = new Map<string, NavItem>();
    for (const group of filteredNavGroups) {
      for (const item of group.items) {
        map.set(item.href, item);
      }
    }
    return map;
  }, [filteredNavGroups]);

  const allAuthorizedHrefs = useMemo(
    () => Array.from(navItemByHref.keys()),
    [navItemByHref]
  );

  // Frequency of Use: top 3 most-used daily workflows pinned directly below Dashboard
  const frequentHrefs = useNavFrequency(role, allAuthorizedHrefs, 3);
  const frequentItems = useMemo(
    () =>
      frequentHrefs
        .map((href) => navItemByHref.get(href))
        .filter((item): item is NavItem => Boolean(item)),
    [frequentHrefs, navItemByHref]
  );

  const activeGroupId = useMemo(() => {
    const found = filteredNavGroups.find(
      (g) =>
        g.id !== "main" &&
        g.items.some((item) =>
          isActive(item.href, pathname, item.exact, item.activePrefixes)
        )
    );
    return found?.id ?? null;
  }, [filteredNavGroups, pathname]);

  // Keep the sidebar concise: when navigating into a different module group,
  // focus that group automatically instead of accumulating open sections.
  useEffect(() => {
    if (activeGroupId && activeGroupId !== lastActiveGroupRef.current) {
      lastActiveGroupRef.current = activeGroupId;
      queueMicrotask(() => {
        setOpenGroups({ [activeGroupId]: true });
      });
    }
  }, [activeGroupId]);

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

  const mainGroup = filteredNavGroups.find((g) => g.id === "main");
  const domainGroups = filteredNavGroups.filter(
    (g) => g.id !== "main" && g.id !== "settings"
  );
  const settingsGroup = filteredNavGroups.find((g) => g.id === "settings");

  const renderNavItem = (item: NavItem, isMobileView: boolean) => {
    const active = isActive(
      item.href,
      pathname,
      item.exact,
      item.activePrefixes
    );
    const ItemIcon = item.icon;
    return (
      <SidebarItem
        key={item.href}
        href={item.href}
        icon={<ItemIcon className="size-4" strokeWidth={1.75} />}
        active={active}
        className={
          isMobileView
            ? "h-11 px-2.5 text-[14px]"
            : active
              ? "h-8 px-2.5 text-[13px] font-medium"
              : "h-8 px-2.5 text-[13px] font-normal"
        }
        onClick={closeMobile}
      >
        {item.title}
      </SidebarItem>
    );
  };

  const renderGroupAccordion = (
    group: (typeof filteredNavGroups)[number],
    isMobileView: boolean
  ) => {
    const hasActiveChild = group.items.some((item) =>
      isActive(item.href, pathname, item.exact, item.activePrefixes)
    );
    const isGroupOpen = !!openGroups[group.id];
    const GroupIcon = group.icon;

    const splitAdministration = group.id === "administration";
    const peopleItems = splitAdministration
      ? group.items.filter((item) => !ADMIN_CAMPUS_SERVICES_HREFS.has(item.href))
      : [];
    const campusItems = splitAdministration
      ? group.items.filter((item) => ADMIN_CAMPUS_SERVICES_HREFS.has(item.href))
      : [];
    const showAdminSubgroups =
      splitAdministration && peopleItems.length > 0 && campusItems.length > 0;

    return (
      <SidebarNested
        key={group.id}
        icon={
          GroupIcon ? <GroupIcon className="size-4" strokeWidth={1.75} /> : undefined
        }
        label={group.label}
        active={hasActiveChild}
        open={isGroupOpen}
        onOpenChange={(next) => handleGroupOpenChange(group.id, next)}
        triggerClassName={isMobileView ? "h-11" : "h-9"}
      >
        {showAdminSubgroups ? (
          <>
            <div className="pt-1 pb-0.5 px-2.5">
              <span className="text-xs font-medium text-text-muted">
                People &amp; records
              </span>
            </div>
            {peopleItems.map((item) => renderNavItem(item, isMobileView))}
            <div className="mt-2 pt-2 pb-0.5 px-2.5 border-t border-[var(--sidebar-border)]/70">
              <span className="text-xs font-medium text-text-muted">
                Campus services
              </span>
            </div>
            {campusItems.map((item) => renderNavItem(item, isMobileView))}
          </>
        ) : (
          group.items.map((item) => renderNavItem(item, isMobileView))
        )}
      </SidebarNested>
    );
  };

  const renderNavContent = (isMobileView: boolean) => {
    const showLogoOnlyInHeader = collapsed && !isMobileView;
    const brandContent = (
      <>
        <InstitutionCrest
          logoUrl={schoolInfo?.logo_url}
          institutionName={schoolName}
          size="sm"
        />
        {!showLogoOnlyInHeader && (
          <div className="flex flex-col min-w-0">
            <span className="gw-display line-clamp-2 text-[15px] leading-[1.2] text-foreground">
              {schoolName}
            </span>
            {academicYear && (
              <span className="truncate text-[13px] leading-tight text-text-muted mt-0.5 tabular-nums">
                Session {academicYear}
              </span>
            )}
          </div>
        )}
      </>
    );

    return (
      <>
        <SidebarHeader className="border-b border-[var(--sidebar-border)]">
          {showLogoOnlyInHeader ? (
            <div className="flex items-center justify-center min-w-0">
              {brandContent}
            </div>
          ) : (
            <Link
              href="/dashboard"
              onClick={closeMobile}
              className="flex items-center gap-2.5 min-w-0 flex-1 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {brandContent}
            </Link>
          )}
          {isMobileView ? (
            <button
              type="button"
              onClick={closeMobile}
              className="ml-auto size-10 flex items-center justify-center text-[var(--sidebar-icons)] hover:text-foreground hover:bg-[var(--sidebar-hover)] rounded-lg transition-colors cursor-pointer"
              aria-label="Close navigation menu"
            >
              <X className="size-4" strokeWidth={1.75} />
            </button>
          ) : (
            <SidebarToggle className="ml-auto" />
          )}
        </SidebarHeader>

        <SidebarNav>
          {mainGroup && (
            <SidebarSection aria-label="Overview">
              {mainGroup.items.map((item) => {
                const active = isActive(
                  item.href,
                  pathname,
                  item.exact,
                  item.activePrefixes
                );
                const ItemIcon = item.icon;
                return (
                  <SidebarItem
                    key={item.href}
                    href={item.href}
                    icon={<ItemIcon className="size-4" strokeWidth={1.75} />}
                    active={active}
                    className={
                      isMobileView
                        ? "h-11 text-[14px] font-medium"
                        : "h-9 text-[14px] font-medium"
                    }
                    onClick={closeMobile}
                  >
                    {item.title}
                  </SidebarItem>
                );
              })}
            </SidebarSection>
          )}

          {frequentItems.length > 0 && (
            <>
              {mainGroup && <SidebarDivider />}
              <SidebarSection label="Frequent" aria-label="Frequent">
                {frequentItems.map((item) => {
                  const active = isActive(
                    item.href,
                    pathname,
                    item.exact,
                    item.activePrefixes
                  );
                  const ItemIcon = item.icon;
                  return (
                    <SidebarItem
                      key={`freq-${item.href}`}
                      href={item.href}
                      icon={<ItemIcon className="size-4" strokeWidth={1.75} />}
                      active={active}
                      className={
                        isMobileView
                          ? "h-11 text-[14px] font-medium"
                          : "h-8.5 text-[13.5px] font-medium"
                      }
                      onClick={closeMobile}
                    >
                      {item.title}
                    </SidebarItem>
                  );
                })}
              </SidebarSection>
            </>
          )}

          {(mainGroup || frequentItems.length > 0) && domainGroups.length > 0 && (
            <SidebarDivider />
          )}

          {domainGroups.length > 0 && (
            <SidebarSection aria-label="Modules">
              {domainGroups.map((group) =>
                renderGroupAccordion(group, isMobileView)
              )}
            </SidebarSection>
          )}

          {settingsGroup && (
            <>
              {(mainGroup || domainGroups.length > 0) && <SidebarDivider />}
              <SidebarSection aria-label="System">
                {renderGroupAccordion(settingsGroup, isMobileView)}
              </SidebarSection>
            </>
          )}
        </SidebarNav>
      </>
    );
  };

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
        {mobileOpen ? (
          <BaseSidebar
            variant="default"
            collapsed={false}
            width={280}
            className="h-full !w-full border-r-0 bg-sidebar"
          >
            {renderNavContent(true)}
          </BaseSidebar>
        ) : null}
      </SlideDrawer>

      <div className="hidden lg:block shrink-0 sticky top-0 h-dvh z-30">
        <BaseSidebar
          variant="collapsible"
          collapsed={collapsed}
          onCollapsedChange={handleCollapsedChange}
          width={248}
          collapsedWidth={64}
          className="h-dvh bg-sidebar"
        >
          {renderNavContent(false)}
        </BaseSidebar>
      </div>
    </>
  );
}
