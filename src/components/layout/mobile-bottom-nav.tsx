"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { LucideIcon } from "lucide-react";
import {
  Bell,
  CalendarCheck,
  ClipboardList,
  Home,
  KeyRound,
  LogOut,
  Monitor,
  Moon,
  PenLine,
  Receipt,
  Settings,
  ShieldCheck,
  Sun,
  User,
  X,
} from "lucide-react";
import { useTheme } from "next-themes";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { formatDhakaDate } from "@/lib/date-utils";
import { useUserRole } from "@/lib/hooks/use-user-role";
import { isNavItemVisible, ROLE_LABELS_EN, type UserRole } from "@/lib/rbac";
import { createClient } from "@/lib/supabase/client";
import { SlideDrawer } from "@/components/motion/slide-drawer";

interface PrimaryRoleAction {
  label: string;
  href: string;
  icon: LucideIcon;
}

interface MobileNoticeRow {
  id: string;
  title: string;
  content: string | null;
  priority: string | null;
  created_at: string;
}

function getPrimaryActionForRole(role: UserRole): PrimaryRoleAction {
  switch (role) {
    case "super_admin":
    case "admin":
    case "accountant":
      return {
        label: "Collect Fee",
        href: "/finance/tuition/collect",
        icon: Receipt,
      };
    case "class_teacher":
      return {
        label: "Attendance",
        href: "/attendance",
        icon: CalendarCheck,
      };
    case "subject_teacher":
      return {
        label: "Marks",
        href: "/marks",
        icon: PenLine,
      };
    case "exam_controller":
      return {
        label: "Exams",
        href: "/exams",
        icon: ClipboardList,
      };
  }
}

const THEME_OPTIONS = [
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
  { value: "system", label: "System", icon: Monitor },
] as const;

