"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

export interface HeatCalendarDatum {
  date: string; // YYYY-MM-DD
  value: number; // 0..100 or count
  status?: "present" | "late" | "absent" | "holiday" | "none";
  label?: string;
}

export interface HeatCalendarProps {
  data: HeatCalendarDatum[];
  weeks?: number;
  title?: string;
  subtitle?: string;
  className?: string;
  mode?: "rate" | "status";
}

function getIntensityClass(
  item: HeatCalendarDatum | undefined,
  mode: "rate" | "status"
): string {
  if (!item || item.status === "none") {
    return "bg-surface-sunken border-border/50";
  }

  if (mode === "status") {
    switch (item.status) {
      case "present":
        return "bg-[var(--success)]/75 border-[var(--success)]/30";
      case "late":
        return "bg-[var(--warning)]/75 border-[var(--warning)]/30";
      case "absent":
        return "bg-[var(--danger)]/70 border-[var(--danger)]/30";
      case "holiday":
        return "bg-border-strong/50 border-border/60";
      default:
        return "bg-surface-sunken border-border/50";
    }
  }

  const v = item.value;
  if (v <= 0) return "bg-surface-sunken border-border/50";
  if (v < 50) return "bg-primary/20 border-primary/20";
  if (v < 75) return "bg-primary/45 border-primary/30";
  if (v < 90) return "bg-primary/70 border-primary/40";
  return "bg-primary border-primary/60";
}

/**
 * Calm single-hue stepped 2D attendance calendar heatmap (`@starc007/heat-calendar`).
 * Avoids 3D gimmicks while surfacing weekday attendance patterns cleanly.
 */
export function HeatCalendar({
  data,
  weeks = 16,
  title,
  subtitle,
  className,
  mode = "rate",
}: HeatCalendarProps) {
  const [hovered, setHovered] = React.useState<HeatCalendarDatum | null>(null);

  const byDate = React.useMemo(() => {
    const map = new Map<string, HeatCalendarDatum>();
    for (const d of data) {
      map.set(d.date, d);
    }
    return map;
  }, [data]);

  const gridColumns = React.useMemo(() => {
    const totalDays = weeks * 7;
    const today = new Date();
    const endDay = new Date(
      today.getFullYear(),
      today.getMonth(),
      today.getDate()
    );
    const startDay = new Date(endDay);
    startDay.setDate(startDay.getDate() - (totalDays - 1));
    // Align startDay backward to Sunday so rows map Sun..Sat cleanly
    const dayOffset = startDay.getDay();
    startDay.setDate(startDay.getDate() - dayOffset);

    const cols: { date: string; item?: HeatCalendarDatum }[][] = [];
    const cursor = new Date(startDay);

    while (cursor <= endDay) {
      const weekCol: { date: string; item?: HeatCalendarDatum }[] = [];
      for (let d = 0; d < 7; d++) {
        const y = cursor.getFullYear();
        const m = String(cursor.getMonth() + 1).padStart(2, "0");
        const day = String(cursor.getDate()).padStart(2, "0");
        const iso = `${y}-${m}-${day}`;
        weekCol.push({
          date: iso,
          item: cursor <= endDay ? byDate.get(iso) : undefined,
        });
        cursor.setDate(cursor.getDate() + 1);
      }
      cols.push(weekCol);
    }
    return cols;
  }, [byDate, weeks]);

  return (
    <div className={cn("space-y-3", className)}>
      {(title || subtitle || hovered) && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            {title && (
              <p data-heading="true" className="text-[13.5px] font-bold text-foreground">{title}</p>
            )}
            {subtitle && (
              <p className="text-[13px] text-text-muted">{subtitle}</p>
            )}
          </div>
          <div className="text-[13px] font-mono text-text-secondary tabular-nums min-h-[18px]">
            {hovered
              ? `${hovered.date}: ${hovered.label ?? `${hovered.value}%`}`
              : "Hover a day for details"}
          </div>
        </div>
      )}

      <div className="overflow-x-auto thin-scrollbar pb-1">
        <div className="inline-flex gap-1">
          {gridColumns.map((week, wIdx) => (
            <div key={wIdx} className="flex flex-col gap-1">
              {week.map((cell) => {
                const displayItem = cell.item ?? {
                  date: cell.date,
                  value: 0,
                  status: "none" as const,
                  label: "No record",
                };
                return (
                  <button
                    key={cell.date}
                    type="button"
                    onMouseEnter={() => setHovered(displayItem)}
                    onFocus={() => setHovered(displayItem)}
                    onMouseLeave={() => setHovered(null)}
                    aria-label={`${cell.date} ${displayItem.label ?? `${displayItem.value}%`}`}
                    className={cn(
                      "size-3.5 rounded-[3px] border transition-colors duration-100 hover:border-foreground/50 focus-visible:outline-2 focus-visible:outline-ring cursor-default",
                      getIntensityClass(cell.item, mode)
                    )}
                  />
                );
              })}
            </div>
          ))}
        </div>
      </div>

      <div className="flex items-center justify-between text-[13px] text-text-muted">
        {mode === "status" ? (
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2.5 rounded-[2px] bg-[var(--success)]/75" />
              Present
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2.5 rounded-[2px] bg-[var(--warning)]/75" />
              Late
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2.5 rounded-[2px] bg-[var(--danger)]/70" />
              Absent
            </span>
          </div>
        ) : (
          <div className="flex items-center gap-1.5">
            <span>Less</span>
            <span className="size-2.5 rounded-[2px] bg-surface-sunken border border-border/50" />
            <span className="size-2.5 rounded-[2px] bg-primary/20" />
            <span className="size-2.5 rounded-[2px] bg-primary/45" />
            <span className="size-2.5 rounded-[2px] bg-primary/70" />
            <span className="size-2.5 rounded-[2px] bg-primary" />
            <span>More</span>
          </div>
        )}
        <span className="font-mono tabular-nums">{weeks} weeks</span>
      </div>
    </div>
  );
}
