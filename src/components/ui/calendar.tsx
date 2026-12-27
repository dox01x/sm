"use client";

import * as React from "react";
import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

export const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

export const MONTH_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"] as const;

export function toIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function parseIsoDate(iso?: string): Date | null {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  if (
    dt.getFullYear() !== y ||
    dt.getMonth() !== m - 1 ||
    dt.getDate() !== d
  ) {
    return null;
  }
  return dt;
}

export function formatDisplayDate(iso?: string): string {
  if (!iso) return "";
  const dt = parseIsoDate(iso);
  if (!dt) return iso;
  return `${MONTH_SHORT[dt.getMonth()]} ${dt.getDate()}, ${dt.getFullYear()}`;
}

function getMonthStart(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), 1);
}

export interface CalendarDateRange {
  from: string;
  to: string;
}

export interface CalendarProps {
  mode?: "single" | "range";
  selected?: string;
  onSelect?: (iso: string) => void;
  selectedRange?: CalendarDateRange;
  onSelectRange?: (iso: string) => void;
  min?: string;
  max?: string;
  month?: Date;
  onMonthChange?: (next: Date) => void;
  showFooter?: boolean;
  clearable?: boolean;
  onClear?: () => void;
  onToday?: (todayIso: string) => void;
  footer?: React.ReactNode;
  className?: string;
}

type CalendarView = "days" | "months" | "years";

/**
 * Theme-matched custom calendar with day, month, and year selection views.
 * Strictly English locale and timezone-safe YYYY-MM-DD handling.
 */
