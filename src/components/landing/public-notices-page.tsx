"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Bell, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ThemeToggleButton } from "@/components/layout/header";
import { INSTITUTION_DEFAULTS } from "@/config/terminology";
import { formatDhakaDate } from "@/lib/date-utils";
import type { PublicSchoolBranding } from "@/lib/supabase/public-branding";
import type { PublicNoticeItem } from "@/lib/supabase/public-notices";

interface PublicNoticesPageClientProps {
  branding: PublicSchoolBranding;
  notices: PublicNoticeItem[];
}

export function PublicNoticesPageClient({
  branding,
  notices,
}: PublicNoticesPageClientProps) {
  const [search, setSearch] = useState("");
  const [priorityFilter, setPriorityFilter] = useState("all");
  const [activeNotice, setActiveNotice] = useState<PublicNoticeItem | null>(null);

  const schoolName = branding.name?.trim() || INSTITUTION_DEFAULTS.name;

  const filteredNotices = useMemo(() => {
    const q = search.trim().toLowerCase();
    return notices.filter((n) => {
      if (priorityFilter !== "all" && n.priority !== priorityFilter) {
        return false;
      }
      if (!q) return true;
      return (
        n.title.toLowerCase().includes(q) ||
        n.content.toLowerCase().includes(q)
      );
    });
  }, [notices, search, priorityFilter]);

  return (
    <div className="min-h-dvh flex flex-col bg-background text-foreground">
      <header className="sticky top-0 z-30 border-b border-border bg-card">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3 min-w-0">
            <Button asChild variant="ghost" size="sm" className="gap-1.5 -ml-2 shrink-0">
              <Link href="/">
                <ArrowLeft className="size-4" />
                <span>Home</span>
              </Link>
            </Button>
            <div className="h-4 w-px bg-border shrink-0" />
            <span className="text-sm font-semibold text-foreground truncate">
              {schoolName}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <ThemeToggleButton />
            <Button asChild size="sm" variant="outline">
              <Link href="/portal/login">Guardian Portal</Link>
            </Button>
          </div>
        </div>
      </header>

      <main id="main-content" className="flex-1 mx-auto w-full max-w-5xl px-4 py-10 sm:px-6 lg:px-8 space-y-6">
        <div className="space-y-1.5">
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-foreground flex items-center gap-2.5">
            <Bell className="size-6 text-primary shrink-0" aria-hidden="true" />
            <span>Official Notice Board</span>
          </h1>
          <p className="text-sm text-text-muted">
            Public announcements and circulars published by {schoolName}.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1 min-w-0">
            <Search className="size-4 text-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search notices by title or details..."
              aria-label="Search notices"
              className="pl-9"
            />
          </div>
          <Select value={priorityFilter} onValueChange={setPriorityFilter}>
            <SelectTrigger className="w-full sm:w-44">
              <SelectValue placeholder="All Priorities" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Priorities</SelectItem>
              <SelectItem value="urgent">Urgent</SelectItem>
              <SelectItem value="high">High</SelectItem>
              <SelectItem value="normal">Normal</SelectItem>
              <SelectItem value="low">Low</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {filteredNotices.length > 0 ? (
          <div
            className={
              filteredNotices.length === 1
                ? "grid grid-cols-1 max-w-2xl"
                : "grid grid-cols-1 md:grid-cols-2 gap-4"
            }
          >
            {filteredNotices.map((notice) => (
              <article
                key={notice.id}
                className="rounded-xl border border-border bg-card shadow-xs hover:border-border-strong transition-colors"
              >
                <button
                  type="button"
                  onClick={() => setActiveNotice(notice)}
                  className="w-full h-full text-left p-5 space-y-2 rounded-xl cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <div className="flex items-start justify-between gap-3">
                    <h2 className="text-[15px] font-semibold text-foreground leading-snug">
                      {notice.title}
                    </h2>
                    {(notice.priority === "urgent" || notice.priority === "high") && (
                      <Badge variant="destructive" className="text-[10.5px] shrink-0">
                        {notice.priority === "urgent" ? "Urgent" : "Important"}
                      </Badge>
                    )}
                  </div>
                  <p className="text-[13px] text-text-secondary leading-relaxed line-clamp-3 whitespace-pre-line">
                    {notice.content}
                  </p>
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <span className="text-[11.5px] text-text-muted font-mono">
                      {formatDhakaDate(notice.created_at)}
                    </span>
                    <span className="text-[12px] font-medium text-[var(--link)]">
                      Read notice
                    </span>
                  </div>
                </button>
              </article>
            ))}
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-border bg-card/60 p-10 text-center space-y-2">
            <p className="text-sm font-medium text-foreground">No notices found</p>
            <p className="text-xs text-text-muted">
              {notices.length === 0
                ? "No public notices have been published yet."
                : "Try adjusting your search or priority filter."}
            </p>
          </div>
        )}

        <Dialog
          open={activeNotice !== null}
          onOpenChange={(open) => {
            if (!open) setActiveNotice(null);
          }}
        >
          <DialogContent className="max-w-xl">
            {activeNotice && (
              <>
                <DialogHeader className="pr-8">
                  <div className="flex items-center gap-2 flex-wrap mb-1">
                    <span className="text-xs font-mono text-text-muted">
                      {formatDhakaDate(activeNotice.created_at)}
                    </span>
                    {(activeNotice.priority === "urgent" || activeNotice.priority === "high") && (
                      <Badge variant="destructive" className="text-[10.5px]">
                        {activeNotice.priority === "urgent" ? "Urgent" : "Important"}
                      </Badge>
                    )}
                  </div>
                  <DialogTitle className="text-lg font-bold leading-snug">
                    {activeNotice.title}
                  </DialogTitle>
                </DialogHeader>
                <div className="text-sm text-text-secondary leading-relaxed whitespace-pre-line max-h-[60vh] overflow-y-auto py-2">
                  {activeNotice.content}
                </div>
              </>
            )}
          </DialogContent>
        </Dialog>
      </main>
    </div>
  );
}
