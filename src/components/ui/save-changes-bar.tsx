"use client";

import * as React from "react";
import { Check, Loader2, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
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
 * Floating unsaved-changes action pill using lightweight CSS entrance animation.
 * Anchors cleanly above MobileBottomNav on phones and bottom-center on desktop.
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

  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        "fixed left-1/2 -translate-x-1/2 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] lg:bottom-6 z-40 w-[calc(100%-2rem)] sm:w-auto max-w-md animate-in fade-in slide-in-from-bottom-2 duration-150",
        className
      )}
    >
      <div className="flex items-center justify-between gap-3 rounded-full border border-border-strong bg-card px-4 py-2 shadow-[var(--shadow-modal)]">
        <div className="flex items-center gap-2 min-w-0">
          {saved && !show ? (
            <span className="inline-flex size-5 items-center justify-center rounded-full bg-success-soft text-success-text shrink-0">
              <Check className="size-3.5" strokeWidth={2.25} />
            </span>
          ) : (
            <span
              aria-hidden="true"
              className="size-2.5 rounded-full bg-warning shrink-0"
            />
          )}
          <span className="text-xs sm:text-[13px] font-medium text-foreground truncate">
            {saved && !show ? "Changes saved" : label}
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
                className="h-8 rounded-full px-2.5 text-xs text-text-secondary hover:text-foreground"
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
              className="h-8 rounded-full px-3.5 text-xs font-semibold"
            >
              {saving ? (
                <>
                  <Loader2 className="size-3.5 mr-1.5 animate-spin" />
                  Saving...
                </>
              ) : (
                saveLabel
              )}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
