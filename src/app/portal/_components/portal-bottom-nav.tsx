"use client";

import { useState } from "react";
import {
  Award,
  Bell,
  BookOpen,
  Calendar,
  Clock,
  CreditCard,
  MoreHorizontal,
  TrendingUp,
  User,
} from "lucide-react";
import { m, useReducedMotion } from "framer-motion";
import { SlideDrawer } from "@/components/motion/slide-drawer";
import { SPRING_GENTLE } from "@/components/motion/tokens";
import { cn } from "@/lib/utils";
import type { PortalTabId } from "@/lib/portal/types";

interface PortalBottomNavProps {
  activeTab: PortalTabId;
  onSelectTab: (tab: PortalTabId) => void;
  onOpenProfile: () => void;
  hasDues?: boolean;
  noticeCount?: number;
}

const PRIMARY_TABS: Array<{
  id: PortalTabId;
  label: string;
  icon: typeof CreditCard;
}> = [
  { id: "dues", label: "Fees", icon: CreditCard },
  { id: "results", label: "Results", icon: Award },
  { id: "attendance", label: "Attendance", icon: Calendar },
  { id: "class_routine", label: "Routine", icon: Clock },
];

const MORE_TABS: Array<{
  id: PortalTabId;
  label: string;
  description: string;
  icon: typeof Bell;
}> = [
  {
    id: "notices",
    label: "Notices",
    description: "School updates",
    icon: Bell,
  },
  {
    id: "performance",
    label: "Performance",
    description: "GPA and subject marks",
    icon: TrendingUp,
  },
  {
    id: "exam_routine",
    label: "Exams & admit",
    description: "Exam dates and admit card",
    icon: BookOpen,
  },
];

export function PortalBottomNav({
  activeTab,
  onSelectTab,
  onOpenProfile,
  hasDues = false,
  noticeCount = 0,
}: PortalBottomNavProps) {
  const [moreOpen, setMoreOpen] = useState(false);
  const prefersReducedMotion = useReducedMotion();

  const isMoreActive =
    activeTab === "notices" ||
    activeTab === "performance" ||
    activeTab === "exam_routine";

  return (
    <>
      <nav
        aria-label="Portal Mobile Navigation"
        className="fixed bottom-0 left-0 right-0 z-30 bg-card border-t border-border pb-[env(safe-area-inset-bottom)] sm:hidden"
      >
        <div className="flex items-center justify-around h-16 px-1">
          {PRIMARY_TABS.map((item) => {
            const Icon = item.icon;
            const isActiveTab = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={cn(
                  "relative flex flex-col items-center justify-center flex-1 h-full min-h-[48px] py-1 text-[13px] font-medium transition-colors cursor-pointer select-none",
                  isActiveTab ? "text-primary font-semibold" : "text-text-secondary"
                )}
              >
                {isActiveTab &&
                  (prefersReducedMotion ? (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-1.5 inset-y-1.5 rounded-[var(--r-md)] bg-[var(--primary-tint)]"
                    />
                  ) : (
                    <m.span
                      layoutId="portal-bottom-nav-pill"
                      transition={SPRING_GENTLE}
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-1.5 inset-y-1.5 rounded-[var(--r-md)] bg-[var(--primary-tint)]"
                    />
                  ))}
                <span className="relative z-10 mb-1">
                  <Icon
                    className="size-5"
                    strokeWidth={isActiveTab ? 2 : 1.7}
                  />
                  {item.id === "dues" && hasDues && (
                    <span
                      aria-label="Outstanding dues"
                      className="absolute -top-0.5 -right-1 size-2 rounded-full bg-warning ring-2 ring-card"
                    />
                  )}
                </span>
                <span className="relative z-10 leading-none">{item.label}</span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => setMoreOpen(true)}
            className={cn(
              "relative flex flex-col items-center justify-center flex-1 h-full min-h-[48px] py-1 text-[13px] font-medium transition-colors cursor-pointer select-none",
              isMoreActive ? "text-primary font-semibold" : "text-text-secondary"
            )}
          >
            <span className="relative z-10 mb-1">
              <MoreHorizontal className="size-5" strokeWidth={1.75} />
              {noticeCount > 0 && (
                <>
                  <span
                    aria-hidden="true"
                    className="absolute -top-0.5 -right-1 size-2 rounded-full bg-primary ring-2 ring-card"
                  />
                  <span className="sr-only">{noticeCount} unread notices</span>
                </>
              )}
            </span>
            <span className="relative z-10 leading-none">More</span>
          </button>
        </div>
      </nav>

      <SlideDrawer
        open={moreOpen}
        onOpenChange={setMoreOpen}
        side="bottom"
        ariaLabel="More portal options"
        className="rounded-t-xl px-4 pt-2 pb-[calc(1.25rem+env(safe-area-inset-bottom))]"
      >
        <div
          className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-border-strong"
          aria-hidden="true"
        />
        <p className="text-xs font-semibold text-text-muted px-2 mb-2">
          More Sections
        </p>
        <div className="space-y-1.5">
          {MORE_TABS.map((item) => {
            const Icon = item.icon;
            const selected = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectTab(item.id);
                  setMoreOpen(false);
                }}
                className={cn(
                  "w-full flex items-center gap-3 rounded-xl px-3 py-3 text-left transition-colors cursor-pointer",
                  selected
                    ? "bg-[var(--primary-tint)] text-primary"
                    : "hover:bg-surface-hover text-foreground"
                )}
              >
                <span className="size-9 rounded-lg bg-surface-sunken flex items-center justify-center shrink-0">
                  <Icon className="size-4.5" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold leading-tight flex items-center gap-2">
                    <span>{item.label}</span>
                    {item.id === "notices" && noticeCount > 0 && (
                      <span className="rounded-full bg-primary px-1.5 py-0.5 text-[13px] font-semibold text-primary-foreground tabular-nums">
                        {noticeCount}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-text-muted mt-0.5 truncate">
                    {item.description}
                  </p>
                </div>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => {
              setMoreOpen(false);
              onOpenProfile();
            }}
            className="w-full flex items-center gap-3 rounded-xl px-3 py-3 text-left hover:bg-surface-hover text-foreground transition-colors cursor-pointer"
          >
            <span className="size-9 rounded-lg bg-surface-sunken flex items-center justify-center shrink-0">
              <User className="size-4.5" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-semibold leading-tight">
                Student Profile &amp; Guardian Info
              </div>
              <p className="text-xs text-text-muted mt-0.5">
                View admission details and contact record
              </p>
            </div>
          </button>
        </div>
      </SlideDrawer>
    </>
  );
}
