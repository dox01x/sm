"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import { useReducedMotion } from "@/lib/hooks/use-reduced-motion";
import { SPRING_RUBBER } from "./tokens";

/* ─── 1. Pulse to Confirm ───────────────────────────────────── */

/**
 * Triggers a single-shot tactile confirmation pulse (scale + crisp hairline ring)
 * without ever looping. Safe for rapid repeated clicks (cancels & restarts cleanly).
 */
export function useConfirmPulse(durationMs = 420) {
  const [pulsing, setPulsing] = React.useState(false);
  const timerRef = React.useRef<number | null>(null);
  const rafRef = React.useRef<number | null>(null);

  const trigger = React.useCallback(() => {
    if (typeof window === "undefined") return;
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    setPulsing(false);
    rafRef.current = window.requestAnimationFrame(() => {
      rafRef.current = null;
      setPulsing(true);
      timerRef.current = window.setTimeout(() => {
        setPulsing(false);
        timerRef.current = null;
      }, durationMs);
    });
  }, [durationMs]);

  React.useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current);
    };
  }, []);

  return { pulsing, trigger };
}

/* ─── 2. Crossfade Icons with Blur ──────────────────────────── */

export interface CrossfadeIconProps {
  /** When false, renders `first`; when true, crossfades with subtle optical blur to `second`. */
  active: boolean;
  first: React.ReactNode;
  second: React.ReactNode;
  className?: string;
}

/**
 * Smoothly crossfades two icons stacked in the same fixed box using opacity,
 * micro-scale, and a subtle optical blur. Respects prefers-reduced-motion.
 */
export function CrossfadeIcon({
  active,
  first,
  second,
  className,
}: CrossfadeIconProps) {
  return (
    <span
      aria-hidden="true"
      className={cn("ux-icon-crossfade", className)}
      data-state={active ? "second" : "first"}
    >
      <span className="ux-icon-slot" data-visible={!active ? "true" : "false"}>
        {first}
      </span>
      <span className="ux-icon-slot" data-visible={active ? "true" : "false"}>
        {second}
      </span>
    </span>
  );
}

/* ─── 3. Expand the Same Element ────────────────────────────── */

export interface ExpandableSurfaceProps {
  open: boolean;
  children: React.ReactNode;
  className?: string;
  innerClassName?: string;
  id?: string;
  /** Keep mounted when closed for smooth collapse transitions (default true). */
  keepMounted?: boolean;
}

/**
 * Expands and collapses content smoothly in place using CSS Grid 0fr -> 1fr
 * paired with a masked reveal, keeping spatial continuity of the same element.
 */
export function ExpandableSurface({
  open,
  children,
  className,
  innerClassName,
  id,
  keepMounted = true,
}: ExpandableSurfaceProps) {
  const [hasOpened, setHasOpened] = React.useState(open);

  React.useEffect(() => {
    if (open && !hasOpened) setHasOpened(true);
  }, [open, hasOpened]);

  const shouldRenderChildren = open || (keepMounted && hasOpened);

  return (
    <div
      id={id}
      data-slot="expandable-surface"
      data-open={open ? "true" : "false"}
      aria-hidden={!open || undefined}
      className={cn("ux-expand-grid", className)}
    >
      <div className={cn("ux-expand-inner", innerClassName)}>
        {shouldRenderChildren ? children : null}
      </div>
    </div>
  );
}

/* ─── 4. Rubber Band Past the Edge + 5. Reveal with Masks ───── */

export interface UseRubberBandOptions {
  axis?: "x" | "y";
  enabled?: boolean;
  maxOffset?: number;
  resistance?: number;
}

export interface RubberBandState {
  canScrollStart: boolean;
  canScrollEnd: boolean;
}

function dampOffset(delta: number, maxOffset: number, resistance: number): number {
  const sign = delta < 0 ? -1 : 1;
  const abs = Math.abs(delta);
  return sign * maxOffset * (1 - Math.exp(-abs / resistance));
}

/**
 * Adds tactile rubber-band overscroll resistance at container boundaries and
 * tracks dynamic edge scroll masks (`data-mask-start` / `data-mask-end`).
 * Zero layout shift: uses GPU translate3d on an inner wrapper or the scroller's
 * first child, and automatically disables under prefers-reduced-motion.
 */
