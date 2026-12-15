"use client";

import { useMemo, useState } from "react";
import { Bell, Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { formatDhakaDate } from "@/lib/date-utils";
import { cn, hasBengaliScript } from "@/lib/utils";
import type { PortalNotice } from "@/lib/portal/types";

interface PortalNoticesTabProps {
  notices: PortalNotice[];
}

/**
 * Searchable institutional announcement feed with urgency filtering.
 */
export function PortalNoticesTab({ notices }: PortalNoticesTabProps) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<"all" | "urgent" | "normal">("all");

  const filteredNotices = useMemo(() => {
    const query = search.trim().toLowerCase();
    return notices.filter((n) => {
      const matchesSearch =
        query === "" ||
        n.title.toLowerCase().includes(query) ||
        n.content.toLowerCase().includes(query);
      const isUrgent = n.priority === "urgent" || n.priority === "high";
      const matchesFilter =
        filter === "all" ||
        (filter === "urgent" && isUrgent) ||
        (filter === "normal" && !isUrgent);
      return matchesSearch && matchesFilter;
    });
  }, [notices, search, filter]);

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="size-4 text-text-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
          <Input
            placeholder="Search announcements..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className={cn("pl-10", hasBengaliScript(search) && "font-bengali")}
          />
        </div>

        <div className="flex items-center gap-1.5">
          {(["all", "urgent", "normal"] as const).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              className={`h-11 px-4 rounded-lg text-xs font-medium capitalize cursor-pointer transition-colors ${
                filter === f
                  ? "bg-primary text-primary-foreground"
                  : "bg-card text-text-secondary border border-border-strong/70 hover:bg-surface-hover"
              }`}
            >
              {f}
            </button>
          ))}
        </div>
      </div>

      {filteredNotices.length === 0 ? (
        <EmptyState
          icons={[Bell]}
          title="No announcements match your filter"
          description="Try clearing the search query or switching to All notices."
          action={
            search || filter !== "all"
              ? {
                  label: "Reset Filters",
                  onClick: () => {
                    setSearch("");
                    setFilter("all");
                  },
                }
              : undefined
          }
        />
      ) : (
        <div className="space-y-3">
          {filteredNotices.map((n) => {
            const isUrgent = n.priority === "urgent" || n.priority === "high";
            return (
              <article
                key={n.id}
                className={cn(
                  "bg-card border rounded-2xl p-4 sm:p-5 space-y-2 shadow-[var(--shadow-card)]",
                  isUrgent
                    ? "border-[var(--danger-border)] bg-[var(--danger-bg)]/45"
                    : "border-border"
                )}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="w-9 h-[2.5px] rounded-full bg-primary mb-2" />
                    <h2
                      lang={hasBengaliScript(n.title) ? "bn" : undefined}
                      className={cn(
                        "text-[17px] font-semibold tracking-[-0.015em] text-foreground",
                        hasBengaliScript(n.title) && "font-bengali"
                      )}
                    >
                      {n.title}
                    </h2>
                    <span className="text-[13px] font-mono text-text-muted">
                      Posted {formatDhakaDate(n.created_at)}
                    </span>
                  </div>
                  {isUrgent && (
                    <Badge
                      variant="destructive"
                      dot
                      className="text-[13px] font-mono shrink-0"
                    >
                      Urgent
                    </Badge>
                  )}
                </div>
                <p
                  lang={hasBengaliScript(n.content) ? "bn" : undefined}
                  className={cn(
                    "text-[14px] text-text-secondary whitespace-pre-line leading-relaxed pt-1",
                    hasBengaliScript(n.content) && "font-bengali"
                  )}
                >
                  {n.content}
                </p>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
