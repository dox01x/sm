"use client";

import * as React from "react";
import { motion, useReducedMotion, type Variants } from "framer-motion";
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

  const variants = React.useMemo<Variants>(
    () => ({
      hidden: { opacity: prefersReducedMotion ? 1 : 0 },
      visible: {
        opacity: 1,
        transition: prefersReducedMotion
          ? { duration: 0 }
          : {
              staggerChildren: staggerDelay,
              delayChildren,
            },
      },
    }),
    [prefersReducedMotion, staggerDelay, delayChildren]
  );

  return (
    <motion.div
      variants={variants}
      initial={prefersReducedMotion ? false : "hidden"}
      animate="visible"
      className={className}
    >
      {children}
    </motion.div>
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
    <motion.div variants={variants} className={className}>
      {children}
    </motion.div>
  );
}

export interface ScrollRevealProps {
  children: React.ReactNode;
  className?: string;
  delayIndex?: number;
}

/**
 * Viewport-triggered section reveal using GPU-composited opacity and translateY only.
 */
export function ScrollReveal({
  children,
  className,
  delayIndex = 0,
}: ScrollRevealProps) {
  const prefersReducedMotion = useReducedMotion();

  return (
    <motion.div
      initial={prefersReducedMotion ? false : { opacity: 0, y: 8 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: "some" }}
      transition={
        prefersReducedMotion
          ? { duration: 0 }
          : {
              duration: DURATIONS.panel,
              delay: Math.min(delayIndex * STAGGER_DELAY, 0.24),
              ease: EASE_SOFT,
            }
      }
      className={className}
    >
      {children}
    </motion.div>
  );
}
