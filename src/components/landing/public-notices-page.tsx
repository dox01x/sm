"use client";

import { useMemo, useState } from "react";
import { ChevronRight, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
import { PublicFooter, PublicHeader } from "@/components/layout/public-shell";
import { INSTITUTION_DEFAULTS } from "@/config/terminology";
import { formatInstitutionName } from "@/lib/utils";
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

  const schoolName = formatInstitutionName(branding.name, INSTITUTION_DEFAULTS.name);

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

  const hasFilters = Boolean(search.trim() || priorityFilter !== "all");

  return (
    <div className="min-h-dvh flex flex-col bg-background text-foreground">
      <PublicHeader branding={branding} />

      <main
        id="main-content"
        className="flex-1 mx-auto w-full max-w-4xl px-4 py-8 sm:px-6 sm:py-12 lg:px-8 space-y-6"
      >
        <header className="pb-5 border-b border-border space-y-1.5">
          <h1 className="text-2xl sm:text-[1.75rem] font-semibold tracking-[-0.025em] text-foreground leading-tight">
            Official Notice Board
          </h1>
          <p className="text-[14.5px] text-text-secondary leading-relaxed">
            Public announcements, exam circulars, and updates published by {schoolName}.
          </p>
        </header>

        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1 min-w-0">
            <Search
              className="size-4 text-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search notices by title or keyword..."
              aria-label="Search notices"
              className="pl-9 h-10 sm:h-9.5"
            />
          </div>
          <Select value={priorityFilter} onValueChange={setPriorityFilter}>
            <SelectTrigger className="w-full sm:w-44 h-10 sm:h-9.5 bg-card">
              <SelectValue placeholder="All Priorities" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Priorities</SelectItem>
              <SelectItem value="urgent">Urgent</SelectItem>
              <SelectItem value="high">Important</SelectItem>
              <SelectItem value="normal">Normal</SelectItem>
              <SelectItem value="low">General</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="rounded-xl border border-border bg-card shadow-[var(--shadow-card)] overflow-hidden divide-y divide-border">
          {filteredNotices.length > 0 ? (
            filteredNotices.map((notice) => {
              const isHighPriority =
                notice.priority === "urgent" || notice.priority === "high";
              return (
                <article key={notice.id}>
                  <button
                    type="button"
                    onClick={() => setActiveNotice(notice)}
                    className="group w-full text-left px-5 py-4 sm:px-6 sm:py-5 hover:bg-surface-hover transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h2 className="text-[15.5px] font-semibold text-foreground group-hover:text-primary transition-colors leading-snug">
                            {notice.title}
                          </h2>
                          {isHighPriority && (
                            <Badge variant="destructive" className="h-5 px-2 text-[10.5px]">
                              {notice.priority === "urgent" ? "Urgent" : "Important"}
                            </Badge>
                          )}
                        </div>
                        <p className="text-[13.5px] text-text-secondary leading-relaxed line-clamp-3 whitespace-pre-line">
                          {notice.content}
                        </p>
                      </div>
                      <div className="flex flex-col items-end gap-1.5 shrink-0 pt-0.5">
                        <span className="text-[12px] text-text-muted tabular-nums whitespace-nowrap">
                          {formatDhakaDate(notice.created_at)}
                        </span>
                        <ChevronRight
                          className="size-4 text-text-disabled group-hover:text-primary transition-colors"
                          aria-hidden="true"
                        />
                      </div>
                    </div>
                  </button>
                </article>
              );
            })
          ) : (
            <div className="px-6 py-10 text-center space-y-2">
              <p className="text-[14.5px] font-medium text-foreground">
                {notices.length === 0
                  ? "No public notices posted yet"
                  : "No matching notices"}
              </p>
              <p className="text-[13.5px] text-text-muted max-w-md mx-auto">
                {notices.length === 0
                  ? `Official announcements and circulars published by ${schoolName} will appear here.`
                  : "Try a different keyword or reset the priority filter."}
              </p>
              {hasFilters && (
                <div className="pt-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setSearch("");
                      setPriorityFilter("all");
                    }}
                  >
                    Clear filters
                  </Button>
                </div>
              )}
            </div>
          )}
        </div>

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
                    <span className="text-xs text-text-muted tabular-nums">
                      {formatDhakaDate(activeNotice.created_at)}
                    </span>
                    {(activeNotice.priority === "urgent" ||
                      activeNotice.priority === "high") && (
                      <Badge variant="destructive" className="h-5 px-2 text-[10.5px]">
                        {activeNotice.priority === "urgent" ? "Urgent" : "Important"}
                      </Badge>
                    )}
                  </div>
                  <DialogTitle className="text-lg font-semibold leading-snug">
                    {activeNotice.title}
                  </DialogTitle>
                </DialogHeader>
                <div className="text-[14.5px] text-text-secondary leading-relaxed whitespace-pre-line max-h-[60vh] overflow-y-auto py-2">
                  {activeNotice.content}
                </div>
              </>
            )}
          </DialogContent>
        </Dialog>
      </main>

      <PublicFooter branding={branding} />
    </div>
  );
}
