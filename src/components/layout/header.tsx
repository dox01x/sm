"use client";

import { usePathname, useRouter } from "next/navigation";
import {
  Bell,
  ChevronRight,
  GraduationCap,
  LogOut,
  Menu,
  Monitor,
  Moon,
  Rows3,
  Settings,
  ShieldCheck,
  Sun,
} from "lucide-react";
import { useState, useEffect, useMemo, useCallback } from "react";
import { useTheme } from "next-themes";
import { useQueryClient } from "@tanstack/react-query";
import { createClient } from "@/lib/supabase/client";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { toast } from "sonner";
import {
  SearchTrigger,
  MobileSearchTrigger,
} from "@/components/layout/command-palette";
import { useUserRole } from "@/lib/hooks/use-user-role";
import { isNavItemVisible, ROLE_LABELS_EN } from "@/lib/rbac";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import Link from "next/link";
import type { SidebarSchoolInfo } from "@/components/layout/sidebar";

const ROUTE_TITLES: Record<string, { title: string; category?: string }> = {
  "/dashboard": { title: "Dashboard", category: "Overview" },
  "/students": { title: "Student Directory", category: "Academic" },
  "/classes": { title: "Classes & Sections", category: "Academic" },
  "/subjects": { title: "Subjects", category: "Academic" },
  "/exams": { title: "Examinations", category: "Examination" },
  "/marks": { title: "Marks Tabulation", category: "Examination" },
  "/results": { title: "Results & Marksheets", category: "Examination" },
  "/results/publish": {
    title: "Publish Exam Results",
    category: "Examination",
  },
  "/attendance": { title: "Daily Attendance", category: "Academic" },
  "/promotion": { title: "Student Promotion", category: "Administration" },
  "/reports": { title: "Reports & Analytics", category: "Reports & Analytics" },
  "/reports/results": {
    title: "Examination Result & Failure Analytics",
    category: "Reports & Analytics",
  },
  "/reports/students": {
    title: "Student Enrollment & Demographics",
    category: "Reports & Analytics",
  },
  "/administration": {
    title: "Administration Hub",
    category: "Administration",
  },
  "/administration/teachers-rooms": {
    title: "Faculty & Teachers",
    category: "Academic",
  },
  "/administration/staff": {
    title: "Administrative Staff",
    category: "Administration",
  },
  "/administration/notice": {
    title: "Notice Board",
    category: "Administration",
  },
  "/administration/routine": { title: "Class Routine", category: "Academic" },
  "/administration/routine/settings": {
    title: "Routine Settings",
    category: "Academic",
  },
  "/administration/exam-schedule": {
    title: "Exam Schedule",
    category: "Examination",
  },
  "/administration/teacher-shift": {
    title: "Teacher Shifts & Duty",
    category: "Administration",
  },
  "/settings": { title: "System Settings", category: "System" },
  "/settings/users": { title: "User Management", category: "System" },
  "/settings/permissions": {
    title: "Role-Based Permissions Matrix",
    category: "System",
  },
  "/reset-password": { title: "Reset Password", category: "Account" },
  "/finance": { title: "Finance & Accounts", category: "Finance" },
  "/finance/fee-structure": {
    title: "Fee Structure Management",
    category: "Finance",
  },
  "/finance/tuition/collect": { title: "Collect Fees", category: "Finance" },
  "/finance/payments": { title: "Payment Receipts", category: "Finance" },
  "/finance/tuition/overdue": { title: "Outstanding Dues", category: "Finance" },
  "/finance/payroll": { title: "Payroll Management", category: "Finance" },
  "/finance/ledger": { title: "Income & Expense Ledger", category: "Finance" },
  "/finance/daily-closing": {
    title: "Daily Cash Closing",
    category: "Finance",
  },
  "/finance/report/monthly": {
    title: "Monthly Financial Report",
    category: "Finance",
  },
  "/finance/report/yearly": {
    title: "Yearly Financial Report",
    category: "Finance",
  },
};

