"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

export interface PartitionSegment {
  id: string;
  label: string;
  value: number;
  colorClass?: string;
  colorVar?: string;
  displayValue?: string;
}

/**
 * Proportional rounded pill bar with crisp micro-gaps (`@8starlabs/partition-bar`).
 */
export function PartitionBar({
  segments,
  showLegend = true,
  activeId,
  onHoverId,
  className,
}: {
  segments: PartitionSegment[];
  showLegend?: boolean;
  activeId?: string | null;
  onHoverId?: (id: string | null) => void;
  className?: string;
}) {
  const [pinnedId, setPinnedId] = React.useState<string | null>(null);
  const total = segments.reduce((sum, seg) => sum + Math.max(0, seg.value), 0);
  const isInteractive = Boolean(onHoverId);
  const effectiveActiveId = activeId ?? pinnedId;

  return (
    <div className={cn("space-y-2.5", className)}>
      <div
        className="flex h-2.5 w-full items-center gap-1 overflow-hidden rounded-full bg-surface-sunken p-0.5"
        role="img"
        aria-label="Proportional breakdown"
      >
        {segments.map((seg) => {
          const pct = total > 0 ? (Math.max(0, seg.value) / total) * 100 : 0;
          if (pct <= 0) return null;
          const isDimmed = Boolean(effectiveActiveId && effectiveActiveId !== seg.id);
          return (
            <div
              key={seg.id}
              onMouseEnter={
                isInteractive
                  ? () => {
                      if (!pinnedId) onHoverId?.(seg.id);
                    }
                  : undefined
              }
              onMouseLeave={
                isInteractive ? () => onHoverId?.(pinnedId) : undefined
              }
              style={{
                width: `${Math.max(pct, 2)}%`,
                backgroundColor: seg.colorVar,
              }}
              title={`${seg.label}: ${seg.displayValue ?? seg.value} (${pct.toFixed(1)}%)`}
              className={cn(
                "h-full rounded-full transition-opacity duration-150",
                seg.colorClass ?? "bg-primary",
                isDimmed ? "opacity-35" : "opacity-100"
              )}
            />
          );
        })}
      </div>

      {showLegend && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[13px]">
          {segments.map((seg) => {
            const pct = total > 0 ? Math.round((Math.max(0, seg.value) / total) * 100) : 0;
            const legendInner = (
              <>
                <span
                  aria-hidden="true"
                  style={{ backgroundColor: seg.colorVar }}
                  className={cn("size-2 rounded-full shrink-0", seg.colorClass ?? "bg-primary")}
                />
                <span>{seg.label}</span>
                <span className="font-mono text-[13px] text-text-muted tabular-nums">
                  {seg.displayValue ?? seg.value} ({pct}%)
                </span>
              </>
            );

            if (!isInteractive) {
              return (
                <div
                  key={seg.id}
                  className={cn(
                    "inline-flex items-center gap-1.5 text-text-secondary",
                    effectiveActiveId === seg.id && "text-foreground font-medium"
                  )}
                >
                  {legendInner}
                </div>
              );
            }

            const isPinned = pinnedId === seg.id;

            return (
              <button
                key={seg.id}
                type="button"
                aria-pressed={isPinned}
                onMouseEnter={() => {
                  if (!pinnedId) onHoverId?.(seg.id);
                }}
                onMouseLeave={() => onHoverId?.(pinnedId)}
                onFocus={() => {
                  if (!pinnedId) onHoverId?.(seg.id);
                }}
                onBlur={() => onHoverId?.(pinnedId)}
                onClick={() => {
                  const next = isPinned ? null : seg.id;
                  setPinnedId(next);
                  onHoverId?.(next);
                }}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-sm px-1 -mx-1 text-text-secondary hover:text-foreground transition-colors cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  effectiveActiveId === seg.id && "text-foreground font-medium"
                )}
              >
                {legendInner}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
