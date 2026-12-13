"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

export interface SegmentedOption<T extends string = string> {
  value: T;
  label: string;
  icon?: React.ReactNode;
  badge?: string | number;
  disabled?: boolean;
}

export interface SegmentedControlProps<T extends string = string> {
  options: readonly SegmentedOption<T>[];
  value: T;
  onValueChange: (value: T) => void;
  ariaLabel?: string;
  size?: "sm" | "md";
  className?: string;
}

/**
 * Animated pill segmented switcher inspired by 21st.dev (@ddoemonn/segmented-control).
 * Supports keyboard navigation (ArrowLeft/Right) and reduced-motion preferences.
 */
export function SegmentedControl<T extends string = string>({
  options,
  value,
  onValueChange,
  ariaLabel = "View switcher",
  size = "md",
  className,
}: SegmentedControlProps<T>) {
  const buttonRefs = React.useRef<(HTMLButtonElement | null)[]>([]);

  const activeIndex = Math.max(
    0,
    options.findIndex((o) => o.value === value)
  );

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (options.length === 0) return;
    let delta = 0;
    if (e.key === "ArrowRight") delta = 1;
    else if (e.key === "ArrowLeft") delta = -1;
    else return;

    e.preventDefault();
    for (let step = 1; step <= options.length; step++) {
      const nextIdx = (activeIndex + delta * step + options.length) % options.length;
      const opt = options[nextIdx];
      if (opt && !opt.disabled) {
        onValueChange(opt.value);
        buttonRefs.current[nextIdx]?.focus();
        break;
      }
    }
  };

  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      onKeyDown={handleKeyDown}
      className={cn(
        "inline-flex items-center rounded-lg border border-border-strong bg-background p-1 gap-0.5",
        className
      )}
    >
      {options.map((opt, idx) => {
        const isSelected = opt.value === value;
        return (
          <button
            key={opt.value}
            ref={(el) => {
              buttonRefs.current[idx] = el;
            }}
            type="button"
            role="radio"
            aria-checked={isSelected}
            disabled={opt.disabled}
            tabIndex={isSelected ? 0 : -1}
            onClick={() => !opt.disabled && onValueChange(opt.value)}
            className={cn(
              "relative inline-flex items-center justify-center gap-1.5 rounded-md font-medium transition-colors select-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 disabled:pointer-events-none",
              size === "sm"
                ? "min-h-[32px] px-2.5 py-1 text-xs"
                : "min-h-[36px] px-3.5 py-1.5 text-xs sm:text-[13px]",
              isSelected
                ? "bg-primary text-primary-foreground font-semibold shadow-xs"
                : "text-text-secondary hover:text-[var(--link)] hover:bg-[var(--primary-pale)] dark:hover:bg-[var(--accent)]"
            )}
          >
            {opt.icon && (
              <span className="shrink-0">{opt.icon}</span>
            )}
            <span className="whitespace-nowrap">{opt.label}</span>
            {opt.badge !== undefined && (
              <span
                className={cn(
                  "ml-0.5 inline-flex items-center justify-center rounded-md px-1.5 py-0.5 text-[12px] font-semibold leading-none tabular-nums",
                  isSelected
                    ? "bg-primary-foreground/20 text-primary-foreground"
                    : "bg-secondary text-text-secondary"
                )}
              >
                {opt.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
