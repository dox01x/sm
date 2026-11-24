"use client";

import * as React from "react";
import { motion, useReducedMotion } from "framer-motion";
import { DURATIONS, EASE_SOFT } from "./tokens";

export interface FadeInViewProps {
  children: React.ReactNode;
  className?: string;
  delay?: number;
  duration?: number;
  yOffset?: number;
  once?: boolean;
}

/**
 * Viewport-triggered GPU-composited fade and vertical settle reveal (opacity + translateY).
 */
export function FadeInView({
  children,
  className,
  delay = 0,
  duration = DURATIONS.panel,
  yOffset = 8,
  once = true,
}: FadeInViewProps) {
  const prefersReducedMotion = useReducedMotion();

  return (
    <motion.div
      initial={prefersReducedMotion ? false : { opacity: 0, y: yOffset }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once, amount: "some" }}
      transition={
        prefersReducedMotion
          ? { duration: 0 }
          : { duration, delay, ease: EASE_SOFT }
      }
      className={className}
    >
      {children}
    </motion.div>
  );
}
