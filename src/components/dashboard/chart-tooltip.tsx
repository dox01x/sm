"use client";

import * as React from "react";

export const CHART_TOOLTIP_STYLE: React.CSSProperties = {
  backgroundColor: "var(--popover)",
  color: "var(--popover-foreground)",
  border: "1px solid var(--border-strong)",
  borderRadius: "10px",
  fontSize: "13px",
  padding: "8px 12px",
  boxShadow: "var(--shadow-menu)",
};

export const CHART_TOOLTIP_ITEM_STYLE: React.CSSProperties = {
  color: "var(--popover-foreground)",
};

export const CHART_TOOLTIP_LABEL_STYLE: React.CSSProperties = {
  color: "var(--text-muted)",
  marginBottom: "2px",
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
