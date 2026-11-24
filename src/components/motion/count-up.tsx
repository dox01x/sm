"use client";

import * as React from "react";
import {
  animate,
  useInView,
  useMotionValue,
  useReducedMotion,
} from "framer-motion";
import { cn } from "@/lib/utils";
import { EASE_SOFT } from "./tokens";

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

/**
 * Lightweight animated counter that renders its formatted target value immediately
 * on SSR (zero blank flash), then smoothly animates client-side transitions
 * via direct textContent updates without per-frame React re-renders.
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
  const isInView = useInView(spanRef, { once: true, amount: "some" });
  const hasAnimatedInitial = React.useRef(false);

  const targetValue = direction === "down" ? from : to;
  const previousTargetRef = React.useRef<number>(targetValue);

  const motionValue = useMotionValue(targetValue);

  const onStartRef = React.useRef(onStart);
  const onEndRef = React.useRef(onEnd);

  React.useEffect(() => {
    onStartRef.current = onStart;
    onEndRef.current = onEnd;
  }, [onStart, onEnd]);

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

  // Sync motionValue updates directly to textContent without re-renders.
  React.useEffect(() => {
    const updateText = (latest: number) => {
      if (spanRef.current) {
        spanRef.current.textContent = formatValue(latest);
      }
    };

    const unsubscribe = motionValue.on("change", updateText);
    return () => unsubscribe();
  }, [motionValue, formatValue]);

  // Animate smoothly on initial view entry (from a gentle near-target floor or explicit `from`)
  // and on subsequent target value changes, while ensuring SSR always displays the real number.
  React.useEffect(() => {
    if (!startWhen) return;

    const prevTarget = previousTargetRef.current;
    previousTargetRef.current = targetValue;

    if (prefersReducedMotion || duration <= 0) {
      motionValue.jump(targetValue);
      if (spanRef.current) {
        spanRef.current.textContent = formatValue(targetValue);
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
      motionValue.jump(targetValue);
      if (spanRef.current) {
        spanRef.current.textContent = formatValue(targetValue);
      }
      return;
    }

    // Start smoothly from `startPoint` once hydrated & in view.
    motionValue.jump(startPoint);
    let started = false;
    const controls = animate(motionValue, targetValue, {
      duration,
      delay,
      ease: EASE_SOFT,
      onPlay: () => {
        if (!started) {
          started = true;
          onStartRef.current?.();
        }
      },
      onComplete: () => {
        if (spanRef.current) {
          spanRef.current.textContent = formatValue(targetValue);
        }
        onEndRef.current?.();
      },
    });

    return () => {
      controls.stop();
    };
  }, [
    delay,
    direction,
    duration,
    formatValue,
    from,
    isInView,
    motionValue,
    prefersReducedMotion,
    startWhen,
    targetValue,
    to,
  ]);

  const initialDisplay = formatValue(targetValue);

  return (
    <span
      ref={spanRef}
      suppressHydrationWarning
      aria-label={initialDisplay}
      className={cn("tabular-nums", className)}
      style={{ fontVariantNumeric: "tabular-nums", verticalAlign: "baseline" }}
    >
      {initialDisplay}
    </span>
  );
}

export default CountUp;