const SORTED_ROUTES = Object.keys(ROUTE_TITLES).sort(
  (a, b) => b.length - a.length
);

function getPageMeta(
  pathname: string | null
): { title: string; category?: string } {
  if (!pathname) return { title: "Dashboard", category: "Overview" };
  if (ROUTE_TITLES[pathname]) return ROUTE_TITLES[pathname];
  for (const route of SORTED_ROUTES) {
    if (pathname === route || pathname.startsWith(route + "/")) {
      return ROUTE_TITLES[route];
    }
  }
  return { title: "Dashboard", category: "Overview" };
}

interface NoticeData {
  id: string;
  title: string;
  content: string | null;
  created_at: string;
  priority: string | null;
}

const THEME_OPTIONS = [
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
  { value: "system", label: "System", icon: Monitor },
] as const;

/** Standalone button exported for public routes (`/`, `/portal`, `/login`, `/verify`). */
export function ThemeToggleButton({ className }: { className?: string }) {
  const { resolvedTheme, setTheme } = useTheme();

  const handleToggle = useCallback(() => {
    setTheme(resolvedTheme === "dark" ? "light" : "dark");
  }, [resolvedTheme, setTheme]);

  return (
    <button
      type="button"
      onClick={handleToggle}
      className={cn(
        "relative size-9.5 flex items-center justify-center rounded-lg border border-border bg-card text-text-secondary hover:text-foreground hover:bg-surface-hover transition-colors cursor-pointer shrink-0",
        className
      )}
      aria-label="Toggle color theme"
      title="Toggle light or dark mode"
    >
      <Sun
        size={16}
        strokeWidth={1.75}
        className="dark:hidden"
        aria-hidden="true"
      />
      <Moon
        size={16}
        strokeWidth={1.75}
        className="hidden dark:block"
        aria-hidden="true"
      />
    </button>
  );
}

const READ_NOTICES_STORAGE_KEY = "erp_read_notice_ids";
const MAX_STORED_READ_NOTICES = 50;

