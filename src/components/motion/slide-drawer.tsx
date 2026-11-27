"use client";

import * as React from "react";
import { AnimatePresence, m, useReducedMotion } from "framer-motion";
import { cn } from "@/lib/utils";
import { DURATIONS, EASE_SOFT } from "./tokens";

export type SlideDrawerSide = "left" | "right" | "bottom";

export interface SlideDrawerProps {
  open: boolean;
  onClose?: () => void;
  onOpenChange?: (open: boolean) => void;
  side?: SlideDrawerSide;
  children: React.ReactNode;
  className?: string;
  backdropClassName?: string;
  ariaLabel?: string;
  closeOnBackdropClick?: boolean;
  closeOnEscape?: boolean;
}

const SIDE_POSITION_CLASSES: Record<SlideDrawerSide, string> = {
  left: "inset-y-0 left-0 h-full w-full max-w-sm border-r",
  right: "inset-y-0 right-0 h-full w-full max-w-sm border-l",
  bottom: "inset-x-0 bottom-0 w-full max-h-[85dvh] border-t rounded-t-xl pb-[env(safe-area-inset-bottom)]",
};

function getInitialOffset(side: SlideDrawerSide) {
  switch (side) {
    case "left":
      return { x: "-100%", y: 0, opacity: 0 };
    case "right":
      return { x: "100%", y: 0, opacity: 0 };
    case "bottom":
      return { x: 0, y: "100%", opacity: 0 };
  }
}

/**
 * GPU-composited slide drawer using transform (x/y) + opacity only.
 * Respects user reduced-motion preferences and closes cleanly on Escape or backdrop click.
 */
export function SlideDrawer({
  open,
  onClose,
  onOpenChange,
  side = "right",
  children,
  className,
  backdropClassName,
  ariaLabel = "Drawer",
  closeOnBackdropClick = true,
  closeOnEscape = true,
}: SlideDrawerProps) {
  const prefersReducedMotion = useReducedMotion();

  const handleClose = React.useCallback(() => {
    onClose?.();
    onOpenChange?.(false);
  }, [onClose, onOpenChange]);

  React.useEffect(() => {
    if (!open || !closeOnEscape) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        handleClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, closeOnEscape, handleClose]);

  React.useEffect(() => {
    if (!open || typeof document === "undefined") return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [open]);

  const panelTransition = prefersReducedMotion
    ? { duration: 0 }
    : { duration: DURATIONS.panel, ease: EASE_SOFT };

  const backdropTransition = prefersReducedMotion
    ? { duration: 0 }
    : { duration: DURATIONS.micro, ease: EASE_SOFT };

  const offset = getInitialOffset(side);

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50">
          <m.div
            key="slide-drawer-backdrop"
            aria-hidden="true"
            initial={prefersReducedMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={backdropTransition}
            onClick={closeOnBackdropClick ? handleClose : undefined}
            className={cn(
              "fixed inset-0 bg-[var(--overlay)]",
              backdropClassName
            )}
          />
          <m.aside
            key="slide-drawer-panel"
            role="dialog"
            aria-modal="true"
            aria-label={ariaLabel}
            initial={prefersReducedMotion ? false : offset}
            animate={{ x: 0, y: 0, opacity: 1 }}
            exit={prefersReducedMotion ? { opacity: 0 } : offset}
            transition={panelTransition}
            className={cn(
              "fixed z-10 bg-card text-card-foreground border-border shadow-[var(--shadow-modal)] outline-none overflow-y-auto",
              SIDE_POSITION_CLASSES[side],
              className
            )}
          >
            {children}
          </m.aside>
        </div>
      )}
    </AnimatePresence>
  );
}