export function useRubberBand<T extends HTMLElement = HTMLDivElement>({
  axis = "x",
  enabled = true,
  maxOffset = SPRING_RUBBER.maxOffset,
  resistance = SPRING_RUBBER.resistance,
}: UseRubberBandOptions = {}) {
  const scrollRef = React.useRef<T | null>(null);
  const contentRef = React.useRef<HTMLDivElement | null>(null);
  const prefersReducedMotion = useReducedMotion();
  const [maskState, setMaskState] = React.useState<RubberBandState>({
    canScrollStart: false,
    canScrollEnd: false,
  });

  const offsetRef = React.useRef(0);
  const snapTimerRef = React.useRef<number | null>(null);
  const touchStartRef = React.useRef<{ x: number; y: number } | null>(null);
  const isPullingRef = React.useRef(false);

  const applyTransform = React.useCallback(
    (px: number, animate: boolean) => {
      const target = contentRef.current;
      if (!target) return;
      target.style.transition = animate
        ? `transform ${SPRING_RUBBER.snapBackMs}ms cubic-bezier(0.22, 1, 0.36, 1)`
        : "none";
      if (Math.abs(px) < 0.25) {
        target.style.transform = "";
      } else {
        target.style.transform =
          axis === "x"
            ? `translate3d(${px.toFixed(2)}px, 0, 0)`
            : `translate3d(0, ${px.toFixed(2)}px, 0)`;
      }
    },
    [axis]
  );

  const snapBack = React.useCallback(() => {
    if (snapTimerRef.current !== null) {
      window.clearTimeout(snapTimerRef.current);
      snapTimerRef.current = null;
    }
    if (offsetRef.current !== 0) {
      offsetRef.current = 0;
      applyTransform(0, true);
    }
    isPullingRef.current = false;
  }, [applyTransform]);

  const updateMasks = React.useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const nextStart = axis === "x" ? el.scrollLeft > 4 : el.scrollTop > 4;
    const nextEnd =
      axis === "x"
        ? el.scrollLeft + el.clientWidth < el.scrollWidth - 4
        : el.scrollTop + el.clientHeight < el.scrollHeight - 4;
    setMaskState((prev) =>
      prev.canScrollStart === nextStart && prev.canScrollEnd === nextEnd
        ? prev
        : { canScrollStart: nextStart, canScrollEnd: nextEnd }
    );
  }, [axis]);

  React.useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;

    updateMasks();

    let rafId = 0;
    const scheduleMaskUpdate = () => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        updateMasks();
      });
    };

    const resizeObserver = new ResizeObserver(scheduleMaskUpdate);
    resizeObserver.observe(el);
    if (contentRef.current) {
      resizeObserver.observe(contentRef.current);
    }

    el.addEventListener("scroll", scheduleMaskUpdate, { passive: true });
    window.addEventListener("resize", scheduleMaskUpdate, { passive: true });

    const allowPhysics = enabled && !prefersReducedMotion;

    const onWheel = (event: WheelEvent) => {
      if (!allowPhysics) return;
      const maxScroll =
        axis === "x"
          ? el.scrollWidth - el.clientWidth
          : el.scrollHeight - el.clientHeight;
      if (maxScroll <= 1) return;

      const delta = axis === "x" ? event.deltaX : event.deltaY;
      if (Math.abs(delta) < 1) return;

      // Ignore cross-axis wheels so vertical page scrolling stays crisp
      if (axis === "x" && Math.abs(event.deltaY) > Math.abs(event.deltaX) * 1.2) {
        return;
      }

      const pos = axis === "x" ? el.scrollLeft : el.scrollTop;
      const atStart = pos <= 1 && delta < 0;
      const atEnd = pos >= maxScroll - 1 && delta > 0;

      if (!atStart && !atEnd) {
        if (offsetRef.current !== 0) snapBack();
        return;
      }

      offsetRef.current = offsetRef.current - delta * 0.55;
      const clamped = dampOffset(offsetRef.current, maxOffset, resistance);
      applyTransform(clamped, false);

      if (snapTimerRef.current !== null) {
        window.clearTimeout(snapTimerRef.current);
      }
      snapTimerRef.current = window.setTimeout(snapBack, 130);
    };

    const onTouchStart = (event: TouchEvent) => {
      if (!allowPhysics || event.touches.length !== 1) return;
      const touch = event.touches[0];
      touchStartRef.current = { x: touch.clientX, y: touch.clientY };
      isPullingRef.current = false;
    };

    const onTouchMove = (event: TouchEvent) => {
      if (!allowPhysics || !touchStartRef.current || event.touches.length !== 1) return;
      const maxScroll =
        axis === "x"
          ? el.scrollWidth - el.clientWidth
          : el.scrollHeight - el.clientHeight;
      if (maxScroll <= 1) return;

      const touch = event.touches[0];
      const dx = touch.clientX - touchStartRef.current.x;
      const dy = touch.clientY - touchStartRef.current.y;

      if (axis === "x" && Math.abs(dy) > Math.abs(dx) * 1.25 && !isPullingRef.current) {
        return;
      }
      if (axis === "y" && Math.abs(dx) > Math.abs(dy) * 1.25 && !isPullingRef.current) {
        return;
      }

      const delta = axis === "x" ? dx : dy;
      const pos = axis === "x" ? el.scrollLeft : el.scrollTop;
      const pullingStart = pos <= 1 && delta > 0;
      const pullingEnd = pos >= maxScroll - 1 && delta < 0;

      if (pullingStart || pullingEnd) {
        isPullingRef.current = true;
        offsetRef.current = delta;
        applyTransform(dampOffset(delta, maxOffset, resistance), false);
      } else if (isPullingRef.current) {
        snapBack();
      }
    };

    const onTouchEnd = () => {
      touchStartRef.current = null;
      if (isPullingRef.current || offsetRef.current !== 0) {
        snapBack();
      }
    };

    el.addEventListener("wheel", onWheel, { passive: true });
    el.addEventListener("touchstart", onTouchStart, { passive: true });
    el.addEventListener("touchmove", onTouchMove, { passive: true });
    el.addEventListener("touchend", onTouchEnd, { passive: true });
    el.addEventListener("touchcancel", onTouchEnd, { passive: true });

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      if (snapTimerRef.current !== null) window.clearTimeout(snapTimerRef.current);
      resizeObserver.disconnect();
      el.removeEventListener("scroll", scheduleMaskUpdate);
      window.removeEventListener("resize", scheduleMaskUpdate);
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("touchstart", onTouchStart);
      el.removeEventListener("touchmove", onTouchMove);
      el.removeEventListener("touchend", onTouchEnd);
      el.removeEventListener("touchcancel", onTouchEnd);
    };
  }, [axis, enabled, maxOffset, resistance, prefersReducedMotion, updateMasks, applyTransform, snapBack]);

  return {
    scrollRef,
    contentRef,
    canScrollStart: maskState.canScrollStart,
    canScrollEnd: maskState.canScrollEnd,
    updateMasks,
  };
}

