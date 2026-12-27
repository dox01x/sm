"use client";

import * as React from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { SURFACE_CARD } from "@/components/ui/surface";

export type KpiTone = "success" | "warning" | "danger" | "neutral" | "accent";

export interface KpiStripItem {
  id: string;
  label: string;
  value: string | number;
  prefix?: string;
  unit?: string;
  badge?: {
    text: string;
    tone: KpiTone;
    maxWidthClass?: string;
  };
  primaryFact: string;
  secondaryFact?: string;
  secondaryFactClassName?: string;
  progressPct?: number;
  href?: string;
  onClick?: () => void;
  active?: boolean;
}

export interface KpiStripProps {
  items: KpiStripItem[];
  columns?: 2 | 3 | 4;
  ariaLabel?: string;
  className?: string;
}

function getBadgeToneClasses(tone: KpiTone): string {
  switch (tone) {
    case "success":
      return "bg-[var(--badge-success-bg)] text-[var(--badge-success-text)] border-[var(--badge-success-border)]";
    case "warning":
      return "bg-[var(--badge-warning-bg)] text-[var(--badge-warning-text)] border-[var(--badge-warning-border)]";
    case "danger":
      return "bg-[var(--badge-danger-bg)] text-[var(--badge-danger-text)] border-[var(--badge-danger-border)]";
    case "accent":
      return "bg-[var(--accent)] text-[var(--accent-foreground)] border-primary/20";
    default:
      return "bg-[var(--neutral-bg)] text-[var(--neutral-text)] border-[var(--neutral-border)]";
  }
}

function splitMiddotParts(text: string): string[] {
  return text
    .split(/\s+·\s+/)
    .map((part) => part.trim())
    .filter(Boolean);
}

function renderFactLine(text: string, className: string) {
  const parts = splitMiddotParts(text);
  if (parts.length > 1) {
    return (
      <div
        className={cn(
          "flex flex-wrap items-center gap-x-1.5 gap-y-0.5 tabular-nums min-w-0",
          className
        )}
      >
        {parts.map((part, idx) => (
          <React.Fragment key={`${part}-${idx}`}>
            {idx > 0 && (
              <span
                aria-hidden="true"
                className="text-text-muted/55 select-none shrink-0"
              >
                ·
              </span>
            )}
            <span className="whitespace-nowrap">{part}</span>
          </React.Fragment>
        ))}
      </div>
    );
  }

  return (
    <p className={cn("tabular-nums break-words sm:truncate", className)}>
      {text}
    </p>
  );
}

/**
 * Unified hairline-divided KPI strip shared across `/dashboard`, `/exams`,
 * `/students`, and module summaries ("The Orderly Academy" — `DESIGN.md`).
 */
