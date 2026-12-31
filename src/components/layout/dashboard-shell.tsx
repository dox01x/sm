"use client";

import { Sidebar, type SidebarSchoolInfo } from "@/components/layout/sidebar";
import { Header } from "@/components/layout/header";
import { CommandPalette } from "@/components/layout/command-palette";
import { MobileBottomNav } from "@/components/layout/mobile-bottom-nav";
import { PageTransition } from "@/components/motion";

interface DashboardShellProps {
  children: React.ReactNode;
  schoolInfo: SidebarSchoolInfo;
  noticeCount?: number;
  noticeIds?: string[];
}

export function DashboardShell({
  children,
  schoolInfo,
  noticeCount,
  noticeIds,
}: DashboardShellProps) {
  return (
    <div className="flex min-h-dvh bg-sidebar text-foreground">
      <Sidebar schoolInfo={schoolInfo} />
      <div className="flex-1 flex flex-col min-w-0">
        <div className="flex-1 flex flex-col min-w-0 bg-background lg:border-l lg:border-border overflow-x-clip">
          <Header
            initialNoticeCount={noticeCount}
            initialNoticeIds={noticeIds}
            schoolInfo={schoolInfo}
          />
          <main id="main-content" className="flex-1 flex flex-col min-w-0">
            <div className="flex-1 flex flex-col min-w-0 pb-[calc(5.25rem+env(safe-area-inset-bottom))] lg:pb-10">
              <PageTransition className="px-4 py-5 sm:px-6 lg:px-8 max-w-[1440px] w-full mx-auto flex-1">
                {children}
              </PageTransition>
            </div>
          </main>
        </div>
        <MobileBottomNav />
        <CommandPalette />
      </div>
    </div>
  );
}
