"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

export type GoodDirection = "up" | "down" | "neutral";

export interface StatCardItemProps {
  label: string;
  value: React.ReactNode;
  prefix?: string;
  unit?: string;
  delta?: string;
  deltaDirection?: "up" | "down" | "flat";
  goodDirection?: GoodDirection;
  sparkline?: number[];
  hint?: string;
  onClick?: () => void;
  className?: string;
}

function getDeltaBadgeClasses(
  deltaDirection: "up" | "down" | "flat" = "flat",
  goodDirection: GoodDirection = "up"
) {
  if (deltaDirection === "flat" || goodDirection === "neutral") {
    return "bg-[var(--neutral-bg)] text-[var(--neutral-text)] border-[var(--neutral-border)]";
  }
  const isGood =
    (deltaDirection === "up" && goodDirection === "up") ||
    (deltaDirection === "down" && goodDirection === "down");
  return isGood
    ? "bg-[var(--success-bg)] text-[var(--success-text)] border-[var(--success-border)]"
    : "bg-[var(--danger-bg)] text-[var(--danger-text)] border-[var(--danger-border)]";
}

function MiniSparkline({ data }: { data: number[] }) {
  if (!data || data.length < 2) return null;
  const min = Math.min(...data);
  const max = Math.max(...data);
  const range = max - min || 1;
  const width = 64;
  const height = 22;
  const points = data
    .map((v, i) => {
      const x = (i / (data.length - 1)) * width;
      const y = height - ((v - min) / range) * (height - 4) - 2;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className="shrink-0 text-primary/75"
      aria-hidden="true"
    >
      <polyline
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={points}
      />
    </svg>
  );
}

/**
 * Single hairline KPI cell inside StatCardGroup or standalone.
 * Employs restrained weight-500 tabular numerals and `goodDirection` semantic inversion.
 */
export function StatCardItem({
  label,
  value,
  prefix,
  unit,
  delta,
  deltaDirection = "flat",
  goodDirection = "up",
  sparkline,
  hint,
  onClick,
  className,
}: StatCardItemProps) {
  const Comp = onClick ? "button" : "div";

  return (
    <Comp
      type={onClick ? "button" : undefined}
      onClick={onClick}
      className={cn(
        "flex flex-col justify-between gap-2.5 p-4 sm:p-5 text-left transition-colors duration-150 min-w-0",
        onClick && "hover:bg-surface-hover cursor-pointer focus-visible:outline-2 focus-visible:outline-ring",
        className
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <span className="text-[11px] font-medium uppercase tracking-[0.04em] text-text-muted leading-tight">
          {label}
        </span>
        {delta && (
          <span
            className={cn(
              "inline-flex items-center rounded-full border px-2 py-0.5 text-[10.5px] font-medium leading-none tabular-nums shrink-0",
              getDeltaBadgeClasses(deltaDirection, goodDirection)
            )}
          >
            {delta}
          </span>
        )}
      </div>

      <div className="flex items-end justify-between gap-3">
        <div className="flex items-baseline gap-1.5 min-w-0">
          {prefix && (
            <span className="text-[12.5px] font-medium text-text-muted shrink-0">
              {prefix}
            </span>
          )}
          <span className="kpi-value text-[26px] sm:text-[30px] leading-none text-foreground truncate">
            {value}
          </span>
          {unit && (
            <span className="text-[12.5px] font-medium text-text-muted shrink-0">
              {unit}
            </span>
          )}
        </div>
        {sparkline && sparkline.length > 1 && <MiniSparkline data={sparkline} />}
      </div>

      {hint && (
        <p className="text-[12px] text-text-muted leading-snug truncate">{hint}</p>
      )}
    </Comp>
  );
}

/**
 * Grouped hairline KPI strip inspired by `@aadixc0de/stat-card`.
 * Avoids floating repetitive boxed icon cards by unifying metrics with crisp dividers.
 */
export function StatCardGroup({
  children,
  columns = 4,
  className,
}: {
  children: React.ReactNode;
  columns?: 2 | 3 | 4;
  className?: string;
}) {
  const gridCols =
    columns === 2
      ? "grid-cols-1 sm:grid-cols-2"
      : columns === 3
        ? "grid-cols-1 sm:grid-cols-3"
        : "grid-cols-1 sm:grid-cols-2 xl:grid-cols-4";

  return (
    <div
      className={cn(
        "rounded-xl border border-border bg-card shadow-[var(--shadow-card)] overflow-hidden grid divide-y sm:divide-y-0 sm:divide-x divide-border",
        columns === 4 && "sm:grid-cols-2 xl:divide-y-0 sm:[&>*:nth-child(n+3)]:border-t xl:[&>*:nth-child(n+3)]:border-t-0",
        gridCols,
        className
      )}
    >
      {children}
    </div>
  );
}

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
  const total = segments.reduce((sum, seg) => sum + Math.max(0, seg.value), 0);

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
          const isDimmed = activeId && activeId !== seg.id;
          return (
            <div
              key={seg.id}
              onMouseEnter={() => onHoverId?.(seg.id)}
              onMouseLeave={() => onHoverId?.(null)}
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
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[12px]">
          {segments.map((seg) => {
            const pct = total > 0 ? Math.round((Math.max(0, seg.value) / total) * 100) : 0;
            return (
              <button
                key={seg.id}
                type="button"
                onMouseEnter={() => onHoverId?.(seg.id)}
                onMouseLeave={() => onHoverId?.(null)}
                className={cn(
                  "inline-flex items-center gap-1.5 text-text-secondary hover:text-foreground transition-colors cursor-default",
                  activeId === seg.id && "text-foreground font-medium"
                )}
              >
                <span
                  aria-hidden="true"
                  style={{ backgroundColor: seg.colorVar }}
                  className={cn("size-2 rounded-full shrink-0", seg.colorClass ?? "bg-primary")}
                />
                <span>{seg.label}</span>
                <span className="font-mono text-[11.5px] text-text-muted tabular-nums">
                  {seg.displayValue ?? seg.value} ({pct}%)
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
