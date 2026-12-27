"use client";

import { useState } from "react";
import Link from "next/link";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { DASH_CARD, DASH_LINK } from "./dashboard-chrome";
import type { DashboardAlert } from "./types";

interface AttentionStripProps {
  alerts: DashboardAlert[];
}

function getPriorityStyle(priority: DashboardAlert["priority"]) {
  switch (priority) {
    case "critical":
      return {
        dot: "bg-[var(--danger)]",
        label: "Urgent",
        text: "text-[var(--danger-text)]",
      };
    case "warning":
      return {
        dot: "bg-[var(--warning)]",
        label: "Attention",
        text: "text-[var(--warning-text)]",
      };
    default:
      return {
        dot: "bg-[var(--info)]",
        label: "Notice",
        text: "text-[var(--info-text)]",
      };
  }
}

export function AttentionStrip({ alerts }: AttentionStripProps) {
  const [dismissedIds, setDismissedIds] = useState<Record<string, boolean>>({});
  const [expanded, setExpanded] = useState(false);

  const visibleAlerts = alerts.filter((a) => !dismissedIds[a.id]);
  if (visibleAlerts.length === 0) return null;

  const defaultLimit = 2;
  const shownAlerts = expanded
    ? visibleAlerts
    : visibleAlerts.slice(0, defaultLimit);
  const hiddenCount = visibleAlerts.length - shownAlerts.length;

  return (
    <section
      aria-label="Needs attention"
      className={cn(DASH_CARD, "overflow-hidden")}
    >
      <div className="px-4 sm:px-5 py-2.5 border-b border-border flex items-center justify-between gap-3 bg-surface-sunken/40">
        <div className="flex items-center gap-2 min-w-0">
          <h2 className="text-[13.5px] font-semibold text-foreground">
            Needs attention
          </h2>
          <span className="text-[13px] text-text-muted tabular-nums">
            {visibleAlerts.length}
          </span>
        </div>
        {visibleAlerts.length > defaultLimit && (
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="text-[13px] font-medium text-[var(--link)] hover:underline cursor-pointer min-h-11 sm:min-h-8 px-2 -mr-2 whitespace-nowrap shrink-0"
          >
            {expanded ? "Show fewer" : `Show all (${visibleAlerts.length})`}
          </button>
        )}
      </div>

      <ul className="divide-y divide-border">
        {shownAlerts.map((alert) => {
          const tone = getPriorityStyle(alert.priority);

          return (
            <li
              key={alert.id}
              className="px-4 sm:px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-4"
            >
              <div className="flex items-start gap-2.5 min-w-0 flex-1">
                <span
                  aria-hidden="true"
                  className={cn("size-2 rounded-full mt-1.5 shrink-0", tone.dot)}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                    <span
                      className={cn(
                        "text-[12.5px] font-semibold shrink-0",
                        tone.text
                      )}
                    >
                      {tone.label}
                    </span>
                    <p className="text-[14px] font-medium text-foreground leading-snug">
                      {alert.title}
                    </p>
                  </div>
                  <p className="text-[13px] text-text-secondary leading-snug mt-0.5">
                    {alert.description}
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-between sm:justify-end gap-2 pl-4.5 sm:pl-0 shrink-0">
                <Link
                  href={alert.actionHref}
                  className={cn(DASH_LINK, "whitespace-nowrap")}
                >
                  {alert.actionLabel}
                </Link>
                <button
                  type="button"
                  onClick={() =>
                    setDismissedIds((prev) => ({ ...prev, [alert.id]: true }))
                  }
                  aria-label={`Dismiss ${alert.title}`}
                  className="inline-flex size-11 sm:size-8 items-center justify-center rounded-lg text-text-muted hover:text-foreground hover:bg-surface-hover transition-colors cursor-pointer -mr-2 sm:mr-0"
                >
                  <X className="size-4" strokeWidth={1.75} />
                </button>
              </div>
            </li>
          );
        })}
      </ul>

      {!expanded && hiddenCount > 0 && (
        <div className="px-4 sm:px-5 py-2 border-t border-border text-[12.5px] text-text-muted">
          {hiddenCount} more item{hiddenCount === 1 ? "" : "s"} waiting
        </div>
      )}
    </section>
  );
}