export interface RubberBandScrollProps extends React.HTMLAttributes<HTMLDivElement> {
  axis?: "x" | "y";
  enableMask?: boolean;
  contentClassName?: string;
  children: React.ReactNode;
}

/**
 * Drop-in scrollable container with rubber-band edge physics and dynamic
 * gradient edge-fade masks (only masking edges that have hidden overflow).
 */
export const RubberBandScroll = React.forwardRef<HTMLDivElement, RubberBandScrollProps>(
  (
    {
      axis = "x",
      enableMask = true,
      className,
      contentClassName,
      children,
      ...props
    },
    forwardedRef
  ) => {
    const { scrollRef, contentRef, canScrollStart, canScrollEnd } =
      useRubberBand<HTMLDivElement>({ axis });

    const setMergedRef = React.useCallback(
      (node: HTMLDivElement | null) => {
        scrollRef.current = node;
        if (typeof forwardedRef === "function") {
          forwardedRef(node);
        } else if (forwardedRef) {
          forwardedRef.current = node;
        }
      },
      [forwardedRef, scrollRef]
    );

    return (
      <div
        ref={setMergedRef}
        data-mask-start={enableMask && canScrollStart ? "true" : undefined}
        data-mask-end={enableMask && canScrollEnd ? "true" : undefined}
        className={cn(
          axis === "x"
            ? "overflow-x-auto overflow-y-hidden"
            : "overflow-y-auto overflow-x-hidden",
          enableMask && (axis === "x" ? "ux-mask-scroll-x" : "ux-mask-scroll-y"),
          className
        )}
        {...props}
      >
        <div
          ref={contentRef}
          className={cn(
            axis === "x" ? "w-max min-w-full" : "min-h-full",
            contentClassName
          )}
        >
          {children}
        </div>
      </div>
    );
  }
);
RubberBandScroll.displayName = "RubberBandScroll";

/* ─── 5. Sliding Indicator Hook (Expand / Morph Same Element) ─ */

export interface SlidingIndicatorStyle {
  left: number;
  width: number;
  ready: boolean;
}

/**
 * Measures the active element inside a horizontal tablist / segmented control
 * so a single persistent pill or underline glides smoothly to the newly selected item.
 */
export function useSlidingIndicator(
  containerRef: React.RefObject<HTMLElement | null>,
  activeSelector: string,
  deps: React.DependencyList
): SlidingIndicatorStyle {
  const [indicator, setIndicator] = React.useState<SlidingIndicatorStyle>({
    left: 0,
    width: 0,
    ready: false,
  });

  const measure = React.useCallback(() => {
    const container = containerRef.current;
    if (!container) return;
    const activeEl = container.querySelector<HTMLElement>(activeSelector);
    if (!activeEl) {
      setIndicator((prev) => (prev.ready ? { ...prev, ready: false } : prev));
      return;
    }
    const left = activeEl.offsetLeft;
    const width = activeEl.offsetWidth;
    setIndicator((prev) =>
      prev.left === left && prev.width === width && prev.ready
        ? prev
        : { left, width, ready: width > 0 }
    );
  }, [containerRef, activeSelector]);

  React.useLayoutEffect(() => {
    measure();
    const container = containerRef.current;
    if (!container) return;
    const ro = new ResizeObserver(measure);
    ro.observe(container);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [measure, ...deps]);

  return indicator;
}
