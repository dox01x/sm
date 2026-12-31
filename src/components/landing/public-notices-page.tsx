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
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { PublicFooter, PublicHeader } from "@/components/layout/public-shell";
import { landingDisplay } from "@/components/landing/landing-fonts";
import { GW_WRAP } from "@/components/landing/gateway-chrome";
import { INSTITUTION_DEFAULTS } from "@/config/terminology";
import { cn, formatInstitutionName, hasBengaliScript } from "@/lib/utils";
import { formatDhakaDate } from "@/lib/date-utils";
import type { PublicSchoolBranding } from "@/lib/supabase/public-branding";
import type { PublicNoticeItem } from "@/lib/supabase/public-notices";

interface PublicNoticesPageClientProps {
  branding: PublicSchoolBranding;
  notices: PublicNoticeItem[];
  isStaffSignedIn?: boolean;
}

export function PublicNoticesPageClient({
  branding,
  notices,
  isStaffSignedIn = false,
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
    <div
      className={cn(
        landingDisplay.variable,
        "gw min-h-dvh flex flex-col bg-background text-foreground"
      )}
    >
      <PublicHeader branding={branding} isStaffSignedIn={isStaffSignedIn} />

      <main
        id="main-content"
        tabIndex={-1}
        className={cn(GW_WRAP, "flex-1 py-10 sm:py-16 space-y-8 scroll-mt-20 outline-none")}
      >
        <header className="pb-6 border-b border-border space-y-2">
          <h1 className="gw-display text-[clamp(2rem,3.5vw,2.75rem)] font-normal text-foreground leading-[1.12]">
            Notice board
          </h1>
          <p className="text-[16px] text-text-secondary leading-[1.6] max-w-[60ch]">
            Announcements and exam updates from {schoolName}.
          </p>
        </header>

        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1 min-w-0">
            <Search
              className="size-4 text-text-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <Input
              id="notices-search"
              name="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search notices..."
              aria-label="Search notices"
              className={cn("pl-10 h-12 text-[16px] sm:text-[15px]", hasBengaliScript(search) && "font-bengali")}
            />
          </div>
          <Select name="priority" value={priorityFilter} onValueChange={setPriorityFilter}>
            <SelectTrigger
              id="notices-priority"
              aria-label="Filter by priority"
              className="w-full sm:w-48 h-12 text-[15px]"
            >
              <SelectValue placeholder="All priorities" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All priorities</SelectItem>
              <SelectItem value="urgent">Urgent</SelectItem>
              <SelectItem value="high">Important</SelectItem>
              <SelectItem value="normal">Normal</SelectItem>
              <SelectItem value="low">General</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="border-t border-border divide-y divide-border">
          {filteredNotices.length > 0 ? (
            filteredNotices.map((notice) => {
              const isHighPriority =
                notice.priority === "urgent" || notice.priority === "high";
              return (
                <article key={notice.id}>
                  <button
                    type="button"
                    onClick={() => setActiveNotice(notice)}
                    className="group w-full text-left py-6 px-3 -mx-3 rounded-lg hover:bg-surface-hover transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-ring"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 sm:gap-8">
                      <div className="min-w-0 flex-1 space-y-2">
                        <div className="flex items-center gap-2.5 flex-wrap">
                          <h2
                            lang={hasBengaliScript(notice.title) ? "bn" : undefined}
                            className={cn(
                              "text-[18px] font-medium text-foreground group-hover:text-primary transition-colors leading-snug",
                              hasBengaliScript(notice.title) && "font-bengali"
                            )}
                          >
                            {notice.title}
                          </h2>
                          {isHighPriority && (
                            <Badge variant="destructive" withIcon>
                              {notice.priority === "urgent" ? "Urgent" : "Important"}
                            </Badge>
                          )}
                        </div>
                        <p
                          lang={hasBengaliScript(notice.content) ? "bn" : undefined}
                          className={cn(
                            "text-[16px] text-text-secondary leading-[1.6] line-clamp-3 max-w-[68ch] whitespace-pre-line",
                            hasBengaliScript(notice.content) && "font-bengali"
                          )}
                        >
                          {notice.content}
                        </p>
                      </div>
                      <div className="flex items-center justify-between sm:justify-end gap-2.5 shrink-0 sm:self-center">
                        <span className="text-[14px] text-text-muted tabular-nums whitespace-nowrap">
                          {formatDhakaDate(notice.created_at)}
                        </span>
                        <ChevronRight
                          className="size-4.5 text-text-muted group-hover:text-primary group-hover:translate-x-0.5 transition-[transform,color]"
                          aria-hidden="true"
                        />
                      </div>
                    </div>
                  </button>
                </article>
              );
            })
          ) : (
            <div className="py-12 space-y-2">
              <p className="text-[18px] font-medium text-foreground">
                {notices.length === 0
                  ? "No public notices posted yet"
                  : "No matching notices"}
              </p>
              <p className="text-[16px] text-text-secondary max-w-[56ch]">
                {notices.length === 0
                  ? `New notices from ${schoolName} will show here.`
                  : "Try another word or clear filters."}
              </p>
              {hasFilters && (
                <div className="pt-3">
                  <Button
                    type="button"
                    variant="outline"
                    size="default"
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
          <DialogContent className="sm:max-w-xl">
            {activeNotice && (
              <>
                <DialogHeader className="pr-8">
                  <div className="flex items-center gap-2.5 flex-wrap mb-1.5">
                    <span className="text-[13px] text-text-muted tabular-nums">
                      {formatDhakaDate(activeNotice.created_at)}
                    </span>
                    {(activeNotice.priority === "urgent" ||
                      activeNotice.priority === "high") && (
                      <Badge variant="destructive" withIcon>
                        {activeNotice.priority === "urgent" ? "Urgent" : "Important"}
                      </Badge>
                    )}
                  </div>
                  <DialogTitle
                    lang={hasBengaliScript(activeNotice.title) ? "bn" : undefined}
                    className={cn(
                      "font-display text-[22px] font-medium leading-snug",
                      hasBengaliScript(activeNotice.title) && "font-bengali"
                    )}
                  >
                    {activeNotice.title}
                  </DialogTitle>
                  <DialogDescription className="sr-only">
                    Full text of the selected public notice.
                  </DialogDescription>
                </DialogHeader>
                <div
                  lang={hasBengaliScript(activeNotice.content) ? "bn" : undefined}
                  className={cn(
                    "text-[16px] text-text-secondary leading-[1.65] whitespace-pre-line max-h-[60vh] overflow-y-auto py-2",
                    hasBengaliScript(activeNotice.content) && "font-bengali"
                  )}
                >
                  {activeNotice.content}
                </div>
              </>
            )}
          </DialogContent>
        </Dialog>
      </main>

      <PublicFooter branding={branding} isStaffSignedIn={isStaffSignedIn} />
    </div>
  );
}