export function KpiStrip({
  items,
  columns,
  ariaLabel = "Key metrics",
  className,
}: KpiStripProps) {
  if (items.length === 0) return null;

  const hasAnySecondary = items.some((item) => Boolean(item.secondaryFact));

  const resolvedCols =
    columns ?? (items.length === 2 ? 2 : items.length === 3 ? 3 : 4);

  const gridClass =
    resolvedCols === 2
      ? cn(
          "grid grid-cols-1 sm:grid-cols-2",
          "[&>*]:border-border",
          "max-sm:[&>*:not(:first-child)]:border-t",
          "sm:[&>*:not(:first-child)]:border-l"
        )
      : resolvedCols === 3
        ? cn(
            "grid grid-cols-1 sm:grid-cols-3",
            "[&>*]:border-border",
            "max-sm:[&>*:not(:first-child)]:border-t",
            "sm:[&>*:not(:first-child)]:border-l"
          )
        : cn(
            "grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4",
            "[&>*]:border-border",
            "max-sm:[&>*:not(:first-child)]:border-t",
            "sm:max-xl:[&>*:nth-child(2n)]:border-l sm:max-xl:[&>*:nth-child(n+3)]:border-t",
            "xl:[&>*:not(:first-child)]:border-l"
          );

  return (
    <section aria-label={ariaLabel} className={className}>
      <div className={cn(SURFACE_CARD, "overflow-hidden", gridClass)}>
        {items.map((cell) => {
          const isInteractive = Boolean(cell.href || cell.onClick);
          const isActive = Boolean(cell.active);
          const primaryParts = splitMiddotParts(cell.primaryFact);
          const secondaryParts = cell.secondaryFact
            ? splitMiddotParts(cell.secondaryFact)
            : [];
          const hasAlignedPairs =
            primaryParts.length === 2 && secondaryParts.length === 2;

          const inner = (
            <>
              <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 min-h-6">
                <span
                  className={cn(
                    "text-[13px] font-semibold transition-colors truncate",
                    isActive
                      ? "text-[var(--link)]"
                      : cn(
                          "text-text-muted",
                          isInteractive && "group-hover:text-[var(--link)]"
                        )
                  )}
                >
                  {cell.label}
                </span>
                {cell.badge && (
                  <span
                    className={cn(
                      "inline-flex items-center rounded-md border px-2 py-0.5 text-[13px] font-medium leading-none tabular-nums",
                      cell.badge.maxWidthClass && cn(cell.badge.maxWidthClass, "truncate"),
                      getBadgeToneClasses(cell.badge.tone)
                    )}
                  >
                    {cell.badge.text}
                  </span>
                )}
              </div>

              <div className="mt-3 space-y-2 min-w-0">
                <div className="flex items-baseline gap-1.5 min-h-[34px] min-w-0">
                  {cell.prefix && (
                    <span className="text-[13.5px] font-semibold text-text-muted shrink-0">
                      {cell.prefix}
                    </span>
                  )}
                  <span className="kpi-value text-[28px] sm:text-[31px] leading-[1.08] text-foreground tabular-nums truncate">
                    {cell.value}
                  </span>
                  {cell.unit && (
                    <span className="text-[15px] font-medium text-text-muted shrink-0">
                      {cell.unit}
                    </span>
                  )}
                </div>

                {typeof cell.progressPct === "number" && (
                  <div className="h-1.5 w-full rounded-full bg-secondary overflow-hidden">
                    <div
                      className="h-full w-full origin-left rounded-full bg-primary transition-transform duration-300 motion-reduce:transition-none"
                      style={{
                        transform: `scaleX(${Math.max(0, Math.min(1, cell.progressPct / 100))})`,
                      }}
                    />
                  </div>
                )}
              </div>

              {hasAlignedPairs ? (
                <div
                  className={cn(
                    "mt-auto pt-3.5 text-[13px] leading-[1.4] tabular-nums",
                    hasAnySecondary && "min-h-[54px]"
                  )}
                >
                  <div className="grid grid-cols-[minmax(0,max-content)_auto_minmax(0,1fr)] items-baseline gap-x-2 gap-y-1">
                    <span className="font-medium text-text-secondary truncate">
                      {primaryParts[0]}
                    </span>
                    <span
                      aria-hidden="true"
                      className="text-text-muted/55 select-none"
                    >
                      ·
                    </span>
                    <span className="font-medium text-text-secondary truncate">
                      {primaryParts[1]}
                    </span>
                    <span
                      className={cn(
                        "truncate",
                        cell.secondaryFactClassName || "text-text-muted"
                      )}
                    >
                      {secondaryParts[0]}
                    </span>
                    <span
                      aria-hidden="true"
                      className="text-text-muted/55 select-none"
                    >
                      ·
                    </span>
                    <span
                      className={cn(
                        "truncate",
                        cell.secondaryFactClassName || "text-text-muted"
                      )}
                    >
                      {secondaryParts[1]}
                    </span>
                  </div>
                </div>
              ) : (
                <div
                  className={cn(
                    "mt-auto pt-3.5 space-y-1 text-[13px] leading-[1.4]",
                    hasAnySecondary && "min-h-[54px]"
                  )}
                >
                  {renderFactLine(
                    cell.primaryFact,
                    "font-medium text-text-secondary"
                  )}
                  {cell.secondaryFact &&
                    renderFactLine(
                      cell.secondaryFact,
                      cell.secondaryFactClassName || "text-text-muted"
                    )}
                </div>
              )}
            </>
          );

          const cellClass =
            "flex flex-col p-4 sm:p-6 text-left min-w-0 transition-colors duration-150 motion-reduce:transition-none";

          if (cell.href) {
            return (
              <Link
                key={cell.id}
                href={cell.href}
                className={cn(
                  cellClass,
                  "group hover:bg-[var(--primary-pale)] dark:hover:bg-[var(--accent)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
                  isActive &&
                    "bg-[var(--primary-pale)] dark:bg-[var(--accent)] ring-1 ring-inset ring-primary/40"
                )}
              >
                {inner}
              </Link>
            );
          }

          if (cell.onClick) {
            return (
              <button
                key={cell.id}
                type="button"
                onClick={cell.onClick}
                aria-pressed={cell.active}
                className={cn(
                  cellClass,
                  "group cursor-pointer hover:bg-[var(--primary-pale)] dark:hover:bg-[var(--accent)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
                  isActive &&
                    "bg-[var(--primary-pale)] dark:bg-[var(--accent)] ring-1 ring-inset ring-primary/40"
                )}
              >
                {inner}
              </button>
            );
          }

          return (
            <div key={cell.id} className={cellClass}>
              {inner}
            </div>
          );
        })}
      </div>
    </section>
  );
}
