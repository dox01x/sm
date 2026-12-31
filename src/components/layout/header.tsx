"use client";

import { usePathname, useRouter } from "next/navigation";
import {
  Bell,
  ChevronRight,
  GraduationCap,
  Keyboard,
  LogOut,
  Menu,
  Moon,
  Rows3,
  Settings,
  ShieldCheck,
  Sun,
} from "lucide-react";
import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { useTheme } from "next-themes";
import { useQuery, useQueryClient } from "@tanstack/react-query";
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
import { SegmentedControl } from "@/components/ui/segmented-control";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import {
  SearchTrigger,
  MobileSearchTrigger,
} from "@/components/layout/command-palette";
import { useUserRole } from "@/lib/hooks/use-user-role";
import { isNavItemVisible, ROLE_LABELS_EN } from "@/lib/rbac";
import { Badge } from "@/components/ui/badge";
import { cn, formatInstitutionName, hasBengaliScript, sanitizeLogoUrl } from "@/lib/utils";
import { formatDhakaDate } from "@/lib/date-utils";
import Link from "next/link";
import type { SidebarSchoolInfo } from "@/components/layout/sidebar";
import { INSTITUTION_DEFAULTS, ROUTE_TERMINOLOGY } from "@/config/terminology";
import { useConfirmPulse, useRubberBand } from "@/components/motion/ux-primitives";

const ROUTE_TITLES = ROUTE_TERMINOLOGY;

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

interface ActionAlertItem {
  id: string;
  priority: "critical" | "warning" | "info";
  title: string;
  description: string;
  actionLabel: string;
  actionHref: string;
}

function formatNoticePriority(priority: string | null): string {
  if (priority === "urgent") return "Urgent";
  if (priority === "high") return "Important";
  if (!priority) return "";
  return priority.charAt(0).toUpperCase() + priority.slice(1).toLowerCase();
}

export { ThemeToggleButton } from "@/components/ui/theme-toggle";

const READ_NOTICES_STORAGE_KEY = "erp_read_notice_ids";
const MAX_STORED_READ_NOTICES = 50;

function HeaderThemeSwitch() {
  const { resolvedTheme, setTheme } = useTheme();
  return (
    <button
      type="button"
      onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
      aria-label="Switch between light and dark theme"
      title="Switch between light and dark theme"
      className="ux-pressable inline-flex size-11 sm:size-10 items-center justify-center rounded-lg text-foreground hover:bg-[var(--accent)] hover:text-[var(--link)] cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      <span className="ux-theme-icon size-[17px]" aria-hidden="true">
        <Sun className="size-[17px] ux-theme-icon-sun" strokeWidth={1.75} />
        <Moon className="size-[17px] ux-theme-icon-moon" strokeWidth={1.75} />
      </span>
    </button>
  );
}

