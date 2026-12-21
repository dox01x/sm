"use client";

import * as React from "react";
import { m, useReducedMotion, type Variants } from "framer-motion";
import { DURATIONS, EASE_SOFT, STAGGER_DELAY } from "./tokens";

export interface StaggerContainerProps {
  children: React.ReactNode;
  className?: string;
  staggerDelay?: number;
  delayChildren?: number;
}

/**
 * Orchestrates calm staggered entrances for child StaggerItem elements.
 */
export function StaggerContainer({
  children,
  className,
  staggerDelay = STAGGER_DELAY,
  delayChildren = 0,
}: StaggerContainerProps) {
  const prefersReducedMotion = useReducedMotion();
  const [hasMounted, setHasMounted] = React.useState(false);

  React.useEffect(() => {
    setHasMounted(true);
  }, []);

  const shouldAnimate = hasMounted && !prefersReducedMotion;

  const variants = React.useMemo<Variants>(
    () => ({
      hidden: { opacity: shouldAnimate ? 0 : 1 },
      visible: {
        opacity: 1,
        transition: shouldAnimate
          ? {
              staggerChildren: staggerDelay,
              delayChildren,
            }
          : { duration: 0 },
      },
    }),
    [shouldAnimate, staggerDelay, delayChildren]
  );

  return (
    <m.div
      variants={variants}
      initial={shouldAnimate ? "hidden" : false}
      animate="visible"
      className={className}
    >
      {children}
    </m.div>
  );
}

export interface StaggerItemProps {
  children: React.ReactNode;
  className?: string;
}

/**
 * Individual staggered child element using GPU-composited opacity and translateY only.
 */
export function StaggerItem({ children, className }: StaggerItemProps) {
  const prefersReducedMotion = useReducedMotion();

  const variants = React.useMemo<Variants>(
    () => ({
      hidden: prefersReducedMotion
        ? { opacity: 1, y: 0 }
        : { opacity: 0, y: 8 },
      visible: {
        opacity: 1,
        y: 0,
        transition: prefersReducedMotion
          ? { duration: 0 }
          : { duration: DURATIONS.panel, ease: EASE_SOFT },
      },
    }),
    [prefersReducedMotion]
  );

  return (
    <m.div variants={variants} className={className}>
      {children}
    </m.div>
  );
}

export interface ScrollRevealProps {
  children: React.ReactNode;
  className?: string;
  delayIndex?: number;
}

/**
 * Renders sections immediately at rest without scroll-triggered opacity hiding.
 */
export function ScrollReveal({ children, className }: ScrollRevealProps) {
  return <div className={className}>{children}</div>;
}
