"use client";

import * as React from "react";

export const CHART_TOOLTIP_STYLE: React.CSSProperties = {
  backgroundColor: "var(--popover)",
  color: "var(--popover-foreground)",
  border: "1px solid var(--border)",
  borderRadius: "10px",
  fontSize: "13px",
  padding: "10px 12px",
  boxShadow: "var(--shadow-menu)",
};

export const CHART_TOOLTIP_ITEM_STYLE: React.CSSProperties = {
  color: "var(--popover-foreground)",
};

export const CHART_TOOLTIP_LABEL_STYLE: React.CSSProperties = {
  color: "var(--text-muted)",
  marginBottom: "4px",
  fontWeight: 500,
};

export const CHART_BAR_CURSOR = {
  fill: "var(--surface-hover)",
};

export const CHART_LINE_CURSOR = {
  stroke: "var(--border-strong)",
  strokeDasharray: "3 3",
};

export const CHART_AXIS_TICK = {
  fill: "var(--text-muted)",
  fontSize: 12,
};

export interface TooltipSeriesRow {
  label: string;
  value: string;
  color?: string;
}

export function DashboardChartTooltip({
  title,
  rows,
  footer,
}: {
  title: string;
  rows: TooltipSeriesRow[];
  footer?: string;
}) {
  return (
    <div className="min-w-[164px] rounded-xl border border-border bg-popover px-3.5 py-2.5 text-[13px] text-popover-foreground shadow-[var(--shadow-menu)]">
      <p className="font-medium text-text-muted mb-1.5 tabular-nums">{title}</p>
      <div className="space-y-1">
        {rows.map((row) => (
          <div
            key={row.label}
            className="flex items-center justify-between gap-4 tabular-nums"
          >
            <span className="inline-flex items-center gap-1.5 text-text-secondary">
              {row.color && (
                <span
                  aria-hidden="true"
                  className="size-2 rounded-full shrink-0"
                  style={{ backgroundColor: row.color }}
                />
              )}
              <span>{row.label}</span>
            </span>
            <span className="font-semibold text-foreground">{row.value}</span>
          </div>
        ))}
      </div>
      {footer && (
        <p className="mt-2 pt-1.5 border-t border-border text-[13px] text-text-muted tabular-nums">
          {footer}
        </p>
      )}
    </div>
  );
}
