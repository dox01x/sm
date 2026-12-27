"use client";

import * as React from "react";
import { useReducedMotion } from "@/lib/hooks/use-reduced-motion";
import { cn } from "@/lib/utils";

export type DigitEffect = "none" | "fade" | "blur" | "slide";

export interface CountUpProps {
  to: number;
  from?: number;
  direction?: "up" | "down";
  delay?: number;
  duration?: number;
  /**
   * Preserved for backwards compatibility across existing call sites.
   * All counters render through the single lightweight textContent pipeline.
   */
  digitEffect?: DigitEffect;
  className?: string;
  startWhen?: boolean;
  separator?: string;
  prefix?: string;
  suffix?: string;
  decimals?: number;
  formatter?: (value: number) => string;
  onStart?: () => void;
  onEnd?: () => void;
}

function getDecimalPlaces(num: number): number {
  if (!Number.isFinite(num)) return 0;
  const str = num.toString();
  if (str.includes(".")) {
    const decimalPart = str.split(".")[1];
    if (decimalPart && Number.parseInt(decimalPart, 10) !== 0) {
      return decimalPart.length;
    }
  }
  return 0;
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

/**
 * Lightweight zero-dependency animated counter that renders its formatted target value
 * immediately on SSR (zero blank flash), then smoothly animates client-side transitions
 * via requestAnimationFrame and direct textContent updates without per-frame React re-renders.
 */
export function CountUp({
  to,
  from = 0,
  direction = "up",
  delay = 0,
  duration = 0.65,
  digitEffect: _digitEffect,
  className,
  startWhen = true,
  separator = "",
  prefix = "",
  suffix = "",
  decimals,
  formatter,
  onStart,
  onEnd,
}: CountUpProps) {
  void _digitEffect;

  const spanRef = React.useRef<HTMLSpanElement>(null);
  const prefersReducedMotion = useReducedMotion();
  const [isInView, setIsInView] = React.useState(false);
  const hasAnimatedInitial = React.useRef(false);

  const targetValue = direction === "down" ? from : to;
  const previousTargetRef = React.useRef<number>(targetValue);

  const onStartRef = React.useRef(onStart);
  const onEndRef = React.useRef(onEnd);

  React.useEffect(() => {
    onStartRef.current = onStart;
    onEndRef.current = onEnd;
  }, [onStart, onEnd]);

  React.useEffect(() => {
    const el = spanRef.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      setIsInView(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setIsInView(true);
          observer.disconnect();
        }
      },
      { threshold: 0.01 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const resolvedDecimals =
    decimals !== undefined
      ? Math.max(0, decimals)
      : Math.max(getDecimalPlaces(from), getDecimalPlaces(to));

  const formatValue = React.useCallback(
    (latest: number): string => {
      const safeLatest = Number.isFinite(latest) ? latest : 0;
      if (formatter) {
        return `${prefix}${formatter(safeLatest)}${suffix}`;
      }

      const formattedNumber = Intl.NumberFormat("en-US", {
        useGrouping: Boolean(separator),
        minimumFractionDigits: resolvedDecimals,
        maximumFractionDigits: resolvedDecimals,
      }).format(safeLatest);

      const withSeparator =
        separator && separator !== ","
          ? formattedNumber.replace(/,/g, separator)
          : formattedNumber;

      return `${prefix}${withSeparator}${suffix}`;
    },
    [formatter, prefix, resolvedDecimals, separator, suffix]
  );

  const formatValueRef = React.useRef(formatValue);
  React.useEffect(() => {
    formatValueRef.current = formatValue;
  }, [formatValue]);

  React.useEffect(() => {
    if (!startWhen) return;

    const prevTarget = previousTargetRef.current;
    previousTargetRef.current = targetValue;

    if (prefersReducedMotion || duration <= 0) {
      if (spanRef.current) {
        spanRef.current.textContent = formatValueRef.current(targetValue);
      }
      if (isInView) {
        onStartRef.current?.();
        onEndRef.current?.();
      }
      return;
    }

    if (!isInView) return;

    const startPoint = hasAnimatedInitial.current
      ? prevTarget
      : direction === "down"
        ? to
        : from;

    hasAnimatedInitial.current = true;

    if (startPoint === targetValue) {
      if (spanRef.current) {
        spanRef.current.textContent = formatValueRef.current(targetValue);
      }
      return;
    }

    let rafId = 0;
    let delayTimer: number | null = null;
    let cancelled = false;
    const durationMs = Math.max(16, duration * 1000);
    const delayMs = Math.max(0, delay * 1000);

    const runAnimation = () => {
      if (cancelled) return;
      if (spanRef.current) {
        spanRef.current.textContent = formatValueRef.current(startPoint);
      }
      onStartRef.current?.();
      const startTime = performance.now();

      const step = (now: number) => {
        if (cancelled) return;
        const elapsed = now - startTime;
        const progress = Math.min(1, elapsed / durationMs);
        const eased = easeOutCubic(progress);
        const current = startPoint + (targetValue - startPoint) * eased;

        if (spanRef.current) {
          spanRef.current.textContent = formatValueRef.current(
            progress >= 1 ? targetValue : current
          );
        }

        if (progress < 1) {
          rafId = window.requestAnimationFrame(step);
        } else {
          onEndRef.current?.();
        }
      };

      rafId = window.requestAnimationFrame(step);
    };

    if (delayMs > 0) {
      delayTimer = window.setTimeout(runAnimation, delayMs);
    } else {
      runAnimation();
    }

    return () => {
      cancelled = true;
      if (delayTimer !== null) window.clearTimeout(delayTimer);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [
    delay,
    direction,
    duration,
    from,
    isInView,
    prefersReducedMotion,
    startWhen,
    targetValue,
    to,
  ]);

  const [initialDisplay] = React.useState(() => formatValue(targetValue));
  const ariaDisplay = formatValue(targetValue);

  return (
    <span
      ref={spanRef}
      suppressHydrationWarning
      aria-label={ariaDisplay}
      className={cn("tabular-nums", className)}
      style={{ fontVariantNumeric: "tabular-nums", verticalAlign: "baseline" }}
    >
      {initialDisplay}
    </span>
  );
}

export default CountUp;
