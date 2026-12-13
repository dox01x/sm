"use client";

import { useState } from "react";
import Link from "next/link";
import { X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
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
      <div className="px-5 py-3 border-b border-border flex items-center justify-between gap-3">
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
            className="text-[13px] font-medium text-[var(--link)] hover:underline cursor-pointer min-h-9 px-2"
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
              className="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
                <Badge
                  variant={badgeVariant}
                  withIcon
                  className="shrink-0 mt-0.5 sm:mt-0"
                >
                  {alert.priority === "critical"
                    ? "Urgent"
                    : alert.priority === "warning"
                      ? "Attention"
                      : "Notice"}
                </Badge>
                <div className="min-w-0">
                  <p className="text-[14px] font-medium text-foreground leading-snug">
                    {alert.title}
                  </p>
                  <p className="text-[13px] text-text-secondary leading-snug mt-0.5">
                    {alert.description}
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 shrink-0">
                <Link href={alert.actionHref} className={DASH_LINK}>
                  {alert.actionLabel}
                </Link>
                <button
                  type="button"
                  onClick={() =>
                    setDismissedIds((prev) => ({ ...prev, [alert.id]: true }))
                  }
                  aria-label={`Dismiss ${alert.title}`}
                  className="inline-flex size-9 items-center justify-center rounded-lg text-text-muted hover:text-foreground hover:bg-surface-hover transition-colors cursor-pointer"
                >
                  <X className="size-4" strokeWidth={1.75} />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {!expanded && hiddenCount > 0 && (
        <div className="px-5 py-2.5 border-t border-border text-[13px] text-text-muted">
          {hiddenCount} more notice{hiddenCount === 1 ? "" : "s"} hidden
        </div>
      )}
    </section>
  );
}
