"use client";

import { useState } from "react";
import Link from "next/link";
import { X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { DASH_CARD, DASH_LINK, DASH_SECTION_TITLE } from "./dashboard-chrome";
import type { DashboardAlert } from "./types";

interface AttentionStripProps {
  alerts: DashboardAlert[];
}

export function AttentionStrip({ alerts }: AttentionStripProps) {
  const [dismissedIds, setDismissedIds] = useState<Record<string, boolean>>({});
  const [expanded, setExpanded] = useState(false);

  const visibleAlerts = alerts.filter((a) => !dismissedIds[a.id]);
  if (visibleAlerts.length === 0) return null;

  const shownAlerts = expanded ? visibleAlerts : visibleAlerts.slice(0, 3);
  const hiddenCount = visibleAlerts.length - shownAlerts.length;

  return (
    <section
      aria-label="Items requiring attention"
      className={`${DASH_CARD} overflow-hidden`}
    >
      <div className="px-4 sm:px-5 py-3 border-b border-border flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <h2 className={DASH_SECTION_TITLE}>
            Requires attention
          </h2>
          <span className="rounded-md bg-[var(--accent)] text-[var(--accent-foreground)] px-2 py-0.5 text-[13px] font-semibold tabular-nums">
            {visibleAlerts.length}
          </span>
        </div>
        {visibleAlerts.length > 3 && (
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="text-[13.5px] font-medium text-[var(--link)] hover:underline cursor-pointer min-h-11 sm:min-h-9 px-2 -mr-2 whitespace-nowrap shrink-0"
          >
            {expanded ? "Show fewer" : `Show all (${visibleAlerts.length})`}
          </button>
        )}
      </div>

      <div className="divide-y divide-border">
        {shownAlerts.map((alert) => {
          const badgeVariant =
            alert.priority === "critical"
              ? "destructive"
              : alert.priority === "warning"
                ? "warning"
                : "info";

          return (
            <div
              key={alert.id}
              className="px-4 sm:px-5 py-3.5 sm:py-3 grid grid-cols-[minmax(0,1fr)_auto] sm:flex sm:items-center sm:justify-between gap-x-3 gap-y-2 sm:gap-3"
            >
              <div className="contents sm:flex sm:items-center sm:gap-3 sm:min-w-0 sm:flex-1">
                <div className="col-start-1 row-start-1 flex items-center sm:shrink-0">
                  <Badge variant={badgeVariant} withIcon>
                    {alert.priority === "critical"
                      ? "Urgent"
                      : alert.priority === "warning"
                        ? "Attention"
                        : "Notice"}
                  </Badge>
                </div>
                <div className="col-span-2 row-start-2 min-w-0 sm:flex-1">
                  <p className="text-[14px] font-semibold sm:font-medium text-foreground leading-snug">
                    {alert.title}
                  </p>
                  <p className="text-[13px] text-text-secondary leading-relaxed sm:leading-snug mt-0.5">
                    {alert.description}
                  </p>
                </div>
              </div>

              <div className="contents sm:flex sm:items-center sm:gap-3 sm:shrink-0">
                <div className="col-span-2 row-start-3 flex items-center justify-start sm:justify-end">
                  <Link href={alert.actionHref} className={cn(DASH_LINK, "whitespace-nowrap")}>
                    {alert.actionLabel}
                  </Link>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setDismissedIds((prev) => ({ ...prev, [alert.id]: true }))
                  }
                  aria-label={`Dismiss ${alert.title}`}
                  className="col-start-2 row-start-1 justify-self-end self-center -mr-2 sm:mr-0 inline-flex size-10 sm:size-9 items-center justify-center rounded-lg text-text-muted hover:text-foreground hover:bg-surface-hover transition-colors cursor-pointer"
                >
                  <X className="size-4" strokeWidth={1.75} />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {!expanded && hiddenCount > 0 && (
        <div className="px-4 sm:px-5 py-2.5 border-t border-border text-[13px] text-text-muted">
          {hiddenCount} more notice{hiddenCount === 1 ? "" : "s"} hidden
        </div>
      )}
    </section>
  );
}