function NotificationPopover({
  initialNoticeCount,
  initialNoticeIds,
}: {
  initialNoticeCount?: number;
  initialNoticeIds?: string[];
}) {
  const supabase = useMemo(() => createClient(), []);
  const { role } = useUserRole();
  const [popoverOpen, setPopoverOpen] = useState(false);
  const [noticeCount, setNoticeCount] = useState<number>(
    initialNoticeCount ?? initialNoticeIds?.length ?? 0
  );
  const [recentNoticeIds, setRecentNoticeIds] = useState<string[] | null>(
    initialNoticeIds ?? null
  );
  const [noticesList, setNoticesList] = useState<NoticeData[]>([]);
  const [noticesLoaded, setNoticesLoaded] = useState(false);
  const [noticesError, setNoticesError] = useState<string | null>(null);
  const [alertsIdleReady, setAlertsIdleReady] = useState(false);
  const [readIds, setReadIds] = useState<string[]>([]);
  const [filterTab, setFilterTab] = useState<"all" | "unread">("all");
  const { pulsing: markReadPulsing, trigger: triggerMarkReadPulse } = useConfirmPulse();
  const {
    scrollRef: noticesScrollRef,
    contentRef: noticesContentRef,
    canScrollStart: canScrollNoticesUp,
    canScrollEnd: canScrollNoticesDown,
  } = useRubberBand<HTMLDivElement>({ axis: "y", maxOffset: 16 });

  const canViewNoticeBoard = isNavItemVisible(role, "/administration/notice");

  useEffect(() => {
    if (typeof window === "undefined") return;
    let cancelled = false;
    const enableAlerts = () => {
      if (!cancelled) setAlertsIdleReady(true);
    };
    if (typeof window.requestIdleCallback === "function") {
      const idleId = window.requestIdleCallback(enableAlerts, { timeout: 2500 });
      return () => {
        cancelled = true;
        window.cancelIdleCallback(idleId);
      };
    }
    const timer = window.setTimeout(enableAlerts, 1500);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, []);

  const { data: actionAlerts = [] } = useQuery<ActionAlertItem[]>({
    queryKey: ["header", "notification-alerts", role ?? "anon"],
    queryFn: async () => {
      const res = await fetch("/api/notifications/alerts");
      if (!res.ok) return [];
      const payload = (await res.json()) as { alerts?: ActionAlertItem[] };
      return Array.isArray(payload.alerts) ? payload.alerts : [];
    },
    enabled: Boolean(role) && (popoverOpen || alertsIdleReady),
    staleTime: 5 * 60_000,
    gcTime: 10 * 60_000,
    refetchOnWindowFocus: false,
    retry: false,
  });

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

  const lastInitialIdsKeyRef = useRef<string | undefined>(
    initialNoticeIds?.join(",")
  );

  useEffect(() => {
    if (initialNoticeIds !== undefined) {
      const nextKey = initialNoticeIds.join(",");
      setRecentNoticeIds(initialNoticeIds);
      setNoticeCount(initialNoticeCount ?? initialNoticeIds.length);
      if (lastInitialIdsKeyRef.current !== nextKey) {
        lastInitialIdsKeyRef.current = nextKey;
        setNoticesLoaded(false);
      }
      return;
    }
    let cancelled = false;
    void (async () => {
      const noticeRes = await supabase
        .from("notices")
        .select("id")
        .eq("is_published", true)
        .order("created_at", { ascending: false })
        .limit(8);
      if (!cancelled) {
        if (noticeRes.error) {
          setNoticesError("Unable to load notices. Please try again.");
        } else {
          setNoticesError(null);
          const rows = noticeRes.data || [];
          if (initialNoticeCount === undefined) {
            setNoticeCount(rows.length);
          }
          setRecentNoticeIds(rows.map((row) => String(row.id)));
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [supabase, initialNoticeCount, initialNoticeIds]);

  const fetchNoticesList = useCallback(async () => {
    setNoticesError(null);
    try {
      const { data, error } = await supabase
        .from("notices")
        .select("id, title, content, created_at, priority")
        .eq("is_published", true)
        .order("created_at", { ascending: false })
        .limit(12);
      if (error) {
        setNoticesError("Unable to load notices. Please try again.");
        setNoticesLoaded(true);
        return;
      }
      const rows = ((data as NoticeData[] | null) ?? []).slice(0, 8);
      setNoticesList(rows);
      setRecentNoticeIds(rows.map((r) => r.id));
      if (initialNoticeCount === undefined) {
        setNoticeCount(rows.length);
      }
      setNoticesLoaded(true);
    } catch {
      setNoticesError("Unable to load notices. Please try again.");
      setNoticesLoaded(true);
    }
  }, [supabase, initialNoticeCount]);

  const handlePopoverOpen = useCallback(
    async (open: boolean) => {
      setPopoverOpen(open);
      if (!open) return;

      if (!noticesLoaded || noticesError) {
        await fetchNoticesList();
      }
    },
    [noticesLoaded, noticesError, fetchNoticesList]
  );

  const readSet = useMemo(() => new Set(readIds), [readIds]);

  const unreadNoticeCount = useMemo(() => {
    if (noticesLoaded) {
      return noticesList.filter((n) => !readSet.has(n.id)).length;
    }
    if (recentNoticeIds) {
      return recentNoticeIds.filter((id) => !readSet.has(id)).length;
    }
    return noticeCount;
  }, [noticesLoaded, noticesList, recentNoticeIds, readSet, noticeCount]);

  const unreadCount = unreadNoticeCount + actionAlerts.length;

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
      triggerMarkReadPulse();
    }
  }, [noticesLoaded, noticesList, recentNoticeIds, readIds, persistReadIds, triggerMarkReadPulse]);

  return (
    <Popover open={popoverOpen} onOpenChange={handlePopoverOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={cn(
            "ux-pressable relative size-11 sm:size-10 flex items-center justify-center rounded-lg text-foreground hover:bg-[var(--accent)] hover:text-[var(--link)] cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
            markReadPulsing && "ux-pulse-confirm-success"
          )}
          aria-label={
            unreadCount > 0
              ? `Notifications, ${unreadCount} unread`
              : "Notifications"
          }
        >
          <Bell size={17} strokeWidth={1.75} aria-hidden="true" />
          {unreadCount > 0 && (
            <span
              className="absolute top-0.5 right-0.5 min-w-5 h-5 px-1 inline-flex items-center justify-center rounded-full bg-primary text-primary-foreground text-xs font-semibold leading-none tabular-nums ring-2 ring-background"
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
        className="w-[calc(100vw-24px)] max-w-88 sm:w-[360px] p-0 overflow-hidden mr-2 sm:mr-0 rounded-2xl border-border bg-card shadow-[var(--shadow-menu)]"
      >
        <div className="px-4 py-3.5 border-b border-border bg-card space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5">
            <div className="flex items-center gap-2 min-w-0">
              <span
                data-heading="true"
                className="font-semibold text-[14px] text-foreground whitespace-nowrap"
              >
                Notifications
              </span>
              {unreadCount > 0 && (
                <Badge
                  variant="secondary"
                  className="text-[12.5px] px-2 h-5.5 tabular-nums"
                >
                  {unreadCount} new
                </Badge>
              )}
            </div>
            <div className="flex items-center gap-3 shrink-0">
              {unreadCount > 0 && noticesList.length > 0 && (
                <button
                  type="button"
                  onClick={handleMarkAllRead}
                  className="text-[13px] font-medium text-text-secondary hover:text-foreground transition-colors cursor-pointer whitespace-nowrap"
                >
                  Mark all read
                </button>
              )}
              {canViewNoticeBoard && (
                <Link
                  href="/administration/notice"
                  onClick={() => setPopoverOpen(false)}
                  className="text-[13px] font-medium text-[var(--link)] hover:underline py-0.5 whitespace-nowrap"
                >
                  View all
                </Link>
              )}
            </div>
          </div>

          <SegmentedControl
            size="sm"
            ariaLabel="Filter notifications"
            value={filterTab}
            onValueChange={setFilterTab}
            options={[
              {
                value: "all",
                label: "All",
                badge:
                  (noticesLoaded ? noticesList.length : noticeCount) +
                  actionAlerts.length,
              },
              {
                value: "unread",
                label: "Unread",
                badge: unreadCount,
              },
            ]}
          />
        </div>
        <div
          ref={noticesScrollRef}
          data-mask-start={canScrollNoticesUp ? "true" : undefined}
          data-mask-end={canScrollNoticesDown ? "true" : undefined}
          className="max-h-[340px] overflow-y-auto overscroll-y-contain thin-scrollbar ux-mask-scroll-y bg-card"
        >
          <div ref={noticesContentRef} className="min-h-full">
            {actionAlerts.length > 0 && (
              <div className="border-b border-border bg-card">
                <div className="px-4 pt-3 pb-1 flex items-center justify-between">
                  <span className="text-[13px] font-semibold text-text-muted">
                    Needs attention ({actionAlerts.length})
                  </span>
                </div>
                <div className="divide-y divide-border/70">
                  {actionAlerts.map((alert) => (
                    <Link
                      key={alert.id}
                      href={alert.actionHref}
                      onClick={() => setPopoverOpen(false)}
                      className="block px-4 py-2.5 hover:bg-surface-hover transition-colors"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            aria-hidden="true"
                            className={cn(
                              "size-1.5 rounded-full shrink-0",
                              alert.priority === "critical"
                                ? "bg-[var(--danger)]"
                                : alert.priority === "warning"
                                  ? "bg-[var(--warning)]"
                                  : "bg-primary"
                            )}
                          />
                          <span className="text-[13px] font-semibold text-foreground line-clamp-1">
                            {alert.title}
                          </span>
                        </div>
                        <span className="text-[13px] font-medium text-primary shrink-0 whitespace-nowrap">
                          {alert.actionLabel}
                        </span>
                      </div>
                      <p className="text-[13px] text-text-muted line-clamp-1 pl-3.5 mt-0.5">
                        {alert.description}
                      </p>
                    </Link>
                  ))}
                </div>
              </div>
            )}

            {!noticesLoaded ? (
              <div className="p-8 text-center text-sm text-text-muted">
                Checking notices...
              </div>
            ) : noticesError ? (
              <div role="alert" className="p-6 text-center space-y-2.5">
                <p className="text-sm font-medium text-[var(--danger-text)]">
                  Could not load notices
                </p>
                <p className="text-xs text-text-muted">{noticesError}</p>
                <button
                  type="button"
                  onClick={() => {
                    setNoticesLoaded(false);
                    void fetchNoticesList();
                  }}
                  className="inline-flex items-center justify-center rounded-md border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground hover:bg-surface-hover transition-colors cursor-pointer"
                >
                  Try again
                </button>
              </div>
            ) : visibleNotices.length === 0 && actionAlerts.length === 0 ? (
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
            ) : visibleNotices.length === 0 ? (
              <div className="px-4 py-5 text-center text-xs text-text-muted">
                {filterTab === "unread" && noticesList.length > 0
                  ? "All recent notices have been read."
                  : "No published notices."}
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
                            lang={hasBengaliScript(n.title) ? "bn" : undefined}
                            className={cn(
                              "text-[13px] leading-snug line-clamp-1",
                              hasBengaliScript(n.title) && "font-bengali",
                              isUnread
                                ? "font-semibold text-foreground"
                                : "font-medium text-muted-foreground"
                            )}
                          >
                            {n.title}
                          </span>
                          {isUrgent && (
                            <span className="shrink-0 rounded px-1.5 py-0.5 text-xs font-semibold bg-[var(--danger-bg)] text-[var(--danger-text)] border border-[var(--danger-border)]">
                              {formatNoticePriority(n.priority)}
                            </span>
                          )}
                        </div>
                        <span className="text-[13px] font-mono text-text-muted whitespace-nowrap shrink-0 tabular-nums">
                          {formatDhakaDate(n.created_at)}
                        </span>
                      </div>
                      {n.content && (
                        <p
                          lang={hasBengaliScript(n.content) ? "bn" : undefined}
                          className={cn(
                            "text-xs text-text-muted line-clamp-2 leading-relaxed pl-3.5",
                            hasBengaliScript(n.content) && "font-bengali"
                          )}
                        >
                          {n.content}
                        </p>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}

const KEYBOARD_SHORTCUT_GROUPS = [
  {
    title: "Navigation & Search",
    items: [
      { keys: ["⌘K", "Ctrl+K"], description: "Open Command Palette" },
      { keys: ["/"], description: "Quick-open search" },
      { keys: ["?"], description: "Open Keyboard Shortcuts & Guide" },
      { keys: ["Esc"], description: "Close open dialogs or drawers" },
    ],
  },
  {
    title: "Daily Attendance Register",
    items: [
      { keys: ["↑", "↓"], description: "Move between student rows" },
      { keys: ["P"], description: "Mark selected student Present" },
      { keys: ["A"], description: "Mark selected student Absent" },
      { keys: ["L"], description: "Mark selected student Late" },
      { keys: ["Backspace", "Delete"], description: "Clear mark" },
      { keys: ["⌘S", "Ctrl+S"], description: "Save attendance" },
    ],
  },
  {
    title: "Marks Tabulation",
    items: [
      {
        keys: ["Ctrl+V", "⌘V"],
        description: "Paste marks directly from Excel or Google Sheets",
      },
      {
        keys: ["Tab", "Enter"],
        description: "Move to next cell (changes auto-save)",
      },
      { keys: ["Ctrl+D", "⌘D"], description: "Fill down" },
      { keys: ["Ctrl+Z", "⌘Z"], description: "Undo" },
    ],
  },
] as const;

function KeyboardShortcutsDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent aria-describedby={undefined} className="sm:max-w-lg border-border bg-card">
        <DialogHeader>
          <DialogTitle className="text-base">
            Keyboard shortcuts
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4 pt-1">
          {KEYBOARD_SHORTCUT_GROUPS.map((group) => (
            <section key={group.title} className="space-y-2">
              <h3 className="text-[13px] font-semibold text-text-muted">
                {group.title}
              </h3>
              <div className="divide-y divide-border border-t border-border">
                {group.items.map((item) => (
                  <div
                    key={item.description}
                    className="flex items-center justify-between gap-3 py-2 text-[13px]"
                  >
                    <span className="text-foreground">{item.description}</span>
                    <span className="flex items-center gap-1 shrink-0">
                      {item.keys.map((keyLabel) => (
                        <kbd
                          key={keyLabel}
                          className="inline-flex items-center justify-center rounded border border-border bg-card px-1.5 py-0.5 font-mono text-[13px] text-foreground shadow-2xs"
                        >
                          {keyLabel}
                        </kbd>
                      ))}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function UserDropdown({
  onOpenShortcuts,
}: {
  onOpenShortcuts: () => void;
}) {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const { email, fullName, role } = useUserRole();
  const [density, setDensity] = useState<"comfortable" | "compact" | "dense">(
    "comfortable"
  );

  useEffect(() => {
    queueMicrotask(() => {
      try {
        const saved = localStorage.getItem("ui-density");
        if (saved === "compact" || saved === "comfortable" || saved === "dense") {
          setDensity(saved);
          document.documentElement.dataset.density = saved;
        }
      } catch {
        // Ignore storage errors
      }
    });
  }, []);

  const handleDensityChange = useCallback(
    (next: "comfortable" | "compact" | "dense") => {
      setDensity(next);
      document.documentElement.dataset.density = next;
      try {
        localStorage.setItem("ui-density", next);
      } catch {
        // Ignore storage errors
      }
      window.dispatchEvent(new CustomEvent("ui-density-change", { detail: next }));
    },
    []
  );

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
          className="h-11 sm:h-10 px-2.5 rounded-lg bg-card border border-border-strong hover:border-[var(--link)] hover:bg-surface-hover flex items-center justify-center gap-2 text-[13.5px] font-medium text-foreground transition-colors cursor-pointer shrink-0"
          aria-label="Account menu"
        >
          <span className="size-6 rounded-md bg-[var(--accent)] text-[var(--accent-foreground)] flex items-center justify-center text-[13px] font-semibold shrink-0">
            {displayName.charAt(0).toUpperCase()}
          </span>
          <span className="hidden md:block text-left leading-tight max-w-[120px] truncate text-[13.5px]">
            {displayName}
          </span>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        sideOffset={8}
        className="w-[min(18rem,calc(100vw-24px))] mr-2 sm:mr-0 p-2 rounded-2xl"
      >
        <div className="px-2.5 pt-1.5 pb-3 mb-2 border-b border-border">
          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5">
            <p className="font-semibold text-[14px] text-foreground truncate">
              {displayName}
            </p>
            <span className="inline-flex items-center gap-1 text-[13px] font-medium text-[var(--link)] shrink-0">
              <ShieldCheck size={13} aria-hidden="true" />
              {roleLabel}
            </span>
          </div>
          {email && (
            <p className="text-[13px] text-text-muted truncate mt-0.5 tabular-nums">
              {email}
            </p>
          )}
        </div>

        {/* 3-Tier Table Density Switcher */}
        <div className="px-1 py-1.5">
          <p className="px-1 pb-1.5 text-[13px] font-medium text-text-muted flex items-center gap-1.5">
            <Rows3 className="size-3.5" aria-hidden="true" /> Table density
          </p>
          <div
            role="radiogroup"
            aria-label="Table row density"
            className="grid grid-cols-3 gap-1 rounded-lg border border-border bg-surface-sunken p-1"
          >
            {(
              [
                { value: "comfortable", label: "Relaxed" },
                { value: "compact", label: "Compact" },
                { value: "dense", label: "Dense" },
              ] as const
            ).map((opt) => {
              const active = density === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => handleDensityChange(opt.value)}
                  className={cn(
                    "h-8 px-2 rounded-md text-[13px] whitespace-nowrap transition-colors cursor-pointer",
                    active
                      ? "bg-primary text-primary-foreground font-semibold"
                      : "text-text-secondary hover:text-foreground hover:bg-card font-medium"
                  )}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <DropdownMenuSeparator />

        <DropdownMenuItem
          onSelect={() => onOpenShortcuts()}
          className="gap-2 min-h-[36px]"
        >
          <Keyboard size={15} strokeWidth={1.65} />
          <span>Keyboard shortcuts</span>
          <kbd className="ml-auto rounded border border-border bg-background px-1.5 py-0.5 font-mono text-[13px] text-text-muted">
            ?
          </kbd>
        </DropdownMenuItem>

        {canOpenSettings && (
          <DropdownMenuItem asChild className="min-h-[36px]">
            <Link href="/settings" className="flex items-center gap-2">
              <Settings size={15} strokeWidth={1.65} />
              Settings &amp; preferences
            </Link>
          </DropdownMenuItem>
        )}

        <DropdownMenuSeparator />

        <DropdownMenuItem
          onClick={() => void handleSignOut()}
          variant="destructive"
          className="gap-2 min-h-[36px]"
        >
          <LogOut size={15} strokeWidth={1.65} />
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export interface HeaderProps {
  initialNoticeCount?: number;
  initialNoticeIds?: string[];
  schoolInfo?: SidebarSchoolInfo;
}

export function Header({
  initialNoticeCount,
  initialNoticeIds,
  schoolInfo,
}: HeaderProps = {}) {
  const pathname = usePathname();
  const meta = getPageMeta(pathname);
  const [failedLogoUrl, setFailedLogoUrl] = useState<string | null>(null);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);

  const formattedSchoolName = formatInstitutionName(
    schoolInfo?.name,
    INSTITUTION_DEFAULTS.name
  );

  useEffect(() => {
    document.title = `${meta.title} — ${formattedSchoolName}`;
  }, [meta.title, formattedSchoolName]);

  const openMobileSidebar = useCallback(() => {
    window.dispatchEvent(new CustomEvent("open-mobile-sidebar"));
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "?" || e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);
      if (isTyping) return;
      e.preventDefault();
      setShortcutsOpen((prev) => !prev);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <header className="flex bg-background text-foreground border-b border-border h-[68px] px-3 sm:px-5 lg:px-6 items-center justify-between gap-2 sm:gap-3 sticky top-0 z-20 shrink-0">
      <div className="flex-1 min-w-0 flex items-center gap-2">
        <button
          type="button"
          onClick={openMobileSidebar}
          className="lg:hidden size-11 -ml-1 flex items-center justify-center rounded-lg text-text-secondary hover:text-foreground hover:bg-surface-hover transition-colors cursor-pointer shrink-0"
          aria-label="Open navigation menu"
        >
          <Menu size={19} strokeWidth={1.8} />
        </button>

        <Link
          href="/dashboard"
          className="lg:hidden size-8.5 rounded-lg border border-border bg-card text-primary flex items-center justify-center shrink-0 overflow-hidden"
          aria-label={formattedSchoolName}
        >
          {(() => {
            const safeLogoUrl = sanitizeLogoUrl(schoolInfo?.logo_url);
            return safeLogoUrl && safeLogoUrl !== failedLogoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={safeLogoUrl}
                alt={formattedSchoolName}
                onError={() => setFailedLogoUrl(safeLogoUrl)}
                className="size-full object-contain p-0.5"
              />
            ) : (
              <GraduationCap size={17} strokeWidth={1.75} />
            );
          })()}
        </Link>

        <nav aria-label="Breadcrumb" className="min-w-0">
          <ol className="flex items-center gap-1.5 min-w-0 text-[13px]">
            {pathname && pathname !== "/dashboard" && (
              <li className="hidden sm:inline-flex items-center gap-1.5 shrink-0">
                <Link
                  href="/dashboard"
                  className="font-medium text-text-muted hover:text-foreground transition-colors truncate"
                >
                  Dashboard
                </Link>
                <ChevronRight
                  className="size-3.5 text-text-disabled shrink-0"
                  aria-hidden="true"
                />
              </li>
            )}
            {meta.category &&
              meta.category !== meta.title &&
              meta.category !== "Overview" &&
              meta.category !== "Dashboard" && (
                <li className="hidden sm:inline-flex items-center gap-1.5 shrink-0">
                  <span className="font-medium text-text-muted truncate">
                    {meta.category}
                  </span>
                  <ChevronRight
                    className="size-3.5 text-text-disabled shrink-0"
                    aria-hidden="true"
                  />
                </li>
              )}
            <li
              aria-current="page"
              data-heading="true"
              className="font-semibold text-foreground truncate min-w-0"
            >
              {meta.title}
            </li>
          </ol>
        </nav>
      </div>

      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 justify-end">
        <div className="hidden lg:block">
          <SearchTrigger />
        </div>
        <div className="lg:hidden">
          <MobileSearchTrigger />
        </div>
        <div className="hidden lg:inline-flex items-center gap-1.5 sm:gap-2">
          <HeaderThemeSwitch />
          <NotificationPopover
            initialNoticeCount={initialNoticeCount}
            initialNoticeIds={initialNoticeIds}
          />
          <UserDropdown onOpenShortcuts={() => setShortcutsOpen(true)} />
        </div>
      </div>
      {shortcutsOpen && (
        <KeyboardShortcutsDialog
          open={shortcutsOpen}
          onOpenChange={setShortcutsOpen}
        />
      )}
    </header>
  );
}
