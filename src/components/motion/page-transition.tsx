"use client";

import * as React from "react";
import { usePathname } from "next/navigation";
import { motion, useReducedMotion } from "framer-motion";
import { DURATIONS, EASE_SOFT } from "./tokens";

export interface PageTransitionProps {
  children: React.ReactNode;
  className?: string;
}

/**
 * Subtle GPU-composited route transition (opacity + 8px vertical settle).
 * Avoids filter blur and scale transforms so nested fixed/sticky surfaces remain unaffected.
 */
export function PageTransition({ children, className }: PageTransitionProps) {
  const pathname = usePathname();
  const prefersReducedMotion = useReducedMotion();

  return (
    <motion.div
      key={pathname}
      initial={prefersReducedMotion ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={
        prefersReducedMotion
          ? { duration: 0 }
          : { duration: DURATIONS.page, ease: EASE_SOFT }
      }
      className={className}
    >
      {children}
    </motion.div>
  );
}
