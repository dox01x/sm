"use client";

import * as React from "react";
import {
  KpiStrip,
  type KpiStripItem,
  type KpiTone,
} from "@/components/ui/kpi-strip";

export type ExamKpiTone = KpiTone;
export type ExamKpiItem = KpiStripItem;

interface ExamKpiStripProps {
  items: ExamKpiItem[];
  ariaLabel?: string;
  className?: string;
}

/**
 * Unified hairline-divided KPI strip matching the `/dashboard` KpiGrid surface.
 */
export function ExamKpiStrip({
  items,
  ariaLabel = "Key examination metrics",
  className,
}: ExamKpiStripProps) {
  return (
    <KpiStrip
      items={items}
      columns={items.length === 3 ? 3 : 4}
      ariaLabel={ariaLabel}
      className={className}
    />
  );
}