function NotificationPopover({
  initialNoticeCount,
}: {
  initialNoticeCount?: number;
}) {
  const supabase = useMemo(() => createClient(), []);
  const { role } = useUserRole();
  const [noticeCount, setNoticeCount] = useState<number>(
    initialNoticeCount ?? 0
  );
  const [recentNoticeIds, setRecentNoticeIds] = useState<string[] | null>(null);
  const [noticesList, setNoticesList] = useState<NoticeData[]>([]);
  const [noticesLoaded, setNoticesLoaded] = useState(false);
  const [readIds, setReadIds] = useState<string[]>([]);
  const [filterTab, setFilterTab] = useState<"all" | "unread">("all");

  const canViewNoticeBoard = isNavItemVisible(role, "/administration/notice");

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(READ_NOTICES_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          setReadIds(
            parsed.filter((id): id is string => typeof id === "string").slice(-MAX_STORED_READ_NOTICES)
          );
        }
      }
    } catch {
      // Ignore storage read errors in restricted browsing contexts.
    }
  }, []);

  const persistReadIds = useCallback((nextIds: string[]) => {
    const trimmed = Array.from(new Set(nextIds)).slice(-MAX_STORED_READ_NOTICES);
    setReadIds(trimmed);
    try {
      window.localStorage.setItem(READ_NOTICES_STORAGE_KEY, JSON.stringify(trimmed));
    } catch {
      // Ignore storage write errors in restricted browsing contexts.
    }
  }, []);

  useEffect(() => {
    if (initialNoticeCount !== undefined) return;
    let cancelled = false;
    void (async () => {
      const { data, count } = await supabase
        .from("notices")
        .select("id", { count: "exact" })
        .eq("is_published", true)
        .order("created_at", { ascending: false })
        .limit(10);
      if (!cancelled) {
        setNoticeCount(count ?? 0);
        if (Array.isArray(data)) {
          setRecentNoticeIds(data.map((row) => String(row.id)));
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [supabase, initialNoticeCount]);

  const handlePopoverOpen = useCallback(
    async (open: boolean) => {
      if (open && !noticesLoaded) {
        const { data } = await supabase
          .from("notices")
          .select("id, title, content, created_at, priority")
          .eq("is_published", true)
          .order("created_at", { ascending: false })
          .limit(8);
        const rows = (data as NoticeData[] | null) ?? [];
        setNoticesList(rows);
        setRecentNoticeIds(rows.map((r) => r.id));
        if (rows.length > 0 && noticeCount === 0) {
          setNoticeCount(rows.length);
        }
        setNoticesLoaded(true);
      }
    },
    [supabase, noticesLoaded, noticeCount]
  );

  const readSet = useMemo(() => new Set(readIds), [readIds]);

  const unreadCount = useMemo(() => {
    if (noticesLoaded) {
      return noticesList.filter((n) => !readSet.has(n.id)).length;
    }
    if (recentNoticeIds) {
      return recentNoticeIds.filter((id) => !readSet.has(id)).length;
    }
    return noticeCount;
  }, [noticesLoaded, noticesList, recentNoticeIds, readSet, noticeCount]);

  const visibleNotices = useMemo(() => {
    if (filterTab === "unread") {
      return noticesList.filter((n) => !readSet.has(n.id));
    }
    return noticesList;
  }, [noticesList, filterTab, readSet]);

  const handleMarkOneRead = useCallback(
    (id: string) => {
      if (!readSet.has(id)) {
        persistReadIds([...readIds, id]);
      }
    },
    [readSet, readIds, persistReadIds]
  );

  const handleMarkAllRead = useCallback(() => {
    const idsToMark = noticesLoaded
      ? noticesList.map((n) => n.id)
      : recentNoticeIds ?? [];
    if (idsToMark.length > 0) {
      persistReadIds([...readIds, ...idsToMark]);
    }
  }, [noticesLoaded, noticesList, recentNoticeIds, readIds, persistReadIds]);

  return (
    <Popover onOpenChange={handlePopoverOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="relative size-9.5 flex items-center justify-center rounded-lg text-text-secondary hover:text-foreground hover:bg-surface-hover transition-colors cursor-pointer shrink-0"
          aria-label={
            unreadCount > 0
              ? `Notifications, ${unreadCount} unread`
              : "Notifications"
          }
        >
          <Bell size={17} strokeWidth={1.75} aria-hidden="true" />
          {unreadCount > 0 && (
            <span
              className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 inline-flex items-center justify-center rounded-full bg-primary text-primary-foreground text-[10px] font-bold leading-none tabular-nums ring-2 ring-card"
              aria-hidden="true"
            >
              {unreadCount > 9 ? "9+" : unreadCount}
            </span>
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        sideOffset={8}
        className="w-[calc(100vw-24px)] max-w-80 sm:w-[340px] p-0 overflow-hidden mr-2 sm:mr-0 rounded-xl border-border shadow-[var(--shadow-menu)]"
      >
        <div className="px-4 py-3 border-b border-border bg-surface-sunken/70 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span
                data-heading="true"
                className="font-bold text-[13.5px] text-foreground"
              >
                Notifications
              </span>
              {unreadCount > 0 && (
                <Badge
                  variant="secondary"
                  className="text-[11px] px-1.5 py-0 h-[19px] tabular-nums"
                >
                  {unreadCount} new
                </Badge>
              )}
            </div>
            <div className="flex items-center gap-3">
              {unreadCount > 0 && noticesList.length > 0 && (
                <button
                  type="button"
                  onClick={handleMarkAllRead}
                  className="text-[11px] font-medium text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                >
                  Mark all read
                </button>
              )}
              {canViewNoticeBoard && (
                <Link
                  href="/administration/notice"
                  className="text-[12px] font-medium text-primary hover:underline py-0.5"
                >
                  View all
                </Link>
              )}
            </div>
          </div>

          <div
            role="tablist"
            aria-label="Filter notifications"
            className="inline-flex items-center gap-1 rounded-lg bg-muted/80 p-0.5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={filterTab === "all"}
              onClick={() => setFilterTab("all")}
              className={cn(
                "px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer",
                filterTab === "all"
                  ? "bg-card text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              All ({noticesLoaded ? noticesList.length : noticeCount})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={filterTab === "unread"}
              onClick={() => setFilterTab("unread")}
              className={cn(
                "px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer",
                filterTab === "unread"
                  ? "bg-card text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              Unread ({unreadCount})
            </button>
          </div>
        </div>
        <div className="max-h-[320px] overflow-y-auto thin-scrollbar bg-card">
          {!noticesLoaded ? (
            <div className="p-8 text-center text-sm text-text-muted">
              Checking notices...
            </div>
          ) : visibleNotices.length === 0 ? (
            <div className="p-8 text-center space-y-1">
              <p className="text-sm font-medium text-foreground">
                {filterTab === "unread" && noticesList.length > 0
                  ? "You're all caught up"
                  : "No active notices"}
              </p>
              <p className="text-xs text-text-muted">
                {filterTab === "unread" && noticesList.length > 0
                  ? "Switch to All to review recent notices."
                  : "Published notices will appear here."}
              </p>
            </div>
          ) : (
            <div className="divide-y divide-border">
              {visibleNotices.map((n, index) => {
                const isUnread = !readSet.has(n.id);
                const isUrgent =
                  n.priority === "high" || n.priority === "urgent";
                return (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => handleMarkOneRead(n.id)}
                    style={{ animationDelay: `${index * 35}ms` }}
                    className={cn(
                      "w-full text-left px-4 py-3 hover:bg-surface-hover transition-colors animate-fade cursor-pointer",
                      isUnread && "bg-primary/[0.04]"
                    )}
                  >
                    <div className="flex items-start justify-between gap-2 mb-1">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          aria-hidden="true"
                          className={cn(
                            "size-1.5 rounded-full shrink-0 transition-opacity",
                            isUrgent
                              ? "bg-[var(--danger)]"
                              : "bg-primary",
                            !isUnread && "opacity-30"
                          )}
                        />
                        <span
                          className={cn(
                            "text-[13px] leading-snug line-clamp-1",
                            isUnread
                              ? "font-semibold text-foreground"
                              : "font-medium text-muted-foreground"
                          )}
                        >
                          {n.title}
                        </span>
                        {isUrgent && (
                          <span className="shrink-0 rounded px-1.5 py-0.5 text-[9.5px] font-semibold uppercase tracking-wide bg-[var(--danger-bg)] text-[var(--danger-text)] border border-[var(--danger-border)]">
                            {n.priority}
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] font-mono text-text-muted whitespace-nowrap shrink-0 tabular-nums">
                        {new Date(n.created_at).toLocaleDateString("en-GB", {
                          day: "2-digit",
                          month: "short",
                          timeZone: "Asia/Dhaka",
                        })}
                      </span>
                    </div>
                    {n.content && (
                      <p className="text-xs text-text-muted line-clamp-2 leading-relaxed pl-3.5">
                        {n.content}
                      </p>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

function UserDropdown() {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const { email, fullName, role } = useUserRole();
  const { theme, setTheme } = useTheme();
  const [density, setDensity] = useState<"comfortable" | "compact">(
    "comfortable"
  );

  useEffect(() => {
    queueMicrotask(() => {
      try {
        const saved = localStorage.getItem("ui-density");
        if (saved === "compact" || saved === "comfortable") {
          setDensity(saved);
          document.documentElement.dataset.density = saved;
        }
      } catch {
        // Ignore storage errors
      }
    });
  }, []);

  const handleDensityChange = useCallback((next: "comfortable" | "compact") => {
    setDensity(next);
    document.documentElement.dataset.density = next;
    try {
      localStorage.setItem("ui-density", next);
    } catch {
      // Ignore storage errors
    }
  }, []);

  const displayName = fullName || email?.split("@")[0] || "Account";
  const roleLabel = role ? ROLE_LABELS_EN[role] : "User";
  const canOpenSettings = isNavItemVisible(role, "/settings");
  const queryClient = useQueryClient();
  const [signingOut, setSigningOut] = useState(false);

  const handleSignOut = useCallback(async () => {
    if (signingOut) return;
    setSigningOut(true);
    try {
      const { error } = await supabase.auth.signOut();
      if (error) {
        toast.error("Failed to sign out. Please try again.");
        setSigningOut(false);
        return;
      }
      queryClient.clear();
      toast.success("Signed out successfully");
      router.push("/login");
      router.refresh();
    } catch {
      toast.error("Network error while signing out. Please try again.");
      setSigningOut(false);
    }
  }, [signingOut, supabase, queryClient, router]);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className="h-9.5 px-2 sm:px-2.5 rounded-lg bg-card border border-border hover:border-border-strong hover:bg-surface-hover flex items-center justify-center gap-2 text-xs font-medium text-foreground transition-colors cursor-pointer shrink-0"
          aria-label="Account menu"
        >
          <span className="size-6 rounded-md bg-[var(--primary-tint)] border border-primary/20 text-primary flex items-center justify-center text-[11px] font-semibold shrink-0">
            {displayName.charAt(0).toUpperCase()}
          </span>
          <span className="hidden md:block text-left leading-tight max-w-[120px] truncate text-[13px]">
            {displayName}
          </span>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        sideOffset={8}
        className="w-64 mr-2 sm:mr-0 p-1.5"
      >
        <div className="px-3 py-2.5 bg-surface-sunken/80 rounded-lg mb-1.5 border border-border/70">
          <p className="font-semibold text-[13px] text-foreground truncate">
            {displayName}
          </p>
          {email && (
            <p className="text-[11px] text-text-muted truncate mt-0.5 font-mono">
              {email}
            </p>
          )}
          <div className="mt-2">
            <Badge variant="default" className="text-[11px]">
              <ShieldCheck size={11} /> {roleLabel}
            </Badge>
          </div>
        </div>

        {/* Appearance Switcher (single canonical control in Dashboard Shell) */}
        <div className="px-1.5 py-1.5">
          <p className="px-1 pb-1.5 text-[10.5px] font-medium uppercase tracking-wider text-text-muted">
            Appearance
          </p>
          <div
            role="radiogroup"
            aria-label="Theme mode"
            className="grid grid-cols-3 gap-1 rounded-lg bg-surface-sunken p-1 border border-border/70"
          >
            {THEME_OPTIONS.map((opt) => {
              const Icon = opt.icon;
              const active = (theme ?? "light") === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => setTheme(opt.value)}
                  className={cn(
                    "flex items-center justify-center gap-1.5 h-7.5 rounded-md text-[12px] font-medium transition-colors cursor-pointer",
                    active
                      ? "bg-card text-foreground border border-border shadow-xs font-semibold"
                      : "text-text-secondary hover:text-foreground border border-transparent"
                  )}
                >
                  <Icon size={12.5} strokeWidth={1.8} aria-hidden="true" />
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Table Density Switcher */}
        <div className="px-1.5 py-1.5">
          <p className="px-1 pb-1.5 text-[10.5px] font-medium uppercase tracking-wider text-text-muted flex items-center gap-1">
            <Rows3 className="size-3" /> Table Density
          </p>
          <div
            role="radiogroup"
            aria-label="Table row density"
            className="grid grid-cols-2 gap-1 rounded-lg bg-surface-sunken p-1 border border-border/70"
          >
            {(["comfortable", "compact"] as const).map((mode) => {
              const active = density === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => handleDensityChange(mode)}
                  className={cn(
                    "h-7 rounded-md text-[12px] font-medium capitalize transition-colors cursor-pointer",
                    active
                      ? "bg-card text-foreground border border-border shadow-xs font-semibold"
                      : "text-text-secondary hover:text-foreground border border-transparent"
                  )}
                >
                  {mode}
                </button>
              );
            })}
          </div>
        </div>

        <DropdownMenuSeparator />

        {canOpenSettings && (
          <>
            <DropdownMenuItem asChild className="min-h-[36px]">
              <Link href="/settings" className="flex items-center gap-2">
                <Settings size={15} strokeWidth={1.65} />
                Settings &amp; Preferences
              </Link>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
          </>
        )}

        <DropdownMenuItem
          onClick={() => void handleSignOut()}
          variant="destructive"
          className="gap-2 min-h-[36px]"
        >
          <LogOut size={15} strokeWidth={1.65} />
          Sign Out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export interface HeaderProps {
  initialNoticeCount?: number;
  schoolInfo?: SidebarSchoolInfo;
}

export function Header({ initialNoticeCount, schoolInfo }: HeaderProps = {}) {
  const pathname = usePathname();
  const meta = getPageMeta(pathname);
  const [failedLogoUrl, setFailedLogoUrl] = useState<string | null>(null);

  useEffect(() => {
    const baseName = schoolInfo?.name?.trim() || "School Management";
    document.title = `${meta.title} — ${baseName}`;
  }, [meta.title, schoolInfo?.name]);

  const openMobileSidebar = useCallback(() => {
    window.dispatchEvent(new CustomEvent("open-mobile-sidebar"));
  }, []);

  return (
    <header className="flex bg-background/90 backdrop-blur-xs text-foreground border-b border-border h-[56px] px-3 sm:px-5 lg:px-6 items-center justify-between gap-2 sm:gap-3 sticky top-0 z-20 shrink-0 lg:rounded-t-2xl">
      <div className="flex-1 min-w-0 flex items-center gap-2">
        <button
          type="button"
          onClick={openMobileSidebar}
          className="lg:hidden size-9.5 -ml-1 flex items-center justify-center rounded-lg text-text-secondary hover:text-foreground hover:bg-surface-hover transition-colors cursor-pointer shrink-0"
          aria-label="Open navigation menu"
        >
          <Menu size={19} strokeWidth={1.8} />
        </button>

        <Link
          href="/dashboard"
          className="lg:hidden size-8.5 rounded-lg bg-primary text-primary-foreground flex items-center justify-center shrink-0"
          aria-label={schoolInfo?.name || "School Management Home"}
        >
          {schoolInfo?.logo_url && schoolInfo.logo_url !== failedLogoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={schoolInfo.logo_url}
              alt={schoolInfo.name}
              onError={() => setFailedLogoUrl(schoolInfo.logo_url ?? null)}
              className="size-8.5 rounded-lg object-cover"
            />
          ) : (
            <GraduationCap size={17} strokeWidth={1.8} />
          )}
        </Link>

        <nav
          aria-label="Breadcrumb"
          className="flex items-center gap-1.5 min-w-0 text-[13px]"
        >
          {meta.category && meta.category !== meta.title && (
            <>
              <span className="hidden sm:inline font-medium text-text-muted truncate shrink-0">
                {meta.category}
              </span>
              <ChevronRight
                className="hidden sm:inline size-3.5 text-text-disabled shrink-0"
                aria-hidden="true"
              />
            </>
          )}
          <span
            data-heading="true"
            className="font-bold text-foreground truncate"
          >
            {meta.title}
          </span>
        </nav>
      </div>

      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 justify-end">
        <div className="hidden lg:block">
          <SearchTrigger />
        </div>
        <div className="lg:hidden">
          <MobileSearchTrigger />
        </div>
        <NotificationPopover initialNoticeCount={initialNoticeCount} />
        <UserDropdown />
      </div>
    </header>
  );
}
