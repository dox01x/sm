"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";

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
  left: "inset-y-0 left-0 h-full w-full max-w-sm border-r animate-in slide-in-from-left duration-200",
  right: "inset-y-0 right-0 h-full w-full max-w-sm border-l animate-in slide-in-from-right duration-200",
  bottom:
    "inset-x-0 bottom-0 w-full max-h-[85dvh] border-t rounded-t-xl pb-[env(safe-area-inset-bottom)] animate-in slide-in-from-bottom duration-200",
};

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

let activeScrollLocks = 0;
let savedBodyOverflow = "";

function acquireBodyScrollLock() {
  if (typeof document === "undefined") return;
  if (activeScrollLocks === 0) {
    savedBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
  }
  activeScrollLocks += 1;
}

function releaseBodyScrollLock() {
  if (typeof document === "undefined") return;
  activeScrollLocks = Math.max(0, activeScrollLocks - 1);
  if (activeScrollLocks === 0) {
    document.body.style.overflow = savedBodyOverflow;
  }
}

/**
 * Zero-dependency accessible slide drawer using GPU-composited CSS animations.
 * Portaled to document.body with focus trap/restore, nested Escape protection,
 * and ref-counted body scroll lock.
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
  const drawerRef = React.useRef<HTMLElement>(null);
  const previousFocusRef = React.useRef<HTMLElement | null>(null);
  const [mounted, setMounted] = React.useState(false);

  React.useEffect(() => {
    setMounted(true);
  }, []);

  const handleClose = React.useCallback(() => {
    onClose?.();
    onOpenChange?.(false);
  }, [onClose, onOpenChange]);

  React.useEffect(() => {
    if (!open || typeof document === "undefined") return;
    previousFocusRef.current = document.activeElement as HTMLElement | null;

    const rafId = window.requestAnimationFrame(() => {
      const container = drawerRef.current;
      if (!container) return;
      const firstFocusable = container.querySelector<HTMLElement>(FOCUSABLE_SELECTOR);
      if (firstFocusable) {
        firstFocusable.focus();
      } else {
        container.focus();
      }
    });

    return () => {
      window.cancelAnimationFrame(rafId);
      const prev = previousFocusRef.current;
      if (prev && typeof prev.focus === "function" && document.contains(prev)) {
        prev.focus();
      }
    };
  }, [open]);

  React.useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (!closeOnEscape || event.defaultPrevented) return;
        event.preventDefault();
        handleClose();
        return;
      }

      if (event.key === "Tab" && drawerRef.current) {
        const focusables = Array.from(
          drawerRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
        ).filter((el) => el.offsetParent !== null);
        if (focusables.length === 0) {
          event.preventDefault();
          drawerRef.current.focus();
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (event.shiftKey) {
          if (
            document.activeElement === first ||
            document.activeElement === drawerRef.current
          ) {
            event.preventDefault();
            last.focus();
          }
        } else if (document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, closeOnEscape, handleClose]);

  React.useEffect(() => {
    if (!open) return;
    acquireBodyScrollLock();
    return () => {
      releaseBodyScrollLock();
    };
  }, [open]);

  if (!open || !mounted || typeof document === "undefined") return null;

  return createPortal(
    <div className="fixed inset-0 z-50">
      <div
        aria-hidden="true"
        onClick={closeOnBackdropClick ? handleClose : undefined}
        className={cn(
          "fixed inset-0 bg-black/60 animate-in fade-in duration-150",
          backdropClassName
        )}
      />
      <aside
        ref={drawerRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={ariaLabel}
        className={cn(
          "fixed z-10 bg-card text-card-foreground border-border shadow-[var(--shadow-modal)] outline-none overflow-y-auto",
          SIDE_POSITION_CLASSES[side],
          className
        )}
      >
        {children}
      </aside>
    </div>,
    document.body
  );
}