export function Calendar({
  mode = "single",
  selected,
  onSelect,
  selectedRange,
  onSelectRange,
  min,
  max,
  month,
  onMonthChange,
  showFooter,
  clearable = true,
  onClear,
  onToday,
  footer,
  className,
}: CalendarProps) {
  const gridRef = React.useRef<HTMLDivElement>(null);

  const today = React.useMemo(() => new Date(), []);
  const todayIso = React.useMemo(() => toIsoDate(today), [today]);

  const minIso = React.useMemo(() => {
    const parsed = parseIsoDate(min);
    return parsed ? toIsoDate(parsed) : undefined;
  }, [min]);

  const maxIso = React.useMemo(() => {
    const parsed = parseIsoDate(max);
    return parsed ? toIsoDate(parsed) : undefined;
  }, [max]);

  const anchorIso = mode === "range" ? selectedRange?.from : selected;

  const [internalMonth, setInternalMonth] = React.useState<Date>(() => {
    const parsed = parseIsoDate(anchorIso);
    return getMonthStart(parsed ?? new Date());
  });

  React.useEffect(() => {
    if (month !== undefined) return;
    const parsed = parseIsoDate(anchorIso);
    if (parsed) {
      setInternalMonth(getMonthStart(parsed));
    }
  }, [anchorIso, month]);

  const viewMonth = month ? getMonthStart(month) : internalMonth;
  const viewYear = viewMonth.getFullYear();
  const viewMonthIdx = viewMonth.getMonth();

  const setViewMonth = React.useCallback(
    (next: Date) => {
      const normalized = getMonthStart(next);
      if (month === undefined) {
        setInternalMonth(normalized);
      }
      onMonthChange?.(normalized);
    },
    [month, onMonthChange]
  );

  const [view, setView] = React.useState<CalendarView>("days");
  const [yearPageStart, setYearPageStart] = React.useState<number>(
    () => Math.floor(viewYear / 12) * 12
  );

  const openMonthsView = () => {
    setView("months");
  };

  const openYearsView = () => {
    setYearPageStart(Math.floor(viewYear / 12) * 12);
    setView("years");
  };

  const cells = React.useMemo(() => {
    const firstWeekday = new Date(viewYear, viewMonthIdx, 1).getDay();
    const gridStart = new Date(viewYear, viewMonthIdx, 1 - firstWeekday);
    const list: { date: Date; iso: string; isOutside: boolean }[] = [];
    for (let i = 0; i < 42; i++) {
      const d = new Date(
        gridStart.getFullYear(),
        gridStart.getMonth(),
        gridStart.getDate() + i
      );
      list.push({
        date: d,
        iso: toIsoDate(d),
        isOutside: d.getMonth() !== viewMonthIdx || d.getFullYear() !== viewYear,
      });
    }
    return list;
  }, [viewYear, viewMonthIdx]);

  const isDateDisabled = React.useCallback(
    (iso: string) => {
      if (minIso && iso < minIso) return true;
      if (maxIso && iso > maxIso) return true;
      return false;
    },
    [minIso, maxIso]
  );

  const isTodayDisabled = isDateDisabled(todayIso);
  const shouldShowFooter = showFooter ?? mode === "single";
  const hasSelection =
    mode === "range"
      ? Boolean(selectedRange?.from || selectedRange?.to)
      : Boolean(selected);

  const handleDaySelect = (dateObj: Date, iso: string, isOutside: boolean) => {
    if (isDateDisabled(iso)) return;
    if (isOutside) {
      setViewMonth(new Date(dateObj.getFullYear(), dateObj.getMonth(), 1));
    }
    if (mode === "range") {
      onSelectRange?.(iso);
    } else {
      onSelect?.(iso);
    }
  };

  const focusIsoInGrid = React.useCallback((targetDate: Date) => {
    const targetIso = toIsoDate(targetDate);
    requestAnimationFrame(() => {
      const btn = gridRef.current?.querySelector<HTMLButtonElement>(
        `button[data-iso="${targetIso}"]`
      );
      btn?.focus();
    });
  }, []);

  const handleDayKeyDown = (
    e: React.KeyboardEvent<HTMLButtonElement>,
    dateObj: Date
  ) => {
    let deltaDays = 0;
    let deltaMonths = 0;

    switch (e.key) {
      case "ArrowLeft":
        deltaDays = -1;
        break;
      case "ArrowRight":
        deltaDays = 1;
        break;
      case "ArrowUp":
        deltaDays = -7;
        break;
      case "ArrowDown":
        deltaDays = 7;
        break;
      case "PageUp":
        deltaMonths = -1;
        break;
      case "PageDown":
        deltaMonths = 1;
        break;
      default:
        return;
    }

    e.preventDefault();
    const nextDate =
      deltaMonths !== 0
        ? new Date(
            dateObj.getFullYear(),
            dateObj.getMonth() + deltaMonths,
            Math.min(
              dateObj.getDate(),
              new Date(
                dateObj.getFullYear(),
                dateObj.getMonth() + deltaMonths + 1,
                0
              ).getDate()
            )
          )
        : new Date(
            dateObj.getFullYear(),
            dateObj.getMonth(),
            dateObj.getDate() + deltaDays
          );

    if (
      nextDate.getFullYear() !== viewYear ||
      nextDate.getMonth() !== viewMonthIdx
    ) {
      setViewMonth(new Date(nextDate.getFullYear(), nextDate.getMonth(), 1));
    }
    focusIsoInGrid(nextDate);
  };

  const selectedParsed = parseIsoDate(anchorIso);
  const currentRealYear = today.getFullYear();
  const currentRealMonth = today.getMonth();

  return (
    <div
      ref={gridRef}
      data-slot="calendar"
      className={cn("w-full select-none font-sans text-popover-foreground", className)}
    >
      {/* Navigation Header */}
      {view === "days" && (
        <div className="mb-2.5 flex items-center justify-between gap-1">
          <button
            type="button"
            onClick={openMonthsView}
            aria-label="Choose month and year"
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[13.5px] font-semibold text-foreground transition-colors hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-ring cursor-pointer"
          >
            <span>
              {MONTH_NAMES[viewMonthIdx]} {viewYear}
            </span>
            <ChevronDown className="size-3.5 text-text-muted" />
          </button>
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={() =>
                setViewMonth(new Date(viewYear, viewMonthIdx - 1, 1))
              }
              aria-label="Previous month"
              className="inline-flex size-9 sm:size-7 items-center justify-center rounded-lg text-text-muted transition-colors hover:bg-surface-hover hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring cursor-pointer"
            >
              <ChevronLeft className="size-4" />
            </button>
            <button
              type="button"
              onClick={() =>
                setViewMonth(new Date(viewYear, viewMonthIdx + 1, 1))
              }
              aria-label="Next month"
              className="inline-flex size-9 sm:size-7 items-center justify-center rounded-lg text-text-muted transition-colors hover:bg-surface-hover hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring cursor-pointer"
            >
              <ChevronRight className="size-4" />
            </button>
          </div>
        </div>
      )}

      {view === "months" && (
        <div className="mb-2.5 flex items-center justify-between gap-1">
          <button
            type="button"
            onClick={openYearsView}
            aria-label="Choose year"
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[13.5px] font-semibold tabular-nums text-foreground transition-colors hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-ring cursor-pointer"
          >
            <span>{viewYear}</span>
            <ChevronDown className="size-3.5 text-text-muted" />
          </button>
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => setViewMonth(new Date(viewYear - 1, viewMonthIdx, 1))}
              aria-label="Previous year"
              className="inline-flex size-9 sm:size-7 items-center justify-center rounded-lg text-text-muted transition-colors hover:bg-surface-hover hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring cursor-pointer"
            >
              <ChevronLeft className="size-4" />
            </button>
            <button
              type="button"
              onClick={() => setViewMonth(new Date(viewYear + 1, viewMonthIdx, 1))}
              aria-label="Next year"
              className="inline-flex size-9 sm:size-7 items-center justify-center rounded-lg text-text-muted transition-colors hover:bg-surface-hover hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring cursor-pointer"
            >
              <ChevronRight className="size-4" />
            </button>
          </div>
        </div>
      )}

      {view === "years" && (
        <div className="mb-2.5 flex items-center justify-between gap-1">
          <button
            type="button"
            onClick={() => setView("days")}
            aria-label="Back to calendar days"
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[13.5px] font-semibold tabular-nums text-foreground transition-colors hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-ring cursor-pointer"
          >
            <span>
              {yearPageStart} – {yearPageStart + 11}
            </span>
          </button>
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => setYearPageStart((prev) => prev - 12)}
              aria-label="Previous 12 years"
              className="inline-flex size-9 sm:size-7 items-center justify-center rounded-lg text-text-muted transition-colors hover:bg-surface-hover hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring cursor-pointer"
            >
              <ChevronLeft className="size-4" />
            </button>
            <button
              type="button"
              onClick={() => setYearPageStart((prev) => prev + 12)}
              aria-label="Next 12 years"
              className="inline-flex size-9 sm:size-7 items-center justify-center rounded-lg text-text-muted transition-colors hover:bg-surface-hover hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring cursor-pointer"
            >
              <ChevronRight className="size-4" />
            </button>
          </div>
        </div>
      )}

      {/* Days Grid */}
      {view === "days" && (
        <>
          <div className="mb-1 grid grid-cols-7 text-center">
            {WEEKDAYS.map((wd) => (
              <span
                key={wd}
                className="py-1 text-[13px] font-medium text-text-muted"
              >
                {wd}
              </span>
            ))}
          </div>

          <div
            role="grid"
            aria-label={`${MONTH_NAMES[viewMonthIdx]} ${viewYear}`}
            className="space-y-1 text-center"
          >
            {Array.from({ length: Math.ceil(cells.length / 7) }, (_, weekIdx) => {
              const weekCells = cells.slice(weekIdx * 7, weekIdx * 7 + 7);
              return (
                <div key={weekIdx} role="row" className="grid grid-cols-7">
                  {weekCells.map(({ date: dateObj, iso, isOutside }, colIdx) => {
                    const disabled = isDateDisabled(iso);
                    const isToday = iso === todayIso;

                    const isSingleSelected = mode === "single" && iso === selected;
                    const isRangeStart =
                      mode === "range" &&
                      Boolean(selectedRange?.from) &&
                      iso === selectedRange?.from;
                    const isRangeEnd =
                      mode === "range" &&
                      Boolean(selectedRange?.to) &&
                      iso === selectedRange?.to;
                    const hasFullDistinctRange =
                      mode === "range" &&
                      Boolean(
                        selectedRange?.from &&
                          selectedRange?.to &&
                          selectedRange.from !== selectedRange.to
                      );
                    const inRange =
                      mode === "range" &&
                      Boolean(selectedRange?.from && selectedRange?.to) &&
                      iso > (selectedRange?.from ?? "") &&
                      iso < (selectedRange?.to ?? "");

                    const isSelected = isSingleSelected || isRangeStart || isRangeEnd;

                    const showRangeBand =
                      inRange ||
                      (hasFullDistinctRange && (isRangeStart || isRangeEnd));

                    return (
                      <div
                        key={iso}
                        role="gridcell"
                        aria-selected={isSelected}
                        className={cn(
                          "relative flex items-center justify-center",
                          showRangeBand && "bg-[var(--primary-tint)]",
                          hasFullDistinctRange && isRangeStart && "rounded-l-lg",
                          hasFullDistinctRange && isRangeEnd && "rounded-r-lg",
                          showRangeBand && colIdx === 0 && "rounded-l-lg",
                          showRangeBand && colIdx === 6 && "rounded-r-lg"
                        )}
                      >
                        <button
                          type="button"
                          data-iso={iso}
                          disabled={disabled}
                          aria-label={`${MONTH_NAMES[dateObj.getMonth()]} ${dateObj.getDate()}, ${dateObj.getFullYear()}`}
                          aria-pressed={isSelected}
                          onClick={() => handleDaySelect(dateObj, iso, isOutside)}
                          onKeyDown={(e) => handleDayKeyDown(e, dateObj)}
                          className={cn(
                            "relative z-10 h-10 sm:h-8 w-full rounded-lg text-[13px] font-medium tabular-nums transition-colors duration-100 focus-visible:z-20 focus-visible:outline-2 focus-visible:outline-ring cursor-pointer",
                            isSelected
                              ? "bg-primary text-primary-foreground font-semibold shadow-[inset_0_1px_0_rgba(255,255,255,0.16),0_1px_2px_rgba(15,23,42,0.12)] hover:bg-primary-hover"
                              : inRange
                                ? isOutside
                                  ? "text-[var(--accent-foreground)]/75 hover:bg-primary/15"
                                  : "text-[var(--accent-foreground)] hover:bg-primary/15"
                                : isToday
                                  ? "bg-[var(--primary-pale)] text-primary font-semibold ring-1 ring-inset ring-primary/35 hover:bg-[var(--primary-tint)]"
                                  : isOutside
                                    ? "text-text-muted hover:bg-surface-hover hover:text-foreground"
                                    : "text-foreground hover:bg-surface-hover",
                            disabled && "opacity-35 pointer-events-none cursor-not-allowed"
                          )}
                        >
                          {dateObj.getDate()}
                        </button>
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* Months Grid */}
      {view === "months" && (
        <div className="grid grid-cols-3 gap-1.5 py-1">
          {MONTH_SHORT.map((label, mIdx) => {
            const isActiveViewMonth = mIdx === viewMonthIdx;
            const isSelectedMonth =
              selectedParsed !== null &&
              selectedParsed.getFullYear() === viewYear &&
              selectedParsed.getMonth() === mIdx;
            const isCurrentMonth =
              viewYear === currentRealYear && mIdx === currentRealMonth;

            return (
              <button
                key={label}
                type="button"
                onClick={() => {
                  setViewMonth(new Date(viewYear, mIdx, 1));
                  setView("days");
                }}
                className={cn(
                  "h-9 rounded-lg text-[13px] font-medium transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-ring",
                  isSelectedMonth
                    ? "bg-primary text-primary-foreground font-semibold shadow-[inset_0_1px_0_rgba(255,255,255,0.16)]"
                    : isActiveViewMonth
                      ? "bg-[var(--primary-tint)] text-primary font-semibold"
                      : isCurrentMonth
                        ? "bg-[var(--primary-pale)] text-primary font-medium ring-1 ring-inset ring-primary/35"
                        : "text-foreground hover:bg-surface-hover"
                )}
              >
                {label}
              </button>
            );
          })}
        </div>
      )}

      {/* Years Grid */}
      {view === "years" && (
        <div className="grid grid-cols-3 gap-1.5 py-1">
          {Array.from({ length: 12 }, (_, i) => yearPageStart + i).map((yr) => {
            const isActiveViewYear = yr === viewYear;
            const isSelectedYear =
              selectedParsed !== null && selectedParsed.getFullYear() === yr;
            const isCurrentYear = yr === currentRealYear;

            return (
              <button
                key={yr}
                type="button"
                onClick={() => {
                  setViewMonth(new Date(yr, viewMonthIdx, 1));
                  setView("months");
                }}
                className={cn(
                  "h-9 rounded-lg text-[13px] font-medium tabular-nums transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-ring",
                  isSelectedYear
                    ? "bg-primary text-primary-foreground font-semibold shadow-[inset_0_1px_0_rgba(255,255,255,0.16)]"
                    : isActiveViewYear
                      ? "bg-[var(--primary-tint)] text-primary font-semibold"
                      : isCurrentYear
                        ? "bg-[var(--primary-pale)] text-primary font-medium ring-1 ring-inset ring-primary/35"
                        : "text-foreground hover:bg-surface-hover"
                )}
              >
                {yr}
              </button>
            );
          })}
        </div>
      )}

      {/* Footer */}
      {footer ? (
        footer
      ) : shouldShowFooter ? (
        <div className="mt-2.5 flex items-center justify-between border-t border-border pt-2.5">
          {clearable ? (
            <button
              type="button"
              disabled={!hasSelection}
              onClick={() => onClear?.()}
              className="rounded-md px-2 py-1 text-xs font-medium text-text-muted transition-colors hover:bg-surface-hover hover:text-foreground disabled:pointer-events-none disabled:opacity-40 cursor-pointer"
            >
              Clear
            </button>
          ) : (
            <span />
          )}
          <button
            type="button"
            disabled={isTodayDisabled}
            onClick={() => {
              setViewMonth(new Date(today.getFullYear(), today.getMonth(), 1));
              setView("days");
              if (onToday) {
                onToday(todayIso);
              } else if (mode === "single") {
                onSelect?.(todayIso);
              }
            }}
            className="rounded-md px-2.5 py-1 text-xs font-semibold text-primary transition-colors hover:bg-[var(--primary-tint)] disabled:pointer-events-none disabled:opacity-40 cursor-pointer"
          >
            Today
          </button>
        </div>
      ) : null}
    </div>
  );
}
