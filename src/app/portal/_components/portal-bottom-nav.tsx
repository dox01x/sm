"use client";

import { Bell, CreditCard, Home, User } from "lucide-react";
import { cn } from "@/lib/utils";
import type { PortalTabId } from "@/lib/portal/types";

export type PortalViewId = "home" | PortalTabId;

interface PortalBottomNavProps {
  activeView: PortalViewId;
  onSelectView: (view: PortalViewId) => void;
  onOpenProfile: () => void;
  hasDues?: boolean;
  noticeCount?: number;
}

export function PortalBottomNav({
  activeView,
  onSelectView,
  onOpenProfile,
  hasDues = false,
  noticeCount = 0,
}: PortalBottomNavProps) {
  const isHome = activeView === "home";
  const isFees = activeView === "dues";
  const isNotices = activeView === "notices";

  return (
    <nav
      aria-label="Portal Mobile Navigation"
      className="fixed bottom-0 left-0 right-0 z-30 bg-card border-t border-border pb-[env(safe-area-inset-bottom)] lg:hidden"
    >
      <div className="grid grid-cols-4 items-center h-[64px] px-2 gap-1 max-w-lg mx-auto">
        {/* 1. Home */}
        <button
          type="button"
          aria-current={isHome ? "page" : undefined}
          onClick={() => onSelectView("home")}
          className={cn(
            "flex flex-col items-center justify-center min-h-[48px] rounded-xl transition-colors cursor-pointer select-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
            isHome
              ? "text-primary font-semibold"
              : "text-text-secondary hover:text-foreground font-medium"
          )}
        >
          <Home size={20} strokeWidth={isHome ? 2.1 : 1.75} aria-hidden="true" />
          <span className="mt-1 text-xs leading-none">Home</span>
        </button>

        {/* 2. Highlighted Center Primary Action (Pay fees) */}
        <button
          type="button"
          aria-current={isFees ? "page" : undefined}
          onClick={() => onSelectView("dues")}
          className="relative flex flex-col items-center justify-center min-h-[48px] px-2 py-1 rounded-xl bg-primary text-primary-foreground hover:bg-primary-hover font-semibold transition-colors cursor-pointer select-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
        >
          <CreditCard size={19} strokeWidth={2} aria-hidden="true" />
          <span className="mt-1 text-xs leading-none whitespace-nowrap">
            {hasDues ? "Pay fees" : "Fees"}
          </span>
        </button>

        {/* 3. Notices */}
        <button
          type="button"
          aria-current={isNotices ? "page" : undefined}
          onClick={() => onSelectView("notices")}
          className={cn(
            "relative flex flex-col items-center justify-center min-h-[48px] rounded-xl transition-colors cursor-pointer select-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
            isNotices
              ? "text-primary font-semibold"
              : "text-text-secondary hover:text-foreground font-medium"
          )}
        >
          <span className="relative">
            <Bell
              size={20}
              strokeWidth={isNotices ? 2.1 : 1.75}
              aria-hidden="true"
            />
            {noticeCount > 0 && (
              <span
                aria-hidden="true"
                className="absolute -top-1.5 -right-2 min-w-5 h-5 px-1 inline-flex items-center justify-center rounded-full bg-primary text-primary-foreground text-xs font-semibold leading-none tabular-nums"
              >
                {noticeCount > 9 ? "9+" : noticeCount}
              </span>
            )}
          </span>
          <span className="mt-1 text-xs leading-none">Notices</span>
        </button>

        {/* 4. Profile */}
        <button
          type="button"
          onClick={onOpenProfile}
          className="flex flex-col items-center justify-center min-h-[48px] rounded-xl text-text-secondary hover:text-foreground font-medium transition-colors cursor-pointer select-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
        >
          <User size={20} strokeWidth={1.75} aria-hidden="true" />
          <span className="mt-1 text-xs leading-none">Profile</span>
        </button>
      </div>
    </nav>
  );
}
