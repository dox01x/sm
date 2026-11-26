"use client";

import * as React from "react";
import { useId } from "react";
import { m, useReducedMotion } from "framer-motion";
import { cn } from "@/lib/utils";
import { SPRING_SNAPPY } from "@/components/motion/tokens";

export interface SegmentedOption<T extends string = string> {
  value: T;
  label: string;
  icon?: React.ReactNode;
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
  const layoutGroupId = useId();
  const prefersReducedMotion = useReducedMotion();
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
        "inline-flex items-center rounded-lg border border-border bg-surface-sunken p-1 gap-0.5",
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
                ? "text-foreground"
                : "text-text-secondary hover:text-foreground"
            )}
          >
            {isSelected &&
              (prefersReducedMotion ? (
                <span
                  aria-hidden="true"
                  className="absolute inset-0 rounded-md bg-card border border-border/70 shadow-xs"
                />
              ) : (
                <m.span
                  layoutId={`segmented-pill-${layoutGroupId}`}
                  transition={SPRING_SNAPPY}
                  aria-hidden="true"
                  className="absolute inset-0 rounded-md bg-card border border-border/70 shadow-xs"
                />
              ))}
            {opt.icon && (
              <span className="relative z-10 shrink-0">{opt.icon}</span>
            )}
            <span className="relative z-10 whitespace-nowrap">{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}
