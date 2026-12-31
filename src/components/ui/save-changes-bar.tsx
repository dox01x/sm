"use client";

import * as React from "react";
import { Check, Loader2, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CrossfadeIcon } from "@/components/motion/ux-primitives";
import { cn } from "@/lib/utils";

export interface SaveChangesBarProps {
  show: boolean;
  saving?: boolean;
  saved?: boolean;
  label?: string;
  count?: number;
  onSave: () => void;
  onReset?: () => void;
  saveLabel?: string;
  resetLabel?: string;
  className?: string;
}

/**
 * Floating unsaved-changes action pill.
 * Anchors near the user's thumb/cursor (Fitts's Law), crossfades status icons
 * with blur, and pulses once to confirm when changes are saved.
 */
export function SaveChangesBar({
  show,
  saving = false,
  saved = false,
  label = "Unsaved changes",
  count,
  onSave,
  onReset,
  saveLabel = "Save Changes",
  resetLabel = "Reset",
  className,
}: SaveChangesBarProps) {
  if (!show && !saved) return null;

  const isConfirmed = saved && !show;

  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        "fixed left-1/2 -translate-x-1/2 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] lg:bottom-6 z-40 w-[calc(100%-2rem)] sm:w-auto max-w-md ux-stage-surface",
        className
      )}
    >
      <div
        className={cn(
          "flex items-center justify-between gap-3 rounded-full border bg-card px-4 py-2 shadow-[var(--shadow-modal)] transition-[border-color,background-color] duration-200 ease-[var(--ease)]",
          isConfirmed
            ? "border-[var(--success-border)] ux-pulse-confirm-success"
            : "border-border-strong"
        )}
      >
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={cn(
              "inline-flex size-5 items-center justify-center rounded-full shrink-0 transition-colors duration-200",
              isConfirmed
                ? "bg-success-soft text-success-text"
                : "bg-transparent"
            )}
          >
            <CrossfadeIcon
              active={isConfirmed}
              first={
                saving ? (
                  <Loader2
                    className="size-3.5 animate-spin text-primary"
                    strokeWidth={2.25}
                  />
                ) : (
                  <span className="size-2.5 rounded-full bg-warning" />
                )
              }
              second={<Check className="size-3.5" strokeWidth={2.25} />}
              className="text-[14px]"
            />
          </span>
          <span className="text-xs sm:text-[13px] font-medium text-foreground truncate">
            {isConfirmed ? "Changes saved" : label}
          </span>
          {typeof count === "number" && count > 0 && show && (
            <span className="rounded-full bg-[var(--primary-tint)] px-2 py-0.5 text-[13px] font-semibold text-primary tabular-nums shrink-0">
              {count}
            </span>
          )}
        </div>

        {show && (
          <div className="flex items-center gap-1.5 shrink-0">
            {onReset && (
              <Button
                type="button"
                variant="ghost"
                size="xs"
                disabled={saving}
                onClick={onReset}
                className="h-9 sm:h-8 rounded-full px-3 text-xs text-text-secondary hover:text-foreground"
              >
                <RotateCcw className="size-3.5 mr-1" />
                {resetLabel}
              </Button>
            )}
            <Button
              type="button"
              size="xs"
              disabled={saving}
              onClick={onSave}
              className="h-9 sm:h-8 rounded-full px-4 text-xs font-semibold"
            >
              <CrossfadeIcon
                active={saving}
                first={<Check className="size-3.5" strokeWidth={2.2} />}
                second={<Loader2 className="size-3.5 animate-spin" />}
                className="text-[14px]"
              />
              <span>{saving ? "Saving..." : saveLabel}</span>
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