export function MobileBottomNav() {
  const pathname = usePathname();
  const router = useRouter();
  const { role, fullName, email, loading } = useUserRole();
  const { theme, setTheme } = useTheme();
  const supabase = useMemo(() => createClient(), []);
  const queryClient = useQueryClient();

  const [profileOpen, setProfileOpen] = useState(false);
  const [noticesOpen, setNoticesOpen] = useState(false);
  const [notices, setNotices] = useState<MobileNoticeRow[]>([]);
  const [noticesLoading, setNoticesLoading] = useState(false);
  const [noticesError, setNoticesError] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    if ((!profileOpen && !noticesOpen) || typeof window === "undefined") return;
    const mq = window.matchMedia("(min-width: 1024px)");
    const onChange = (e: MediaQueryListEvent) => {
      if (e.matches) {
        setProfileOpen(false);
        setNoticesOpen(false);
      }
    };
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [profileOpen, noticesOpen]);

  const openNoticesSheet = useCallback(async () => {
    setNoticesOpen(true);
    setNoticesLoading(true);
    setNoticesError(null);
    try {
      const { data, error } = await supabase
        .from("notices")
        .select("id, title, content, priority, created_at")
        .eq("is_published", true)
        .order("created_at", { ascending: false })
        .limit(10);
      if (error) {
        setNoticesError("Could not load school notices. Please try again.");
        setNotices([]);
        return;
      }
      setNotices((data as MobileNoticeRow[] | null) ?? []);
    } catch {
      setNoticesError("Could not load school notices. Please try again.");
      setNotices([]);
    } finally {
      setNoticesLoading(false);
    }
  }, [supabase]);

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
      setProfileOpen(false);
      toast.success("Signed out successfully");
      router.push("/login");
      router.refresh();
    } catch {
      toast.error("Network error while signing out.");
      setSigningOut(false);
    }
  }, [signingOut, supabase, queryClient, router]);

  if (loading || !role) return null;

  const primaryAction = getPrimaryActionForRole(role);
  const PrimaryIcon = primaryAction.icon;
  const canOpenNoticeRoute = isNavItemVisible(role, "/administration/notice");
  const canOpenSettings = isNavItemVisible(role, "/settings");

  const isHomeActive = pathname === "/dashboard";
  const isPrimaryActive =
    pathname === primaryAction.href ||
    Boolean(pathname?.startsWith(`${primaryAction.href}/`));
  const isNoticesActive =
    canOpenNoticeRoute &&
    (pathname === "/administration/notice" ||
      Boolean(pathname?.startsWith("/administration/notice/")));

  const displayName = fullName || email?.split("@")[0] || "Account";
  const roleLabel = ROLE_LABELS_EN[role];

  return (
    <>
      <nav
        aria-label="Mobile Navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-card text-card-foreground border-t border-border pb-[env(safe-area-inset-bottom)]"
      >
        <div className="grid grid-cols-4 items-center h-[64px] px-2 gap-1 max-w-lg mx-auto">
          {/* 1. Home */}
          <Link
            href="/dashboard"
            prefetch={false}
            aria-current={isHomeActive ? "page" : undefined}
            className={cn(
              "ux-pressable flex flex-col items-center justify-center min-h-[48px] rounded-xl select-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
              isHomeActive
                ? "text-primary font-semibold"
                : "text-text-secondary hover:text-foreground font-medium"
            )}
          >
            <Home
              size={20}
              strokeWidth={isHomeActive ? 2.1 : 1.75}
              aria-hidden="true"
            />
            <span className="mt-1 text-[12px] leading-none">Home</span>
          </Link>

          {/* 2. Highlighted Primary Role Action */}
          <Link
            href={primaryAction.href}
            prefetch={false}
            aria-current={isPrimaryActive ? "page" : undefined}
            className={cn(
              "ux-pressable flex flex-col items-center justify-center min-h-[48px] px-2 py-1 rounded-xl select-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
              "bg-primary text-primary-foreground hover:bg-primary-hover font-semibold"
            )}
          >
            <PrimaryIcon size={19} strokeWidth={2} aria-hidden="true" />
            <span className="mt-1 text-[12px] leading-none truncate max-w-full">
              {primaryAction.label}
            </span>
          </Link>

          {/* 3. Notices (Route if authorized, read-only sheet otherwise) */}
          {canOpenNoticeRoute ? (
            <Link
              href="/administration/notice"
              prefetch={false}
              aria-current={isNoticesActive ? "page" : undefined}
              className={cn(
                "ux-pressable flex flex-col items-center justify-center min-h-[48px] rounded-xl select-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
                isNoticesActive
                  ? "text-primary font-semibold"
                  : "text-text-secondary hover:text-foreground font-medium"
              )}
            >
              <Bell
                size={20}
                strokeWidth={isNoticesActive ? 2.1 : 1.75}
                aria-hidden="true"
              />
              <span className="mt-1 text-[12px] leading-none">Notices</span>
            </Link>
          ) : (
            <button
              type="button"
              onClick={() => void openNoticesSheet()}
              aria-expanded={noticesOpen}
              className={cn(
                "ux-pressable flex flex-col items-center justify-center min-h-[48px] rounded-xl select-none cursor-pointer focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
                noticesOpen
                  ? "text-primary font-semibold"
                  : "text-text-secondary hover:text-foreground font-medium"
              )}
            >
              <Bell
                size={20}
                strokeWidth={noticesOpen ? 2.1 : 1.75}
                aria-hidden="true"
              />
              <span className="mt-1 text-[12px] leading-none">Notices</span>
            </button>
          )}

          {/* 4. Profile */}
          <button
            type="button"
            onClick={() => setProfileOpen(true)}
            aria-expanded={profileOpen}
            className={cn(
              "ux-pressable flex flex-col items-center justify-center min-h-[48px] rounded-xl select-none cursor-pointer focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
              profileOpen
                ? "text-primary font-semibold"
                : "text-text-secondary hover:text-foreground font-medium"
            )}
          >
            <User
              size={20}
              strokeWidth={profileOpen ? 2.1 : 1.75}
              aria-hidden="true"
            />
            <span className="mt-1 text-[12px] leading-none">Profile</span>
          </button>
        </div>
      </nav>

      {/* Read-only Notices Drawer for roles without Notice Board route */}
      <SlideDrawer
        open={noticesOpen}
        onOpenChange={setNoticesOpen}
        side="bottom"
        ariaLabel="School notices"
        backdropClassName="lg:hidden"
        className="lg:hidden rounded-t-2xl px-4 pt-3 pb-[calc(1.25rem+env(safe-area-inset-bottom))] max-h-[80dvh] flex flex-col"
      >
        <div className="flex items-center justify-between pb-3 border-b border-border">
          <h2 className="text-[15px] font-semibold text-foreground">
            School Notices
          </h2>
          <button
            type="button"
            onClick={() => setNoticesOpen(false)}
            aria-label="Close notices"
            className="size-9 inline-flex items-center justify-center rounded-lg text-text-secondary hover:bg-surface-hover cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>
        <div className="overflow-y-auto divide-y divide-border mt-1">
          {noticesLoading ? (
            <p className="py-8 text-center text-sm text-text-muted">
              Loading notices...
            </p>
          ) : noticesError ? (
            <div role="alert" className="py-6 text-center space-y-2.5">
              <p className="text-sm text-[var(--danger-text)]">{noticesError}</p>
              <button
                type="button"
                onClick={() => void openNoticesSheet()}
                className="inline-flex items-center justify-center rounded-lg border border-border bg-card px-3.5 py-2 text-xs font-medium text-foreground hover:bg-surface-hover transition-colors cursor-pointer"
              >
                Retry
              </button>
            </div>
          ) : notices.length === 0 ? (
            <p className="py-8 text-center text-sm text-text-muted">
              No active school notices.
            </p>
          ) : (
            notices.map((n) => (
              <div key={n.id} className="py-3 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-foreground">
                    {n.title}
                  </p>
                  <span className="text-xs text-text-muted shrink-0 tabular-nums">
                    {formatDhakaDate(n.created_at)}
                  </span>
                </div>
                {n.content && (
                  <p className="text-xs text-text-secondary line-clamp-2">
                    {n.content}
                  </p>
                )}
              </div>
            ))
          )}
        </div>
      </SlideDrawer>

      {/* Profile & Account Drawer */}
      <SlideDrawer
        open={profileOpen}
        onOpenChange={setProfileOpen}
        side="bottom"
        ariaLabel="Account and preferences"
        backdropClassName="lg:hidden"
        className="lg:hidden rounded-t-2xl px-4 pt-3 pb-[calc(1.25rem+env(safe-area-inset-bottom))]"
      >
        <div className="flex items-center justify-between pb-3 border-b border-border">
          <div className="flex items-center gap-3 min-w-0">
            <span className="size-10 rounded-full bg-[var(--accent)] text-[var(--accent-foreground)] font-semibold text-base flex items-center justify-center shrink-0">
              {displayName.charAt(0).toUpperCase()}
            </span>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-foreground truncate">
                {displayName}
              </p>
              <p className="text-xs text-text-muted inline-flex items-center gap-1">
                <ShieldCheck size={12.5} aria-hidden="true" />
                {roleLabel}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setProfileOpen(false)}
            aria-label="Close profile menu"
            className="size-9 inline-flex items-center justify-center rounded-lg text-text-secondary hover:bg-surface-hover cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        <div className="py-3 space-y-3">
          <div>
            <p className="text-xs font-medium text-text-muted mb-1.5">
              Appearance
            </p>
            <div
              role="radiogroup"
              aria-label="Theme mode"
              className="grid grid-cols-3 gap-1 rounded-xl border border-border bg-surface-sunken p-1"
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
                      "flex items-center justify-center gap-1.5 min-h-[40px] rounded-lg text-xs transition-colors cursor-pointer",
                      active
                        ? "bg-primary text-primary-foreground font-semibold"
                        : "text-text-secondary hover:text-foreground font-medium"
                    )}
                  >
                    <Icon size={14} aria-hidden="true" />
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1">
            {canOpenSettings && (
              <Link
                href="/settings"
                onClick={() => setProfileOpen(false)}
                className="flex items-center gap-3 px-3 min-h-[44px] rounded-xl text-sm font-medium text-foreground hover:bg-surface-hover transition-colors"
              >
                <Settings size={17} className="text-text-muted" aria-hidden="true" />
                <span>Settings</span>
              </Link>
            )}
            <Link
              href="/reset-password"
              onClick={() => setProfileOpen(false)}
              className="flex items-center gap-3 px-3 min-h-[44px] rounded-xl text-sm font-medium text-foreground hover:bg-surface-hover transition-colors"
            >
              <KeyRound size={17} className="text-text-muted" aria-hidden="true" />
              <span>Change Password</span>
            </Link>
            <button
              type="button"
              onClick={() => void handleSignOut()}
              disabled={signingOut}
              className="w-full flex items-center gap-3 px-3 min-h-[44px] rounded-xl text-sm font-medium text-[var(--danger-text)] hover:bg-[var(--danger-bg)] transition-colors cursor-pointer"
            >
              <LogOut size={17} aria-hidden="true" />
              <span>{signingOut ? "Signing out..." : "Sign out"}</span>
            </button>
          </div>
        </div>
      </SlideDrawer>
    </>
  );
}
